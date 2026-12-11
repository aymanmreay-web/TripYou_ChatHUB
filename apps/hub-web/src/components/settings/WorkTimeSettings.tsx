'use client';

/**
 * بطاقة «زمن العمل» في مركز الإعدادات (ATT-1، دراسة م-3 وم-4-هـ):
 * المنطقة الزمنية الافتراضية للنظام (يضبطها المدير؛ التجاوز الشخصي
 * لكل موظف من «ملفي» يغلبها) + عتبة إيقاف عدّاد الحضور عند الخمول
 * بالدقائق (افتراضي 5، نطاق 2–30 — إعداد لا ثابت مبرمج). التخزين
 * hub.app_settings بالمفتاح 'work_time'، والحفظ بصلاحية settings.manage
 * خادمياً ويُكتب في سجل التدقيق.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { Button } from '../ui';
import { notify } from '../overlay/notify';
import { COMMON_TIMEZONES } from '../../lib/attendance/settings';
import type { WorkTimeSettings as WorkTime } from '../../lib/attendance/types';
import { attendanceApi } from '../attendance/api';
import { DirtyIndicator, useGuardedForm } from '../shell/ShellContext';
import { isSnapshotDirty, snapshotOf } from '../../lib/navigation/shell';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)]';

export function WorkTimeSettings() {
  const [value, setValue] = useState<WorkTime>({ timezone: 'Asia/Damascus', idle_pause_minutes: 5 });
  const [initial, setInitial] = useState<WorkTime>({ timezone: 'Asia/Damascus', idle_pause_minutes: 5 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  const load = useCallback(async () => {
    try {
      const loaded = await attendanceApi.workTime();
      setValue(loaded);
      setInitial(snapshotOf(loaded));
    } catch {
      /* القيم الافتراضية تبقى معروضة */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (): Promise<boolean> => {
    setSaving(true);
    try {
      const saved = await attendanceApi.saveWorkTime(value);
      setValue(saved);
      setInitial(snapshotOf(saved));
      setForbidden(false);
      notify({ kind: 'success', title: 'تم حفظ إعدادات زمن العمل' });
      return true;
    } catch (e: any) {
      if (e?.status === 403) {
        setForbidden(true);
        notify({ kind: 'error', title: 'الحفظ بصلاحية إدارة الإعدادات (settings.manage)' });
      } else {
        notify({ kind: 'error', title: e?.message || 'تعذر الحفظ' });
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  // حارس التغييرات (الهيكلية 1.3): لقطة أولية + استرجاع عند التجاهل.
  const dirty = isSnapshotDirty(initial, value);
  useGuardedForm({
    id: 'work-time',
    isDirty: () => dirty,
    save,
    discard: () => setValue(snapshotOf(initial)),
  });

  return (
    <section aria-label="زمن العمل" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
        <Clock3 className="h-5 w-5 text-[var(--accent)]" aria-hidden />
        زمن العمل (الورديات والحضور)
      </h3>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        المنطقة الافتراضية تقود الأوقات المعروضة وحدّ يوم عدّاد الحضور ونطاقات التقارير؛
        من ضبط تجاوزه الشخصي من «ملفي» يغلب هذا الافتراضي. اللحظات تُخزّن UTC دائماً.
      </p>
      {loading ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">المنطقة الزمنية الافتراضية للنظام</span>
            <select
              className={inputCls}
              value={value.timezone}
              onChange={(e) => setValue({ ...value, timezone: e.target.value })}
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
              {!COMMON_TIMEZONES.some((tz) => tz.value === value.timezone) && (
                <option value={value.timezone}>{value.timezone}</option>
              )}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">
              إيقاف عدّاد الحضور بعد خمول (دقائق)
            </span>
            <input
              className={inputCls}
              type="number"
              min={2}
              max={30}
              value={value.idle_pause_minutes}
              onChange={(e) => setValue({ ...value, idle_pause_minutes: Number(e.target.value) || 5 })}
            />
          </label>
          <p className="text-xs text-[var(--text-muted)] sm:col-span-2">
            عند بلوغ العتبة يُغلق مقطع النشاط عند لحظة آخر نشاط نفسها — لا تُحتسب أي ثانية خمول في العدّاد النشط.
            تغيير العتبة يسري على المقاطع الجديدة ولا يعيد حساب الماضي.
          </p>
          <div>
            <div className="flex items-center gap-3">
              <Button variant="primary" onClick={() => void save()} disabled={saving}>
                {saving ? 'جارٍ الحفظ…' : 'حفظ إعدادات زمن العمل'}
              </Button>
              <DirtyIndicator dirty={dirty} />
            </div>
            {forbidden && (
              <p className="mt-2 text-xs text-[var(--warn)]">ليست لديك صلاحية الحفظ — القيم المعروضة هي السارية.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
