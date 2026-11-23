'use client';

import React, { useEffect, useState } from 'react';
import { Segmented, Switch } from '../ui';
import { trashApi } from '../../lib/trash/trashApi';
import { DEFAULT_RETENTION, type RetentionPolicy as Policy } from '../../lib/trash/types';
import { toast } from '../common/Toaster';

/** بطاقة سياسة الاحتفاظ (16-و): مدة 30 يوماً افتراضياً، والمسح التلقائي معطّل افتراضياً */
export function RetentionPolicyCard() {
  const [policy, setPolicy] = useState<Policy>(DEFAULT_RETENTION);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await trashApi.getRetention();
        setPolicy(res.data);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل سياسة الاحتفاظ');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async (next: Policy) => {
    setPolicy(next);
    setSaving(true);
    setError(null);
    try {
      const res = await trashApi.saveRetention(next);
      setPolicy(res.data);
      toast({ title: 'تم حفظ سياسة الاحتفاظ', kind: 'success' });
    } catch (e: any) {
      setError(e?.message || 'تعذر حفظ سياسة الاحتفاظ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="سياسة الاحتفاظ" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h3 className="font-bold text-[var(--text-main)]">سياسة الاحتفاظ</h3>
      {loading ? (
        <p className="mt-2 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : (
        <div className="mt-3 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <b className="block text-sm">مدة الاحتفاظ قبل أهلية الحذف النهائي</b>
              <small className="text-[var(--text-muted)]">بعد انتهائها يصبح العنصر مؤهلاً للتطهير اليدوي من السلة</small>
            </div>
            <Segmented
              ariaLabel="مدة الاحتفاظ"
              size="sm"
              value={String(policy.retention_days)}
              onChange={(v) => save({ ...policy, retention_days: Number(v) })}
              options={[
                { value: '7', label: '7 أيام' },
                { value: '30', label: '30 يوماً' },
                { value: '90', label: '90 يوماً' },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <b className="block text-sm">المسح التلقائي بعد انتهاء المدة</b>
              <small className="text-[var(--text-muted)]">معطّل افتراضياً — التطهير يدوي فقط حتى تفعّله هنا</small>
            </div>
            <Switch
              ariaLabel="المسح التلقائي بعد انتهاء المدة"
              checked={policy.auto_purge}
              disabled={saving}
              onChange={(v) => save({ ...policy, auto_purge: v })}
            />
          </div>
          {error && <p role="alert" className="text-sm text-[var(--bad)]">{error}</p>}
        </div>
      )}
    </section>
  );
}
