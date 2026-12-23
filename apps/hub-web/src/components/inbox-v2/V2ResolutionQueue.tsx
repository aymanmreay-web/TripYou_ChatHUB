/**
 * @task طابور اعتماد الحل داخل تفاصيل المحادثة
 * طلب حل هذه المحادثة، وطلباتي، وطابور المعلّقة للمشرفين باعتماد
 * ورفض فوق عقود resolution-requests القائمة بصلاحياتها الخادمية.
 */
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { V2ConvItem } from './types';
import {
  decideResolutionApi, fetchMyResolutions, fetchResolutionQueue, requestResolutionApi,
} from '../../lib/inbox-v2/actions';
import { notify } from '../overlay/notify';
import { useApp } from '../../context/AppContext';

export function V2ResolutionQueue({ conv, onReload }: { conv: V2ConvItem; onReload: () => void }) {
  const { user } = useApp();
  const canApprove = user?.role === 'super_admin'
    || Boolean(user?.permissions?.includes('inbox.approve_resolution'));
  const [pending, setPending] = useState<any[]>([]);
  const [mine, setMine] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [q, m] = await Promise.all([
      canApprove ? fetchResolutionQueue() : Promise.resolve({ ok: false, json: {} }),
      fetchMyResolutions(),
    ]);
    if (q.ok) setPending(Array.isArray(q.json.items) ? q.json.items : []);
    if (m.ok) setMine(Array.isArray(m.json.items) ? m.json.items : []);
  }, [canApprove]);
  useEffect(() => { void load(); }, [load]);

  const request = async () => {
    if (busy) return;
    setBusy(true);
    const { ok, json } = await requestResolutionApi(conv);
    setBusy(false);
    if (ok) { notify({ kind: 'success', title: 'أُرسل طلب اعتماد الحل للمشرفين.' }); void load(); }
    else notify({ kind: 'error', title: json?.error || 'تعذّر طلب اعتماد الحل.' });
  };

  const decide = async (id: string, decision: 'approve' | 'reject') => {
    const { ok, json } = await decideResolutionApi(id, decision);
    if (ok) {
      notify({ kind: 'success', title: decision === 'approve' ? 'اعتُمد الحل.' : 'رُفض طلب الحل.' });
      void load(); onReload();
    } else notify({ kind: 'error', title: json?.error || 'تعذّر البت في الطلب.' });
  };

  const myPending = mine.find((r) => r.chat_jid === conv.chatJid && r.status === 'pending');
  return (
    <div className="space-y-2 rounded-2xl border p-3"
      style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
      <div className="flex items-center gap-1.5 text-[14px] [@container(max-width:350px)]:text-xs font-extrabold">
        <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
        اعتماد الحل
      </div>
      {myPending
        ? <p className="text-[14px] [@container(max-width:350px)]:text-xs" style={{ color: 'var(--ds-text-muted)' }}>طلب حل هذه المحادثة بانتظار اعتماد مشرف.</p>
        : (
          <button type="button" onClick={request} disabled={busy}
            className="min-h-[44px] w-full rounded-xl text-[14px] [@container(max-width:350px)]:text-xs font-bold disabled:opacity-50"
            style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
            طلب اعتماد حل هذه المحادثة
          </button>
        )}
      {canApprove && pending.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[13px] [@container(max-width:350px)]:text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>
            طابور المعلّقة (<bdi dir="ltr" className="tabular-nums">{pending.length}</bdi>)
          </div>
          {pending.map((r) => (
            <div key={r.id} className="rounded-xl border px-3 py-2 text-[14px] [@container(max-width:350px)]:text-xs" style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-surface)' }}>
              <div className="truncate font-bold">{r.title || r.chat_jid}</div>
              <div className="mt-0.5" style={{ color: 'var(--ds-text-muted)' }}>
                {r.requester_name || 'موظف'}
                {r.created_at ? <> · <bdi dir="ltr" className="tabular-nums">{String(r.created_at).slice(0, 16).replace('T', ' ')}</bdi></> : null}
              </div>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => decide(r.id, 'approve')}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg text-[14px] [@container(max-width:350px)]:text-xs font-bold"
                  style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} /> اعتماد
                </button>
                <button type="button" onClick={() => decide(r.id, 'reject')}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-lg border text-[14px] [@container(max-width:350px)]:text-xs font-bold"
                  style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-danger)' }}>
                  <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} /> رفض
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
