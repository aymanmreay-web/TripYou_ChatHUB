'use client';

/**
 * مركز الإعدادات (HUB-103، القسم 15-ج) — صفحة واحدة بأقسام جانبية:
 * عام (هوية الشركة عبر lib/hubDb نفسها — لا تخزين مكرر)، المظهر والثيمات
 * (رابط لمركز التحكم بالمظهر)، الخطوط والإرسال (رابط فقط)، التواقيع
 * (رابط فقط)، مساحتي والتحفيز، سلة المحذوفات، سجل التدقيق.
 * الأقسام الأخيرة للمدير الأعلى فقط في الواجهة، والفرض الحقيقي في الخادم.
 * التوفيق (المرحلة 11): هذا المركز هو سطح الإعدادات الوحيد؛ صفحة
 * /module/settings القديمة صارت إعادة توجيه إلى هنا، وقدرتها الوحيدة
 * الزائدة (رفع الشعار) نُقلت إلى قسم «عام» أعلاه.
 * ATT-1: بطاقة «زمن العمل» (المنطقة الافتراضية + عتبة الخمول) في «عام».
 */
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Building2, Image as ImageIcon, Palette, PenLine, Save, Send, Upload } from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { useApp } from '../../context/AppContext';
import { fetchCompany, saveCompany, uploadLogo, type CompanyRow } from '../../lib/hubDb';
import { SettingsNav, type SettingsSectionKey } from '../../components/settings/SettingsNav';
import { GamificationToggles } from '../../components/settings/GamificationToggles';
import { WorkTimeSettings } from '../../components/settings/WorkTimeSettings';
import { AuditTable } from '../../components/settings/AuditTable';
import { TrashTable } from '../../components/trash/TrashTable';
import { PurgeConfirm } from '../../components/trash/PurgeConfirm';
import { RetentionPolicyCard } from '../../components/trash/RetentionPolicy';
import { Segmented } from '../../components/ui';
import { trashApi } from '../../lib/trash/trashApi';
import {
  TRASH_ENTITY_LABELS,
  type TrashEntityType,
  type TrashItem,
} from '../../lib/trash/types';
import { toast } from '../../components/common/Toaster';

const EMPTY_COMPANY: CompanyRow = {
  company_name: '',
  platform_title: '',
  logo_url: null,
  support_email: '',
  support_phone: '',
};

function LinkCard({ href, title, desc, icon: Icon }: { href: string; title: string; desc: string; icon: any }) {
  return (
    <Link
      href={href}
      className="flex min-h-[44px] items-center gap-3 rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block">{title}</b>
        <small className="text-[var(--text-muted)]">{desc}</small>
      </span>
      <ArrowLeft className="h-4 w-4 text-[var(--text-muted)]" aria-hidden />
    </Link>
  );
}

export default function SettingsCentrePage() {
  const { user } = useApp();
  const isSuper = user?.role === 'super_admin';
  const [section, setSection] = useState<SettingsSectionKey>('general');

  // ── عام: هوية الشركة ──
  const [company, setCompany] = useState<CompanyRow>(EMPTY_COMPANY);
  const [companyLoading, setCompanyLoading] = useState(true);
  const [companyError, setCompanyError] = useState<string | null>(null);
  const [savingCompany, setSavingCompany] = useState(false);
  // شعار الشركة: كان يُدار من الصفحة القديمة /module/settings وحدها؛
  // نُقل هنا (المرحلة 11) حتى لا يفقد المركز الموحّد أي قدرة عند تقاعدها.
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
        setCompanyError(e?.message || 'تعذر تحميل بيانات الشركة');
      } finally {
        setCompanyLoading(false);
      }
    })();
  }, []);

  const saveCompanySettings = async () => {
    setSavingCompany(true);
    setCompanyError(null);
    try {
      let next = company;
      if (logoFile) {
        const logoUrl = await uploadLogo(logoFile);
        next = { ...company, logo_url: logoUrl };
      }
      await saveCompany(next);
      setCompany(next);
      setLogoFile(null);
      setLogoPreview(next.logo_url);
      // تحديث هوية القائمة الجانبية فوراً (السلوك نفسه من الصفحة القديمة)
      try {
        localStorage.setItem('hub_company_branding', JSON.stringify(next));
      } catch {
        // ignore
      }
      window.dispatchEvent(new Event('branding-updated'));
      toast({ title: 'تم حفظ إعدادات الشركة', kind: 'success' });
    } catch (e: any) {
      setCompanyError(e?.message || 'تعذر حفظ إعدادات الشركة');
    } finally {
      setSavingCompany(false);
    }
  };

  // ── سلة المحذوفات ──
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [trashTotal, setTrashTotal] = useState(0);
  const [trashPage, setTrashPage] = useState(1);
  const [trashType, setTrashType] = useState<string>('all');
  const [trashSearch, setTrashSearch] = useState('');
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [purgeItem, setPurgeItem] = useState<TrashItem | null>(null);

  const loadTrash = useCallback(async () => {
    if (!isSuper) return;
    setTrashLoading(true);
    setTrashError(null);
    try {
      const res = await trashApi.list({
        entity_type: trashType === 'all' ? undefined : (trashType as TrashEntityType),
        search: trashSearch.trim() || undefined,
        page: trashPage,
        page_size: 20,
      });
      setTrashItems(res.data);
      setTrashTotal(res.total);
    } catch (e: any) {
      setTrashError(e?.message || 'تعذر تحميل سلة المحذوفات');
      setTrashItems([]);
      setTrashTotal(0);
    } finally {
      setTrashLoading(false);
    }
  }, [isSuper, trashType, trashSearch, trashPage]);

  useEffect(() => {
    if (section === 'trash') loadTrash();
  }, [section, loadTrash]);

  const restore = async (item: TrashItem) => {
    setRestoringId(item.id);
    try {
      await trashApi.restore(item.id);
      toast({ title: 'تمت الاستعادة', body: item.title_snapshot || item.entity_id, kind: 'success' });
      await loadTrash();
    } catch (e: any) {
      toast({ title: 'تعذرت الاستعادة', body: e?.message || '', kind: 'error' });
    } finally {
      setRestoringId(null);
    }
  };

  const fieldCls =
    'min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]';

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-4 p-2 sm:p-4">
        <header>
          <h1 className="text-xl font-bold sm:text-2xl">مركز الإعدادات</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            كل إعدادات المنصة في مكان واحد. سلة المحذوفات وسجل التدقيق للمدير الأعلى فقط.
          </p>
        </header>

        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <SettingsNav value={section} onChange={setSection} isSuper={isSuper} />

          <div className="min-w-0 space-y-4">
            {section === 'general' && (
              <section aria-label="عام" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
                <h2 className="flex items-center gap-2 font-bold">
                  <Building2 className="h-5 w-5 text-[var(--accent)]" aria-hidden /> هوية ومعلومات الشركة
                </h2>
                {companyLoading ? (
                  <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
                ) : (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="flex items-center gap-4 sm:col-span-2">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--card-surface)]">
                        {logoPreview ? (
                          <img src={logoPreview} alt="شعار الشركة" className="h-full w-full object-contain p-2" />
                        ) : (
                          <ImageIcon className="h-8 w-8 text-[var(--text-muted)]" aria-hidden />
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <span className="block text-sm font-semibold">شعار الشركة</span>
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full bg-[var(--card-surface)] px-4 text-sm font-semibold text-[var(--text-main)]">
                            <Upload className="h-4 w-4" aria-hidden /> تغيير الشعار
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
                      <span className="text-sm font-semibold">اسم الشركة</span>
                      <input className={fieldCls} value={company.company_name} onChange={(e) => setCompany({ ...company, company_name: e.target.value })} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-semibold">اسم المنصة</span>
                      <input className={fieldCls} value={company.platform_title} onChange={(e) => setCompany({ ...company, platform_title: e.target.value })} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-semibold">بريد الدعم</span>
                      <input className={fieldCls} dir="ltr" type="email" value={company.support_email} onChange={(e) => setCompany({ ...company, support_email: e.target.value })} />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-semibold">هاتف الدعم</span>
                      <input className={fieldCls} dir="ltr" value={company.support_phone} onChange={(e) => setCompany({ ...company, support_phone: e.target.value })} />
                    </label>
                    {companyError && <p role="alert" className="text-sm text-[var(--bad)] sm:col-span-2">{companyError}</p>}
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={saveCompanySettings}
                        disabled={savingCompany}
                        className="flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent)] px-5 font-semibold text-white disabled:opacity-50"
                      >
                        <Save className="h-4 w-4" aria-hidden /> {savingCompany ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {section === 'general' && <WorkTimeSettings />}

            {section === 'appearance' && (
              <LinkCard
                href="/admin_appearance"
                title="المظهر والثيمات"
                desc="مركز التحكم بالمظهر: الثيمات السبعة × فاتح/داكن، الخطوط، الاستدارة والزجاج، وصلاحيات الموظفين"
                icon={Palette}
              />
            )}

            {section === 'lines' && (
              <LinkCard
                href="/module/lines"
                title="الخطوط والإرسال"
                desc="إدارة خطوط واتساب وحدود الإرسال وساعات الهدوء من صفحة الخطوط — لا إعدادات مكررة هنا"
                icon={Send}
              />
            )}

            {section === 'signatures' && (
              <LinkCard
                href="/module/signature"
                title="التواقيع"
                desc="سياسة التواقيع تُدار من وحدة التواقيع (HUB-102) — هذا القسم رابط فقط"
                icon={PenLine}
              />
            )}

            {section === 'gamification' && <GamificationToggles isSuper={isSuper} />}

            {section === 'trash' && isSuper && (
              <>
                <section aria-label="سلة المحذوفات" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-bold">سلة المحذوفات</h2>
                    <span className="text-sm text-[var(--text-muted)]">المجموع: {trashTotal}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Segmented
                      ariaLabel="تصفية بالنوع"
                      size="sm"
                      value={trashType}
                      onChange={(v) => { setTrashPage(1); setTrashType(v); }}
                      options={[
                        { value: 'all', label: 'الكل' },
                        { value: 'conversation', label: TRASH_ENTITY_LABELS.conversation },
                        { value: 'message', label: TRASH_ENTITY_LABELS.message },
                        { value: 'contact', label: TRASH_ENTITY_LABELS.contact },
                        { value: 'task', label: TRASH_ENTITY_LABELS.task },
                      ]}
                    />
                    <input
                      value={trashSearch}
                      onChange={(e) => { setTrashPage(1); setTrashSearch(e.target.value); }}
                      placeholder="ابحث بالاسم أو الرقم"
                      aria-label="بحث في سلة المحذوفات"
                      className="min-h-[44px] w-56 max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]"
                    />
                  </div>
                  <div className="mt-2">
                    <TrashTable
                      items={trashItems}
                      loading={trashLoading}
                      error={trashError}
                      onRestore={restore}
                      onPurge={setPurgeItem}
                      restoringId={restoringId}
                    />
                  </div>
                  {trashTotal > 20 && (
                    <div className="mt-3 flex justify-end gap-2">
                      <button type="button" disabled={trashPage <= 1} onClick={() => setTrashPage(trashPage - 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold disabled:opacity-50">السابق</button>
                      <button type="button" disabled={trashPage * 20 >= trashTotal} onClick={() => setTrashPage(trashPage + 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold disabled:opacity-50">التالي</button>
                    </div>
                  )}
                </section>
                <RetentionPolicyCard />
              </>
            )}

            {section === 'audit' && isSuper && <AuditTable />}
          </div>
        </div>
      </div>

      <PurgeConfirm
        item={purgeItem}
        onClose={() => setPurgeItem(null)}
        onPurged={() => loadTrash()}
      />
    </AppShell>
  );
}
