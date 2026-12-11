'use client';

/**
 * قسم «ساعات الهدوء» في مركز الإعدادات (قرار المالك 2026-11-26):
 * سياسة الهدوء الموحّدة — تفعيل/تعطيل + ساعة البدء + ساعة الانتهاء +
 * المنطقة الزمنية — قابلة للتعديل بالكامل، ولا يراها ولا يحرّرها إلا
 * المدير الأعلى: القسم مخفي في التنقّل لغيره (lib/settings/centre)،
 * والمسار /api/settings/quiet-hours يرفض أي دور آخر خادمياً (403).
 * التخزين داخل إعدادات الحماية نفسها (hub.app_settings،
 * 'campaign_protection'.quiet_hours) فيقرأها محرك الحملات في تشغيله
 * التالي كما هي. الافتراضي عند غياب أي قيمة: 22:00–08:00 Asia/Damascus.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { MoonStar } from 'lucide-react';
import { Button } from '../ui';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { DirtyIndicator, useGuardedForm } from '../shell/ShellContext';
import { isSnapshotDirty, snapshotOf } from '../../lib/navigation/shell';
import { COMMON_TIMEZONES } from '../../lib/attendance/settings';
import type { QuietHours } from '../../lib/campaigns/protection';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)]';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const fmtHour = (h: number) => `${String(h).padStart(2, '0')}:00`;

const FALLBACK: QuietHours = { enabled: true, from_hour: 22, to_hour: 8, timezone: 'Asia/Damascus' };

export function QuietHoursSettings() {
  const { ask } = useOverlay();
  const [value, setValue] = useState<QuietHours>(FALLBACK);
  const [initial, setInitial] = useState<QuietHours>(FALLBACK);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/quiet-hours');
      const json = await res.json();
      if (res.status === 403) { setForbidden(true); return; }
      if (json.data) { setValue(json.data); setInitial(snapshotOf(json.data)); }
    } catch { /* الافتراضي المعتمد يبقى معروضاً */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (skipConfirm = false): Promise<boolean> => {
    const ok = skipConfirm || await ask({
      title: 'حفظ ساعات الهدوء؟',
      body: 'تُطبَّق السياسة الجديدة على محرك الحملات من تشغيله التالي، ويُسجَّل التغيير في سجل التدقيق.',
      confirmLabel: 'حفظ السياسة',
    });
    if (!ok) return false;
    setSaving(true);
    setErr('');
    try {
      const res = await fetch('/api/settings/quiet-hours', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
      const json = await res.json();
      if (res.status === 403) {
        setForbidden(true);
        throw new Error('قسم «ساعات الهدوء» للمدير الأعلى فقط');
      }
      if (!res.ok) throw new Error(json.error || 'فشل الحفظ');
      setValue(json.data);
      setInitial(snapshotOf(json.data));
      notify({ kind: 'success', title: 'حُفظت ساعات الهدوء', body: 'محرك الحملات يقرأها من تشغيله التالي.' });
      return true;
    } catch (e: any) {
      setErr(e.message);
      notify({ kind: 'error', title: 'تعذر الحفظ', body: e.message });
      return false;
    } finally {
      setSaving(false);
    }
  };

  // حارس التغييرات (الهيكلية 1.3).
  const dirty = isSnapshotDirty(initial, value);
  useGuardedForm({
    id: 'quiet-hours-general',
    isDirty: () => dirty,
    save: () => save(true),
    discard: () => setValue(snapshotOf(initial)),
  });

  if (forbidden) {
    return (
      <section aria-label="ساعات الهدوء" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
        <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
          <MoonStar className="h-5 w-5 text-[var(--accent)]" aria-hidden />
          ساعات الهدوء
        </h3>
        <p className="mt-2 text-sm text-[var(--warn)]">هذا القسم للمدير الأعلى فقط.</p>
      </section>
    );
  }

  return (
    <section aria-label="ساعات الهدوء" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
        <MoonStar className="h-5 w-5 text-[var(--accent)]" aria-hidden />
        ساعات الهدوء
      </h3>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        سياسة موحّدة تفرضها الحملات خادمياً: لا إرسال حملات إطلاقاً داخل نافذة الهدوء،
        حتى لو كانت نافذة الحملة نفسها مفتوحة. تُدار بيد المدير الأعلى فقط،
        والافتراضي المعتمد عند غياب أي ضبط هو 22:00–08:00 بتوقيت دمشق.
      </p>
      {loading ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={value.enabled}
              onChange={(e) => setValue({ ...value, enabled: e.target.checked })}
              className="h-5 w-5 accent-[var(--accent)]"
            />
            <span className="text-sm font-semibold text-[var(--text-main)]">ساعات الهدوء مفعّلة</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">المنطقة الزمنية للسياسة</span>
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
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">يبدأ الهدوء الساعة</span>
            <select
              className={inputCls}
              value={value.from_hour}
              disabled={!value.enabled}
              onChange={(e) => setValue({ ...value, from_hour: Number(e.target.value) })}
            >
              {HOURS.map((h) => <option key={h} value={h}>{fmtHour(h)}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">ينتهي الهدوء الساعة</span>
            <select
              className={inputCls}
              value={value.to_hour}
              disabled={!value.enabled}
              onChange={(e) => setValue({ ...value, to_hour: Number(e.target.value) })}
            >
              {HOURS.map((h) => <option key={h} value={h}>{fmtHour(h)}</option>)}
              {value.to_hour === 24 && <option value={24}>24:00</option>}
            </select>
          </label>
          <p className="text-xs text-[var(--text-muted)] sm:col-span-2" role="status">
            {value.enabled
              ? `النافذة السارية بعد الحفظ: لا إرسال حملات من ${fmtHour(value.from_hour)} إلى ${fmtHour(value.to_hour)} (${value.timezone}).`
              : 'الهدوء معطّل: الحملات ترسل في أي ساعة ضمن نوافذها الخاصة.'}
          </p>
          {err && <p role="alert" className="text-sm text-[var(--bad)] sm:col-span-2">{err}</p>}
          <div>
            <div className="flex items-center gap-3">
              <Button variant="primary" onClick={() => void save()} disabled={saving}>
                {saving ? 'جارٍ الحفظ…' : 'حفظ ساعات الهدوء'}
              </Button>
              <DirtyIndicator dirty={dirty} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
