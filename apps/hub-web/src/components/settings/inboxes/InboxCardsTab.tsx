'use client';

/**
 * تبويب «الصناديق» (إعادة هيكلة إدارة الصناديق، المرحلة 2 — اللوحة
 * المعتمدة): ترويسة + زر «إضافة صندوق جديد» كبير، شريط تنبيه للخطوط
 * غير المرتبطة بأي صندوق (مع إنشاء صندوق بهذا الخط)، وشبكة بطاقات:
 * شريط علوي وترويسة ملوّنة بصبغة لون الصندوق، بلاطة أيقونة مملوءة
 * بالرمز الموحّد، شبكة بيانات نصية نظيفة 2×2 (نوع المحادثات / الخطوط /
 * الموظفون / المشرف) وصف كامل العرض «الإعدادات: وارث للإعدادات العامة»
 * أو «مخصص» — نص صريح بلا أي حبوب ملوّنة. الحذف: تأكيد ask() ثم حذف
 * مؤجل 6 ثوانٍ مع «تراجع» (لا يُستدعى الخادم إلا بانقضاء المهلة).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Pencil, PhoneCall, Plus, Settings2, Trash2, UserCheck, Users } from 'lucide-react';
import { useOverlay } from '../../overlay/OverlayProvider';
import { notify } from '../../overlay/notify';
import { InboxIcon } from './InboxIcon';
import { InboxFormDialog, type InboxDialogState } from './InboxFormDialog';
import {
  INBOX_FILTER_LABELS,
  apiJson,
  emitInboxesUpdated,
  fetchInboxesAdmin,
  fetchLineOptions,
  fetchStaffOptions,
  lineDisplayName,
  policyHasCustomSections,
  type InboxAdminItem,
  type LineOptionFull,
  type StaffOption,
} from './inboxAdminShared';

const UNDO_WINDOW_MS = 6000;

function linesText(ib: InboxAdminItem): string {
  const names = ib.line_ids || [];
  if (names.length === 0) return 'بلا خطوط';
  if (names.length <= 2) return names.join('، ');
  return `${names.slice(0, 2).join('، ')} +${names.length - 2}`;
}

function MetaCell({
  icon,
  label,
  children,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <div className="min-w-0 py-[10px]">
      <span className="mb-[3px] flex items-center gap-1.5 text-[11.5px] font-semibold leading-[1.4] text-[var(--text-muted)]">
        {icon}
        {label}
      </span>
      <span className="block truncate text-[13.5px] font-semibold leading-[1.55] text-[var(--text-main)]" title={title}>
        {children}
      </span>
    </div>
  );
}

export function InboxCardsTab() {
  const { ask } = useOverlay();
  const [inboxes, setInboxes] = useState<InboxAdminItem[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [lines, setLines] = useState<LineOptionFull[]>([]);
  const [customById, setCustomById] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<InboxDialogState>(null);

  // الحذف المؤجل: البطاقة تُخفى فوراً ولا يُحذف من الخادم إلا بانقضاء المهلة
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<InboxAdminItem | null>(null);
  const deleteTimerRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ibs, stf, lns] = await Promise.all([
        fetchInboxesAdmin(),
        fetchStaffOptions().catch(() => [] as StaffOption[]),
        fetchLineOptions().catch(() => [] as LineOptionFull[]),
      ]);
      setInboxes(ibs);
      setStaff(stf);
      setLines(lns);
      // وارث أم مخصص: أي قسم سياسات مخزّن غير فارغ عند الصندوق
      const entries = await Promise.all(
        ibs.map(async (ib) => {
          try {
            const pol = await apiJson(`/api/inboxes/${ib.id}/policy`);
            return [ib.id, policyHasCustomSections(pol)] as const;
          } catch {
            return [ib.id, false] as const;
          }
        })
      );
      setCustomById(Object.fromEntries(entries));
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الصناديق');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => {
      if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
    },
    []
  );

  const staffById = new Map(staff.map((s) => [s.id, s]));
  const linkedInstances = new Set(inboxes.flatMap((ib) => ib.line_ids || []));
  const unlinkedLines = lines.filter((l) => !linkedInstances.has(l.instance_name));
  const visibleInboxes = inboxes.filter((ib) => !hiddenIds.has(ib.id));

  const commitDelete = useCallback(async (ib: InboxAdminItem) => {
    setPendingDelete(null);
    deleteTimerRef.current = null;
    try {
      await apiJson(`/api/inboxes/${ib.id}`, 'DELETE');
      setInboxes((prev) => prev.filter((x) => x.id !== ib.id));
      setHiddenIds((prev) => {
        const next = new Set(prev);
        next.delete(ib.id);
        return next;
      });
      emitInboxesUpdated();
      notify({ kind: 'success', title: 'تم حذف الصندوق', body: ib.name_ar });
    } catch (e: any) {
      setHiddenIds((prev) => {
        const next = new Set(prev);
        next.delete(ib.id);
        return next;
      });
      notify({ kind: 'error', title: 'تعذر حذف الصندوق', body: e?.message || ib.name_ar });
    }
  }, []);

  const requestDelete = async (ib: InboxAdminItem) => {
    const res = await ask({
      title: 'حذف الصندوق',
      body: 'سيتم حذف الصندوق نهائياً. لن تُحذف المحادثات؛ تبقى في الأرشيف ويُلغى ربط الخطوط فقط.',
      confirmLabel: 'حذف الصندوق',
      cancelLabel: 'إلغاء',
      danger: true,
    });
    if (!res.confirmed) return;
    // صندوق آخر قيد الحذف المؤجل: نُنفّذ حذفه فوراً قبل بدء مهلة الجديد
    if (pendingDelete && deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      void commitDelete(pendingDelete);
    }
    setHiddenIds((prev) => new Set(prev).add(ib.id));
    setPendingDelete(ib);
    deleteTimerRef.current = window.setTimeout(() => void commitDelete(ib), UNDO_WINDOW_MS);
  };

  const undoDelete = () => {
    if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
    deleteTimerRef.current = null;
    if (pendingDelete) {
      setHiddenIds((prev) => {
        const next = new Set(prev);
        next.delete(pendingDelete.id);
        return next;
      });
      setPendingDelete(null);
    }
  };

  return (
    <div dir="rtl">
      {/* الترويسة */}
      <div className="border-b-2 border-[var(--border-subtle)] pb-2.5">
        <h2 className="flex items-center gap-[9px] text-[17px] font-extrabold text-[var(--text-main)]">
          <InboxIcon className="h-5 w-5 text-[var(--accent)]" />
          الصناديق
        </h2>
        <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
          جميع صناديق المحادثات. عدّل أو احذف أي صندوق، أو أنشئ صندوقاً جديداً.
        </p>
      </div>

      <div className="mt-4 flex justify-start">
        <button
          type="button"
          onClick={() => setDialog({ mode: 'create' })}
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 text-[15px] font-bold text-white shadow-md transition-opacity hover:opacity-90"
        >
          <Plus className="h-5 w-5" aria-hidden />
          إضافة صندوق جديد
        </button>
      </div>

      {/* خطوط غير مرتبطة بأي صندوق */}
      {unlinkedLines.map((l) => (
        <div
          key={l.id}
          className="mt-3 flex flex-wrap items-center gap-2.5 rounded-[10px] border border-amber-500/40 bg-amber-500/10 px-3.5 py-[9px] text-[13.5px] font-semibold text-[var(--text-main)]"
        >
          <span className="h-2 w-2 flex-none rounded-full bg-amber-500" aria-hidden />
          <span>الخط «{lineDisplayName(l)}» غير مرتبط بأي صندوق حالياً.</span>
          <button
            type="button"
            onClick={() => setDialog({ mode: 'create', presetLineInstance: l.instance_name })}
            className="ms-auto min-h-9 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13px] font-bold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            إنشاء صندوق بهذا الخط
          </button>
        </div>
      ))}

      {/* الشبكة */}
      {loading ? (
        <p className="mt-6 text-sm text-[var(--text-muted)]">جارٍ تحميل الصناديق…</p>
      ) : error ? (
        <div className="mt-6 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5 text-center">
          <p className="text-sm font-semibold text-[var(--bad)]">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 min-h-10 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] px-4 text-[13.5px] font-bold text-[var(--text-main)]"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : visibleInboxes.length === 0 ? (
        <p className="mt-6 py-4 text-center text-[13.5px] text-[var(--text-muted)]">
          لا توجد صناديق بعد — أنشئ أول صندوق من زر «إضافة صندوق جديد».
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(258px,1fr))] gap-3.5">
          {visibleInboxes.map((ib) => {
            const supervisor = ib.supervisor_id ? staffById.get(ib.supervisor_id) : undefined;
            const supInitial = (supervisor?.full_name || '؟').trim().charAt(0);
            return (
              <article
                key={ib.id}
                className="flex flex-col overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="h-1 flex-none" style={{ background: ib.color_hex }} aria-hidden />
                <div
                  className="flex items-start gap-3 border-b border-[var(--border-subtle)] px-4 pb-[13px] pt-3.5"
                  style={{ background: `color-mix(in srgb, ${ib.color_hex} 10%, var(--card-bg))` }}
                >
                  <span
                    className="grid h-10 w-10 flex-none place-items-center rounded-[11px] text-white shadow"
                    style={{ background: ib.color_hex }}
                    aria-hidden
                  >
                    <InboxIcon className="h-[21px] w-[21px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[15px] font-extrabold leading-[1.5] text-[var(--text-main)]">{ib.name_ar}</h3>
                    <p className="min-h-5 truncate text-[13px] leading-[1.6] text-[var(--text-muted)]" title={ib.description || undefined}>
                      {ib.description || 'بدون وصف'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-1 flex-col px-4 pb-4">
                  <div className="grid grid-cols-2 [&>*:nth-child(odd)]:border-e [&>*:nth-child(odd)]:border-[var(--border-subtle)] [&>*:nth-child(odd)]:pe-3 [&>*:nth-child(even)]:ps-3 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[var(--border-subtle)]">
                    <MetaCell icon={<MessageSquare className="h-3.5 w-3.5" aria-hidden />} label="نوع المحادثات">
                      {INBOX_FILTER_LABELS[ib.filter_type] || ib.filter_type}
                    </MetaCell>
                    <MetaCell icon={<PhoneCall className="h-3.5 w-3.5" aria-hidden />} label="الخطوط" title={(ib.line_ids || []).join('، ')}>
                      {linesText(ib)}
                    </MetaCell>
                    <MetaCell icon={<Users className="h-3.5 w-3.5" aria-hidden />} label="الموظفون">
                      {ib.staff_count} {ib.staff_count === 1 ? 'موظف' : 'موظفين'}
                    </MetaCell>
                    <MetaCell icon={<UserCheck className="h-3.5 w-3.5" aria-hidden />} label="المشرف">
                      {supervisor ? (
                        <span className="flex items-center gap-[7px]">
                          <span className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full bg-[var(--card-surface)] text-[10px] font-extrabold text-[var(--text-muted)]" aria-hidden>
                            {supInitial}
                          </span>
                          <span className="truncate">{supervisor.full_name}</span>
                        </span>
                      ) : (
                        <span className="font-medium text-[var(--text-muted)]">غير مُسند</span>
                      )}
                    </MetaCell>
                  </div>
                  <div className="border-t border-[var(--border-subtle)] px-0.5">
                    <MetaCell icon={<Settings2 className="h-3.5 w-3.5" aria-hidden />} label="الإعدادات">
                      {customById[ib.id] ? 'مخصص' : 'وارث للإعدادات العامة'}
                    </MetaCell>
                  </div>

                  <div className="mt-auto flex gap-2 border-t border-[var(--border-subtle)] pt-2">
                    <button
                      type="button"
                      onClick={() => setDialog({ mode: 'edit', inbox: ib })}
                      aria-label={`تعديل ${ib.name_ar}`}
                      title="تعديل"
                      className="grid h-[38px] min-w-[38px] place-items-center rounded-lg border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-2.5 text-[var(--text-muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => void requestDelete(ib)}
                      aria-label={`حذف ${ib.name_ar}`}
                      title="حذف"
                      className="grid h-[38px] min-w-[38px] place-items-center rounded-lg border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-2.5 text-[var(--text-muted)] transition-colors hover:border-[var(--bad)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* توست التراجع عن الحذف */}
      {pendingDelete && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
          <div className="pointer-events-auto flex items-center gap-4 rounded-[10px] bg-[#221d33] px-5 py-2.5 text-sm font-bold text-white shadow-2xl">
            <span>تم حذف الصندوق «{pendingDelete.name_ar}»</span>
            <button
              type="button"
              onClick={undoDelete}
              className="min-h-9 rounded-lg px-2 font-extrabold text-[#c4a1ff] hover:underline"
            >
              تراجع
            </button>
          </div>
        </div>
      )}

      <InboxFormDialog
        state={dialog}
        inboxes={inboxes}
        staff={staff}
        lines={lines}
        onClose={() => setDialog(null)}
        onSaved={() => void load()}
      />
    </div>
  );
}
