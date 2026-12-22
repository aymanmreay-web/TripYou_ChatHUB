/**
 * @task أفعال رسائل واجهة المحادثات: تفاعل وحذف عندي ولدى الجميع بشواهد
 * الرفض الخادمي يظهر برسالة منع موحدة، ولا حذف فيزيائي لصفوف الرسائل.
 */
'use client';

import { useCallback } from 'react';
import { notify } from '../overlay/notify';
import type { V2ConvItem, V2Message } from './types';
import { deleteForEveryoneApi, deleteForMeApi, sendReaction } from '../../lib/inbox-v2/api';
import { DELETE_DENIED_MESSAGE, DELETE_FOR_ME_FAILED_MESSAGE } from '../../lib/inbox-v2/mapMessages';
import { playPopSound } from '../../design-system/services/soundService';

export function useMessageActionsV2(opts: {
  activeRef: React.MutableRefObject<V2ConvItem | null>;
  setMessages: React.Dispatch<React.SetStateAction<V2Message[]>>;
  loadMessages: (conv: V2ConvItem | null) => Promise<void>;
}) {
  const { activeRef, setMessages, loadMessages } = opts;

  const react = useCallback(async (msg: V2Message, emoji: string) => {
    const conv = activeRef.current;
    if (!conv || !msg.keyId) return false;
    const mine = msg.reactions?.find((r) => r.emoji === emoji && r.mine);
    const res = await sendReaction(conv, msg, mine ? '' : emoji);
    if (res.ok) { void playPopSound(); await loadMessages(conv); return true; }
    notify({ kind: 'error', title: 'تعذّر إرسال التفاعل.' });
    return false;
  }, [activeRef, loadMessages]);

  const tombstone = useCallback((msg: V2Message, kind: 'for_me' | 'for_everyone') =>
    setMessages((prev) => prev.map((m) => (m.id === msg.id
      ? { ...m, isDeleted: true, deletedKind: kind, body: '', mediaUrl: undefined, quoted: undefined } : m))),
  [setMessages]);

  const deleteForMe = useCallback(async (msg: V2Message) => {
    const conv = activeRef.current;
    if (!conv || !msg.keyId) return false;
    const res = await deleteForMeApi(conv, msg);
    if (res.ok) { tombstone(msg, 'for_me'); return true; }
    notify({ kind: 'error', title: DELETE_FOR_ME_FAILED_MESSAGE });
    return false;
  }, [activeRef, tombstone]);

  const deleteForEveryone = useCallback(async (msg: V2Message) => {
    const conv = activeRef.current;
    if (!conv || !msg.keyId) return false;
    const res = await deleteForEveryoneApi(conv, msg);
    if (res.ok) { tombstone(msg, 'for_everyone'); return true; }
    notify({ kind: 'error', title: DELETE_DENIED_MESSAGE });
    return false;
  }, [activeRef, tombstone]);

  return { react, deleteForMe, deleteForEveryone };
}
