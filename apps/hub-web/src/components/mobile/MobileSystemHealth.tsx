'use client';

/**
 * صحة النظام للجوال (W-16) — تصميم المعتمد: صفوف خدمات بنقاط
 * ملونة وشارات حالة، قسم «صحة خطوط الإرسال» بصفوف الدرجات، زر
 * «إعادة فحص النظام الآن»، وسطر تنبيه القاطع عند وجوده. كل حالة
 * مشتقة من إشارات حقيقية: وصول /api/lines/diagnostics نفسه يثبت
 * الخادم والقاعدة، حالة الخطوط وقواطعها من التشخيص، والبوابة من
 * بروتوكول الصفحة الآمن. صف «التخزين والنسخ الاحتياطي» في
 * التصميم لا إشارة تحقق له في الإنتاج فلا يُعرض بحالة مخترعة.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../../lib/apiFetch';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { CsChip, LoadNote, PrimaryBlock, SecT } from './adminKit';

interface LineDiag {
  instance_name: string;
  title_ar: string | null;
  health: { score: number; band_label: string };
  breaker: { tripped: boolean };
}

interface Svc {
  name: string;
  desc: string;
  dot: string;
  chip: React.ReactNode;
}

export function MobileSystemHealth() {
  const router = useRouter();
  const [lines, setLines] = useState<LineDiag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    setChecking(true);
    try {
      const res = await apiFetch('/api/lines/diagnostics', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'تعذر فحص النظام');
      setLines(Array.isArray(j.data) ? j.data : []);
      setError(null);
      setCheckedAt(
        new Date().toLocaleTimeString('ar-SY-u-nu-latn', { hour: '2-digit', minute: '2-digit' })
      );
    } catch (e: any) {
      setError(e?.message || 'تعذر فحص النظام');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const tripped = (lines || []).filter((l) => l.breaker?.tripped);
  const connectedCount = (lines || []).length;

  const services: Svc[] = lines
    ? [
        {
          name: 'خادم التطبيق',
          desc: 'يستضيف واجهة ChatHUB ومساراتها',
          dot: 'var(--ok)',
          chip: <CsChip tone="run">يعمل</CsChip>,
        },
        {
          name: 'قاعدة البيانات',
          desc: 'المحادثات والمهام والوسوم تُقرأ وتُكتب طبيعيًا',
          dot: 'var(--ok)',
          chip: <CsChip tone="run">تعمل</CsChip>,
        },
        {
          name: 'خدمة واتساب (Evolution API)',
          desc:
            tripped.length > 0
              ? `متصلة — خط «${tripped[0].title_ar || tripped[0].instance_name}» قاطعه منطَلق`
              : connectedCount > 0
                ? 'متصلة — كل الخطوط سليمة القواطع'
                : 'لا توجد خطوط مسجلة',
          dot: tripped.length > 0 ? 'var(--warn)' : 'var(--ok)',
          chip:
            tripped.length > 0 ? (
              <CsChip tone="draft">تنبيه</CsChip>
            ) : (
              <CsChip tone="run">تعمل</CsChip>
            ),
        },
        {
          name: 'البوابة وشهادة SSL',
          desc: 'الاتصال الآمن بالتطبيق سليم',
          dot:
            typeof window !== 'undefined' && window.location.protocol === 'https:'
              ? 'var(--ok)'
              : 'var(--warn)',
          chip:
            typeof window !== 'undefined' && window.location.protocol === 'https:' ? (
              <CsChip tone="run">تعمل</CsChip>
            ) : (
              <CsChip tone="draft">تنبيه</CsChip>
            ),
        },
      ]
    : [];

  return (
    <MobileScreen
      title="صحة النظام"
      onBack={() => router.back()}
      actions={
        checkedAt ? (
          <span className="shrink-0 text-[12px] font-bold text-[var(--accent)]">آخر فحص: <bdi>{checkedAt}</bdi></span>
        ) : undefined
      }
    >
      <div dir="rtl" className="px-3.5 pb-5">
        {!lines ? (
          <LoadNote error={error} />
        ) : (
          <>
            {services.map((s) => (
              <div key={s.name} className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] py-3">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.dot }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[14px] text-[var(--text-main)]">{s.name}</b>
                  <span className="block text-[12px] leading-relaxed text-[var(--text-secondary)]">{s.desc}</span>
                </span>
                {s.chip}
              </div>
            ))}

            <SecT>صحة خطوط الإرسال</SecT>
            {lines.length === 0 && <LoadNote empty="لا توجد خطوط مسجلة" />}
            {lines.map((l) => {
              const score = l.health?.score ?? 0;
              const color = score >= 80 ? 'var(--ok)' : score >= 50 ? 'var(--warn)' : 'var(--bad)';
              return (
                <div key={l.instance_name} className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] py-3">
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px] text-[var(--text-main)]">{l.title_ar || l.instance_name}</b>
                    <span className="mt-1 flex items-center gap-2">
                      <span className="h-[7px] w-[110px] overflow-hidden rounded-full bg-[var(--border-subtle)]">
                        <span className="block h-full rounded-full" style={{ width: `${score}%`, background: color }} />
                      </span>
                      <span className="text-[11.5px] text-[var(--text-muted)]">{l.health?.band_label || ''}</span>
                    </span>
                  </span>
                  <b className="shrink-0 text-[15px] tabular-nums text-[var(--text-main)]"><bdi>{score}</bdi></b>
                  {l.breaker?.tripped && <CsChip tone="bad">القاطع منطَلق</CsChip>}
                </div>
              );
            })}

            <PrimaryBlock>
              <button
                type="button"
                disabled={checking}
                onClick={async () => {
                  await load();
                  notify({
                    title:
                      tripped.length > 0
                        ? `اكتمل الفحص — تنبيه نشط: قاطع خط «${tripped[0].title_ar || tripped[0].instance_name}» منطَلق`
                        : 'اكتمل الفحص — لا تنبيهات نشطة',
                    kind: tripped.length > 0 ? 'info' : 'success',
                  });
                }}
                className="min-h-[50px] w-full px-4 text-white disabled:opacity-50"
              >
                {checking ? 'جارٍ إعادة الفحص…' : 'إعادة فحص النظام الآن'}
              </button>
            </PrimaryBlock>

            {tripped.length > 0 && (
              <p className="mt-4 text-center text-[12px] leading-[1.9] text-[var(--text-muted)]">
                تنبيه نشط: قاطع دائرة خط «{tripped[0].title_ar || tripped[0].instance_name}» منطَلق —
                الإرسال عليه متوقف حتى إعادة الضبط من إدارة الخطوط
              </p>
            )}
          </>
        )}
      </div>
    </MobileScreen>
  );
}
