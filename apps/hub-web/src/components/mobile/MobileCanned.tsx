'use client';

/**
 * نافذة الردود الجاهزة للجوال (W-11 قائمة-تفصيل) — نفس واجهة سطح
 * المكتب: GET /api/canned-responses?all=1، إنشاء/تعديل POST، حذف
 * DELETE ?id=. القائمة قابلة للبحث، والتفصيل/التحرير ورقة سفلية.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, X, Loader2, Trash2, Zap, Pencil } from 'lucide-react';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { MobileScreen, MobileBarButton } from './MobileScreen';
import { MobileSheet } from './MobileSheet';

interface CannedRow {
  id: string;
  title: string;
  body: string;
  shortcut: string | null;
  category: string | null;
  scope?: string | null;
  created_by_name?: string | null;
}

const CATEGORIES = [
  { key: 'greeting', label: 'ترحيب' },
  { key: 'prices', label: 'أسعار' },
  { key: 'schedule', label: 'مواعيد' },
  { key: 'visa', label: 'تأشيرات' },
  { key: 'followup', label: 'متابعة' },
  { key: 'general', label: 'عام' },
] as const;

const categoryLabel = (key?: string | null) =>
  CATEGORIES.find((c) => c.key === key)?.label || key || 'عام';

const inputCls =
  'min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[15px] text-[var(--text-main)] outline-none focus:border-[var(--accent)]';

export function MobileCanned() {
  const { ask } = useOverlay();
  const [rows, setRows] = useState<CannedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<CannedRow | null>(null);
  const [form, setForm] = useState({ title: '', body: '', shortcut: '', category: 'general' });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/canned-responses?all=1');
      if (res.ok) {
        const data = await res.json();
        setRows(Array.isArray(data) ? data : data.data || []);
      }
    } catch {
      notify({ title: 'تعذر تحميل الردود الجاهزة', kind: 'error' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.body.toLowerCase().includes(q) ||
        (r.shortcut || '').toLowerCase().includes(q)
    );
  }, [rows, search]);

  const openCreate = () => {
    setEditing(null);
    setForm({ title: '', body: '', shortcut: '', category: 'general' });
    setEditorOpen(true);
  };
  const openEdit = (row: CannedRow) => {
    setEditing(row);
    setForm({ title: row.title, body: row.body, shortcut: row.shortcut || '', category: row.category || 'general' });
    setEditorOpen(true);
  };

  const save = async () => {
    if (!form.title.trim() || !form.body.trim()) {
      notify({ title: 'العنوان والنص مطلوبان', kind: 'error' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        body: form.body,
        shortcut: form.shortcut.trim() || null,
        category: form.category,
      };
      const res = await fetch('/api/canned-responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { id: editing.id, ...payload } : payload),
      });
      if (!res.ok) throw new Error('save_failed');
      notify({ title: editing ? 'حُدّث الرد الجاهز' : 'أُنشئ الرد الجاهز', kind: 'success' });
      setEditorOpen(false);
      void load();
    } catch {
      notify({ title: 'تعذّر حفظ الرد الجاهز', kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row: CannedRow) => {
    const res = await ask({
      title: `حذف الرد «${row.title}»؟`,
      confirmLabel: 'حذف',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      const r = await fetch(`/api/canned-responses?id=${row.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('delete_failed');
      setRows((prev) => prev.filter((x) => x.id !== row.id));
      notify({ title: 'حُذف الرد الجاهز', kind: 'success' });
    } catch {
      notify({ title: 'تعذّر حذف الرد الجاهز', kind: 'error' });
    }
  };

  return (
    <MobileScreen
      title="الردود الجاهزة"
      subtitle={loading ? 'جارٍ التحميل…' : `${rows.length} رد`}
      actions={
        <MobileBarButton label="رد جديد" onClick={openCreate}>
          <Plus className="h-6 w-6" aria-hidden="true" />
        </MobileBarButton>
      }
    >
      <div className="px-3 pt-3">
        <div className="flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3">
          <Search className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في الردود…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-main)] outline-none"
            aria-label="بحث في الردود الجاهزة"
          />
          {search && (
            <button type="button" aria-label="مسح البحث" onClick={() => setSearch('')} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)]">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 p-10 text-[13px] text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          جارٍ تحميل الردود…
        </div>
      ) : filtered.length === 0 ? (
        <div className="m-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-10 text-center">
          <Zap className="mx-auto mb-3 h-10 w-10 text-[var(--text-muted)] opacity-50" aria-hidden="true" />
          <p className="text-sm text-[var(--text-muted)]">لا ردود جاهزة مطابقة</p>
        </div>
      ) : (
        <div className="mx-3 mt-3 space-y-2">
          {filtered.map((row) => (
            <div key={row.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3.5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold text-[var(--text-main)]">{row.title}</p>
                  <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--text-muted)]">{row.body}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <span className="rounded-md bg-[var(--card-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">{categoryLabel(row.category)}</span>
                    {row.shortcut && (
                      <span className="rounded-md bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                        <bdi dir="ltr">/{row.shortcut}</bdi>
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <button type="button" aria-label={`تعديل ${row.title}`} onClick={() => openEdit(row)} className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-muted)]">
                    <Pencil className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label={`حذف ${row.title}`} onClick={() => void remove(row)} className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--bad)]">
                    <Trash2 className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* محرر الرد — ورقة سفلية */}
      <MobileSheet open={editorOpen} onClose={() => setEditorOpen(false)} title={editing ? 'تعديل رد جاهز' : 'رد جاهز جديد'} variant="tall" ariaLabel="محرر الرد الجاهز">
        <div className="space-y-3 px-4 pb-6" dir="rtl">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">العنوان *</span>
            <input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} className={inputCls} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">النص *</span>
            <textarea value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} rows={5} className={`${inputCls} py-2.5`} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">الاختصار</span>
              <input value={form.shortcut} onChange={(e) => setForm((f) => ({ ...f, shortcut: e.target.value }))} className={inputCls} dir="ltr" placeholder="welcome" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">التصنيف</span>
              <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} className={inputCls}>
                {CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="min-h-[52px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
          >
            {saving ? 'جارٍ الحفظ…' : 'حفظ الرد'}
          </button>
        </div>
      </MobileSheet>
    </MobileScreen>
  );
}
