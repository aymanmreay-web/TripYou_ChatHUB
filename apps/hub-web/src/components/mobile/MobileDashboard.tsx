'use client';

/**
 * لوحة الإدارة للجوال (W-10) — بطاقات التصميم الخمس حرفياً فوق
 * مصادر سطح المكتب نفسها: رضا اليوم ومتوسط أول رد من
 * /api/csat/today و/api/admin/kpis، وعدّادا «الكل/غير مسندة» من
 * مصدر عدّ القائمة الوحيد نفسه (counts التي يحسبها
 * useMobileInboxData للقائمة — لا عدّ موازٍ)، والطلبات المعلّقة من
 * /api/permission-requests وتفتح في الإشعارات حيث تعيش بطاقات
 * القرار. لا أرقام مخترعة: ما لم يُحمَّل يظهر «—» كما في التصميم.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Star, Clock, MessageSquare, Inbox, Bell } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch';
import { useMobileInboxData } from './useMobileInboxData';
import { MobileScreen } from './MobileScreen';
import { DashCard, DashSub, DashValue } from './adminKit';

interface Kpis {
  totals: {
    conversations_total: number;
    escalated: number;
    resolved_24h: number;
  };
  staff_perf: { avg_first_reply_min: number | null }[];
}

interface CsatToday {
  available: boolean;
  sent: number;
  responded: number;
  avgScore: number | null;
  pendingResolutions: number;
}

function Stars({ score }: { score: number }) {
  const full = Math.round(score);
  return (
    <span className="text-[var(--warn)]" aria-label={`${score} من 5`}>
      {'★'.repeat(Math.max(0, Math.min(5, full)))}
      <span className="text-[var(--text-muted)]">{'★'.repeat(Math.max(0, 5 - full))}</span>
    </span>
  );
}

export function MobileDashboard() {
  const router = useRouter();
  const data = useMobileInboxData();
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [csat, setCsat] = useState<CsatToday | null>(null);
  const [pending, setPending] = useState<number | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/admin/kpis', { cache: 'no-store' });
        if (res.ok) setKpis(await res.json());
      } catch { /* تبقى البطاقات بشرطة */ }
      try {
        const res = await fetch('/api/csat/today', { cache: 'no-store' });
        if (res.ok) setCsat(await res.json());
      } catch { /* اختيارية */ }
      try {
        const res = await fetch('/api/permission-requests?pending=1', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          const list = Array.isArray(json) ? json : json.requests || json.data || [];
          setPending(list.length);
        }
      } catch { /* اختيارية */ }
    })();
  }, []);

  /** عدّادا القائمة من مصدر العدّ الوحيد نفسه الذي تقرأه القائمة */
  const counts =
    data.loadingChats && data.conversations.length === 0 ? null : data.counts;

  const avgFirst = useMemo(() => {
    const vals = (kpis?.staff_perf || [])
      .map((s) => s.avg_first_reply_min)
      .filter((v): v is number => typeof v === 'number');
    if (!vals.length) return null;
    return vals.reduce((a, b) => a + b, 0) / vals.length;
  }, [kpis]);

  const avgFirstText =
    avgFirst == null
      ? '—'
      : avgFirst < 1
        ? `${Math.round(avgFirst * 60)} ثانية`
        : `${Math.round(avgFirst * 10) / 10} دقيقة`;

  return (
    <MobileScreen title="لوحة الإدارة" onBack={() => router.back()}>
      <div className="px-3.5 pb-5 pt-2.5" dir="rtl">
        <DashCard icon={Star} title="رضا اليوم (CSAT)">
          {csat && csat.available && csat.avgScore != null ? (
            <>
              <DashValue>
                <Stars score={csat.avgScore} /> {csat.avgScore} من 5
              </DashValue>
              <DashSub>
                {csat.responded} تقييم ورد اليوم
                {csat.pendingResolutions > 0 ? ` · ${csat.pendingResolutions} طلب حلّ بانتظار الاعتماد` : ''}
              </DashSub>
            </>
          ) : (
            <>
              <DashValue>—</DashValue>
              <DashSub>{csat && !csat.available ? 'رضا العملاء غير مفعّلة بعد' : 'جارٍ التحميل…'}</DashSub>
            </>
          )}
        </DashCard>

        <DashCard icon={Clock} title="متوسط أول رد">
          <DashValue>{avgFirstText}</DashValue>
          <DashSub>
            {kpis == null
              ? 'جارٍ التحميل…'
              : avgFirst == null
                ? 'لا ردود أولى مسجلة اليوم'
                : avgFirst <= 5
                  ? 'ضمن هدف 5 دقائق'
                  : 'متجاوز هدف 5 دقائق'}
          </DashSub>
        </DashCard>

        <DashCard icon={MessageSquare} title="محادثات مفتوحة">
          <DashValue>{counts ? <bdi>{counts.all}</bdi> : '—'}</DashValue>
          <DashSub>نفس عدّاد «الكل» في قائمة المحادثات</DashSub>
        </DashCard>

        <DashCard icon={Inbox} title="محادثات غير مسندة">
          <DashValue>{counts ? <bdi>{counts.unassigned}</bdi> : '—'}</DashValue>
          <DashSub>بانتظار الإسناد إلى أحد الموظفين</DashSub>
        </DashCard>

        <DashCard icon={Bell} title="طلبات معلّقة" onClick={() => router.push('/module/notifications')}>
          <DashValue>{pending == null ? '—' : <bdi>{pending}</bdi>}</DashValue>
          <DashSub>طلبات إسناد ومشاركة بانتظار قرارك — اضغط للفتح في الإشعارات</DashSub>
        </DashCard>
      </div>
    </MobileScreen>
  );
}
