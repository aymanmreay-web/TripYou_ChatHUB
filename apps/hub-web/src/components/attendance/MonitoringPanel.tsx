'use client';

/**
 * لوحة «مراقبة دوام اليوم» (ATT-1) — تُبنى بالكامل على إسنادات قسم
 * الورديات وتخصيصات المدير: لكل موظف وردياته الحاكمة اليوم فقط مع
 * حكمها (في الوقت/متأخر/غائب/جارية)، وعدّاد اليوم برقمين منفصلين
 * (نشط/خامل) كما في صيغة الخمول، وهدف اليوم = مجموع صافي وردياته.
 * العدّاد يقيس «زمن الاتصال بالتطبيق» لا الإنتاجية — والتسمية صريحة.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Badge, Button, type BadgeTone } from '../ui';
import { attendanceApi, fmtMinutes, type StaffDay, type TodayData } from './api';

const PRESENCE_META: Record<StaffDay['presence'], { label: string; dot: string }> = {
  active: { label: 'نشط', dot: 'bg-[var(--ok)]' },
  idle: { label: 'خامل', dot: 'bg-[var(--warn)]' },
  offline: { label: 'غير متصل', dot: 'bg-n-500' },
};

const VERDICT_META: Record<string, { label: string; tone: BadgeTone }> = {
  on_time: { label: 'حاضر في الوقت', tone: 'ok' },
  late: { label: 'متأخر', tone: 'warn' },
  absent: { label: 'غائب', tone: 'bad' },
  pending: { label: 'بانتظار الحضور', tone: 'neutral' },
  upcoming: { label: 'لم تبدأ بعد', tone: 'neutral' },
  present_free: { label: 'حاضر (حر)', tone: 'brand' },
  met_free: { label: 'حقق الهدف', tone: 'ok' },
};

function timeLabel(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('ar', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function MonitoringPanel() {
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setData(await attendanceApi.today());
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل مراقبة الدوام');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  if (loading) return <p className="p-4 text-[var(--text-muted)]">جارٍ تحميل مراقبة الدوام…</p>;
  if (error) {
    return (
      <div className="p-4">
        <p className="text-[var(--bad)]">{error}</p>
        <Button variant="secondary" size="sm" onClick={load} className="mt-2">
          إعادة المحاولة
        </Button>
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-[var(--text-main)]">مراقبة دوام اليوم</h3>
        <Badge tone="neutral">{data.day_key}</Badge>
        <Badge tone="neutral">المنطقة: {data.timezone}</Badge>
        <Badge tone="neutral">إيقاف الخمول بعد {data.idle_pause_minutes} دقائق</Badge>
        <Button variant="ghost" size="sm" onClick={load} aria-label="تحديث">
          <RefreshCw className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        العدّاد يقيس زمن الاتصال بالتطبيق (نشط/خامل منفصلين) — مؤشر حضور تشغيلي، لا قياس إنتاجية.
        الأحكام تُبنى على إسنادات كل موظف وتخصيصاته لهذا اليوم تحديداً.
      </p>
      {!data.shifts_available && (
        <p className="rounded-2xl bg-[color-mix(in_srgb,var(--warn)_12%,transparent)] p-3 text-sm text-[var(--warn)]">
          الورديات غير مفعّلة بعد (بانتظار تطبيق مقترح قاعدة البيانات ATT-1) — تُعرض العدّادات والحضور فقط،
          بلا أهداف أو أحكام تأخر/غياب.
        </p>
      )}
      <div className="overflow-x-auto rounded-3xl bg-[var(--card-bg)] shadow-sm">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-right text-[var(--text-muted)]">
              <th className="p-3 font-bold">الموظف</th>
              <th className="p-3 font-bold">الحالة</th>
              <th className="p-3 font-bold">ورديات اليوم الحاكمة</th>
              <th className="p-3 font-bold">الهدف</th>
              <th className="p-3 font-bold">نشط اليوم</th>
              <th className="p-3 font-bold">خامل</th>
            </tr>
          </thead>
          <tbody>
            {data.staff.map((s) => {
              const pm = PRESENCE_META[s.presence];
              return (
                <tr key={s.staff_id} className="border-b border-[var(--border)] last:border-0">
                  <td className="p-3">
                    <b className="block text-[var(--text-main)]">{s.full_name}</b>
                    {s.role_name && <small className="text-[var(--text-muted)]">{s.role_name}</small>}
                  </td>
                  <td className="p-3">
                    <span className="inline-flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${pm.dot}`} aria-hidden />
                      {pm.label}
                    </span>
                    {s.presence === 'idle' && s.last_activity_at && (
                      <small className="block text-[var(--text-muted)]">
                        آخر نشاط {timeLabel(s.last_activity_at, data.timezone)}
                      </small>
                    )}
                  </td>
                  <td className="p-3">
                    {s.shifts.length === 0 && <span className="text-[var(--text-muted)]">لا وردية اليوم</span>}
                    <div className="space-y-1">
                      {s.shifts.map((sh) => {
                        const vm = VERDICT_META[sh.verdict] || VERDICT_META.pending;
                        return (
                          <div key={sh.assignment_id} className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-[var(--text-main)]">
                              {sh.name}
                              {sh.spills_from_yesterday ? ' (من أمس)' : ''}
                            </span>
                            <small className="text-[var(--text-muted)]">
                              {timeLabel(sh.start, data.timezone)} – {timeLabel(sh.end, data.timezone)}
                            </small>
                            <Badge tone={vm.tone}>
                              {vm.label}
                              {sh.verdict === 'late' && sh.late_minutes > 0 ? ` ${sh.late_minutes} د` : ''}
                            </Badge>
                            {sh.peak_missed && <Badge tone="warn">فاتته الذروة الإلزامية</Badge>}
                          </div>
                        );
                      })}
                    </div>
                  </td>
                  <td className="p-3">{s.target_minutes > 0 ? fmtMinutes(s.target_minutes) : '—'}</td>
                  <td className="p-3 font-bold text-[var(--text-main)]">{fmtMinutes(s.active_minutes)}</td>
                  <td className="p-3 text-[var(--text-muted)]">{fmtMinutes(s.idle_minutes)}</td>
                </tr>
              );
            })}
            {data.staff.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-[var(--text-muted)]">
                  لا موظفون نشطون
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** شارة العدّاد بجانب اسم الموظف في قوائم الفريق: نقطة حضور + نشط اليوم */
export function AttendanceChip({ day }: { day: StaffDay }) {
  const pm = PRESENCE_META[day.presence];
  return (
    <span className="inline-flex items-center gap-1.5" title={`حضور اليوم: نشط ${fmtMinutes(day.active_minutes)} — ${pm.label}`}>
      <span className={`h-2 w-2 rounded-full ${pm.dot}`} aria-hidden />
      <small className="text-[var(--text-muted)]">
        {pm.label} • {fmtMinutes(day.active_minutes)} اليوم
      </small>
    </span>
  );
}
