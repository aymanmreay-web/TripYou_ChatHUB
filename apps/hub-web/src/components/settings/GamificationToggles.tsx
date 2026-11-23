'use client';

import React, { useEffect, useState } from 'react';
import { Switch } from '../ui';
import { gamificationApi } from '../../lib/trash/trashApi';
import {
  DEFAULT_GAMIFICATION,
  type GamificationSettings,
} from '../../lib/settings/gamification';
import { toast } from '../common/Toaster';

const ROWS: { key: keyof GamificationSettings; title: string; desc: string }[] = [
  { key: 'show_satisfaction', title: 'إظهار نسبة الرضا', desc: 'لا مصدر بيانات لها اليوم — عند التفعيل تظهر «لا بيانات بعد» ولا يُختلق أي رقم' },
  { key: 'show_leaderboards', title: 'إظهار لوحات الترتيب', desc: 'المتصدرون بين الموظفين في «مساحتي»' },
  { key: 'show_badges', title: 'إظهار الأوسمة', desc: 'شارات الإنجاز في «مساحتي»' },
];

/** مفاتيح «مساحتي والتحفيز» (9ب): التحكم للمدير الأعلى فقط، والثلاثة معطّلة افتراضياً.
 *  لغير المدير الأعلى تظهر الحالة قراءةً فقط (الفرض الحقيقي في الخادم). */
export function GamificationToggles({ isSuper = false }: { isSuper?: boolean }) {
  const [value, setValue] = useState<GamificationSettings>(DEFAULT_GAMIFICATION);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await gamificationApi.get();
        setValue(res.data);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل إعدادات التحفيز');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const save = async (next: GamificationSettings) => {
    setValue(next);
    setSaving(true);
    setError(null);
    try {
      const res = await gamificationApi.save(next);
      setValue(res.data);
      toast({ title: 'تم حفظ إعدادات التحفيز', kind: 'success' });
    } catch (e: any) {
      setError(e?.message || 'تعذر حفظ إعدادات التحفيز — الحفظ للمدير الأعلى فقط');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-label="مساحتي والتحفيز" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h3 className="font-bold text-[var(--text-main)]">مساحتي والتحفيز</h3>
      <p className="mt-1 text-sm text-[var(--text-muted)]">ثلاثة مفاتيح للمدير الأعلى فقط، وكلها معطّلة افتراضياً.</p>
      {!isSuper && (
        <p className="mt-1 text-sm text-[var(--text-muted)]">عرض للقراءة فقط — التحكم في هذه المفاتيح للمدير الأعلى.</p>
      )}
      {loading ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : (
        <div className="mt-2 divide-y divide-[var(--border-subtle)]">
          {ROWS.map((row) => (
            <div key={row.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <b className="block text-sm">{row.title}</b>
                <small className="text-[var(--text-muted)]">{row.desc}</small>
              </div>
              <Switch
                ariaLabel={row.title}
                checked={value[row.key]}
                disabled={saving || !isSuper}
                onChange={(v) => save({ ...value, [row.key]: v })}
              />
            </div>
          ))}
        </div>
      )}
      {value.show_satisfaction && (
        <p className="mt-2 rounded-xl bg-[var(--card-surface)] px-3 py-2 text-sm text-[var(--text-muted)]">
          نسبة الرضا: لا بيانات بعد — لا يوجد مصدر تقييم حقيقي مربوط بعد.
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-[var(--bad)]">{error}</p>}
    </section>
  );
}
