'use client';

/**
 * نافذة «إنشاء نشاط» الموحّدة (محاكاة المالك 2026-12-01): نافذة واحدة
 * لكل الأنواع — مهمة / اجتماع / مكالمة — بالحقول نفسها: النوع،
 * العنوان، المسند إليه، الاستحقاق، و«مرتبط بـ» (المحادثة/الجهة).
 * مهمة ومكالمة تُحفظان عبر نظام المهام (المكالمة مهمة اتصال مجدولة —
 * الاتصال الفعلي من أزرار المكالمة في المحادثة)، والاجتماع عبر نظام
 * الاجتماعات بمدعوّ واحد (المسند إليه). حدود صادقة: نموذج الاجتماعات
 * لا يحمل رابط محادثة، فيظهر «مرتبط بـ» سياقاً للعرض فقط عنده.
 */
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Dialog } from '../overlay/Dialog';
import { WindowHeader } from '../overlay/WindowHeader';
import { Button } from '../ui';
import { Segmented } from '../ui/Segmented';
import { tasksApi } from '../../lib/tasks/tasksApi';
import { notify } from '../overlay/notify';

export type ActivityKind = 'task' | 'meeting' | 'call';

export interface CreateActivityDialogProps {
  open: boolean;
  onClose: () => void;
  conversationId?: string | null;
  contactId?: string | null;
  /** اسم المحادثة/الجهة المرتبطة كما يظهر في حقل «مرتبط بـ» */
  linkedLabel?: string | null;
  onCreated?: (kind: ActivityKind) => void;
}

const KIND_LABEL: Record<ActivityKind, string> = {
  task: 'مهمة',
  meeting: 'اجتماع',
  call: 'مكالمة',
};

export function CreateActivityDialog({
  open, onClose, conversationId = null, contactId = null, linkedLabel = null, onCreated,
}: CreateActivityDialogProps) {
  const [kind, setKind] = useState<ActivityKind>('task');
  const [title, setTitle] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('11:00');
  const [staff, setStaff] = useState<{ id: string; full_name: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind('task');
    setTitle('');
    setAssigneeId('');
    // افتراضي: غداً 11:00 بالتوقيت المحلي
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(11, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    setDueDate(`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`);
    setDueTime('11:00');
    fetch('/api/staff')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.data)) setStaff(d.data.map((x: any) => ({ id: x.id, full_name: x.full_name })));
      })
      .catch(() => {});
  }, [open ]);

  const submit = async () => {
    const t = title.trim();
    if (!t || saving) return;
    const dm = dueDate.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    const tm = dueTime.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!dm || !tm) {
      notify({ title: 'حدّد موعد الاستحقاق بصيغة يوم/شهر/سنة وساعة', kind: 'error' });
      return;
    }
    const dueLocal = new Date(Number(dm[3]), Number(dm[2]) - 1, Number(dm[1]), Number(tm[1]), Number(tm[2]));
    if (Number.isNaN(dueLocal.getTime())) {
      notify({ title: 'موعد الاستحقاق غير صالح', kind: 'error' });
      return;
    }
    const dueIso = dueLocal.toISOString();
    setSaving(true);
    try {
      if (kind === 'meeting') {
        const end = new Date(dueLocal.getTime() + 30 * 60000).toISOString();
        const r = await fetch('/api/meetings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: t,
            starts_at: dueIso,
            ends_at: end,
            invitee_ids: assigneeId ? [assigneeId] : [],
          }),
        });
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error || 'تعذّر إنشاء الاجتماع');
      } else {
        await tasksApi.create({
          title: kind === 'call' ? `مكالمة: ${t}` : t,
          assignee_id: assigneeId || null,
          due_at: dueIso,
          conversation_id: conversationId,
          contact_id: contactId,
        });
      }
      notify({ title: `أُنشئ النشاط (${KIND_LABEL[kind]})`, kind: 'success' });
      onCreated?.(kind);
      onClose();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر إنشاء النشاط', kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 text-list text-[var(--text-main)] outline-none focus:border-[var(--primary)]';

  return (
    <Dialog open={open} onClose={onClose} ariaLabel="إنشاء نشاط" panelClassName="max-w-md rounded-3xl p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <WindowHeader title="إنشاء نشاط" />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="flex min-h-[40px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-[var(--text-muted)]"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="space-y-3" dir="rtl">
        <div>
          <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">نوع النشاط</span>
          <Segmented
            block
            ariaLabel="نوع النشاط"
            value={kind}
            onChange={(v) => setKind(v as ActivityKind)}
            options={[
              { value: 'task', label: 'مهمة' },
              { value: 'meeting', label: 'اجتماع' },
              { value: 'call', label: 'مكالمة' },
            ]}
          />
        </div>
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">العنوان</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="مثال: متابعة الحجز" />
        </label>
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">المسند إليه</span>
          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={inputCls}>
            <option value="">— غير مسند —</option>
            {staff.map((x) => (
              <option key={x.id} value={x.id}>{x.full_name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">الاستحقاق</span>
          <span className="flex gap-2">
            <input value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={inputCls} dir="ltr" inputMode="numeric" placeholder="27/12/2026" aria-label="تاريخ الاستحقاق" />
            <input value={dueTime} onChange={(e) => setDueTime(e.target.value)} className={`${inputCls} max-w-[110px]`} dir="ltr" inputMode="numeric" placeholder="11:00" aria-label="وقت الاستحقاق" />
          </span>
        </label>
        {linkedLabel && (
          <div>
            <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">مرتبط بـ</span>
            <div className="flex min-h-[40px] items-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-list text-[var(--text-main)]">
              {linkedLabel}
            </div>
          </div>
        )}
        <div className="flex gap-2 pt-1">
          <Button variant="primary" onClick={() => void submit()} disabled={!title.trim() || saving} className="flex-1 min-h-[40px]">
            {saving ? 'جارٍ الإنشاء…' : 'إنشاء النشاط'}
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={saving} className="min-h-[40px]">
            إلغاء
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
