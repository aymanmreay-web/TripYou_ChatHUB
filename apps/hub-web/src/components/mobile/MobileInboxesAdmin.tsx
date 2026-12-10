'use client';

/**
 * إدارة الصناديق للجوال (إعادة هيكلة إدارة الصناديق، المرحلة 4 — اللوحة
 * المعتمدة، إطار الجوال): نفس التبويبات الثلاثة لسطح المكتب مبسّطة —
 * «الصناديق» (بطاقات بعرض كامل + زر إنشاء كبير + حذف مؤجل مع تراجع)،
 * «إعدادات عامة» (مكوّن سطح المكتب نفسه GeneralSettingsTab — يتصرّف
 * بشكل سليم عند عرض الجوال)، و«إعدادات مخصصة» (بطاقة ترويسة هي منتقي
 * التبديل + شريط تبويبات داخلية قابل للتمرير أفقياً بتدرّج تلاشٍ عند
 * حافة التمرير المتبقي وتمرير تلقائي للتبويب المحدد، بلا أي تجاوز
 * أفقي للصفحة). نموذج الإنشاء/التعديل ومحرّر قواعد الاستجابة شاشات
 * كاملة بشريط حفظ ثابت أسفلها يحترم رمزي عقد الشريط السفلي
 * (--tabbar-h / --bottom-inset).
 *
 * البيانات من واجهات المرحلتين 1 و3 نفسها عبر inboxAdminShared —
 * وقراءة الموظفين من /api/staff عبر .data حصراً (نمط القراءة الخاطئ
 * القديم الذي أبقى قائمة الموظفين فارغة دائماً زال مع هذا الاستبدال).
 * كل الأسطح بمتغيرات CSS حصراً — لا أسطح بيضاء مثبّتة (سلامة الوضع الداكن).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  ChevronDown,
  MessageSquare,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { LoadNote } from './adminKit';
import { GeneralSettingsTab } from '../settings/inboxes/GeneralSettingsTab';
import { InboxIcon } from '../settings/inboxes/InboxIcon';
import { ModernColorPicker } from '../common/ModernColorPicker';
import { TagPicker } from '../tags/TagPicker';
import type { CategorizedTag, TagCategoryDef } from '../../lib/tags/grouping';
import {
  INBOX_COLOR_SWATCHES,
  INBOX_FILTER_LABELS,
  apiJson,
  emitInboxesUpdated,
  fetchInboxMembers,
  fetchInboxesAdmin,
  fetchLineOptions,
  fetchStaffOptions,
  lineDisplayName,
  policyHasCustomSections,
  type InboxAdminItem,
  type InboxFilterType,
  type InboxMemberFull,
  type LineOptionFull,
  type StaffOption,
} from '../settings/inboxes/inboxAdminShared';
import {
  InlineNumberField,
  LockNote,
  POLICY_ACTION_LABELS,
  StepperField,
  Switch,
  ToggleRow,
  cardCls,
  eventDetailsSummary,
  formatEventTime,
  formatRelativeTime,
  useSystemTimezoneLabel,
} from '../settings/inboxes/inboxSettingsUi';

/** fetch يرمي خطأ يحمل حالة HTTP — حذف القواعد يحتاج تمييز 409 (سلسلة التدقيق) */
async function apiStatus(path: string, method = 'GET', body?: unknown): Promise<any> {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err: any = new Error(json?.error || `خطأ ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return json;
}

function sectionIsEmpty(v: any): boolean {
  return v === null || v === undefined || (typeof v === 'object' && Object.keys(v).length === 0);
}

function linesText(ib: InboxAdminItem): string {
  const names = ib.line_ids || [];
  if (names.length === 0) return 'بلا خطوط';
  if (names.length <= 2) return names.join('، ');
  return `${names.slice(0, 2).join('، ')} +${names.length - 2}`;
}

const inputCls =
  'min-h-[44px] w-full rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]';
const labelCls = 'mb-[5px] block text-[12.5px] font-extrabold text-[var(--text-muted)]';
const primaryBtnCls =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] bg-[var(--accent)] px-4 text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-50';
const ghostBtnCls =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13px] font-bold text-[var(--text-main)] transition-colors disabled:opacity-50';

type TopTabKey = 'inboxes' | 'general' | 'custom';
const TOP_TABS: { key: TopTabKey; label: string }[] = [
  { key: 'inboxes', label: 'الصناديق' },
  { key: 'general', label: 'إعدادات عامة' },
  { key: 'custom', label: 'إعدادات مخصصة' },
];

type MobileFormState =
  | { mode: 'create'; presetLineInstance?: string }
  | { mode: 'edit'; inbox: InboxAdminItem }
  | null;

/* ═══════════════ شريط الحفظ الثابت أسفل الشاشات الكاملة ═══════════════ */

function StickySaveBar({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex-none border-t border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 pt-2.5"
      style={{ paddingBottom: 'calc(var(--bottom-inset) + 8px)' }}
    >
      {children}
    </div>
  );
}

/** هيكل شاشة كاملة للجوال (نموذج/محرّر): ترويسة + جسم ممرّر + شريط سفلي ثابت */
function FullScreenForm({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-main)] lg:hidden" dir="rtl" role="dialog" aria-modal="true" aria-label={title}>
      <header className="flex h-[52px] flex-none items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--card-bg)] px-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-full text-[var(--text-main)]"
        >
          <X className="h-[22px] w-[22px]" aria-hidden />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-bold text-[var(--text-main)]">{title}</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3.5">{children}</div>
      <StickySaveBar>{footer}</StickySaveBar>
    </div>
  );
}

/* ═══════════════ المضيف: التبويبات الثلاثة ═══════════════ */

export function MobileInboxesAdmin({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<TopTabKey>('inboxes');
  const [inboxes, setInboxes] = useState<InboxAdminItem[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [lines, setLines] = useState<LineOptionFull[]>([]);
  const [customById, setCustomById] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<MobileFormState>(null);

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

  const subtitle = `${inboxes.length} ${inboxes.length === 1 ? 'صندوق' : 'صناديق'} · ${staff.length} ${
    staff.length === 1 ? 'موظف' : 'موظفين'
  }`;

  const body = (
    <div dir="rtl" className="min-w-0">
      {/* شريط التبويبات الثلاثة — نمط اللوحة (مجزّأ) */}
      <div
        className="grid grid-cols-3 gap-1 rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-[5px] shadow-sm"
        role="tablist"
        aria-label="أقسام إدارة الصناديق"
      >
        {TOP_TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.key)}
              className={`relative min-h-[44px] rounded-[9px] px-1 py-2 text-center text-[12.5px] leading-[1.4] transition-colors ${
                active ? 'font-extrabold text-[var(--accent)]' : 'font-bold text-[var(--text-muted)]'
              }`}
              style={active ? { background: 'color-mix(in srgb, var(--accent) 12%, var(--card-bg))' } : undefined}
            >
              {t.label}
              {active && (
                <span className="absolute inset-x-[26%] bottom-1 h-[3px] rounded-full bg-[var(--accent)]" aria-hidden />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3.5">
        {tab === 'inboxes' && (
          <MobileInboxCards
            inboxes={inboxes}
            staff={staff}
            lines={lines}
            customById={customById}
            loading={loading}
            error={error}
            onReload={() => void load()}
            onCreate={(presetLineInstance) => setForm({ mode: 'create', presetLineInstance })}
            onEdit={(ib) => setForm({ mode: 'edit', inbox: ib })}
            onDeleted={(id) => setInboxes((prev) => prev.filter((x) => x.id !== id))}
          />
        )}
        {tab === 'general' && <GeneralSettingsTab />}
        {tab === 'custom' && (
          <MobileCustomSettings
            inboxes={inboxes}
            staff={staff}
            lines={lines}
            loading={loading}
            error={error}
            onReload={() => void load()}
            onEditInbox={(ib) => setForm({ mode: 'edit', inbox: ib })}
          />
        )}
      </div>

      {form && (
        <MobileInboxForm
          state={form}
          inboxes={inboxes}
          staff={staff}
          lines={lines}
          onClose={() => setForm(null)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );

  if (embedded) return body;

  return (
    <MobileScreen title="إدارة الصناديق" subtitle={subtitle} onBack={() => router.back()}>
      <div className="px-3.5 pb-5 pt-3">{body}</div>
    </MobileScreen>
  );
}

/* ═══════════════ أ) تبويب «الصناديق»: البطاقات ═══════════════ */

const UNDO_WINDOW_MS = 6000;

function MobileInboxCards({
  inboxes,
  staff,
  lines,
  customById,
  loading,
  error,
  onReload,
  onCreate,
  onEdit,
  onDeleted,
}: {
  inboxes: InboxAdminItem[];
  staff: StaffOption[];
  lines: LineOptionFull[];
  customById: Record<string, boolean>;
  loading: boolean;
  error: string | null;
  onReload: () => void;
  onCreate: (presetLineInstance?: string) => void;
  onEdit: (ib: InboxAdminItem) => void;
  onDeleted: (id: string) => void;
}) {
  const { ask } = useOverlay();
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<InboxAdminItem | null>(null);
  const deleteTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
    },
    []
  );

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const linkedInstances = new Set(inboxes.flatMap((ib) => ib.line_ids || []));
  const unlinkedLines = lines.filter((l) => !linkedInstances.has(l.instance_name));
  const visibleInboxes = inboxes.filter((ib) => !hiddenIds.has(ib.id));

  const commitDelete = useCallback(
    async (ib: InboxAdminItem) => {
      setPendingDelete(null);
      deleteTimerRef.current = null;
      try {
        await apiJson(`/api/inboxes/${ib.id}`, 'DELETE');
        onDeleted(ib.id);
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
    },
    [onDeleted]
  );

  const requestDelete = async (ib: InboxAdminItem) => {
    const res = await ask({
      title: 'حذف الصندوق',
      body: 'سيتم حذف الصندوق نهائياً. لن تُحذف المحادثات؛ تبقى في الأرشيف ويُلغى ربط الخطوط فقط.',
      confirmLabel: 'حذف الصندوق',
      cancelLabel: 'إلغاء',
      danger: true,
    });
    if (!res.confirmed) return;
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
    <div>
      <button type="button" onClick={() => onCreate()} className={`${primaryBtnCls} w-full text-[15px]`} style={{ minHeight: 48 }}>
        <Plus className="h-5 w-5" aria-hidden />
        إضافة صندوق جديد
      </button>

      {unlinkedLines.map((l) => (
        <div
          key={l.id}
          className="mt-3 rounded-[10px] border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-[13.5px] font-semibold text-[var(--text-main)]"
        >
          <span className="flex items-center gap-2.5">
            <span className="h-2 w-2 flex-none rounded-full bg-amber-500" aria-hidden />
            <span className="min-w-0 flex-1">الخط «{lineDisplayName(l)}» غير مرتبط بأي صندوق حالياً.</span>
          </span>
          <button type="button" onClick={() => onCreate(l.instance_name)} className={`${ghostBtnCls} mt-2 w-full`}>
            إنشاء صندوق بهذا الخط
          </button>
        </div>
      ))}

      {loading ? (
        <div className="mt-4">
          <LoadNote />
        </div>
      ) : error ? (
        <div className="mt-4 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5 text-center">
          <p className="text-sm font-semibold text-[var(--bad)]">{error}</p>
          <button type="button" onClick={onReload} className={`${ghostBtnCls} mt-3`}>
            إعادة المحاولة
          </button>
        </div>
      ) : visibleInboxes.length === 0 ? (
        <p className="mt-6 py-4 text-center text-[13.5px] text-[var(--text-muted)]">
          لا توجد صناديق بعد — أنشئ أول صندوق من زر «إضافة صندوق جديد».
        </p>
      ) : (
        <div className="mt-3.5 space-y-3">
          {visibleInboxes.map((ib) => {
            const supervisor = ib.supervisor_id ? staffById.get(ib.supervisor_id) : undefined;
            return (
              <article key={ib.id} className="overflow-hidden rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-sm">
                <div className="h-1 flex-none" style={{ background: ib.color_hex }} aria-hidden />
                <div
                  className="flex items-start gap-3 border-b border-[var(--border-subtle)] px-3.5 pb-3 pt-3"
                  style={{ background: `color-mix(in srgb, ${ib.color_hex} 10%, var(--card-bg))` }}
                >
                  <span className="grid h-10 w-10 flex-none place-items-center rounded-[11px] text-white shadow" style={{ background: ib.color_hex }} aria-hidden>
                    <InboxIcon className="h-[21px] w-[21px]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[15px] font-extrabold leading-[1.5] text-[var(--text-main)]">{ib.name_ar}</h3>
                    <p className="truncate text-[13px] leading-[1.6] text-[var(--text-muted)]">{ib.description || 'بدون وصف'}</p>
                  </div>
                </div>
                <div className="px-3.5 pb-3.5">
                  <div className="grid grid-cols-2 [&>*:nth-child(odd)]:border-e [&>*:nth-child(odd)]:border-[var(--border-subtle)] [&>*:nth-child(odd)]:pe-3 [&>*:nth-child(even)]:ps-3 [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-[var(--border-subtle)]">
                    <MobileMetaCell icon={<MessageSquare className="h-3.5 w-3.5" aria-hidden />} label="نوع المحادثات">
                      {INBOX_FILTER_LABELS[ib.filter_type] || ib.filter_type}
                    </MobileMetaCell>
                    <MobileMetaCell icon={<PhoneCall className="h-3.5 w-3.5" aria-hidden />} label="الخطوط">
                      {linesText(ib)}
                    </MobileMetaCell>
                    <MobileMetaCell icon={<Users className="h-3.5 w-3.5" aria-hidden />} label="الموظفون">
                      {ib.staff_count} {ib.staff_count === 1 ? 'موظف' : 'موظفين'}
                    </MobileMetaCell>
                    <MobileMetaCell icon={<UserCheck className="h-3.5 w-3.5" aria-hidden />} label="المشرف">
                      {supervisor ? supervisor.full_name : <span className="font-medium text-[var(--text-muted)]">غير مُسند</span>}
                    </MobileMetaCell>
                  </div>
                  <div className="border-t border-[var(--border-subtle)]">
                    <MobileMetaCell icon={<Settings2 className="h-3.5 w-3.5" aria-hidden />} label="الإعدادات">
                      {customById[ib.id] ? 'مخصص' : 'وارث للإعدادات العامة'}
                    </MobileMetaCell>
                  </div>
                  <div className="mt-1 flex gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <button type="button" onClick={() => onEdit(ib)} className={`${ghostBtnCls} flex-1`}>
                      <Pencil className="h-4 w-4" aria-hidden />
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => void requestDelete(ib)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13px] font-bold text-[var(--text-main)] transition-colors hover:border-[var(--bad)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                      حذف
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-x-0 z-50 flex justify-center px-4" style={{ bottom: 'calc(var(--bottom-inset) + 12px)' }}>
          <div className="flex items-center gap-4 rounded-[10px] bg-[#221d33] px-4 py-2 text-sm font-bold text-white shadow-2xl">
            <span>تم حذف الصندوق «{pendingDelete.name_ar}»</span>
            <button type="button" onClick={undoDelete} className="min-h-9 rounded-lg px-2 font-extrabold text-[#c4a1ff]">
              تراجع
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MobileMetaCell({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 py-[10px]">
      <span className="mb-[3px] flex items-center gap-1.5 text-[11.5px] font-semibold leading-[1.4] text-[var(--text-muted)]">
        {icon}
        {label}
      </span>
      <span className="block truncate text-[13.5px] font-semibold leading-[1.55] text-[var(--text-main)]">{children}</span>
    </div>
  );
}

/* ═══════════════ ب) نموذج إنشاء/تعديل الصندوق — شاشة كاملة ═══════════════ */

interface MemberState {
  on: boolean;
  can_reply: boolean;
  can_assign: boolean;
}

function MobileInboxForm({
  state,
  inboxes,
  staff,
  lines,
  onClose,
  onSaved,
}: {
  state: NonNullable<MobileFormState>;
  inboxes: InboxAdminItem[];
  staff: StaffOption[];
  lines: LineOptionFull[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = state.mode === 'edit';
  const editInbox = state.mode === 'edit' ? state.inbox : null;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [filterType, setFilterType] = useState<InboxFilterType>('all');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [supervisorId, setSupervisorId] = useState('');
  const [color, setColor] = useState(INBOX_COLOR_SWATCHES[0]);
  const [lineIds, setLineIds] = useState<string[]>([]);
  const [members, setMembers] = useState<Record<string, MemberState>>({});
  const [copySourceId, setCopySourceId] = useState('');
  const [saving, setSaving] = useState(false);
  const [membersLoading, setMembersLoading] = useState(false);
  const [tags, setTags] = useState<CategorizedTag[]>([]);
  const [categories, setCategories] = useState<TagCategoryDef[]>([]);

  const originalMemberIdsRef = useRef<Set<string>>(new Set());
  const copyPolicySectionsRef = useRef<Record<string, unknown>>({});

  const blankMembers = (): Record<string, MemberState> => {
    const out: Record<string, MemberState> = {};
    for (const s of staff) out[s.id] = { on: false, can_reply: true, can_assign: false };
    return out;
  };

  const applyMembers = async (inboxId: string) => {
    setMembersLoading(true);
    try {
      const rows = await fetchInboxMembers(inboxId);
      originalMemberIdsRef.current = new Set(rows.map((m) => m.staff_id));
      setMembers((prev) => {
        const next = { ...prev };
        for (const m of rows) next[m.staff_id] = { on: true, can_reply: m.can_reply, can_assign: m.can_assign };
        return next;
      });
    } catch {
      /* بلا أعضاء محمّلين تبقى القائمة فارغة الاختيار */
    } finally {
      setMembersLoading(false);
    }
  };

  useEffect(() => {
    copyPolicySectionsRef.current = {};
    originalMemberIdsRef.current = new Set();
    setCopySourceId('');
    setSaving(false);
    setMembers(blankMembers());
    if (state.mode === 'edit') {
      const ib = state.inbox;
      setName(ib.name_ar);
      setDescription(ib.description || '');
      setFilterType(ib.filter_type);
      setTagIds(ib.tag_ids || []);
      setSupervisorId(ib.supervisor_id || '');
      setColor(ib.color_hex || INBOX_COLOR_SWATCHES[0]);
      setLineIds(lines.filter((l) => (ib.line_ids || []).includes(l.instance_name)).map((l) => l.id));
      void applyMembers(ib.id);
    } else {
      setName('');
      setDescription('');
      setFilterType('all');
      setTagIds([]);
      setSupervisorId('');
      setColor(INBOX_COLOR_SWATCHES[0]);
      const preset = state.presetLineInstance
        ? lines.find((l) => l.instance_name === state.presetLineInstance)
        : undefined;
      setLineIds(preset ? [preset.id] : []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    (async () => {
      try {
        const [t, c] = await Promise.all([apiJson('/api/tags'), apiJson('/api/tags/categories')]);
        setTags(
          (t.tags || []).map((x: any) => ({
            id: x.id,
            name: x.name_ar,
            color: x.color,
            scope: x.scope,
            category_key: x.category_key,
            sort_order: x.sort_order,
          }))
        );
        setCategories(c.categories || []);
      } catch {
        /* المنتقي يبقى فارغاً دون تعطيل بقية النموذج */
      }
    })();
  }, []);

  const handleCopySource = async (sourceId: string) => {
    setCopySourceId(sourceId);
    copyPolicySectionsRef.current = {};
    if (!sourceId) {
      setFilterType('all');
      setTagIds([]);
      setSupervisorId('');
      setColor(INBOX_COLOR_SWATCHES[0]);
      setLineIds([]);
      setMembers(blankMembers());
      originalMemberIdsRef.current = new Set();
      return;
    }
    const src = inboxes.find((ib) => ib.id === sourceId);
    if (!src) return;
    setFilterType(src.filter_type);
    setTagIds(src.tag_ids || []);
    setSupervisorId(src.supervisor_id || '');
    setColor(src.color_hex || INBOX_COLOR_SWATCHES[0]);
    setLineIds(lines.filter((l) => (src.line_ids || []).includes(l.instance_name)).map((l) => l.id));
    setMembers(blankMembers());
    await applyMembers(src.id);
    try {
      const pol = await apiJson(`/api/inboxes/${src.id}/policy`);
      const sections: Record<string, unknown> = {};
      for (const key of ['auto_assign', 'visibility', 'first_responder']) {
        const v = pol?.policy?.[key];
        if (v && typeof v === 'object' && Object.keys(v).length > 0) sections[key] = v;
      }
      copyPolicySectionsRef.current = sections;
    } catch {
      /* النسخ السياسي بأفضل جهد */
    }
  };

  const toggleLine = (lineId: string, on: boolean) => {
    setLineIds((prev) => (on ? Array.from(new Set([...prev, lineId])) : prev.filter((x) => x !== lineId)));
  };

  const setMember = (staffId: string, patch: Partial<MemberState>) => {
    setMembers((prev) => {
      const current: MemberState = prev[staffId] ?? { on: false, can_reply: true, can_assign: false };
      return { ...prev, [staffId]: { ...current, ...patch } };
    });
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      notify({ kind: 'error', title: 'اسم الصندوق مطلوب', body: 'أدخل اسماً للصندوق قبل الحفظ.' });
      return;
    }
    setSaving(true);
    try {
      const selectedMembers = staff
        .filter((s) => members[s.id]?.on)
        .map((s) => ({
          staff_id: s.id,
          can_reply: members[s.id].can_reply,
          can_assign: members[s.id].can_assign,
        }));
      const payload = {
        name_ar: trimmed,
        description: description.trim(),
        color_hex: color,
        filter_type: filterType,
        supervisor_id: supervisorId || null,
        line_ids: lineIds,
        tag_ids: filterType === 'tags' ? tagIds : [],
        members: selectedMembers,
      };

      if (isEdit && editInbox) {
        await apiJson(`/api/inboxes/${editInbox.id}`, 'PUT', payload);
        const removed = Array.from(originalMemberIdsRef.current).filter((id) => !members[id]?.on);
        for (const staffId of removed) {
          await apiJson(`/api/inboxes/${editInbox.id}/members`, 'DELETE', { staff_id: staffId }).catch(() => {});
        }
        notify({ kind: 'success', title: 'تم حفظ تعديلات الصندوق', body: trimmed });
      } else {
        const created = await apiJson('/api/inboxes', 'POST', payload);
        const sections = copyPolicySectionsRef.current;
        if (created?.id && Object.keys(sections).length > 0) {
          for (const [section, value] of Object.entries(sections)) {
            await apiJson(`/api/inboxes/${created.id}/policy`, 'PUT', { section, value }).catch(() => {});
          }
        }
        notify({ kind: 'success', title: 'تم إنشاء الصندوق', body: trimmed });
      }
      emitInboxesUpdated();
      onSaved();
      onClose();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ الصندوق', body: e?.message || 'حدث خطأ غير متوقع.' });
    } finally {
      setSaving(false);
    }
  };

  const isPresetColor = INBOX_COLOR_SWATCHES.includes(color);

  return (
    <FullScreenForm
      title={isEdit ? 'تعديل الصندوق' : 'إضافة صندوق جديد'}
      onClose={onClose}
      footer={
        <div className="flex gap-2.5">
          <button type="button" onClick={() => void handleSave()} disabled={saving} className={`${primaryBtnCls} flex-1`} style={{ minHeight: 48 }}>
            <Save className="h-4 w-4" aria-hidden />
            {saving ? 'جارٍ الحفظ…' : 'حفظ الصندوق'}
          </button>
          <button type="button" onClick={onClose} disabled={saving} className={`${ghostBtnCls} flex-1`} style={{ minHeight: 48 }}>
            إلغاء
          </button>
        </div>
      }
    >
      <div>
        <h4 className="mb-2.5 text-[13.5px] font-extrabold text-[var(--accent)]">البيانات الأساسية</h4>

        {!isEdit && (
          <div className="mb-5">
            <label className={labelCls} htmlFor="m-ib-form-base">البدء من صندوق قائم (اختياري)</label>
            <select id="m-ib-form-base" className={inputCls} value={copySourceId} onChange={(e) => void handleCopySource(e.target.value)}>
              <option value="">صندوق فارغ — من الصفر</option>
              {inboxes.map((ib) => (
                <option key={ib.id} value={ib.id}>
                  {ib.name_ar}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="mb-5">
          <label className={labelCls} htmlFor="m-ib-form-name">اسم الصندوق</label>
          <input id="m-ib-form-name" type="text" className={inputCls} placeholder="مثال: صندوق المبيعات" value={name} onChange={(e) => setName(e.target.value)} />
        </div>

        <div className="mb-5">
          <label className={labelCls} htmlFor="m-ib-form-desc">الوصف</label>
          <textarea id="m-ib-form-desc" className={`${inputCls} min-h-16 resize-y py-2.5`} placeholder="وصف مختصر يظهر في قوائم الصناديق" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div className="mb-5">
          <label className={labelCls} htmlFor="m-ib-form-type">نوع المحادثات</label>
          <select id="m-ib-form-type" className={inputCls} value={filterType} onChange={(e) => setFilterType(e.target.value as InboxFilterType)}>
            <option value="all">الكل</option>
            <option value="dm">فردية فقط</option>
            <option value="groups">مجموعات فقط</option>
            <option value="tags">حسب الوسوم</option>
          </select>
        </div>

        {/* مشرف الصندوق قبل لون الصندوق — من /api/staff عبر .data */}
        <div className="mb-5">
          <label className={labelCls} htmlFor="m-ib-form-sup">مشرف الصندوق</label>
          <select id="m-ib-form-sup" className={inputCls} value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)}>
            <option value="">— بلا مشرف —</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
                {s.role_name ? ` — ${s.role_name}` : ''}
              </option>
            ))}
          </select>
        </div>

        {filterType === 'tags' && (
          <div className="mb-5">
            <span className={labelCls}>وسوم المحادثات</span>
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3">
              <TagPicker
                tags={tags}
                categories={categories}
                scope="conversation"
                selectedIds={tagIds}
                onToggle={(t) => setTagIds((prev) => (prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]))}
              />
            </div>
          </div>
        )}

        <div>
          <span className={labelCls}>لون الصندوق</span>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {INBOX_COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`لون ${c}`}
                onClick={() => setColor(c)}
                className={`h-[30px] w-[30px] rounded-[9px] border-2 ${color === c ? 'border-[var(--text-main)] shadow-[inset_0_0_0_2px_var(--card-bg)]' : 'border-transparent'}`}
                style={{ background: c }}
              />
            ))}
            <span className={!isPresetColor ? 'rounded-[10px] ring-2 ring-[var(--text-main)] ring-offset-2 ring-offset-[var(--card-bg)]' : ''}>
              <ModernColorPicker value={color} onChange={setColor} />
            </span>
          </div>
        </div>
      </div>

      {/* الخطوط التابعة */}
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
        <h4 className="mb-2.5 text-[13.5px] font-extrabold text-[var(--accent)]">الخطوط التابعة</h4>
        {lines.length === 0 ? (
          <p className="text-[13px] text-[var(--text-muted)]">لا توجد خطوط مسجلة.</p>
        ) : (
          lines.map((l) => {
            const on = lineIds.includes(l.id);
            return (
              <label key={l.id} className="mb-2 flex min-h-12 cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-[13px] py-2.5">
                <input type="checkbox" checked={on} onChange={(e) => toggleLine(l.id, e.target.checked)} className="h-[18px] w-[18px] accent-[var(--accent)]" />
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-[var(--text-main)]">{lineDisplayName(l)}</span>
                <span className="inline-flex flex-none items-center gap-1.5 text-[12.5px] font-bold text-[var(--text-muted)]">
                  <i className={`h-[7px] w-[7px] rounded-full not-italic ${l.status === 'open' ? 'bg-[var(--ok)]' : 'bg-[var(--border-subtle)]'}`} aria-hidden />
                  {l.status === 'open' ? 'متصل' : 'منقطع'}
                </span>
              </label>
            );
          })
        )}
      </div>

      {/* الموظفون — صفّان نظيفان: الاسم والدور، ثم مفاتيح الرد/الإسناد داخل البطاقة */}
      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">
        <h4 className="mb-1 text-[13.5px] font-extrabold text-[var(--accent)]">الموظفون</h4>
        <p className="mb-2 text-[12.5px] text-[var(--text-muted)]">اختر الموظفين المرتبطين بالصندوق وصلاحيات كل منهم.</p>
        {membersLoading && <p className="mb-2 text-[12.5px] text-[var(--text-muted)]">جارٍ تحميل الأعضاء الحاليين…</p>}
        {staff.length === 0 ? (
          <p className="text-[13px] text-[var(--text-muted)]">لا يوجد موظفون نشطون.</p>
        ) : (
          staff.map((s) => {
            const m = members[s.id] || { on: false, can_reply: true, can_assign: false };
            const initial = (s.full_name || '؟').trim().charAt(0);
            return (
              <div key={s.id} className="mb-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={m.on}
                    onChange={(e) => setMember(s.id, { on: e.target.checked })}
                    className="h-[18px] w-[18px] flex-none accent-[var(--accent)]"
                    aria-label={`ربط ${s.full_name} بالصندوق`}
                  />
                  <span className="grid h-[34px] w-[34px] flex-none place-items-center rounded-full bg-[var(--accent)] text-[12.5px] font-extrabold text-white" aria-hidden>
                    {initial}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-bold leading-[1.45] text-[var(--text-main)]">{s.full_name}</span>
                    <span className="block truncate text-xs leading-[1.45] text-[var(--text-muted)]">{s.role_name || ''}</span>
                  </span>
                </div>
                <div className="mt-2.5 flex gap-5 border-t border-[var(--border-subtle)] pt-2">
                  <span className="flex min-h-10 items-center gap-[7px] whitespace-nowrap text-[12.5px] font-semibold text-[var(--text-main)]">
                    يمكنه الرد
                    <Switch checked={m.can_reply} onChange={(v) => setMember(s.id, { can_reply: v })} disabled={!m.on} ariaLabel={`يمكنه الرد — ${s.full_name}`} />
                  </span>
                  <span className="flex min-h-10 items-center gap-[7px] whitespace-nowrap text-[12.5px] font-semibold text-[var(--text-main)]">
                    يمكنه الإسناد
                    <Switch checked={m.can_assign} onChange={(v) => setMember(s.id, { can_assign: v })} disabled={!m.on} ariaLabel={`يمكنه الإسناد — ${s.full_name}`} />
                  </span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </FullScreenForm>
  );
}

/* ═══════════════ ج) تبويب «إعدادات مخصصة»: منتقي + تبويبات داخلية ═══════════════ */

type InnerTabKey = 'overview' | 'members' | 'auto' | 'rules' | 'visibility' | 'events';
const INNER_TABS: { key: InnerTabKey; label: string }[] = [
  { key: 'overview', label: 'نظرة عامة' },
  { key: 'members', label: 'الموظفون' },
  { key: 'auto', label: 'الإسناد' },
  { key: 'rules', label: 'قواعد الاستجابة' },
  { key: 'visibility', label: 'الرؤية' },
  { key: 'events', label: 'السجل' },
];

/**
 * شريط تبويبات داخلية قابل للتمرير أفقياً: التبويبات لا تنكمش أبداً ولا
 * تُقصّ أي كلمة، تلاشٍ ناعم عند حافة التمرير المتبقي يختفي عند النهاية،
 * والتبويب المحدد يُمرَّر تلقائياً ليظهر كاملاً. حدّ سفلي واحد مستمر.
 */
function ScrollableInnerTabs({
  active,
  onSelect,
}: {
  active: InnerTabKey;
  onSelect: (k: InnerTabKey) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Partial<Record<InnerTabKey, HTMLButtonElement | null>>>({});
  const [atEnd, setAtEnd] = useState(false);

  const updateFade = useCallback(() => {
    const el = barRef.current;
    if (!el) return;
    // RTL: التمرير المتبقي يُقاس من مقدار الإزاحة المطلقة حتى نهاية المحتوى
    const remaining = el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft);
    setAtEnd(remaining <= 2);
  }, []);

  useEffect(() => {
    updateFade();
    window.addEventListener('resize', updateFade);
    return () => window.removeEventListener('resize', updateFade);
  }, [updateFade]);

  useEffect(() => {
    tabRefs.current[active]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [active]);

  return (
    <div className="-mx-3.5 border-b-2 border-[var(--border-subtle)] bg-[var(--card-bg)]">
      <div
        ref={barRef}
        onScroll={updateFade}
        role="tablist"
        aria-label="أقسام الصندوق"
        className="flex overflow-x-auto px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={
          atEnd
            ? undefined
            : {
                WebkitMaskImage: 'linear-gradient(to right, transparent 0, #000 34px, #000 100%)',
                maskImage: 'linear-gradient(to right, transparent 0, #000 34px, #000 100%)',
              }
        }
      >
        {INNER_TABS.map((t) => {
          const isActive = active === t.key;
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[t.key] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(t.key)}
              className={`-mb-[2px] flex-none whitespace-nowrap border-b-2 px-2.5 pb-2.5 pt-2.5 text-[12.5px] font-bold transition-colors ${
                isActive ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-transparent text-[var(--text-muted)]'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MobileCustomSettings({
  inboxes,
  staff,
  lines,
  loading,
  error,
  onReload,
  onEditInbox,
}: {
  inboxes: InboxAdminItem[];
  staff: StaffOption[];
  lines: LineOptionFull[];
  loading: boolean;
  error: string | null;
  onReload: () => void;
  onEditInbox: (ib: InboxAdminItem) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [itab, setItab] = useState<InnerTabKey>('overview');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');

  const selected = useMemo(() => {
    if (inboxes.length === 0) return null;
    return inboxes.find((ib) => ib.id === selectedId) || inboxes[0];
  }, [inboxes, selectedId]);

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const supervisorName = selected?.supervisor_id ? staffById.get(selected.supervisor_id)?.full_name : undefined;
  const filteredInboxes = inboxes.filter((ib) => pickerSearch.trim() === '' || ib.name_ar.includes(pickerSearch.trim()));

  if (loading) {
    return (
      <div className="mt-1">
        <LoadNote />
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5 text-center">
        <p className="text-sm font-semibold text-[var(--bad)]">{error}</p>
        <button type="button" onClick={onReload} className={`${ghostBtnCls} mt-3`}>
          إعادة المحاولة
        </button>
      </div>
    );
  }
  if (!selected) {
    return (
      <p className="py-4 text-center text-[13.5px] text-[var(--text-muted)]">
        لا توجد صناديق بعد — أنشئ أول صندوق من تبويب «الصناديق».
      </p>
    );
  }

  return (
    <div>
      {/* بطاقة الترويسة = مفتاح التبديل بين الصناديق */}
      <button
        type="button"
        onClick={() => setPickerOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={pickerOpen}
        className={`${cardCls} block w-full overflow-hidden text-start`}
      >
        <span className="block h-1" style={{ background: selected.color_hex }} aria-hidden />
        <span className="flex items-center gap-3 px-3.5 py-3" style={{ background: `color-mix(in srgb, ${selected.color_hex} 10%, var(--card-bg))` }}>
          <span className="grid h-11 w-11 flex-none place-items-center rounded-[11px] text-white shadow" style={{ background: selected.color_hex }} aria-hidden>
            <InboxIcon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-extrabold leading-[1.5] text-[var(--text-main)]">{selected.name_ar}</span>
            <span className="block truncate text-[12.5px] leading-[1.6] text-[var(--text-muted)]">
              {INBOX_FILTER_LABELS[selected.filter_type] || selected.filter_type} · {linesText(selected)} · المشرف: {supervisorName || 'غير مُسند'}
            </span>
          </span>
          <span className="flex flex-none items-center gap-1 text-[13px] font-bold text-[var(--accent)]">
            <ChevronDown className={`h-4 w-4 transition-transform ${pickerOpen ? 'rotate-180' : ''}`} aria-hidden />
            تبديل
          </span>
        </span>
      </button>

      {pickerOpen && (
        <div className={`${cardCls} mt-2 overflow-hidden`} role="listbox" aria-label="قائمة الصناديق">
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
            <Search className="h-4 w-4 flex-none text-[var(--text-muted)]" aria-hidden />
            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="بحث في الصناديق…"
              aria-label="بحث في الصناديق"
              className="min-h-9 w-full bg-transparent text-sm text-[var(--text-main)] outline-none"
            />
          </div>
          <div className="max-h-[300px] overflow-y-auto py-1.5">
            {filteredInboxes.length === 0 ? (
              <p className="px-4 py-6 text-center text-[13px] text-[var(--text-muted)]">لا توجد صناديق مطابقة للبحث</p>
            ) : (
              filteredInboxes.map((ib) => (
                <button
                  key={ib.id}
                  type="button"
                  role="option"
                  aria-selected={ib.id === selected.id}
                  onClick={() => {
                    setSelectedId(ib.id);
                    setPickerOpen(false);
                    setPickerSearch('');
                  }}
                  className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-start ${ib.id === selected.id ? 'bg-[var(--card-surface)]' : ''}`}
                >
                  <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: ib.color_hex }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-[var(--text-main)]">{ib.name_ar}</span>
                    <span className="block truncate text-[12px] text-[var(--text-muted)]">
                      {INBOX_FILTER_LABELS[ib.filter_type] || ib.filter_type} · {linesText(ib)}
                    </span>
                  </span>
                  {ib.id === selected.id && <span className="flex-none text-[12px] font-bold text-[var(--accent)]">المحدد حالياً</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}

      <div className="mt-3">
        <ScrollableInnerTabs active={itab} onSelect={setItab} />
      </div>

      <div className="mt-3.5" key={selected.id}>
        {itab === 'overview' && (
          <MobileOverview inbox={selected} lines={lines} onEdit={() => onEditInbox(selected)} onJump={setItab} />
        )}
        {itab === 'members' && <MobileMembers inbox={selected} staff={staff} />}
        {itab === 'auto' && <MobileAutoAssign inbox={selected} />}
        {itab === 'rules' && <MobileRules inbox={selected} />}
        {itab === 'visibility' && <MobileVisibility inbox={selected} />}
        {itab === 'events' && <MobileEvents inbox={selected} staff={staff} />}
      </div>
    </div>
  );
}

/* ── نظرة عامة ── */

function MobileOverview({
  inbox,
  lines,
  onEdit,
  onJump,
}: {
  inbox: InboxAdminItem;
  lines: LineOptionFull[];
  onEdit: () => void;
  onJump: (t: InnerTabKey) => void;
}) {
  const [members, setMembers] = useState<InboxMemberFull[] | null>(null);
  const [rules, setRules] = useState<any[] | null>(null);
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      const [m, r, ev] = await Promise.all([
        fetchInboxMembers(inbox.id).catch(() => [] as InboxMemberFull[]),
        apiJson(`/api/inboxes/${inbox.id}/auto-open-rules`).catch(() => ({ rules: [] })),
        apiJson(`/api/inboxes/${inbox.id}/policy-events?limit=5`).catch(() => ({ events: [] })),
      ]);
      setMembers(m);
      setRules(r.rules || []);
      setEvents(ev.events || []);
    })();
  }, [inbox.id]);

  const gaps: { key: string; text: string; actionLabel: string; run: () => void }[] = [];
  if (!inbox.supervisor_id) gaps.push({ key: 'sup', text: 'لا مشرف معيّن لهذا الصندوق', actionLabel: 'تعيين مشرف', run: onEdit });
  if ((inbox.line_ids || []).length === 0) gaps.push({ key: 'lines', text: 'لا خطوط مرتبطة بهذا الصندوق', actionLabel: 'ربط خطوط', run: onEdit });
  if (members !== null && members.length === 0)
    gaps.push({ key: 'members', text: 'لا موظفون مرتبطون بهذا الصندوق', actionLabel: 'إضافة موظفين', run: () => onJump('members') });
  if (rules !== null && !rules.some((r) => r.enabled))
    gaps.push({ key: 'rules', text: 'لا قاعدة استجابة مفعّلة لهذا الصندوق', actionLabel: 'إضافة قاعدة', run: () => onJump('rules') });

  const linkedLines = (inbox.line_ids || [])
    .map((instance) => lines.find((l) => l.instance_name === instance))
    .filter((l): l is LineOptionFull => !!l);

  return (
    <div>
      <button type="button" onClick={onEdit} className={`${primaryBtnCls} w-full`}>
        <Pencil className="h-4 w-4" aria-hidden />
        تعديل الصندوق
      </button>

      <section className={`${cardCls} mt-3.5`}>
        {members === null || rules === null ? (
          <p className="px-3.5 py-4 text-sm text-[var(--text-muted)]">جارٍ فحص اكتمال الإعداد…</p>
        ) : gaps.length === 0 ? (
          <div className="px-3.5 py-4">
            <p className="flex items-center gap-2 text-[15px] font-extrabold text-[var(--text-main)]">
              <CheckCircle2 className="h-5 w-5 text-[var(--ok)]" aria-hidden />
              الإعداد مكتمل
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">المشرف والخطوط والموظفون وقواعد الاستجابة كلها معيّنة لهذا الصندوق.</p>
          </div>
        ) : (
          <>
            <div className="border-b border-[var(--border-subtle)] px-3.5 py-3">
              <h3 className="text-[15px] font-extrabold text-[var(--text-main)]">اكتمال الإعداد</h3>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">بنود ناقصة تؤثر على عمل هذا الصندوق:</p>
            </div>
            <div className="px-3.5 py-1.5">
              {gaps.map((g) => (
                <div key={g.key} className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0">
                  <span className="h-2 w-2 flex-none rounded-full bg-[var(--bad)]" aria-hidden />
                  <span className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--text-main)]">{g.text}</span>
                  <button type="button" onClick={g.run} className="inline-flex min-h-9 flex-none items-center rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-2.5 text-[12.5px] font-bold text-[var(--text-main)]">
                    {g.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className={`${cardCls} mt-3`}>
        <div className="border-b border-[var(--border-subtle)] px-3.5 py-3">
          <h3 className="text-[15px] font-extrabold text-[var(--text-main)]">الخطوط المرتبطة</h3>
        </div>
        <div className="px-3.5 py-1.5">
          {linkedLines.length === 0 ? (
            <p className="py-2.5 text-[13px] text-[var(--text-muted)]">لا خطوط مرتبطة بهذا الصندوق بعد.</p>
          ) : (
            linkedLines.map((l) => {
              const connected = l.status === 'open';
              return (
                <div key={l.id} className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0">
                  <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: connected ? 'var(--ok)' : 'var(--bad)' }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-main)]">{lineDisplayName(l)}</span>
                  <span className="flex-none text-[13px] font-semibold text-[var(--text-muted)]">{connected ? 'متصل' : 'منقطع'}</span>
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className={`${cardCls} mt-3`}>
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3.5 py-3">
          <h3 className="text-[15px] font-extrabold text-[var(--text-main)]">آخر الأحداث</h3>
          <button type="button" onClick={() => onJump('events')} className="inline-flex min-h-9 items-center rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-2.5 text-[12.5px] font-bold text-[var(--text-main)]">
            عرض سجل الأحداث
          </button>
        </div>
        <div className="px-3.5 py-1.5">
          {events.length === 0 ? (
            <p className="py-2.5 text-[13px] text-[var(--text-muted)]">لا توجد أحداث بعد لهذا الصندوق.</p>
          ) : (
            events.map((e: any) => (
              <div key={e.id} className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-main)]">{POLICY_ACTION_LABELS[e.action] || e.action}</span>
                <span className="flex-none text-[12.5px] text-[var(--text-muted)]">{formatRelativeTime(e.created_at)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

/* ── الموظفون: صفّان لكل موظف، والمفاتيح تكتب فوراً ── */

function MobileMembers({ inbox, staff }: { inbox: InboxAdminItem; staff: StaffOption[] }) {
  const { ask } = useOverlay();
  const [members, setMembers] = useState<InboxMemberFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newStaffId, setNewStaffId] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setMembers(await fetchInboxMembers(inbox.id));
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تحميل موظفي الصندوق', body: e?.message });
    } finally {
      setLoading(false);
    }
  }, [inbox.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const nonMembers = staff.filter((s) => !members.some((m) => m.staff_id === s.id));

  const writeFlags = async (m: InboxMemberFull, patch: { can_reply?: boolean; can_assign?: boolean }) => {
    const next = { ...m, ...patch };
    setMembers((prev) => prev.map((x) => (x.staff_id === m.staff_id ? next : x)));
    try {
      await apiJson(`/api/inboxes/${inbox.id}/members`, 'PUT', {
        staff_id: m.staff_id,
        can_reply: next.can_reply,
        can_assign: next.can_assign,
      });
    } catch (e: any) {
      setMembers((prev) => prev.map((x) => (x.staff_id === m.staff_id ? m : x)));
      notify({ kind: 'error', title: 'تعذر حفظ صلاحيات الموظف', body: e?.message });
    }
  };

  const removeMember = async (m: InboxMemberFull) => {
    const res = await ask({
      title: 'إزالة الموظف من الصندوق',
      body: `سيُزال «${m.full_name}» من موظفي هذا الصندوق ويفقد الوصول إلى محادثاته.`,
      confirmLabel: 'إزالة الموظف',
      cancelLabel: 'إلغاء',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      await apiJson(`/api/inboxes/${inbox.id}/members`, 'DELETE', { staff_id: m.staff_id });
      setMembers((prev) => prev.filter((x) => x.staff_id !== m.staff_id));
      notify({ kind: 'success', title: 'أُزيل الموظف من الصندوق', body: m.full_name });
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر إزالة الموظف', body: e?.message });
    }
  };

  const addMember = async () => {
    if (!newStaffId) return;
    setAdding(true);
    try {
      await apiJson(`/api/inboxes/${inbox.id}/members`, 'PUT', { staff_id: newStaffId, can_reply: true, can_assign: false });
      notify({ kind: 'success', title: 'أُضيف الموظف إلى الصندوق' });
      setPickerOpen(false);
      setNewStaffId('');
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر إضافة الموظف', body: e?.message });
    } finally {
      setAdding(false);
    }
  };

  return (
    <div>
      <button type="button" onClick={() => setPickerOpen((v) => !v)} className={`${primaryBtnCls} w-full`}>
        <Plus className="h-4 w-4" aria-hidden />
        إضافة موظف
      </button>

      {pickerOpen && (
        <div className={`${cardCls} mt-3 px-3.5 py-3.5`}>
          {nonMembers.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)]">جميع الموظفين مرتبطون بهذا الصندوق — لا أحد متاح للإضافة.</p>
          ) : (
            <>
              <label className="block">
                <span className={labelCls}>الموظف</span>
                <select value={newStaffId} onChange={(e) => setNewStaffId(e.target.value)} className={inputCls}>
                  <option value="">— اختر موظفاً —</option>
                  {nonMembers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                      {s.role_name ? ` (${s.role_name})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => void addMember()} disabled={!newStaffId || adding} className={`${primaryBtnCls} flex-1`}>
                  {adding ? 'جارٍ الإضافة…' : 'إضافة إلى الصندوق'}
                </button>
                <button type="button" onClick={() => setPickerOpen(false)} className={`${ghostBtnCls} flex-1`}>
                  إلغاء
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {loading ? (
        <p className="mt-4 text-sm text-[var(--text-muted)]">جارٍ تحميل الموظفين…</p>
      ) : members.length === 0 ? (
        <p className="mt-4 py-4 text-center text-[13px] text-[var(--text-muted)]">لا موظفون مرتبطون بهذا الصندوق بعد — أضف أول موظف من زر «إضافة موظف».</p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {members.map((m) => {
            const role = staffById.get(m.staff_id)?.role_name || m.role_key || '—';
            return (
              <div key={m.staff_id} className={`${cardCls} px-3.5 py-3`}>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-[var(--card-surface)] text-[13px] font-extrabold text-[var(--text-muted)]" aria-hidden>
                    {(m.full_name || '؟').trim().charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold leading-[1.45] text-[var(--text-main)]">{m.full_name}</span>
                    <span className="block truncate text-[12px] leading-[1.45] text-[var(--text-muted)]">{role}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeMember(m)}
                    aria-label={`إزالة ${m.full_name} من الصندوق`}
                    className="grid h-10 w-10 flex-none place-items-center rounded-lg border-[1.5px] border-[var(--border-subtle)] text-[var(--text-muted)]"
                  >
                    <UserMinus className="h-4 w-4" aria-hidden />
                  </button>
                </div>
                <div className="mt-2.5 flex gap-5 border-t border-[var(--border-subtle)] pt-2">
                  <span className="flex min-h-10 items-center gap-[7px] whitespace-nowrap text-[12.5px] font-semibold text-[var(--text-main)]">
                    يمكنه الرد
                    <Switch checked={m.can_reply} onChange={(v) => void writeFlags(m, { can_reply: v })} ariaLabel={`يمكنه الرد — ${m.full_name}`} />
                  </span>
                  <span className="flex min-h-10 items-center gap-[7px] whitespace-nowrap text-[12.5px] font-semibold text-[var(--text-main)]">
                    يمكنه الإسناد
                    <Switch checked={m.can_assign} onChange={(v) => void writeFlags(m, { can_assign: v })} ariaLabel={`يمكنه الإسناد — ${m.full_name}`} />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ── الإسناد التلقائي: وراثة أولاً، بنفس دلالات سطح المكتب ── */

const AA_STRATEGIES: Record<string, string> = {
  rotation: 'دوران دائري',
  least_loaded: 'الأقل حملاً',
  longest_waiting: 'الأقدم انتظاراً',
  capacity_weighted: 'موزون بالسعة',
  tag_routed: 'توجيه بالوسوم',
};

function normalizeAa(raw: any): any {
  const g = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: g.enabled === true,
    include_groups:
      typeof g.include_groups === 'boolean' ? g.include_groups : g.skip_groups !== undefined ? g.skip_groups === false : false,
    bind_shifts: g.bind_shifts !== false,
    ignore_shift: g.ignore_shift === true,
    strategy: typeof g.strategy === 'string' && AA_STRATEGIES[g.strategy] ? g.strategy : 'rotation',
    scope: ['new', 'backlog', 'both'].includes(g.scope) ? g.scope : 'new',
    max_open_per_staff: typeof g.max_open_per_staff === 'number' ? g.max_open_per_staff : 10,
    reassign: {
      enabled: g.reassign?.enabled === true,
      minutes: typeof g.reassign?.minutes === 'number' ? g.reassign.minutes : 15,
    },
    fallback: {
      widen_off_shift: g.fallback?.widen_off_shift === true,
      assign_supervisor: g.fallback?.assign_supervisor === true,
      escalate_super: g.fallback?.escalate_super === true,
    },
  };
}

function MobileAutoAssign({ inbox }: { inbox: InboxAdminItem }) {
  const { ask } = useOverlay();
  const [loading, setLoading] = useState(true);
  const [policyData, setPolicyData] = useState<any>(null);
  const [globalCfg, setGlobalCfg] = useState<any>(null);
  const [useGeneral, setUseGeneral] = useState(true);
  const [draft, setDraft] = useState<any>(() => normalizeAa(null));
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pol, g] = await Promise.all([
        apiJson(`/api/inboxes/${inbox.id}/policy`),
        apiJson('/api/inboxes/auto-assign-global').catch(() => ({ global: {} })),
      ]);
      setPolicyData(pol);
      setGlobalCfg(g?.global || {});
      const stored = pol?.policy?.auto_assign;
      const inheriting = sectionIsEmpty(stored);
      setUseGeneral(inheriting);
      setDraft(normalizeAa(inheriting ? g?.global : stored));
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تحميل إعدادات الإسناد', body: e?.message });
    } finally {
      setLoading(false);
    }
  }, [inbox.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const canWrite = policyData?.can_write?.auto_assign === true;
  const locked = useGeneral || !canWrite;

  const toggleUseGeneral = async (v: boolean) => {
    if (v === useGeneral) return;
    if (!v) {
      setDraft(normalizeAa(globalCfg));
      setUseGeneral(false);
      return;
    }
    const res = await ask({
      title: 'العودة إلى استخدام الإعدادات العامة؟',
      body: 'سيُحذف إعداد الإسناد المخصص لهذا الصندوق، ويرث الصندوق الإعدادات العامة من جديد.',
      confirmLabel: 'استخدام الإعدادات العامة',
      cancelLabel: 'إلغاء',
    });
    if (!res.confirmed) return;
    setSaving(true);
    try {
      await apiJson(`/api/inboxes/${inbox.id}/policy`, 'PUT', { section: 'auto_assign', value: null });
      notify({ kind: 'success', title: 'عاد الصندوق إلى الإعدادات العامة' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر إعادة التعيين', body: e?.message });
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiJson(`/api/inboxes/${inbox.id}/policy`, 'PUT', { section: 'auto_assign', value: draft });
      notify({ kind: 'success', title: 'حُفظ الإسناد التلقائي لهذا الصندوق' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ الإسناد التلقائي', body: e?.message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-sm text-[var(--text-muted)]">جارٍ تحميل إعدادات الإسناد…</p>;

  return (
    <div>
      <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-2.5">
        <span className="block text-[13.5px] font-bold text-[var(--text-main)]">
          المصدر الحالي: {useGeneral ? 'الافتراضي العام' : 'مخصص لهذا الصندوق'}
        </span>
        <span className="mt-0.5 block text-[12.5px] font-semibold text-[var(--text-muted)]">
          {useGeneral ? 'يرث الإعدادات العامة' : 'إعداد مخصص لهذا الصندوق'}
        </span>
        {globalCfg?.kill_switch === true && (
          <span className="mt-0.5 block text-[12.5px] font-semibold text-[var(--bad)]">
            مفتاح الإيقاف العام مفعّل — الإسناد التلقائي متوقف في جميع الصناديق
          </span>
        )}
      </div>

      {!canWrite ? (
        <div className="mt-3">
          <LockNote />
        </div>
      ) : (
        <>
          <section className={`${cardCls} mt-3 px-3.5 py-1`}>
            <ToggleRow
              title="استخدام الإعدادات العامة"
              hint="عند إيقاف هذا المفتاح يمكنك تخصيص الإسناد لهذا الصندوق"
              checked={useGeneral}
              onChange={(v) => void toggleUseGeneral(v)}
              disabled={saving}
            />
            <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0 disabled:opacity-70">
              <ToggleRow title="الإسناد التلقائي مفعّل" checked={draft.enabled === true} onChange={(v) => setDraft({ ...draft, enabled: v })} />
              <ToggleRow title="يشمل المجموعات" checked={draft.include_groups === true} onChange={(v) => setDraft({ ...draft, include_groups: v })} />
              <ToggleRow title="الربط بالوردية والحضور" checked={draft.bind_shifts !== false} onChange={(v) => setDraft({ ...draft, bind_shifts: v })} />
              <ToggleRow
                title="تجاهل الوردية"
                hint="يُسجَّل في سجل الأحداث عند تفعيله"
                checked={draft.ignore_shift === true}
                onChange={(v) => setDraft({ ...draft, ignore_shift: v })}
              />
              <div className="space-y-3 py-3">
                <label className="block">
                  <span className={labelCls}>الاستراتيجية</span>
                  <select value={draft.strategy} onChange={(e) => setDraft({ ...draft, strategy: e.target.value })} className={inputCls}>
                    {Object.entries(AA_STRATEGIES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={labelCls}>النطاق</span>
                  <select value={draft.scope} onChange={(e) => setDraft({ ...draft, scope: e.target.value })} className={inputCls}>
                    <option value="new">محادثات جديدة فقط</option>
                    <option value="backlog">الرصيد غير المسند</option>
                    <option value="both">الكل</option>
                  </select>
                </label>
                <InlineNumberField
                  label="سقف المحادثات المفتوحة لكل موظف"
                  unit="محادثة"
                  min={0}
                  value={draft.max_open_per_staff ?? 10}
                  onChange={(v) => setDraft({ ...draft, max_open_per_staff: v })}
                />
              </div>
              <div className="border-t border-[var(--border-subtle)]">
                <ToggleRow
                  title="إعادة الإسناد بعد خمول"
                  checked={draft.reassign?.enabled === true}
                  onChange={(v) => setDraft({ ...draft, reassign: { ...(draft.reassign || {}), enabled: v } })}
                />
                {draft.reassign?.enabled === true && (
                  <div className="pb-3">
                    <InlineNumberField
                      label="مدة الخمول قبل إعادة الإسناد"
                      unit="دقيقة"
                      min={1}
                      value={draft.reassign?.minutes ?? 15}
                      onChange={(v) => setDraft({ ...draft, reassign: { ...(draft.reassign || {}), minutes: v } })}
                    />
                  </div>
                )}
              </div>
              <div className="border-t border-[var(--border-subtle)]">
                <ToggleRow
                  title="إذا لم يتوفر موظف بالوردية: الإسناد لموظف خارج ورديته"
                  checked={draft.fallback?.widen_off_shift === true}
                  onChange={(v) => setDraft({ ...draft, fallback: { ...(draft.fallback || {}), widen_off_shift: v } })}
                />
                <ToggleRow
                  title="احتياط: الإسناد إلى المشرف"
                  checked={draft.fallback?.assign_supervisor === true}
                  onChange={(v) => setDraft({ ...draft, fallback: { ...(draft.fallback || {}), assign_supervisor: v } })}
                />
                <ToggleRow
                  title="احتياط: التصعيد إلى مدير النظام"
                  checked={draft.fallback?.escalate_super === true}
                  onChange={(v) => setDraft({ ...draft, fallback: { ...(draft.fallback || {}), escalate_super: v } })}
                />
              </div>
            </fieldset>
          </section>

          <button type="button" onClick={() => void save()} disabled={saving || useGeneral} className={`${primaryBtnCls} mt-3.5 w-full`}>
            <Save className="h-4 w-4" aria-hidden />
            {saving ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}
          </button>
          {useGeneral && (
            <p className="mt-2 text-center text-[12.5px] text-[var(--text-muted)]">
              أوقف «استخدام الإعدادات العامة» أعلاه لتفعيل الحقول وتخصيصها لهذا الصندوق.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/* ── قواعد الاستجابة: قائمة موحّدة + محرّر شاشة كاملة بشريط حفظ ثابت ── */

const RULE_MODE_LABELS: Record<string, string> = {
  read: 'قراءة فقط',
  participate: 'مشاركة',
  participate_reply: 'مشاركة بالرد',
};
const RULE_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function emptyRuleForm() {
  return {
    name: '',
    mode: 'participate_reply',
    enabled: true,
    priority: 1,
    audience: { type: 'all' } as any,
    filters: {} as any,
    schedule: {} as any,
    grant_ttl_hours: 4 as number | null,
    first_responder: false,
    first_responder_opts: { silence_hours: 4 },
  };
}

function ruleMetaLine(r: any): string {
  const parts: string[] = [RULE_MODE_LABELS[r.mode] || r.mode];
  if (r.first_responder) parts.push('مستجيب أول');
  parts.push(`الأولوية ${r.priority ?? 0}`);
  parts.push(r.grant_ttl_hours ? `استجابة ${r.grant_ttl_hours} س` : 'استجابة حتى الحل');
  return parts.join(' · ');
}

function MobileRules({ inbox }: { inbox: InboxAdminItem }) {
  const { ask } = useOverlay();
  const tzLabel = useSystemTimezoneLabel();
  const [rules, setRules] = useState<any[]>([]);
  const [policyData, setPolicyData] = useState<any>(null);
  const [tags, setTags] = useState<CategorizedTag[]>([]);
  const [categories, setCategories] = useState<TagCategoryDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>(emptyRuleForm());
  const [preview, setPreview] = useState<{ count: number; schedule_active_now: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const previewTimer = useRef<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rl, pol] = await Promise.all([
        apiJson(`/api/inboxes/${inbox.id}/auto-open-rules`),
        apiJson(`/api/inboxes/${inbox.id}/policy`),
      ]);
      setRules(rl.rules || []);
      setPolicyData(pol);
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تحميل قواعد الاستجابة', body: e?.message });
    } finally {
      setLoading(false);
    }
  }, [inbox.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const [t, c] = await Promise.all([apiJson('/api/tags'), apiJson('/api/tags/categories')]);
        setTags(
          (t.tags || []).map((x: any) => ({
            id: x.id,
            name: x.name_ar,
            color: x.color,
            scope: x.scope,
            category_key: x.category_key,
            sort_order: x.sort_order,
          }))
        );
        setCategories(c.categories || []);
      } catch {
        /* بلا وسوم: يبقى مرشح الوسوم فارغاً */
      }
    })();
  }, []);

  const canWrite = policyData?.can_write?.auto_open === true;
  const members: any[] = policyData?.members || [];

  useEffect(() => {
    if (!editing) return;
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current);
    previewTimer.current = window.setTimeout(() => {
      (async () => {
        try {
          const res = await apiJson(`/api/inboxes/${inbox.id}/auto-open-rules/preview`, 'POST', {
            filters: form.filters,
            schedule: form.schedule,
          });
          setPreview({ count: res.count, schedule_active_now: res.schedule_active_now });
        } catch {
          setPreview(null);
        }
      })();
    }, 500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, inbox.id, JSON.stringify(form.filters), JSON.stringify(form.schedule)]);

  // الضغط على «قاعدة جديدة» يفتح محرراً فارغاً فقط — لا إشعار نجاح عند الفتح
  function openNew() {
    setForm(emptyRuleForm());
    setEditing({});
    setPreview(null);
  }
  function openEdit(r: any) {
    setForm({
      name: r.name,
      mode: r.mode,
      enabled: r.enabled,
      priority: Math.min(10, Math.max(1, r.priority ?? 1)),
      audience: r.audience || { type: 'all' },
      filters: r.filters || {},
      schedule: r.schedule || {},
      grant_ttl_hours: r.grant_ttl_hours ?? 4,
      first_responder: !!r.first_responder,
      first_responder_opts: r.first_responder_opts || { silence_hours: 4 },
    });
    setEditing(r);
    setPreview(null);
  }

  async function saveRule() {
    setBusy(true);
    try {
      if (editing?.id) await apiStatus(`/api/inboxes/${inbox.id}/auto-open-rules/${editing.id}`, 'PUT', form);
      else await apiStatus(`/api/inboxes/${inbox.id}/auto-open-rules`, 'POST', form);
      notify({ kind: 'success', title: 'حُفظت القاعدة', body: form.name });
      setEditing(null);
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ القاعدة', body: e?.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggleRule(r: any, enabled: boolean) {
    try {
      const body: any = { enabled };
      if (!enabled) {
        const res = await ask({
          title: 'تعطيل القاعدة؟',
          body: 'هل تُنهى أيضاً المنح النشطة الممنوحة بهذه القاعدة الآن؟',
          confirmLabel: 'تعطيل + إنهاء المنح',
          cancelLabel: 'تعطيل فقط',
        });
        body.terminate_grants = !!res.confirmed;
      }
      await apiStatus(`/api/inboxes/${inbox.id}/auto-open-rules/${r.id}`, 'PUT', body);
      setRules((prev) => prev.map((x) => (x.id === r.id ? { ...x, enabled } : x)));
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تغيير حالة القاعدة', body: e?.message });
    }
  }

  async function deleteRule(r: any) {
    const res = await ask({
      title: `حذف قاعدة «${r.name}»؟`,
      body: 'الحذف نهائي ولا يمس المنح القائمة.',
      confirmLabel: 'حذف',
      cancelLabel: 'إلغاء',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      await apiStatus(`/api/inboxes/${inbox.id}/auto-open-rules/${r.id}`, 'DELETE');
      notify({ kind: 'success', title: 'حُذفت القاعدة', body: r.name });
      await load();
    } catch (e: any) {
      if (e?.status === 409) {
        notify({
          kind: 'error',
          title: 'لا يمكن حذف هذه القاعدة',
          body: 'سبق أن منحت هذه القاعدة وصولاً، وسجلّها جزء من سلسلة التدقيق. عطّل القاعدة بدلاً من حذفها — ويمكنك إنهاء منحها النشطة من مفتاح التعطيل.',
        });
      } else {
        notify({ kind: 'error', title: 'تعذر حذف القاعدة', body: e?.message });
      }
    }
  }

  const f = form.filters || {};
  const s = form.schedule || {};
  const setF = (patch: any) => setForm({ ...form, filters: { ...f, ...patch } });
  const setS = (patch: any) => setForm({ ...form, schedule: { ...s, ...patch } });

  if (loading) return <p className="text-sm text-[var(--text-muted)]">جارٍ تحميل قواعد الاستجابة…</p>;

  return (
    <div>
      {!canWrite ? (
        <LockNote />
      ) : (
        <>
          <button type="button" onClick={openNew} className={`${primaryBtnCls} w-full`}>
            <Plus className="h-4 w-4" aria-hidden />
            قاعدة جديدة
          </button>

          {rules.length === 0 ? (
            <div className={`${cardCls} mt-3 px-3.5 py-7 text-center`}>
              <p className="text-sm font-bold text-[var(--text-main)]">لا توجد قواعد استجابة بعد</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-[var(--text-muted)]">
                أنشئ أول قاعدة لتحديد من يحصل على الاستجابة للمحادثات ومتى، وفق الجمهور والفلاتر والجدول.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-2">
              {rules.map((r: any) => (
                <li
                  key={r.id}
                  className={`${cardCls} px-3.5 py-3`}
                  style={
                    r.enabled
                      ? { borderInlineStart: '3px solid var(--accent)' }
                      : { opacity: 0.56, filter: 'saturate(0.35)' }
                  }
                >
                  <div className="flex items-center gap-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[var(--text-main)]">{r.name}</span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-[var(--text-muted)]">{ruleMetaLine(r)}</span>
                    </span>
                    <Switch checked={r.enabled === true} onChange={(v) => void toggleRule(r, v)} ariaLabel={`تفعيل قاعدة ${r.name}`} />
                  </div>
                  <div className="mt-2.5 flex gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <button type="button" onClick={() => openEdit(r)} className={`${ghostBtnCls} flex-1`} style={{ minHeight: 40 }}>
                      <Pencil className="h-4 w-4" aria-hidden />
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteRule(r)}
                      aria-label={`حذف قاعدة ${r.name}`}
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13px] font-bold text-[var(--text-main)] transition-colors hover:border-[var(--bad)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                      حذف
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {editing && (
            <FullScreenForm
              title={editing.id ? 'تعديل قاعدة استجابة' : 'قاعدة استجابة جديدة'}
              onClose={() => setEditing(null)}
              footer={
                <div>
                  <p className="mb-2 text-[12.5px] font-semibold leading-relaxed text-[var(--text-muted)]">
                    {preview
                      ? `المعاينة المباشرة: ${preview.count} محادثات مطابقة الآن · الجدول ${preview.schedule_active_now ? 'نشط الآن' : 'غير نشط الآن'}`
                      : 'المعاينة المباشرة: جارٍ الحساب…'}
                  </p>
                  <div className="flex gap-2.5">
                    <button type="button" onClick={() => void saveRule()} disabled={busy || !form.name.trim()} className={`${primaryBtnCls} flex-1`} style={{ minHeight: 48 }}>
                      <Save className="h-4 w-4" aria-hidden />
                      {busy ? 'جارٍ الحفظ…' : 'حفظ القاعدة'}
                    </button>
                    <button type="button" onClick={() => setEditing(null)} disabled={busy} className={`${ghostBtnCls} flex-1`} style={{ minHeight: 48 }}>
                      إلغاء
                    </button>
                  </div>
                </div>
              }
            >
              <div className="space-y-4">
                <label className="block">
                  <span className={labelCls}>اسم القاعدة</span>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="مثال: استجابة محادثات الدعم" />
                </label>
                <label className="block">
                  <span className={labelCls}>نوع الوصول</span>
                  <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className={inputCls}>
                    {Object.entries(RULE_MODE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>

                <div className={`${cardCls} px-3.5 py-1`}>
                  <ToggleRow
                    title="المستجيب الأول"
                    hint="أول موظف يفتح المحادثة يحصل على الاستجابة"
                    checked={form.first_responder === true}
                    onChange={(v) => setForm({ ...form, first_responder: v })}
                  />
                  {form.first_responder === true && (
                    <div className="py-3">
                      <InlineNumberField
                        label="مهلة الصمت"
                        unit="ساعات"
                        min={1}
                        max={72}
                        value={form.first_responder_opts?.silence_hours ?? 4}
                        onChange={(v) => setForm({ ...form, first_responder_opts: { ...(form.first_responder_opts || {}), silence_hours: v } })}
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <StepperField label="الأولوية" min={1} max={10} value={form.priority} onChange={(v) => setForm({ ...form, priority: v })} />
                  <StepperField label="مدة الاستجابة" min={1} max={72} unit="ساعات" value={form.grant_ttl_hours ?? 4} onChange={(v) => setForm({ ...form, grant_ttl_hours: v })} />
                </div>

                <label className="block">
                  <span className={labelCls}>الجمهور</span>
                  <select
                    value={form.audience?.type || 'all'}
                    onChange={(e) => setForm({ ...form, audience: { ...form.audience, type: e.target.value } })}
                    className={inputCls}
                  >
                    <option value="all">كل أعضاء الصندوق</option>
                    <option value="roles">أدوار محددة</option>
                    <option value="staff">موظفون بأسمائهم</option>
                    <option value="trainees">المتدربون</option>
                  </select>
                </label>
                {form.audience?.type === 'staff' && (
                  <div className="flex flex-wrap gap-2">
                    {members.map((m: any) => {
                      const active = (form.audience.staff_ids || []).includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            const cur = new Set(form.audience.staff_ids || []);
                            if (active) cur.delete(m.id);
                            else cur.add(m.id);
                            setForm({ ...form, audience: { ...form.audience, staff_ids: Array.from(cur) } });
                          }}
                          className={`min-h-10 rounded-[10px] border-[1.5px] px-3 text-[13px] font-bold ${
                            active ? 'border-[var(--accent)] bg-[var(--card-surface)] text-[var(--accent)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {m.full_name}
                        </button>
                      );
                    })}
                  </div>
                )}
                {form.audience?.type === 'roles' && (
                  <input
                    value={(form.audience.role_keys || []).join(', ')}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        audience: { ...form.audience, role_keys: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) },
                      })
                    }
                    className={inputCls}
                    placeholder="مفاتيح الأدوار مفصولة بفواصل"
                    dir="ltr"
                  />
                )}

                <div className="space-y-3">
                  <label className="block">
                    <span className={labelCls}>نوع المحادثة</span>
                    <select value={f.is_group === undefined ? '' : f.is_group ? 'group' : 'dm'} onChange={(e) => setF({ is_group: e.target.value === '' ? undefined : e.target.value === 'group' })} className={inputCls}>
                      <option value="">الكل</option>
                      <option value="dm">فردية</option>
                      <option value="group">مجموعات</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className={labelCls}>الإسناد</span>
                    <select value={f.assignment || 'any'} onChange={(e) => setF({ assignment: e.target.value })} className={inputCls}>
                      <option value="any">الكل</option>
                      <option value="unassigned">غير مسندة</option>
                      <option value="assigned">مسندة</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className={labelCls}>تطابق الوسوم</span>
                    <select value={f.tag_match || 'any'} onChange={(e) => setF({ tag_match: e.target.value })} className={inputCls}>
                      <option value="any">أي وسم</option>
                      <option value="all">كل الوسوم</option>
                    </select>
                  </label>
                </div>
                <div>
                  <span className={labelCls}>مرشح الوسوم (محادثة أو جهة اتصال)</span>
                  <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3">
                    <TagPicker
                      tags={tags}
                      categories={categories}
                      scope="all"
                      selectedIds={f.tag_ids || []}
                      onToggle={(t) => {
                        const cur = new Set(f.tag_ids || []);
                        if (cur.has(t.id)) cur.delete(t.id);
                        else cur.add(t.id);
                        setF({ tag_ids: Array.from(cur) });
                      }}
                    />
                  </div>
                </div>

                <div>
                  <span className={labelCls}>الجدول (بتوقيت {tzLabel} — فارغ = دائماً)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {RULE_WEEKDAYS.map((d, i) => {
                      const active = (s.weekdays || []).includes(i);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            const cur = new Set(s.weekdays || []);
                            if (active) cur.delete(i);
                            else cur.add(i);
                            setS({ weekdays: Array.from(cur) });
                          }}
                          className={`min-h-10 rounded-lg border-[1.5px] px-2.5 text-[12px] font-bold ${
                            active ? 'border-[var(--accent)] bg-[var(--card-surface)] text-[var(--accent)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                          }`}
                        >
                          {d}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className={labelCls}>من ساعة</span>
                      <input type="time" value={s.daily_start || ''} onChange={(e) => setS({ daily_start: e.target.value || undefined })} className={inputCls} />
                    </label>
                    <label className="block">
                      <span className={labelCls}>إلى ساعة</span>
                      <input type="time" value={s.daily_end || ''} onChange={(e) => setS({ daily_end: e.target.value || undefined })} className={inputCls} />
                    </label>
                    <label className="block">
                      <span className={labelCls}>من تاريخ</span>
                      <input type="date" value={s.date_from || ''} onChange={(e) => setS({ date_from: e.target.value || undefined })} className={inputCls} />
                    </label>
                    <label className="block">
                      <span className={labelCls}>إلى تاريخ</span>
                      <input type="date" value={s.date_to || ''} onChange={(e) => setS({ date_to: e.target.value || undefined })} className={inputCls} />
                    </label>
                  </div>
                </div>
              </div>
            </FullScreenForm>
          )}
        </>
      )}
    </div>
  );
}

/* ── الرؤية والتعلم + المستجيب الأول على مستوى الصندوق ── */

function MobileVisibility({ inbox }: { inbox: InboxAdminItem }) {
  const { ask } = useOverlay();
  const [loading, setLoading] = useState(true);
  const [policyData, setPolicyData] = useState<any>(null);
  const [vis, setVis] = useState<any>({ mode: 'hidden', keep_request_options: true, learning: { enabled: false, staff_ids: [] } });
  const [fr, setFr] = useState<any>({ enabled: false, exclude_oversight: true, silence_hours: 24 });
  const [saving, setSaving] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const pol = await apiJson(`/api/inboxes/${inbox.id}/policy`);
      setPolicyData(pol);
      const storedVis = pol?.policy?.visibility;
      setVis({
        mode: storedVis?.mode || 'hidden',
        keep_request_options: storedVis?.keep_request_options ?? true,
        learning: {
          enabled: storedVis?.learning?.enabled === true,
          staff_ids: storedVis?.learning?.staff_ids || [],
        },
      });
      const storedFr = pol?.policy?.first_responder;
      setFr({
        enabled: storedFr?.enabled === true,
        exclude_oversight: storedFr?.exclude_oversight !== false,
        silence_hours: typeof storedFr?.silence_hours === 'number' ? storedFr.silence_hours : 24,
      });
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تحميل سياسة الرؤية', body: e?.message });
    } finally {
      setLoading(false);
    }
  }, [inbox.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const canWriteVis = policyData?.can_write?.visibility === true;
  const canWriteFr = policyData?.can_write?.first_responder === true;
  const members: any[] = policyData?.members || [];
  const visCustom = !sectionIsEmpty(policyData?.policy?.visibility);
  const frCustom = !sectionIsEmpty(policyData?.policy?.first_responder);

  async function saveSection(section: string, value: any, label: string) {
    setSaving(section);
    try {
      await apiJson(`/api/inboxes/${inbox.id}/policy`, 'PUT', { section, value });
      notify({ kind: 'success', title: `حُفظ ${label}` });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: `تعذر حفظ ${label}`, body: e?.message });
    } finally {
      setSaving('');
    }
  }

  async function resetSection(section: string, label: string) {
    const res = await ask({
      title: `إعادة تعيين ${label}؟`,
      body: 'سيعود القسم إلى الافتراضي العام ويفقد تخصيص هذا الصندوق.',
      confirmLabel: 'إعادة تعيين',
      cancelLabel: 'إلغاء',
    });
    if (!res.confirmed) return;
    await saveSection(section, null, label);
  }

  if (loading) return <p className="text-sm text-[var(--text-muted)]">جارٍ تحميل سياسة الرؤية والتعلم…</p>;

  return (
    <div>
      <section className={`${cardCls} px-3.5 py-1`}>
        <div className="border-b border-[var(--border-subtle)] py-3">
          <span className="block text-sm font-semibold text-[var(--text-main)]">وضع الرؤية</span>
          <span className="mt-0.5 block text-[12.5px] text-[var(--text-muted)]">{visCustom ? 'إعداد مخصص لهذا الصندوق' : 'يرث الإعدادات العامة'}</span>
          <span className="mt-2.5 flex overflow-hidden rounded-[10px] border-[1.5px] border-[var(--border-subtle)]" role="group" aria-label="وضع الرؤية">
            <button
              type="button"
              disabled={!canWriteVis}
              onClick={() => setVis({ ...vis, mode: 'visible_readonly' })}
              className={`min-h-[44px] flex-1 px-3 text-[13px] font-bold disabled:opacity-50 ${vis.mode === 'visible_readonly' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
            >
              ظاهر — قراءة فقط
            </button>
            <button
              type="button"
              disabled={!canWriteVis}
              onClick={() => setVis({ ...vis, mode: 'hidden' })}
              className={`min-h-[44px] flex-1 px-3 text-[13px] font-bold disabled:opacity-50 ${vis.mode === 'hidden' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
            >
              مخفي
            </button>
          </span>
        </div>
        {!canWriteVis ? (
          <div className="py-3">
            <LockNote />
          </div>
        ) : (
          <>
            <ToggleRow title="إبقاء خيارات الطلبات ظاهرة" checked={vis.keep_request_options !== false} onChange={(v) => setVis({ ...vis, keep_request_options: v })} />
            <ToggleRow title="وضع التعلم" checked={vis.learning?.enabled === true} onChange={(v) => setVis({ ...vis, learning: { ...(vis.learning || {}), enabled: v } })} />
            <div className="py-3">
              <span className={labelCls}>المتعلمون (من أعضاء هذا الصندوق، إضافة لدور المتدرب)</span>
              {members.length === 0 ? (
                <p className="text-[13px] text-[var(--text-muted)]">لا أعضاء في هذا الصندوق بعد — أضف موظفين من تبويب «الموظفون».</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {members.map((m: any) => {
                    const active = (vis.learning?.staff_ids || []).includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          const cur = new Set(vis.learning?.staff_ids || []);
                          if (active) cur.delete(m.id);
                          else cur.add(m.id);
                          setVis({ ...vis, learning: { ...(vis.learning || {}), staff_ids: Array.from(cur) } });
                        }}
                        className={`min-h-10 rounded-[10px] border-[1.5px] px-3 text-[13px] font-bold ${
                          active ? 'border-[var(--accent)] bg-[var(--card-surface)] text-[var(--accent)]' : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {m.full_name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="space-y-2 border-t border-[var(--border-subtle)] py-3">
              <button type="button" onClick={() => void saveSection('visibility', vis, 'الرؤية والتعلم')} disabled={saving === 'visibility'} className={`${primaryBtnCls} w-full`}>
                <Save className="h-4 w-4" aria-hidden />
                {saving === 'visibility' ? 'جارٍ الحفظ…' : 'حفظ الرؤية والتعلم'}
              </button>
              {visCustom && (
                <button type="button" onClick={() => void resetSection('visibility', 'سياسة الرؤية')} className={`${ghostBtnCls} w-full`}>
                  إعادة تعيين للافتراضي
                </button>
              )}
            </div>
          </>
        )}
      </section>

      <section className={`${cardCls} mt-3 px-3.5 py-1`}>
        <div className="border-b border-[var(--border-subtle)] py-3">
          <h3 className="text-[15px] font-extrabold text-[var(--text-main)]">المستجيب الأول — على مستوى الصندوق</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">{frCustom ? 'إعداد مخصص لهذا الصندوق' : 'يرث الإعدادات العامة'}</p>
        </div>
        {!canWriteFr ? (
          <div className="py-3">
            <LockNote />
          </div>
        ) : (
          <>
            <ToggleRow title="مفعّل للمحادثات الفردية غير المسندة" checked={fr.enabled === true} onChange={(v) => setFr({ ...fr, enabled: v })} />
            <ToggleRow title="ردود الرقابة لا تقتنص المحادثة" checked={fr.exclude_oversight !== false} onChange={(v) => setFr({ ...fr, exclude_oversight: v })} />
            <div className="py-3">
              <InlineNumberField label="مهلة صمت المقتنص" unit="ساعات" min={1} max={168} value={fr.silence_hours ?? 24} onChange={(v) => setFr({ ...fr, silence_hours: v })} />
            </div>
            <div className="space-y-2 border-t border-[var(--border-subtle)] py-3">
              <button type="button" onClick={() => void saveSection('first_responder', fr, 'المستجيب الأول')} disabled={saving === 'first_responder'} className={`${primaryBtnCls} w-full`}>
                <Save className="h-4 w-4" aria-hidden />
                {saving === 'first_responder' ? 'جارٍ الحفظ…' : 'حفظ المستجيب الأول'}
              </button>
              {frCustom && (
                <button type="button" onClick={() => void resetSection('first_responder', 'المستجيب الأول')} className={`${ghostBtnCls} w-full`}>
                  إعادة تعيين للافتراضي
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/* ── سجل الأحداث: آخر 50 حدثاً ── */

function MobileEvents({ inbox, staff }: { inbox: InboxAdminItem; staff: StaffOption[] }) {
  const [events, setEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const ev = await apiJson(`/api/inboxes/${inbox.id}/policy-events?limit=50`);
      setEvents(ev.events || []);
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تحميل سجل الأحداث', body: e?.message });
    } finally {
      setLoading(false);
    }
  }, [inbox.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const staffName = (id: string) => staffById.get(id)?.full_name || 'موظف';
  const actorName = (actor: any): string => {
    if (!actor || actor === 'system') return 'النظام';
    return staffById.get(String(actor))?.full_name || 'موظف';
  };

  return (
    <div>
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-[13px] text-[var(--text-muted)]">آخر 50 حدثاً لهذا الصندوق.</p>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-10 flex-none items-center gap-1.5 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13px] font-bold text-[var(--text-main)] disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden />
          تحديث
        </button>
      </div>

      <section className={`${cardCls} mt-3 overflow-hidden`}>
        {loading ? (
          <p className="px-3.5 py-4 text-sm text-[var(--text-muted)]">جارٍ تحميل سجل الأحداث…</p>
        ) : events.length === 0 ? (
          <p className="px-3.5 py-8 text-center text-[13.5px] text-[var(--text-muted)]">لا توجد أحداث بعد لهذا الصندوق</p>
        ) : (
          events.map((e: any) => {
            const summary = eventDetailsSummary(e, staffName);
            return (
              <div key={e.id} className="border-b border-[var(--border-subtle)] px-3.5 py-3 last:border-b-0">
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 text-sm font-bold text-[var(--text-main)]">{POLICY_ACTION_LABELS[e.action] || e.action}</span>
                  <span className="flex-none text-[12px] text-[var(--text-muted)]">{formatEventTime(e.created_at)}</span>
                </div>
                <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
                  بواسطة: {actorName(e.actor)}
                  {summary ? ` · ${summary}` : ''}
                </p>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
