'use client';

/**
 * مركز إعدادات الجوال (W-12 + W-12.1–12.8) — إعادة بناء حرفية على
 * التصميم المعتمد: فهرس بطاقة واحدة مجمّعة (صفوف 58px: أيقونة 38px
 * في بلاطة + اسم + سهم)، وكل قسم ورقة/شاشة بعناصر التصميم نفسها
 * (صفوف kv، بطاقات req-card، شبكة سياسات pol-grid، مفاتيح switch،
 * شرائح ap-seg ودوائر swatch) — فوق مسارات بيانات سطح المكتب نفسها
 * لا مسارات موازية:
 *  - عام: fetchCompany/uploadLogo + POST /api/settings/company،
 *    والمنطقة الزمنية من attendanceApi، وساعات الهدوء من إعدادات
 *    حماية الحملات (عرض كما في التصميم).
 *  - المظهر: محرّك الثيم الحقيقي — useApp (theme/mode) لقسمي الوضع
 *    ولون الثيم (دوائر التصميم الخمس تُسند إلى عائلات الثيمات
 *    الخمس المطابقة لونياً)، وlib/appearance (density/size) للكثافة
 *    وحجم الخط، وتُطبَّق فوراً على كل التطبيق؛ المعاينة الحية
 *    بمتغيرات الثيم الجاري نفسه فتنعكس عليها التبديلات لحظياً.
 *  - الخطوط: بطاقات صحة الخط من /api/lines/diagnostics (درجة الصحة
 *    وقاطع الدائرة والتشخيص — بيانات C-1 نفسها).
 *  - التواقيع: طبقتا التصميم — note الصلاحية وkv مصدرها وحاملوها
 *    (من /api/roles-matrix)، ومفاتيح حقوق التحرير الفردية من
 *    GET /api/signatures وتُحفظ عبر POST نفسه (savePerms خادمياً).
 *  - الصناديق: شبكة سياسات للقراءة كما في التصميم من
 *    /api/inboxes/:id/policy + auto-open-rules.
 *  - الورديات: قوالب ATT-1 من /api/attendance/templates (أو حالة
 *    «غير مفعّلة بعد» الصريحة من الخادم).
 *  - السلة: بطاقات trashApi + حذف نهائي بخطوتين (رمز + كلمة تأكيد)
 *    كما في PurgeConfirm المكتبي.
 *  - التدقيق: أحدث أحداث /api/audit بتسميات auditActionLabel.
 * قسما «مساحتي والتحفيز» و«رضا العملاء» موجودان في مركز سطح المكتب
 * ولا مقابل لهما في تصميم الجوال المعتمد؛ يبقيان في الفهرس بعد
 * أقسام التصميم الثمانية وبنفس لوحتيهما (لا تصميم معتمداً لهما).
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Globe, Palette, Phone, PenTool, Inbox, Clock, Trash2, ClipboardList,
  Sparkles, Star, ChevronLeft, Send, Save, Search, MoonStar,
  type LucideIcon,
} from 'lucide-react';
import { useApp, type AppTheme } from '../../context/AppContext';
import { fetchCompany, uploadLogo, type CompanyRow } from '../../lib/hubDb';
import {
  DEFAULT_APPEARANCE,
  loadAppearance,
  saveAppearance,
  applyAppearance,
  type AppearanceConfig,
} from '../../lib/appearance';
import { apiFetch } from '../../lib/apiFetch';
import { attendanceApi } from '../attendance/api';
import { GamificationToggles } from '../settings/GamificationToggles';
import { LinesPanel } from '../settings/LinesPanel';
import { CampaignProtectionSettings } from '../settings/CampaignProtectionSettings';
import { QuietHoursSettings } from '../settings/QuietHoursSettings';
import { CsatTemplates } from '../settings/CsatTemplates';
import { auditApi, trashApi } from '../../lib/trash/trashApi';
import {
  PURGE_TYPED_WORD,
  TRASH_ENTITY_LABELS,
  type TrashEntityType,
  type TrashItem,
} from '../../lib/trash/types';
import { auditActionLabel } from '../../lib/audit/format';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { MobileSheet } from './MobileSheet';

/* ───────────────────────── عناصر التصميم المشتركة ───────────────────────── */

/** عنوان قسم داخل الورقة (.sec-t) */
function SecT({ children, first }: { children: React.ReactNode; first?: boolean }) {
  return (
    <h3 className={`mb-2 text-[12px] font-bold text-[var(--text-muted)] ${first ? 'mt-2' : 'mt-[18px]'}`}>
      {children}
    </h3>
  );
}

/** صف مفتاح/قيمة (.kv) */
function Kv({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px] text-[13px]">
      <span className="shrink-0 text-[var(--text-secondary)]">{k}</span>
      <span className="min-w-0 text-left font-semibold text-[var(--text-main)]">{children}</span>
    </div>
  );
}

/** بطاقة ملاحظة (.note-card) */
function NoteCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
      {children}
    </div>
  );
}

/** ملاحظة ختامية (.desk-note) */
function DeskNote({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 text-center text-[12px] leading-[1.8] text-[var(--text-muted)]">{children}</p>;
}

/** مفتاح التصميم (.switch — 46×27، التشغيل بلون النجاح) */
function DesignSwitch({
  on, onToggle, label, disabled,
}: {
  on: boolean;
  onToggle: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onToggle(!on)}
      className={`relative h-[27px] w-[46px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
        on ? 'bg-[var(--ok)]' : 'bg-[var(--border-subtle)]'
      }`}
    >
      <span
        className={`absolute top-[3px] h-[21px] w-[21px] rounded-full bg-white shadow transition-all ${
          on ? 'start-[22px]' : 'start-[3px]'
        }`}
      />
    </button>
  );
}

/** شريحة مقسّمة (.ap-seg) */
function ApSeg<T extends string>({
  options, value, onChange, ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="flex gap-[3px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-[3px]" role="group" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`min-h-[44px] flex-1 rounded-[9px] text-[12.5px] font-bold ${
            value === o.value
              ? 'bg-[var(--accent-d)] text-white'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** بطاقة طلب (.req-card) */
function ReqCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px]">
      {children}
    </div>
  );
}

function LoadNote({ error }: { error?: string | null }) {
  return (
    <p className="px-1 py-6 text-center text-[13px] text-[var(--text-muted)]">
      {error || 'جارٍ التحميل…'}
    </p>
  );
}

/** وقت نسبي عربي مختصر لسجلّ التدقيق والسلة */
function relativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'الآن';
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days === 1) return `أمس · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  if (days < 7) return `قبل ${days} أيام`;
  return d.toLocaleDateString('ar', { day: 'numeric', month: 'long' });
}

/* ───────────────────────── الفهرس ───────────────────────── */

type SectionKey =
  | 'general' | 'appearance' | 'lines' | 'signatures' | 'inboxes'
  | 'shifts' | 'trash' | 'audit' | 'gamification' | 'csat' | 'quiet-hours';

const DESIGN_SECTIONS: { key: SectionKey; label: string; icon: LucideIcon; superOnly?: boolean }[] = [
  { key: 'general', label: 'عام', icon: Globe },
  { key: 'appearance', label: 'المظهر', icon: Palette },
  { key: 'lines', label: 'الخطوط', icon: Phone },
  { key: 'signatures', label: 'التواقيع', icon: PenTool },
  { key: 'inboxes', label: 'إدارة الصناديق', icon: Inbox },
  { key: 'shifts', label: 'الورديات', icon: Clock },
  { key: 'trash', label: 'سلة المحذوفات', icon: Trash2, superOnly: true },
  { key: 'audit', label: 'التدقيق', icon: ClipboardList, superOnly: true },
];

/** أقسام مركز سطح المكتب بلا مقابل في تصميم الجوال — تبقى متاحة */
const EXTRA_SECTIONS: { key: SectionKey; label: string; icon: LucideIcon; superOnly?: boolean }[] = [
  { key: 'gamification', label: 'مساحتي والتحفيز', icon: Sparkles },
  { key: 'csat', label: 'رضا العملاء', icon: Star },
  { key: 'quiet-hours', label: 'ساعات الهدوء', icon: MoonStar, superOnly: true },
];

const ALL_SECTIONS = [...DESIGN_SECTIONS, ...EXTRA_SECTIONS];

export function MobileSettings() {
  const { user } = useApp();
  const isSuper = user?.role === 'super_admin';
  const [section, setSection] = useState<SectionKey | null>(null);

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('section');
      const meta = ALL_SECTIONS.find((s) => s.key === q);
      if (meta && (!('superOnly' in meta && meta.superOnly) || isSuper)) setSection(meta.key);
    } catch { /* يبقى الفهرس */ }
  }, [isSuper]);

  const openSection = (key: SectionKey) => {
    setSection(key);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('section', key);
      window.history.replaceState(null, '', url.toString());
    } catch { /* لا شيء */ }
  };

  if (section) {
    const meta = ALL_SECTIONS.find((s) => s.key === section);
    return (
      <MobileScreen title={`الإعدادات — ${meta?.label || ''}`} onBack={() => setSection(null)}>
        <div className="min-w-0 px-3.5 pb-6 pt-3" dir="rtl">
          {section === 'general' && <MobileGeneralSettings />}
          {section === 'appearance' && <MobileAppearanceSettings />}
          {section === 'lines' && <MobileLinesSettings />}
          {section === 'signatures' && <MobileSignaturesSettings />}
          {section === 'inboxes' && <MobileInboxesSettings />}
          {section === 'shifts' && <MobileShiftsSettings />}
          {section === 'trash' && isSuper && <MobileTrash />}
          {section === 'audit' && isSuper && <MobileAudit />}
          {section === 'gamification' && <GamificationToggles isSuper={isSuper} />}
          {section === 'csat' && <CsatTemplates />}
          {section === 'quiet-hours' && isSuper && <QuietHoursSettings />}
        </div>
      </MobileScreen>
    );
  }

  const visible = ALL_SECTIONS.filter((s) => !('superOnly' in s && s.superOnly) || isSuper);
  return (
    <MobileScreen title="الإعدادات" onBack={undefined}>
      <div className="px-3.5 pb-6 pt-1.5" dir="rtl">
        <div className="mt-1.5 rounded-[18px] border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-0.5">
          {visible.map((s, i) => {
            const Icon = s.icon;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => openSection(s.key)}
                className={`flex min-h-[58px] w-full items-center gap-3 py-2.5 text-right ${
                  i < visible.length - 1 ? 'border-b border-[var(--border-subtle)]' : ''
                }`}
              >
                <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px] bg-[var(--card-surface)] text-[var(--accent)]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 text-[14px] font-semibold text-[var(--text-main)]">
                  {s.label}
                </span>
                <ChevronLeft className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    </MobileScreen>
  );
}

/* ───────────────────────── W-12.1: عام ───────────────────────── */

const EMPTY_COMPANY: CompanyRow = {
  company_name: '', platform_title: '', logo_url: null, support_email: '', support_phone: '',
};

function MobileGeneralSettings() {
  const [company, setCompany] = useState<CompanyRow>(EMPTY_COMPANY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [timezone, setTimezone] = useState('');
  const [quietHours, setQuietHours] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchCompany();
        if (data) {
          setCompany(data);
          setLogoPreview(data.logo_url);
        }
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل بيانات الشركة');
      } finally {
        setLoading(false);
      }
    })();
    (async () => {
      try {
        const wt = await attendanceApi.workTime();
        if (wt?.timezone) setTimezone(wt.timezone);
      } catch { /* عرضية */ }
      try {
        const res = await fetch('/api/settings/campaign-protection', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          const q = json?.data?.quiet_hours || json?.quiet_hours;
          if (q) {
            setQuietHours(
              q.enabled
                ? `${String(q.from_hour).padStart(2, '0')}:00 – ${String(q.to_hour).padStart(2, '0')}:00`
                : 'معطّلة'
            );
          }
        }
      } catch { /* عرضية */ }
    })();
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let next = company;
      if (logoFile) {
        const logoUrl = await uploadLogo(logoFile);
        next = { ...company, logo_url: logoUrl };
      }
      const res = await fetch('/api/settings/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const savedJson = await res.json().catch(() => null);
      if (!res.ok) throw new Error(savedJson?.error || 'تعذّر حفظ إعدادات الشركة');
      if (savedJson?.data) next = savedJson.data as CompanyRow;
      setCompany(next);
      setLogoFile(null);
      setLogoPreview(next.logo_url);
      window.dispatchEvent(new Event('branding-updated'));
      notify({ title: 'تم حفظ إعدادات الشركة', kind: 'success' });
    } catch (e: any) {
      setError(e?.message || 'تعذر حفظ إعدادات الشركة');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadNote />;

  const kvInput =
    'min-w-0 flex-1 bg-transparent text-left text-[13px] font-semibold text-[var(--text-main)] outline-none';
  const kvRow = 'flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px]';
  const kvLabel = 'shrink-0 text-[13px] text-[var(--text-secondary)]';

  return (
    <div>
      {/* صف الشعار — تصميم W-12.1 */}
      <div className="flex items-center gap-3.5">
        <span className="grid h-[74px] w-[74px] shrink-0 place-items-center overflow-hidden rounded-[26%] bg-[var(--accent)] text-white">
          {logoPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoPreview} alt="شعار الشركة" className="h-full w-full object-cover" />
          ) : (
            <Send className="h-[34px] w-[34px]" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-bold text-[var(--text-main)]">
            {company.company_name || '—'}
          </div>
          <div className="text-[12px] leading-[1.7] text-[var(--text-secondary)]">
            شعار الشركة داخل إطار Squircle — يظهر بجانب اسم النظام في التطبيق
          </div>
        </div>
        <label className="flex min-h-[44px] shrink-0 cursor-pointer items-center rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-4 text-[13.5px] font-bold text-[var(--text-main)]">
          تغيير
          <input
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="تغيير شعار الشركة"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setLogoFile(f);
                setLogoPreview(URL.createObjectURL(f));
              }
            }}
          />
        </label>
      </div>

      <SecT>هوية الشركة</SecT>
      <div className={kvRow}>
        <span className={kvLabel}>اسم الشركة</span>
        <input className={kvInput} value={company.company_name} onChange={(e) => setCompany({ ...company, company_name: e.target.value })} aria-label="اسم الشركة" />
      </div>
      <div className={kvRow}>
        <span className={kvLabel}>الاسم المعروض في التطبيق</span>
        <input className={kvInput} value={company.platform_title} onChange={(e) => setCompany({ ...company, platform_title: e.target.value })} aria-label="الاسم المعروض في التطبيق" />
      </div>
      <div className={kvRow}>
        <span className={kvLabel}>بريد الدعم</span>
        <input className={kvInput} dir="ltr" type="email" value={company.support_email} onChange={(e) => setCompany({ ...company, support_email: e.target.value })} aria-label="بريد الدعم" />
      </div>
      <div className={kvRow}>
        <span className={kvLabel}>هاتف الدعم</span>
        <input className={kvInput} dir="ltr" value={company.support_phone} onChange={(e) => setCompany({ ...company, support_phone: e.target.value })} aria-label="هاتف الدعم" />
      </div>

      <SecT>إعدادات وقت العمل</SecT>
      <Kv k="ساعات الهدوء">{quietHours || '—'}</Kv>
      <Kv k="المنطقة الزمنية">{timezone || '—'}</Kv>

      {error && <p role="alert" className="mt-3 text-[13px] text-[var(--bad)]">{error}</p>}
      <button
        type="button"
        onClick={() => void save()}
        disabled={saving}
        className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] text-[14px] font-bold text-white disabled:opacity-50"
      >
        <Save className="h-4 w-4" aria-hidden="true" />
        {saving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
      </button>
    </div>
  );
}

/* ───────────────────────── W-12.2: المظهر ───────────────────────── */

/** دوائر التصميم الخمس ← عائلات الثيمات المطابقة لونياً في محرّك الثيم */
const DESIGN_SWATCHES: { theme: AppTheme; hex: string; label: string }[] = [
  { theme: 'theme-purple', hex: '#A855F7', label: 'بنفسجي' },
  { theme: 'theme-blue', hex: '#0EA5E9', label: 'أزرق' },
  { theme: 'theme-emerald', hex: '#059669', label: 'أخضر' },
  { theme: 'theme-glow', hex: '#DB2777', label: 'وردي' },
  { theme: 'theme-sunset', hex: '#F59E0B', label: 'كهرماني' },
];

function MobileAppearanceSettings() {
  const { theme, setTheme, mode, setMode } = useApp();
  const [cfg, setCfg] = useState<AppearanceConfig>(() =>
    typeof window === 'undefined' ? DEFAULT_APPEARANCE : loadAppearance()
  );

  /** تعديل + حفظ + تطبيق حي في خطوة واحدة — مسار AppearancePanel نفسه */
  const patch = (p: Partial<AppearanceConfig>) => {
    setCfg((prev) => {
      const next = { ...prev, ...p };
      saveAppearance(next);
      applyAppearance(next);
      return next;
    });
  };

  const fontSize: 'normal' | 'big' = cfg.size > DEFAULT_APPEARANCE.size ? 'big' : 'normal';
  const compact = cfg.density === 'compact';
  // ChatHUB v2 (مهمة 7): سياسة staffCan من استوديو المظهر تُنفَّذ هنا —
  // ما لا يسمح به المدير للموظف يُقفل في ملفه فلا يبقى مخزّناً بلا أثر.
  const can = cfg.staffCan;

  return (
    <div>
      <div className="mb-3.5">
        <div className="mb-[7px] text-[12.5px] font-bold text-[var(--text-secondary)]">الوضع</div>
        <fieldset disabled={!can.mode} className="m-0 border-0 p-0 min-w-0 disabled:opacity-50">
          <ApSeg
            ariaLabel="الوضع"
            value={mode}
            onChange={(m) => setMode(m)}
            options={[
              { value: 'dark', label: 'داكن' },
              { value: 'light', label: 'فاتح' },
            ]}
          />
        </fieldset>
        {!can.mode && <div className="mt-1 text-[11px] text-[var(--text-muted)]">مقفل من إدارة المظهر</div>}
      </div>

      <div className="mb-3.5">
        <div className="mb-[7px] text-[12.5px] font-bold text-[var(--text-secondary)]">لون الثيم</div>
        <fieldset disabled={!can.preset} className="m-0 border-0 p-0 min-w-0 disabled:opacity-50">
        <div className="flex gap-[9px]">
          {DESIGN_SWATCHES.map((s) => (
            <button
              key={s.theme}
              type="button"
              onClick={() => setTheme(s.theme)}
              aria-label={s.label}
              aria-pressed={theme === s.theme}
              className={`h-11 w-11 rounded-full border-[3px] ${
                theme === s.theme ? 'border-[var(--text-main)]' : 'border-transparent'
              }`}
              style={{ background: s.hex }}
            />
          ))}
        </div>
        </fieldset>
        {!can.preset && <div className="mt-1 text-[11px] text-[var(--text-muted)]">مقفل من إدارة المظهر</div>}
      </div>

      <div className="mb-3.5">
        <div className="mb-[7px] text-[12.5px] font-bold text-[var(--text-secondary)]">الكثافة</div>
        <fieldset disabled={!can.density} className="m-0 border-0 p-0 min-w-0 disabled:opacity-50">
          <ApSeg
            ariaLabel="الكثافة"
            value={cfg.density}
            onChange={(d) => patch({ density: d })}
            options={[
              { value: 'comfortable', label: 'مريحة' },
              { value: 'compact', label: 'مدمجة' },
            ]}
          />
        </fieldset>
        {!can.density && <div className="mt-1 text-[11px] text-[var(--text-muted)]">مقفل من إدارة المظهر</div>}
      </div>

      <div className="mb-3.5">
        <div className="mb-[7px] text-[12.5px] font-bold text-[var(--text-secondary)]">حجم الخط</div>
        <fieldset disabled={!can.size} className="m-0 border-0 p-0 min-w-0 disabled:opacity-50">
          <ApSeg
            ariaLabel="حجم الخط"
            value={fontSize}
            onChange={(f) => patch({ size: f === 'big' ? DEFAULT_APPEARANCE.size + 3 : DEFAULT_APPEARANCE.size })}
            options={[
              { value: 'normal', label: 'عادي' },
              { value: 'big', label: 'كبير' },
            ]}
          />
        </fieldset>
        {!can.size && <div className="mt-1 text-[11px] text-[var(--text-muted)]">مقفل من إدارة المظهر</div>}
      </div>

      {/* معاينة حية — شاشة المحادثات (بمتغيرات الثيم الجاري) */}
      <div className="mb-[7px] text-[12.5px] font-bold text-[var(--text-secondary)]">معاينة حية — شاشة المحادثات</div>
      <div className="overflow-hidden rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-main)]">
        <div className="flex items-center gap-2 px-3 pb-1.5 pt-2.5 text-[13px] font-bold">
          <span className="h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          TripYOU - ChatHUB
        </div>
        {[
          { name: 'test5', prev: 'أبو أحمد: تم تأكيد حجز الفندق للعميل' },
          { name: 'أبو أحمد', prev: 'هل توفّرت غرفة مطلّة على البحر؟' },
        ].map((r) => (
          <div
            key={r.name}
            className={`flex items-center gap-2.5 border-t border-[var(--border-subtle)] px-3 ${compact ? 'py-1.5' : 'py-2.5'}`}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--card-surface)] text-[12px] font-bold text-[var(--accent)]">
              {r.name.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block truncate font-bold ${fontSize === 'big' ? 'text-[13.5px]' : 'text-[12.5px]'}`}>{r.name}</span>
              <span className={`block truncate text-[var(--text-secondary)] ${fontSize === 'big' ? 'text-[12px]' : 'text-[11px]'}`}>{r.prev}</span>
            </span>
          </div>
        ))}
        <div className="flex gap-1.5 border-t border-[var(--border-subtle)] px-3 py-[9px] text-[10.5px] font-semibold text-[var(--text-muted)]">
          <span className="text-[var(--accent)]">المحادثات</span>
          <span>المهام</span>
          <span>جهات الاتصال</span>
          <span>الإشعارات</span>
          <span>المزيد</span>
        </div>
      </div>

      <DeskNote>تُحفظ تفضيلات المظهر في إعدادات التطبيق وتُطبق على كل الشاشات</DeskNote>
    </div>
  );
}

/* ───────────────────────── W-12.3: الخطوط ───────────────────────── */

interface LineDiag {
  instance_name: string;
  title_ar: string | null;
  status: string;
  health: {
    score: number;
    band_label: string;
    exclusion_reason: string | null;
    components: { label: string; effect: number; detail: string }[];
  };
  breaker: { tripped: boolean };
}

function MobileLinesSettings() {
  const [lines, setLines] = useState<LineDiag[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetting, setResetting] = useState<string | null>(null);

  const resetBreaker = async (instance: string) => {
    setResetting(instance);
    try {
      const res = await apiFetch('/api/lines/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instance }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'تعذر إعادة ضبط القاطع');
      notify({ title: 'أُعيد ضبط قاطع الخط', kind: 'success' });
      setLines((prev) =>
        (prev || []).map((l) =>
          l.instance_name === instance ? { ...l, breaker: { tripped: false } } : l
        )
      );
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر إعادة ضبط القاطع', kind: 'error' });
    } finally {
      setResetting(null);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/lines/diagnostics', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'تعذر تحميل تشخيص الخطوط');
        setLines(Array.isArray(json.data) ? json.data : []);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل تشخيص الخطوط');
      }
    })();
  }, []);

  if (!lines) return <LoadNote error={error} />;

  return (
    <div>
      {lines.length === 0 && <LoadNote error="لا توجد خطوط مسجلة" />}
      {lines.map((l) => {
        const score = l.health?.score ?? 0;
        const meterColor = score >= 80 ? 'var(--ok)' : score >= 50 ? 'var(--warn)' : 'var(--bad)';
        const negatives = (l.health?.components || []).filter((c) => c.effect < 0);
        const diag =
          l.health?.exclusion_reason ||
          (negatives.length
            ? negatives.map((c) => `${c.label}: ${c.detail}`).join(' · ')
            : l.health?.band_label || '');
        return (
          <ReqCard key={l.instance_name}>
            <div className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <b className="block truncate text-[14px] text-[var(--text-main)]">
                  {l.title_ar || l.instance_name}
                </b>
                <span dir="ltr" className="block text-left text-[12px] text-[var(--text-secondary)]">
                  {l.instance_name}
                </span>
              </div>
              <span
                className={`shrink-0 rounded-full px-[9px] py-[3px] text-[10.5px] font-bold ${
                  l.breaker?.tripped
                    ? 'bg-[var(--bad)]/15 text-[var(--bad)]'
                    : 'bg-[var(--ok)]/15 text-[var(--ok)]'
                }`}
              >
                {l.breaker?.tripped ? 'القاطع منطَلق' : 'سليم'}
              </span>
            </div>
            <div className="flex items-center gap-2.5 pt-2.5">
              <span className="shrink-0 text-[12.5px] text-[var(--text-secondary)]">درجة الصحة</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                <span className="block h-full rounded-full" style={{ width: `${score}%`, background: meterColor }} />
              </span>
              <span className="w-[30px] shrink-0 text-left text-[13px] font-bold tabular-nums text-[var(--text-main)]">
                <bdi>{score}</bdi>
              </span>
            </div>
            {diag && (
              <div className="mt-1 text-[12px] leading-[1.8] text-[var(--text-secondary)]">{diag}</div>
            )}
            {l.breaker?.tripped && (
              <button
                type="button"
                disabled={resetting === l.instance_name}
                onClick={() => void resetBreaker(l.instance_name)}
                className="mt-2.5 min-h-[44px] w-full rounded-xl border border-[var(--bad)] px-3 text-[13px] font-bold text-[var(--bad)] disabled:opacity-50"
              >
                {resetting === l.instance_name ? 'جارٍ إعادة الضبط…' : 'إعادة ضبط القاطع'}
              </button>
            )}
          </ReqCard>
        );
      })}
      {/* إدارة الخطوط الكاملة (جلسات/QR) وحماية الحملات — أسطح سطح
          المكتب نفسها تحت بطاقات الصحة كما في صفحة الإعدادات */}
      <div className="mt-5 border-t border-[var(--border-subtle)] pt-2">
        <LinesPanel />
      </div>
      <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
        <CampaignProtectionSettings />
      </div>
    </div>
  );
}

/* ───────────────────────── W-12.4: التواقيع ───────────────────────── */

interface SigStaffRow {
  id: string;
  name: string;
  role: string;
  default_line: string;
  department: string | null;
  allow_custom_edit: boolean;
  can_disable_signature: boolean;
  [k: string]: unknown;
}

function MobileSignaturesSettings() {
  const [staff, setStaff] = useState<SigStaffRow[] | null>(null);
  const [holders, setHolders] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/signatures', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'تعذر تحميل التواقيع');
        setStaff(Array.isArray(json.staff) ? json.staff : []);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل التواقيع');
      }
      try {
        const res = await apiFetch('/api/roles-matrix', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          const roles = Array.isArray(json?.roles) ? json.roles : Array.isArray(json) ? json : [];
          const names = roles
            .filter((r: any) =>
              Array.isArray(r?.permissions)
                ? r.permissions.includes('signature.manage')
                : Array.isArray(r?.permission_keys)
                  ? r.permission_keys.includes('signature.manage')
                  : false
            )
            .map((r: any) => r.name_ar || r.name || r.key);
          if (names.length) setHolders(names.join('، '));
        }
      } catch { /* عرضية */ }
    })();
  }, []);

  const toggle = async (row: SigStaffRow, v: boolean) => {
    if (!staff) return;
    const next = staff.map((s) => (s.id === row.id ? { ...s, allow_custom_edit: v } : s));
    setStaff(next);
    setBusyId(row.id);
    try {
      const res = await apiFetch('/api/signatures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staff: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'تعذر حفظ حق التحرير');
      notify({ title: 'تم حفظ حقوق تحرير التواقيع', kind: 'success' });
    } catch (e: any) {
      setStaff(staff);
      notify({ title: e?.message || 'تعذر حفظ حق التحرير', kind: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  if (!staff) return <LoadNote error={error} />;

  return (
    <div>
      <NoteCard>
        <b className="text-[var(--text-main)]">الطبقة الأولى — صلاحية الإدارة:</b>{' '}
        صلاحية «إدارة التواقيع» (signature.manage) جزء من كتالوج صلاحيات الأدوار: تُمنح لأي دور وتُسحب منه من مصفوفة الأدوار، ولا توجد بوابة ثابتة لدور بعينه.
      </NoteCard>
      <div className="mt-2">
        <Kv k="الصلاحية"><bdi dir="ltr" className="font-mono text-[12px]">signature.manage</bdi></Kv>
        <Kv k="مصدرها">كتالوج الأدوار والصلاحيات</Kv>
        <Kv k="يحملها حاليًا">{holders || '—'}</Kv>
      </div>

      <SecT>الطبقة الثانية — حقوق التحرير الفردية</SecT>
      <p className="mb-1.5 text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
        طبقة منفصلة تمامًا عن صلاحية الإدارة: تقرر لكل موظف هل يحرّر توقيعه بنفسه، ولا تتجاوز أيٌّ من الطبقتين الأخرى.
      </p>
      {staff.map((s) => (
        <div key={s.id} className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px]">
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--text-main)]">
            {s.name} — {s.department || s.default_line || s.role}
          </span>
          <DesignSwitch
            on={!!s.allow_custom_edit}
            onToggle={(v) => void toggle(s, v)}
            label={`حق تحرير التوقيع — ${s.name}`}
            disabled={busyId === s.id}
          />
        </div>
      ))}
      <DeskNote>سياسة التواقيع العامة ومصفوفة الأدوار تُداران من سطح المكتب</DeskNote>
    </div>
  );
}

/* ───────────────────────── W-12.5: إدارة الصناديق ───────────────────────── */

const STRATEGY_LABELS: Record<string, string> = {
  rotation: 'دوران دائري',
  least_loaded: 'الأقل حملاً',
  longest_waiting: 'الأقدم انتظاراً',
  capacity_weighted: 'موزون بالسعة',
  tag_routed: 'توجيه بالوسوم',
};

const VISIBILITY_LABELS: Record<string, string> = {
  hidden: 'مخفي — بالطلبات',
  visible_readonly: 'ظاهر — قراءة فقط',
  visible: 'كل الفريق',
  assigned: 'المسندون فقط',
};

interface InboxPolicies {
  id: string;
  name: string;
  autoAssign: { text: string; on: boolean | null };
  autoOpen: { text: string; on: boolean | null };
  visibility: { text: string; on: boolean | null };
  learning: { text: string; on: boolean | null };
}

function MobileInboxesSettings() {
  const [boxes, setBoxes] = useState<InboxPolicies[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/inboxes', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json?.error || 'تعذر تحميل الصناديق');
        const list: any[] = Array.isArray(json) ? json : json.inboxes || json.data || [];
        const out: InboxPolicies[] = [];
        for (const ib of list) {
          const [polRes, rulesRes] = await Promise.all([
            apiFetch(`/api/inboxes/${ib.id}/policy`, { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
            apiFetch(`/api/inboxes/${ib.id}/auto-open-rules`, { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
          ]);
          const pol = polRes?.policy || {};
          const aa = pol.auto_assign || {};
          const vis = pol.visibility || {};
          const rules: any[] = Array.isArray(rulesRes?.rules) ? rulesRes.rules : [];
          const activeRules = rules.filter((r) => r.enabled !== false);
          out.push({
            id: ib.id,
            name: ib.name_ar || ib.name || 'صندوق',
            autoAssign:
              aa.enabled === true
                ? { text: `مفعّل — ${STRATEGY_LABELS[aa.strategy || 'rotation'] || aa.strategy}`, on: true }
                : { text: 'معطّل', on: false },
            autoOpen: activeRules.length
              ? { text: 'مفعّل', on: true }
              : { text: 'معطّل', on: false },
            visibility: { text: VISIBILITY_LABELS[vis.mode] || vis.mode || '—', on: null },
            learning:
              vis.learning?.enabled === true
                ? { text: 'مفعّل', on: true }
                : { text: 'معطّل', on: false },
          });
        }
        setBoxes(out);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل الصناديق');
      }
    })();
  }, []);

  if (!boxes) return <LoadNote error={error} />;

  const cell = (label: string, v: { text: string; on: boolean | null }) => (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-[11px] py-[9px]">
      <div className="text-[11px] font-semibold text-[var(--text-muted)]">{label}</div>
      <div
        className={`mt-[3px] text-[13px] font-bold ${
          v.on === true ? 'text-[var(--ok)]' : v.on === false ? 'text-[var(--text-muted)]' : 'text-[var(--text-main)]'
        }`}
      >
        {v.text}
      </div>
    </div>
  );

  return (
    <div>
      {boxes.length === 0 && <LoadNote error="لا توجد صناديق مسجلة" />}
      {boxes.map((b) => (
        <ReqCard key={b.id}>
          <div className="text-[14px] font-bold text-[var(--text-main)]">صندوق «{b.name}»</div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {cell('الإسناد التلقائي', b.autoAssign)}
            {cell('الفتح التلقائي', b.autoOpen)}
            {cell('الرؤية', b.visibility)}
            {cell('وضع التعلم', b.learning)}
          </div>
        </ReqCard>
      ))}
    </div>
  );
}

/* ───────────────────────── W-12.6: الورديات ───────────────────────── */

function MobileShiftsSettings() {
  const [rows, setRows] = useState<{ name: string; time: string; fixed: boolean }[] | null>(null);
  const [featureOff, setFeatureOff] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await attendanceApi.templates();
        if (res.feature_off) {
          setFeatureOff(true);
          setRows([]);
          return;
        }
        setRows(
          (res.data || []).map((t) => ({
            name: t.name,
            fixed: t.mode === 'fixed',
            time:
              t.mode === 'fixed'
                ? `${(t.start_time || '').slice(0, 5)} – ${(t.end_time || '').slice(0, 5)}`
                : t.target_net_minutes
                  ? `${Math.round((t.target_net_minutes / 60) * 10) / 10} ساعات مرنة`
                  : 'بلا وقت ثابت',
          }))
        );
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل الورديات');
      }
    })();
  }, []);

  if (!rows) return <LoadNote error={error} />;
  if (featureOff) {
    return (
      <NoteCard>الورديات غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات ATT-1</NoteCard>
    );
  }

  return (
    <div>
      {rows.length === 0 && <LoadNote error="لا توجد ورديات معرّفة" />}
      {rows.map((r) => (
        <div key={r.name} className="flex min-h-[52px] items-center gap-[11px] border-b border-[var(--border-subtle)] px-0.5 py-3">
          <span className="min-w-0 flex-1 text-[14px] font-semibold text-[var(--text-main)]">{r.name}</span>
          <span className="shrink-0 text-[12px] tabular-nums text-[var(--text-muted)]">
            <bdi dir="ltr">{r.time}</bdi>
          </span>
          <span
            className={`shrink-0 rounded-full px-[9px] py-[3px] text-[10.5px] font-bold ${
              r.fixed
                ? 'bg-[var(--card-surface)] text-[var(--text-secondary)]'
                : 'bg-[var(--warn)]/15 text-[var(--warn)]'
            }`}
          >
            {r.fixed ? 'ثابت' : 'حر'}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ───────────────────────── W-12.7: سلة المحذوفات ───────────────────────── */

function MobileTrash() {
  const [items, setItems] = useState<TrashItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [type, setType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [purgeItem, setPurgeItem] = useState<TrashItem | null>(null);
  const [purgeStep, setPurgeStep] = useState(1);
  const [purgeToken, setPurgeToken] = useState('');
  const [typed, setTyped] = useState('');
  const [purging, setPurging] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await trashApi.list({
        entity_type: type === 'all' ? undefined : (type as TrashEntityType),
        search: search.trim() || undefined,
        page,
        page_size: 20,
      });
      setItems(res.data);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل سلة المحذوفات');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [type, search, page]);

  useEffect(() => { void load(); }, [load]);

  const restore = async (item: TrashItem) => {
    setRestoringId(item.id);
    try {
      await trashApi.restore(item.id);
      notify({ title: 'تمت الاستعادة', body: item.title_snapshot || item.entity_id, kind: 'success' });
      await load();
    } catch (e: any) {
      notify({ title: 'تعذرت الاستعادة', body: e?.message || '', kind: 'error' });
    } finally {
      setRestoringId(null);
    }
  };

  const openPurge = (item: TrashItem) => {
    setPurgeItem(item);
    setPurgeStep(1);
    setPurgeToken('');
    setTyped('');
  };

  const beginPurge = async () => {
    if (!purgeItem) return;
    setPurging(true);
    try {
      const res = await trashApi.requestPurge(purgeItem.id);
      setPurgeToken(res.token);
      setPurgeStep(2);
    } catch (e: any) {
      notify({ title: 'تعذر بدء الحذف النهائي', body: e?.message || '', kind: 'error' });
    } finally {
      setPurging(false);
    }
  };

  const executePurge = async () => {
    if (!purgeItem) return;
    setPurging(true);
    try {
      await trashApi.executePurge(purgeItem.id, purgeToken, typed);
      notify({ title: 'تم الحذف النهائي', body: purgeItem.title_snapshot || purgeItem.entity_id, kind: 'success' });
      setPurgeItem(null);
      await load();
    } catch (e: any) {
      notify({ title: 'تعذر الحذف النهائي', body: e?.message || '', kind: 'error' });
    } finally {
      setPurging(false);
    }
  };

  const ghostBtn =
    'flex min-h-[44px] flex-1 items-center justify-center rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] text-[13.5px] font-bold';

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3 px-0.5">
        <span className="text-[13px] text-[var(--text-muted)]">
          المجموع: <bdi>{total}</bdi>
        </span>
      </div>
      <div className="mb-3">
        <ApSeg
          ariaLabel="تصفية بالنوع"
          value={type}
          onChange={(v) => { setPage(1); setType(v); }}
          options={[
            { value: 'all', label: 'الكل' },
            { value: 'conversation', label: TRASH_ENTITY_LABELS.conversation },
            { value: 'message', label: TRASH_ENTITY_LABELS.message },
            { value: 'contact', label: TRASH_ENTITY_LABELS.contact },
            { value: 'task', label: TRASH_ENTITY_LABELS.task },
          ]}
        />
      </div>
      <label className="mb-3 flex h-[42px] items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3">
        <Search className="h-[17px] w-[17px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <input
          value={search}
          onChange={(e) => { setPage(1); setSearch(e.target.value); }}
          placeholder="ابحث بالاسم أو الرقم"
          aria-label="بحث في سلة المحذوفات"
          className="min-w-0 flex-1 bg-transparent text-[14px] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
          type="search"
        />
      </label>

      {loading ? (
        <LoadNote />
      ) : error ? (
        <LoadNote error={error} />
      ) : items.length === 0 ? (
        <p className="px-1 py-6 text-center text-[13.5px] text-[var(--text-muted)]">سلة المحذوفات فارغة</p>
      ) : (
        items.map((it) => (
          <ReqCard key={it.id}>
            <div className="min-w-0">
              <b className="block truncate text-[14px] text-[var(--text-main)]">
                {TRASH_ENTITY_LABELS[it.entity_type]}: {it.title_snapshot || it.entity_id}
              </b>
              <span className="mt-0.5 block text-[12px] text-[var(--text-secondary)]">
                حُذف {relativeTime(it.deleted_at)} · بواسطة {it.deleted_by_name || '—'}
              </span>
            </div>
            <div className="mt-[11px] flex gap-2">
              <button
                type="button"
                onClick={() => void restore(it)}
                disabled={restoringId === it.id}
                className={`${ghostBtn} text-[var(--text-main)] disabled:opacity-50`}
              >
                {restoringId === it.id ? 'جارٍ الاسترجاع…' : 'استرجاع'}
              </button>
              <button
                type="button"
                onClick={() => openPurge(it)}
                className={`${ghostBtn} text-[var(--bad)]`}
              >
                حذف نهائي
              </button>
            </div>
          </ReqCard>
        ))
      )}

      {total > 20 && (
        <div className="mt-1 flex justify-end gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 text-[13px] font-semibold text-[var(--text-main)] disabled:opacity-50">السابق</button>
          <button type="button" disabled={page * 20 >= total} onClick={() => setPage(page + 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 text-[13px] font-semibold text-[var(--text-main)] disabled:opacity-50">التالي</button>
        </div>
      )}

      {/* حذف نهائي — خطوتان كما في التصميم ومكتب PurgeConfirm */}
      <MobileSheet
        open={!!purgeItem}
        onClose={() => setPurgeItem(null)}
        title={purgeStep === 1 ? 'حذف نهائي — الخطوة 1 من 2' : 'حذف نهائي — الخطوة 2 من 2'}
        ariaLabel="تأكيد الحذف النهائي"
      >
        {purgeItem && (
          <div className="px-4 pb-6" dir="rtl">
            {purgeStep === 1 ? (
              <>
                <p className="text-[13.5px] leading-[1.9] text-[var(--text-secondary)]">
                  سيُحذف «<b className="text-[var(--text-main)]">{purgeItem.title_snapshot || purgeItem.entity_id}</b>» نهائياً ولا يمكن التراجع. هذا الإجراء للمدير الأعلى ويُسجَّل في التدقيق.
                </p>
                <button
                  type="button"
                  onClick={() => void beginPurge()}
                  disabled={purging}
                  className="mt-4 flex min-h-[48px] w-full items-center justify-center rounded-[13px] bg-[var(--bad)] text-[14px] font-bold text-white disabled:opacity-50"
                >
                  {purging ? 'جارٍ التحضير…' : 'متابعة'}
                </button>
              </>
            ) : (
              <>
                <p className="text-[13.5px] leading-[1.9] text-[var(--text-secondary)]">
                  الخطوة 2 من 2: اكتب كلمة «{PURGE_TYPED_WORD}» للتأكيد النهائي
                </p>
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  aria-label={`اكتب كلمة ${PURGE_TYPED_WORD} للتأكيد`}
                  className="mt-3 min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[15px] text-[var(--text-main)]"
                />
                <button
                  type="button"
                  onClick={() => void executePurge()}
                  disabled={purging || typed.trim() !== PURGE_TYPED_WORD}
                  className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-[13px] bg-[var(--bad)] text-[14px] font-bold text-white disabled:opacity-50"
                >
                  {purging ? 'جارٍ الحذف…' : 'حذف نهائي'}
                </button>
              </>
            )}
          </div>
        )}
      </MobileSheet>
    </div>
  );
}

/* ───────────────────────── W-12.8: التدقيق ───────────────────────── */

function MobileAudit() {
  const [entries, setEntries] = useState<{ id: number; text: string; actor: string; at: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await auditApi.list({ page: 1, page_size: 20 });
        setEntries(
          (res.data || []).map((e) => ({
            id: e.id,
            text: auditActionLabel(e.action),
            actor: e.actor_name || 'النظام',
            at: e.at,
          }))
        );
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل سجل التدقيق');
      }
    })();
  }, []);

  if (!entries) return <LoadNote error={error} />;

  return (
    <div>
      {entries.length === 0 && <LoadNote error="لا توجد أحداث مسجلة" />}
      {entries.map((e) => (
        <div key={e.id} className="flex min-h-[52px] items-start gap-[11px] border-b border-[var(--border-subtle)] px-0.5 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold leading-[1.7] text-[var(--text-main)]">{e.text}</span>
            <span className="block text-[11.5px] text-[var(--text-muted)]">
              {e.actor} · {relativeTime(e.at)}
            </span>
          </span>
        </div>
      ))}
      <DeskNote>سجل التدقيق الكامل بفلاتر البحث يُدار من سطح المكتب</DeskNote>
    </div>
  );
}
