'use client';
import { useCallback, useEffect, useState } from 'react';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';

/**
 * لوحة تشخيص الخطوط وحمايتها (C-1): لكل خط — درجة الصحة ومكوناتها،
 * المُرسل اليوم مقابل السقف الفعّال والباقي، مرحلة التسخين، معدلات
 * الفشل والانسحاب والردود، حالة قاطع الدائرة مع إعادة ضبطه، وأحدث
 * أحداث الخط. الهدف: أن يرى المدير «لماذا» الخط محمي أو متوقف.
 */
type Diag = {
  instance_name: string;
  title_ar: string | null;
  kind: string | null;
  status: string;
  health: {
    score: number;
    band_label: string;
    eligible_for_campaign: boolean;
    exclusion_reason: string | null;
    components: { key: string; label: string; delta: number }[];
  };
  caps: { manual_daily_cap: number | null; warmup_stage_cap: number | null; effective_daily_cap: number | null; sent_today: number; remaining_today: number | null };
  warmup: { in_warmup: boolean; warmup_until: string | null; age_days: number; stage_label: string | null };
  rates: { failure_rate_7d: number; optout_rate_7d: number; reply_ratio_7d: number; attempts_7d: number };
  breaker: { tripped: boolean; reason: string | null; tripped_at: string | null };
  recent_events: { event: string; detail: any; at: string }[];
};

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const BAND_STYLE: Record<string, string> = {
  'سليمة': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'جيدة': 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
  'هشّة': 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'خطر': 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
};

export function LineDiagnosticsPanel() {
  const { ask } = useOverlay();
  const [rows, setRows] = useState<Diag[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/lines/diagnostics');
      const json = await res.json();
      setRows(json.data || []);
    } catch { /* اللوحة إضافية؛ صفحة الخطوط تعمل بدونها */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function resetBreaker(d: Diag) {
    const ok = await ask({
      title: `إعادة ضبط قاطع حماية الخط «${d.title_ar || d.instance_name}»؟`,
      body: `القاطع متعثّر بسبب: ${d.breaker.reason || '—'}. إعادة الضبط تعيد الخط إلى التدوير فوراً؛ إن عاد الخطر سيتعثّر القاطع مجدداً. يُسجَّل هذا الإجراء في سجل التدقيق.`,
      confirmLabel: 'إعادة الضبط',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch('/api/lines/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instance: d.instance_name }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشلت إعادة الضبط');
      notify({ kind: 'success', title: 'أُعيد ضبط القاطع', body: 'عاد الخط إلى التدوير.' });
      load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذرت إعادة الضبط', body: e.message });
    }
  }

  if (loading) return null;
  if (rows.length === 0) return null;

  return (
    <section className="mb-6">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-base font-bold text-n-800 dark:text-n-100">صحة الخطوط وحمايتها</h2>
        <span className="text-xs text-n-400">درجة الصحة تحكم دخول الخط إلى الحملات وتدويرها المرجّح</span>
        <button type="button" onClick={load} className="ms-auto rounded-lg border border-n-200 px-3 py-1.5 text-xs font-semibold text-n-600 hover:bg-n-50 dark:border-n-700 dark:text-n-300 dark:hover:bg-n-800">تحديث</button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {rows.map((d) => (
          <article key={d.instance_name} className="rounded-2xl border border-n-200 bg-[var(--card-bg)] p-4 shadow-sm dark:border-n-700">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-bold text-n-800 dark:text-n-100">{d.title_ar || d.instance_name}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${BAND_STYLE[d.health.band_label] || BAND_STYLE['خطر']}`}>
                    الصحة {d.health.score} — {d.health.band_label}
                  </span>
                  {d.breaker.tripped && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">القاطع متعثّر</span>}
                  {d.warmup.in_warmup && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">تسخين: {d.warmup.stage_label}</span>}
                </div>
                <p className="mt-0.5 text-[11px] text-n-400">{d.instance_name} · الحالة: {d.status}</p>
                {!d.health.eligible_for_campaign && d.health.exclusion_reason && (
                  <p className="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">خارج الحملات: {d.health.exclusion_reason}</p>
                )}
                {d.breaker.tripped && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    سبب التعثّر: {d.breaker.reason}
                    <button type="button" onClick={() => resetBreaker(d)} className="ms-2 font-bold underline">إعادة ضبط القاطع</button>
                  </p>
                )}
              </div>
              <div className="shrink-0 text-center">
                <div className="text-xl font-black text-n-800 dark:text-n-100">{d.caps.sent_today}</div>
                <div className="text-[11px] text-n-400">
                  أُرسل اليوم من {d.caps.effective_daily_cap ?? '∞'}
                  {d.caps.remaining_today != null && <> · باقي {d.caps.remaining_today}</>}
                </div>
                {d.caps.warmup_stage_cap != null && d.caps.manual_daily_cap != null && d.caps.warmup_stage_cap < d.caps.manual_daily_cap && (
                  <div className="text-[11px] text-sky-600 dark:text-sky-400">السقف مقيّد بالتسخين (يدوي {d.caps.manual_daily_cap})</div>
                )}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-n-50 py-2 dark:bg-n-800/60">
                <div className="text-sm font-bold text-n-800 dark:text-n-100">{pct(d.rates.failure_rate_7d)}</div>
                <div className="text-[11px] text-n-400">فشل ٧ أيام ({d.rates.attempts_7d} محاولة)</div>
              </div>
              <div className="rounded-xl bg-n-50 py-2 dark:bg-n-800/60">
                <div className="text-sm font-bold text-n-800 dark:text-n-100">{pct(d.rates.optout_rate_7d)}</div>
                <div className="text-[11px] text-n-400">انسحاب ٧ أيام</div>
              </div>
              <div className="rounded-xl bg-n-50 py-2 dark:bg-n-800/60">
                <div className="text-sm font-bold text-n-800 dark:text-n-100">{pct(d.rates.reply_ratio_7d)}</div>
                <div className="text-[11px] text-n-400">نسبة الردود</div>
              </div>
            </div>

            <button type="button" onClick={() => setOpen(open === d.instance_name ? null : d.instance_name)} className="mt-3 text-xs font-semibold text-fuchsia-700 hover:underline dark:text-fuchsia-300">
              {open === d.instance_name ? 'إخفاء التفاصيل' : 'لماذا هذه الدرجة؟ وأحدث الأحداث'}
            </button>
            {open === d.instance_name && (
              <div className="mt-2 space-y-3">
                <div className="rounded-xl bg-n-50 p-3 dark:bg-n-800/60">
                  <div className="mb-1 text-[11px] font-bold text-n-500">مكونات درجة الصحة</div>
                  {d.health.components.length === 0 && <p className="text-xs text-n-400">لا خصومات ولا مكافآت — خط نظيف تماماً.</p>}
                  {d.health.components.map((c, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-n-600 dark:text-n-300">{c.label}</span>
                      <span className={c.delta < 0 ? 'font-bold text-rose-600' : 'font-bold text-emerald-600'}>{c.delta > 0 ? `+${c.delta}` : c.delta}</span>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl bg-n-50 p-3 dark:bg-n-800/60">
                  <div className="mb-1 text-[11px] font-bold text-n-500">أحدث أحداث الخط</div>
                  {d.recent_events.length === 0 && <p className="text-xs text-n-400">لا أحداث مسجلة.</p>}
                  {d.recent_events.map((ev, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-n-600 dark:text-n-300">{ev.event}</span>
                      <span className="text-n-400">{new Date(ev.at).toLocaleString('ar-SY-u-nu-latn')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
