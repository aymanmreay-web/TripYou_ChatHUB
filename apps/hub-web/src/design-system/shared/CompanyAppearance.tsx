/**
 * @task افتراضي مظهر الشركة والعودة إليه: المدير الأعلى يعتمد المظهر
 * الفعّال الحالي افتراضياً للشركة في قاعدة البيانات، وأي مستخدم يصفّر
 * تفضيله الشخصي فيعود تابعاً لافتراضي الشركة. الحفظ خادمياً حصراً.
 */
'use client';

import { useEffect, useState } from 'react';
import { Building2, RotateCcw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  getEffectivePreference,
  resetUserPreference,
  saveCompanyDefault,
  subscribeAppearance,
} from '../services/appearanceService';
import type { AppearancePreference } from '../types/appearancePreference';
import { toast } from '../../components/common/Toaster';
import { Button } from './Button';
import { dsFont, dsTransition, pad } from './ds';

export function CompanyAppearance() {
  const { user, modePreference, setModePreference } = useApp();
  const [effective, setEffective] = useState<AppearancePreference>(getEffectivePreference);
  const [busy, setBusy] = useState(false);
  const isSuper = user?.role === 'super_admin';

  useEffect(() => subscribeAppearance(setEffective), []);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await action();
      toast({ title: done, kind: 'success' });
    } catch {
      toast({ title: 'تعذّر تنفيذ طلب المظهر', kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      dir="rtl"
      className="border"
      style={{
        ...dsFont, ...dsTransition,
        background: 'var(--ds-surface)', color: 'var(--ds-text)',
        borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-lg)',
        boxShadow: 'var(--ds-shadow-sm)', padding: pad(4),
      }}
    >
      <h3 className="mb-3 text-base font-semibold">افتراضي الشركة</h3>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="وضع المظهر">
        {([['light', 'فاتح'], ['dark', 'داكن'], ['system', 'اتباع النظام']] as const).map(([v, label]) => (
          <Button key={v} size="sm" variant={modePreference === v ? 'primary' : 'secondary'}
            onClick={() => setModePreference?.(v)}>{label}</Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {isSuper ? (
          <Button
            icon={Building2}
            disabled={busy}
            onClick={() => void run(
              () => saveCompanyDefault(effective),
              'اعتُمد المظهر الحالي افتراضياً للشركة',
            )}
          >
            اعتماد الحالي افتراضياً للشركة
          </Button>
        ) : null}
        <Button
          variant="secondary"
          icon={RotateCcw}
          disabled={busy}
          onClick={() => void run(resetUserPreference, 'عاد مظهرك إلى افتراضي الشركة')}
        >
          العودة لافتراضي الشركة
        </Button>
      </div>
    </section>
  );
}
