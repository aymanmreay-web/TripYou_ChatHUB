/**
 * تحويل رسائل Evolution الخام إلى ChatMessage — دالة نقية مستخرجة حرفياً من
 * fetchMessagesForChat داخل NativeChatInbox (المرحلة 8 — القسم 14 من الخطة:
 * النقل الحرفي أولاً، بنفس السلوك تماماً، وسلوكها مثبّت في tests/inbox).
 *
 * المدخل: قائمة الرسائل الخام المدمجة من كل الخطوط المشتركة، كل عنصر موسوم
 * بـ _originInstance (الخط الذي جُلب منه). المخرج: رسائل مفرّدة (بمفتاح
 * واتساب)، مرتبة زمنياً تصاعدياً، ومحوّلة إلى شكل العرض.
 */
import type { ChatMessage, MessageReactionChip, MessageStatus } from '../../types';
import { extractSignatureFromBody } from '../signatures/composeSignature';
import { preserveRevokedOnReconcile } from './revokedHelper';
import { meaningfulName } from '../contacts/nameSyncPlan';

/**
 * P3: تحويل حالة Evolution الخام لرسالة صادرة إلى حالة العرض.
 * قبل P3 كان كل صادر غير READ/PLAYED ينهار إلى `delivered` — فحالة
 * «أُرسلت ✓» (SENT/SERVER_ACK) لم تُنتَج أبداً رغم وجودها في النوع والعرض.
 */
export function mapEvolutionOutgoingStatus(raw: string | undefined | null): MessageStatus {
  switch (String(raw || '').toUpperCase()) {
    case 'PLAYED': return 'played';
    case 'READ': return 'read';
    case 'DELIVERY_ACK': return 'delivered';
    case 'SENT':
    case 'SERVER_ACK': return 'sent';
    case 'PENDING': return 'sending';
    case 'ERROR': return 'failed';
    default: return 'delivered'; // تراجع قديم لأي قيمة غير معروفة
  }
}

/** سلّم حالات التسليم — للترقية أحادية الاتجاه فقط (لا إنزال لحالة أحدث أبداً) */
export const MESSAGE_STATUS_RANK: Record<string, number> = {
  queued: 0, sending: 0, sent: 1, delivered: 2, read: 3, played: 4, failed: 5,
};

export function messageStatusRank(status: string | null | undefined): number {
  return MESSAGE_STATUS_RANK[String(status || '').toLowerCase()] ?? -1;
}

/**
 * دمج حالتين بلا إنزال: الأعلى رتبة يفوز؛ و`failed` لا تطغى على حالة تسليم
 * محقّقة (delivered فأعلى) ولا تُرقّى هي نفسها بأي إقرار لاحق.
 */
export function monotonicMessageStatus(current: MessageStatus, next: MessageStatus): MessageStatus {
  if (current === 'failed') return current;
  if (next === 'failed') return messageStatusRank(current) >= 2 ? current : 'failed';
  return messageStatusRank(next) > messageStatusRank(current) ? next : current;
}

/** WP6: حقيقة تفاعل واحدة مستخرجة من رسالة reactionMessage خام */
interface ReactionFact {
  targetId: string;
  emoji: string;
  /** هوية المتفاعل: participant في المجموعات، والطرف الآخر فردياً، و«me» لرسائلنا */
  senderKey: string;
  senderName: string;
  mine: boolean;
}

/** WP6: هل تحمل الرسالة علم التحويل في أي سياق محتوى؟ */
function extractIsForwarded(msgObj: any): boolean {
  if (!msgObj) return false;
  for (const k of Object.keys(msgObj)) {
    const v = (msgObj as any)[k];
    if (v && typeof v === 'object' && v.contextInfo && v.contextInfo.isForwarded) return true;
  }
  return false;
}

/** استخراج contextInfo للاقتباس والرد */
function extractContextInfo(msgObj: any): any {
  if (!msgObj) return null;
  for (const k of Object.keys(msgObj)) {
    const v = (msgObj as any)[k];
    if (v && typeof v === 'object' && v.contextInfo) return v.contextInfo;
  }
  return null;
}

/**
 * WP6: طيّ التفاعلات على رسائلها الهدف — تفاعل واحد لكل مشارك (الأحدث يلغي
 * السابق، والرمز الفارغ إزالة)، وتُجمَّع في رقاقات بحسب الرمز.
 */
export function foldReactions(messages: ChatMessage[], facts: ReactionFact[]): ChatMessage[] {
  if (!facts.length) return messages;
  const byTarget = new Map<string, Map<string, ReactionFact>>();
  for (const f of facts) {
    if (!f.targetId) continue;
    let per = byTarget.get(f.targetId);
    if (!per) { per = new Map(); byTarget.set(f.targetId, per); }
    if (f.emoji) per.set(f.senderKey, f); else per.delete(f.senderKey);
  }
  if (!byTarget.size) return messages;
  return messages.map((m) => {
    const per = m.msg_key_id ? byTarget.get(m.msg_key_id) : undefined;
    if (!per || !per.size) return m;
    const chips = new Map<string, MessageReactionChip>();
    for (const f of Array.from(per.values())) {
      const chip: MessageReactionChip = chips.get(f.emoji) || { emoji: f.emoji, count: 0, mine: false, names: [] };
      chip.count += 1;
      if (f.mine) chip.mine = true;
      if (f.senderName) chip.names.push(f.senderName);
      chips.set(f.emoji, chip);
    }
    return { ...m, reactions: Array.from(chips.values()) };
  });
}

/** أرقام هوية من أي حقل JID/بديل — بصيغة أرقام فقط */
function digitsOf(jidLike: unknown): string {
  return String(jidLike || '')
    .replace(/[:@].*$/, '')
    .replace(/\D/g, '');
}

/**
 * هل مرسل الرسالة الخام أحد خطوطنا؟ — من fromMe الخاص بخط الوصول أو من
 * مطابقة هوية المشارك (أو بديلها الهاتفي عند كونها ‎@lid) لمجموعة أرقام
 * خطوطنا. قاعدة مجموعة العرض: الجهة تُحسم بمجموعة خطوطنا كلها، لا بخط
 * العرض وحده — فرسالة خطّنا الثاني صادرة ولو وصلت عبر الخط الأول.
 */
export function rawSenderIsOwnLine(m: any, ownPhoneDigits?: Set<string>): boolean {
  if (m?.key?.fromMe) return true;
  if (!ownPhoneDigits || ownPhoneDigits.size === 0) return false;
  const candidates = [
    digitsOf(m?.key?.participant),
    digitsOf((m?.key as any)?.participantAlt),
    digitsOf(m?.participant),
  ];
  return candidates.some((d) => d && ownPhoneDigits.has(d));
}

/** فكّ أغلفة واتساب (عرض لمرة واحدة/مؤقتة/مستند بتعليق) عن رسالة خام */
export function unwrapRawMessage(m: any): any {
  return (
    m?.message?.viewOnceMessageV2?.message ||
    m?.message?.viewOnceMessageV2Extension?.message ||
    m?.message?.viewOnceMessage?.message ||
    m?.message?.ephemeralMessage?.message ||
    m?.message?.documentWithCaptionMessage?.message ||
    m?.message ||
    null
  );
}

const MEDIA_KINDS = ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'] as const;

/**
 * بصمة محتوى قوية لرسالة خام — لإزالة تكرار نفس الرسالة الواصلة عبر
 * خطين بمعرّفات واتساب مختلفة (دليل المالك 2026-12-01: صورة ResvBAR
 * ظهرت مرتين على جهتين). البصمة لا تُبنى إلا من محتوى مميِّز فعلاً:
 * نص حرفي، أو mediaKey/fileSha256 للوسائط (يولّدهما المُرسل لكل رسالة
 * على حدة)، أو اسم ملف + حجمه. بلا مميِّز قوي لا بصمة — فلا دمج خاطئ
 * لرسالتين مختلفتين في الثانية نفسها.
 */
export function rawMessageContentSignature(m: any): string | null {
  const msgObj = unwrapRawMessage(m);
  if (!msgObj) return null;
  const text = msgObj.conversation || msgObj.extendedTextMessage?.text;
  if (typeof text === 'string' && text) {
    // التطبيع: التوقيع الملصوق بذيل إحدى النسختين لا يكسر تطابق التوأم —
    // تُقارن الرسائل بنصّها بعد فصل التوقيع بنفس مستخرج العرض المعتمد
    // (دليل المالك 19:06: توأم «m» بقي لأن نسخة حملت التوقيع وأخرى لا).
    const ex = extractSignatureFromBody(text);
    return `t:${ex ? ex.body : text}`;
  }
  for (const kind of MEDIA_KINDS) {
    const media = msgObj[kind];
    if (!media) continue;
    const strong = media.mediaKey || media.fileSha256 || media.fileEncSha256;
    if (strong) return `m:${kind}:${strong}`;
    if (kind === 'documentMessage' && media.fileName) {
      return `m:${kind}:${media.fileName}:${media.fileLength || ''}:${media.caption || ''}`;
    }
    if (media.caption) return `m:${kind}:cap:${media.caption}`;
    return null;
  }
  return null;
}

/** نوع الوسائط في رسالة خام (أول نوع حاضر)، أو null إن لم تكن وسائط */
export function rawMediaKind(m: any): string | null {
  const msgObj = unwrapRawMessage(m);
  if (!msgObj) return null;
  for (const kind of MEDIA_KINDS) {
    if (msgObj[kind]) return kind;
  }
  return null;
}

/**
 * حالة وسائط رسالة خام: ‎'content'‎ إن حملت ما يُعرَض فعلاً (رابط أو مفتاح
 * وسائط أو بصمة ملف أو تعليق أو اسم مستند)، و‎'shell'‎ إن كان كائن الوسائط
 * حاضراً بلا أيٍّ من ذلك — قشرة فارغة تصل أحياناً عبر الخط الثاني فتُرسم
 * فقاعة بيضاء خالية (شبح صورة 02:18). ‎null‎ لغير الوسائط.
 */
export function rawMediaState(m: any): 'content' | 'shell' | null {
  const msgObj = unwrapRawMessage(m);
  if (!msgObj) return null;
  for (const kind of MEDIA_KINDS) {
    const media = msgObj[kind];
    if (!media) continue;
    const hasContent =
      media.url ||
      media.directPath ||
      media.mediaKey ||
      media.fileSha256 ||
      media.fileEncSha256 ||
      (typeof media.caption === 'string' && media.caption) ||
      (kind === 'documentMessage' && media.fileName);
    return hasContent ? 'content' : 'shell';
  }
  return null;
}

/**
 * مفتاح تجميع «التوأم القشري»: الثانية + نوع الوسائط داخل الخيط المدمج
 * نفسه. يُستخدم فقط مع قاعدة صارمة (نسخة محتوى واحدة بالضبط وباقي
 * المجموعة قشرات متوافقة المُرسل) — انظر تمريرة القشرة في
 * mapEvolutionMessages.
 */
export function rawShellTwinKey(m: any): string | null {
  const ts = Number(m?.messageTimestamp || 0);
  if (!ts) return null;
  const kind = rawMediaKind(m);
  if (!kind) return null;
  return `${ts}|${kind}`;
}

/**
 * توافق مُرسل القشرة مع مُرسل نسخة المحتوى: نفس الرقم، أو القشرة نفسها
 * من خطّ من خطوطنا (توأمها نسخة المحتوى الصادرة/الواصلة عبر خطّنا
 * الآخر)، أو هوية ‎@lid‎ غير قابلة للحسم. قشرة مشارك أجنبي بجانب وسائط
 * غيره في الثانية نفسها لا تتوافق — فلا تُحذف.
 */
function shellSenderCompatible(shell: any, content: any, ownPhoneDigits?: Set<string>): boolean {
  const sDigits = digitsOf(shell?.key?.participant) || digitsOf((shell?.key as any)?.participantAlt);
  const cDigits = digitsOf(content?.key?.participant) || digitsOf((content?.key as any)?.participantAlt);
  if (sDigits && cDigits && sDigits === cDigits) return true;
  if (rawSenderIsOwnLine(shell, ownPhoneDigits)) return true;
  if (String(shell?.key?.participant || '').includes('@lid')) return true;
  return false;
}

/**
 * رمز مُرسل موحّد لمفاتيح إزالة التكرار: خطّنا = ‎'me'‎ دائماً. للمشارك
 * ‎@lid‎ يُفضَّل رقم البديل الهاتفي على أرقام الـ lid نفسها — فنسخة تصل
 * بهوية lid ونسخة تصل برقم الهاتف تحصّلان الرمز نفسه.
 */
export function rawDedupSenderToken(m: any, ownPhoneDigits?: Set<string>): string {
  if (rawSenderIsOwnLine(m, ownPhoneDigits)) return 'me';
  const participant = String(m?.key?.participant || '');
  if (participant.includes('@lid')) {
    return digitsOf((m?.key as any)?.participantAlt) || digitsOf(participant) || 'peer';
  }
  return digitsOf(participant) || digitsOf((m?.key as any)?.participantAlt) || 'peer';
}

/**
 * مفتاح إزالة التكرار الاحتياطي بين الخطوط: المرسل (مُسوّى: خطّنا = me)
 * + الطابع الزمني بالثانية + بصمة المحتوى القوية. null = لا مفتاح آمن.
 */
export function rawCrossLineDedupKey(m: any, ownPhoneDigits?: Set<string>): string | null {
  const ts = Number(m?.messageTimestamp || 0);
  if (!ts) return null;
  const sig = rawMessageContentSignature(m);
  if (!sig) return null;
  return `${rawDedupSenderToken(m, ownPhoneDigits)}|${ts}|${sig}`;
}

/** نص الرسالة الخام الحرفي (محادثة أو نص ممتد) أو null */
function rawPlainText(m: any): string | null {
  const msgObj = unwrapRawMessage(m);
  const t = msgObj?.conversation || msgObj?.extendedTextMessage?.text;
  return typeof t === 'string' && t ? t : null;
}

/** نص الرسالة إن كان يحمل توقيعاً ملصوقاً بذيله، وإلا null */
function rawTextCarryingSignature(m: any): string | null {
  const t = rawPlainText(m);
  if (!t) return null;
  return extractSignatureFromBody(t) ? t : null;
}

/** استبدال نص رسالة خام (للحقول المباشرة فقط — المغلفات تُترك كما هي) */
function withRawPlainText(m: any, newText: string): any {
  const msg = m?.message;
  if (!msg) return m;
  if (typeof msg.conversation === 'string') {
    return { ...m, message: { ...msg, conversation: newText } };
  }
  if (typeof msg.extendedTextMessage?.text === 'string') {
    return { ...m, message: { ...msg, extendedTextMessage: { ...msg.extendedTextMessage, text: newText } } };
  }
  return m;
}

/**
 * أغنى الحقول عند دمج توأمين: إن حملت النسخة المحذوفة التوقيع في نصّها
 * ونصّ الناجية بلا توقيع، يرث الناجي نصّ المحذوفة كاملاً — فلا يضيع
 * التوقيع من العرض لأن نسخة الفوز اختيرت لسبب آخر (fromMe/الأسبقية).
 * دالة العرض نفسها سليمة: لا توقيع في body = لا ما يُستخرج.
 */
function enrichRawSignature(survivor: any, donor: any): any {
  const donorText = rawTextCarryingSignature(donor);
  if (!donorText) return survivor;
  if (rawTextCarryingSignature(survivor)) return survivor;
  return withRawPlainText(survivor, donorText);
}

export function mapEvolutionMessages(
  allRawList: any[],
  chatJid: string,
  instanceName: string,
  ownPhoneDigits?: Set<string>
): ChatMessage[] {
  // منع تكرار الرسائل بين الخطوط — مع الحفاظ على fromMe: true إذا وردت من خطنا المُرسل
  const uniqueByKey = new Map<string, any>();
  const uniqueRawMsgs: any[] = [];
  for (const m of allRawList) {
    const k = m.key?.id || m.id;
    if (k) {
      const existing = uniqueByKey.get(k);
      if (existing) {
        if (m.key?.fromMe && !existing.key?.fromMe) {
          existing.key = { ...(existing.key || {}), fromMe: true };
          existing._originInstance = m._originInstance || existing._originInstance;
        }
        continue;
      }
      const copy = { ...m, key: m.key ? { ...m.key } : undefined };
      uniqueByKey.set(k, copy);
      uniqueRawMsgs.push(copy);
    } else {
      uniqueRawMsgs.push(m);
    }
  }

  // إزالة التكرار الاحتياطية بين الخطوط: نفس الرسالة الفيزيائية قد تصل
  // عبر الخطين بمعرّفين مختلفين فلا يلتقطها مفتاح واتساب وحده — تُدمج
  // ببصمة (مرسل + ثانية + محتوى قوي)، والنسخة الصادرة (fromMe) تغلب
  // لأن خطّها هو المالك الفعلي للرسالة (منه تُنفَّذ العمليات).
  const byDedupKey = new Map<string, number>();
  const dedupedRawMsgs: any[] = [];
  for (const m of uniqueRawMsgs) {
    const dk = rawCrossLineDedupKey(m, ownPhoneDigits);
    if (!dk) {
      dedupedRawMsgs.push(m);
      continue;
    }
    const at = byDedupKey.get(dk);
    if (at === undefined) {
      byDedupKey.set(dk, dedupedRawMsgs.length);
      dedupedRawMsgs.push(m);
      continue;
    }
    const kept = dedupedRawMsgs[at];
    if (m.key?.fromMe && !kept.key?.fromMe) {
      dedupedRawMsgs[at] = enrichRawSignature({ ...m, key: m.key ? { ...m.key } : undefined }, kept);
    } else {
      dedupedRawMsgs[at] = enrichRawSignature(kept, m);
    }
  }

  // فرصة ثانية لتوأم ‎@lid‎ (دليل المالك 19:06): نسخة تصل بهوية ‎@lid‎
  // بلا بديل هاتفي لا يمكن إثبات خطّها، فرمز مرسلها لا يساوي ‎'me'‎ ولو
  // كانت رسالة خطّنا فعلياً. إن تطابقت مع نسخة ‎'me'‎ في (الثانية +
  // النص المُطبَّع) وكانتا نسختين فقط، تُدمج فيها — فالنص نفسه في
  // الثانية نفسها من خطّنا ومن هوية مجهولة داخل مجموعة خطّنا عضو فيها
  // هو التوأم لا رسالة أجنبية.
  {
    const byTextKey = new Map<string, number[]>();
    dedupedRawMsgs.forEach((m, i) => {
      const sig = rawMessageContentSignature(m);
      if (!sig || !sig.startsWith('t:')) return;
      const ts = Number(m?.messageTimestamp || 0);
      if (!ts) return;
      const k = `${ts}|${sig}`;
      const arr = byTextKey.get(k) || [];
      arr.push(i);
      byTextKey.set(k, arr);
    });
    const dropIdx = new Set<number>();
    byTextKey.forEach((idxs: number[]) => {
      if (idxs.length !== 2) return;
      const aMe = rawDedupSenderToken(dedupedRawMsgs[idxs[0]], ownPhoneDigits) === 'me';
      const bMe = rawDedupSenderToken(dedupedRawMsgs[idxs[1]], ownPhoneDigits) === 'me';
      if (aMe === bMe) return;
      const meIdx = aMe ? idxs[0] : idxs[1];
      const otherIdx = aMe ? idxs[1] : idxs[0];
      const other = dedupedRawMsgs[otherIdx];
      const participant = String(other?.key?.participant || '');
      if (!participant.includes('@lid') || (other?.key as any)?.participantAlt) return;
      dedupedRawMsgs[meIdx] = enrichRawSignature(dedupedRawMsgs[meIdx], other);
      dropIdx.add(otherIdx);
    });
    if (dropIdx.size > 0) {
      const afterLid = dedupedRawMsgs.filter((_, i) => !dropIdx.has(i));
      dedupedRawMsgs.length = 0;
      dedupedRawMsgs.push(...afterLid);
    }
  }

  // تمريرة «التوأم القشري» (دليل المالك 2026-12-01 19:03): نسخة الخط
  // الثاني من وسائط قد تصل قشرةً فارغة — بلا رابط ولا mediaKey ولا بصمة —
  // فتعجز البصمة القوية عن دمجها وتبقى فقاعة شبحية فارغة بجانب النسخة
  // الكاملة. القاعدة الصارمة: داخل (ثانية + نوع وسائط) واحدة، إن وُجدت
  // نسخة محتوى واحدة بالضبط وبقية المجموعة قشرات فارغة متوافقة المُرسل،
  // تُحذف القشرات وتبقى نسخة المحتوى. نسختا محتوى مختلفتان لا تُدمجان
  // أبداً هنا، وقشرة بلا توأم محتوى تبقى كما هي (قد تكون وسائط فشل
  // تحميلها فعلاً ولا دليل على ازدواجها).
  {
    const twinGroups = new Map<string, number[]>();
    dedupedRawMsgs.forEach((m, i) => {
      const k = rawShellTwinKey(m);
      if (!k) return;
      const arr = twinGroups.get(k) || [];
      arr.push(i);
      twinGroups.set(k, arr);
    });
    const dropIdx = new Set<number>();
    twinGroups.forEach((idxs: number[]) => {
      if (idxs.length < 2) return;
      const contentIdxs = idxs.filter((i: number) => rawMediaState(dedupedRawMsgs[i]) === 'content');
      if (contentIdxs.length !== 1) return;
      const keepIdx = contentIdxs[0];
      const shellIdxs = idxs.filter((i: number) => i !== keepIdx && rawMediaState(dedupedRawMsgs[i]) === 'shell');
      if (shellIdxs.length !== idxs.length - 1) return;
      const keptMsg = dedupedRawMsgs[keepIdx];
      if (!shellIdxs.every((i: number) => shellSenderCompatible(dedupedRawMsgs[i], keptMsg, ownPhoneDigits))) return;
      // ملكية العمليات: إن حملت قشرةٌ محذوفة fromMe والنسخة المحفوظة لا
      // تحمله، يُنقل إليها (خطّ القشرة هو المالك الفعلي للرسالة).
      for (const i of shellIdxs) {
        const shell = dedupedRawMsgs[i];
        if (shell.key?.fromMe && !keptMsg.key?.fromMe) {
          dedupedRawMsgs[keepIdx] = {
            ...keptMsg,
            key: keptMsg.key ? { ...keptMsg.key, fromMe: true } : keptMsg.key,
            _originInstance: shell._originInstance || keptMsg._originInstance,
          };
        }
        dropIdx.add(i);
      }
    });
    if (dropIdx.size > 0) {
      const afterShell = dedupedRawMsgs.filter((_, i) => !dropIdx.has(i));
      dedupedRawMsgs.length = 0;
      dedupedRawMsgs.push(...afterShell);
    }
  }
  uniqueRawMsgs.length = 0;
  uniqueRawMsgs.push(...dedupedRawMsgs);

  // ترتيب الرسائل زمنياً تصاعدياً
  uniqueRawMsgs.sort((a, b) => (a.messageTimestamp || 0) - (b.messageTimestamp || 0));

  // WP6: حقائق التفاعلات ومعرّفات المحذوفة للجميع تُجمع أثناء التحويل ثم تُطوى
  const reactionFacts: ReactionFact[] = [];
  const revokedTargetIds = new Set<string>();
  // بند 10: نصوص التعديلات بهدفها (مفتاح واتساب للرسالة الأصلية)
  const editedTextsByTargetId = new Map<string, string>();

  const mappedAll = uniqueRawMsgs.map((m: any, msgIdx: number) => {
    const participantDigits = digitsOf(m.key?.participant || m.participant || '');
    // قاعدة مجموعة العرض: الهوية البديلة (participantAlt) تُفحص أيضاً —
    // حين يكون المشارك ‎@lid لا تحمل هويته رقم الهاتف، والبديل يحمله.
    const isOwnLineParticipant = rawSenderIsOwnLine(m, ownPhoneDigits);
    const fromMe = Boolean(m.key?.fromMe || isOwnLineParticipant);
    let text = ``;
    let mediaType: any = `text`;
    const msgKeyId: string | undefined = m.key?.id || undefined;
    let docFileName: string | undefined = undefined;
    let isForwarded = false;
    let replyTo: { id: string; sender_name: string; body: string } | undefined = undefined;
    let locationData: ChatMessage['location_data'] = undefined;
    let contactData: ChatMessage['contact_data'] = undefined;
    let linkPreview: ChatMessage['link_preview'] = undefined;

    if (m.message) {
      // م8: فتح أغلفة واتساب — الملصقات و"عرض لمرة واحدة" والرسائل المؤقتة مغلفة
      const msgObj =
        m.message.viewOnceMessageV2?.message ||
        m.message.viewOnceMessageV2Extension?.message ||
        m.message.viewOnceMessage?.message ||
        m.message.ephemeralMessage?.message ||
        m.message.documentWithCaptionMessage?.message ||
        m.message;
      // WP6 (G19): رسالة تفاعل — لا تُنشئ فقاعة؛ تُطوى على رسالتها الهدف
      if (msgObj.reactionMessage) {
        const targetId = msgObj.reactionMessage.key?.id;
        if (targetId) {
          reactionFacts.push({
            targetId,
            emoji: msgObj.reactionMessage.text || '',
            senderKey: fromMe ? 'me' : (m.key?.participant || m.key?.participantAlt || chatJid),
            senderName: fromMe ? 'أنا' : (meaningfulName(m.pushName) || (() => {
              const d = String((m.key as any)?.participantAlt || m.key?.participant || (m.key as any)?.remoteJidAlt || '').split('@')[0].replace(/\D/g, '');
              return d.length >= 7 ? `+${d}` : 'مشارك';
            })()),
            mine: fromMe,
          });
        }
        return null;
      }
      // WP6 (G20): بروتوكول حذف للجميع (REVOKE = 0) — شاهدة على الهدف لا فقاعة
      if (msgObj.protocolMessage && (Number(msgObj.protocolMessage.type) === 0 || String(msgObj.protocolMessage.type).toUpperCase() === 'REVOKE')) {
        if (msgObj.protocolMessage.key?.id) revokedTargetIds.add(msgObj.protocolMessage.key.id);
        return null;
      }
      if ((m.is_revoked || m.messageStubType === 'REVOKE' || Number(m.messageStubType) === 1) && msgKeyId) revokedTargetIds.add(msgKeyId);
      // بند 10: بروتوكول تعديل رسالة (MESSAGE_EDIT = 14) — يُطبَّق
      // على الهدف في التمريرة الأخيرة ويُعلَّم «معدّلة»، ولا يُرسم فقاعة
      if (msgObj.protocolMessage && Number(msgObj.protocolMessage.type) === 14) {
        const targetId = msgObj.protocolMessage.key?.id;
        const em = msgObj.protocolMessage.editedMessage;
        const editedText =
          em?.conversation ||
          em?.extendedTextMessage?.text ||
          em?.imageMessage?.caption ||
          em?.videoMessage?.caption ||
          em?.documentMessage?.caption ||
          '';
        if (targetId) editedTextsByTargetId.set(targetId, editedText);
        return null;
      }
      isForwarded = extractIsForwarded(msgObj);
      const ctx = extractContextInfo(msgObj);
      if (ctx?.quotedMessage) {
        const qm = ctx.quotedMessage;
        const qText = qm.conversation || qm.extendedTextMessage?.text || qm.imageMessage?.caption || qm.documentMessage?.fileName || (qm.imageMessage ? 'صورة' : qm.audioMessage ? 'رسالة صوتية' : qm.videoMessage ? 'فيديو' : 'رسالة مقتبسة');
        const qAlt = (ctx as any).participantAlt as string | undefined;
        const qSender = meaningfulName((ctx as any).participantName) || (qAlt && qAlt.endsWith('@s.whatsapp.net') ? `+${qAlt.replace(/\D/g, '')}` : 'مشارك');
        replyTo = {
          id: ctx.stanzaId || '',
          sender_name: qSender,
          body: qText,
        };
      }
      if (msgObj.conversation) {
        text = msgObj.conversation;
      } else if (msgObj.extendedTextMessage?.text) {
        text = msgObj.extendedTextMessage.text;
        const ext = msgObj.extendedTextMessage;
        if (ext.title || ext.description || ext.canonicalUrl || ext.matchedText) {
          let dom = '';
          try {
            const rawUrl = ext.canonicalUrl || ext.matchedText || '';
            if (rawUrl) dom = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`).hostname;
          } catch { /* ignore */ }
          linkPreview = {
            title: ext.title || undefined,
            description: ext.description || undefined,
            url: ext.canonicalUrl || ext.matchedText || undefined,
            domain: dom || undefined,
          };
        }
      } else if (msgObj.imageMessage) {
        mediaType = `image`;
        text = msgObj.imageMessage.caption || ``;
      } else if (msgObj.documentMessage) {
        mediaType = `document`;
        docFileName = msgObj.documentMessage.fileName || msgObj.documentMessage.title || undefined;
        text = docFileName || msgObj.documentMessage.caption || `مستند`;
      } else if (msgObj.audioMessage) {
        mediaType = `audio`;
        text = ``;
      } else if (msgObj.videoMessage) {
        mediaType = `video`;
        text = msgObj.videoMessage.caption || ``;
      } else if (msgObj.stickerMessage) {
        mediaType = `sticker`;
        text = ``;
      } else if (msgObj.locationMessage || msgObj.liveLocationMessage) {
        mediaType = `location`;
        const loc = msgObj.locationMessage || msgObj.liveLocationMessage;
        locationData = {
          latitude: Number(loc.degreesLatitude || 0),
          longitude: Number(loc.degreesLongitude || 0),
          name: loc.name || undefined,
          address: loc.address || undefined,
        };
        text = loc.name || loc.address || `موقع مُشارك`;
      } else if (msgObj.contactMessage || msgObj.contactsArrayMessage) {
        mediaType = `contact`;
        const cm = msgObj.contactMessage || msgObj.contactsArrayMessage?.contacts?.[0];
        const vcard = cm?.vcard || '';
        const telMatch = typeof vcard === 'string' ? vcard.match(/TEL[^:]*:([^\r\n]+)/i) : null;
        contactData = {
          displayName: cm?.displayName || `جهة اتصال`,
          phone: telMatch ? telMatch[1].trim() : undefined,
          vcard: vcard || undefined,
        };
        text = contactData.displayName;
      } else if (msgObj.pollCreationMessage || msgObj.pollCreationMessageV2 || msgObj.pollCreationMessageV3) {
        mediaType = `poll`;
        const pollObj = msgObj.pollCreationMessage || msgObj.pollCreationMessageV2 || msgObj.pollCreationMessageV3;
        text = pollObj?.name || `استطلاع رأي`;
      } else if (msgObj.pollUpdateMessage) {
        mediaType = `poll`;
        text = `استطلاع رأي تفاعلي`;
      } else if (m.messageType) {
        text = m.messageType.includes(`poll`) ? `استطلاع رأي` : ``;
      }
    }

    let timeStr = ``;
    if (m.messageTimestamp) {
      const date = new Date(m.messageTimestamp * 1000);
      timeStr = date.toLocaleTimeString(`en-GB`, { hour: `2-digit`, minute: `2-digit` });
    }

    return {
      id: msgKeyId || m.id || `msg-${chatJid}-${m.messageTimestamp || 0}-${msgIdx}`, // معرّف ثابت — العشوائي كان يغيّر البصمة فيُعاد الرسم
      msg_key_id: msgKeyId,
      key_from_me: fromMe,
      key_participant: m.key?.participant || undefined,
      key_participant_alt: (m.key as any)?.participantAlt || (m.key as any)?.remoteJidAlt || undefined,
      conversation_id: chatJid,
      chat_jid: chatJid,
      direction: fromMe ? `out` : `in`,
      body: text || (mediaType !== `text` ? `` : `(رسالة)`),
      media_type: mediaType,
      media_url: undefined,
      file_name: docFileName,
      sender_name: fromMe
        ? `أنا`
        : (meaningfulName(m.pushName) ||
          (() => {
            const d = String((m.key as any)?.participantAlt || m.key?.participant || (m.key as any)?.remoteJidAlt || chatJid || '')
              .split('@')[0]
              .replace(/\D/g, '');
            return d.length >= 7 ? `+${d}` : `مشارك`;
          })()),
      // PLAYED = شُغّلت رسالة صوتية عند الطرف الآخر (WP5 — حالة الإيصال السادسة، عرض فقط)
      // P3: التحويل الكامل في mapEvolutionOutgoingStatus (sent/delivered/read/played متميزة)
      status: fromMe ? mapEvolutionOutgoingStatus(m.status) : `delivered`,
      line_id: m._originInstance || instanceName,
      created_at: timeStr || `الآن`,
      // طابع زمني رقمي (مللي ثانية) — إضافي اختياري لدالة التجميع groupMessages (القسم 8)
      ts: m.messageTimestamp ? m.messageTimestamp * 1000 : undefined,
      // WP6: وسم «محوّلة» من سياق المحتوى
      is_forwarded: isForwarded || undefined,
      reply_to: replyTo,
      location_data: locationData,
      contact_data: contactData,
      link_preview: linkPreview,
    } as ChatMessage;
  });

  const mapped = (mappedAll.filter(Boolean) as ChatMessage[]).map((m) => {
    if (m.msg_key_id && revokedTargetIds.has(m.msg_key_id)) return { ...m, is_deleted: true, deleted_kind: 'for_everyone' as const, body: '', media_url: undefined };
    if (m.msg_key_id && editedTextsByTargetId.has(m.msg_key_id)) {
      const editedText = editedTextsByTargetId.get(m.msg_key_id) || '';
      return { ...m, is_edited: true, body: editedText || m.body };
    }
    return m;
  });

  return foldReactions(mapped, reactionFacts);
}

/* ═══════════════ مصالحة الجلب مع الحالة السابقة (إصلاح ازدواج العرض) ═══════════════
 *
 * دليل المالك الحي (2026-12-01 20:03، test5): رسالة مخزّنة مرة واحدة ظهرت
 * مرتين في الخيط. التحقيق أثبت أن mapEvolutionMessages نفسه سليم على
 * البيانات الحقيقية (مفتاح واتساب واحد لكل نسخ الخطوط)، وأن الازدواج
 * يدخل من طبقة الحالة في useMessages:
 *   (1) الفقاعة المحلية المتفائلة للإرسال (msg-/queued-/media-/sent-batch-)
 *       كانت تُحفَظ في كل تحديث بلا أي مطابقة مع النسخة الحقيقية الواصلة
 *       من الجلب — لأن معرّفها المحلي لا يساوي مفتاح واتساب أبداً، وشرط
 *       «متفائلة» كان يكفي وحده لإبقائها إلى الأبد.
 *   (2) شرط «حديثة (<20s)» كان يُبقي حتى الرسائل المجلوبة الحقيقية إن
 *       غابت عن نافذة الجلب الجديد (اختلاف نافذة آخر 50 بين الخطين أو
 *       تغيّر منظور الجلب) — فتُعرَض بجانب نسختها الجديدة.
 * القواعد هنا: القائمة المجلوبة هي الحقيقة الوحيدة للرسائل غير المحلية؛
 * والمحلية تبقى فقط حتى تُطابَق (بهوية واتساب إن عُرفت، أو بالمحتوى
 * والزمن) أو حتى ينقضي سقف عمر قصير — و«في الطابور/تُرسَل» تبقى حتى
 * تُغسَل فعلاً.
 */

const LOCAL_ID_PREFIXES = ['msg-', 'queued-', 'media-', 'sent-batch-', 'voice-'] as const;

/** هل الرسالة إدراج محلي متفائل (أُنشئ في الواجهة قبل/أثناء الإرسال)؟ */
export function isLocalInsertMessage(m: ChatMessage): boolean {
  if (typeof m?.id === 'string' && LOCAL_ID_PREFIXES.some((p) => m.id.startsWith(p))) return true;
  // حالة إرسال معلّقة بلا مفتاح واتساب = محلية؛ المجلوبة تحمل مفتاحها دائماً
  // (حالة PENDING الخام تُرسم 'sending' أيضاً فلا تكفي وحدها دليلاً).
  return (m?.status === 'sending' || m?.status === 'queued') && !m?.msg_key_id;
}

/** نص مُطبَّع للمطابقة: الجسم بعد فصل أي ذيل توقيع ملصوق */
function normalizedMatchBody(m: ChatMessage): string {
  const raw = String(m?.body || '');
  const ex = extractSignatureFromBody(raw);
  return (ex ? ex.body : raw).trim();
}

/** هل تُطابِع رسالةٌ مجلوبة رسالةً محلية (النسخة الحقيقية للإدراج المحلي)؟ */
function mappedMatchesLocal(local: ChatMessage, cand: ChatMessage): boolean {
  if (cand.direction !== 'out') return false;
  if (local.msg_key_id && (cand.id === local.msg_key_id || cand.msg_key_id === local.msg_key_id)) return true;
  const lt = typeof local.ts === 'number' ? local.ts : null;
  const ct = typeof cand.ts === 'number' ? cand.ts : null;
  if ((local.media_type || 'text') === 'text' && (cand.media_type || 'text') === 'text') {
    const lb = normalizedMatchBody(local);
    if (!lb || lb !== normalizedMatchBody(cand)) return false;
    if (lt === null || ct === null) return true;
    return Math.abs(ct - lt) <= 120_000;
  }
  // وسائط: نفس النوع ونافذة زمنية ضيقة (الإرسال المتسلسل يجعل الالتباس شبه مستحيل)
  if (local.media_type !== cand.media_type) return false;
  if (lt === null || ct === null) return false;
  return Math.abs(ct - lt) <= 15_000;
}

/** سقف بقاء إدراج محلي غير مُطابَق بحالة «أُرسلت» — بعدها يُحذف (وصلت نسخته أو لم تصل) */
const LOCAL_SENT_MAX_AGE_MS = 180_000;

/**
 * دمج نتيجة جلب جديدة مع الحالة السابقة: المجلوب يحكم، والمحلي غير
 * المُطابَق وحده يُرحَّل. لا تُرحَّل أي رسالة مجلوبة سابقة غير موجودة في
 * الجلب الجديد — غيابها يعني خروجها من النافذة أو تغيّر منظورها، وإبقاؤها
 * هو ما رسم النسخة الثانية بجانب الجديدة.
 */
export function reconcileFetchedMessages(
  prev: ChatMessage[],
  mapped: ChatMessage[],
  chatJid: string,
  now: number
): ChatMessage[] {
  const nextMapped = preserveRevokedOnReconcile(prev, mapped);
  const mappedKeys = new Set(nextMapped.flatMap((m) => [m.id, m.msg_key_id].filter(Boolean) as string[]));
  const keptLocals = prev.filter((m) => {
    if (m.chat_jid !== chatJid || m.direction !== 'out') return false;
    if (!isLocalInsertMessage(m)) return false;
    if (mappedKeys.has(m.id) || (m.msg_key_id && mappedKeys.has(m.msg_key_id))) return false;
    if (nextMapped.some((cand) => mappedMatchesLocal(m, cand))) return false;
    if (m.status === 'sending' || m.status === 'queued') return true;
    const age = typeof m.ts === 'number' ? now - m.ts : Number.POSITIVE_INFINITY;
    return age < LOCAL_SENT_MAX_AGE_MS;
  });
  if (keptLocals.length === 0) return nextMapped;
  const combined = [...nextMapped, ...keptLocals];
  combined.sort((a, b) => {
    const ta = typeof a.ts === 'number' ? a.ts : Number.MAX_SAFE_INTEGER;
    const tb = typeof b.ts === 'number' ? b.ts : Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });
  return combined;
}

/**
 * حسم قوائم الخطوط الفعّالة عند فشل جلب خطٍّ ما: فشل/فراغ مفاجئ لخطٍّ له
 * سجلّات معروفة في هذه الجلسة لا يمحو منظوره — تُستعاد آخر قائمة ناجحة
 * له، فلا تنقلب جهات الرسائل ولا تختفي رسائل خطٍّ كامل بسبب عطل عابر في
 * Evolution. النجاح بسجلّات يُحدِّث الذاكرة دائماً.
 */
export function resolveEffectiveLineLists(
  cached: Map<string, any[]> | undefined,
  fresh: Map<string, any[] | null>
): { effective: Map<string, any[]>; nextCache: Map<string, any[]> } {
  const effective = new Map<string, any[]>();
  const nextCache = new Map<string, any[]>(cached);
  fresh.forEach((list, inst) => {
    if (list && list.length > 0) {
      effective.set(inst, list);
      nextCache.set(inst, list);
      return;
    }
    const prevList = cached?.get(inst);
    if (prevList && prevList.length > 0) {
      effective.set(inst, prevList);
      return;
    }
    if (list) effective.set(inst, list);
  });
  return { effective, nextCache };
}
