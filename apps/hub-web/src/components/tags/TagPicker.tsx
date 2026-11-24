'use client';

/**
 * منتقي الوسوم المصنّف الموحّد — نفس المكوّن في كل الأسطح:
 * جهات الاتصال (إسناد فردي وجماعي)، محرّر وسوم المحادثة في صندوق الوارد،
 * منشئ جمهور الحملات (إدراج + استبعاد)، ومحرّرات وسوم الحملات والمهام.
 *
 * TAGS-V3 (اعتماد المالك 2026-11-24): العرض «التصنيف أولاً كقائمة» —
 * التصنيفات مطوية افتراضياً، كل صفّ تصنيف يعرض اسمه وعدده وشارة
 * «محدد منه n» عند وجود تحديد داخله؛ النقر يوسّع تصنيفاً واحداً في كل مرة.
 * البحث يوسّع تلقائياً التصنيفات ذات النتائج. حالة البحث والتوسيع داخلية:
 * المكوّن يُفكَّك عند إغلاق النوافذ المستضيفة، فكل فتح جديد يبدأ من
 * الوضعية الافتراضية النظيفة (مطوي، بحث فارغ) بينما التحديد المحفوظ
 * يبقى ظاهراً عبر الشارات. دلالات الحمولة لم تتغيّر (selectedIds/onToggle).
 */
import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  filterTagGroups,
  filterTagsByScope,
  groupTagsByCategory,
  type CategorizedTag,
  type TagCategoryDef,
} from '../../lib/tags/grouping';
import { familyBaseColor } from '../../lib/tags/palette';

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
  const [openKey, setOpenKey] = useState<string | null>(null);

  const groups = useMemo(() => {
    const scoped = filterTagsByScope(tags, scope);
    return filterTagGroups(groupTagsByCategory(scoped, categories), query);
  }, [tags, categories, scope, query]);

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const totalVisible = groups.reduce((s, g) => s + g.tags.length, 0);
  const searching = query.trim().length > 0;

  return (
    <div className="space-y-1.5">
      {searchable && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2.5 top-2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم الوسم أو التصنيف…"
            className="w-full bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl pr-8 pl-3 py-1.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-purple-500 focus:outline-none"
          />
        </div>
      )}

      {selectedIds.length > 0 && (
        <p className="text-[10px] text-[var(--text-muted)] px-0.5">
          المحدد حالياً: <span className="font-bold text-[var(--text-main)]">{selectedIds.length}</span> — يظهر توزيعه على التصنيفات بالشارات بالأسفل.
        </p>
      )}

      {totalVisible === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)] text-center py-3">
          {query ? 'لا وسوم مطابقة للبحث' : 'لا وسوم متاحة لهذا النطاق'}
        </p>
      ) : (
        groups.map((group) => {
          const catColor = group.category.color || familyBaseColor(group.category.key);
          const selInGroup = group.tags.filter((t) => selected.has(t.id)).length;
          const expanded = searching || openKey === group.category.key;
          return (
            <div
              key={group.category.key}
              className="rounded-xl border border-[var(--border-subtle)] overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenKey(expanded && !searching ? null : group.category.key)}
                aria-expanded={expanded}
                className="w-full flex items-center gap-2 px-2.5 py-2 bg-[var(--card-elevated)] hover:brightness-110 transition-all text-right"
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: catColor }}
                />
                <span className="text-[11px] font-bold text-[var(--text-main)]">
                  {group.category.name_ar}
                </span>
                <span className="text-[9px] text-[var(--text-muted)] font-mono">
                  ({group.tags.length})
                </span>
                {selInGroup > 0 && (
                  <span
                    className="text-[9px] font-bold px-1.5 py-0.5 rounded-full"
                    style={{
                      backgroundColor: `color-mix(in srgb, ${catColor} 20%, transparent)`,
                      color: catColor,
                    }}
                  >
                    محدد منه {selInGroup}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 mr-auto text-[var(--text-muted)] transition-transform ${expanded ? 'rotate-180' : ''}`}
                />
              </button>

              {expanded && (
                <div className="flex flex-wrap gap-1.5 p-2">
                  {group.tags.map((tag) => {
                    const isSel = selected.has(tag.id);
                    const color = tag.color || catColor;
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
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
