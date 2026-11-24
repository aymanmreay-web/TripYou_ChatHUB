'use client';

/**
 * نافذة الحذف النهائي على خطوتين (HUB-103، القسم 16-هـ).
 * رُحّلت في المرحلة 2 إلى Dialog الموحّد (components/overlay) بدل
 * Modal الصندوق، دون أي تغيير في منطق الخطوتين أو الرمز أو الكلمة
 * المكتوبة. لم تُبنَ على ask() لأن خطوتها الأولى تصدر رمزاً من الخادم
 * قبل التأكيد، وهو تدفق أغنى من تأكيد ask القياسي (انظر HANDOFF المرحلة 2).
 * WP10 (ج-12): تحقّق — النافذة على Dialog الموحّد فعلاً، وترويستها
 * اصطفت على معيار WindowHeader؛ لا بقايا Modal هنا.
 */
import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { Dialog } from '../overlay/Dialog';
import { WindowHeader } from '../overlay/WindowHeader';
import { trashApi } from '../../lib/trash/trashApi';
import { PURGE_TYPED_WORD, type TrashItem } from '../../lib/trash/types';
import { toast } from '../common/Toaster';

interface Props {
  item: TrashItem | null;
  onClose: () => void;
  onPurged: (id: string) => void;
}

export function PurgeConfirm({ item, onClose, onPurged }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [token, setToken] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (item) {
      setStep(1);
      setToken(null);
      setTyped('');
      setError(null);
    }
  }, [item]);

  if (!item) return null;

  const requestToken = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await trashApi.requestPurge(item.id);
      setToken(res.token);
      setStep(2);
    } catch (e: any) {
      setError(e?.message || 'تعذر إصدار رمز التأكيد');
    } finally {
      setBusy(false);
    }
  };

  const execute = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      await trashApi.executePurge(item.id, token, typed);
      toast({ title: 'تم الحذف النهائي', body: item.title_snapshot || item.entity_id, kind: 'success' });
      onPurged(item.id);
      onClose();
    } catch (e: any) {
      setError(e?.message || 'تعذر تنفيذ الحذف النهائي');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={!!item}
      onClose={() => onClose()}
      ariaLabel="تأكيد الحذف النهائي"
      panelClassName="max-w-md rounded-3xl p-5"
      title={
        <WindowHeader
          icon={<AlertTriangle className="h-5 w-5" aria-hidden />}
          tone="danger"
          title="حذف نهائي لا رجعة فيه"
        />
      }
    >
      <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
        العنصر: <b className="text-[var(--text-main)]">{item.title_snapshot || item.entity_id}</b>
        <br />
        الحذف من المنصة لا يحذف الرسائل من واتساب نفسه. سيبقى أثر في سجل التدقيق (من حذف ومتى) ولا يُحذف هذا الأثر.
      </p>

      {step === 1 ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-[var(--text-main)]">الخطوة 1 من 2: اطلب رمز تأكيد قصير الصلاحية (10 دقائق) للمتابعة.</p>
          {error && <p role="alert" className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--bad)]">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={requestToken} className="min-h-[44px] flex-1 rounded-full bg-[var(--bad)] px-4 font-semibold text-white disabled:opacity-50">
              {busy ? 'جارٍ الإصدار…' : 'إصدار رمز التأكيد'}
            </button>
            <button type="button" onClick={onClose} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)]">إلغاء</button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <label className="block text-sm text-[var(--text-main)]" htmlFor="purge-typed">
            الخطوة 2 من 2: اكتب كلمة «{PURGE_TYPED_WORD}» للتأكيد النهائي
          </label>
          <input
            id="purge-typed"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[var(--text-main)]"
            autoComplete="off"
          />
          {error && <p role="alert" className="rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--bad)]">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || typed.trim() !== PURGE_TYPED_WORD}
              onClick={execute}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--bad)] px-4 font-semibold text-white disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              {busy ? 'جارٍ الحذف…' : 'حذف نهائي'}
            </button>
            <button type="button" onClick={onClose} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)]">إلغاء</button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
