'use client';
/**
 * @task زر «إضافة خط واتس جديد» ونافذته الموحدة في قنوات التواصل
 * (طارئ 2026-12-22): اسم تقني ومسمّى داخلي ورقم دولي بحقول فارغة
 * وأمثلة شكلية فقط، تحقق فوري بنفس قواعد الخادم، إنشاء عبر
 * POST /api/evolution/instances ثم فتح نافذة QR/الإقران فوراً.
 * أيقونات Lucide وحدها، أرقام غربية معزولة، أخطاء موحدة صادقة.
 */
import React, { useMemo, useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Dialog } from '../../../design-system/windows';
import { Button } from '../../../design-system/shared';
import { apiFetch } from '../../../lib/apiFetch';
import { validateCreateLine, type CreateLineInput } from '../../../lib/lines/createLine';
import { notify } from '../../overlay/notify';
import { LineConnectDialog, type ConnectTarget } from './LineConnectDialog';

const EMPTY: CreateLineInput = { instanceName: '', titleAr: '', phone: '' };

const FIELDS: {
  key: keyof CreateLineInput;
  label: string;
  placeholder: string;
  dir: 'ltr' | 'rtl';
  autoComplete: string;
}[] = [
  { key: 'instanceName', label: 'الاسم التقني', placeholder: 'SalesNew', dir: 'ltr', autoComplete: 'off' },
  { key: 'titleAr', label: 'المسمّى الداخلي', placeholder: 'خط المبيعات الجديد', dir: 'rtl', autoComplete: 'off' },
  { key: 'phone', label: 'الرقم الدولي', placeholder: '+9639xxxxxxxx', dir: 'ltr', autoComplete: 'tel' },
];

export function AddWhatsAppLine({ onCreated }: { onCreated?: () => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<CreateLineInput>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<keyof CreateLineInput, boolean>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<ConnectTarget | null>(null);

  const validation = useMemo(() => validateCreateLine(form), [form]);
  const fieldError = (key: keyof CreateLineInput) =>
    touched[key] && !validation.ok && validation.field === key ? validation.error : null;

  const reset = () => {
    setForm(EMPTY);
    setTouched({});
    setServerError(null);
  };

  const submit = async () => {
    setTouched({ instanceName: true, titleAr: true, phone: true });
    if (!validation.ok || busy) return;
    setBusy(true);
    setServerError(null);
    try {
      const res = await apiFetch('/api/evolution/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `تعذر إنشاء الخط (${res.status})`);
      const line = data.line ?? {};
      setOpen(false);
      reset();
      notify({ title: `أُنشئ الخط «${line.titleAr ?? form.titleAr}» — امسح الرمز لربطه`, kind: 'success' });
      setTarget({
        instanceName: line.instanceName ?? form.instanceName.trim(),
        titleAr: line.titleAr ?? form.titleAr.trim(),
        qrBase64: line.qrBase64 ?? null,
        pairingCode: line.pairingCode ?? null,
      });
      onCreated?.();
    } catch (e: any) {
      setServerError(e?.message || 'تعذر إنشاء الخط');
      notify({ title: e?.message || 'تعذر إنشاء الخط', kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button icon={Plus} onClick={() => setOpen(true)}>
        إضافة خط واتس جديد
      </Button>

      <Dialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="إضافة خط واتس جديد"
        size="sm"
        footer={
          <>
            <Button
              icon={busy ? Loader2 : Plus}
              disabled={busy || !validation.ok}
              onClick={() => void submit()}
            >
              {busy ? 'جارٍ الإنشاء…' : 'إنشاء الخط وربطه'}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </>
        }
      >
        <div dir="rtl" className="flex flex-col gap-4">
          {FIELDS.map((f) => {
            const err = fieldError(f.key);
            return (
              <label key={f.key} className="flex flex-col gap-1.5 text-sm font-medium">
                {f.label}
                <input
                  value={form[f.key]}
                  dir={f.dir}
                  autoComplete={f.autoComplete}
                  placeholder={f.placeholder}
                  data-autofocus={f.key === 'instanceName' ? true : undefined}
                  aria-invalid={err ? true : undefined}
                  onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                  onBlur={() => setTouched((s) => ({ ...s, [f.key]: true }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void submit();
                  }}
                  className="rounded-xl border px-3 py-2.5 text-base font-normal outline-none"
                  style={{
                    background: 'var(--ds-surface)',
                    color: 'var(--ds-text)',
                    borderColor: err ? 'var(--ds-danger)' : 'var(--ds-border)',
                    textAlign: f.dir === 'ltr' ? 'left' : 'right',
                  }}
                />
                {err && (
                  <span className="text-xs font-medium" style={{ color: 'var(--ds-danger)' }} role="alert">
                    {err}
                  </span>
                )}
              </label>
            );
          })}
          {serverError && (
            <p className="text-sm font-medium" style={{ color: 'var(--ds-danger)' }} role="alert">
              {serverError}
            </p>
          )}
        </div>
      </Dialog>

      <LineConnectDialog
        target={target}
        onClose={() => setTarget(null)}
        onConnected={onCreated}
      />
    </>
  );
}
