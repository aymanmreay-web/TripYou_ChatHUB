'use client';
/**
 * منطقة رسائل المحادثة (بوابات الوصول + قائمة الفقاعات) — مستخرجة حرفياً
 * من NativeChatInbox (المرحلة 8، القسم 14). نقل شكلي فقط بنفس السلوك:
 * بوابات PIN/الاقتناص/الزميل، التحميل، الفراغ، وخريطة الفقاعات كما هي،
 * والحالة والمنطق في الأب يُمرَّران كخصائص بنفس الأسماء الأصلية.
 */
import React from 'react';
import {
  CheckCircle2, Loader2, Lock, ShieldAlert, Unlock, UserPlus,
} from 'lucide-react';
import type { ChatMessage, ConversationItem } from '../../../types';
import { MessageBubble, MessageBubbleActions, MessageGroupPosition } from './MessageBubble';
import { AlbumBubble } from './AlbumBubble';
import { groupMessages, MESSAGE_GROUPING_ENABLED } from '../../../lib/inbox/messageGroups';
import { buildAlbumUnits, type AlbumUnit } from '../../../lib/inbox/albumGroups';
import {
  activityEventLabel, isPillEvent, type ActivityEvent,
} from '../../../lib/inbox/activityLog';
import { Button } from '../../ui';
export interface MessageListProps {
  messagesContainerRef: React.MutableRefObject<HTMLDivElement | null>;
  handleMessagesScroll: () => void;
  messagesEndRef: React.MutableRefObject<HTMLDivElement | null>;
  activeConversation: ConversationItem | null;
  /** LOCK-DB: المحادثة النشطة مقفلة بقفل المشاهد الخادمي وبلا منحة فكّ سارية */
  lockGate: boolean;
  /** P12: تجاوز المدير الأعلى — يُمرَّر فقط حين يكون المشاهد مديراً أعلى */
  isSuperAdmin?: boolean;
  onAdminForceUnlock?: () => void;
  contentAccess: string;
  reqSentType: string;
  submitPermissionRequest: (type: 'assignment' | 'read' | 'read_write' | 'line_reply' | 'group_join', lineName?: string) => any;
  setPinError: React.Dispatch<React.SetStateAction<string>>;
  setPinInput: React.Dispatch<React.SetStateAction<string>>;
  setPinModalMode: React.Dispatch<React.SetStateAction<'setup' | 'unlock'>>;
  setPinModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setRequestAccessSent: React.Dispatch<React.SetStateAction<boolean>>;
  setRequestAccessSending: React.Dispatch<React.SetStateAction<boolean>>;
  setRequestAccessError: React.Dispatch<React.SetStateAction<string | null>>;
  setRequestAccessReason: React.Dispatch<React.SetStateAction<string>>;
  setRequestAccessType: React.Dispatch<React.SetStateAction<'read' | 'reply' | 'reassign' | 'participate' | 'transfer'>>;
  setRequestAccessModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  loadingMessages: boolean;
  messages: ChatMessage[];
  /** WP6: تظليلات بحث داخل المحادثة بحسب معرّف الرسالة */
  searchHighlights?: Map<string, { start: number; end: number }[]>;
  favoriteMsgIds: Set<string>;
  msgSelectionMode: boolean;
  selectedMsgIds: Set<string>;
  bubbleActions: MessageBubbleActions;
  selectedInstanceName: string;
  customerTyping?: boolean;
  /** wave-2.1/6.3: تسمية الكتابة/التسجيل بالأسماء — تظهر في فقاعة المؤشر بدل «العميل» العامة */
  customerTypingLabel?: string | null;
  /** مجموعة العرض (2026-12-01): أسماء عرض الخطوط بمفتاح instance — لشارة الخط الفعلي على رسائلنا */
  lineLabels?: Record<string, string>;
  /** بند 3 (مطابقة واتساب): نمط سمة المحادثة — يُطبَّق على حاوية الخيط فقط */
  threadStyle?: React.CSSProperties;
}
export function MessageList({
  messagesContainerRef, handleMessagesScroll, messagesEndRef,
  activeConversation, lockGate, isSuperAdmin, onAdminForceUnlock,
  contentAccess, reqSentType, submitPermissionRequest,
  setPinError, setPinInput, setPinModalMode, setPinModalOpen,
  setRequestAccessSent, setRequestAccessSending, setRequestAccessError,
  setRequestAccessReason, setRequestAccessType, setRequestAccessModalOpen,
  loadingMessages, messages, favoriteMsgIds, msgSelectionMode,
  selectedMsgIds, bubbleActions, selectedInstanceName, searchHighlights,
  customerTyping, customerTypingLabel, lineLabels, threadStyle,
}: MessageListProps) {
  // WP5 (G14): التجميع البصري مفعّل بعد مقارنة البنية على بيانات حية.
  // الرسائل المحددة تُكسر من مجموعاتها (standaloneIds) فتظهر بكامل
  // بياناتها. عند إطفاء المفتاح يعود الرندر المسطح حرفياً كما كان.
  const groups = React.useMemo(
    () => (MESSAGE_GROUPING_ENABLED ? groupMessages(messages, selectedMsgIds) : []),
    [messages, selectedMsgIds]
  );
  /* ═══ wave-2.3/6.2: الرسائل «الجديدة» في هذا الخيط المفتوح ═══
     آلية المعرّفات المرئية: أول حمولة غير فارغة بعد فتح المحادثة هي
     «التاريخ» (تُسجَّل كلها مرئية فلا تتحرك أبداً)، وأي معرّف يظهر
     بعدها جديدٌ: يدخل بـ msg-flow-in، وإن كان وارداً نصياً يُكشف
     كلمةً كلمة. تبديل المحادثة يصفّر السجل (ضبط أثناء الرسم). */
  const chatJidForFlow = activeConversation?.chat_jid;
  const seenMsgIdsRef = React.useRef<Set<string> | null>(null);
  const flowChatRef = React.useRef<string | undefined>(undefined);
  if (flowChatRef.current !== chatJidForFlow) {
    flowChatRef.current = chatJidForFlow;
    seenMsgIdsRef.current = null;
  }
  const freshMsgIds = React.useMemo(() => {
    const seen = seenMsgIdsRef.current;
    if (!seen) return new Set<string>();
    return new Set(messages.filter((m) => !seen.has(m.id)).map((m) => m.id));
  }, [messages]);
  React.useEffect(() => {
    if (messages.length === 0) {
      // خيط فارغ اكتمل تحميله: السجل الفارغ يجعل أول وصول لاحق «جديداً»
      if (!loadingMessages && activeConversation && !seenMsgIdsRef.current) {
        seenMsgIdsRef.current = new Set();
      }
      return;
    }
    if (!seenMsgIdsRef.current) {
      seenMsgIdsRef.current = new Set(messages.map((m) => m.id));
    } else {
      const seen = seenMsgIdsRef.current;
      messages.forEach((m) => seen.add(m.id));
    }
  }, [messages, loadingMessages, activeConversation]);
  /* spec E: معرّفات الرسائل المحذوفة للجميع في هذا الخيط — لعرض
     «الرسالة الأصلية محذوفة» مكان أي اقتباس يشير إليها */
  const deletedMsgIds = React.useMemo(() => {
    const s = new Set<string>();
    for (const m of messages) {
      if (!m.is_deleted) continue;
      s.add(m.id);
      if (m.msg_key_id) s.add(m.msg_key_id);
    }
    return s;
  }, [messages]);
  const quotedDeletedFor = React.useCallback(
    (m: ChatMessage) => !!m.reply_to?.id && deletedMsgIds.has(m.reply_to.id),
    [deletedMsgIds]
  );
  /* ═══ wave-3.10: حبوب نظام سجل النشاط داخل الخيط ═══
     تُجلب أحداث /api/conversations/activity للمحادثة المفتوحة، وتُدمج
     زمنياً بين مجموعات الرسائل (قبل أول مجموعة أحدث منها) عبر
     isPillEvent/activityEventLabel من lib/inbox/activityLog. */
  const [activityEvents, setActivityEvents] = React.useState<ActivityEvent[]>([]);
  React.useEffect(() => {
    const jid = activeConversation?.chat_jid;
    if (!jid) { setActivityEvents([]); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/conversations/activity?chat_jid=${encodeURIComponent(jid)}`);
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (!cancelled && Array.isArray(data?.events)) setActivityEvents(data.events as ActivityEvent[]);
      } catch { /* صامت: غياب الحبوب لا يكسر الخيط */ }
    })();
    return () => { cancelled = true; };
  }, [activeConversation?.chat_jid]);

  type TimelineRow =
    | { kind: 'pill'; id: string; event: ActivityEvent }
    | { kind: 'group'; id: string; group: (typeof groups)[number] };
  const timelineRows = React.useMemo<TimelineRow[]>(() => {
    const pills = activityEvents
      .filter(isPillEvent)
      .slice()
      .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    if (pills.length === 0 || groups.length === 0) {
      return groups.map((g) => ({ kind: 'group' as const, id: g.id, group: g }));
    }
    const rows: TimelineRow[] = [];
    let pi = 0;
    for (const g of groups) {
      const gTs = typeof g.messages[0]?.ts === 'number' ? g.messages[0].ts : null;
      while (pi < pills.length) {
        const pTs = Date.parse(pills[pi].at);
        if (gTs === null || Number.isNaN(pTs) || pTs > gTs) break;
        rows.push({ kind: 'pill', id: `pill-${pills[pi].id}`, event: pills[pi] });
        pi++;
      }
      rows.push({ kind: 'group', id: g.id, group: g });
    }
    while (pi < pills.length) {
      rows.push({ kind: 'pill', id: `pill-${pills[pi].id}`, event: pills[pi] });
      pi++;
    }
    return rows;
  }, [groups, activityEvents]);

  const renderPill = (ev: ActivityEvent) => (
    <div key={`pill-${ev.id}`} className="my-[6px] flex justify-center">
      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)] shadow-sm">
        {activityEventLabel(ev)}
      </span>
    </div>
  );
  return (
    <div ref={messagesContainerRef} onScroll={handleMessagesScroll} style={threadStyle} className={`flex-1 min-h-0 overflow-y-auto p-4 bg-[var(--bg-main)] ${MESSAGE_GROUPING_ENABLED ? '' : 'space-y-3.5'}`}>
      {/* ══════════════════════════════════════════════════════════════
          🔐 بوابة الأمان — مبنية على contentAccess (قرار المالك)
          ══════════════════════════════════════════════════════════════ */}
      {activeConversation && lockGate ? (
        /* 🔒 LOCK-DB — محادثة مقفلة بقفل المشاهد الشخصي الخادمي: المحتوى
           محجوب من الخادم نفسه (لا رسائل تصل المتصفح حتى الفكّ) */
        <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-[color-mix(in_srgb,var(--bad)_10%,transparent)] border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] flex items-center justify-center text-[var(--bad)]">
            <Lock className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-bold text-[var(--text-main)]">هذه المحادثة مقفلة بقفلك الشخصي</h3>
            <p className="text-xs text-[var(--text-muted)]">
              محتوى هذه المحادثة محجوب على الخادم نفسه ولا يصلك حتى تفكّ القفل برمزك أو ببصمتك. الفكّ يفتح المحادثة 30 دقيقة ثم تُقفل تلقائياً.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button
              variant="primary"
              onClick={() => {
                setPinError('');
                setPinInput('');
                setPinModalMode('unlock');
                setPinModalOpen(true);
              }}
              className="h-auto px-4 py-2 text-xs font-semibold shadow-lg shadow-[color-mix(in_srgb,var(--accent)_40%,transparent)]"
            >
              <Unlock className="w-4 h-4" />
              <span>فكّ القفل</span>
            </Button>
            {isSuperAdmin && onAdminForceUnlock && (
              <Button
                variant="danger"
                onClick={onAdminForceUnlock}
                className="h-auto px-4 py-2 text-xs font-semibold"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>فتح القفل — مدير أعلى</span>
              </Button>
            )}
          </div>
          {isSuperAdmin && onAdminForceUnlock && (
            <p className="max-w-md text-[11px] text-[var(--text-muted)]">
              بصفتك مديراً أعلى يمكنك فتح القفل نهائياً دون الرمز.
            </p>
          )}
        </div>
      ) : activeConversation && contentAccess === 'unassigned_locked' ? (
        /* 🟢 بوابة الاقتناص — محادثة شاغرة بلا إسناد (للموظف العادي فقط) */
        <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] flex items-center justify-center text-[var(--ok)]">
            <Unlock className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-2">
            <h3 className="text-base font-bold text-[var(--text-main)]">محادثة جديدة غير مسندة</h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              هذه المحادثة متاحة ولم تُسنَد لأحد بعد. يمكنك اقتناصها وإسنادها لنفسك، أو طلب إذن قراءة فقط من المشرف.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {reqSentType === 'assignment-sent' ? (
              <div className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[var(--ok)] text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>تم إرسال طلب الاقتناص — بانتظار موافقة المشرف</span>
              </div>
            ) : (
              <Button
                variant="primary"
                disabled={reqSentType === 'assignment-sending'}
                onClick={() => submitPermissionRequest('assignment')}
                className="h-auto px-5 py-2.5 text-xs font-bold text-[var(--ds-on-accent)] bg-gradient-to-r from-[var(--ok)] to-[var(--ok)] hover:from-[var(--ok)] hover:to-[var(--ok)] disabled:opacity-60 shadow-lg shadow-[color-mix(in_srgb,var(--ok)_40%,transparent)]"
              >
                <UserPlus className="w-4 h-4" />
                <span>اقتناص المحادثة وإسنادها لي</span>
              </Button>
            )}
            {reqSentType === 'read-sent' ? (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] text-[var(--accent)] text-xs">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تم إرسال طلب إذن القراءة</span>
              </div>
            ) : (
              <Button
                variant="secondary"
                disabled={reqSentType === 'read-sending'}
                onClick={() => submitPermissionRequest('read')}
                className="h-auto px-4 py-2 text-xs disabled:opacity-60"
              >
                <ShieldAlert className="w-4 h-4 text-[var(--accent)]" />
                <span>طلب إذن قراءة فقط من المشرف</span>
              </Button>
            )}
          </div>
        </div>
      ) : activeConversation && contentAccess === 'shell' ? (
        /* 🛡️ بوابة الزميل — محادثة مسندة لشخص آخر */
        <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] flex items-center justify-center text-[var(--warn)]">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-2">
            <h3 className="text-base font-bold text-[var(--text-main)]">المحادثة قيد المتابعة بواسطة زميل</h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              هذه المحادثة مسندة حالياً للموظف{' '}
              <strong className="text-[var(--warn)] font-semibold">{activeConversation.assigned_staff_name}</strong>.{' '}
              محتوى الرسائل محجوب لمنع تضارب الردود. يمكنك تقديم طلب رسمي للمشرف للاطلاع أو الاستلام.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {reqSentType === 'read-sent' || reqSentType === 'read_write-sent' ? (
              <div className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] text-[var(--accent)] text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>تم إرسال طلبك — بانتظار رد المشرف</span>
              </div>
            ) : (
              <>
                <Button
                  variant="primary"
                  disabled={reqSentType.endsWith('-sending')}
                  onClick={() => submitPermissionRequest('read')}
                  className="h-auto px-5 py-2.5 text-xs font-bold text-[var(--ds-on-accent)] bg-gradient-to-r from-[var(--warn)] to-[var(--accent)] hover:from-[var(--warn)] hover:to-[var(--accent)] disabled:opacity-60 shadow-lg shadow-[color-mix(in_srgb,var(--accent)_40%,transparent)]"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>طلب إذن الاطلاع فقط</span>
                </Button>
                <Button
                  variant="secondary"
                  disabled={reqSentType.endsWith('-sending')}
                  onClick={() => submitPermissionRequest('assignment')}
                  className="h-auto px-4 py-2 text-xs disabled:opacity-60"
                >
                  <UserPlus className="w-4 h-4 text-[var(--ok)]" />
                  <span>طلب نقل الإسناد إليّ</span>
                </Button>
              </>
            )}
          </div>
        </div>
      ) : loadingMessages ? (
        <div className="flex flex-col items-center justify-center h-48 text-[var(--text-muted)] gap-2">
          <picture>
            <source srcSet="/icons/tripyou_master_loader_dark.svg" media="(prefers-color-scheme: dark)" />
            <img src="/icons/tripyou_master_loader.svg" alt="" width={56} height={56} aria-hidden className="mx-auto animate-pulse" />
          </picture>
          <span className="text-xs">جاري تحميل سجل الرسائل الفعلي...</span>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-[var(--text-muted)] text-xs">
          <span>لا توجد رسائل سابقة في هذه المحادثة</span>
        </div>
      ) : MESSAGE_GROUPING_ENABLED ? (
        /* WP5: مجموعات بصرية — فجوة 2px داخل المجموعة و10px بين المجموعات.
           كل غلاف رسالة يبقى [id^="msg-"] نفسه فلا تتغير قياسات اللوحة.
           ChatHUB v2 (بند 1): داخل كل مجموعة تُطوى سلاسل صور الألبوم
           (albumGroups) إلى فقاعة شبكة واحدة — وفي وضع التحديد تُعرض
           الصور مفردة حتى يبقى تحديد كل رسالة ممكناً. */
        timelineRows.map((row) => {
          if (row.kind === 'pill') return renderPill(row.event);
          const g = row.group;
          const units: AlbumUnit[] = msgSelectionMode
            ? g.messages.map((msg) => ({ kind: 'single' as const, id: msg.id, msg }))
            : buildAlbumUnits(g.messages);
          const collapsed: typeof units = [];
          for (const u of units) { const prev = collapsed[collapsed.length - 1];
            if (u.kind === 'single' && u.msg.is_deleted && prev?.kind === 'single' && prev.msg.is_deleted && prev.msg.deleted_kind === u.msg.deleted_kind && !msgSelectionMode) { (prev as any).__deletedCount = ((prev as any).__deletedCount || 1) + 1; continue; }
            collapsed.push(u); }
          return (
            <div key={g.id} className="mb-[10px] flex flex-col gap-[2px]">
              {collapsed.map((u, ui) => {
                const unitPosition: MessageGroupPosition =
                  collapsed.length === 1
                    ? 'single'
                    : ui === 0
                      ? 'first'
                      : ui === collapsed.length - 1
                        ? 'last'
                        : 'middle';
                if (u.kind === 'album') {
                  return (
                    <AlbumBubble
                      key={u.id}
                      messages={u.messages}
                      convLineId={activeConversation?.line_id}
                      convIsGroup={!!activeConversation?.is_group}
                      fallbackInstance={selectedInstanceName}
                      actions={bubbleActions}
                      groupPosition={unitPosition}
                      isGroupFirst={ui === 0}
                    />
                  );
                }
                const msg = u.msg;
                const isFresh = freshMsgIds.has(msg.id);
                const delCount = (u as any).__deletedCount as number | undefined;
                if (msg.is_deleted && delCount && delCount > 1) return (<div key={msg.id} className="my-[6px] flex justify-center"><span className="rounded-full border border-dashed border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-1 text-[11px] font-medium text-[var(--text-muted)] tabular-nums">{msg.deleted_kind === 'for_me' ? 'حذفتَ هذه الرسالة عندك' : 'حُذفت هذه الرسالة للجميع'} ×<bdi dir="ltr">{delCount}</bdi></span></div>);
                return (
                  <MessageBubble
                    key={msg.id}
                    msg={msg}
                    convTitle={activeConversation?.title}
                    convLineId={activeConversation?.line_id}
                    convIsGroup={!!activeConversation?.is_group}
                    fallbackInstance={selectedInstanceName}
                    isFavorite={favoriteMsgIds.has(msg.id)}
                    selectionMode={msgSelectionMode}
                    isSelected={selectedMsgIds.has(msg.id)}
                    actions={bubbleActions}
                    ownLineLabel={msg.line_id ? lineLabels?.[msg.line_id] : undefined}
                    groupPosition={unitPosition}
                    isGroupFirst={ui === 0}
                    flowIn={isFresh}
                    streamWords={isFresh && msg.direction === 'in'}
                    quotedDeleted={quotedDeletedFor(msg)}
                  />
                );
              })}
            </div>
          );
        })
      ) : (
        (msgSelectionMode
          ? messages.map((msg): AlbumUnit => ({ kind: 'single' as const, id: msg.id, msg }))
          : buildAlbumUnits(messages)
        ).map((u, ui, units) => {
          // WP6: أول وحدة في سلسلة مرسل واحد (لصورة المرسل في المجموعات)
          const prevUnit = ui > 0 ? units[ui - 1] : null;
          const prevLast =
            prevUnit == null
              ? null
              : prevUnit.kind === 'album'
                ? prevUnit.messages[prevUnit.messages.length - 1]
                : prevUnit.msg;
          const firstOfUnit = u.kind === 'album' ? u.messages[0] : u.msg;
          const isGroupFirst =
            !prevLast ||
            prevLast.direction !== firstOfUnit.direction ||
            (prevLast.key_participant || prevLast.sender_name) !==
              (firstOfUnit.key_participant || firstOfUnit.sender_name);
          if (u.kind === 'album') {
            return (
              <AlbumBubble
                key={u.id}
                messages={u.messages}
                convLineId={activeConversation?.line_id}
                convIsGroup={!!activeConversation?.is_group}
                fallbackInstance={selectedInstanceName}
                actions={bubbleActions}
                isGroupFirst={isGroupFirst}
              />
            );
          }
          const msg = u.msg;
          const isFresh = freshMsgIds.has(msg.id);
          return (
            <MessageBubble
              key={msg.id}
              msg={msg}
              convTitle={activeConversation?.title}
              convLineId={activeConversation?.line_id}
              convIsGroup={!!activeConversation?.is_group}
              fallbackInstance={selectedInstanceName}
              isFavorite={favoriteMsgIds.has(msg.id)}
              selectionMode={msgSelectionMode}
              isSelected={selectedMsgIds.has(msg.id)}
              actions={bubbleActions}
              ownLineLabel={msg.line_id ? lineLabels?.[msg.line_id] : undefined}
              isGroupFirst={isGroupFirst}
              highlightRanges={searchHighlights?.get(msg.id)}
              flowIn={isFresh}
              streamWords={isFresh && msg.direction === 'in'}
              quotedDeleted={quotedDeletedFor(msg)}
            />
          );
        })
      )}
      {!MESSAGE_GROUPING_ENABLED &&
        activityEvents.filter(isPillEvent).map((ev) => renderPill(ev))}
      {customerTyping && (
        <div className="flex items-center gap-2 my-2 mr-1">
          <div className="bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-2xl px-3.5 py-1.5 flex items-center gap-2 shadow-sm text-xs text-[var(--text-muted)] animate-pulse" dir="rtl">
            <span className="text-[11px] font-semibold text-[var(--text-main)]">{customerTypingLabel || 'العميل يكتب الآن…'}</span>
            <span className="flex gap-1" aria-hidden>
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce [animation-delay:150ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce [animation-delay:300ms]" />
            </span>
          </div>
        </div>
      )}
      <div ref={messagesEndRef} />
    </div>
  );
}
