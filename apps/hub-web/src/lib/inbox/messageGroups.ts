/**
 * تجميع الرسائل المتتالية — عرض بحت (القسم 8 من الخطة، المرحلة 8).
 *
 * دالة نقية: لا تعدّل المصفوفة ولا الرسائل. شرط الضم: المرسل نفسه، الاتجاه
 * نفسه، الفاصل أقل من 5 دقائق، نفس اليوم، لا رسالة نظام بينهما، ولا رد
 * مقتبس يقطعها. رسالة بحالة غير عادية (قيد الإرسال/فاشلة/محلية متفائلة/
 * محددة/في بحث) تُعرض بكامل بياناتها دائماً (مجموعة منفردة قاطعة).
 *
 * مفتاح الإطفاء الفوري: MESSAGE_GROUPING_ENABLED — يبقى مُطفأً حتى تتم
 * المقارنة على محادثات حقيقية قبل التفعيل (شرط القسم 8 نفسه)، فلا يتغير
 * أي عرض قائم بهذه المرحلة؛ الدالة جاهزة ومختبَرة بانتظار قرار التفعيل.
 */
import type { ChatMessage } from '../../types';

/** مفتاح تشغيل التجميع البصري — مُطفأ عمداً حتى مقارنة القسم 8 على بيانات حقيقية */
export const MESSAGE_GROUPING_ENABLED = false;

/** أقصى فاصل زمني داخل المجموعة الواحدة: أقل من 5 دقائق */
export const MESSAGE_GROUP_MAX_GAP_MS = 5 * 60 * 1000;

export interface MessageGroup {
  /** معرّف المجموعة = معرّف أول رسالة فيها */
  id: string;
  direction: ChatMessage['direction'];
  senderKey: string;
  messages: ChatMessage[];
}

/** مفتاح هوية المرسل: الصادرة كلها «أنا»، والواردة بهوية العضو في المجموعة أو اسم المرسل */
export function messageSenderKey(msg: ChatMessage): string {
  if (msg.direction === 'out') return 'me';
  return msg.key_participant || msg.sender_name || 'peer';
}

/** هل تُعرض الرسالة بكامل بياناتها دائماً فلا تنضم لأي مجموعة؟ */
export function isStandaloneMessage(msg: ChatMessage, standaloneIds?: ReadonlySet<string>): boolean {
  if (standaloneIds?.has(msg.id)) return true; // محددة أو ظاهرة في بحث
  if (msg.reply_to) return true; // رد مقتبس يقطع التجميع
  if ((msg as any).is_system) return true; // رسالة نظام
  if (msg.id.startsWith('msg-')) return true; // محلية متفائلة (قيد الإرسال)
  // الحالات المستقرة فقط قابلة للضم؛ queued/sending/failed تُعرض كاملة
  return msg.status !== 'sent' && msg.status !== 'delivered' && msg.status !== 'read';
}

function sameLocalDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

/**
 * يجمّع الرسائل المتتالية في مجموعات عرض. الترتيب محفوظ كما ورد.
 * كل رسالة تحتفظ بمعرفها وإجراءاتها ووقتها — التجميع لا يبتلع أي رسالة.
 */
export function groupMessages(
  messages: ChatMessage[],
  standaloneIds?: ReadonlySet<string>
): MessageGroup[] {
  const groups: MessageGroup[] = [];
  let current: MessageGroup | null = null;
  let currentStandalone = true;
  let lastTs: number | undefined;

  for (const msg of messages) {
    const standalone = isStandaloneMessage(msg, standaloneIds);
    const senderKey = messageSenderKey(msg);

    const canJoin =
      !standalone &&
      !currentStandalone &&
      current !== null &&
      current.direction === msg.direction &&
      current.senderKey === senderKey &&
      lastTs !== undefined &&
      msg.ts !== undefined &&
      msg.ts - lastTs >= 0 &&
      msg.ts - lastTs < MESSAGE_GROUP_MAX_GAP_MS &&
      sameLocalDay(lastTs, msg.ts);

    if (canJoin && current) {
      current.messages.push(msg);
    } else {
      current = { id: msg.id, direction: msg.direction, senderKey, messages: [msg] };
      groups.push(current);
      currentStandalone = standalone;
    }
    lastTs = msg.ts;
  }

  return groups;
}
