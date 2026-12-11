'use client';

/**
 * لوحة الأوامر (Ctrl+K / ⌘K — الهيكلية 1.3): قفز فوري إلى أي قسم
 * أو صندوق أو موظف أو خط ضمن نطاق المنظور النشط — الموظف لا يرى
 * أقساماً إدارية، والمشرف يرى نطاقه فقط. النتائج مجمّعة
 * (الأخيرة/الأقسام/الصناديق/الموظفون/الخطوط) من بيانات حقيقية:
 * الأقسام من الكتالوج، الصناديق والموظفون من واجهاتهما القائمة
 * (/api/inboxes و/api/staff عبر inboxAdminShared)، والخطوط من سياق
 * التطبيق. «الأخيرة» محفوظة محلياً وتُصفّى على عناصر المنظور الحالي
 * فلا تسريب عبر الأدوار. التنقّل بالأسهم وEnter وEsc، والقفز يمرّ
 * بحارس التغييرات غير المحفوظة.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useShell } from './ShellContext';
import { SectionIcon } from './sectionIcons';
import {
  SECTION_BY_KEY,
  groupPaletteItems,
  pushRecent,
  sectionHref,
  sectionName,
  type PaletteItem,
} from '../../lib/navigation/shell';
import { moduleHref } from '../../lib/navigation/moduleHref';
import {
  fetchInboxesAdmin,
  fetchStaffOptions,
} from '../settings/inboxes/inboxAdminShared';

const RECENTS_KEY = 'tripyou_palette_recents';

function loadRecents(): string[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function CommandPalette() {
  const { user, userModules, accessibleModules, lines } = useApp();
  const { perspective, sectionKeys, paletteOpen, setPaletteOpen, guardNavigate } = useShell();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [remoteItems, setRemoteItems] = useState<PaletteItem[]>([]);
  const [recents, setRecents] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // عناصر الأقسام: مساحة الموظف + أقسام المظلة الظاهرة للمنظور فقط.
  const sectionItems = useMemo<PaletteItem[]>(() => {
    const workspace = userModules.map((m) => ({
      id: `section:${m.key}`,
      group: 'الأقسام' as const,
      label: m.title_ar,
      hint: 'مساحة الموظف',
      href: moduleHref(m.key),
    }));
    const umbrella = sectionKeys
      .map((key) => SECTION_BY_KEY[key])
      .filter(Boolean)
      .map((meta) => ({
        id: `section:${meta.key}`,
        group: 'الأقسام' as const,
        label: sectionName(
          meta,
          perspective,
          accessibleModules.find((m) => m.key === meta.key)?.title_ar,
        ),
        hint: perspective === 'employee' ? 'الإعدادات' : perspective === 'supervisor' ? 'الإشراف' : 'الإدارة والإشراف',
        href: sectionHref(meta),
      }));
    return [...workspace, ...umbrella];
  }, [userModules, sectionKeys, perspective, accessibleModules]);

  // الصناديق والموظفون والخطوط: للمدير والمشرف فقط (نطاقهما).
  useEffect(() => {
    if (!paletteOpen) return;
    setQuery('');
    setActiveIdx(0);
    setRecents(loadRecents());
    window.setTimeout(() => inputRef.current?.focus(), 30);
    if (perspective === 'employee') {
      setRemoteItems([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const items: PaletteItem[] = lines.map((l) => ({
        id: `line:${l.id}`,
        group: 'الخطوط',
        label: l.title_ar,
        hint: l.phone_masked,
        href: '/admin/channels?branch=whatsapp',
      }));
      try {
        const inboxes = await fetchInboxesAdmin();
        const scoped =
          perspective === 'supervisor'
            ? inboxes.filter((ib) => ib.supervisor_id === user?.id)
            : inboxes;
        items.push(
          ...scoped.map((ib) => ({
            id: `inbox:${ib.id}`,
            group: 'الصناديق' as const,
            label: ib.name_ar,
            hint: 'إعدادات الصندوق المخصصة',
            href: `/admin/inboxes?tab=custom&inbox=${encodeURIComponent(ib.id)}`,
            colorHex: ib.color_hex,
          })),
        );
      } catch { /* بلا صناديق في اللوحة عند فشل الجلب */ }
      try {
        const staff = await fetchStaffOptions();
        items.push(
          ...staff.map((s) => ({
            id: `staff:${s.id}`,
            group: 'الموظفون' as const,
            label: s.full_name,
            hint: s.role_name || undefined,
            href: '/admin/staff',
          })),
        );
      } catch { /* بلا موظفين في اللوحة عند فشل الجلب */ }
      if (!cancelled) setRemoteItems(items);
    })();
    return () => { cancelled = true; };
  }, [paletteOpen, perspective, lines, user?.id]);

  const sections = useMemo(
    () => groupPaletteItems([...sectionItems, ...remoteItems], query, recents),
    [sectionItems, remoteItems, query, recents],
  );
  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-palette-idx="${activeIdx}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  const jump = useCallback(
    async (item: PaletteItem) => {
      const next = pushRecent(loadRecents(), item.id);
      try { localStorage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch { /* لا شيء */ }
      setPaletteOpen(false);
      await guardNavigate(item.href);
    },
    [guardNavigate, setPaletteOpen],
  );

  if (!paletteOpen) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, Math.max(flat.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = flat[activeIdx];
      if (item) void jump(item);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setPaletteOpen(false);
    }
  };

  let idx = -1;
  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/50 px-3 pt-[10dvh]"
      role="presentation"
      onClick={() => setPaletteOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="لوحة الأوامر"
        dir="rtl"
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4">
          <Search className="h-5 w-5 flex-none text-[var(--text-muted)]" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن قسم أو صندوق أو موظف أو خط…"
            aria-label="بحث لوحة الأوامر"
            className="min-h-[52px] w-full bg-transparent text-[15px] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
          />
          <kbd dir="ltr" className="flex-none rounded-md border border-[var(--border-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[55dvh] overflow-y-auto overscroll-contain p-2" role="listbox" aria-label="نتائج لوحة الأوامر">
          {flat.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">
              لا نتائج مطابقة في نطاقك
            </p>
          )}
          {sections.map((section) => (
            <div key={section.name}>
              <div className="px-3 pb-1 pt-3 text-[11px] font-extrabold text-[var(--text-muted)]">
                {section.name}
              </div>
              {section.items.map((item) => {
                idx += 1;
                const myIdx = idx;
                const active = myIdx === activeIdx;
                const sectionKey = item.id.startsWith('section:') ? item.id.slice(8) : null;
                return (
                  <button
                    key={`${section.name}:${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-palette-idx={myIdx}
                    onMouseEnter={() => setActiveIdx(myIdx)}
                    onClick={() => void jump(item)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3 text-start text-sm transition-colors ${
                      active ? 'bg-[var(--accent-soft)] font-bold text-[var(--text-main)]' : 'text-[var(--text-main)]'
                    }`}
                  >
                    {item.colorHex ? (
                      <span className="h-[9px] w-[9px] flex-none rounded-full" style={{ background: item.colorHex }} aria-hidden />
                    ) : sectionKey ? (
                      <SectionIcon sectionKey={sectionKey} className="h-[18px] w-[18px] flex-none text-[var(--text-muted)]" />
                    ) : (
                      <span className="h-[9px] w-[9px] flex-none rounded-full bg-[var(--text-muted)]" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.hint && (
                      <bdi className="flex-none truncate text-xs font-medium text-[var(--text-muted)]">{item.hint}</bdi>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
