'use client';

/**
 * محرّر وسوم كيان (TAGS-V3) — للحملات والمهام: يعرض الوسوم المرتبطة
 * فعلياً (من مسار API الكيان) وزر «الوسوم» يفتح المنتقي المصنّف الموحّد
 * بحالة مسودة: حفظ يطبّق ويُغلق مع إشعار نجاح، إلغاء يرمي المسودة،
 * وكل فتح جديد يبدأ من الحالة المحفوظة ونافذة نظيفة.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Tags } from 'lucide-react';
import { TagPicker } from './TagPicker';
import { notify } from '../overlay/notify';
import { fetchTags } from '../../lib/hubDb';
import type { CategorizedTag, TagCategoryDef } from '../../lib/tags/grouping';
import { DEFAULT_CATEGORY } from '../../lib/tags/grouping';

interface EntityTagEditorProps {
  /** مسار API وسوم الكيان: GET يعيد {tag_ids} وPUT يستقبل {tag_ids} */
  endpoint: string;
  /** عنوان الزر/النافذة */
  title: string;
  scope?: 'contact' | 'conversation' | 'all';
}

let categoriesCache: TagCategoryDef[] | null = null;

export function EntityTagEditor({ endpoint, title, scope = 'all' }: EntityTagEditorProps) {
  const [open, setOpen] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<CategorizedTag[]>([]);
  const [categories, setCategories] = useState<TagCategoryDef[]>([DEFAULT_CATEGORY]);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const loadSaved = useCallback(async () => {
    try {
      const res = await fetch(endpoint);
      if (res.ok) {
        const d = await res.json();
        setSavedIds(Array.isArray(d.tag_ids) ? d.tag_ids : []);
      }
    } catch { /* صامت — يبقى العدّاد كما هو */ }
  }, [endpoint]);

  useEffect(() => { void loadSaved(); }, [loadSaved]);

  useEffect(() => {
    if (!open) return;
    setDraftIds(savedIds);
    (async () => {
      try {
        const rows = await fetchTags();
        setAllTags(
          rows
            .filter((t) => t.is_active !== false)
            .map((t) => ({
              id: t.id,
              name: t.name,
              color: t.hex_color,
              scope: t.scope,
              category_key: t.category_key ?? null,
              count: t.count,
            }))
        );
      } catch { /* يبقى ما هو محمّل */ }
      if (categoriesCache) {
        setCategories(categoriesCache);
      } else {
        try {
          const res = await fetch('/api/tags/categories');
          if (res.ok) {
            const d = await res.json();
            const cats = (d.categories || []) as TagCategoryDef[];
            if (cats.length > 0) {
              categoriesCache = cats;
              setCategories(cats);
            }
          }
        } catch { /* يبقى الافتراضي */ }
      }
    })();
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open ]); // savedIds مقصود استبعادها: المسودة تُبنى لحظة الفتح فقط

  const nameOf = (id: string) => allTags.find((t) => t.id === id)?.name;
  const colorOf = (id: string) => allTags.find((t) => t.id === id)?.color || 'var(--accent)';

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag_ids: draftIds }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'تعذّر الحفظ');
      setSavedIds(draftIds);
      setOpen(false);
      notify({ kind: 'success', title: 'حُفظت الوسوم بنجاح', body: title });
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّر حفظ الوسوم', body: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-all"
          title={title}
        >
          <Tags className="w-3.5 h-3.5" />
          <span>الوسوم{savedIds.length > 0 ? ` (${savedIds.length})` : ''}</span>
        </button>
        {savedIds.slice(0, 4).map((id) => (
          <span
            key={id}
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
            style={{
              color: colorOf(id),
              borderColor: `color-mix(in srgb, ${colorOf(id)} 40%, transparent)`,
              backgroundColor: `color-mix(in srgb, ${colorOf(id)} 10%, transparent)`,
            }}
          >
            {nameOf(id) || '…'}
          </span>
        ))}
        {savedIds.length > 4 && (
          <span className="text-[10px] text-[var(--text-muted)]">+{savedIds.length - 4}</span>
        )}
      </div>

      {open && (
        <div className="absolute z-50 bottom-full mb-2 right-0 w-80 max-w-[86vw] bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl p-2" dir="rtl">
          <div className="px-2 py-1.5 text-[10px] font-bold text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
            {title} — اختر من التصنيفات ثم اضغط «حفظ»
          </div>
          <div className="max-h-72 overflow-y-auto">
            <TagPicker
              tags={allTags}
              categories={categories}
              selectedIds={draftIds}
              onToggle={(tag) =>
                setDraftIds((prev) =>
                  prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]
                )
              }
              scope={scope}
            />
          </div>
          <div className="flex items-center gap-2 pt-2 mt-1 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold transition-all"
            >
              {saving ? 'جارٍ الحفظ…' : 'حفظ'}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-4 py-2 rounded-xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-bold transition-all"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
