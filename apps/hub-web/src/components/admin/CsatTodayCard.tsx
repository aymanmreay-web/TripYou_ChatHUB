'use client';

/**
 * بطاقة «رضا العملاء اليوم» في لوحة مؤشرات الإدارة (CSAT-1) — رؤية
 * مصغّرة صادقة: أُرسل/رُدّ/متوسط اليوم من جداول الرضا الحقيقية، وNPS
 * منفصلاً كما قرر المالك، وطلبات الحلّ المعلّقة. قسم التقارير الكامل
 * هو مسار R لاحق — هذه البطاقة لا تدّعي أكثر من أرقام اليوم.
 * قبل تطبيق مقترح CSAT-1 تعرض «غير مفعّلة بعد» بلا أرقام.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Star } from 'lucide-react';

interface CsatToday {
  available: boolean;
  sent: number;
  responded: number;
  avgScore: number | null;
  npsPromoters: number;
  npsPassives: number;
  npsDetractors: number;
  pendingResolutions: number;
}

export function CsatTodayCard() {
  const [data, setData] = useState<CsatToday | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/csat/today', { cache: 'no-store' });
      if (res.ok) setData(await res.json());
    } catch { /* صامت — البطاقة اختيارية في اللوحة */ }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [load]);

  const npsTotal = data ? data.npsPromoters + data.npsPassives + data.npsDetractors : 0;
  const npsScore = npsTotal > 0 ? Math.round(((data!.npsPromoters - data!.npsDetractors) / npsTotal) * 100) : null;
  const responseRate = data && data.sent > 0 ? Math.round((data.responded / data.sent) * 100) : null;

  return (
    <div className="rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] p-4">
      <h3 className="text-sm font-bold text-[var(--text-main)] mb-3 flex items-center gap-2">
        <Star className="w-4 h-4 text-amber-400" /> رضا العملاء — اليوم
        {data && data.pendingResolutions > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-[var(--card-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
            <ClipboardList className="w-3 h-3" aria-hidden /> {data.pendingResolutions} طلب حلّ بانتظار الاعتماد
          </span>
        )}
      </h3>
      {!data ? (
        <p className="text-xs text-[var(--text-muted)] text-center py-4">جاري التحميل…</p>
      ) : !data.available ? (
        <p className="text-xs text-[var(--text-muted)] text-center py-4">
          رضا العملاء غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات CSAT-1
        </p>
      ) : data.sent === 0 && data.responded === 0 ? (
        <p className="text-xs text-[var(--text-muted)] text-center py-4">
          لا نماذج رضا أُرسلت اليوم بعد — تُرسل تلقائياً بعد اعتماد المشرف حلّ المحادثات
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div>
            <p className="text-lg font-black text-[var(--text-main)]">{data.sent}</p>
            <p className="text-[11px] text-[var(--text-muted)]">نموذج أُرسل اليوم</p>
          </div>
          <div>
            <p className="text-lg font-black text-[var(--text-main)]">
              {data.responded}
              {responseRate !== null && <span className="text-xs font-semibold text-[var(--text-muted)]"> ({responseRate}٪)</span>}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">ردّ مستلم</p>
          </div>
          <div>
            <p className="text-lg font-black text-[var(--text-main)]">
              {data.avgScore !== null ? `${data.avgScore} / 5` : '—'}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">متوسط الرضا اليوم</p>
          </div>
          <div>
            <p className="text-lg font-black text-[var(--text-main)]">{npsScore !== null ? npsScore : '—'}</p>
            <p className="text-[11px] text-[var(--text-muted)]">NPS اليوم (يُقرأ منفصلاً)</p>
          </div>
        </div>
      )}
    </div>
  );
}
