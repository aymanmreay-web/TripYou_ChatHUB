'use client';

/**
 * قائمة القسم (الغوص Drill-down — الهيكلية 1.3): دخول أي قسم في
 * المظلة أو الإعدادات الشخصية يستبدل القائمة الرئيسية نفسها بهذه
 * القائمة — قائمة جانبية واحدة دائماً، لا اثنتان جنباً إلى جنب
 * (هذا ما يقتل عيب fix6: شريط الصناديق + عمود الإعدادات + الشريط).
 * البنية من اللوحة: عودة إلى المظلة باسمها حسب الدور، كتلة هوية
 * القسم، فروع القسم، قائمة سريعة حيث في اللوحة واحدة (الصناديق
 * بنقاط ألوانها، خطوط واتس، الموظفون)، بطاقة ملخص بأرقام حقيقية
 * فقط، وتذييل المستخدم. سطح المكتب فقط؛ الجوال له شاشة قسم برأس
 * عودة وشرائح فروع (SectionPage).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useShell } from './ShellContext';
import { SectionIcon } from './sectionIcons';
import { fetchLiveLineStates, resolveSidebarLineStatus, type LiveLineState } from './liveLineStates';
import {
  sectionBranches,
  sectionName,
  sectionSum,
  umbrellaHomeHref,
  type SectionMeta,
} from '../../lib/navigation/shell';
import { setUrlParams, useUrlParam } from '../../lib/navigation/urlParams';
import {
  INBOXES_UPDATED_EVENT,
  fetchInboxesAdmin,
  fetchStaffOptions,
  type InboxAdminItem,
  type StaffOption,
} from '../settings/inboxes/inboxAdminShared';

export function SectionSidebar({ section }: { section: SectionMeta }) {
  const { user, accessibleModules, lines } = useApp();
  const { perspective, umbrella, guardNavigate, guardLeave } = useShell();
  const branchParam = useUrlParam('branch');
  const tabParam = useUrlParam('tab');
  const inboxParam = useUrlParam('inbox');

  const catalogTitle = accessibleModules.find((m) => m.key === section.key)?.title_ar;
  const name = sectionName(section, perspective, catalogTitle);
  const branches = sectionBranches(section, perspective);

  // الفرع النشط: الصناديق تعيش فروعها في ?tab= (تبويباتها الثلاثة
  // المعتمدة)، وبقية الأقسام في ?branch=.
  const activeBranch =
    section.key === 'inboxes'
      ? tabParam === 'general'
        ? 'general'
        : tabParam === 'custom'
          ? 'custom'
          : 'cards'
      : branches.some((b) => b.key === branchParam)
        ? (branchParam as string)
        : branches[0]?.key;

  const [inboxes, setInboxes] = useState<InboxAdminItem[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [liveLineStates, setLiveLineStates] = useState<Record<string, LiveLineState>>({});

  const loadQuick = useCallback(async () => {
    try {
      if (section.quick === 'inboxes') {
        const [ibs, st] = await Promise.all([
          fetchInboxesAdmin(),
          fetchStaffOptions().catch(() => [] as StaffOption[]),
        ]);
        setInboxes(ibs);
        setStaff(st);
      } else if (section.quick === 'staff') {
        setStaff(await fetchStaffOptions().catch(() => [] as StaffOption[]));
      } else if (section.quick === 'lines') {
        setLiveLineStates(await fetchLiveLineStates());
      }
    } catch { /* تبقى القائمة السريعة على آخر حالة معروفة */ }
  }, [section.quick]);

  useEffect(() => {
    void loadQuick();
    window.addEventListener(INBOXES_UPDATED_EVENT, loadQuick);
    return () => window.removeEventListener(INBOXES_UPDATED_EVENT, loadQuick);
  }, [loadQuick]);

  const switchBranch = async (key: string) => {
    if (key === activeBranch) return;
    if (!(await guardLeave())) return;
    if (section.key === 'inboxes') {
      setUrlParams({ tab: key === 'cards' ? null : key });
    } else {
      setUrlParams({ branch: key === branches[0]?.key ? null : key });
    }
  };

  const linkedLines = new Set(inboxes.flatMap((ib) => ib.line_ids || [])).size;
  const withoutSupervisor = inboxes.filter((ib) => !ib.supervisor_id).length;
  const userInitial = (user?.full_name || '؟').trim().charAt(0);

  const summaryRows: [string, string][] =
    section.key === 'inboxes' && inboxes.length > 0
      ? [['الصناديق', String(inboxes.length)], ['خطوط مرتبطة', String(linkedLines)], ['صناديق بلا مشرف', String(withoutSupervisor)]]
      : section.key === 'channels' && lines.length > 0
        ? [['خطوط واتس', String(lines.length)], ['متصلة الآن', String(lines.filter((l) => resolveSidebarLineStatus(l, liveLineStates) === 'online').length)]]
        : section.key === 'staff' && staff.length > 0
          ? [['الموظفون', String(staff.length)]]
          : [];

  return (
    <aside
      aria-label={name}
      data-section-sidebar={section.key}
      className="fixed top-0 bottom-0 right-0 z-40 hidden w-[280px] flex-col border-l border-[var(--border-subtle)] bg-[var(--card-bg)] lg:flex"
      dir="rtl"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 pb-3.5 pt-[18px]">
        {/* العودة إلى المظلة — باسمها حسب الدور، وبمرور حارس التغييرات */}
        <button
          type="button"
          onClick={() => void guardNavigate(umbrellaHomeHref(perspective))}
          className="mb-3.5 flex min-h-[38px] items-center gap-2.5 rounded-[9px] px-2.5 py-1.5 text-[13px] font-bold text-[var(--text-muted)] transition-colors hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]"
        >
          <span className="grid h-6 w-6 flex-none place-items-center rounded-[7px] border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-muted)]">
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </span>
          عودة إلى {umbrella}
        </button>

        {/* كتلة هوية القسم */}
        <div className="mb-3.5 flex items-center gap-3 border-b border-[var(--border-subtle)] px-1.5 pb-4 pt-0.5">
          <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[var(--accent)] text-white shadow-md">
            <SectionIcon sectionKey={section.key} className="h-[25px] w-[25px]" />
          </span>
          <span className="min-w-0">
            <strong className="block truncate text-[16.5px] font-extrabold leading-[1.4] text-[var(--text-main)]">
              {name}
            </strong>
            <small className="block text-xs font-semibold leading-[1.5] text-[var(--text-muted)]">
              {section.key === 'inboxes' && inboxes.length > 0
                ? `${inboxes.length} صناديق · ${staff.length} موظفين`
                : sectionSum(section, perspective)}
            </small>
          </span>
        </div>

        {/* فروع القسم */}
        <nav aria-label={`فروع ${name}`} className="flex flex-col gap-[3px]">
          {branches.map((b) => {
            const active = b.key === activeBranch;
            return (
              <button
                key={b.key}
                type="button"
                onClick={() => void switchBranch(b.key)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-11 items-center gap-[11px] whitespace-nowrap rounded-[10px] px-3 text-[13.5px] transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft)] font-extrabold text-[var(--accent)]'
                    : 'font-semibold text-[var(--text-muted)] hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]'
                }`}
              >
                {active && (
                  <span className="absolute inset-y-1/2 start-0 h-[22px] w-[3.5px] -translate-y-1/2 rounded-full bg-[var(--accent)]" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate text-start">{b.label}</span>
                {section.key === 'inboxes' && b.key === 'cards' && inboxes.length > 0 && (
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

        {/* القائمة السريعة: الصناديق بنقاط ألوانها */}
        {section.quick === 'inboxes' && inboxes.length > 0 && (
          <>
            <div className="px-2.5 pb-[7px] pt-[18px] text-[11.5px] font-extrabold text-[var(--text-muted)]">الصناديق</div>
            <div className="flex flex-col gap-0.5">
              {inboxes.map((ib) => {
                const selected = activeBranch === 'custom' && inboxParam === ib.id;
                return (
                  <button
                    key={ib.id}
                    type="button"
                    onClick={async () => {
                      if (await guardLeave()) setUrlParams({ tab: 'custom', inbox: ib.id });
                    }}
                    className={`flex min-h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] transition-colors ${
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
          </>
        )}

        {/* القائمة السريعة: خطوط واتس */}
        {section.quick === 'lines' && lines.length > 0 && (
          <>
            <div className="px-2.5 pb-[7px] pt-[18px] text-[11.5px] font-extrabold text-[var(--text-muted)]">خطوط واتس</div>
            <div className="flex flex-col gap-0.5">
              {lines.map((l) => {
                const st = resolveSidebarLineStatus(l, liveLineStates);
                return (
                <button key={l.id} type="button" onClick={() => void switchBranch('whatsapp')} className="flex min-h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]">
                  <span className="h-[9px] w-[9px] flex-none rounded-full" style={{ background: st === 'online' ? 'var(--ok,#34a853)' : st === 'warning' ? 'var(--ds-warning,#f59e0b)' : 'var(--text-muted)' }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-start">{l.title_ar}</span>
                  <bdi dir="ltr" className="flex-none text-[11px] text-[var(--text-muted)]">{l.phone_masked}</bdi>
                </button>
                );
              })}
            </div>
          </>
        )}

        {/* القائمة السريعة: الموظفون */}
        {section.quick === 'staff' && staff.length > 0 && (
          <>
            <div className="px-2.5 pb-[7px] pt-[18px] text-[11.5px] font-extrabold text-[var(--text-muted)]">الموظفون</div>
            <div className="flex flex-col gap-0.5">
              {staff.slice(0, 12).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void switchBranch('staff')}
                  className="flex min-h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--card-surface)] hover:text-[var(--text-main)]"
                >
                  <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[var(--card-surface)] text-[11px] font-extrabold text-[var(--text-main)]" aria-hidden>
                    {(s.full_name || '؟').trim().charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-start">{s.full_name}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {/* بطاقة الملخص — أرقام حقيقية فقط، وتختفي بلا بيانات */}
        {summaryRows.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3.5 shadow-sm">
            <div className="mb-[7px] text-xs font-extrabold text-[var(--text-muted)]">ملخص {name}</div>
            {summaryRows.map(([label, value]) => (
              <div key={label} className="flex items-center gap-2 py-[2.5px] text-[12.5px] font-semibold text-[var(--text-muted)]">
                <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--accent)]" aria-hidden />
                <span>
                  {label}: <b className="font-extrabold text-[var(--text-main)]">{value}</b>
                </span>
              </div>
            ))}
          </div>
        )}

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
