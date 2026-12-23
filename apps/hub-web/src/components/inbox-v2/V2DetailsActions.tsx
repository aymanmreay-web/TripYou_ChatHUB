/**
 * @task أفعال تفاصيل المحادثة: قوائم، اجتماع عميل، إبلاغ، منطقة خطر، قفل
 * كل فعل فوق عقده الخادمي بصلاحياته؛ الحذف نقل للسلة للمدير حصراً
 * بلا حذف فيزيائي، وإزالة القفل بإثبات رمز أو بصمة لا بلا إثبات.
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Flag, ListPlus, Lock, LockOpen, Trash2, Video } from 'lucide-react';
import type { V2ConvItem, V2RowAction } from './types';
import {
  createClientMeetingApi, fetchConversationLists, fetchListItems,
  reportClientMeetingApi, reportConversationApi, toggleListItemApi,
} from '../../lib/inbox-v2/actions';
import { lockApi } from '../../lib/profile/lockSecurityClient';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { useApp } from '../../context/AppContext';

interface Props {
  conv: V2ConvItem;
  onRowAction: (conv: V2ConvItem, action: V2RowAction) => void;
  onReload: () => void;
  onSendText?: (text: string) => Promise<boolean>;
  /** lists: قسم القوائم وحده تحت إضافة الوسم؛ actions: بقية الأفعال. */
  section?: 'lists' | 'actions';
}

export function V2DetailsActions({ conv, onRowAction, onReload, onSendText, section }: Props) {
  const { user } = useApp();
  const { ask } = useOverlay();
  const [lists, setLists] = useState<any[]>([]);
  const [memberOf, setMemberOf] = useState<Set<string>>(new Set());
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState('spam');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const canTrash = user?.role === 'super_admin' || Boolean(user?.permissions?.includes('inbox.delete'));
  const canMeeting = user?.role === 'super_admin' || Boolean(user?.permissions?.includes('meetings.create'));

  useEffect(() => {
    if (section === 'actions') return;
    let alive = true;
    fetchConversationLists().then(async ({ ok, json }) => {
      if (!alive || !ok) return;
      const rows = Array.isArray(json.lists) ? json.lists : [];
      setLists(rows);
      const memberships = await Promise.all(rows.map(async (l: any) => {
        const r = await fetchListItems(l.id);
        return r.ok && Array.isArray(r.json.items) && r.json.items.includes(conv.chatJid) ? l.id : null;
      }));
      if (alive) setMemberOf(new Set(memberships.filter(Boolean)));
    }).catch(() => {});
    return () => { alive = false; };
  }, [conv.chatJid, section]);

  const toggleList = async (listId: string) => {
    const add = !memberOf.has(listId);
    const { ok, json } = await toggleListItemApi(listId, conv.chatJid, add);
    if (ok) {
      setMemberOf((prev) => { const n = new Set(prev); if (add) n.add(listId); else n.delete(listId); return n; });
    } else notify({ kind: 'error', title: json?.error || 'تعذّر تحديث القائمة.' });
  };

  const clientMeeting = async () => {
    if (busy || !onSendText) return;
    setBusy(true);
    const { ok, json } = await createClientMeetingApi(conv, 'video');
    if (!ok || !json.join_url) {
      setBusy(false);
      notify({ kind: 'error', title: json?.error || 'تعذّر إنشاء اجتماع العميل.' });
      return;
    }
    const sent = await onSendText(`رابط اجتماع العميل: ${json.join_url}`);
    await reportClientMeetingApi(json.meeting.id, sent, sent ? undefined : 'send_failed');
    setBusy(false);
    notify(sent
      ? { kind: 'success', title: 'أُنشئ اجتماع العميل وأُرسل رابطه.' }
      : { kind: 'error', title: 'أُنشئ الاجتماع وتعذّر إرسال رابطه.' });
  };

  const submitReport = async () => {
    if (busy) return;
    setBusy(true);
    const { ok, json } = await reportConversationApi(conv, reason, note.trim() || undefined);
    setBusy(false);
    if (ok) { setReportOpen(false); setNote(''); notify({ kind: 'success', title: 'سُجّل الإبلاغ وسيُراجع.' }); }
    else notify({ kind: 'error', title: json?.error || 'تعذّر تسجيل الإبلاغ.' });
  };

  const lockToggle = async () => {
    if (!conv.lineId || busy) return;
    setBusy(true);
    try {
      if (!conv.isLocked) {
        await lockApi.lock(conv.chatJid, conv.lineId, conv.title);
        notify({ kind: 'success', title: 'قُفلت المحادثة.' });
      } else if (conv.lockUnlocked) {
        await lockApi.relock(conv.chatJid, conv.lineId);
        notify({ kind: 'success', title: 'أُعيد قفل المحادثة.' });
      } else {
        const verdict = await ask({
          title: 'إزالة قفل المحادثة؟',
          body: 'إزالة القفل نهائياً تتطلب إثبات بصمتك. للفك المؤقت افتح المحادثة وأدخل الرمز أو البصمة.',
          confirmLabel: 'إزالة بالبصمة', danger: true,
        });
        if (!verdict.confirmed) { setBusy(false); return; }
        const token = await lockApi.stepUpWithFingerprint();
        await lockApi.removeLock(conv.chatJid, conv.lineId, { stepup_token: token });
        notify({ kind: 'success', title: 'أُزيل قفل المحادثة.' });
      }
      onReload();
    } catch (err: any) {
      notify({ kind: 'error', title: err?.message || 'تعذّر تغيير قفل المحادثة.' });
    } finally { setBusy(false); }
  };

  useEffect(() => {
    const openReport = () => setReportOpen(true);
    const doLock = () => { void lockToggle(); };
    window.addEventListener('v2-details-report', openReport);
    window.addEventListener('v2-details-lock', doLock);
    return () => { window.removeEventListener('v2-details-report', openReport); window.removeEventListener('v2-details-lock', doLock); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.chatJid, conv.isLocked, conv.lockUnlocked, busy]);
  const btn = 'flex h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] items-center justify-center gap-1.5 border text-[14px] [@container(max-width:350px)]:text-xs font-semibold';
  const showLists = section !== 'actions';
  const showActions = section !== 'lists';
  return (
    <div className="space-y-3">
      {showLists && (
      <div className="space-y-2 rounded-2xl border p-3"
        style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
        <div className="flex items-center gap-1.5 text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">
          <ListPlus className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
          إضافة إلى قائمة
        </div>
        {lists.length === 0
          ? <p className="text-[14px] [@container(max-width:350px)]:text-xs" style={{ color: 'var(--ds-text-muted)' }}>لا قوائم متوفرة بعد — تُنشأ من قسم الوسوم والقوائم.</p>
          : (
            <div className="flex flex-wrap gap-1.5">
              {lists.map((l) => (
                <button key={l.id} type="button" onClick={() => toggleList(l.id)}
                  className="min-h-[38px] rounded-full border px-3 py-1 text-[13px] [@container(max-width:350px)]:text-[11px] font-bold"
                  style={{
                    borderColor: memberOf.has(l.id) ? 'var(--ds-accent)' : 'var(--ds-border)',
                    background: memberOf.has(l.id) ? 'var(--ds-accent-soft)' : 'var(--ds-surface)',
                    color: memberOf.has(l.id) ? 'var(--ds-accent)' : 'var(--ds-text)',
                  }}>{l.name}</button>
              ))}
            </div>
          )}
      </div>
      )}

      {showActions && (<>
      <div className="grid grid-cols-2 gap-2">
        {canMeeting && onSendText && (
          <button type="button" onClick={clientMeeting} disabled={busy} className={btn} style={{ borderColor: 'var(--ds-border)' }}>
            <Video className="h-3.5 w-3.5" strokeWidth={1.75} /> اجتماع العميل
          </button>
        )}

      </div>

      {reportOpen && (
        <div className="space-y-2 rounded-2xl border p-3" style={{ borderColor: 'var(--ds-border)' }}>
          <select dir="rtl" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="سبب الإبلاغ"
            className="h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] w-full border px-3 text-[14px] [@container(max-width:350px)]:text-xs"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
            <option value="spam">رسائل مزعجة</option>
            <option value="abuse">إساءة</option>
            <option value="fraud">احتيال</option>
            <option value="other">أخرى</option>
          </select>
          <input dir="rtl" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة للمشرف (اختياري)"
            className="h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] w-full border px-3 text-right text-[14px] [@container(max-width:350px)]:text-xs"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }} />
          <button type="button" onClick={submitReport} disabled={busy}
            className="h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] w-full text-[14px] [@container(max-width:350px)]:text-xs font-bold disabled:opacity-50"
            style={{ background: 'var(--ds-danger)', color: 'var(--ds-on-accent)' }}>إرسال الإبلاغ</button>
        </div>
      )}

      </>)}
    </div>
  );
}
