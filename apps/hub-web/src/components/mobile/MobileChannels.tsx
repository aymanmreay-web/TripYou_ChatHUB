'use client';

/**
 * قنوات التواصل للجوال (W-14) — تصميم المعتمد: بطاقة واتساب
 * (الشركة · عدد الخطوط المرتبطة · شارة «متصلة» · صفوف الخطوط
 * بحالاتها) من /api/lines وبيانات الشركة الحقيقية، ثم قنوات
 * التصميم الأخرى (إنستغرام/مسنجر/تيليغرام/البريد) بحالتها
 * الحقيقية «غير مرتبطة» وزر «ربط القناة» يفتح ورقة شرح الربط
 * بنص التصميم. لا توجد مسارات ربط فعلية لهذه القنوات في الإنتاج
 * بعد — تأكيد الربط يصرّح بذلك بدل محاكاة نجاح وهمية.
 */
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Instagram, Mail, MessageCircle, Send } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch';
import { fetchCompany } from '../../lib/hubDb';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { MobileSheet } from './MobileSheet';
import { CsChip, LoadNote, PrimaryBlock } from './adminKit';
import { AddWhatsAppLine } from '../settings/lines/AddWhatsAppLine';

interface LineRow {
  instance_name: string;
  title_ar: string | null;
  status: string;
}

const OTHER_CHANNELS: { key: string; name: string; acc: string; Icon: React.ElementType }[] = [
  { key: 'instagram', name: 'إنستغرام', acc: 'حساب الأعمال — غير مرتبط بعد', Icon: Instagram },
  { key: 'messenger', name: 'فيسبوك مسنجر', acc: 'صفحة الشركة — غير مرتبطة بعد', Icon: MessageCircle },
  { key: 'telegram', name: 'تيليغرام', acc: 'بوت الشركة — غير مرتبط بعد', Icon: Send },
  { key: 'email', name: 'البريد الإلكتروني', acc: 'صندوق بريد الشركة — غير مرتبط بعد', Icon: Mail },
];

export function MobileChannels() {
  const router = useRouter();
  const [lines, setLines] = useState<LineRow[] | null>(null);
  const [company, setCompany] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<(typeof OTHER_CHANNELS)[number] | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/lines', { cache: 'no-store' });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || 'تعذر تحميل الخطوط');
        setLines(Array.isArray(j) ? j : j.lines || []);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل الخطوط');
      }
      try {
        const c = await fetchCompany();
        setCompany(c?.company_name || '');
      } catch { /* يبقى الاسم فارغاً */ }
    })();
  }, []);

  const connected = (lines || []).filter((l) => l.status === 'connected').length;

  return (
    <MobileScreen title="قنوات التواصل" onBack={() => router.back()}>
      <div dir="rtl" className="px-3.5 pb-5">
        {/* واتساب — القناة المرتبطة فعليًا */}
        <div className="mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px]">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--card-surface)] text-[var(--accent)]">
              <MessageCircle className="h-[23px] w-[23px]" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block text-[14.5px] text-[var(--text-main)]">واتساب</b>
              <span className="block truncate text-[12px] text-[var(--text-secondary)]">
                {company ? `${company} · ` : ''}<bdi>{lines ? lines.length : '…'}</bdi> خطوط مرتبطة
              </span>
            </span>
            {lines && (
              <CsChip tone={connected > 0 ? 'run' : 'draft'}>
                {connected > 0 ? 'متصلة' : 'غير متصلة'}
              </CsChip>
            )}
          </div>
          <div className="mt-1.5">
            {!lines ? (
              <LoadNote error={error} />
            ) : lines.length === 0 ? (
              <LoadNote empty="لا توجد خطوط مرتبطة بعد" />
            ) : (
              lines.map((l) => (
                <div key={l.instance_name} className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] py-2.5 last:border-0">
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--text-main)]">
                    {l.title_ar || l.instance_name}
                  </span>
                  <CsChip tone={l.status === 'connected' ? 'run' : 'draft'}>
                    {l.status === 'connected' ? 'متصل' : l.status}
                  </CsChip>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="mb-2.5 flex justify-start">
          <AddWhatsAppLine />
        </div>

        {/* قنوات التصميم غير المرتبطة بعد */}
        {OTHER_CHANNELS.map((ch) => (
          <div key={ch.key} className="mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px]">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--card-surface)] text-[var(--accent)]">
                <ch.Icon className="h-[23px] w-[23px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-[14.5px] text-[var(--text-main)]">{ch.name}</b>
                <span className="block truncate text-[12px] text-[var(--text-secondary)]">{ch.acc}</span>
              </span>
              <CsChip tone="done">غير مرتبطة</CsChip>
            </div>
            <button
              type="button"
              onClick={() => setConnecting(ch)}
              className="mt-[11px] min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] text-[13px] font-bold text-[var(--text-main)]"
            >
              ربط القناة
            </button>
          </div>
        ))}
      </div>

      <MobileSheet
        open={!!connecting}
        onClose={() => setConnecting(null)}
        title={connecting ? `ربط قناة ${connecting.name}` : ''}
        ariaLabel="ربط قناة"
      >
        {connecting && (
          <div className="px-4 pb-6" dir="rtl">
            <p className="text-[13px] leading-[2] text-[var(--text-secondary)]">
              يتم الربط بمنح التطبيق صلاحية الوصول إلى <b className="text-[var(--text-main)]">{connecting.name}</b> من
              حساب الشركة الرسمي — بعد الربط تصل رسائل القناة إلى نفس صندوق المحادثات وتُدار بنفس الوسوم والإسنادات.
            </p>
            <PrimaryBlock>
              <button
                type="button"
                className="min-h-[52px] w-full px-4 text-[var(--ds-on-accent)]"
                onClick={() => {
                  setConnecting(null);
                  notify({
                    title: `ربط قناة ${connecting.name} غير متاح بعد`,
                    body: 'القناة الوحيدة المرتبطة حاليًا هي واتساب — تُبنى ربطات القنوات الإضافية في حزمة لاحقة.',
                    kind: 'info',
                  });
                }}
              >
                بدء الربط
              </button>
            </PrimaryBlock>
          </div>
        )}
      </MobileSheet>
    </MobileScreen>
  );
}
