'use client';

/**
 * قسم «طلبات الوصول» للمشرف (الهيكلية 1.3): طلبات بانتظار قراره
 * من نظام الطلبات القائم (/api/permission-requests عبر
 * lib/notifications/pendingRequests) — اعتماد أو رفض بـask()/
 * notify()، وتحديث متفائل مع تراجع عند فشل الخادم. الفرض الخادمي
 * لنطاق المشرف (صناديقه فقط) مرحلة 2؛ الخادم اليوم يقرر من هو
 * معتمِد أصلاً (inbox.approve_access).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, Loader2, XCircle } from 'lucide-react';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import {
  decidePermissionRequest,
  fetchPendingRequests,
  type PendingRequest,
} from '../../lib/notifications/pendingRequests';

export function AccessSection() {
  const { ask } = useOverlay();
  const [requests, setRequests] = useState<PendingRequest[] | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRequests(await fetchPendingRequests());
  }, []);

  useEffect(() => { void load(); }, [load]);

  const decide = async (req: PendingRequest, decision: 'approved' | 'rejected') => {
    const label = req.type_label || 'الطلب';
    const res = await ask({
      title: decision === 'approved' ? `الموافقة على ${label}؟` : `رفض ${label}؟`,
      body:
        decision === 'approved'
          ? 'سيُفعَّل القرار فوراً لهذه المحادثة فقط، وسيصل الطالب إشعار بالنتيجة.'
          : 'سيصل الطالب إشعار بالرفض، ويبقى وضع المحادثة كما هو.',
      confirmLabel: decision === 'approved' ? 'موافقة' : 'رفض',
      danger: decision === 'rejected',
    });
    if (!res.confirmed) return;
    // تحديث متفائل مع تراجع كامل عند فشل الخادم.
    const before = requests;
    setRequests((prev) => (prev || []).filter((r) => r.id !== req.id));
    setDecidingId(req.id);
    const result = await decidePermissionRequest(req.id, decision);
    setDecidingId(null);
    if (result.ok) {
      notify({
        title: decision === 'approved' ? 'تمت الموافقة — أُشعر الموظف فوراً' : 'تم رفض الطلب — أُشعر الموظف',
        kind: decision === 'approved' ? 'success' : 'info',
      });
      if (decision === 'approved') {
        window.dispatchEvent(new CustomEvent('hub:conversations-refresh'));
      }
    } else {
      setRequests(before);
      notify({ title: result.error, kind: 'error' });
    }
  };

  if (requests === null) {
    return (
      <p className="rounded-3xl bg-[var(--card-bg)] p-4 text-sm text-[var(--text-muted)] shadow-sm">
        لا طلبات بانتظار قرارك — أو ليست لديك صلاحية الاعتماد.
      </p>
    );
  }
  if (requests.length === 0) {
    return (
      <p className="rounded-3xl bg-[var(--card-bg)] p-4 text-sm text-[var(--text-muted)] shadow-sm">
        لا طلبات وصول بانتظار قرارك الآن. الطلبات الجديدة تصلك هنا وفي جرس الإشعارات.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {requests.map((req) => {
        const deciding = decidingId === req.id;
        return (
          <article
            key={req.id}
            className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0 flex-1">
                <strong className="block truncate text-[15px] font-bold text-[var(--text-main)]">
                  {req.type_label || 'طلب وصول'}
                  {req.staff_name ? ` — ${req.staff_name}` : ''}
                </strong>
                <small className="mt-0.5 block text-xs font-medium text-[var(--text-muted)]">
                  {[req.inbox_name, req.chat_name, req.escalated ? 'مُصعّد' : null]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                {req.reason && (
                  <p className="mt-2 text-sm text-[var(--text-muted)]">{req.reason}</p>
                )}
              </div>
              <span className="flex-none text-xs font-semibold text-[var(--text-muted)]">
                بانتظار قرارك
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={deciding}
                onClick={() => void decide(req, 'approved')}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-white disabled:opacity-60"
              >
                {deciding ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CheckCircle className="h-4 w-4" aria-hidden />}
                موافقة
              </button>
              <button
                type="button"
                disabled={deciding}
                onClick={() => void decide(req, 'rejected')}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--bad)] px-4 text-sm font-bold text-[var(--bad)] disabled:opacity-60"
              >
                <XCircle className="h-4 w-4" aria-hidden />
                رفض
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
