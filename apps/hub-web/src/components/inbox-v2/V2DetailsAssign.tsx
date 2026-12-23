/**
 * @task إسناد المحادثة وحالتها من تعريفات قاعدة البيانات بصلاحياتهما
 * الحالة بعناوينها العربية من hub.status_definitions عبر /api/statuses،
 * والخادم حارس أخير؛ اقتناص غير المسندة للنفس كما عقده القائم.
 */
'use client';

import React, { useEffect, useState } from 'react';
import type { V2ConvItem } from './types';
import { notify } from '../overlay/notify';
import { useApp } from '../../context/AppContext';
import { fetchStaffOptions, type StaffOption } from '../settings/inboxes/inboxAdminShared';
import { setDynamicStatuses, statusLabel, type DynamicStatusDef } from '../../lib/inbox/uiMaps';

export function V2DetailsAssign({ conv, onReload }: { conv: V2ConvItem; onReload: () => void }) {
  const { user } = useApp();
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [statuses, setStatuses] = useState<DynamicStatusDef[]>([]);

  useEffect(() => {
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
  const selectCls = 'mt-1 h-[52px] rounded-[14px] [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px] w-full border px-2 text-[14px] [@container(max-width:350px)]:text-xs';
  const selectStyle = { background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' };

  return (
    <>
    <div className="space-y-2 rounded-2xl border p-3"
      style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
      <label className="block text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">الإسناد
        <select dir="rtl" aria-label="إسناد المحادثة" value={conv.assigneeId || ''}
          disabled={!can('inbox.assign') && Boolean(conv.assigneeId)}
          onChange={(e) => void patchConv({ staff_id: e.target.value || null }, 'تعذّر تغيير الإسناد.')}
          className={selectCls} style={selectStyle}>
          <option value="">غير مسندة</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </select>
      </label>
      <label className="block text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">الحالة
        <select dir="rtl" aria-label="حالة المحادثة" value={(conv.statusLabel || '').toLowerCase()}
          disabled={!can('inbox.change_status') && conv.assigneeId !== user?.id}
          onChange={(e) => void patchConv({ status: e.target.value }, 'تعذّر تغيير الحالة.')}
          className={selectCls} style={selectStyle}>
          {!conv.statusLabel && <option value="">بلا حالة</option>}
          {statuses.length > 0
            ? statuses.map((s) => <option key={s.key} value={s.key}>{s.title_ar}</option>)
            : ['open', 'in_progress', 'pending', 'resolved', 'snoozed', 'escalated']
                .map((k) => <option key={k} value={k}>{statusLabel(k as never)}</option>)}
        </select>
      </label>
    </div>
    <div aria-hidden className="-mt-2 border-b" style={{ borderColor: 'var(--ds-border)' }} />
    </>
  );
}
