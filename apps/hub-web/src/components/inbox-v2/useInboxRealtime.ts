/**
 * @task الاشتراك اللحظي لواجهة المحادثات: إشارات التغيير والكتابة
 * قناتا البث القائمتان خادمياً (inbox-nudges وinbox-typing) ببصمة
 * المحادثة فقط بلا محتوى؛ عند الإشارة تُجلب القائمة أو رسائل المحادثة
 * المفتوحة صامتاً، ويبقى الاستطلاع الدوري احتياطاً عند انقطاع البث.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import {
  INBOX_NUDGE_CHANNEL, INBOX_NUDGE_EVENT, INBOX_TYPING_CHANNEL, INBOX_TYPING_EVENT, jidKey,
} from '../../lib/inboxNudge';

export interface TypingState { label: string; chatJid: string }

export function useInboxRealtime(opts: {
  activeChatJid?: string | null;
  onNudge: (isActive: boolean) => void;
}): TypingState | null {
  const [typing, setTyping] = useState<TypingState | null>(null);
  const activeRef = useRef(opts.activeChatJid);
  activeRef.current = opts.activeChatJid;
  const nudgeRef = useRef(opts.onNudge);
  nudgeRef.current = opts.onNudge;
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setTyping(null); }, [opts.activeChatJid]);

  useEffect(() => {
    const nudges = supabase.channel(INBOX_NUDGE_CHANNEL)
      .on('broadcast', { event: INBOX_NUDGE_EVENT }, (msg: any) => {
        const key = msg?.payload?.k;
        const active = activeRef.current;
        nudgeRef.current(Boolean(active && key === jidKey(active)));
      })
      .subscribe();
    const typingCh = supabase.channel(INBOX_TYPING_CHANNEL)
      .on('broadcast', { event: INBOX_TYPING_EVENT }, (msg: any) => {
        const active = activeRef.current;
        const payload = msg?.payload || {};
        if (!active || payload.k !== jidKey(active)) return;
        if (!payload.c) { setTyping(null); return; }
        const people = Array.isArray(payload.p) ? payload.p : [];
        const names = people.map((p: any) => String(p.jid || '').replace(/@.*$/, '')).filter(Boolean);
        const verb = payload.s === 'recording' ? 'يسجّل الآن' : 'يكتب الآن';
        setTyping({ chatJid: active, label: names.length ? `${names.join('، ')} ${verb}` : verb });
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setTyping(null), 6000);
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(nudges);
      void supabase.removeChannel(typingCh);
      if (typingTimer.current) clearTimeout(typingTimer.current);
    };
  }, []);

  return typing && typing.chatJid === opts.activeChatJid ? typing : null;
}
