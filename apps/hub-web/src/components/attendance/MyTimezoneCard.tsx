'use client';

/**
 * بطاقة «منطقتي الزمنية وعدّاد دوامي» في «ملفي» (ATT-1، دراسة م-3):
 * التجاوز الشخصي يغلب افتراضي النظام، والفعّالة تُعرض صراحة حتى لا
 * يخمّن أحد. العدّاد يعرض رقم الموظف نفسه كما يراه مديره (نشط/خامل).
 * التجاوز يعيش في hub.staff.timezone (مقترح ATT-1) — قبل تطبيقه تظهر
 * حالة «غير مفعّلة بعد» لهذا الحقل وحده ويبقى العدّاد عاملاً.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Globe2 } from 'lucide-react';
import { Badge, Button } from '../ui';
import { notify } from '../overlay/notify';
import { COMMON_TIMEZONES } from '../../lib/attendance/settings';
import { attendanceApi, fmtMinutes } from './api';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)]';

export function MyTimezoneCard() {
  const [data, setData] = useState<any>(null);
  const [choice, setChoice] = useState<string>(''); // '' = افتراضي النظام
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const me = await attendanceApi.me();
      setData(me);
      setChoice(me.personal_timezone || '');
    } catch {
      setData(null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return null;

  const save = async () => {
    setSaving(true);
    try {
      await attendanceApi.saveMyTimezone(choice || null);
      notify({ kind: 'success', title: 'تم حفظ منطقتك الزمنية' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذر الحفظ' });
    } finally {
      setSaving(false);
    }
  };

  const today = data.today;

  return (
    <section aria-label="منطقتي الزمنية ودوامي" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
        <Globe2 className="h-5 w-5 text-[var(--accent)]" aria-hidden />
        منطقتي الزمنية ودوام اليوم
      </h2>

      {today && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={today.presence === 'active' ? 'ok' : today.presence === 'idle' ? 'warn' : 'neutral'}>
            {today.presence === 'active' ? 'نشط الآن' : today.presence === 'idle' ? 'خامل الآن' : 'غير متصل'}
          </Badge>
          <span className="text-[var(--text-muted)]">
            نشط اليوم <b className="text-[var(--text-main)]">{fmtMinutes(today.active_minutes)}</b>
            {' • '}خامل {fmtMinutes(today.idle_minutes)}
            {today.target_minutes > 0 && (
              <>
                {' • '}الهدف {fmtMinutes(today.target_minutes)}
              </>
            )}
          </span>
        </div>
      )}

      <p className="mt-3 text-sm text-[var(--text-muted)]">
        منطقتك الفعّالة الآن: <b className="text-[var(--text-main)]">{data.effective_timezone}</b>
        {' '}({data.personal_timezone ? 'تجاوز شخصي' : 'افتراضي النظام'}) — وافتراضي النظام: {data.system_timezone}.
      </p>

      {data.personal_available ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block min-w-[220px] flex-1">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">تجاوزي الشخصي</span>
            <select className={inputCls} value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">افتراضي النظام ({data.system_timezone})</option>
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>{tz.label}</option>
              ))}
              {choice && !COMMON_TIMEZONES.some((tz) => tz.value === choice) && (
                <option value={choice}>{choice}</option>
              )}
            </select>
          </label>
          <Button variant="primary" onClick={save} disabled={saving}>
            {saving ? 'جارٍ الحفظ…' : 'حفظ'}
          </Button>
        </div>
      ) : (
        <p className="mt-3 rounded-2xl bg-[color-mix(in_srgb,var(--warn)_12%,transparent)] p-3 text-sm text-[var(--warn)]">
          التجاوز الشخصي للمنطقة غير مفعّل بعد — بانتظار تطبيق مقترح قاعدة البيانات ATT-1؛ تُستخدم منطقة النظام الافتراضية.
        </p>
      )}
    </section>
  );
}
