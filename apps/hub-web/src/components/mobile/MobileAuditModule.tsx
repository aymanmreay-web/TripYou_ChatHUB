'use client';

/**
 * سجل التدقيق (الوحدة) للجوال (W-17) — تصميم المعتمد: بحث،
 * شرائح فئات مشتقة من بادئات الإجراءات الحقيقية، وصفوف السجل
 * (نص الإجراء من auditActionLabel + الفاعل والوقت النسبي + شارة
 * الفئة)، وزر «تصدير السجل» يولّد CSV من الصفوف المحمّلة فعليًا.
 * البيانات من auditApi.list (/api/audit) — مصدر قسم التدقيق في
 * الإعدادات نفسه، بلا مسار موازٍ.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download } from 'lucide-react';
import { auditApi } from '../../lib/trash/trashApi';
import type { AuditEntry } from '../../lib/audit/types';
import { auditActionLabel } from '../../lib/audit/format';
import { MobileScreen } from './MobileScreen';
import { CsChip, LoadNote, SearchBar } from './adminKit';

const PAGE_SIZE = 50;

function categoryOf(action: string): string {
  const head = (action || '').split('.')[0];
  if (['assign', 'assignment', 'access', 'permission_request'].includes(head)) return 'إسنادات';
  if (head === 'campaign' || head === 'campaigns') return 'حملات';
  if (['line', 'lines', 'system', 'breaker', 'voice'].includes(head)) return 'نظام';
  if (['settings', 'signature', 'roles', 'role'].includes(head)) return 'إعدادات';
  if (['staff', 'user', 'auth'].includes(head)) return 'موظفون';
  if (head === 'trash' || head === 'audit') return 'نظام';
  return 'عام';
}

function relativeTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'الآن';
  if (min < 60) return `قبل ${min} دقيقة`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `قبل ${hr} ساعة`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `قبل ${day} يوم`;
  return new Date(iso).toLocaleDateString('ar-SY-u-nu-latn');
}

export function MobileAuditModule() {
  const router = useRouter();
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('الكل');
  const [loadingMore, setLoadingMore] = useState(false);

  const loadPage = useCallback(async (p: number) => {
    const res = await auditApi.list({ page: p, page_size: PAGE_SIZE });
    return res;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await loadPage(1);
        setRows(res.data || []);
        setTotal(res.total || 0);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل سجل التدقيق');
      }
    })();
  }, [loadPage]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    (rows || []).forEach((r) => set.add(categoryOf(r.action)));
    return ['الكل', ...Array.from(set)];
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim();
    return (rows || []).filter((r) => {
      if (cat !== 'الكل' && categoryOf(r.action) !== cat) return false;
      if (!q) return true;
      return (
        auditActionLabel(r.action).includes(q) ||
        (r.actor_name || '').includes(q) ||
        r.action.includes(q)
      );
    });
  }, [rows, query, cat]);

  const exportCsv = () => {
    const head = 'الإجراء,الفاعل,الهدف,الوقت\n';
    const body = filtered
      .map((r) =>
        [auditActionLabel(r.action), r.actor_name || 'النظام', r.target_type || '', r.at]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    const blob = new Blob([head + body], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'audit-log.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <MobileScreen title="سجل التدقيق" onBack={() => router.back()}>
      <div dir="rtl">
        <SearchBar value={query} onChange={setQuery} placeholder="بحث في السجل…" ariaLabel="بحث في سجل التدقيق" />
        <div className="flex gap-1.5 overflow-x-auto px-3.5 pb-2" role="group" aria-label="فئات السجل">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cat === c}
              onClick={() => setCat(c)}
              className={`min-h-[38px] shrink-0 rounded-full border px-3 text-[12.5px] font-bold ${
                cat === c
                  ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="px-3.5 pb-5">
          {!rows ? (
            <LoadNote error={error} />
          ) : filtered.length === 0 ? (
            <LoadNote empty="لا أحداث مطابقة" />
          ) : (
            filtered.map((r) => (
              <div key={r.id} className="flex min-h-[52px] items-center gap-[11px] border-b border-[var(--border-subtle)] px-0.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-[var(--text-main)]">
                    {auditActionLabel(r.action)}
                  </span>
                  <span className="block text-[11.5px] text-[var(--text-muted)]">
                    {r.actor_name || 'النظام'} · {relativeTime(r.at)}
                  </span>
                </span>
                <CsChip tone="draft">{categoryOf(r.action)}</CsChip>
              </div>
            ))
          )}

          {rows && rows.length < total && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={async () => {
                setLoadingMore(true);
                try {
                  const next = page + 1;
                  const res = await loadPage(next);
                  setRows((prev) => [...(prev || []), ...(res.data || [])]);
                  setPage(next);
                } catch { /* يبقى المحمّل كما هو */ }
                setLoadingMore(false);
              }}
              className="mt-3 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] text-[13px] font-bold text-[var(--text-main)] disabled:opacity-50"
            >
              {loadingMore ? 'جارٍ التحميل…' : `تحميل المزيد (${rows.length} من ${total})`}
            </button>
          )}

          {rows && filtered.length > 0 && (
            <button
              type="button"
              onClick={exportCsv}
              className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] text-[13px] font-bold text-[var(--text-main)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              تصدير السجل
            </button>
          )}
        </div>
      </div>
    </MobileScreen>
  );
}
