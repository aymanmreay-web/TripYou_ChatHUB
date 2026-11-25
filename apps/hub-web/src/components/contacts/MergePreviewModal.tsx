/**
 * نافذة معاينة وتأكيد دمج جهات الاتصال المكررة — رُحّلت في WP11 إلى
 * Dialog الموحّد بترويسة WindowHeader (معيار WP10)، وألوانها من
 * متغيرات الثيم فقط. منطق المعاينة (dry run) والدمج لم يتغيّر.
 */
import React, { useEffect, useState } from 'react';
import { GitMerge, AlertCircle, CheckCircle2, RefreshCw, ChevronLeft } from 'lucide-react';
import { notify } from '../overlay/notify';
import { Dialog } from '../overlay/Dialog';
import { WindowHeader } from '../overlay/WindowHeader';

interface MergePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const MergePreviewModal: React.FC<MergePreviewModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(true);
  const [isMerging, setIsMerging] = useState(false);
  const [data, setData] = useState<{
    duplicate_groups_found: number;
    samples: { key: string; kept: string; removed: string[] }[];
    message?: string;
  } | null>(null);

  // جلب معاينة أولية بدون تنفيذ (Dry Run)
  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    fetch('/api/contacts/merge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dry_run: true }),
    })
      .then((res) => res.json())
      .then((resData) => {
        setData(resData);
      })
      .catch((err) => {
        console.error('Failed to dry-run merge:', err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isOpen]);

  const handleConfirmMerge = async () => {
    setIsMerging(true);
    try {
      const res = await fetch('/api/contacts/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dry_run: false }),
      });
      const resData = await res.json();
      if (res.ok && resData.success) {
        onSuccess();
        onClose();
      } else {
        notify({ title: resData.error || 'فشلت عملية الدمج', kind: 'error' });
      }
    } catch (e: any) {
      notify({ title: `خطأ: ${e.message}`, kind: 'error' });
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={() => onClose()}
      ariaLabel="معاينة وتأكيد دمج جهات الاتصال المكررة"
      panelClassName="max-w-xl rounded-3xl p-6"
      title={
        <WindowHeader
          icon={<GitMerge className="h-5 w-5" aria-hidden />}
          title="معاينة وتأكيد دمج جهات الاتصال المكررة"
          bordered
        />
      }
    >
      {loading ? (
        <div className="p-10 pt-14 text-center flex flex-col items-center justify-center gap-2 text-n-400">
          <RefreshCw className="w-6 h-6 animate-spin text-[var(--accent)]" />
          <span className="text-xs">جاري فحص قاعدة البيانات بحثاً عن جهات الاتصال المكررة...</span>
        </div>
      ) : (
        <div className="space-y-4 pt-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-[var(--accent-soft)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] flex items-center justify-between">
            <div>
              <span className="text-[11px] text-[var(--text-muted)] font-medium block">عدد مجموعات التكرار المكتشفة:</span>
              <span className="text-xl font-black text-[var(--text-main)] font-mono">
                <bdi dir="ltr">{data?.duplicate_groups_found || 0}</bdi>
              </span>
            </div>
            <GitMerge className="w-8 h-8 text-[var(--accent)] opacity-50" />
          </div>

          {data?.duplicate_groups_found === 0 ? (
            <div className="p-6 text-center text-n-400 bg-[var(--card-elevated)] rounded-2xl border border-[var(--border-subtle)]">
              <CheckCircle2 className="w-8 h-8 mx-auto text-[var(--ok)] mb-2" />
              <p className="font-semibold text-[var(--text-main)]">الدليل نظيف تماماً!</p>
              <p className="text-[11px] text-n-400 mt-1">لا توجد أي أرقام أو مجموعات مكررة حالياً.</p>
            </div>
          ) : (
            <div className="space-y-2">
              <span className="text-[11px] text-n-300 font-medium block">
                عينة من المكررات التي سيتم دمجها (الاسم المحتفظ به مقابل الأسماء المحذوفة):
              </span>
              <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                {(data?.samples || []).map((s, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[var(--accent)] font-bold" dir="ltr">
                        {s.key}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] text-[var(--ok)] font-semibold">
                        سيتم الاحتفاظ بـ: {s.kept}
                      </span>
                    </div>
                    <p className="text-[11px] text-n-400">
                      الصفوف المكررة التي ستُدمج مراجعها وتُحذف: {s.removed.join(' ، ')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-full bg-[var(--card-surface)] text-[var(--text-main)] text-xs font-semibold transition-all"
            >
              إغلاق
            </button>
            {data && data.duplicate_groups_found > 0 && (
              <button
                type="button"
                disabled={isMerging}
                onClick={handleConfirmMerge}
                className="min-h-[44px] px-5 rounded-full bg-[var(--primary)] hover:opacity-90 text-white text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
              >
                {isMerging ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري الدمج الشامل...</span>
                  </>
                ) : (
                  <>
                    <GitMerge className="w-3.5 h-3.5" />
                    <span>تأكيد دمج {data.duplicate_groups_found} مكرراً الآن</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
};
