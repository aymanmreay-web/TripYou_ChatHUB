'use client';

/**
 * الحملات للجوال (W-07 + 07.1/07.2/07.3) — تصميم المعتمد:
 *  - القائمة: زر إدارة الحملات الأساسي مع عدّاد الموافقات، صفّا
 *    «منشئ الجمهور/قوالب الرسائل»، وبطاقات حملات (اسم + شارة حالة
 *    + شريط تقدم + سطر الخط والتقدم) من GET /api/campaigns نفسه.
 *  - التفاصيل (07.1): ورقة سفلية بملخص الحملة ونص رسالتها.
 *  - منشئ الجمهور (07.2): شرائح وسوم وحالات حقيقية تُبنى حمولتها
 *    بـ buildAudienceFilter (مكتبة C-1 نفسها)، صفوف الاستبعادات
 *    الإلزامية المقفلة، معاينة العدد من /api/campaigns/audience،
 *    والحفظ في /api/campaigns/audiences.
 *  - القوالب (07.3): مكتبة message_templates الحقيقية عبر
 *    meta?kind=templates، محرر بمتغيرات الإنتاج الفعلية
 *    ({name}…) ومعاينة حية بـ expandTemplate. كتابة قوالب جديدة
 *    في المكتبة لا مسار لها في الإنتاج بعد (تُبنى مع C-2 — و-8)
 *    فلا زر حفظ وهمي.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, FileText, Lock, Users } from 'lucide-react';
import { fetchStatuses, fetchTags } from '../../lib/hubDb';
import {
  buildAudienceFilter,
  EMPTY_AUDIENCE_FILTER_FORM,
  type AudienceFilterForm,
} from '../../lib/campaigns/filterForm';
import { expandTemplate } from '../../lib/campaigns/templates';
import { pendingApprovals, type AdminCampaignRow } from '../../lib/campaigns/admin';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { MobileSheet } from './MobileSheet';
import { CsChip, KvRow, LoadNote, NoteLine, PrimaryBlock } from './adminKit';

interface Campaign {
  id: string;
  title: string;
  status: string;
  line_instance: string | null;
  text: string;
  throttle: any;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  scheduled_at: string | null;
  created_at: string;
}

const STATUS: Record<string, { label: string; tone: 'done' | 'draft' | 'run' | 'hold' | 'bad' }> = {
  draft: { label: 'مسودة', tone: 'draft' },
  scheduled: { label: 'مجدولة', tone: 'hold' },
  running: { label: 'قيد الإرسال', tone: 'run' },
  paused: { label: 'متوقفة مؤقتاً', tone: 'hold' },
  done: { label: 'منتهية', tone: 'done' },
  failed: { label: 'فاشلة', tone: 'bad' },
  cancelled: { label: 'ملغاة', tone: 'draft' },
};

interface TemplateRow {
  id: string;
  title: string;
  category: string | null;
  body: string;
  usage_count: number;
}

const TEMPLATE_VARS: { token: string; label: string }[] = [
  { token: '{name}', label: 'الاسم الكامل' },
  { token: '{first_name}', label: 'الاسم الأول' },
  { token: '{city}', label: 'المدينة' },
  { token: '{company}', label: 'الشركة' },
  { token: '{staff}', label: 'فريق العمل' },
  { token: '{campaign}', label: 'اسم الحملة' },
];

const CONV_STATUSES: { key: string; label: string }[] = [
  { key: 'open', label: 'مفتوحة' },
  { key: 'pending', label: 'معلّقة' },
  { key: 'resolved', label: 'محلولة' },
  { key: 'none', label: 'لا محادثة' },
];

export function MobileCampaigns() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [lineTitles, setLineTitles] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Campaign | null>(null);
  const [sheet, setSheet] = useState<'none' | 'audience' | 'templates'>('none');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'تعذر تحميل الحملات');
      setCampaigns(Array.isArray(j.data) ? j.data : []);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الحملات');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/campaigns/meta?kind=lines', { cache: 'no-store' });
        const j = await res.json().catch(() => ({}));
        const map: Record<string, string> = {};
        (Array.isArray(j.data) ? j.data : []).forEach((l: any) => {
          if (l?.instance_name) map[l.instance_name] = l.title_ar || l.instance_name;
        });
        setLineTitles(map);
      } catch { /* تبقى أسماء المثيلات كما هي */ }
    })();
  }, []);

  const lineLabel = (instance: string | null) =>
    instance ? lineTitles[instance] || instance : '—';

  const pendingCount = useMemo(
    () => (campaigns ? pendingApprovals(campaigns as unknown as AdminCampaignRow[]).length : 0),
    [campaigns]
  );

  return (
    <MobileScreen
      title="الحملات"
      onBack={() => router.back()}
      actions={
        campaigns ? (
          <span className="shrink-0 text-[12px] font-bold text-[var(--accent)]">{campaigns.length} حملات</span>
        ) : undefined
      }
    >
      <div dir="rtl" className="px-3.5 pb-5">
        <PrimaryBlock>
          <Link href="/module/campaigns_admin" className="flex min-h-[52px] items-center justify-center px-4 text-white">
            إدارة الحملات — الموافقات المعلّقة (<bdi>{pendingCount}</bdi>)
          </Link>
        </PrimaryBlock>

        <button
          type="button"
          onClick={() => setSheet('audience')}
          className="mt-2.5 flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 text-right"
        >
          <Users className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <b className="block text-[14px] text-[var(--text-main)]">منشئ الجمهور</b>
            <span className="block text-[12px] text-[var(--text-secondary)]">بناء جمهور من الوسوم والحالات مع استبعادات إلزامية</span>
          </span>
          <ChevronLeft className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setSheet('templates')}
          className="mt-2 flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 text-right"
        >
          <FileText className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <b className="block text-[14px] text-[var(--text-main)]">قوالب الرسائل</b>
            <span className="block text-[12px] text-[var(--text-secondary)]">مكتبة القوالب المرتبطة بجداول قاعدة البيانات</span>
          </span>
          <ChevronLeft className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        </button>

        <div className="mt-4">
          {!campaigns ? (
            <LoadNote error={error} />
          ) : campaigns.length === 0 ? (
            <LoadNote empty="لا توجد حملات بعد — تُنشأ الحملات من منشئ الحملات على سطح المكتب" />
          ) : (
            campaigns.map((c) => {
              const st = STATUS[c.status] || STATUS.draft;
              const total = c.total_recipients || 0;
              const pct = total > 0 ? Math.min(100, Math.round((c.sent_count / total) * 100)) : 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setDetail(c)}
                  className="mb-2.5 block w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px] text-right"
                >
                  <span className="flex items-center gap-2">
                    <b className="min-w-0 flex-1 truncate text-[14px] text-[var(--text-main)]">{c.title}</b>
                    <CsChip tone={st.tone}>{st.label}</CsChip>
                  </span>
                  <span className="mt-2.5 block h-[7px] overflow-hidden rounded-full bg-[var(--border-subtle)]">
                    <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="mt-2 block text-[12px] tabular-nums text-[var(--text-secondary)]">
                    الخط: {lineLabel(c.line_instance)} · أُرسل <bdi>{c.sent_count}</bdi> من <bdi>{total}</bdi>
                    {c.failed_count > 0 ? <> · فشل <bdi>{c.failed_count}</bdi></> : null}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* تفاصيل الحملة W-07.1 */}
      <MobileSheet
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.title || ''}
        ariaLabel="تفاصيل الحملة"
      >
        {detail && (
          <div className="px-4 pb-6" dir="rtl">
            <div className="pb-1">
              <CsChip tone={(STATUS[detail.status] || STATUS.draft).tone}>
                {(STATUS[detail.status] || STATUS.draft).label}
              </CsChip>
            </div>
            <KvRow k="الخط">{lineLabel(detail.line_instance)}</KvRow>
            <KvRow k="المستلمون"><bdi>{detail.total_recipients}</bdi></KvRow>
            <KvRow k="أُرسل / فشل / تُخطّي">
              <bdi>{detail.sent_count}</bdi> / <bdi>{detail.failed_count}</bdi> / <bdi>{detail.skipped_count}</bdi>
            </KvRow>
            {detail.scheduled_at && (
              <KvRow k="الجدولة">
                <bdi>{new Date(detail.scheduled_at).toLocaleString('ar-SY-u-nu-latn')}</bdi>
              </KvRow>
            )}
            <div className="mt-3 rounded-xl bg-[var(--card-surface)] px-3 py-2.5 text-[13px] leading-[1.9] text-[var(--text-main)]">
              {detail.text}
            </div>
          </div>
        )}
      </MobileSheet>

      <AudienceSheet open={sheet === 'audience'} onClose={() => setSheet('none')} />
      <TemplatesSheet open={sheet === 'templates'} onClose={() => setSheet('none')} />
    </MobileScreen>
  );
}

/* ───────────────── منشئ الجمهور W-07.2 ───────────────── */

function AudienceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState<AudienceFilterForm>(EMPTY_AUDIENCE_FILTER_FORM);
  const [tags, setTags] = useState<{ id: string; name: string; hex_color: string }[]>([]);
  const [title, setTitle] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const tg = await fetchTags();
        setTags(tg.filter((t) => t.is_active).map((t) => ({ id: t.id, name: t.name, hex_color: t.hex_color })));
      } catch { /* تبقى القائمة فارغة */ }
      void fetchStatuses().catch(() => []);
    })();
  }, [open ]);

  const filter = useMemo(() => buildAudienceFilter(form), [form]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/campaigns/audience', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filter }),
        });
        const j = await res.json().catch(() => ({}));
        const n = j?.count ?? j?.total ?? (Array.isArray(j?.recipients) ? j.recipients.length : null);
        setCount(typeof n === 'number' ? n : null);
      } catch {
        setCount(null);
      }
    }, 450);
    return () => clearTimeout(t);
  }, [open, filter]);

  const toggleTag = (id: string) =>
    setForm((f) => ({
      ...f,
      tagSel: f.tagSel.includes(id) ? f.tagSel.filter((x) => x !== id) : [...f.tagSel, id],
    }));

  const save = async () => {
    if (!title.trim()) {
      notify({ title: 'اسم الجمهور مطلوب', kind: 'error' });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/campaigns/audiences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), filter }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'تعذر حفظ الجمهور');
      notify({ title: `حُفظ الجمهور «${title.trim()}»`, kind: 'success' });
      onClose();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر حفظ الجمهور', kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <MobileSheet open={open} onClose={onClose} title="منشئ الجمهور" ariaLabel="منشئ الجمهور" variant="tall">
      <div className="px-4 pb-6" dir="rtl">
        <div className="mb-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
          ابنِ الجمهور من الوسوم وحالات المحادثة — الاستبعادات الإلزامية أدناه تُطبّق دائمًا ولا يمكن تجاوزها من أي حملة.
        </div>

        <div className="mb-1.5 text-[12.5px] font-bold text-[var(--text-secondary)]">وسوم مشمولة</div>
        <div className="flex flex-wrap gap-1.5">
          {tags.length === 0 && <span className="text-[12px] text-[var(--text-muted)]">لا وسوم متاحة</span>}
          {tags.map((t) => {
            const on = form.tagSel.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleTag(t.id)}
                className="min-h-[38px] rounded-full px-3 text-[12.5px] font-bold text-white"
                style={{ background: t.hex_color, opacity: on ? 1 : 0.35 }}
              >
                {t.name}
              </button>
            );
          })}
        </div>

        <div className="mb-1.5 mt-4 text-[12.5px] font-bold text-[var(--text-secondary)]">حالة المحادثة</div>
        <div className="flex flex-wrap gap-1.5">
          {CONV_STATUSES.map((s) => {
            const on = form.conversation_status === s.key;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                onClick={() => setForm((f) => ({ ...f, conversation_status: on ? '' : s.key }))}
                className={`min-h-[38px] rounded-full border px-3 text-[12.5px] font-bold ${
                  on
                    ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="mb-1.5 mt-4 text-[12.5px] font-bold text-[var(--text-secondary)]">استبعادات إلزامية</div>
        {[
          'سقف التكرار: رسالة واحدة يوميًا و٣ أسبوعيًا كحد أقصى لكل عميل',
          'ساعات الهدوء 22:00 – 08:00 (بتوقيت دمشق) — لا إرسال فيها',
          'المستبعدون من الحملات (opt-out) يُستبعدون دائمًا',
        ].map((txt) => (
          <div key={txt} className="mb-1.5 flex items-center gap-2.5 rounded-xl bg-[var(--card-surface)] px-3 py-2.5">
            <Lock className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">{txt}</span>
            <CsChip tone="done">مُطبّق</CsChip>
          </div>
        ))}

        <div className="mb-1.5 mt-4 text-[12.5px] font-bold text-[var(--text-secondary)]">اسم الجمهور</div>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="مثال: عملاء الطيران — دمشق"
          aria-label="اسم الجمهور"
          className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[14px] text-[var(--text-main)] outline-none"
        />
        <div className="mt-2 text-[12.5px] text-[var(--text-secondary)]">
          الحجم التقديري للجمهور:{' '}
          <b className="tabular-nums text-[var(--text-main)]">{count == null ? '…' : <bdi>{count}</bdi>}</b> عميل
        </div>
        <PrimaryBlock>
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy}
            className="min-h-[52px] w-full px-4 text-white disabled:opacity-50"
          >
            {busy ? 'جارٍ الحفظ…' : 'حفظ الجمهور'}
          </button>
        </PrimaryBlock>
      </div>
    </MobileSheet>
  );
}

/* ───────────────── قوالب الرسائل W-07.3 ───────────────── */

function TemplatesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [templates, setTemplates] = useState<TemplateRow[] | null>(null);
  const [body, setBody] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (!open || templates) return;
    (async () => {
      try {
        const res = await fetch('/api/campaigns/meta?kind=templates', { cache: 'no-store' });
        const j = await res.json().catch(() => ({}));
        const rows: TemplateRow[] = Array.isArray(j.data) ? j.data : [];
        setTemplates(rows);
        if (rows.length) {
          setActiveId(rows[0].id);
          setBody(rows[0].body);
        }
      } catch {
        setTemplates([]);
      }
    })();
  }, [open, templates]);

  const preview = useMemo(
    () =>
      expandTemplate(body, {
        name: 'أبو أحمد',
        city: 'دمشق',
        company: '',
        staff: 'فريق TripYou',
        campaign: 'حملة الموسم',
      }),
    [body]
  );

  return (
    <MobileSheet open={open} onClose={onClose} title="قوالب الرسائل" ariaLabel="قوالب الرسائل" variant="tall">
      <div className="px-4 pb-6" dir="rtl">
        {!templates ? (
          <LoadNote />
        ) : templates.length === 0 ? (
          <LoadNote empty="لا توجد قوالب في المكتبة بعد" />
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={activeId === t.id}
                  onClick={() => {
                    setActiveId(t.id);
                    setBody(t.body);
                  }}
                  className={`min-h-[38px] rounded-full border px-3 text-[12.5px] font-bold ${
                    activeId === t.id
                      ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                      : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  {t.title}
                </button>
              ))}
            </div>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              aria-label="نص القالب"
              className="mt-3 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2.5 text-[14px] leading-[1.9] text-[var(--text-main)] outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TEMPLATE_VARS.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => setBody((b) => `${b} ${v.token}`)}
                  className="min-h-[36px] rounded-full bg-[var(--card-surface)] px-2.5 text-[12px] font-bold text-[var(--accent)]"
                >
                  {v.label} <bdi dir="ltr">{v.token}</bdi>
                </button>
              ))}
            </div>
            <div className="mb-1.5 mt-4 text-[12.5px] font-bold text-[var(--text-secondary)]">معاينة حية</div>
            <div className="rounded-xl bg-[var(--card-surface)] px-3 py-2.5 text-[13px] leading-[1.9] text-[var(--text-main)]">
              {preview || '…'}
            </div>
            <NoteLine>إضافة قوالب جديدة إلى المكتبة وتحريرها نهائيًا — قيد التطوير (حزمة C-2)</NoteLine>
          </>
        )}
      </div>
    </MobileSheet>
  );
}
