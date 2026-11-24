'use client';

/**
 * إدارة الحملات للجوال (W-27) — تصميم المعتمد: سطر البوابة
 * التوضيحي، ثم بطاقات «موافقات معلّقة» بطلبيات الإطلاق الحقيقية
 * من lib/campaigns/admin (pendingApprovals فوق GET /api/campaigns)
 * مع أسباب طلب الموافقة، وقرارا موافقة/رفض عبر ask() ثم
 * PATCH /api/campaigns {id, action} — مسار القرار نفسه في صفحة
 * سطح المكتب، والبوابة campaigns.approve تُفرض خادمياً.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  pendingApprovals,
  type AdminCampaignRow,
  type PendingApprovalRow,
} from '../../lib/campaigns/admin';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { LoadNote, NoteLine } from './adminKit';

export function MobileCampaignsAdmin() {
  const router = useRouter();
  const { ask } = useOverlay();
  const [rows, setRows] = useState<AdminCampaignRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [decided, setDecided] = useState<Record<string, 'approve' | 'reject'>>({});

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'تعذر تحميل الحملات');
      setRows(Array.isArray(j.data) ? j.data : []);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الحملات');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pending: PendingApprovalRow[] = useMemo(
    () => (rows ? pendingApprovals(rows) : []),
    [rows]
  );

  const decide = async (c: PendingApprovalRow, action: 'approve' | 'reject') => {
    const ok = await ask(
      action === 'approve'
        ? {
            title: 'اعتماد إطلاق هذه الحملة؟',
            body: 'الاعتماد يفتح بوابة الإطلاق للمحرك. يُسجَّل قرارك في سجل التدقيق.',
            confirmLabel: 'اعتماد الإطلاق',
          }
        : {
            title: 'رفض إطلاق هذه الحملة؟',
            body: 'ستبقى الحملة محظورة الإرسال حتى تُعدَّل وتُعاد تقديمها. يُسجَّل قرارك في سجل التدقيق.',
            confirmLabel: 'رفض',
            danger: true,
          }
    );
    if (!ok) return;
    setBusy(c.id);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, action }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'فشل تسجيل القرار');
      notify({
        kind: 'success',
        title: action === 'approve' ? 'اعتُمد الإطلاق' : 'رُفض الإطلاق',
        body: `«${c.title}»`,
      });
      setDecided((d) => ({ ...d, [c.id]: action }));
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّر تسجيل القرار', body: e?.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <MobileScreen title="إدارة الحملات" onBack={() => router.back()}>
      <div dir="rtl" className="px-3.5 pb-5">
        <NoteLine>
          بوابة الموافقة: أي حملة تتجاوز ٥٠٠ مستلم أو تنطلق من خط بارد تحتاج اعتمادًا هنا قبل الإرسال
        </NoteLine>
        <div className="mb-1 mt-1 text-[13px] font-bold text-[var(--text-main)]">موافقات معلّقة</div>
        {!rows ? (
          <LoadNote error={error} />
        ) : pending.length === 0 ? (
          <LoadNote empty="لا توجد موافقات معلّقة — كل الحملات محسومة" />
        ) : (
          pending.map((c) => {
            const done = decided[c.id];
            return (
              <div key={c.id} className="mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px]">
                <b className="block text-[14px] text-[var(--text-main)]">{c.title}</b>
                <span className="mt-0.5 block text-[12px] tabular-nums text-[var(--text-secondary)]">
                  <bdi>{c.recipients_count}</bdi> مستلم
                  {c.approval?.reasons?.length
                    ? ` · سبب طلب الموافقة: ${c.approval.reasons.join('؛ ')}`
                    : ''}
                </span>
                {done ? (
                  <div className="mt-2.5 text-[13px] font-bold text-[var(--ok)]">
                    {done === 'approve' ? 'اعتُمد الإطلاق ✓' : 'رُفض الإطلاق'}
                  </div>
                ) : (
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() => void decide(c, 'approve')}
                      className="min-h-[44px] flex-1 rounded-xl bg-[var(--accent-d)] text-[13px] font-bold text-white disabled:opacity-50"
                    >
                      اعتماد الإطلاق
                    </button>
                    <button
                      type="button"
                      disabled={busy === c.id}
                      onClick={() => void decide(c, 'reject')}
                      className="min-h-[44px] flex-1 rounded-xl border border-[var(--bad)] text-[13px] font-bold text-[var(--bad)] disabled:opacity-50"
                    >
                      رفض
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </MobileScreen>
  );
}
