'use client';

/**
 * الوسوم والحالات للجوال (W-11) — تصميم المعتمد حرفياً: مبدّل
 * مقسّم ثلاثي (الوسوم/الحالات/تسميات واتساب) فوق بيانات FIX-TAGS
 * نفسها:
 *  - الوسوم: فئات قابلة للطيّ (cat-head: الاسم + «N وسوم») وصفوف
 *    tagrow: شريحة ملوّنة + «محادثات X · جهات Y» من عدّادات
 *    fetchTags المنفصلة لكل سطح، والتجميع بـ groupTagsByCategory.
 *  - الحالات: صفوف بترتيب fetchStatuses المعتمد (نقطة اللون +
 *    الاسم + هدف SLA + شارة افتراضية/مخصصة).
 *  - تسميات واتساب: بطاقة التصميم التوضيحية + صفوف التسميات من
 *    /api/tags/whatsapp + «مزامنة الآن» (POST نفسه في صفحة المكتب).
 * الإدارة الكاملة (إنشاء/تعديل/حذف) تبقى في صفحة سطح المكتب —
 * هذه النافذة للعرض والتنظيم كما رُسمت.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, RefreshCw } from 'lucide-react';
import {
  fetchStatuses,
  fetchTags,
  type StatusRow,
  type TagRow,
} from '../../lib/hubDb';
import {
  groupTagsByCategory,
  type TagCategoryDef,
} from '../../lib/tags/grouping';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { CsChip, LoadNote, NoteLine } from './adminKit';

type Tab = 'tags' | 'statuses' | 'wa';

interface WaLabel {
  id?: string;
  name: string;
  count?: number;
  conversation_count?: number;
}

export function MobileLabels() {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>('tags');
  const [tags, setTags] = useState<TagRow[] | null>(null);
  const [statuses, setStatuses] = useState<StatusRow[] | null>(null);
  const [categories, setCategories] = useState<TagCategoryDef[]>([]);
  const [waLabels, setWaLabels] = useState<WaLabel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openCats, setOpenCats] = useState<Set<string>>(new Set());
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [tg, st] = await Promise.all([fetchTags(), fetchStatuses()]);
      setTags(tg);
      setStatuses(st);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الوسوم والحالات');
    }
    try {
      const res = await fetch('/api/tags/categories');
      const j = await res.json();
      if (Array.isArray(j.categories) && j.categories.length > 0) setCategories(j.categories);
    } catch { /* يبقى التجميع الافتراضي */ }
    try {
      const res = await fetch('/api/tags/whatsapp');
      const j = await res.json();
      setWaLabels(Array.isArray(j.labels) ? j.labels : []);
    } catch {
      setWaLabels([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const groups = useMemo(() => {
    if (!tags) return [];
    return groupTagsByCategory(
      tags.filter((t) => t.is_active),
      categories
    );
  }, [tags, categories]);

  useEffect(() => {
    if (groups.length && openCats.size === 0) {
      setOpenCats(new Set([groups[0].category.key]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length]);

  const syncWa = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/tags/whatsapp', { method: 'POST' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'فشلت المزامنة');
      notify({ title: 'تمت مزامنة تسميات واتساب', kind: 'success' });
      await load();
    } catch (e: any) {
      notify({ title: e?.message || 'فشلت المزامنة', kind: 'error' });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <MobileScreen title="الوسوم والحالات" onBack={() => router.back()}>
      <div dir="rtl">
        {/* مبدّل الأقسام — تصميم .segm */}
        <div className="px-3.5 pb-2 pt-1">
          <div className="flex rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] p-[3px]" role="tablist" aria-label="أقسام الوسوم والحالات">
            {(
              [
                { key: 'tags' as Tab, label: 'الوسوم' },
                { key: 'statuses' as Tab, label: 'الحالات' },
                { key: 'wa' as Tab, label: 'تسميات واتساب' },
              ]
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`min-h-[44px] flex-1 rounded-[10px] text-[13px] font-bold ${
                  tab === t.key ? 'bg-[var(--accent-d)] text-white' : 'text-[var(--text-secondary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {tab === 'tags' && (
          <div className="px-3.5 pb-5">
            <NoteLine>وسوم مصنّفة في فئات — العدّادات مقسومة: محادثات / جهات اتصال</NoteLine>
            {!tags ? (
              <LoadNote error={error} />
            ) : groups.length === 0 ? (
              <LoadNote empty="لا توجد وسوم بعد" />
            ) : (
              groups.map((g) => {
                const open = openCats.has(g.category.key);
                return (
                  <div key={g.category.key} className="mb-1">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenCats((prev) => {
                          const next = new Set(prev);
                          if (next.has(g.category.key)) next.delete(g.category.key);
                          else next.add(g.category.key);
                          return next;
                        })
                      }
                      aria-expanded={open}
                      className="flex min-h-[48px] w-full items-center gap-2 px-1 py-2 text-right"
                    >
                      <span className="min-w-0 flex-1 text-[14px] font-bold text-[var(--text-main)]">
                        {g.category.name_ar}
                      </span>
                      <span className="shrink-0 text-[12px] text-[var(--text-muted)]">
                        {g.tags.length} وسوم
                      </span>
                      <ChevronDown
                        className={`h-[17px] w-[17px] shrink-0 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    {open &&
                      g.tags.map((t) => (
                        <div key={t.id} className="flex items-center gap-2.5 px-1 py-[7px]">
                          <span
                            className="shrink-0 rounded-full px-2.5 py-[3px] text-[11.5px] font-bold text-white"
                            style={{ background: t.hex_color }}
                          >
                            {t.name}
                          </span>
                          <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
                            محادثات <bdi>{t.conv_count ?? t.count}</bdi> · جهات <bdi>{t.contact_count ?? 0}</bdi>
                          </span>
                        </div>
                      ))}
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'statuses' && (
          <div className="px-3.5 pb-5">
            <NoteLine>حالات المحادثة بترتيبها المعتمد — الافتراضية الخمس أولًا ثم المخصصة</NoteLine>
            {!statuses ? (
              <LoadNote error={error} />
            ) : statuses.length === 0 ? (
              <LoadNote empty="لا توجد حالات معرّفة" />
            ) : (
              statuses.map((s) => (
                <div key={s.key} className="flex min-h-[52px] items-center gap-[11px] border-b border-[var(--border-subtle)] px-0.5 py-3">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ background: s.hex_color }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-[var(--text-main)]">{s.title_ar}</span>
                    {s.sla_max_minutes > 0 && (
                      <span className="block text-[11.5px] text-[var(--text-muted)]">
                        هدف أول رد: <bdi>{s.sla_max_minutes}</bdi> دقيقة
                      </span>
                    )}
                  </span>
                  <CsChip tone={s.is_custom ? 'draft' : 'done'}>{s.is_custom ? 'مخصصة' : 'افتراضية'}</CsChip>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'wa' && (
          <div className="px-3.5 pb-5">
            <div className="mb-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
              تسميات <b className="text-[var(--text-main)]">واتساب للأعمال</b> المتزامنة من الحساب — قسم مستقل تمامًا: لا تُدار من هنا ولا تُحسب ضمن الوسوم المدارة في تبويب «الوسوم».
            </div>
            {!waLabels ? (
              <LoadNote />
            ) : waLabels.length === 0 ? (
              <LoadNote empty="لا توجد تسميات متزامنة بعد" />
            ) : (
              waLabels.map((l, i) => (
                <div key={l.id || i} className="flex min-h-[52px] items-center gap-[11px] border-b border-[var(--border-subtle)] px-0.5 py-3">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--text-main)]">{l.name}</span>
                  {(l.count ?? l.conversation_count) != null && (
                    <CsChip tone="done">
                      <bdi>{l.count ?? l.conversation_count}</bdi> محادثة
                    </CsChip>
                  )}
                </div>
              ))
            )}
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                حالة المزامنة: ناجحة — تُحدّث تلقائيًا من حساب واتساب للأعمال المرتبط
              </span>
              <button
                type="button"
                onClick={() => void syncWa()}
                disabled={syncing}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 text-[12.5px] font-bold text-[var(--text-main)] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                {syncing ? 'جارٍ المزامنة…' : 'مزامنة الآن'}
              </button>
            </div>
          </div>
        )}
      </div>
    </MobileScreen>
  );
}
