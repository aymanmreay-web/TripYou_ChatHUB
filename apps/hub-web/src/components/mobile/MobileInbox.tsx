'use client';

/**
 * منسّق صندوق محادثات الجوال (PWA-1): يربط خط البيانات (نفس مسارات
 * سطح المكتب) بقائمة الجوال وشاشة المحادثة، وينشر لهيكل الجوال حالة
 * «داخل محادثة» (إخفاء شريط التبويبات) ومجموع غير المقروء (شارة
 * التبويب من مصدر العدّ الوحيد).
 *
 * WP9 على الجوال: وضع التحديد المتعدد + BulkActionBar نفسه + حوار
 * NewChatDialog نفسه بتسلسل البدء نفسه (POST /api/conversations/start
 * ثم الإرسال الأول عبر نفس مسار التوقيع/القاطع) — لا نسخ موازية.
 * استثناء موثّق واحد: زر «قفل PIN» في الشريط الجماعي (للمدير الأعلى)
 * يُدار حالياً من سطح المكتب — نافذة W-04.15 مرحلة لاحقة.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AR } from '../../lib/i18n/ar';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import type { ConversationItem, ConversationStatus } from '../../types';
import * as bulk from '../../lib/inbox/bulkActions';
import { muteUntilFor, type MuteDuration } from '../../lib/inbox/personalLists';
import { STATUS_META, statusLabel, getDynamicStatuses } from '../../lib/inbox/uiMaps';
import { resolveSendText } from '../../lib/inbox/signatureSend';
import { BulkActionBar } from '../inbox/BulkActionBar';
import { useConversationLists } from '../inbox/ConversationLists';
import { CreateGroupModal } from '../groups/CreateGroupModal';
import { isContactFavorited } from '../../lib/inbox/contactFavorite';
import { NewChatDialog, type NewChatLineOption, type NewChatStartPayload } from '../inbox/NewChatDialog';
import { useMobileInboxData } from './useMobileInboxData';
import { useMobileShell } from './MobileShellContext';
import { MobileConversationList, type MobileRowAction } from './MobileConversationList';
import { MobileConversation } from './MobileConversation';
import { MobileSheet } from './MobileSheet';
import { ResolutionQueue } from '../inbox/ResolutionQueue';

export function MobileInbox() {
  const data = useMobileInboxData();
  const shell = useMobileShell();
  const { ask } = useOverlay();
  const {
    conversations, filteredConversations, activeConversation, counts,
    setConversations, fetchChats, selectConversation, closeConversation,
  } = data;

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [resolutionOpen, setResolutionOpen] = useState(false);
  /* W-04.15: قفل جماعي برمز PIN — ورقة إدخال الرمز (عقد سطح المكتب) */
  const [bulkPinOpen, setBulkPinOpen] = useState(false);
  const [bulkPinValue, setBulkPinValue] = useState('');
  const [bulkPinConfirm, setBulkPinConfirm] = useState('');
  const [bulkPinError, setBulkPinError] = useState('');
  const [bulkPinBusy, setBulkPinBusy] = useState(false);

  const conversationsRef = useRef<ConversationItem[]>([]);
  conversationsRef.current = conversations;

  /* نشر حالة الهيكل: داخل محادثة + شارة غير المقروء */
  useEffect(() => {
    shell.setInConversation(!!activeConversation);
    return () => shell.setInConversation(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!activeConversation]);
  useEffect(() => {
    shell.setChatsUnreadTotal(counts.unread);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts.unread]);
  useEffect(() => {
    shell.setBulkBarActive(selectMode);
    return () => shell.setBulkBarActive(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectMode]);

  const openConversation = useCallback((item: ConversationItem) => {
    selectConversation(item);
  }, [selectConversation]);

  const handleBack = useCallback(() => {
    closeConversation();
  }, [closeConversation]);

  /* ─── WP9: وضع التحديد ─── */
  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);
  const toggleSelectId = useCallback((id: string) => {
    setSelectedIds((prev) => bulk.toggleSelected(prev, id));
  }, []);
  const enterSelectModeWith = useCallback((id: string) => {
    setSelectMode(true);
    setSelectedIds(new Set([id]));
  }, []);

  const selectedTargets = useCallback((): bulk.BulkTarget[] =>
    filteredConversations
      .filter((c) => selectedIds.has(c.id))
      .map((c) => ({
        id: c.id,
        chat_jid: c.chat_jid,
        instance: c.line_id || 'Master',
        title: c.title,
        db_id: c.db_id,
        is_group: !!c.is_group,
        is_pinned: !!c.is_pinned,
        is_archived: !!c.is_archived,
      })), [filteredConversations, selectedIds]);

  const applyLocalFlags = useCallback((jids: Set<string>, patch: Partial<ConversationItem>) => {
    if (jids.size === 0) return;
    setConversations((prev) => prev.map((c) => (jids.has(c.chat_jid) ? { ...c, ...patch } : c)));
  }, [setConversations]);

  const okJidsOf = (outcome: bulk.BulkOutcome): Set<string> =>
    new Set(outcome.results.filter((r) => r.ok).map((r) => r.target.chat_jid));

  const notifyBulkResult = useCallback((actionLabel: string, outcome: bulk.BulkOutcome) => {
    if (outcome.failCount === 0) {
      notify({ title: AR.select.done(actionLabel, outcome.okCount), kind: 'success' });
      return;
    }
    const failedNames = outcome.results
      .filter((r) => !r.ok)
      .map((r) => r.target.title || r.target.chat_jid)
      .slice(0, 3);
    notify({
      title: AR.select.partial(actionLabel, outcome.okCount, outcome.results.length),
      body: failedNames.length ? AR.select.failedItems(failedNames.join('، ')) : undefined,
      kind: 'error',
      durationMs: 8000,
    });
  }, []);

  const runBulkFlow = useCallback(async (
    actionLabel: string,
    fn: (t: bulk.BulkTarget) => Promise<void>,
    targets: bulk.BulkTarget[]
  ): Promise<bulk.BulkOutcome | null> => {
    if (targets.length === 0 || bulkBusy) return null;
    setBulkBusy(true);
    try {
      const outcome = await bulk.runBulk(targets, fn);
      notifyBulkResult(actionLabel, outcome);
      return outcome;
    } finally {
      setBulkBusy(false);
      exitSelectMode();
    }
  }, [bulkBusy, exitSelectMode, notifyBulkResult]);

  const handleBulkPinToggle = async () => {
    const targets = selectedTargets();
    if (targets.length === 0) return;
    const unpin = targets.every((t) => t.is_pinned);
    const outcome = await runBulkFlow(
      unpin ? AR.select.unpin : AR.select.pin,
      unpin ? bulk.unpinAction(fetch) : bulk.pinAction(fetch),
      targets
    );
    if (outcome) applyLocalFlags(okJidsOf(outcome), { is_pinned: !unpin });
  };

  /* LOCK-DB: قفل جماعي عبر مسار القفل الخادمي الفردي نفسه (bulk.lockAction) —
     بلا هوية قفل تُفتح ورقة إعداد الرمز الشخصي أولاً ثم يُنفَّذ القفل عند تأكيدها */
  const runBulkLockNow = async () => {
    const targets = selectedTargets();
    if (targets.length === 0) return;
    const outcome = await runBulkFlow(AR.select.lock, bulk.lockAction(fetch), targets);
    if (outcome) {
      applyLocalFlags(okJidsOf(outcome), { is_locked: true });
      void data.refreshLocks();
    }
  };

  const handleBulkLock = async () => {
    if (selectedIds.size === 0) return;
    if (!data.lockIdentity.pin_set && data.lockIdentity.credentials.length === 0) {
      setBulkPinValue('');
      setBulkPinConfirm('');
      setBulkPinError('');
      setBulkPinOpen(true);
      return;
    }
    await runBulkLockNow();
  };

  const handleBulkArchiveToggle = async () => {
    const targets = selectedTargets();
    if (targets.length === 0) return;
    const unarchive = targets.every((t) => t.is_archived);
    const outcome = await runBulkFlow(
      unarchive ? AR.select.unarchive : AR.select.archive,
      unarchive ? bulk.unarchiveAction(fetch) : bulk.archiveAction(fetch),
      targets
    );
    if (outcome) applyLocalFlags(okJidsOf(outcome), { is_archived: !unarchive });
  };

  const putPersonalEntries = async (url: string, entries: Record<string, string | null>) => {
    const keys = Object.keys(entries);
    for (let i = 0; i < keys.length; i += 500) {
      const slice: Record<string, string | null> = {};
      keys.slice(i, i + 500).forEach((k) => { slice[k] = entries[k]; });
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: slice }),
      });
      await bulk.ensureOk(res, 'تعذّر حفظ القائمة');
    }
  };

  const handleBulkMute = async (duration: MuteDuration | 'unmute') => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const until = duration === 'unmute' ? null : muteUntilFor(duration, Date.now());
    const entries: Record<string, string | null> = {};
    targets.forEach((t) => { entries[t.chat_jid] = until; });
    setBulkBusy(true);
    try {
      await putPersonalEntries('/api/inbox/mutes', entries);
      applyLocalFlags(
        new Set(targets.map((t) => t.chat_jid)),
        until ? { is_muted: true, muted_until: until } : { is_muted: false, muted_until: undefined }
      );
      notify({ title: AR.select.done(duration === 'unmute' ? AR.select.unmute : AR.select.mute, targets.length), kind: 'success' });
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر حفظ الكتم', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkMarkRead = async () => {
    // نفس سطح المكتب: PATCH تعليم القراءة + إيصال قراءة لكل هدف
    const outcome = await runBulkFlow(
      AR.select.markRead,
      async (t) => {
        await bulk.patchAction(fetch, { mark_read: true })(t);
        if (data.user?.id) {
          await fetch('/api/inboxes/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user_id: data.user.id,
              inbox_id: data.selectedInboxId || 'all',
              chat_jid: t.chat_jid,
            }),
          }).catch(() => {});
        }
      },
      selectedTargets()
    );
    if (outcome) applyLocalFlags(okJidsOf(outcome), { unread_count: 0 });
  };

  const handleBulkMarkUnread = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const stamp = new Date().toISOString();
    const entries: Record<string, string | null> = {};
    targets.forEach((t) => { entries[t.chat_jid] = stamp; });
    setBulkBusy(true);
    try {
      await putPersonalEntries('/api/inbox/unread-flags', entries);
      const jids = new Set(targets.map((t) => t.chat_jid));
      setConversations((prev) =>
        prev.map((c) => (jids.has(c.chat_jid) ? { ...c, unread_count: Math.max(c.unread_count || 0, 1) } : c))
      );
      notify({ title: AR.select.done(AR.select.markUnread, targets.length), kind: 'success' });
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر حفظ التعليم', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkAssign = async (staffId: string | null) => {
    const outcome = await runBulkFlow(
      staffId ? AR.select.assign : AR.select.unassign,
      bulk.patchAction(fetch, { staff_id: staffId }),
      selectedTargets()
    );
    if (!outcome) return;
    const staffName = staffId ? data.availableStaff.find((s) => s.id === staffId)?.name : undefined;
    applyLocalFlags(okJidsOf(outcome), { assigned_staff_id: staffId ?? undefined, assigned_staff_name: staffName } as any);
  };

  const handleBulkStatus = async (statusKey: string) => {
    const targets = selectedTargets();
    const uniq = Array.from(new Map(targets.map((t) => [t.chat_jid, t])).values());
    const outcome = await runBulkFlow(
      AR.select.status,
      bulk.patchAction(fetch, { status: statusKey, all_lines: true }),
      uniq
    );
    if (outcome) applyLocalFlags(okJidsOf(outcome), { status: statusKey as ConversationStatus });
  };

  const handleBulkTags = async (tagIds: string[], mode: 'add' | 'remove') => {
    const targets = selectedTargets();
    const uniq = Array.from(new Map(targets.map((t) => [t.chat_jid, t])).values());
    await runBulkFlow(
      mode === 'add' ? AR.select.tagAdd : AR.select.tagRemove,
      async (t) => {
        for (const tagId of tagIds) {
          // eslint-disable-next-line no-await-in-loop
          await bulk.tagAction(fetch, tagId, mode)(t);
        }
      },
      uniq
    );
  };

  const handleBulkTask = async (title: string) => {
    await runBulkFlow(
      AR.select.task,
      bulk.taskAction(fetch, (t) => title || `متابعة محادثة: ${t.title || t.chat_jid}`),
      selectedTargets()
    );
  };

  const handleBulkTrash = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const res = await ask({
      title: AR.select.trashConfirmTitle,
      body: AR.select.trashConfirmBody(targets.length),
      confirmLabel: AR.select.trash,
      danger: true,
    });
    if (!res.confirmed) return;
    setBulkBusy(true);
    try {
      const outcome = await bulk.trashConversations(fetch, targets);
      notifyBulkResult(AR.select.trash, outcome);
      applyLocalFlags(okJidsOf(outcome), { is_trashed: true });
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر نقل المحادثات إلى السلة', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  /* ═══ مطابقة واتساب (بنود 5 و7 و9): مسح/مفضلة جماعيان + قوائم +
        قراءة الكل + مجموعة جديدة ═══ */
  const listsApi = useConversationLists();
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  const handleBulkClearMobile = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const res = await ask({
      title: 'مسح رسائل المحادثات المحددة؟',
      body: `سيُحذف محتوى ${targets.length} محادثة نهائياً من المنصة. تبقى المحادثات نفسها كما هي، ولا يمكن التراجع.`,
      confirmLabel: 'مسح الرسائل',
      danger: true,
    });
    if (!res.confirmed) return;
    setBulkBusy(true);
    try {
      const outcome = await bulk.clearConversations(fetch, targets);
      notifyBulkResult('مسح الرسائل', outcome);
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر مسح المحادثات', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkFavoriteMobile = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      // إضافة فقط: ما هو مفضّل أصلاً يُتخطى (لا تبديل عكسي جماعي)
      let added = 0;
      for (const t of targets) {
        const conv = conversations.find((c) => c.chat_jid === t.chat_jid);
        const already = isContactFavorited(data.favoritesList as any, {
          chatJid: t.chat_jid,
          isGroup: !!t.is_group,
          resolvedPhone: null,
        });
        if (already) continue;
        await data.handleToggleFavorite(
          {
            id: t.chat_jid,
            title: t.title,
            subtitle: conv?.phone_or_jid || '',
            meta: { chat_jid: t.chat_jid, instance_name: t.instance, is_group: !!t.is_group },
          },
          t.is_group ? 'group' : 'direct_chat'
        );
        added += 1;
      }
      exitSelectMode();
      notify({
        title: added > 0 ? `أُضيفت ${added} محادثة إلى المفضلة` : 'كل المحدد مفضّل من قبل',
        kind: 'success',
      });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر تحديث المفضلة', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleReadAllMobile = async () => {
    const res = await ask({
      title: 'تعليم كل المحادثات كمقروءة؟',
      body: 'ستختفي شارات «غير المقروء» من كل المحادثات التي تراها في صناديقك.',
      confirmLabel: 'قراءة الكل',
    });
    if (!res.confirmed) return;
    try {
      const r = await fetch('/api/conversations/read-all', { method: 'POST' });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(json?.error || 'failed');
      setConversations((prev) => prev.map((c) => ({ ...c, unread_count: 0 })));
      notify({ title: `عُلّمت ${json.updated ?? 0} محادثة كمقروءة`, kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّرت قراءة الكل', kind: 'error' });
    }
  };

  /* إجراءات صف واحد (سحب/ورقة إجراءات) — نفس عمليات الجماعي على هدف واحد */
  const handleRowAction = useCallback(async (item: ConversationItem, action: MobileRowAction) => {
    const target: bulk.BulkTarget = {
      id: item.id,
      chat_jid: item.chat_jid,
      instance: item.line_id || 'Master',
      title: item.title,
      db_id: item.db_id,
      is_group: !!item.is_group,
      is_pinned: !!item.is_pinned,
      is_archived: !!item.is_archived,
    };
    const single = async (
      label: string,
      fn: (t: bulk.BulkTarget) => Promise<void>,
      patch?: Partial<ConversationItem>
    ) => {
      try {
        await fn(target);
        if (patch) applyLocalFlags(new Set([item.chat_jid]), patch);
        notify({ title: AR.select.done(label, 1), kind: 'success' });
      } catch (e: any) {
        notify({ title: e?.message || 'تعذّر تنفيذ الإجراء', kind: 'error' });
      }
    };
    switch (action) {
      case 'pin':
        return single(AR.select.pin, bulk.pinAction(fetch), { is_pinned: true });
      case 'unpin':
        return single(AR.select.unpin, bulk.unpinAction(fetch), { is_pinned: false });
      case 'archive':
        return single(AR.select.archive, bulk.archiveAction(fetch), { is_archived: true });
      case 'unarchive':
        return single(AR.select.unarchive, bulk.unarchiveAction(fetch), { is_archived: false });
      case 'mute-8h':
      case 'mute-week':
      case 'mute-always': {
        const duration = action === 'mute-8h' ? '8h' : action === 'mute-week' ? 'week' : 'always';
        const until = muteUntilFor(duration as MuteDuration, Date.now());
        return single(AR.select.mute, async () => {
          await putPersonalEntries('/api/inbox/mutes', { [item.chat_jid]: until });
        }, { is_muted: true, muted_until: until });
      }
      case 'unmute':
        return single(AR.select.unmute, async () => {
          await putPersonalEntries('/api/inbox/mutes', { [item.chat_jid]: null });
        }, { is_muted: false, muted_until: undefined });
      case 'mark-read':
        data.markAsReadLocallyAndInDb(item.chat_jid);
        return;
      case 'mark-unread': {
        const stamp = new Date().toISOString();
        return single(AR.select.markUnread, async () => {
          await putPersonalEntries('/api/inbox/unread-flags', { [item.chat_jid]: stamp });
        }, { unread_count: Math.max(item.unread_count || 0, 1) });
      }
      case 'select':
        enterSelectModeWith(item.id);
        return;
      case 'trash': {
        const res = await ask({
          title: AR.select.trashConfirmTitle,
          body: AR.select.trashConfirmBody(1),
          confirmLabel: AR.select.trash,
          danger: true,
        });
        if (!res.confirmed) return;
        try {
          const outcome = await bulk.trashConversations(fetch, [target]);
          notifyBulkResult(AR.select.trash, outcome);
          applyLocalFlags(okJidsOf(outcome), { is_trashed: true });
        } catch (e: any) {
          notify({ title: e?.message || 'تعذّر نقل المحادثة إلى السلة', kind: 'error' });
        }
        return;
      }
    }
  }, [applyLocalFlags, ask, data, enterSelectModeWith, notifyBulkResult]);

  /* تفاصيل المحادثة: تثبيت/أرشفة من عقدة التحكم */
  const handleDetailsAction = useCallback((item: ConversationItem, action: 'pin' | 'unpin' | 'archive' | 'unarchive') => {
    void handleRowAction(item, action);
  }, [handleRowAction]);

  /* ─── WP9: محادثة جديدة — نفس تسلسل سطح المكتب ─── */
  const newChatLines: NewChatLineOption[] = useMemo(
    () =>
      data.instances.map((inst) => ({
        name: inst.name,
        title: inst.profileName || inst.name,
        allowed: inst.connectionStatus === 'open',
        reason: inst.connectionStatus === 'open' ? undefined : 'الخط غير متصل حالياً',
      })),
    [data.instances]
  );

  const waitForConversationItem = useCallback(async (jid: string): Promise<ConversationItem | null> => {
    for (let i = 0; i < 10; i++) {
      const found = conversationsRef.current.find((c) => c.chat_jid === jid);
      if (found) return found;
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 350));
    }
    return null;
  }, []);

  const handleStartNewConversation = async (payload: NewChatStartPayload) => {
    if (data.isBreakerTripped) throw new Error(AR.newChat.breakerBlocked);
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
    const resData = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(resData.error || AR.newChat.startFailed);

    if (resData.existed) {
      await fetchChats();
      const existing = await waitForConversationItem(jid);
      if (existing) selectConversation(existing);
      notify({ title: AR.newChat.startedExisting, kind: 'success' });
      return;
    }

    const legacySignature = data.buildSignature(payload.instance, jid.endsWith('@g.us'));
    const resolvedSend = await resolveSendText({
      text: payload.text,
      line: payload.instance,
      staffId: data.user?.id,
      legacySignature,
      isGroup: jid.endsWith('@g.us'),
      staffOptOut: !data.includeSignature,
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
          ? { signature: resolvedSend.storedSignature, staff_id: data.user?.id }
          : {}),
      }),
    });
    if (!sendRes.ok) {
      const errData = await sendRes.json().catch(() => ({}));
      throw new Error(errData.error || AR.newChat.startFailed);
    }
    await fetchChats();
    const created = await waitForConversationItem(jid);
    if (created) selectConversation(created);
    notify({ title: AR.newChat.startedNew, kind: 'success' });
  };

  const selTargetsNow = selectedTargets();
  const bulkAllPinned = selTargetsNow.length > 0 && selTargetsNow.every((t) => t.is_pinned);
  const bulkAllArchived = selTargetsNow.length > 0 && selTargetsNow.every((t) => t.is_archived);
  const bulkStatusOptions = useMemo(
    () => [
      ...Object.keys(STATUS_META)
        .filter((k) => k !== 'resolved')
        .map((k) => ({ key: k, label: statusLabel(k as ConversationStatus) })),
      ...getDynamicStatuses()
        .filter((d) => !d.is_system && d.key !== 'resolved')
        .map((d) => ({ key: d.key, label: d.title_ar })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.statusDefs]
  );

  const selectAllVisibleIds = useCallback(() => {
    const pinnedFirst = filteredConversations.some((c) => c.is_pinned)
      ? [
          ...filteredConversations.filter((c) => c.is_pinned),
          ...filteredConversations.filter((c) => !c.is_pinned),
        ]
      : filteredConversations;
    setSelectedIds(new Set(pinnedFirst.slice(0, 50).map((c) => c.id)));
  }, [filteredConversations]);

  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[var(--bg-main)] lg:hidden" dir="rtl" style={{ height: 'var(--vvh, 100dvh)' }}>
      {activeConversation ? (
        <MobileConversation data={data} onBack={handleBack} onConversationAction={handleDetailsAction} />
      ) : (
        <>
          <div className="min-h-0 flex-1" style={{ paddingBottom: selectMode ? 0 : 'var(--tabbar-h)' }}>
            <MobileConversationList
              data={data}
              onOpen={openConversation}
              onNewChat={() => setNewChatOpen(true)}
              onOpenResolutionQueue={() => setResolutionOpen(true)}
              parity={{
                lists: listsApi.lists,
                activeListId,
                onSelectList: setActiveListId,
                onReadAll: () => void handleReadAllMobile(),
                onNewGroup: () => setCreateGroupOpen(true),
                canManageGroups: data.can('groups.manage'),
              }}
              selectMode={selectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelectId}
              onEnterSelectMode={enterSelectModeWith}
              onRowAction={(item, action) => void handleRowAction(item, action)}
            />
          </div>
          {selectMode && (
            <div className="shrink-0" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
              <BulkActionBar
                count={selectedIds.size}
                busy={bulkBusy}
                isManager={data.isManager}
                isSuperAdmin={data.isSuperAdmin}
                canTrash={data.can('inbox.delete')}
                allPinned={bulkAllPinned}
                allArchived={bulkAllArchived}
                statusOptions={bulkStatusOptions}
                staffOptions={data.availableStaff.filter((s) => s.id).map((s) => ({ id: s.id, name: s.name }))}
                tags={data.dbTags.map((t) => ({
                  id: t.id,
                  name: t.name,
                  color: t.hex_color,
                  scope: t.scope,
                  category_key: t.category_key ?? null,
                  count: t.count,
                }))}
                tagCategories={data.tagCategories}
                onExit={exitSelectMode}
                onSelectAllVisible={selectAllVisibleIds}
                onClear={() => setSelectedIds(new Set())}
                onPinToggle={() => void handleBulkPinToggle()}
                onArchiveToggle={() => void handleBulkArchiveToggle()}
                onMute={(d) => void handleBulkMute(d)}
                onUnmute={() => void handleBulkMute('unmute')}
                onMarkRead={() => void handleBulkMarkRead()}
                onMarkUnread={() => void handleBulkMarkUnread()}
                onAssign={(staffId) => void handleBulkAssign(staffId)}
                onStatus={(key) => void handleBulkStatus(key)}
                onTags={(ids, mode) => void handleBulkTags(ids, mode)}
                onTask={(title) => void handleBulkTask(title)}
                onLock={() => void handleBulkLock()}
                onTrash={() => void handleBulkTrash()}
                onFavorite={() => void handleBulkFavoriteMobile()}
                onClearChats={data.can('inbox.delete') ? () => void handleBulkClearMobile() : undefined}
              />
            </div>
          )}
        </>
      )}

      {/* بند 9: مجموعة جديدة من مستوى القائمة (نفس مكوّن الإدارة) */}
      <CreateGroupModal
        open={createGroupOpen}
        lines={data.instances.map((i: any) => ({
          id: i.name,
          instance_name: i.name,
          title_ar: data.getLineDisplayTitle(i.name),
          status: i.connectionStatus === 'open' ? 'connected' : 'disconnected',
        }))}
        onClose={() => setCreateGroupOpen(false)}
        onCreated={() => { void fetchChats(); }}
      />

      <NewChatDialog
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        lines={newChatLines}
        defaultLine={data.instances.find((i) => i.connectionStatus === 'open')?.name}
        isQuietHoursActive={data.isQuietHoursActive}
        breakerTripped={data.isBreakerTripped}
        onStart={handleStartNewConversation}
      />

      {/* W-04.11: طلبات اعتماد الحلّ — نفس مكوّن سطح المكتب (لوحته
          ورقة سفلية على الجوال بطبيعتها) */}
      <ResolutionQueue
        open={resolutionOpen}
        onClose={() => setResolutionOpen(false)}
        canApprove={data.can('inbox.approve_resolution')}
      />

      {/* W-04.15 / LOCK-DB: إعداد الرمز الشخصي قبل أول قفل جماعي —
          الرمز يُعيَّن مرة واحدة على الخادم ثم يُقفل المحدد */}
      <MobileSheet
        open={bulkPinOpen}
        onClose={() => setBulkPinOpen(false)}
        title="تعيين رمز قفل شخصي"
        ariaLabel="تعيين رمز قفل شخصي"
      >
        <div className="space-y-3 px-4 pb-5" dir="rtl">
          <p className="text-center text-[12px] leading-relaxed text-[var(--text-muted)]">
            رمز واحد لكل محادثاتك المقفلة — يُحفظ مشفّراً على الخادم ويعمل على كل أجهزتك
          </p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={bulkPinValue}
            onChange={(e) => { setBulkPinValue(e.target.value.replace(/\D/g, '')); setBulkPinError(''); }}
            placeholder="الرمز الجديد (4–6 أرقام)"
            aria-label="رمز القفل"
            className="min-h-[52px] w-full rounded-xl border border-[var(--accent)]/50 bg-[var(--card-bg)] px-4 text-center font-mono text-lg tracking-[0.5em] text-[var(--text-main)] outline-none"
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={bulkPinConfirm}
            onChange={(e) => { setBulkPinConfirm(e.target.value.replace(/\D/g, '')); setBulkPinError(''); }}
            placeholder="تأكيد الرمز الجديد"
            aria-label="تأكيد رمز القفل"
            className="min-h-[52px] w-full rounded-xl border border-[var(--accent)]/50 bg-[var(--card-bg)] px-4 text-center font-mono text-lg tracking-[0.5em] text-[var(--text-main)] outline-none"
          />
          {bulkPinError && <p className="text-center text-xs font-medium text-[var(--bad)]">{bulkPinError}</p>}
          <button
            type="button"
            disabled={bulkPinBusy}
            onClick={() => {
              if (!/^\d{4,6}$/.test(bulkPinValue)) {
                setBulkPinError('يجب أن يتكوّن الرمز من 4 إلى 6 أرقام');
                return;
              }
              if (bulkPinValue !== bulkPinConfirm) {
                setBulkPinError('تأكيد الرمز لا يطابق الرمز الجديد');
                return;
              }
              setBulkPinBusy(true);
              void data.setLockPin(bulkPinValue)
                .then(() => {
                  setBulkPinOpen(false);
                  return runBulkLockNow();
                })
                .catch((e: any) => setBulkPinError(e?.message || 'تعذّر تعيين رمز القفل'))
                .finally(() => setBulkPinBusy(false));
            }}
            className="min-h-[52px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
          >
            تعيين الرمز وقفل المحدد
          </button>
        </div>
      </MobileSheet>
    </div>
  );
}
