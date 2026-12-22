'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { auditApi } from '../../lib/trash/trashApi';
import { auditActionLabel } from '../../lib/audit/format';
import type { AuditEntry } from '../../lib/audit/types';

/** عارض سجل التدقيق (HUB-103): hub.audit_log موجود أصلاً، والـ IP مقنّع من الخادم */
export function AuditTable() {
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pageSize = 20;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await auditApi.list({ page, page_size: pageSize, action: action.trim() || undefined });
      setRows(res.data);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل سجل التدقيق');
    } finally {
      setLoading(false);
    }
  }, [page, action]);

  useEffect(() => { load(); }, [load]);

  return (
    <section aria-label="سجل التدقيق" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-[var(--text-main)]">سجل التدقيق</h3>
        <input
          value={action}
          onChange={(e) => { setPage(1); setAction(e.target.value); }}
          placeholder="تصفية بالإجراء (مثال: trash.purge)"
          aria-label="تصفية بالإجراء"
          className="min-h-[44px] w-64 max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]"
        />
      </div>
      {loading ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : error ? (
        <p role="alert" className="mt-3 text-sm text-[var(--bad)]">{error}</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">لا إدخالات مطابقة في سجل التدقيق.</p>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="px-3 py-2 text-start font-semibold">متى</th>
                  <th className="px-3 py-2 text-start font-semibold">من</th>
                  <th className="px-3 py-2 text-start font-semibold">الإجراء</th>
                  <th className="px-3 py-2 text-start font-semibold">الهدف</th>
                  <th className="px-3 py-2 text-start font-semibold">IP (مقنّع)</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--border-subtle)]">
                    <td className="px-3 py-2">{new Date(r.at).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    <td className="px-3 py-2">{r.actor_name || '—'}</td>
                    <td className="px-3 py-2">{auditActionLabel(r.action)}</td>
                    <td className="max-w-[200px] truncate px-3 py-2" title={r.target_id || ''}>
                      {r.target_type ? `${r.target_type}: ` : ''}{r.target_id || '—'}
                    </td>
                    <td className="px-3 py-2" dir="ltr">{r.ip_masked || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm text-[var(--text-muted)]">
            <span>المجموع: {total}</span>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)] disabled:opacity-50">السابق</button>
              <button type="button" disabled={page * pageSize >= total} onClick={() => setPage(page + 1)} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)] disabled:opacity-50">التالي</button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
