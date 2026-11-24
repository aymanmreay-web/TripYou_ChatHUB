'use client';

/**
 * مركز إعدادات الجوال (W-27 + أقسامه التسعة W-27.1–27.9، ويشمل
 * W-15 الخطوط وW-16 المظهر وW-22 التواقيع — أقسام المركز نفسها):
 * فهرس أقسام (visibleSettingsSections بحسب الدور) يدفع إلى شاشة
 * القسم، وكل قسم يركّب لوحات سطح المكتب نفسها حرفياً (AppearancePanel
 * / LinesPanel / SignaturePolicyPanel / InboxPoliciesPanel /
 * GamificationToggles / CsatTemplates / AuditTable). قسما «عام»
 * و«سلة المحذوفات» inline في صفحة المكتب — هنا يُبنيان فوق نفس
 * المسارات والمساعدات (fetchCompany/uploadLogo + POST
 * /api/settings/company + trashApi + TrashTable/RetentionPolicyCard/
 * PurgeConfirm). الروابط العميقة ?section= محترمة كما في المكتب.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2, Palette, PenLine, Send, Sparkles, Star, Trash2, ScrollText, Inbox,
  ChevronLeft, Upload, Image as ImageIcon, Save,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { fetchCompany, uploadLogo, type CompanyRow } from '../../lib/hubDb';
import {
  SETTINGS_SECTIONS_META,
  visibleSettingsSections,
  type SettingsSectionKey,
} from '../../lib/settings/centre';
import { AppearancePanel } from '../settings/AppearancePanel';
import { LinesPanel } from '../settings/LinesPanel';
import { CampaignProtectionSettings } from '../settings/CampaignProtectionSettings';
import { InboxPoliciesPanel } from '../settings/InboxPoliciesPanel';
import { SignaturePolicyPanel } from '../signatures/SignaturePolicyPanel';
import { GamificationToggles } from '../settings/GamificationToggles';
import { CsatTemplates } from '../settings/CsatTemplates';
import { WorkTimeSettings } from '../settings/WorkTimeSettings';
import { AuditTable } from '../settings/AuditTable';
import { TrashTable } from '../trash/TrashTable';
import { PurgeConfirm } from '../trash/PurgeConfirm';
import { RetentionPolicyCard } from '../trash/RetentionPolicy';
import { Segmented } from '../ui/Segmented';
import { trashApi } from '../../lib/trash/trashApi';
import { TRASH_ENTITY_LABELS, type TrashEntityType, type TrashItem } from '../../lib/trash/types';
import { toast } from '../common/Toaster';
import { MobileScreen } from './MobileScreen';

const SECTION_ICONS: Record<SettingsSectionKey, any> = {
  general: Building2,
  appearance: Palette,
  lines: Send,
  inboxes: Inbox,
  signatures: PenLine,
  gamification: Sparkles,
  csat: Star,
  trash: Trash2,
  audit: ScrollText,
};

const SECTION_HINTS: Partial<Record<SettingsSectionKey, string>> = {
  general: 'هوية الشركة وأوقات العمل',
  appearance: 'الثيمات ومظهر شاشة المحادثات',
  lines: 'خطوط واتساب والتشخيص وحماية الحملات',
  inboxes: 'سياسات الإسناد والفتح التلقائي والرؤية والتعلم',
  signatures: 'سياسة التواقيع وصلاحيات التحرير',
  gamification: 'مفاتيح بطاقات «مساحتي»',
  csat: 'قوالب تقييم رضا العملاء',
  trash: 'استرجاع أو حذف نهائي — للمدير الأعلى',
  audit: 'أثر كل إجراء في النظام — للمدير الأعلى',
};

export function MobileSettings() {
  const { user } = useApp();
  const isSuper = user?.role === 'super_admin';
  const [section, setSection] = useState<SettingsSectionKey | null>(null);

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('section');
      const meta = SETTINGS_SECTIONS_META.find((s) => s.key === q);
      if (meta && (!meta.superOnly || isSuper)) setSection(meta.key);
    } catch { /* يبقى الفهرس */ }
  }, [isSuper]);

  const openSection = (key: SettingsSectionKey) => {
    setSection(key);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('section', key);
      window.history.replaceState(null, '', url.toString());
    } catch { /* لا شيء */ }
  };

  if (section) {
    const meta = SETTINGS_SECTIONS_META.find((s) => s.key === section);
    return (
      <MobileScreen title={meta?.label || 'الإعدادات'} subtitle="مركز الإعدادات" onBack={() => setSection(null)}>
        <div className="min-w-0 space-y-4 px-3 pt-3 [&>*]:min-w-0">
          {section === 'general' && (
            <>
              <MobileGeneralSettings />
              <WorkTimeSettings />
            </>
          )}
          {section === 'appearance' && <AppearancePanel />}
          {section === 'lines' && (
            <>
              <LinesPanel />
              <CampaignProtectionSettings />
            </>
          )}
          {section === 'inboxes' && <InboxPoliciesPanel isSuper={isSuper} />}
          {section === 'signatures' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                سياسة التواقيع — الإلزام والسماحات والأدوار والاستثناءات.
              </p>
              <SignaturePolicyPanel />
            </div>
          )}
          {section === 'gamification' && <GamificationToggles isSuper={isSuper} />}
          {section === 'csat' && <CsatTemplates />}
          {section === 'trash' && isSuper && <MobileTrash />}
          {section === 'audit' && isSuper && <AuditTable />}
        </div>
      </MobileScreen>
    );
  }

  const sections = visibleSettingsSections(isSuper);
  return (
    <MobileScreen title="الإعدادات" subtitle="كل إعدادات المنصة في مكان واحد">
      <div className="space-y-2 px-3 pt-3" dir="rtl">
        {sections.map((s) => {
          const Icon = SECTION_ICONS[s.key];
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => openSection(s.key)}
              className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-4 text-right"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/10 text-[var(--accent)]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-[var(--text-main)]">{s.label}</span>
                {SECTION_HINTS[s.key] && (
                  <span className="mt-0.5 block truncate text-[12px] text-[var(--text-muted)]">{SECTION_HINTS[s.key]}</span>
                )}
              </span>
              <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            </button>
          );
        })}
        <p className="px-1 pt-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
          سلة المحذوفات وسجل التدقيق للمدير الأعلى فقط.
        </p>
      </div>
    </MobileScreen>
  );
}

/* ─── W-27.1: عام — هوية الشركة (نفس مسار حفظ سطح المكتب) ─── */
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
      toast({ title: 'تم حفظ إعدادات الشركة', kind: 'success' });
    } catch (e: any) {
      setError(e?.message || 'تعذر حفظ إعدادات الشركة');
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[15px] text-[var(--text-main)]';

  return (
    <section aria-label="عام" className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
      <h2 className="flex items-center gap-2 text-[15px] font-bold text-[var(--text-main)]">
        <Building2 className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
        هوية ومعلومات الشركة
      </h2>
      {loading ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--card-surface)]">
              {logoPreview ? (
                <img src={logoPreview} alt="شعار الشركة" className="h-full w-full object-contain p-2" />
              ) : (
                <ImageIcon className="h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-[var(--text-main)]">شعار الشركة</span>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[var(--card-surface)] px-4 text-sm font-semibold text-[var(--text-main)]">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  تغيير الشعار
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setLogoFile(f);
                        setLogoPreview(URL.createObjectURL(f));
                      }
                    }}
                  />
                </label>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoFile(null);
                      setLogoPreview(null);
                      setCompany({ ...company, logo_url: null });
                    }}
                    className="min-h-[44px] text-sm font-semibold text-[var(--bad)]"
                  >
                    إزالة الشعار
                  </button>
                )}
              </div>
            </div>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-[var(--text-main)]">اسم الشركة</span>
            <input className={fieldCls} value={company.company_name} onChange={(e) => setCompany({ ...company, company_name: e.target.value })} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-[var(--text-main)]">اسم المنصة</span>
            <input className={fieldCls} value={company.platform_title} onChange={(e) => setCompany({ ...company, platform_title: e.target.value })} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-[var(--text-main)]">بريد الدعم</span>
            <input className={fieldCls} dir="ltr" type="email" value={company.support_email} onChange={(e) => setCompany({ ...company, support_email: e.target.value })} />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-[var(--text-main)]">هاتف الدعم</span>
            <input className={fieldCls} dir="ltr" value={company.support_phone} onChange={(e) => setCompany({ ...company, support_phone: e.target.value })} />
          </label>
          {error && <p role="alert" className="text-sm text-[var(--bad)]">{error}</p>}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--accent)] px-5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
          </button>
        </div>
      )}
    </section>
  );
}

/* ─── W-27.8: سلة المحذوفات — نفس trashApi ومكوّنات سطح المكتب ─── */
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
      toast({ title: 'تمت الاستعادة', body: item.title_snapshot || item.entity_id, kind: 'success' });
      await load();
    } catch (e: any) {
      toast({ title: 'تعذرت الاستعادة', body: e?.message || '', kind: 'error' });
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <>
      <section aria-label="سلة المحذوفات" className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-bold text-[var(--text-main)]">سلة المحذوفات</h2>
          <span className="text-sm text-[var(--text-muted)]">المجموع: {total}</span>
        </div>
        <div className="mt-3 space-y-3">
          <Segmented
            ariaLabel="تصفية بالنوع"
            size="sm"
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
          <input
            value={search}
            onChange={(e) => { setPage(1); setSearch(e.target.value); }}
            placeholder="ابحث بالاسم أو الرقم"
            aria-label="بحث في سلة المحذوفات"
            className="min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[15px] text-[var(--text-main)]"
          />
        </div>
        <div className="mt-2 min-w-0">
          <TrashTable items={items} loading={loading} error={error} onRestore={restore} onPurge={setPurgeItem} restoringId={restoringId} />
        </div>
        {total > 20 && (
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)] disabled:opacity-50">السابق</button>
            <button type="button" disabled={page * 20 >= total} onClick={() => setPage(page + 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)] disabled:opacity-50">التالي</button>
          </div>
        )}
      </section>
      <RetentionPolicyCard />
      <PurgeConfirm item={purgeItem} onClose={() => setPurgeItem(null)} onPurged={() => void load()} />
    </>
  );
}
