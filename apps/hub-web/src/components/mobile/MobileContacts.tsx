'use client';

/**
 * نافذة جهات اتصال الجوال (W-05 + فروعها) — نفس واجهات سطح المكتب:
 * GET /api/contacts (بحث/فلاتر/ترقيم)، /api/contacts/stats،
 * CRUD عبر POST/PUT/DELETE، وسوم الجهة عبر /api/contacts/<id>/tags،
 * الوسم الجماعي عبر /api/contacts/bulk-tag، والاستيراد والدمج بنفس
 * مكوّني ImportModal/MergePreviewModal. التقديم جوالي: قائمة ← تفصيل
 * (W-05.1) بشاشة مدفوعة، إحصاءات في الترويسة (W-05.4)، ووضع تحديد
 * للوسم الجماعي.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users, User, Building2, Search, Plus, Star, Upload, GitMerge, Tags,
  Loader2, Trash2, Pencil, X, CheckSquare,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../ui/Avatar';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { fetchTags } from '../../lib/hubDb';
import { TagPicker } from '../tags/TagPicker';
import type { TagCategoryDef } from '../../lib/tags/grouping';
import { ImportModal } from '../contacts/ImportModal';
import { MergePreviewModal } from '../contacts/MergePreviewModal';
import { MobileScreen, MobileBarButton } from './MobileScreen';
import { MobileSheet } from './MobileSheet';

export interface MobileContact {
  id: string;
  display_name: string;
  company?: string;
  entity_type: 'individual' | 'organization' | 'group';
  commercial_role: 'b2c' | 'b2b' | 'vendor' | 'partner' | 'staff';
  source: string;
  primary_phone?: string;
  primary_phone_e164?: string;
  wa_jid?: string;
  email?: string;
  city?: string;
  avatar_url?: string;
  is_favorite?: boolean;
  notes?: string;
  tags?: string[];
  created_at: string;
}

const ENTITY_TABS = [
  { key: 'all', label: 'الكل' },
  { key: 'individual', label: 'أفراد' },
  { key: 'group', label: 'مجموعات' },
  { key: 'organization', label: 'منظمات' },
] as const;

const ROLE_LABELS: Record<string, string> = {
  b2c: 'عميل فردي', b2b: 'عميل شركة', vendor: 'مورّد', partner: 'شريك', staff: 'فريق',
};
const ENTITY_LABELS: Record<string, string> = {
  individual: 'فرد', organization: 'منظمة', group: 'مجموعة',
};

const PAGE_SIZE = 30;
const inputCls =
  'min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[15px] text-[var(--text-main)] outline-none focus:border-[var(--accent)]';

export function MobileContacts() {
  const { user } = useApp();
  const can = (perm: string) => !!user && (user.role === 'super_admin' || (user.permissions || []).includes(perm));
  const { ask } = useOverlay();
  const [contacts, setContacts] = useState<MobileContact[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [stats, setStats] = useState<{ total: number; individuals: number; groups: number; orgs: number } | null>(null);

  const [selected, setSelected] = useState<MobileContact | null>(null);
  const [editing, setEditing] = useState<MobileContact | null>(null);
  const [creating, setCreating] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const [bulkTagIds, setBulkTagIds] = useState<string[]>([]);
  const [dbTags, setDbTags] = useState<any[]>([]);
  const [tagCategories, setTagCategories] = useState<TagCategoryDef[]>([]);

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch('/api/contacts/stats');
      if (!res.ok) return;
      const data = await res.json();
      setStats({
        total: data.total || 0,
        individuals: data.by_entity_type?.individuals || 0,
        groups: data.by_entity_type?.groups || 0,
        orgs: data.by_entity_type?.organizations || 0,
      });
    } catch { /* صامت */ }
  }, []);

  const loadPage = useCallback(async (targetPage: number, append: boolean) => {
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchApplied) params.set('q', searchApplied);
      if (entityFilter !== 'all') params.set('entity_type', entityFilter);
      if (onlyFavorites) params.set('favorite', 'true');
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String((targetPage - 1) * PAGE_SIZE));
      const res = await fetch(`/api/contacts?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setContacts((prev) => (append ? [...prev, ...(data.contacts || [])] : data.contacts || []));
        setTotal(data.total || 0);
        setPage(targetPage);
      }
    } catch {
      notify({ title: 'تعذر تحميل جهات الاتصال', kind: 'error' });
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [searchApplied, entityFilter, onlyFavorites]);

  useEffect(() => { loadStats(); }, [loadStats]);
  useEffect(() => { void loadPage(1, false); }, [loadPage]);
  useEffect(() => {
    fetchTags()
      .then((tags) => setDbTags(tags.filter((t: any) => t.is_active !== false)))
      .catch(() => {});
    fetch('/api/tags/categories')
      .then((r) => r.json())
      .then((d) => setTagCategories(d.categories || []))
      .catch(() => {});
  }, []);

  const refresh = useCallback(() => {
    void loadPage(1, false);
    loadStats();
  }, [loadPage, loadStats]);

  const toggleFavorite = async (contact: MobileContact) => {
    const newFav = !contact.is_favorite;
    setContacts((prev) => prev.map((c) => (c.id === contact.id ? { ...c, is_favorite: newFav } : c)));
    if (selected?.id === contact.id) setSelected({ ...contact, is_favorite: newFav });
    try {
      await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: newFav }),
      });
    } catch { /* صامت كسطح المكتب */ }
  };

  const deleteContact = async (contact: MobileContact) => {
    const res = await ask({
      title: `حذف «${contact.display_name}»؟`,
      body: 'سيُحذف سجل جهة الاتصال نهائياً من الدليل.',
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      const r = await fetch(`/api/contacts/${contact.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('delete_failed');
      notify({ title: 'حُذفت جهة الاتصال', kind: 'success' });
      setSelected(null);
      refresh();
    } catch {
      notify({ title: 'تعذّر حذف جهة الاتصال', kind: 'error' });
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const applyBulkTags = async () => {
    if (selectedIds.size === 0 || bulkTagIds.length === 0) return;
    try {
      const res = await fetch('/api/contacts/bulk-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact_ids: Array.from(selectedIds), tag_ids: bulkTagIds, action: 'add' }),
      });
      if (!res.ok) throw new Error('bulk_failed');
      notify({ title: `وُسّمت ${selectedIds.size} جهة اتصال`, kind: 'success' });
      setBulkTagOpen(false);
      setSelectMode(false);
      setSelectedIds(new Set());
      setBulkTagIds([]);
      refresh();
    } catch {
      notify({ title: 'تعذّر تطبيق الوسم الجماعي', kind: 'error' });
    }
  };

  const hasMore = contacts.length < total;

  /* ─── عرض التفصيل/التحرير ─── */
  if (editing || creating) {
    return (
      <MobileContactEditor
        initial={editing}
        onBack={() => { setEditing(null); setCreating(false); }}
        onSaved={() => { setEditing(null); setCreating(false); setSelected(null); refresh(); }}
      />
    );
  }
  if (selected) {
    return (
      <MobileContactDetail
        contact={selected}
        dbTags={dbTags}
        tagCategories={tagCategories}
        onBack={() => setSelected(null)}
        onEdit={() => setEditing(selected)}
        onToggleFavorite={() => void toggleFavorite(selected)}
        onDelete={() => void deleteContact(selected)}
      />
    );
  }

  return (
    <MobileScreen
      title="جهات الاتصال"
      subtitle={stats ? `${stats.total} جهة • ${stats.individuals} فرد • ${stats.groups} مجموعة • ${stats.orgs} منظمة` : 'دليل الجهات'}
      actions={
        <>
          {can('contacts.create') && (
            <MobileBarButton label="جهة اتصال جديدة" onClick={() => setCreating(true)}>
              <Plus className="h-6 w-6" aria-hidden="true" />
            </MobileBarButton>
          )}
          <MobileBarButton label={selectMode ? 'إنهاء التحديد' : 'تحديد جماعي'} onClick={() => { setSelectMode((v) => !v); setSelectedIds(new Set()); }}>
            {selectMode ? <X className="h-5 w-5" aria-hidden="true" /> : <CheckSquare className="h-5 w-5" aria-hidden="true" />}
          </MobileBarButton>
        </>
      }
    >
      {/* بحث */}
      <form
        className="px-3 pt-3"
        onSubmit={(e) => { e.preventDefault(); setSearchApplied(search.trim()); }}
      >
        <div className="flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3">
          <Search className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الرقم أو الشركة…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-main)] outline-none"
            aria-label="بحث في جهات الاتصال"
          />
          {search && (
            <button type="button" aria-label="مسح البحث" onClick={() => { setSearch(''); setSearchApplied(''); }} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)]">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>

      {/* فلاتر النوع + المفضلة + أدوات */}
      <div className="flex items-center gap-2 overflow-x-auto px-3 pb-1 pt-2.5 scrollbar-none" dir="rtl">
        {ENTITY_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setEntityFilter(t.key)}
            className={`flex min-h-[44px] shrink-0 items-center rounded-full px-4 text-[13px] font-bold ${
              entityFilter === t.key
                ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                : 'border border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setOnlyFavorites((v) => !v)}
          aria-pressed={onlyFavorites}
          className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold ${
            onlyFavorites
              ? 'bg-[var(--warn)] text-white'
              : 'border border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)]'
          }`}
        >
          <Star className="h-4 w-4" aria-hidden="true" />
          المفضلة
        </button>
        {can('contacts.import') && (
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-4 text-[13px] font-bold text-[var(--text-muted)]"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            استيراد
          </button>
        )}
        <button
          type="button"
          onClick={() => setMergeOpen(true)}
          className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-4 text-[13px] font-bold text-[var(--text-muted)]"
        >
          <GitMerge className="h-4 w-4" aria-hidden="true" />
          دمج المكررات
        </button>
      </div>

      {/* شريط التحديد الجماعي */}
      {selectMode && (
        <div className="mx-3 mt-2 flex items-center justify-between rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3 py-2">
          <span className="text-[13px] font-bold text-[var(--text-main)]">{selectedIds.size} محددة</span>
          <button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={() => setBulkTagOpen(true)}
            className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-[13px] font-bold text-[var(--on-accent)] disabled:opacity-40"
          >
            <Tags className="h-4 w-4" aria-hidden="true" />
            وسم جماعي
          </button>
        </div>
      )}

      {/* القائمة */}
      {loading ? (
        <div className="flex items-center justify-center gap-2 p-10 text-[13px] text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          جارٍ تحميل الجهات…
        </div>
      ) : contacts.length === 0 ? (
        <div className="m-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-10 text-center">
          <Users className="mx-auto mb-3 h-10 w-10 text-[var(--text-muted)] opacity-50" aria-hidden="true" />
          <p className="text-sm text-[var(--text-muted)]">لا جهات اتصال مطابقة</p>
        </div>
      ) : (
        <div className="mx-3 mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)]">
          {contacts.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-3 py-2.5">
              {selectMode && (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selectedIds.has(c.id)}
                  aria-label={`تحديد ${c.display_name}`}
                  onClick={() => toggleSelectId(c.id)}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${
                    selectedIds.has(c.id) ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]' : 'border-[var(--border-subtle)] text-transparent'
                  }`}
                >
                  <CheckSquare className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => (selectMode ? toggleSelectId(c.id) : setSelected(c))}
                className="flex min-w-0 flex-1 items-center gap-3 text-right"
              >
                <Avatar name={c.display_name} src={c.avatar_url || undefined} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-semibold text-[var(--text-main)]">{c.display_name}</span>
                    {c.is_favorite && <Star className="h-3.5 w-3.5 shrink-0 fill-[var(--warn)] text-[var(--warn)]" aria-hidden="true" />}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-[var(--text-muted)]">
                    <bdi dir="ltr">{c.primary_phone_e164 || c.primary_phone || c.wa_jid || ''}</bdi>
                    {c.company ? ` • ${c.company}` : ''}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    <span className="rounded-md bg-[var(--card-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">{ENTITY_LABELS[c.entity_type] || c.entity_type}</span>
                    <span className="rounded-md bg-[var(--card-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">{ROLE_LABELS[c.commercial_role] || c.commercial_role}</span>
                    {(c.tags || []).slice(0, 2).map((t) => (
                      <span key={t} className="rounded-md bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">{t}</span>
                    ))}
                  </span>
                </span>
              </button>
            </div>
          ))}
        </div>
      )}

      {hasMore && !loading && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void loadPage(page + 1, true)}
          className="mx-auto my-4 flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] px-6 text-sm font-bold text-[var(--text-main)] disabled:opacity-50"
        >
          {loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          عرض المزيد ({contacts.length} من {total})
        </button>
      )}

      {/* وسم جماعي (W-05.4) */}
      <MobileSheet open={bulkTagOpen} onClose={() => setBulkTagOpen(false)} title={`وسم جماعي — ${selectedIds.size} جهة`} variant="tall" ariaLabel="وسم جماعي">
        <div className="px-4 pb-4" dir="rtl">
          <TagPicker
            tags={dbTags.map((t: any) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))}
            categories={tagCategories}
            selectedIds={bulkTagIds}
            onToggle={(tag) => setBulkTagIds((prev) => (prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]))}
            scope="contact"
            searchable
          />
          <button
            type="button"
            disabled={bulkTagIds.length === 0}
            onClick={() => void applyBulkTags()}
            className="mt-3 min-h-[48px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
          >
            تطبيق الوسوم
          </button>
        </div>
      </MobileSheet>

      <ImportModal isOpen={importOpen} onClose={() => setImportOpen(false)} onSuccess={refresh} />
      <MergePreviewModal isOpen={mergeOpen} onClose={() => setMergeOpen(false)} onSuccess={refresh} />
    </MobileScreen>
  );
}

/* ─── تفصيل جهة (W-05.1) ─── */
function MobileContactDetail({
  contact, dbTags, tagCategories, onBack, onEdit, onToggleFavorite, onDelete,
}: {
  contact: MobileContact;
  dbTags: any[];
  tagCategories: TagCategoryDef[];
  onBack: () => void;
  onEdit: () => void;
  onToggleFavorite: () => void;
  onDelete: () => void;
}) {
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [tagSheetOpen, setTagSheetOpen] = useState(false);
  const [draftTagIds, setDraftTagIds] = useState<string[]>([]);
  const [savingTags, setSavingTags] = useState(false);

  useEffect(() => {
    fetch(`/api/contacts/${contact.id}/tags`)
      .then((r) => r.json())
      .then((d) => setTagIds((d.tags || []).map((t: any) => t.id)))
      .catch(() => {});
  }, [contact.id]);

  const saveTags = async () => {
    const toAdd = draftTagIds.filter((id) => !tagIds.includes(id));
    const toRemove = tagIds.filter((id) => !draftTagIds.includes(id));
    if (toAdd.length === 0 && toRemove.length === 0) {
      setTagSheetOpen(false);
      return;
    }
    setSavingTags(true);
    try {
      for (const [tagId, action] of [
        ...toAdd.map((id) => [id, 'add'] as const),
        ...toRemove.map((id) => [id, 'remove'] as const),
      ]) {
        const res = await fetch(`/api/contacts/${contact.id}/tags`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tag_id: tagId, action }),
        });
        if (!res.ok) throw new Error('tag_save_failed');
      }
      setTagIds(draftTagIds);
      notify({ title: 'حُفظت الوسوم بنجاح', kind: 'success' });
      setTagSheetOpen(false);
    } catch {
      notify({ title: 'تعذّر حفظ الوسوم', kind: 'error' });
    } finally {
      setSavingTags(false);
    }
  };

  const rows: Array<[string, React.ReactNode]> = [
    ['الهاتف', contact.primary_phone_e164 || contact.primary_phone ? <bdi dir="ltr">{contact.primary_phone_e164 || contact.primary_phone}</bdi> : '—'],
    ['معرّف واتساب', contact.wa_jid ? <bdi dir="ltr">{contact.wa_jid}</bdi> : '—'],
    ['الشركة', contact.company || '—'],
    ['البريد', contact.email ? <bdi dir="ltr">{contact.email}</bdi> : '—'],
    ['المدينة', contact.city || '—'],
    ['النوع', ENTITY_LABELS[contact.entity_type] || contact.entity_type],
    ['الدور التجاري', ROLE_LABELS[contact.commercial_role] || contact.commercial_role],
    ['المصدر', contact.source || '—'],
  ];

  return (
    <MobileScreen
      title={contact.display_name}
      subtitle={ENTITY_LABELS[contact.entity_type] || contact.entity_type}
      onBack={onBack}
      actions={
        <>
          <MobileBarButton label={contact.is_favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'} onClick={onToggleFavorite}>
            <Star className={`h-5 w-5 ${contact.is_favorite ? 'fill-[var(--warn)] text-[var(--warn)]' : ''}`} aria-hidden="true" />
          </MobileBarButton>
          <MobileBarButton label="تعديل" onClick={onEdit}>
            <Pencil className="h-5 w-5" aria-hidden="true" />
          </MobileBarButton>
        </>
      }
    >
      <div className="space-y-3 px-3 pt-3">
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
          <Avatar name={contact.display_name} src={contact.avatar_url || undefined} size={72} />
          <h2 className="text-center text-[17px] font-bold text-[var(--text-main)]">{contact.display_name}</h2>
          {contact.primary_phone_e164 || contact.primary_phone ? (
            <p className="text-sm text-[var(--text-muted)]"><bdi dir="ltr">{contact.primary_phone_e164 || contact.primary_phone}</bdi></p>
          ) : null}
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-4">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="text-[var(--text-muted)]">{label}</span>
              <span className="min-w-0 truncate font-semibold text-[var(--text-main)]">{value}</span>
            </div>
          ))}
        </div>

        {contact.notes && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
            <p className="mb-1 text-xs font-bold text-[var(--text-muted)]">ملاحظات</p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-main)]">{contact.notes}</p>
          </div>
        )}

        <button
          type="button"
          onClick={() => { setDraftTagIds(tagIds); setTagSheetOpen(true); }}
          className="flex min-h-[52px] w-full items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-4 text-sm font-bold text-[var(--text-main)]"
        >
          <span className="flex items-center gap-2">
            <Tags className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            الوسوم
          </span>
          <span className="text-[var(--text-muted)]">{tagIds.length} وسم</span>
        </button>

        <button
          type="button"
          onClick={onDelete}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--bad)] px-4 text-sm font-bold text-[var(--bad)]"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          حذف جهة الاتصال
        </button>
      </div>

      <MobileSheet open={tagSheetOpen} onClose={() => setTagSheetOpen(false)} title="وسوم جهة الاتصال" variant="tall" ariaLabel="وسوم جهة الاتصال">
        <div className="px-4 pb-4" dir="rtl">
          <TagPicker
            tags={dbTags.map((t: any) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))}
            categories={tagCategories}
            selectedIds={draftTagIds}
            onToggle={(tag) => setDraftTagIds((prev) => (prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]))}
            scope="contact"
            searchable
          />
          <button
            type="button"
            disabled={savingTags}
            onClick={() => void saveTags()}
            className="mt-3 min-h-[48px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
          >
            {savingTags ? 'جارٍ الحفظ…' : 'حفظ الوسوم'}
          </button>
        </div>
      </MobileSheet>
    </MobileScreen>
  );
}

/* ─── محرر جهة (إنشاء/تعديل) ─── */
function MobileContactEditor({
  initial, onBack, onSaved,
}: {
  initial: MobileContact | null;
  onBack: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    display_name: initial?.display_name || '',
    company: initial?.company || '',
    primary_phone: initial?.primary_phone || '',
    email: initial?.email || '',
    city: initial?.city || '',
    notes: initial?.notes || '',
    entity_type: initial?.entity_type || 'individual',
    commercial_role: initial?.commercial_role || 'b2c',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [k]: e.target.value }));

  const save = async () => {
    if (!form.display_name.trim() && !form.primary_phone.trim()) {
      notify({ title: 'يرجى إدخال الاسم أو رقم الهاتف', kind: 'info' });
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, tags: [] as string[] };
      const res = initial
        ? await fetch(`/api/contacts/${initial.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        : await fetch('/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'save_failed');
      }
      notify({ title: initial ? 'حُدّثت جهة الاتصال' : 'أُنشئت جهة الاتصال', kind: 'success' });
      onSaved();
    } catch (e: any) {
      notify({ title: `فشل الحفظ: ${e?.message || 'خطأ'}`, kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <MobileScreen title={initial ? 'تعديل جهة الاتصال' : 'جهة اتصال جديدة'} onBack={onBack} hideTabBarSpace>
      <div className="space-y-3 px-3 pt-3" dir="rtl">
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">الاسم *</span>
          <input value={form.display_name} onChange={set('display_name')} className={inputCls} placeholder="اسم جهة الاتصال" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">رقم الهاتف</span>
          <input value={form.primary_phone} onChange={set('primary_phone')} className={inputCls} placeholder="+963…" dir="ltr" inputMode="tel" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">الشركة</span>
          <input value={form.company} onChange={set('company')} className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">البريد الإلكتروني</span>
          <input value={form.email} onChange={set('email')} className={inputCls} dir="ltr" inputMode="email" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">المدينة</span>
          <input value={form.city} onChange={set('city')} className={inputCls} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">النوع</span>
            <select value={form.entity_type} onChange={set('entity_type')} className={inputCls}>
              <option value="individual">فرد</option>
              <option value="organization">منظمة</option>
              <option value="group">مجموعة</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">الدور التجاري</span>
            <select value={form.commercial_role} onChange={set('commercial_role')} className={inputCls}>
              <option value="b2c">عميل فردي</option>
              <option value="b2b">عميل شركة</option>
              <option value="vendor">مورّد</option>
              <option value="partner">شريك</option>
              <option value="staff">فريق</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">ملاحظات</span>
          <textarea value={form.notes} onChange={set('notes')} rows={3} className={`${inputCls} py-2.5`} />
        </label>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="min-h-[52px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
        >
          {saving ? 'جارٍ الحفظ…' : initial ? 'حفظ التعديلات' : 'إنشاء جهة الاتصال'}
        </button>
      </div>
    </MobileScreen>
  );
}
