/**
 * @task بيانات مجموعة المحادثة المفتوحة: مشرفية خطنا وأسماء المنشن والمثبّتات
 */
'use client';

import { useEffect, useState } from 'react';
import type { V2ConvItem } from './types';
import { fetchPinnedMessages } from '../../lib/inbox-v2/actions';

export function useGroupMeta(conv: V2ConvItem | null, messagesCount: number) {
  const [isGroupAdmin, setIsGroupAdmin] = useState(false);
  const [mentionNames, setMentionNames] = useState<string[]>([]);
  const [pinned, setPinned] = useState<any[]>([]);

  useEffect(() => {
    setIsGroupAdmin(false); setMentionNames([]);
    if (!conv?.isGroup) return;
    let alive = true;
    fetch(`/api/groups/participants?group_jid=${encodeURIComponent(conv.chatJid)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !Array.isArray(j?.participants)) return;
        setIsGroupAdmin(j.participants.some((p: any) => p.is_our_line && (p.is_admin || p.is_super_admin)));
        setMentionNames(j.participants
          .map((p: any) => p.display_name || p.participant_name || '').filter(Boolean));
      }).catch(() => {});
    return () => { alive = false; };
  }, [conv?.chatJid, conv?.isGroup]);

  useEffect(() => {
    if (!conv) { setPinned([]); return; }
    let alive = true;
    fetchPinnedMessages(conv).then(({ ok, json }) => {
      if (alive && ok) setPinned(Array.isArray(json.data) ? json.data : []);
    }).catch(() => {});
    return () => { alive = false; };
  }, [conv?.chatJid, messagesCount]);

  return { isGroupAdmin, mentionNames, pinned, setPinned };
}
