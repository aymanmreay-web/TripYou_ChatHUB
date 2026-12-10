'use client';

/**
 * الشريط الجانبي المتحول «إدارة الصناديق» (إعادة هيكلة إدارة الصناديق،
 * المرحلة 2 — اللوحة المعتمدة lwh-d-hykl-dr-lsndyq): عندما يكون المستخدم
 * على /settings وقسم الصناديق مفتوح (سطح المكتب فقط، lg+) يحلّ هذا الشريط
 * محلّ شريط الأيقونات: كتلة هوية برمز الصناديق الموحّد، صف «العودة إلى
 * الإعدادات»، ثلاثة صفوف تبويب (44px) تبدّل ?tab= في العنوان، قائمة
 * صناديق سريعة (نقطة لون + اسم فقط) تنقل إلى التبويب المخصص على الصندوق،
 * بطاقة «ملخص الصناديق»، وتذييل المستخدم الحالي.
 * التبويب المختار يعيش في ?tab= (و?inbox= للصندوق) ويقرأه قسم الصناديق
 * في صفحة الإعدادات عبر lib/navigation/urlParams نفسه.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Settings, SlidersHorizontal } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { setUrlParams, useUrlParam } from '../../lib/navigation/urlParams';
import { InboxIcon } from '../settings/inboxes/InboxIcon';
import {
  INBOXES_UPDATED_EVENT,
  fetchInboxesAdmin,
  fetchStaffOptions,
  type InboxAdminItem,
} from '../settings/inboxes/inboxAdminShared';

type InboxMgmtTab = 'inboxes' | 'general' | 'custom';

const TABS: { key: InboxMgmtTab; label: string; icon: React.ReactNode }[] = [
  { key: 'inboxes', label: 'الصناديق', icon: <InboxIcon className="h-[19px] w-[19px]" /> },
  { key: 'general', label: 'إعدادات عامة', icon: <Settings className="h-[19px] w-[19px]" aria-hidden /> },
  { key: 'custom', label: 'إعدادات مخصصة للصناديق', icon: <SlidersHorizontal className="h-[19px] w-[19px]" aria-hidden /> },
];

export function InboxMgmtSidebar() {
  const { user } = useApp();
  const tabParam = useUrlParam('tab');
  const inboxParam = useUrlParam('inbox');
  const tab: InboxMgmtTab = tabParam === 'general' || tabParam === 'custom' ? tabParam : 'inboxes';

  const [inboxes, setInboxes] = useState<InboxAdminItem[]>([]);
  const [staffCount, setStaffCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const [ibs, staff] = await Promise.all([
        fetchInboxesAdmin(),
        fetchStaffOptions().catch(() => []),
      ]);
      setInboxes(ibs);
      setStaffCount(staff.length);
    } catch { /* يبقى الملخص على آخر حالة معروفة */ }
  }, []);

  useEffect(() => {
    void load();
    window.addEventListener(INBOXES_UPDATED_EVENT, load);
    return () => window.removeEventListener(INBOXES_UPDATED_EVENT, load);
  }, [load]);

  const linkedLines = new Set(inboxes.flatMap((ib) => ib.line_ids || [])).size;
  const withoutSupervisor = inboxes.filter((ib) => !ib.supervisor_id).length;
  const userInitial = (user?.full_name || '؟').trim().charAt(0);

  return (
    <aside
      aria-label="إدارة الصناديق"
      className="fixed top-0 bottom-0 right-0 z-40 hidden w-[280px] flex-col border-l border-[var(--border-subtle)] bg-[var(--card-bg)] lg:flex"
      dir="rtl"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 pb-3.5 pt-[18px]">
        {/* العودة إلى الإعدادات — تنقّل كامل حتى يقرأ مركز الإعدادات القسم من جديد */}
        <a
          href="/settings?section=general"
          className="mb-3.5 flex min-h-[38px] items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-[13px] font-bold text-[var(--text-muted)] transition-colors hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]"
        >
          <span className="grid h-6 w-6 flex-none place-items-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-muted)]">
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
          العودة إلى الإعدادات
        </a>

        {/* كتلة الهوية */}
        <div className="mb-3.5 flex items-center gap-3 border-b border-[var(--border-subtle)] px-1.5 pb-4 pt-0.5">
          <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[var(--accent)] text-white shadow-md">
            <InboxIcon className="h-[25px] w-[25px]" />
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-[16.5px] font-extrabold leading-[1.4] text-[var(--text-main)]">إدارة الصناديق</strong>
            <small className="block text-xs font-semibold leading-[1.5] text-[var(--text-muted)]">
              {inboxes.length} صناديق · {staffCount} موظفين
            </small>
          </span>
        </div>

        {/* صفوف التبويبات */}
        <nav aria-label="أقسام إدارة الصناديق" className="flex flex-col gap-[3px]">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setUrlParams({ tab: t.key === 'inboxes' ? null : t.key })}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-11 items-center gap-[11px] whitespace-nowrap rounded-[10px] px-3 text-[13.5px] transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] font-extrabold text-[var(--accent)]'
                    : 'font-semibold text-[var(--text-muted)] hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]'
                }`}
              >
                {active && (
                  <span className="absolute inset-y-1/2 start-0 h-[22px] w-[3.5px] -translate-y-1/2 rounded-full bg-[var(--accent)]" aria-hidden />
                )}
                <span
                  className={`grid h-[30px] w-[30px] flex-none place-items-center rounded-lg ${
                    active ? 'bg-[var(--card-bg)] text-[var(--accent)] shadow-sm' : 'text-[var(--text-muted)]'
                  }`}
                >
                  {t.icon}
                </span>
                <span className="min-w-0 flex-1 truncate text-start">{t.label}</span>
                {t.key === 'inboxes' && (
                  <span
                    className={`grid h-[22px] min-w-6 flex-none place-items-center rounded-full border px-[7px] text-[11.5px] font-extrabold leading-none ${
                      active
                        ? 'border-transparent bg-[var(--accent)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-muted)]'
                    }`}
                  >
                    {inboxes.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* قائمة الصناديق السريعة */}
        <div className="px-2.5 pb-[7px] pt-[18px] text-[11.5px] font-extrabold text-[var(--text-muted)]">الصناديق</div>
        <div className="flex flex-col gap-0.5">
          {inboxes.map((ib) => {
            const selected = tab === 'custom' && inboxParam === ib.id;
            return (
              <button
                key={ib.id}
                type="button"
                onClick={() => setUrlParams({ tab: 'custom', inbox: ib.id })}
                className={`flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-colors ${
                  selected
                    ? 'bg-[var(--card-surface)] font-extrabold text-[var(--accent)]'
                    : 'font-semibold text-[var(--text-muted)] hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]'
                }`}
              >
                <span className="h-[9px] w-[9px] flex-none rounded-full" style={{ background: ib.color_hex }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-start">{ib.name_ar}</span>
              </button>
            );
          })}
        </div>

        {/* ملخص الصناديق */}
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3.5 shadow-sm">
          <div className="mb-[7px] text-xs font-extrabold text-[var(--text-muted)]">ملخص الصناديق</div>
          <div className="flex items-center gap-2 py-[2.5px] text-[12.5px] font-semibold text-[var(--text-muted)]">
            <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent)]" aria-hidden />
            <span><b className="font-extrabold text-[var(--text-main)]">{inboxes.length}</b> صناديق</span>
          </div>
          <div className="flex items-center gap-2 py-[2.5px] text-[12.5px] font-semibold text-[var(--text-muted)]">
            <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent)]" aria-hidden />
            <span><b className="font-extrabold text-[var(--text-main)]">{linkedLines}</b> خطوط مرتبطة</span>
          </div>
          <div className="flex items-center gap-2 py-[2.5px] text-[12.5px] font-semibold text-[var(--text-muted)]">
            <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent)]" aria-hidden />
            <span><b className="font-extrabold text-[var(--text-main)]">{withoutSupervisor}</b> صناديق بلا مشرف</span>
          </div>
        </div>

        {/* تذييل المستخدم الحالي */}
        <div className="mt-auto pt-3.5">
          <div className="flex items-center gap-2.5 border-t border-[var(--border-subtle)] px-1.5 pb-0.5 pt-[13px]">
            <span className="grid h-[38px] w-[38px] flex-none place-items-center rounded-full bg-[var(--accent)] text-[13px] font-extrabold text-white" aria-hidden>
              {userInitial}
            </span>
            <span className="min-w-0">
              <strong className="block truncate text-[13.5px] font-extrabold leading-[1.4] text-[var(--text-main)]">{user?.full_name || ''}</strong>
              <small className="block truncate text-[11.5px] font-semibold leading-[1.5] text-[var(--text-muted)]">{user?.role_title_ar || ''}</small>
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
