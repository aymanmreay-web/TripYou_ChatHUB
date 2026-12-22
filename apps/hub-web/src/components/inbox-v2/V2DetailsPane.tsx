/**
 * @task عمود تفاصيل المحادثة: ترويسة 76px ونجمة مفضلة حقيقية و4 تابات مربوطة
 * الوسوم من دمج القاعدة وتُدار بمسارها، والتصدير من رسائل الخيط المعروض،
 * والقفل بمسار الأقفال الخادمي — لا زر بلا معالج.
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Download, Lock, Star, Tag, User, Users, X } from 'lucide-react';
import type { V2ConvItem, V2InfoTab, V2Message, V2RowAction, V2Tag } from './types';
import { V2DetailsTabs } from './V2DetailsTabs';
import { memberCountLabel } from '../../lib/inbox-v2/mapList';
import { downloadTextFile, formatChatTranscript } from '../../lib/inbox/exportChat';
import { notify } from '../overlay/notify';
import { useApp } from '../../context/AppContext';
import { fetchStaffOptions, type StaffOption } from '../settings/inboxes/inboxAdminShared';
import { setDynamicStatuses, statusLabel, type DynamicStatusDef } from '../../lib/inbox/uiMaps';

interface Props {
  conv: V2ConvItem | null;
  messages: V2Message[];
  onClose: () => void;
  onRowAction: (conv: V2ConvItem, action: V2RowAction) => void;
  onReload: () => void;
}

export function V2DetailsPane({ conv, messages, onClose, onRowAction, onReload }: Props) {
  const { user } = useApp();
  const [tab, setTab] = useState<V2InfoTab>('chat');
  const [allTags, setAllTags] = useState<V2Tag[]>([]);
  const [tagPick, setTagPick] = useState('');
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [statuses, setStatuses] = useState<DynamicStatusDef[]>([]);

  useEffect(() => {
    fetch('/api/tags', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setAllTags(Array.isArray(j?.tags)
        ? j.tags.map((t: any) => ({ id: t.id, name: t.name_ar || t.name, color: t.color, kind: t.kind })) : []))
      .catch(() => {});
    fetchStaffOptions().then(setStaff).catch(() => {});
    fetch('/api/statuses', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const defs = Array.isArray(j?.statuses) ? j.statuses : [];
        setDynamicStatuses(defs);
        setStatuses(defs);
      })
      .catch(() => {});
  }, []);

  if (!conv) return null;
  const tabs: Array<{ key: V2InfoTab; label: string }> = [
    { key: 'chat', label: 'المحادثة' },
    { key: 'group', label: conv.isGroup ? 'المجموعة' : 'جهة الاتصال' },
    { key: 'tasks', label: 'المهام' },
    { key: 'activity', label: 'سجل النشاط' },
  ];

  const changeTag = async (tagId: string, action: 'add' | 'remove') => {
    if (!tagId || !conv.lineId) return;
    const res = await fetch('/api/conversations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId, tag_id: tagId, action }),
    });
    if (res.ok) onReload();
    else notify({ kind: 'error', title: 'تعذّر تحديث الوسم.' });
  };

  const can = (perm: string) => user?.role === 'super_admin' || Boolean(user?.permissions?.includes(perm));
  const patchConv = async (body: Record<string, unknown>, failTitle: string) => {
    if (!conv.lineId) return;
    const res = await fetch('/api/conversations', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId, ...body }),
    });
    if (res.ok) onReload();
    else {
      const j = await res.json().catch(() => null);
      notify({ kind: 'error', title: j?.error || failTitle });
    }
  };

  const exportChat = () => {
    const text = formatChatTranscript(conv.title, messages.map((m) => ({
      ts: m.ts, sender_name: m.senderName, direction: m.fromMe ? 'out' : 'in',
      body: m.body, media_type: m.mediaType, media_url: m.mediaUrl, is_deleted: m.isDeleted,
    })));
    downloadTextFile(`${conv.title}.txt`, text);
  };

  const lockChat = async () => {
    const res = await fetch('/api/conversations/locks', {
      method: conv.isLocked ? 'DELETE' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId }),
    });
    if (res.ok) onReload();
    else notify({ kind: 'error', title: 'تعذّر تغيير قفل المحادثة.' });
  };

  return (
    <aside dir="rtl" aria-label="تفاصيل المحادثة"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
      <header className="relative border-b p-4 text-center" style={{ borderColor: 'var(--ds-border)' }}>
        <button type="button" onClick={onClose} aria-label="إغلاق التفاصيل"
          className="absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-lg border"
          style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
        {conv.avatarUrl
          ? <img src={conv.avatarUrl} alt="" className="mx-auto mb-2 h-[76px] w-[76px] rounded-full object-cover" />
          : <div className="mx-auto mb-2 grid h-[76px] w-[76px] place-items-center rounded-full border"
              style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
              {conv.isGroup ? <Users className="h-8 w-8" strokeWidth={1.75} /> : <User className="h-8 w-8" strokeWidth={1.75} />}
            </div>}
        <div className="flex items-center justify-center gap-1.5">
          <button type="button" onClick={() => onRowAction(conv, 'favorite')} aria-label="المفضلة" className="grid h-8 w-8 place-items-center">
            <Star className="h-4 w-4" strokeWidth={1.75}
              style={{ color: conv.isFavorite ? 'var(--ds-warning)' : 'var(--ds-text-muted)' }}
              fill={conv.isFavorite ? 'currentColor' : 'none'} />
          </button>
          <h3 className="truncate text-base font-extrabold">{conv.title}</h3>
        </div>
        <p className="mt-0.5 text-xs tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>
          {memberCountLabel(conv) || (conv.phone ? <bdi dir="ltr">{conv.phone}</bdi> : 'محادثة')}
        </p>
      </header>

      <nav className="flex border-b px-2 pt-1.5" style={{ borderColor: 'var(--ds-border)' }}>
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)}
            className="min-h-[40px] flex-1 whitespace-nowrap border-b-2 py-2 text-xs font-bold"
            style={{
              borderBottomColor: tab === t.key ? 'var(--ds-accent)' : 'transparent',
              color: tab === t.key ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
            }}>{t.label}</button>
        ))}
      </nav>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-right text-sm">
        {tab === 'chat' && (
          <>
            <div className="space-y-2 rounded-2xl border p-3"
              style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                <Tag className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} /> الوسوم
              </div>
              <div className="flex flex-wrap gap-1.5">
                {conv.tags.length === 0 && <span className="text-xs" style={{ color: 'var(--ds-text-muted)' }}>لا وسوم بعد</span>}
                {conv.tags.filter((t) => t.kind !== 'whatsapp').map((t) => (
                  <span key={t.id} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                    style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-surface)' }}>
                    {t.name}
                    <button type="button" aria-label={`إزالة وسم ${t.name}`} onClick={() => changeTag(t.id, 'remove')}>
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  </span>
                ))}
              </div>
              {conv.tags.some((t) => t.kind === 'whatsapp') && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold" style={{ color: 'var(--ds-text-muted)' }}>
                    وسوم واتساب — من تطبيق واتساب، للعرض فقط
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {conv.tags.filter((t) => t.kind === 'whatsapp').map((t) => (
                      <span key={t.id} className="rounded-full border px-2.5 py-1 text-[11px]"
                        style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>{t.name}</span>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <select dir="rtl" value={tagPick} onChange={(e) => setTagPick(e.target.value)} aria-label="اختيار وسم"
                  className="min-h-[40px] min-w-0 flex-1 rounded-xl border px-2 text-xs"
                  style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
                  <option value="">اختر وسماً للإضافة</option>
                  {allTags.filter((t) => !conv.tags.some((c) => c.id === t.id))
                    .map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <button type="button" onClick={() => changeTag(tagPick, 'add')}
                  className="min-h-[40px] rounded-xl px-4 text-xs font-bold"
                  style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>إضافة</button>
              </div>
            </div>
            <div className="space-y-2 rounded-2xl border p-3"
              style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
              <label className="block text-xs font-extrabold">الإسناد
                <select dir="rtl" aria-label="إسناد المحادثة"
                  value={conv.assigneeId || ''}
                  disabled={!can('inbox.assign') && Boolean(conv.assigneeId)}
                  onChange={(e) => void patchConv({ staff_id: e.target.value || null }, 'تعذّر تغيير الإسناد.')}
                  className="mt-1 min-h-[40px] w-full rounded-xl border px-2 text-xs"
                  style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
                  <option value="">غير مسندة</option>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-extrabold">الحالة
                <select dir="rtl" aria-label="حالة المحادثة"
                  value={(conv.statusLabel || '').toLowerCase()}
                  disabled={!can('inbox.change_status') && conv.assigneeId !== user?.id}
                  onChange={(e) => void patchConv({ status: e.target.value }, 'تعذّر تغيير الحالة.')}
                  className="mt-1 min-h-[40px] w-full rounded-xl border px-2 text-xs"
                  style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
                  {!conv.statusLabel && <option value="">بلا حالة</option>}
                  {statuses.length > 0
                    ? statuses.map((s) => <option key={s.key} value={s.key}>{s.title_ar}</option>)
                    : ['open', 'in_progress', 'pending', 'resolved', 'snoozed', 'escalated']
                        .map((k) => <option key={k} value={k}>{statusLabel(k as never)}</option>)}
                </select>
              </label>
            </div>
            <V2DetailsTabs conv={conv} tab="chat" />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={exportChat}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold"
                style={{ borderColor: 'var(--ds-border)' }}>
                <Download className="h-3.5 w-3.5" strokeWidth={1.75} /> تصدير
              </button>
              <button type="button" onClick={lockChat}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold"
                style={{ borderColor: 'var(--ds-border)' }}>
                <Lock className="h-3.5 w-3.5" strokeWidth={1.75} /> {conv.isLocked ? 'إزالة القفل' : 'قفل المحادثة'}
              </button>
            </div>
          </>
        )}
        {tab !== 'chat' && <V2DetailsTabs conv={conv} tab={tab} />}
      </div>
    </aside>
  );
}
