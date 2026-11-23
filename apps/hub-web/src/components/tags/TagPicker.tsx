'use client';

/**
 * منتقي الوسوم المصنّف الموحّد (FIX-TAGS) — نفس المكوّن في كل الأسطح:
 * جهات الاتصال (إسناد فردي وجماعي)، محرّر وسوم المحادثة في صندوق الوارد،
 * ومنشئ جمهور الحملات (إدراج + استبعاد — TAGPICKER-EVERYWHERE).
 * يعرض الوسوم مجمّعة تحت تصنيفاتها (lib/tags/grouping)، مع بحث يحافظ على
 * بنية المجموعات، وعدّاد استخدام لكل وسم، وحصر صارم بنطاق السطح
 * (وسم contact لا يظهر في المحادثات والعكس) — عدا نطاق 'all' في منشئ
 * الجمهور حيث تُعرض كل النطاقات لأن الجمهور يُبنى على روابط جهات الاتصال.
 * يعرض الوسوم النشطة فقط — على المستدعي تمريرها مهيّأة (is_active).
 */
import React, { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import {
  filterTagGroups,
  filterTagsByScope,
  groupTagsByCategory,
  type CategorizedTag,
  type TagCategoryDef,
} from '../../lib/tags/grouping';

export interface TagPickerProps {
  tags: CategorizedTag[];
  categories: TagCategoryDef[];
  selectedIds: string[];
  onToggle: (tag: CategorizedTag) => void;
  /** نطاق السطح: يخفي الوسوم ذات النطاق المعاكس — 'all' يعرض كل النطاقات (منشئ الجمهور) */
  scope: 'contact' | 'conversation' | 'all';
  /** إظهار حقل البحث (افتراضي: نعم) */
  searchable?: boolean;
}

export function TagPicker({
  tags,
  categories,
  selectedIds,
  onToggle,
  scope,
  searchable = true,
}: TagPickerProps) {
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const scoped = filterTagsByScope(tags, scope);
    return filterTagGroups(groupTagsByCategory(scoped, categories), query);
  }, [tags, categories, scope, query]);

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const totalVisible = groups.reduce((s, g) => s + g.tags.length, 0);

  return (
    <div className="space-y-2">
      {searchable && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2.5 top-2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث في الوسوم…"
            className="w-full bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl pr-8 pl-3 py-1.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-purple-500 focus:outline-none"
          />
        </div>
      )}

      {totalVisible === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)] text-center py-3">
          {query ? 'لا وسوم مطابقة للبحث' : 'لا وسوم متاحة لهذا النطاق'}
        </p>
      ) : (
        groups.map((group) => (
          <div key={group.category.key} className="space-y-1.5">
            <div className="flex items-center gap-1.5 px-0.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: group.category.color || 'var(--accent)' }}
              />
              <span className="text-[10px] font-bold text-[var(--text-muted)]">
                {group.category.name_ar}
              </span>
              <span className="text-[9px] text-[var(--text-muted)] font-mono">
                ({group.tags.length})
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {group.tags.map((tag) => {
                const isSel = selected.has(tag.id);
                const color = tag.color || 'var(--accent)';
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => onToggle(tag)}
                    aria-pressed={isSel}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-all ${
                      isSel ? 'shadow-sm' : 'hover:brightness-125'
                    }`}
                    style={{
                      backgroundColor: `color-mix(in srgb, ${color} ${isSel ? 22 : 8}%, transparent)`,
                      color,
                      borderColor: isSel ? color : `color-mix(in srgb, ${color} 27%, transparent)`,
                    }}
                  >
                    {isSel && <Check className="w-3 h-3" />}
                    <span>{tag.name}</span>
                    {typeof tag.count === 'number' && (
                      <span className="text-[9px] font-mono opacity-70">{tag.count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
