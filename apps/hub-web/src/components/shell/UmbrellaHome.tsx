'use client';

/**
 * بيت المظلة (الهيكلية 1.3): بحث فوري يفلتر بطاقات الأقسام حياً
 * إلى جانب زر ⌘K الذي يفتح لوحة الأوامر — الاثنان معاً بقرار
 * المالك في مراجعة اللوحة. شريط «يحتاج انتباهك» بأرقام حقيقية فقط
 * (طلبات معلّقة، خطوط غير متصلة، صناديق بلا مشرف) ويختفي بلا
 * بيانات. البطاقات بمجموعات اللوحة حسب المنظور، والدخول إلى قسم
 * يغوص بقائمته محلّ القائمة الرئيسية. سطح واحد متجاوب: على الجوال
 * قائمة مجموعات بصفوف كاملة العرض، وعلى سطح المكتب شبكة بطاقات.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useShell } from './ShellContext';
import { SectionIcon } from './sectionIcons';
import {
  SECTION_BY_KEY,
  UMBRELLA_GROUPS,
  sectionHref,
  sectionName,
  sectionSum,
} from '../../lib/navigation/shell';
import { fetchPendingRequests } from '../../lib/notifications/pendingRequests';
import { fetchInboxesAdmin } from '../settings/inboxes/inboxAdminShared';

const HOME_DESC: Record<string, string> = {
  admin: 'كل أقسام الإدارة في مظلة واحدة. ادخل أي قسم فتستبدل قائمته الجانبية القائمةَ الرئيسية نفسها، مع زر عودة من داخل القسم.',
  supervisor: 'نطاق إشرافك فقط: صندوقك الذي تشرف عليه، وفريقك، وما يصلك من طلبات واعتمادات. لا يظهر هنا أي قسم خارج صلاحيات المشرف.',
  employee: 'إعداداتك الشخصية فقط — لا أقسام إدارية هنا إطلاقاً.',
};

export function UmbrellaHome() {
  const { accessibleModules, lines } = useApp();
  const { perspective, umbrella, sectionKeys, guardNavigate, setPaletteOpen } = useShell();
  const [query, setQuery] = useState('');
  const [attention, setAttention] = useState<string[]>([]);

  // «يحتاج انتباهك» — بيانات حقيقية فقط، وكل عنصر يُحذف إن لم يثبت.
  useEffect(() => {
    if (perspective === 'employee') return;
    let cancelled = false;
    (async () => {
      const items: string[] = [];
      const pending = await fetchPendingRequests().catch(() => null);
      if (pending && pending.length > 0) {
        items.push(`${pending.length} طلبات بانتظار قرارك`);
      }
      const offline = lines.filter((l) => l.status !== 'online');
      for (const l of offline.slice(0, 2)) {
        items.push(`خط «${l.title_ar}» غير متصل`);
      }
      if (perspective === 'admin') {
        try {
          const inboxes = await fetchInboxesAdmin();
          const noSup = inboxes.filter((ib) => !ib.supervisor_id).length;
          if (noSup > 0) items.push(`${noSup} صناديق بلا مشرف`);
        } catch { /* بلا عنصر عند فشل الجلب */ }
      }
      if (!cancelled) setAttention(items);
    })();
    return () => { cancelled = true; };
  }, [perspective, lines]);

  const visible = useMemo(() => new Set(sectionKeys), [sectionKeys]);
  const q = query.trim();
  const groups = UMBRELLA_GROUPS[perspective]
    .map((g) => ({
      name: g.name,
      sections: g.keys
        .filter((k) => visible.has(k))
        .map((k) => SECTION_BY_KEY[k])
        .filter(Boolean)
        .filter((meta) => {
          if (!q) return true;
          const title = sectionName(
            meta,
            perspective,
            accessibleModules.find((m) => m.key === meta.key)?.title_ar,
          );
          return title.includes(q) || sectionSum(meta, perspective).includes(q);
        }),
    }))
    .filter((g) => g.sections.length > 0);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
      <div className="mx-auto w-full max-w-5xl space-y-6 px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8">
        <header>
          <h1 className="text-xl font-bold sm:text-2xl">{umbrella}</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{HOME_DESC[perspective]}</p>
        </header>

        {/* بحث فوري يفلتر البطاقات حياً + زر لوحة الأوامر */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`ابحث في أقسام ${umbrella}…`}
              aria-label={`بحث في أقسام ${umbrella}`}
              className="min-h-[44px] w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] pr-9 pl-3 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="فتح لوحة الأوامر"
            className="flex min-h-[44px] flex-none items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
          >
            <Search className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">لوحة الأوامر</span>
            <kbd dir="ltr" className="rounded-md border border-[var(--border-subtle)] px-1.5 py-0.5 text-[11px]">⌘K</kbd>
          </button>
        </div>

        {attention.length > 0 && (
          <section aria-label="يحتاج انتباهك" className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--text-main)]">
              <AlertCircle className="h-4 w-4 text-[var(--warn,#f59e0b)]" aria-hidden />
              يحتاج انتباهك
            </h2>
            <ul className="mt-2 space-y-1.5">
              {attention.map((a) => (
                <li key={a} className="flex items-center gap-2 text-sm font-medium text-[var(--text-muted)]">
                  <span className="h-1.5 w-1.5 flex-none rounded-full bg-[var(--warn,#f59e0b)]" aria-hidden />
                  {a}
                </li>
              ))}
            </ul>
          </section>
        )}

        {groups.length === 0 && (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">
            لا أقسام مطابقة لبحثك
          </p>
        )}

        {groups.map((g) => (
          <section key={g.name} aria-label={g.name}>
            <h2 className="mb-2 px-1 text-[13px] font-extrabold text-[var(--text-muted)]">{g.name}</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {g.sections.map((meta) => {
                const title = sectionName(
                  meta,
                  perspective,
                  accessibleModules.find((m) => m.key === meta.key)?.title_ar,
                );
                const status = accessibleModules.find((m) => m.key === meta.key)?.status;
                return (
                  <button
                    key={meta.key}
                    type="button"
                    onClick={() => void guardNavigate(sectionHref(meta))}
                    className="flex min-h-[64px] items-center gap-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-4 py-3 text-start shadow-sm transition-colors hover:bg-[var(--card-surface)]"
                  >
                    <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <SectionIcon sectionKey={meta.key} className="h-[22px] w-[22px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <strong className="truncate text-[15px] font-bold text-[var(--text-main)]">{title}</strong>
                        {status === 'coming_soon' && (
                          <small className="flex-none text-[11px] font-semibold text-[var(--text-muted)]">قيد التجهيز</small>
                        )}
                        {status === 'beta' && (
                          <small className="flex-none text-[11px] font-semibold text-[var(--text-muted)]">تجريبي</small>
                        )}
                      </span>
                      <small className="mt-0.5 block truncate text-xs font-medium text-[var(--text-muted)]">
                        {sectionSum(meta, perspective)}
                      </small>
                    </span>
                    <ChevronLeft className="h-4 w-4 flex-none text-[var(--text-muted)]" aria-hidden />
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
