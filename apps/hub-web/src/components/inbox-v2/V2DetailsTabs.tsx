/**
 * @task تابات تفاصيل المحادثة الحقيقية: مجموعة/جهة اتصال، مهام، سجل نشاط وفريق
 * كل تاب يقرأ مساره الخادمي القائم؛ ما لا عقد له يظهر فراغاً صادقاً لا بيانات وهمية.
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, User, UserPlus, Users } from 'lucide-react';
import type { V2ConvItem, V2InfoTab } from './types';
import { notify } from '../overlay/notify';
import { statusLabel } from '../../lib/inbox/uiMaps';
import { addSenderToContactsApi } from '../../lib/inbox-v2/actions';

const getJson = (url: string) => fetch(url, { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null)).catch(() => null);

export function V2DetailsTabs({ conv, tab }: { conv: V2ConvItem; tab: V2InfoTab }) {
  const [members, setMembers] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [notes, setNotes] = useState<any[]>([]);
  const [gallery, setGallery] = useState<any>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [sub, setSub] = useState<'log' | 'team'>('log');

  useEffect(() => {
    let alive = true;
    if (tab === 'group' && conv.isGroup) {
      getJson(`/api/groups/participants?group_jid=${encodeURIComponent(conv.chatJid)}`)
        .then((j) => { if (alive) setMembers(Array.isArray(j?.participants) ? j.participants : []); });
    }
    if (tab === 'tasks' && conv.dbId) {
      getJson(`/api/tasks?conversation_id=${encodeURIComponent(conv.dbId)}`)
        .then((j) => { if (alive) setTasks(Array.isArray(j?.data) ? j.data : []); });
    }
    if (tab === 'activity') {
      getJson(`/api/conversations/activity?chat_jid=${encodeURIComponent(conv.chatJid)}`)
        .then((j) => { if (alive) setEvents(Array.isArray(j?.events) ? j.events : []); });
      if (conv.lineId) {
        getJson(`/api/conversations/participants?chat_jid=${encodeURIComponent(conv.chatJid)}&instance=${encodeURIComponent(conv.lineId)}`)
          .then((j) => { if (alive) setTeam(Array.isArray(j?.participants) ? j.participants : []); });
        getJson(`/api/conversations/notes?chat_jid=${encodeURIComponent(conv.chatJid)}&instance=${encodeURIComponent(conv.lineId)}`)
          .then((j) => { if (alive) setNotes(Array.isArray(j?.notes) ? j.notes : []); });
      }
    }
    if (tab === 'chat') {
      getJson(`/api/conversations/media-gallery?chat_jid=${encodeURIComponent(conv.chatJid)}`)
        .then((j) => { if (alive) setGallery(j?.gallery || null); });
    }
    return () => { alive = false; };
  }, [tab, conv.chatJid, conv.dbId, conv.isGroup, conv.lineId]);

  const box = 'rounded-xl border p-3 text-[14px] [@container(max-width:350px)]:text-xs';
  const boxStyle = { background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' };
  const muted = { color: 'var(--ds-text-muted)' };

  if (tab === 'chat') {
    const media = gallery?.media || [];
    return (
      <div className="space-y-2">
        <div className="text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">الوسائط والمستندات والروابط</div>
        {media.length === 0
          ? <div className={box} style={{ ...boxStyle, ...muted }}>لا وسائط في هذه المحادثة بعد</div>
          : <div className="grid grid-cols-3 gap-1.5">
              {media.slice(0, 12).map((m: any) => m.kind === 'image'
                ? <img key={m.id} src={m.url} alt="" className="h-20 w-full rounded-lg object-cover" />
                : <a key={m.id} href={m.url} target="_blank" rel="noreferrer" className={`${box} truncate`} style={boxStyle}>{m.caption || m.kind}</a>)}
            </div>}
        {!!gallery?.counts && (
          <div className="flex gap-3 text-[13px] [@container(max-width:350px)]:text-[11px] tabular-nums" style={muted}>
            <span>وسائط <bdi dir="ltr">{gallery.counts.media}</bdi></span>
            <span>مستندات <bdi dir="ltr">{gallery.counts.docs}</bdi></span>
            <span>روابط <bdi dir="ltr">{gallery.counts.links}</bdi></span>
            <span>صوتيات <bdi dir="ltr">{gallery.counts.audio}</bdi></span>
          </div>
        )}
      </div>
    );
  }

  if (tab === 'group') {
    if (!conv.isGroup) {
      return (
        <div className="space-y-2">
          <div className={box} style={boxStyle}>
            <div className="font-bold">{conv.title}</div>
            {conv.phone && <div className="mt-1 tabular-nums" style={muted}><bdi dir="ltr">{conv.phone}</bdi></div>}
            {conv.assigneeName && <div className="mt-1" style={muted}>المسند إليه: {conv.assigneeName}</div>}
            {conv.statusLabel && <div className="mt-1" style={muted}>الحالة: {statusLabel(conv.statusLabel as never)}</div>}
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">
          <Users className="h-4 w-4" strokeWidth={1.75} />
          الأعضاء <bdi dir="ltr" className="tabular-nums">{conv.participantCount || members.length}</bdi>
        </div>
        {members.length === 0 && <div className={box} style={{ ...boxStyle, ...muted }}>لا قائمة أعضاء متاحة بعد</div>}
        {members.map((m: any, i: number) => (
          <div key={`${m.participant_jid || i}`} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-[14px] [@container(max-width:350px)]:text-xs" style={{ borderColor: 'var(--ds-border)' }}>
            <User className="h-4 w-4 shrink-0" strokeWidth={1.75} style={muted} />
            <span className="min-w-0 flex-1 truncate font-semibold">
              {m.display_name || m.participant_name || (m.phone_number ? `+${m.phone_number}` : 'عضو')}
            </span>
            {(m.is_admin || m.is_super_admin) && (
              <span className="inline-flex items-center gap-1 text-[13px] [@container(max-width:350px)]:text-[11px] font-bold" style={{ color: 'var(--ds-accent)' }}>
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} /> مشرف
              </span>
            )}
            {m.is_our_line && <span className="text-[13px] [@container(max-width:350px)]:text-[11px]" style={muted}>{m.our_line_title}</span>}
            {!m.is_our_line && m.participant_jid && (
              <button type="button" aria-label="إضافة العضو إلى جهات الاتصال"
                className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full border"
                style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-accent)' }}
                onClick={async () => {
                  const { ok, json } = await addSenderToContactsApi(
                    m.participant_jid, m.display_name || m.participant_name || '');
                  notify(ok
                    ? { kind: 'success', title: 'أُضيف العضو إلى جهات الاتصال.' }
                    : { kind: 'error', title: json?.error || 'تعذّرت إضافة العضو.' });
                }}>
                <UserPlus className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </div>
        ))}
      </div>
    );
  }

  if (tab === 'tasks') {
    const create = async () => {
      if (!taskTitle.trim() || !conv.dbId) return;
      const res = await fetch('/api/tasks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: taskTitle.trim(), conversation_id: conv.dbId, due_at: taskDue || undefined }),
      });
      if (res.ok) {
        setTaskTitle(''); setTaskDue('');
        const j = await getJson(`/api/tasks?conversation_id=${encodeURIComponent(conv.dbId)}`);
        setTasks(Array.isArray(j?.data) ? j.data : []);
      } else notify({ kind: 'error', title: 'تعذّر إنشاء المهمة.' });
    };
    return (
      <div className="space-y-2">
        {tasks.length === 0 && <div className={box} style={{ ...boxStyle, ...muted }}>لا مهام مرتبطة بهذه المحادثة</div>}
        {tasks.map((t: any) => (
          <div key={t.id} className="rounded-xl border px-3 py-2 text-[14px] [@container(max-width:350px)]:text-xs" style={{ borderColor: 'var(--ds-border)' }}>
            <div className="font-bold">{t.title}</div>
            <div className="mt-0.5" style={muted}>{t.status}{t.assignee_name ? ` · ${t.assignee_name}` : ''}</div>
          </div>
        ))}
        <label className="block text-[13px] [@container(max-width:350px)]:text-[11px] font-extrabold">موعد المهمة
          <input dir="ltr" type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)}
            aria-label="اختيار تاريخ المهمة"
            className="mt-1 h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] w-full border px-3 text-[14px] [@container(max-width:350px)]:text-xs tabular-nums"
            style={{ ...boxStyle, color: 'var(--ds-text)' }} />
        </label>
        <div className="flex gap-2">
          <input dir="rtl" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)}
            placeholder="مهمة جديدة مرتبطة بالمحادثة"
            className="h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] min-w-0 flex-1 border px-3 text-right text-[14px] [@container(max-width:350px)]:text-xs"
            style={{ ...boxStyle, color: 'var(--ds-text)' }} />
          <button type="button" onClick={create} aria-label="إضافة مهمة"
            className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:w-[42px] [@container(max-width:350px)]:rounded-[10px]"
            style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    );
  }

  const addNote = async () => {
    if (!noteBody.trim() || !conv.lineId) return;
    const res = await fetch('/api/conversations/notes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId, body: noteBody.trim() }),
    });
    if (res.ok) {
      const j = await res.json().catch(() => ({}));
      if (j.note) setNotes((prev) => [j.note, ...prev]);
      setNoteBody('');
    } else notify({ kind: 'error', title: 'تعذّر حفظ الملاحظة.' });
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-xl border p-1" style={boxStyle}>
        {([['log', 'سجل النشاط'], ['team', 'فريق العمل']] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setSub(key)}
            className="h-[46px] flex-1 rounded-lg text-[14.5px] font-bold [@container(max-width:350px)]:h-[38px] [@container(max-width:350px)]:text-[11.9px]"
            style={{ background: sub === key ? 'var(--ds-surface)' : 'transparent', color: 'var(--ds-text)' }}>{label}</button>
        ))}
      </div>
      {sub === 'log' ? (
        <div className="space-y-1.5">
          {events.length === 0 && <div className={box} style={{ ...boxStyle, ...muted }}>لا أحداث مسجلة بعد</div>}
          {events.map((e: any, i: number) => (
            <div key={i} className="rounded-xl border px-3 py-2 text-[14px] [@container(max-width:350px)]:text-xs" style={{ borderColor: 'var(--ds-border)' }}>
              <div className="font-semibold">{e.title || e.label || e.type || 'حدث'}</div>
              {e.at && <div className="mt-0.5 tabular-nums" style={muted}><bdi dir="ltr">{String(e.at).slice(0, 16).replace('T', ' ')}</bdi></div>}
            </div>
          ))}
          <div className="space-y-1.5 pt-1">
            <div className="text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">ملاحظات داخلية</div>
            {notes.map((n: any) => (
              <div key={n.id} className={box} style={boxStyle}>
                <div>{n.body}</div>
                {n.author_name && <div className="mt-1" style={muted}>{n.author_name}</div>}
              </div>
            ))}
            <div className="flex gap-2">
              <input dir="rtl" value={noteBody} onChange={(e) => setNoteBody(e.target.value)}
                placeholder="ملاحظة داخلية جديدة"
                className="h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] min-w-0 flex-1 border px-3 text-right text-[14px] [@container(max-width:350px)]:text-xs"
                style={{ ...boxStyle, color: 'var(--ds-text)' }} />
              <button type="button" onClick={addNote} aria-label="إضافة ملاحظة"
                className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:w-[42px] [@container(max-width:350px)]:rounded-[10px]"
                style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {conv.assigneeName && <div className={box} style={boxStyle}>المسند إليه: <b>{conv.assigneeName}</b></div>}
          {team.length === 0 && <div className={box} style={{ ...boxStyle, ...muted }}>لا مشاركون مضافون بعد</div>}
          {team.map((p: any) => (
            <div key={p.staff_id} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-[14px] [@container(max-width:350px)]:text-xs" style={{ borderColor: 'var(--ds-border)' }}>
              <User className="h-4 w-4" strokeWidth={1.75} style={muted} /> {p.full_name}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
