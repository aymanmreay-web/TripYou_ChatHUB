'use client';

/**
 * رأس شاشة القسم على الجوال (الهيكلية 1.3): شاشة القسم تحلّ محلّ
 * فهرس المظلة — زر عودة إلى بيت المظلة باسمها حسب الدور، عنوان
 * القسم، وشرائح فروع قابلة للتمرير أفقياً بتدرّج حافة (بلا تمرير
 * أفقي للصفحة وبلا كلمات مقصوصة). تبديل الفرع والعودة يمرّان
 * بحارس التغييرات غير المحفوظة.
 */
import React from 'react';
import { ArrowRight } from 'lucide-react';
import { RAW_MODULES } from '../../lib/mock-data';
import { useShell } from '../shell/ShellContext';
import {
  SECTION_BY_KEY,
  sectionBranches,
  sectionName,
  umbrellaHomeHref,
} from '../../lib/navigation/shell';
import { setUrlParams, useUrlParam } from '../../lib/navigation/urlParams';

export function MobileSectionHeader({ moduleKey }: { moduleKey: string }) {
  const { perspective, umbrella, guardNavigate, guardLeave } = useShell();
  const branchParam = useUrlParam('branch');
  const tabParam = useUrlParam('tab');
  const meta = SECTION_BY_KEY[moduleKey];
  if (!meta) return null;
  const catalogTitle = RAW_MODULES.find((m) => m.key === moduleKey)?.title_ar;
  const name = sectionName(meta, perspective, catalogTitle);
  const branches = sectionBranches(meta, perspective);
  const activeBranch =
    meta.key === 'inboxes'
      ? tabParam === 'general'
        ? 'general'
        : tabParam === 'custom'
          ? 'custom'
          : 'cards'
      : branches.some((b) => b.key === branchParam)
        ? (branchParam as string)
        : branches[0]?.key;

  const switchBranch = async (key: string) => {
    if (key === activeBranch) return;
    if (!(await guardLeave())) return;
    if (meta.key === 'inboxes') {
      setUrlParams({ tab: key === 'cards' ? null : key });
    } else {
      setUrlParams({ branch: key === branches[0]?.key ? null : key });
    }
  };

  return (
    <div className="lg:hidden" dir="rtl">
      <div className="flex items-center gap-2 px-1 pb-2">
        <button
          type="button"
          onClick={() => void guardNavigate(umbrellaHomeHref(perspective))}
          aria-label={`عودة إلى ${umbrella}`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-main)]"
        >
          <ArrowRight className="h-5 w-5" aria-hidden />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-extrabold text-[var(--text-main)]">{name}</h1>
          <p className="truncate text-xs font-medium text-[var(--text-muted)]">{umbrella}</p>
        </div>
      </div>
      {branches.length > 1 && (
        <div
          className="relative -mx-3 px-3"
          style={{
            maskImage:
              'linear-gradient(to left, transparent 0, black 24px, black calc(100% - 24px), transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to left, transparent 0, black 24px, black calc(100% - 24px), transparent 100%)',
          }}
        >
          <nav
            aria-label={`فروع ${name}`}
            className="flex gap-1.5 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {branches.map((b) => {
              const active = b.key === activeBranch;
              return (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => void switchBranch(b.key)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[40px] flex-none whitespace-nowrap rounded-full px-4 text-[13px] transition-colors ${
                    active
                      ? 'bg-[var(--accent)] font-extrabold text-white'
                      : 'border border-[var(--border-subtle)] bg-[var(--card-bg)] font-semibold text-[var(--text-muted)]'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </div>
  );
}
