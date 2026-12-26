'use client';

/**
 * خط إرسال الرسائل (WP10 — استخراج بنيوي من NativeChatInbox):
 * بناء التوقيع، الإرسال الفعلي، بوابة الإرسال (حارس المخاطر/ساعات
 * الهدوء)، الردود الجاهزة، وبدء محادثة جديدة — حرفياً كما كان.
 * منطق الإرسال نفسه لم يُمسّ (قاعدة الخطة: hub.messages + الإرسال).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isQuietHoursNow } from '../../../lib/inbox/time';
import { attemptTextSend, MemorySendQueue } from '../../../lib/inbox/sendQueue';
import { resolveSendText } from '../../../lib/inbox/signatureSend';
import {
  hasTextStyling,
  styleSignatureText,
  type SignatureAppearance,
} from '../../../lib/signatures/appearance';
import { AR } from '../../../lib/i18n/ar';
import type { NewChatStartPayload } from './NewChatDialog';
import { toast } from '../../common/Toaster';
import { notify } from '../../overlay/notify';
import type { ChatMessage, ConversationItem } from '../../../types';

export interface UseSendPipelineParams {
  user: any;
  activeConversation: ConversationItem | null;
  selectedInstanceName: string;
  effectiveSendInstance: string;
  sendLineStatus: Map<string, { allowed: boolean; reason: string }>;
  isSuperAdmin: boolean;
  signatureConfig: any;
  staffSignaturesList: any[];
  getLineDisplayTitle: (name: string) => string;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setConversations: React.Dispatch<React.SetStateAction<ConversationItem[]>>;
  replyingToMessage: ChatMessage | null;
  setReplyingToMessage: React.Dispatch<React.SetStateAction<ChatMessage | null>>;
  setComposerText: (v: string) => void;
  inputTextRef: React.MutableRefObject<string>;
  setShowEmojiPicker: React.Dispatch<React.SetStateAction<boolean>>;
  persistDraft: (jid: string, text: string) => void;
  draftsRef: React.MutableRefObject<Record<string, string>>;
  isSending: boolean;
  setIsSending: React.Dispatch<React.SetStateAction<boolean>>;
  isBreakerTripped: boolean;
  setIsBreakerTripped: React.Dispatch<React.SetStateAction<boolean>>;
  consecutiveErrors: number;
  setConsecutiveErrors: React.Dispatch<React.SetStateAction<number>>;
  setQuietConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPendingSendText: React.Dispatch<React.SetStateAction<string>>;
  lockedLinesMap: Record<string, string>;
  fetchChats: (targetInstances?: string[]) => Promise<void>;
  waitForConversationItem: (jid: string) => Promise<ConversationItem | undefined>;
  setActiveConvId: React.Dispatch<React.SetStateAction<string>>;
  fetchMessagesForChat: (chatJid: string, instanceName: string, opts?: any) => Promise<void>;
  setSendingLineInstance: React.Dispatch<React.SetStateAction<string>>;
  includeSignature: boolean;
  selectConvRef: React.MutableRefObject<(id: string) => void>;
  setLockedLinesMap: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  isQuietHoursActive: boolean;
  /** حارس الرد عبر الخطوط (المالك 2026-12-01 21:14) — يُبنى في الصندوق ويُمرَّر */
  resolveCrossLineSend: (sendInstance: string) => Promise<{ proceed: boolean; confirmed: boolean }>;
}

export function useSendPipeline({
  user, activeConversation, selectedInstanceName, effectiveSendInstance,
  sendLineStatus, isSuperAdmin, signatureConfig, staffSignaturesList,
  getLineDisplayTitle, setMessages, setConversations,
  replyingToMessage, setReplyingToMessage, setComposerText, inputTextRef,
  setShowEmojiPicker, persistDraft, draftsRef,
  isSending, setIsSending, isBreakerTripped, setIsBreakerTripped,
  consecutiveErrors, setConsecutiveErrors, setQuietConfirmOpen, setPendingSendText,
  lockedLinesMap, fetchChats, waitForConversationItem, setActiveConvId,
  fetchMessagesForChat, setSendingLineInstance, includeSignature,
  selectConvRef, setLockedLinesMap, isQuietHoursActive,
  resolveCrossLineSend,
}: UseSendPipelineParams) {
  const handleStartNewConversation = async (payload: NewChatStartPayload) => {
    if (isBreakerTripped) throw new Error(AR.newChat.breakerBlocked);
    const jid = `${payload.phone}@s.whatsapp.net`;
    const res = await fetch('/api/conversations/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: payload.phone,
        instance: payload.instance,
        contact_name: payload.contactName,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || AR.newChat.startFailed);

    if (data.existed) {
      await fetchChats();
      const existing = await waitForConversationItem(jid);
      if (existing) selectConvRef.current(existing.id);
      notify({ title: AR.newChat.startedExisting, kind: 'success' });
      return;
    }

    const legacySignature = buildSignature(payload.instance, jid.endsWith('@g.us'));
    const resolvedSend = await resolveSendText({
      text: payload.text,
      line: payload.instance,
      staffId: user?.id,
      legacySignature,
      isGroup: jid.endsWith('@g.us'),
      staffOptOut: !includeSignature,
    });
    const sendRes = await fetch(`/api/evolution/instances/${payload.instance}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: jid,
        text: resolvedSend.textToSend,
        // P8: تأكيد الهدوء في حوار المحادثة الجديدة = تجاوز صريح للحارس الخادمي
        ...(payload.quietConfirmed ? { override_quiet: true } : {}),
        ...(resolvedSend.storedSignature
          ? { signature: resolvedSend.storedSignature, staff_id: user?.id }
          : {}),
      }),
    });
    if (!sendRes.ok) {
      const errData = await sendRes.json().catch(() => ({}));
      const newErrCount = consecutiveErrors + 1;
      setConsecutiveErrors(newErrCount);
      if (newErrCount >= 3) setIsBreakerTripped(true);
      throw new Error(errData.error || AR.newChat.startFailed);
    }
    setConsecutiveErrors(0);
    await fetchChats();
    const created = await waitForConversationItem(jid);
    if (created) selectConvRef.current(created.id);
    notify({ title: AR.newChat.startedNew, kind: 'success' });
  };

  // --- CSAT-1: طلب حلّ المحادثة — «محلولة» لا تُنفَّذ مباشرة (قرار
  // المالك): تُرسل طلباً إلى المشرف، وعند اعتماده فقط تُحلّ المحادثة
  // ويُرسل نموذج رضا العميل. الحالة المحلية لا تتغير قبل الاعتماد. ---
  const buildSignature = useCallback((lineName: string, isGroup = false): string => {
    // المجموعات: الحاكم هو سياسة الخادم (P14 — policy.inGroups بقرار
    // المدير، 2026-12-01) عبر مسار التركيب الخادمي في resolveSendText؛
    // التراجع المحلي لا يركّب للمجموعات شيئاً حتى لا يتسلل توقيع لم
    // تقرّره السياسة عبر أي مسار جانبي.
    if (isGroup) return '';
    if (!includeSignature) return '';
    // مظهر التوقيع (قرار المالك 2026-12-01 21:57): يصله الصندوق من
    // GET /api/signatures (سياسة المدير). عند تفعيل أي تحويل نصي
    // يُبنى الاسم بلا نجومه الافتراضية حتى لا يتضاعف التغليف، ثم
    // يُغلَّف السطر كاملاً بخيارات المدير. بلا مظهر: ناتج اليوم حرفياً.
    const appearance = (signatureConfig as any)?.appearance as SignatureAppearance | undefined;
    const styling = !!appearance && hasTextStyling(appearance);
    if (signatureConfig && signatureConfig.send_mode !== 'disabled') {
      const parts: string[] = [];
      const staffSig = staffSignaturesList.find(
        (s) => s.id === user?.id || s.name === user?.full_name
      );
      // قرار المالك: التوقيع ثلاثي — اسم الموظف / القسم الذي يعمل به / الخط المُرسل منه
      if (signatureConfig.part1?.enabled) {
        parts.push(
          staffSig?.custom_part1 ||
            (styling ? `${user?.full_name || 'خدمة العملاء'}` : `*${user?.full_name || 'خدمة العملاء'}*`)
        );
      }
      if (signatureConfig.part2?.enabled) {
        parts.push(staffSig?.custom_part2 || (staffSig as any)?.department || 'قسم خدمة العملاء');
      }
      if (signatureConfig.part3?.enabled) {
        // قرار المالك: Part 3 دائماً من النظام — اسم خط الإرسال المُختار وقت الإرسال — لا يُعدَّل
        parts.push(`واتساب ${getLineDisplayTitle(lineName)}`);
      }
      if (parts.length > 0) {
        const joined = parts.join(signatureConfig.separator || ' — ');
        return styling ? `\n\n${styleSignatureText(joined, appearance!)}` : `\n\n${joined}`;
      }
      return '';
    }
    return `\n\n*${user?.full_name || 'خدمة العملاء'}* — ${getLineDisplayTitle(lineName)}`;
  }, [includeSignature, signatureConfig, staffSignaturesList, user, getLineDisplayTitle]);

  // ─── P10: طابور الإرسال الذاكري — فشل الشبكة لا يضيّع الرسالة ───
  const sendQueueRef = useRef(new MemorySendQueue());
  const flushingRef = useRef(false);
  const flushSendQueue = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      for (const item of sendQueueRef.current.list()) {
        const attempt = await attemptTextSend(fetch as any, item.url, item.body);
        if (attempt.kind === 'ok') {
          sendQueueRef.current.remove(item.id);
          setMessages((prev) => prev.map((m) => (m.id === item.id ? { ...m, status: 'sent' as const, msg_key_id: attempt.waId || m.msg_key_id } : m)));
        } else if (attempt.kind === 'rejected') {
          // ردّ خادمي نهائي: failed (إعادة المحاولة القائمة من الفقاعة)
          sendQueueRef.current.remove(item.id);
          setMessages((prev) => prev.map((m) => (m.id === item.id ? { ...m, status: 'failed' as const } : m)));
        } else {
          break; // ما زالت الشبكة منقطعة — تبقى البقية في الطابور
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [setMessages]);

  useEffect(() => {
    const onOnline = () => { void flushSendQueue(); };
    window.addEventListener('online', onOnline);
    const iv = setInterval(() => {
      if (sendQueueRef.current.size > 0) void flushSendQueue();
    }, 20000);
    return () => {
      window.removeEventListener('online', onOnline);
      clearInterval(iv);
    };
  }, [flushSendQueue]);

  // ─── اختيار خط الإرسال — حر دائماً؛ الخط غير العضو/غير المصرح يفتح نافذة الحل ───
  const executeSendMessage = async (textToSend: string, opts?: { quietOverride?: boolean }) => {
    if (!activeConversation || isSending) return;

    // C4: حارس خط الإرسال — لا إرسال من خط غير مصرح (خط الوارد فقط أو بمنح مدير)
    if (!isSuperAdmin && sendLineStatus.get(effectiveSendInstance)?.allowed === false) {
      toast({
        title: '⛔ الإرسال من هذا الخط محظور — يلزم إذن المدير',
        body: 'استخدم خط الوارد، أو اطلب إذناً من المدير عبر التنبيه أعلى صندوق الإرسال',
        kind: 'error',
      });
      return;
    }

    // حارس الرد عبر الخطوط (أمر المالك 2026-12-01 21:14): فردية تُردّ
    // من غير خطّها — منعٌ للموظف بتنبيه، وتأكيد صارم للمدير، يُختم في
    // الجسم أدناه (conversation_instance + cross_line_confirmed) فيفرضه
    // الخادم أيضاً. المجموعات معفاة داخل الحارس نفسه.
    const crossLine = await resolveCrossLineSend(effectiveSendInstance);
    if (!crossLine.proceed) return;

    // تدقيق قاطع الدائرة
    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل! تم تعليق الإرسال التلقائي لحماية الخط من الحظر. يرجى إعادة الضبط يدوياً بعد التأكد من صحة الرقم والاتصال.', kind: 'error', durationMs: 8000 });
      return;
    }

    setIsSending(true);

    const effectiveLine = effectiveSendInstance;

    // التوقيع الموحد: تركيب الخادم أولاً (HUB-102) — عند تفعيل مفتاح
    // SIGNATURE_AUTO_COMPOSE يركّب الخادم وحده؛ عند إطفائه (أو أي فشل)
    // يعود الحسم إلى buildSignature المحلي حرفياً كما كان قبل الربط.
    const isGroup = !!activeConversation?.is_group;
    const legacySignature = buildSignature(effectiveLine, isGroup);
    const resolvedSend = await resolveSendText({
      text: textToSend,
      line: effectiveLine,
      staffId: user?.id,
      legacySignature,
      isGroup,
      staffOptOut: !includeSignature,
    });

    const fullMessage = resolvedSend.textToSend;

    // P10: الجسم يُبنى مرة واحدة — إعادة غسل الطابور ترسله حرفياً كما هو
    const sendUrl = `/api/evolution/instances/${effectiveLine}/messages`;
    const sendBody: Record<string, any> = {
      to: activeConversation.chat_jid,
      text: fullMessage,
      // حارس الرد عبر الخطوط: تصريح بخط المحادثة وتأكيد المدير عند
      // العبور — الخادم يعيد الحسم نفسه قبل أي إرسال (21:14)
      ...(activeConversation.line_id ? { conversation_instance: activeConversation.line_id } : {}),
      ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
      // P8: التجاوز الصريح بعد ورقة تأكيد الهدوء — الحارس الخادمي يرفض بدونه
      ...(opts?.quietOverride ? { override_quiet: true } : {}),
      // تركيب الخادم مطبّق فقط: يملأ الخادم عمود messages.signature القائم.
      // المفتاح مُطفأ ⇒ لا حقل يُرسل أصلاً — جسم الطلب مطابق لما قبل الربط حرفياً.
      ...(resolvedSend.storedSignature
        ? { signature: resolvedSend.storedSignature, staff_id: user?.id }
        : {}),
      // م8: الرد المقتبس — الرسالة تُرسل كرد مباشر على الرسالة الأصلية في واتساب
      ...(replyingToMessage
        ? {
            quoted_message_id: replyingToMessage.msg_key_id || replyingToMessage.id,
            quoted_body: replyingToMessage.body || '',
            quoted_from_me: replyingToMessage.key_from_me || replyingToMessage.direction === 'out',
            quoted_participant: replyingToMessage.key_participant,
          }
        : {}),
    };

    try {
      const attempt =
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? ({ kind: 'offline' } as const)
          : await attemptTextSend(fetch as any, sendUrl, sendBody);

      if (attempt.kind === 'ok') {
        // نجاح الإرسال: تصفير أخطاء قاطع الدائرة وقفل خط الإرسال
        setConsecutiveErrors(0);
        setLockedLinesMap((prev) => ({ ...prev, [activeConversation.chat_jid]: effectiveLine }));

        const newMsg: ChatMessage = {
          id: `msg-${Date.now()}`,
          // هوية واتساب الحقيقية من ردّ الإرسال — بها تُطابَق الفقاعة عند
          // الجلب التالي فلا تبقى نسخة شبح بجانب الحقيقية (ازدواج 20:03)
          msg_key_id: attempt.waId,
          ts: Date.now(),
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: textToSend,
          signature: resolvedSend.localSignature,
          media_type: 'text',
          sender_name: user.full_name,
          status: 'sent',
          line_id: effectiveLine,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
          reply_to: replyingToMessage
            ? {
                id: replyingToMessage.msg_key_id || replyingToMessage.id,
                sender_name: replyingToMessage.sender_name,
                body: replyingToMessage.body || '',
              }
            : undefined,
        };

        setMessages((prev) => [...prev, newMsg]);
        setReplyingToMessage(null); // الرد أُرسل — إزالة شريط الاقتباس

        // تحديث حالة المحادثة
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  last_message_text: textToSend,
                  last_message_at: 'الآن',
                  status: c.status === 'open' ? 'in_progress' : c.status,
                }
              : c
          )
        );

        setComposerText('');
        setShowEmojiPicker(false);
        // WP6: الإرسال الناجح يمسح مسودة هذه المحادثة من الخادم والذاكرة
        if (activeConversation?.chat_jid) {
          delete draftsRef.current[activeConversation.chat_jid];
          persistDraft(activeConversation.chat_jid, '');
        }
      } else if (attempt.kind === 'rejected') {
        const newErrCount = consecutiveErrors + 1;
        setConsecutiveErrors(newErrCount);

        if (newErrCount >= 3) {
          setIsBreakerTripped(true);
          toast({ title: `⚡ تحذير قاطع الدائرة (Circuit Breaker): تم إيقاف الإرسال بعد 3 أخطاء متتالية لحماية خط واتساب من الحظر!`, kind: 'error', durationMs: 8000 });
        } else {
          toast({ title: `فشل الإرسال عبر واتساب (محاولة ${newErrCount}/3): ${attempt.error || `HTTP ${attempt.status}`}`, kind: 'error' });
        }
      } else {
        // P10: انقطاع شبكة — الرسالة لا تضيع: متفائلة بحالة queued في
        // الطابور الذاكري، وتُغسل تلقائياً عند عودة الاتصال بنفس الجسم.
        const queuedMsg: ChatMessage = {
          id: `queued-${Date.now()}`,
          ts: Date.now(),
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: textToSend,
          signature: resolvedSend.localSignature,
          media_type: 'text',
          sender_name: user.full_name,
          status: 'queued',
          line_id: effectiveLine,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
          reply_to: replyingToMessage
            ? {
                id: replyingToMessage.msg_key_id || replyingToMessage.id,
                sender_name: replyingToMessage.sender_name,
                body: replyingToMessage.body || '',
              }
            : undefined,
        };
        sendQueueRef.current.add({ id: queuedMsg.id, url: sendUrl, body: sendBody });
        setMessages((prev) => [...prev, queuedMsg]);
        setReplyingToMessage(null);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  last_message_text: textToSend,
                  last_message_at: 'الآن',
                  status: c.status === 'open' ? 'in_progress' : c.status,
                }
              : c
          )
        );
        setComposerText('');
        setShowEmojiPicker(false);
        if (activeConversation?.chat_jid) {
          delete draftsRef.current[activeConversation.chat_jid];
          persistDraft(activeConversation.chat_jid, '');
        }
        toast({ title: 'لا اتصال بالشبكة — حُفظت الرسالة في طابور الإرسال وستُرسل تلقائياً عند عودة الاتصال', kind: 'info', durationMs: 6000 });
      }
    } catch (err: any) {
      const newErrCount = consecutiveErrors + 1;
      setConsecutiveErrors(newErrCount);
      if (newErrCount >= 3) {
        setIsBreakerTripped(true);
      }
      toast({ title: `خطأ في الاتصال أثناء الإرسال: ${err.message}`, kind: 'error' });
    } finally {
      setIsSending(false);
      setQuietConfirmOpen(false);
      setPendingSendText('');
    }
  };

  // ─── م4: منتقي الردود الجاهزة (زر ⚡ أو اختصار "/") ───
  interface CannedQuick { id: string; title: string; body: string; shortcut: string | null; category: string | null; }
  const [cannedList, setCannedList] = useState<CannedQuick[]>([]);
  const [cannedOpen, setCannedOpen] = useState(false);
  const [cannedSearch, setCannedSearch] = useState('');

  // تحميل قائمة الردود الجاهزة مرة واحدة عند فتح الصندوق
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/canned-responses', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        setCannedList(json.data || []);
      } catch { /* صامت */ }
    })();
  }, []);

  /** استبدال متغيرات القالب: {name} اسم العميل، {staff} اسم الموظف الحالي */
  const expandCannedBody = useCallback((body: string): string => {
    const conv = activeConversation;
    return body
      .replace(/\{\{?\s*(?:name|customer|الاسم|اسم|العميل)\s*\}\}?/gi, (conv?.title || '').replace(/^مجموعة.*/, 'الجميع') || 'عميلنا العزيز')
      .replace(/\{\{?\s*(?:staff|الموظف)\s*\}\}?/gi, user?.full_name || 'فريق الدعم');
  }, [activeConversation, user]);

  /** إدراج رد جاهز في صندوق الإرسال مع استبدال المتغيرات + عدّاد الاستخدام */
  const handleInsertCanned = async (item: CannedQuick) => {
    {
      // استبدال الاختصار المكتوب "/" أو الإلحاق في النهاية
      const prev = inputTextRef.current;
      const slashIdx = prev.lastIndexOf('/');
      setComposerText(
        slashIdx >= 0 && prev.slice(slashIdx).startsWith('/')
          ? prev.slice(0, slashIdx) + expandCannedBody(item.body)
          : (prev ? prev + ' ' : '') + expandCannedBody(item.body)
      );
    }
    setCannedOpen(false);
    setCannedSearch('');
    try {
      fetch('/api/canned-responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'use', id: item.id }),
      }).catch(() => {});
    } catch { /* صامت */ }
  };

  // اختصار "/" يفتح المنتقي عندما يكون صندوق الإرسال فارغاً تقريباً
  const handleComposerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === '/' && !cannedOpen && (inputTextRef.current === '' || inputTextRef.current === '/')) {
      e.preventDefault();
      setCannedOpen(true);
    }
  };

  // فحص حارس المخاطر قبل الإرسال (ساعات الهدوء وقاطع الدائرة)
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputTextRef.current.trim();
    if (!trimmed || !activeConversation || isSending) return;

    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! اضغط على زر إعادة ضبط القاطع في الأعلى بعد مراجعة اتصال الخط.', kind: 'error', durationMs: 8000 });
      return;
    }

    // فحص ساعات الهدوء
    if (isQuietHoursActive) {
      setPendingSendText(trimmed);
      setQuietConfirmOpen(true);
      return;
    }

    executeSendMessage(expandCannedBody(trimmed));
  };

  // ─── إدارة تثبيت الرسائل (حتى 5 رسائل بخيارات مدة واتساب) ───
  // م8-ج3: التثبيت محفوظ في القاعدة (metadata.pinned) — يصمد بعد الخروج وتحديث الصفحة


  return {
    buildSignature, executeSendMessage, handleSendMessage, handleStartNewConversation,
    cannedList, cannedOpen, setCannedOpen, cannedSearch, setCannedSearch,
    handleInsertCanned, handleComposerKeyDown, expandCannedBody,
  };
}
