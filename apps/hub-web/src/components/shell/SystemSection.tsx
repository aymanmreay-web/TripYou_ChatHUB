'use client';

/**
 * قسم «النظام والهوية» بفروعه (الهيكلية 1.3): فصل فروع مركز
 * الإعدادات القديم إلى قائمة القسم — عام (هوية الشركة + زمن
 * العمل)، المظهر والثيمات، إعدادات التحفيز، ساعات الهدوء العامة،
 * التكاملات والربط (واجهة مصممة قيد التجهيز)، سلة المحذوفات.
 * المكونات القائمة مستضافة كما هي بلا إعادة كتابة؛ نموذج الهوية
 * وحده كان مضمّناً في صفحة المركز فنُقل هنا مع لقطة أولية وحارس
 * تغييرات ومؤشر هادئ وشريط حفظ لاصق على الجوال.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Building2, Image as ImageIcon, Plug, Save, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { fetchCompany, uploadLogo, type CompanyRow } from '../../lib/hubDb';
import { useUrlParam } from '../../lib/navigation/urlParams';
import { isSnapshotDirty, snapshotOf } from '../../lib/navigation/shell';
import { DirtyIndicator, useGuardedForm } from './ShellContext';
import { AppearancePanel } from '../settings/AppearancePanel';
import { GamificationToggles } from '../settings/GamificationToggles';
import { QuietHoursSettings } from '../settings/QuietHoursSettings';
import { WorkTimeSettings } from '../settings/WorkTimeSettings';
import { TrashTable } from '../trash/TrashTable';
import { PurgeConfirm } from '../trash/PurgeConfirm';
import { RetentionPolicyCard } from '../trash/RetentionPolicy';
import { Segmented } from '../ui';
import { trashApi } from '../../lib/trash/trashApi';
import {
  TRASH_ENTITY_LABELS,
  type TrashEntityType,
  type TrashItem,
} from '../../lib/trash/types';
import { toast } from '../common/Toaster';
import { notify } from '../overlay/notify';

const EMPTY_COMPANY: CompanyRow = {
  company_name: '',
  platform_title: '',
  logo_url: null,
  support_email: '',
  support_phone: '',
};

function CompanyIdentityForm() {
  const [company, setCompany] = useState<CompanyRow>(EMPTY_COMPANY);
  const [initial, setInitial] = useState<CompanyRow>(EMPTY_COMPANY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const stateRef = useRef({ company, initial, logoFile });
  stateRef.current = { company, initial, logoFile };

  useEffect(() => {
    (async () => {
      try {
        const data = await fetchCompany();
        if (data) {
          setCompany(data);
          setInitial(snapshotOf(data));
          setLogoPreview(data.logo_url);
        }
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل بيانات الشركة');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const dirty = isSnapshotDirty(initial, company) || logoFile !== null;

  const save = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    setError(null);
    try {
      let next = stateRef.current.company;
      if (stateRef.current.logoFile) {
        const logoUrl = await uploadLogo(stateRef.current.logoFile);
        next = { ...next, logo_url: logoUrl };
      }
      // الحفظ عبر الخادم (/api/settings/company) — مسار المتصفح
      // المباشر لا يملك تحديث hub.company_settings في RLS.
      const res = await fetch('/api/settings/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const savedJson = await res.json().catch(() => null);
      if (!res.ok) throw new Error(savedJson?.error || 'تعذّر حفظ إعدادات الشركة');
      if (savedJson?.data) next = savedJson.data as CompanyRow;
      setCompany(next);
      setInitial(snapshotOf(next));
      setLogoFile(null);
      setLogoPreview(next.logo_url);
      window.dispatchEvent(new Event('branding-updated'));
      toast({ title: 'تم حفظ إعدادات الشركة', kind: 'success' });
      return true;
    } catch (e: any) {
      setError(e?.message || 'تعذر حفظ إعدادات الشركة');
      notify({ title: 'تعذر حفظ إعدادات الشركة', body: e?.message || '', kind: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const discard = useCallback(() => {
    // استرجاع اللقطة الأولية كاملة — القيم والشعار معاً.
    setCompany(snapshotOf(stateRef.current.initial));
    setLogoFile(null);
    setLogoPreview(stateRef.current.initial.logo_url);
    setError(null);
  }, []);

  useGuardedForm({
    id: 'system-company-identity',
    isDirty: () =>
      isSnapshotDirty(stateRef.current.initial, stateRef.current.company) ||
      stateRef.current.logoFile !== null,
    save,
    discard,
  });

  const fieldCls =
    'min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]';

  return (
    <section aria-label="عام" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-bold">
        <Building2 className="h-5 w-5 text-[var(--accent)]" aria-hidden /> هوية ومعلومات الشركة
      </h2>
      {loading ? (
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
          {error && <p role="alert" className="text-sm text-[var(--bad)] sm:col-span-2">{error}</p>}
          {/* شريط حفظ لاصق على الجوال، وصفّ عادي على سطح المكتب */}
          <div className="sticky bottom-[64px] z-10 -mx-1 flex items-center gap-3 bg-[var(--card-bg)]/95 px-1 py-2 sm:col-span-2 lg:static lg:bg-transparent lg:py-0">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent)] px-5 font-semibold text-white disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden /> {saving ? 'جارٍ الحفظ…' : 'حفظ التعديلات'}
            </button>
            <DirtyIndicator dirty={dirty} />
          </div>
        </div>
      )}
    </section>
  );
}

function TrashBranch() {
  const { user } = useApp();
  const isSuper = user?.role === 'super_admin';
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
    if (!isSuper) return;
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
  }, [isSuper, type, search, page]);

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

  if (!isSuper) {
    return (
      <p className="rounded-3xl bg-[var(--card-bg)] p-4 text-sm text-[var(--text-muted)] shadow-sm">
        سلة المحذوفات للمدير الأعلى فقط.
      </p>
    );
  }

  return (
    <>
      <section aria-label="سلة المحذوفات" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">سلة المحذوفات</h2>
          <span className="text-sm text-[var(--text-muted)]">المجموع: {total}</span>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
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
            className="min-h-[44px] w-56 max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]"
          />
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-[var(--bad)]">{error}</p>}
        <div className="mt-2">
          <TrashTable items={items} loading={loading} error={error} onRestore={restore} onPurge={setPurgeItem} restoringId={restoringId} />
        </div>
        {total > 20 && (
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold disabled:opacity-50">السابق</button>
            <button type="button" disabled={page * 20 >= total} onClick={() => setPage(page + 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold disabled:opacity-50">التالي</button>
          </div>
        )}
      </section>
      <RetentionPolicyCard />
      <PurgeConfirm item={purgeItem} onClose={() => setPurgeItem(null)} onPurged={() => void load()} />
    </>
  );
}

/** فرع التكاملات والربط — واجهة مصممة (الجداول والمحرك مرحلة 3). */
function IntegrationsBranch() {
  const rows: [string, string][] = [
    ['Webhooks الصادرة', 'إشعار أنظمتك الخارجية بأحداث المنصة (محادثة جديدة، حجز مؤكد…) عبر رابط تختاره.'],
    ['مفاتيح API', 'مفاتيح وصول للأنظمة الخارجية بصلاحيات محددة وقابلة للإلغاء.'],
    ['ربط أنظمة الحجز', 'مزامنة الحجوزات والعملاء مع نظام الحجز الذي تستخدمه شركتك.'],
  ];
  return (
    <section aria-label="التكاملات والربط" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-bold">
        <Plug className="h-5 w-5 text-[var(--accent)]" aria-hidden /> التكاملات والربط
      </h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        هذا الفرع قيد التجهيز — واجهته مصممة ومحجوز مكانه في الهيكلية، ويُفعَّل مع جداوله في مرحلة الوحدات الجديدة.
      </p>
      <div className="mt-4 divide-y divide-[var(--border-subtle)]">
        {rows.map(([title, desc]) => (
          <div key={title} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <strong className="block text-sm font-bold text-[var(--text-main)]">{title}</strong>
              <small className="mt-0.5 block text-xs font-medium text-[var(--text-muted)]">{desc}</small>
            </div>
            <span className="flex-none text-xs font-semibold text-[var(--text-muted)]">قيد التجهيز</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SystemSection() {
  const { user } = useApp();
  const isSuper = user?.role === 'super_admin';
  const branch = useUrlParam('branch') || 'general';

  return (
    <div className="space-y-4">
      {branch === 'general' && (
        <>
          <CompanyIdentityForm />
          <WorkTimeSettings />
        </>
      )}
      {branch === 'appearance' && <AppearancePanel />}
      {branch === 'gamify' && <GamificationToggles isSuper={isSuper} />}
      {branch === 'quiet' &&
        (isSuper ? (
          <QuietHoursSettings />
        ) : (
          <p className="rounded-3xl bg-[var(--card-bg)] p-4 text-sm text-[var(--text-muted)] shadow-sm">
            ساعات الهدوء العامة للمدير الأعلى فقط.
          </p>
        ))}
      {branch === 'integrations' && <IntegrationsBranch />}
      {branch === 'trash' && <TrashBranch />}
    </div>
  );
}
