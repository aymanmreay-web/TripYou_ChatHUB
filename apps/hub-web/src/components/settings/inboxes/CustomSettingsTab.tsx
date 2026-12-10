'use client';

/**
 * تبويب «إعدادات مخصصة للصناديق» (إعادة هيكلة إدارة الصناديق، المرحلة 3 —
 * اللوحة المعتمدة): بطاقة ترويسة الصندوق المحدد هي نفسها مفتاح التبديل —
 * تضغطها فتنفتح لوحة قائمة بكل الصناديق مع بحث. الاختيار في ?inbox=
 * والتبويب الداخلي في ?itab= عبر lib/navigation/urlParams (نفس متجر
 * المرحلة 2 الذي يكتب عبره الشريط الجانبي المتحول ?tab=custom&inbox=).
 *
 * التبويبات الداخلية: نظرة عامة / الموظفون والوصول / الإسناد التلقائي /
 * قواعد الاستجابة / الرؤية والتعلم / سجل الأحداث — كلها على واجهات
 * المرحلتين 1 و2 القائمة (سياسات، قواعد استجابة، أعضاء، أحداث) دون أي
 * مسار جديد. بلا حبوب ملوّنة: الحالات نصوص ونقاط حالة فقط، والأرقام
 * غربية في كل النصوص المولّدة.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserMinus,
  X,
} from 'lucide-react';
import { useOverlay } from '../../overlay/OverlayProvider';
import { notify } from '../../overlay/notify';
import { TagPicker } from '../../tags/TagPicker';
import type { CategorizedTag, TagCategoryDef } from '../../../lib/tags/grouping';
import { useUrlParam, setUrlParams } from '../../../lib/navigation/urlParams';
import { InboxIcon } from './InboxIcon';
import { InboxFormDialog, type InboxDialogState } from './InboxFormDialog';
import {
  INBOX_FILTER_LABELS,
  apiJson,
  fetchInboxMembers,
  fetchInboxesAdmin,
  fetchLineOptions,
  fetchStaffOptions,
  lineDisplayName,
  type InboxAdminItem,
  type InboxMemberFull,
  type LineOptionFull,
  type StaffOption,
} from './inboxAdminShared';
import {
  InlineNumberField,
  LockNote,
  POLICY_ACTION_LABELS,
  StepperField,
  Switch,
  ToggleRow,
  cardCls,
  cardHeadCls,
  cardTitleCls,
  eventDetailsSummary,
  formatEventTime,
  formatRelativeTime,
  ghostBtnCls,
  inputCls,
  labelCls,
  saveBtnCls,
  useSystemTimezoneLabel,
} from './inboxSettingsUi';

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

type InnerTabKey = 'overview' | 'members' | 'auto' | 'rules' | 'visibility' | 'events';
const INNER_TABS: { key: InnerTabKey; label: string }[] = [
  { key: 'overview', label: 'نظرة عامة' },
  { key: 'members', label: 'الموظفون والوصول' },
  { key: 'auto', label: 'الإسناد التلقائي' },
  { key: 'rules', label: 'قواعد الاستجابة' },
  { key: 'visibility', label: 'الرؤية والتعلم' },
  { key: 'events', label: 'سجل الأحداث' },
];

/* ═══════════════ المضيف: ترويسة التبديل + التبويبات الداخلية ═══════════════ */

export function CustomSettingsTab() {
  const inboxParam = useUrlParam('inbox');
  const itabParam = useUrlParam('itab');
  const [inboxes, setInboxes] = useState<InboxAdminItem[]>([]);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [lines, setLines] = useState<LineOptionFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const [dialog, setDialog] = useState<InboxDialogState>(null);

  // إغلاق منتقي الصناديق عند الضغط خارجه أو بـ Escape (نمط ModernColorPicker:
  // مستمع mousedown على المستند بدل طبقة خلفية يدوية بملء الشاشة)
  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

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
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الصناديق');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = useMemo(() => {
    if (inboxes.length === 0) return null;
    return inboxes.find((ib) => ib.id === inboxParam) || inboxes[0];
  }, [inboxes, inboxParam]);

  // اختيار ضمني (أول صندوق) يُكتب في العنوان حتى يبقى الرابط قابلاً للمشاركة
  useEffect(() => {
    if (selected && inboxParam !== selected.id) setUrlParams({ inbox: selected.id });
  }, [selected, inboxParam]);

  const itab: InnerTabKey = INNER_TABS.some((t) => t.key === itabParam) ? (itabParam as InnerTabKey) : 'overview';
  const jumpTo = useCallback((key: InnerTabKey) => setUrlParams({ itab: key === 'overview' ? null : key }), []);

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const supervisorName = selected?.supervisor_id ? staffById.get(selected.supervisor_id)?.full_name : undefined;
  const filteredInboxes = inboxes.filter(
    (ib) => pickerSearch.trim() === '' || ib.name_ar.includes(pickerSearch.trim())
  );

  return (
    <div dir="rtl">
      <div className="border-b-2 border-[var(--border-subtle)] pb-2.5">
        <h2 className="flex items-center gap-[9px] text-[17px] font-extrabold text-[var(--text-main)]">
          <InboxIcon className="h-5 w-5 text-[var(--accent)]" />
          إعدادات مخصصة للصناديق
        </h2>
        <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">اختر صندوقاً من القائمة لعرض إعداداته وتعديلها.</p>
      </div>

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
      ) : !selected ? (
        <p className="mt-6 py-4 text-center text-[13.5px] text-[var(--text-muted)]">
          لا توجد صناديق بعد — أنشئ أول صندوق من تبويب «الصناديق».
        </p>
      ) : (
        <>
          {/* بطاقة الترويسة = مفتاح التبديل بين الصناديق */}
          <div className="relative mt-4" ref={pickerRef}>
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={pickerOpen}
              title="اضغط للتبديل بين الصناديق"
              className={`${cardCls} block w-full overflow-hidden text-start transition-shadow hover:shadow-md`}
            >
              <span className="block h-1" style={{ background: selected.color_hex }} aria-hidden />
              <span
                className="flex items-center gap-3 px-4 py-3.5"
                style={{ background: `color-mix(in srgb, ${selected.color_hex} 10%, var(--card-bg))` }}
              >
                <span
                  className="grid h-11 w-11 flex-none place-items-center rounded-[11px] text-white shadow"
                  style={{ background: selected.color_hex }}
                  aria-hidden
                >
                  <InboxIcon className="h-6 w-6" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-extrabold leading-[1.5] text-[var(--text-main)]">
                    {selected.name_ar}
                  </span>
                  <span className="block truncate text-[13px] leading-[1.6] text-[var(--text-muted)]">
                    {INBOX_FILTER_LABELS[selected.filter_type] || selected.filter_type} · {linesText(selected)} · المشرف:{' '}
                    {supervisorName || 'غير مُسند'}
                  </span>
                </span>
                <span className="flex flex-none items-center gap-1 text-[13px] font-bold text-[var(--accent)]">
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${pickerOpen ? 'rotate-180' : ''}`}
                    aria-hidden
                  />
                  تبديل
                </span>
              </span>
            </button>

            {pickerOpen && (
              <>
                <div className={`${cardCls} absolute inset-x-0 top-full z-20 mt-2 overflow-hidden`} role="listbox" aria-label="قائمة الصناديق">
                  <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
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
                  <div className="max-h-[320px] overflow-y-auto py-1.5">
                    {filteredInboxes.length === 0 ? (
                      <p className="px-4 py-6 text-center text-[13px] text-[var(--text-muted)]">
                        لا توجد صناديق مطابقة للبحث
                      </p>
                    ) : (
                      filteredInboxes.map((ib) => (
                        <button
                          key={ib.id}
                          type="button"
                          role="option"
                          aria-selected={ib.id === selected.id}
                          onClick={() => {
                            setUrlParams({ inbox: ib.id });
                            setPickerOpen(false);
                            setPickerSearch('');
                          }}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-start transition-colors hover:bg-[var(--card-surface)] ${ib.id === selected.id ? 'bg-[var(--card-surface)]' : ''}`}
                        >
                          <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: ib.color_hex }} aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-[var(--text-main)]">{ib.name_ar}</span>
                            <span className="block truncate text-[12px] text-[var(--text-muted)]">
                              {INBOX_FILTER_LABELS[ib.filter_type] || ib.filter_type} · {linesText(ib)}
                            </span>
                          </span>
                          {ib.id === selected.id && (
                            <span className="flex-none text-[12px] font-bold text-[var(--accent)]">المحدد حالياً</span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* التبويبات الداخلية */}
          <div className="mt-4 flex flex-wrap gap-1 border-b-2 border-[var(--border-subtle)]" role="tablist" aria-label="أقسام الصندوق">
            {INNER_TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={itab === t.key}
                onClick={() => jumpTo(t.key)}
                className={`-mb-[2px] border-b-2 px-3.5 pb-2.5 pt-1 text-[13.5px] font-bold transition-colors ${
                  itab === t.key
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="mt-4" key={selected.id}>
            {itab === 'overview' && (
              <OverviewTab
                inbox={selected}
                lines={lines}
                onEdit={() => setDialog({ mode: 'edit', inbox: selected })}
                onJump={jumpTo}
              />
            )}
            {itab === 'members' && <MembersTab inbox={selected} staff={staff} />}
            {itab === 'auto' && <AutoAssignTab inbox={selected} />}
            {itab === 'rules' && <RulesTab inbox={selected} />}
            {itab === 'visibility' && <VisibilityTab inbox={selected} />}
            {itab === 'events' && <EventsTab inbox={selected} staff={staff} />}
          </div>

          <InboxFormDialog
            state={dialog}
            inboxes={inboxes}
            staff={staff}
            lines={lines}
            onClose={() => setDialog(null)}
            onSaved={() => void load()}
          />
        </>
      )}
    </div>
  );
}

/* ═══════════════ أ) نظرة عامة ═══════════════ */

function OverviewTab({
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
  if (!inbox.supervisor_id)
    gaps.push({ key: 'sup', text: 'لا مشرف معيّن لهذا الصندوق', actionLabel: 'تعيين مشرف', run: onEdit });
  if ((inbox.line_ids || []).length === 0)
    gaps.push({ key: 'lines', text: 'لا خطوط مرتبطة بهذا الصندوق', actionLabel: 'ربط خطوط', run: onEdit });
  if (members !== null && members.length === 0)
    gaps.push({ key: 'members', text: 'لا موظفون مرتبطون بهذا الصندوق', actionLabel: 'إضافة موظفين', run: () => onJump('members') });
  if (rules !== null && !rules.some((r) => r.enabled))
    gaps.push({ key: 'rules', text: 'لا قاعدة استجابة مفعّلة لهذا الصندوق', actionLabel: 'إضافة قاعدة', run: () => onJump('rules') });

  const linkedLines = (inbox.line_ids || [])
    .map((instance) => lines.find((l) => l.instance_name === instance))
    .filter((l): l is LineOptionFull => !!l);

  return (
    <div>
      <div className="flex justify-start">
        <button type="button" onClick={onEdit} className={saveBtnCls}>
          <Pencil className="h-4 w-4" aria-hidden />
          تعديل الصندوق
        </button>
      </div>

      {/* اكتمال الإعداد */}
      <section className={`${cardCls} mt-4`}>
        {members === null || rules === null ? (
          <p className="px-5 py-4 text-sm text-[var(--text-muted)]">جارٍ فحص اكتمال الإعداد…</p>
        ) : gaps.length === 0 ? (
          <div className="px-5 py-4">
            <p className="flex items-center gap-2 text-[15px] font-extrabold text-[var(--text-main)]">
              <CheckCircle2 className="h-5 w-5 text-[var(--ok)]" aria-hidden />
              الإعداد مكتمل
            </p>
            <p className="mt-1 text-[13px] text-[var(--text-muted)]">
              المشرف والخطوط والموظفون وقواعد الاستجابة كلها معيّنة لهذا الصندوق.
            </p>
          </div>
        ) : (
          <>
            <div className={cardHeadCls}>
              <h3 className={cardTitleCls}>اكتمال الإعداد</h3>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">بنود ناقصة تؤثر على عمل هذا الصندوق:</p>
            </div>
            <div className="px-5 py-2">
              {gaps.map((g) => (
                <div key={g.key} className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0">
                  <span className="h-2 w-2 flex-none rounded-full bg-[var(--bad)]" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm font-semibold text-[var(--text-main)]">{g.text}</span>
                  <button type="button" onClick={g.run} className={ghostBtnCls}>
                    {g.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* الخطوط المرتبطة وحالتها الحية */}
      <section className={`${cardCls} mt-3.5`}>
        <div className={cardHeadCls}>
          <h3 className={cardTitleCls}>الخطوط المرتبطة</h3>
        </div>
        <div className="px-5 py-2">
          {linkedLines.length === 0 ? (
            <p className="py-2.5 text-[13px] text-[var(--text-muted)]">لا خطوط مرتبطة بهذا الصندوق بعد.</p>
          ) : (
            linkedLines.map((l) => {
              const connected = l.status === 'open';
              return (
                <div key={l.id} className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0">
                  <span
                    className="h-2.5 w-2.5 flex-none rounded-full"
                    style={{ background: connected ? 'var(--ok)' : 'var(--bad)' }}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-main)]">
                    {lineDisplayName(l)}
                  </span>
                  <span className="flex-none text-[13px] font-semibold text-[var(--text-muted)]">
                    {connected ? 'متصل' : 'منقطع'}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* آخر الأحداث — مختصر */}
      <section className={`${cardCls} mt-3.5`}>
        <div className={`${cardHeadCls} flex items-center justify-between gap-3`}>
          <h3 className={cardTitleCls}>آخر الأحداث</h3>
          <button type="button" onClick={() => onJump('events')} className={ghostBtnCls}>
            عرض سجل الأحداث
          </button>
        </div>
        <div className="px-5 py-2">
          {events.length === 0 ? (
            <p className="py-2.5 text-[13px] text-[var(--text-muted)]">لا توجد أحداث بعد لهذا الصندوق.</p>
          ) : (
            events.map((e: any) => (
              <div key={e.id} className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-2.5 last:border-b-0">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--text-main)]">
                  {POLICY_ACTION_LABELS[e.action] || e.action}
                </span>
                <span className="flex-none text-[12.5px] text-[var(--text-muted)]">{formatRelativeTime(e.created_at)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

/* ═══════════════ ب) الموظفون والوصول ═══════════════ */

function MembersTab({ inbox, staff }: { inbox: InboxAdminItem; staff: StaffOption[] }) {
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
      await apiJson(`/api/inboxes/${inbox.id}/members`, 'PUT', {
        staff_id: newStaffId,
        can_reply: true,
        can_assign: false,
      });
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
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setPickerOpen((v) => !v)} className={saveBtnCls}>
          <Plus className="h-4 w-4" aria-hidden />
          إضافة موظف
        </button>
        <p className="text-[13px] text-[var(--text-muted)]">الموظفون المرتبطون بهذا الصندوق وصلاحيات كل منهم.</p>
      </div>

      {pickerOpen && (
        <div className={`${cardCls} mt-3.5 px-5 py-4`}>
          {nonMembers.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)]">جميع الموظفين مرتبطون بهذا الصندوق — لا أحد متاح للإضافة.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[240px] flex-1">
                <span className={labelCls}>الموظف</span>
                <select value={newStaffId} onChange={(e) => setNewStaffId(e.target.value)} className={`${inputCls} w-full`}>
                  <option value="">— اختر موظفاً —</option>
                  {nonMembers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                      {s.role_name ? ` (${s.role_name})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => void addMember()} disabled={!newStaffId || adding} className={saveBtnCls}>
                {adding ? 'جارٍ الإضافة…' : 'إضافة إلى الصندوق'}
              </button>
              <button type="button" onClick={() => setPickerOpen(false)} className={ghostBtnCls}>
                إلغاء
              </button>
            </div>
          )}
        </div>
      )}

      <div className={`${cardCls} mt-3.5 overflow-hidden`}>
        <div className="hidden grid-cols-[1fr_140px_130px_130px_44px] gap-3 border-b border-[var(--border-subtle)] bg-[var(--card-surface)] px-5 py-2.5 text-[12px] font-extrabold text-[var(--text-muted)] sm:grid">
          <span>الموظف</span>
          <span>الدور</span>
          <span>يمكنه الرد</span>
          <span>يمكنه الإسناد</span>
          <span />
        </div>
        {loading ? (
          <p className="px-5 py-4 text-sm text-[var(--text-muted)]">جارٍ تحميل الموظفين…</p>
        ) : members.length === 0 ? (
          <p className="px-5 py-6 text-center text-[13px] text-[var(--text-muted)]">
            لا موظفون مرتبطون بهذا الصندوق بعد — أضف أول موظف من زر «إضافة موظف».
          </p>
        ) : (
          members.map((m) => {
            const role = staffById.get(m.staff_id)?.role_name || m.role_key || '—';
            return (
              <div
                key={m.staff_id}
                className="grid grid-cols-1 gap-2 border-b border-[var(--border-subtle)] px-5 py-3 last:border-b-0 sm:grid-cols-[1fr_140px_130px_130px_44px] sm:items-center sm:gap-3"
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[var(--card-surface)] text-[12px] font-extrabold text-[var(--text-muted)]" aria-hidden>
                    {(m.full_name || '؟').trim().charAt(0)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-[var(--text-main)]">{m.full_name}</span>
                    <span className="block text-[12px] text-[var(--text-muted)] sm:hidden">{role}</span>
                  </span>
                </span>
                <span className="hidden text-[13px] text-[var(--text-muted)] sm:block">{role}</span>
                <span className="flex items-center gap-2">
                  <Switch
                    checked={m.can_reply}
                    onChange={(v) => void writeFlags(m, { can_reply: v })}
                    ariaLabel={`يمكنه الرد — ${m.full_name}`}
                  />
                  <span className="text-[12.5px] font-semibold text-[var(--text-muted)] sm:hidden">يمكنه الرد</span>
                </span>
                <span className="flex items-center gap-2">
                  <Switch
                    checked={m.can_assign}
                    onChange={(v) => void writeFlags(m, { can_assign: v })}
                    ariaLabel={`يمكنه الإسناد — ${m.full_name}`}
                  />
                  <span className="text-[12.5px] font-semibold text-[var(--text-muted)] sm:hidden">يمكنه الإسناد</span>
                </span>
                <span>
                  <button
                    type="button"
                    onClick={() => void removeMember(m)}
                    aria-label={`إزالة ${m.full_name} من الصندوق`}
                    title="إزالة من الصندوق"
                    className="grid h-9 w-9 place-items-center rounded-lg border-[1.5px] border-[var(--border-subtle)] text-[var(--text-muted)] transition-colors hover:border-[var(--bad)] hover:text-[var(--bad)]"
                  >
                    <UserMinus className="h-4 w-4" aria-hidden />
                  </button>
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ═══════════════ ج) الإسناد التلقائي — وراثة أولاً ═══════════════ */

const AA_STRATEGIES: Record<string, string> = {
  rotation: 'دوران دائري',
  least_loaded: 'الأقل حملاً',
  longest_waiting: 'الأقدم انتظاراً',
  capacity_weighted: 'موزون بالسعة',
  tag_routed: 'توجيه بالوسوم',
};

/** تطبيع أي شكل إسناد (عام أو مخصص) إلى مسودة نموذج كاملة القيم */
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

function AutoAssignTab({ inbox }: { inbox: InboxAdminItem }) {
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
      // الوارث يعرض القيم العامة الفعلية مقروءة؛ المخصص يعرض قسمه المخزّن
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
      // إيقاف الوراثة: تُفتح الحقول ومسودتها هي القيم العامة الحالية نفسها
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
      {/* شريط المصدر */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-4 py-2.5">
        <span className="text-[13.5px] font-bold text-[var(--text-main)]">
          المصدر الحالي: {useGeneral ? 'الافتراضي العام' : 'مخصص لهذا الصندوق'}
        </span>
        <span className="text-[12.5px] font-semibold text-[var(--text-muted)]">
          {useGeneral ? 'يرث الإعدادات العامة' : 'إعداد مخصص لهذا الصندوق'}
        </span>
        {globalCfg?.kill_switch === true && (
          <span className="text-[12.5px] font-semibold text-[var(--bad)]">
            مفتاح الإيقاف العام مفعّل — الإسناد التلقائي متوقف في جميع الصناديق
          </span>
        )}
      </div>

      {!canWrite ? (
        <div className="mt-3.5">
          <LockNote />
        </div>
      ) : (
        <section className={`${cardCls} mt-3.5 px-5 py-1.5`}>
          {/* المفتاح الأول: استخدام الإعدادات العامة */}
          <ToggleRow
            title="استخدام الإعدادات العامة"
            hint="عند إيقاف هذا المفتاح يمكنك تخصيص الإسناد لهذا الصندوق"
            checked={useGeneral}
            onChange={(v) => void toggleUseGeneral(v)}
            disabled={saving}
          />
          <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0 disabled:opacity-70">
            <ToggleRow
              title="الإسناد التلقائي مفعّل"
              checked={draft.enabled === true}
              onChange={(v) => setDraft({ ...draft, enabled: v })}
            />
            <ToggleRow
              title="يشمل المجموعات"
              checked={draft.include_groups === true}
              onChange={(v) => setDraft({ ...draft, include_groups: v })}
            />
            <ToggleRow
              title="الربط بالوردية والحضور"
              checked={draft.bind_shifts !== false}
              onChange={(v) => setDraft({ ...draft, bind_shifts: v })}
            />
            <ToggleRow
              title="تجاهل الوردية"
              hint="يُسجَّل في سجل الأحداث عند تفعيله"
              checked={draft.ignore_shift === true}
              onChange={(v) => setDraft({ ...draft, ignore_shift: v })}
            />
            <div className="flex flex-wrap items-end gap-x-8 gap-y-3 py-3">
              <label>
                <span className={labelCls}>الاستراتيجية</span>
                <select
                  value={draft.strategy}
                  onChange={(e) => setDraft({ ...draft, strategy: e.target.value })}
                  className={`${inputCls} block w-[190px]`}
                >
                  {Object.entries(AA_STRATEGIES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className={labelCls}>النطاق</span>
                <select
                  value={draft.scope}
                  onChange={(e) => setDraft({ ...draft, scope: e.target.value })}
                  className={`${inputCls} block w-[190px]`}
                >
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
      )}

      {canWrite && (
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-3.5">
          <button type="button" onClick={() => void save()} disabled={saving || useGeneral} className={saveBtnCls}>
            <Save className="h-4 w-4" aria-hidden />
            {saving ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}
          </button>
          {useGeneral && (
            <span className="text-[13px] text-[var(--text-muted)]">
              أوقف «استخدام الإعدادات العامة» أعلاه لتفعيل الحقول وتخصيصها لهذا الصندوق.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/* ═══════════════ د) قواعد الاستجابة ═══════════════ */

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

function RulesTab({ inbox }: { inbox: InboxAdminItem }) {
  const { ask } = useOverlay();
  const tzLabel = useSystemTimezoneLabel();
  const [rules, setRules] = useState<any[]>([]);
  const [policyData, setPolicyData] = useState<any>(null);
  const [tags, setTags] = useState<CategorizedTag[]>([]);
  const [categories, setCategories] = useState<TagCategoryDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any>(null); // null = مغلق؛ {} = جديد؛ {id} = تعديل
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

  /* المعاينة المباشرة: تُحدَّث تلقائياً مع تغيّر فلاتر/جدول المحرر */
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
          <div className="flex items-center gap-3">
            <button type="button" onClick={openNew} className={saveBtnCls}>
              <Plus className="h-4 w-4" aria-hidden />
              قاعدة جديدة
            </button>
            <p className="text-[13px] text-[var(--text-muted)]">قواعد تمنح الاستجابة للمحادثات تلقائياً وفق الجمهور والفلاتر والجدول.</p>
          </div>

          {editing && (
            <div className={`${cardCls} mt-3.5 px-5 py-4`} style={{ borderColor: 'var(--accent)' }}>
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-[15px] font-extrabold text-[var(--text-main)]">
                  {editing.id ? 'تعديل قاعدة استجابة' : 'قاعدة استجابة جديدة'}
                </h4>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  aria-label="إغلاق المحرر"
                  className="grid h-8 w-8 place-items-center rounded-lg text-[var(--text-muted)] transition-colors hover:text-[var(--text-main)]"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label>
                  <span className={labelCls}>اسم القاعدة</span>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className={`${inputCls} w-full`}
                    placeholder="مثال: استجابة محادثات الدعم"
                  />
                </label>
                <label>
                  <span className={labelCls}>نوع الوصول</span>
                  <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className={`${inputCls} w-full`}>
                    {Object.entries(RULE_MODE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-1">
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
                      onChange={(v) =>
                        setForm({ ...form, first_responder_opts: { ...(form.first_responder_opts || {}), silence_hours: v } })
                      }
                    />
                  </div>
                )}
              </div>

              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <StepperField
                  label="الأولوية"
                  min={1}
                  max={10}
                  value={form.priority}
                  onChange={(v) => setForm({ ...form, priority: v })}
                />
                <StepperField
                  label="مدة الاستجابة"
                  min={1}
                  max={72}
                  unit="ساعات"
                  value={form.grant_ttl_hours ?? 4}
                  onChange={(v) => setForm({ ...form, grant_ttl_hours: v })}
                />
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label>
                  <span className={labelCls}>الجمهور</span>
                  <select
                    value={form.audience?.type || 'all'}
                    onChange={(e) => setForm({ ...form, audience: { ...form.audience, type: e.target.value } })}
                    className={`${inputCls} w-full`}
                  >
                    <option value="all">كل أعضاء الصندوق</option>
                    <option value="roles">أدوار محددة</option>
                    <option value="staff">موظفون بأسمائهم</option>
                    <option value="trainees">المتدربون</option>
                  </select>
                </label>
              </div>
              {form.audience?.type === 'staff' && (
                <div className="mt-2 flex flex-wrap gap-2">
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
                        className={`min-h-9 rounded-[10px] border-[1.5px] px-3 text-[13px] font-bold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--card-surface)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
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
                      audience: {
                        ...form.audience,
                        role_keys: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean),
                      },
                    })
                  }
                  className={`${inputCls} mt-2 w-full`}
                  placeholder="مفاتيح الأدوار مفصولة بفواصل"
                  dir="ltr"
                />
              )}

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label>
                  <span className={labelCls}>نوع المحادثة</span>
                  <select
                    value={f.is_group === undefined ? '' : f.is_group ? 'group' : 'dm'}
                    onChange={(e) => setF({ is_group: e.target.value === '' ? undefined : e.target.value === 'group' })}
                    className={`${inputCls} w-full`}
                  >
                    <option value="">الكل</option>
                    <option value="dm">فردية</option>
                    <option value="group">مجموعات</option>
                  </select>
                </label>
                <label>
                  <span className={labelCls}>الإسناد</span>
                  <select value={f.assignment || 'any'} onChange={(e) => setF({ assignment: e.target.value })} className={`${inputCls} w-full`}>
                    <option value="any">الكل</option>
                    <option value="unassigned">غير مسندة</option>
                    <option value="assigned">مسندة</option>
                  </select>
                </label>
                <label>
                  <span className={labelCls}>تطابق الوسوم</span>
                  <select value={f.tag_match || 'any'} onChange={(e) => setF({ tag_match: e.target.value })} className={`${inputCls} w-full`}>
                    <option value="any">أي وسم</option>
                    <option value="all">كل الوسوم</option>
                  </select>
                </label>
              </div>
              <div className="mt-3">
                <span className={labelCls}>مرشح الوسوم (محادثة أو جهة اتصال)</span>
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

              <div className="mt-4">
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
                        className={`min-h-8 rounded-lg border-[1.5px] px-2.5 text-[12px] font-bold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--card-surface)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-4">
                  <label>
                    <span className={labelCls}>من ساعة</span>
                    <input type="time" value={s.daily_start || ''} onChange={(e) => setS({ daily_start: e.target.value || undefined })} className={`${inputCls} w-full`} />
                  </label>
                  <label>
                    <span className={labelCls}>إلى ساعة</span>
                    <input type="time" value={s.daily_end || ''} onChange={(e) => setS({ daily_end: e.target.value || undefined })} className={`${inputCls} w-full`} />
                  </label>
                  <label>
                    <span className={labelCls}>من تاريخ</span>
                    <input type="date" value={s.date_from || ''} onChange={(e) => setS({ date_from: e.target.value || undefined })} className={`${inputCls} w-full`} />
                  </label>
                  <label>
                    <span className={labelCls}>إلى تاريخ</span>
                    <input type="date" value={s.date_to || ''} onChange={(e) => setS({ date_to: e.target.value || undefined })} className={`${inputCls} w-full`} />
                  </label>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-3.5">
                <span className="text-[13px] font-semibold text-[var(--text-muted)]">
                  {preview
                    ? `المعاينة المباشرة: ${preview.count} محادثات مطابقة الآن · الجدول ${preview.schedule_active_now ? 'نشط الآن' : 'غير نشط الآن'}`
                    : 'المعاينة المباشرة: جارٍ الحساب…'}
                </span>
                <span className="ms-auto flex gap-2">
                  <button type="button" onClick={() => setEditing(null)} className={ghostBtnCls}>
                    إلغاء
                  </button>
                  <button type="button" onClick={() => void saveRule()} disabled={busy || !form.name.trim()} className={saveBtnCls}>
                    <Save className="h-4 w-4" aria-hidden />
                    {busy ? 'جارٍ الحفظ…' : 'حفظ القاعدة'}
                  </button>
                </span>
              </div>
            </div>
          )}

          {/* قائمة القواعد — بنية موحّدة لكل صف */}
          {rules.length === 0 && !editing ? (
            <div className={`${cardCls} mt-3.5 px-5 py-8 text-center`}>
              <p className="text-sm font-bold text-[var(--text-main)]">لا توجد قواعد استجابة بعد</p>
              <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-[var(--text-muted)]">
                أنشئ أول قاعدة لتحديد من يحصل على الاستجابة للمحادثات ومتى، وفق الجمهور والفلاتر والجدول.
              </p>
              <button type="button" onClick={openNew} className={`${saveBtnCls} mt-4`}>
                <Plus className="h-4 w-4" aria-hidden />
                قاعدة جديدة
              </button>
            </div>
          ) : (
            <ul className="mt-3.5 space-y-2">
              {rules.map((r: any) => (
                <li
                  key={r.id}
                  className={`${cardCls} flex items-center gap-3 px-4 py-3`}
                  style={
                    r.enabled
                      ? { borderInlineStart: '3px solid var(--accent)' }
                      : { opacity: 0.56, filter: 'saturate(0.35)' }
                  }
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-[var(--text-main)]">{r.name}</span>
                    <span className="mt-0.5 block truncate text-[12.5px] text-[var(--text-muted)]">{ruleMetaLine(r)}</span>
                  </span>
                  <span className="flex flex-none items-center gap-1.5">
                    <button type="button" onClick={() => openEdit(r)} className={ghostBtnCls}>
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteRule(r)}
                      aria-label={`حذف قاعدة ${r.name}`}
                      title="حذف"
                      className="grid h-9 w-9 place-items-center rounded-[10px] border-[1.5px] border-[var(--border-subtle)] text-[var(--text-muted)] transition-colors hover:border-[var(--bad)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                    <Switch
                      checked={r.enabled === true}
                      onChange={(v) => void toggleRule(r, v)}
                      ariaLabel={`تفعيل قاعدة ${r.name}`}
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/* ═══════════════ هـ) الرؤية والتعلم + المستجيب الأول على مستوى الصندوق ═══════════════ */

function VisibilityTab({ inbox }: { inbox: InboxAdminItem }) {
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
      <section className={`${cardCls} px-5 py-1.5`}>
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-[var(--text-main)]">وضع الرؤية</span>
            <span className="mt-0.5 block text-[12.5px] text-[var(--text-muted)]">
              {visCustom ? 'إعداد مخصص لهذا الصندوق' : 'يرث الإعدادات العامة'}
            </span>
          </span>
          <span className="inline-flex flex-none overflow-hidden rounded-[10px] border-[1.5px] border-[var(--border-subtle)]" role="group" aria-label="وضع الرؤية">
            <button
              type="button"
              disabled={!canWriteVis}
              onClick={() => setVis({ ...vis, mode: 'visible_readonly' })}
              className={`min-h-9 px-3.5 text-[13px] font-bold transition-colors disabled:opacity-50 ${vis.mode === 'visible_readonly' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
            >
              ظاهر — قراءة فقط
            </button>
            <button
              type="button"
              disabled={!canWriteVis}
              onClick={() => setVis({ ...vis, mode: 'hidden' })}
              className={`min-h-9 px-3.5 text-[13px] font-bold transition-colors disabled:opacity-50 ${vis.mode === 'hidden' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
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
            <ToggleRow
              title="إبقاء خيارات الطلبات ظاهرة"
              checked={vis.keep_request_options !== false}
              onChange={(v) => setVis({ ...vis, keep_request_options: v })}
            />
            <ToggleRow
              title="وضع التعلم"
              checked={vis.learning?.enabled === true}
              onChange={(v) => setVis({ ...vis, learning: { ...(vis.learning || {}), enabled: v } })}
            />
            <div className="py-3">
              <span className={labelCls}>المتعلمون (من أعضاء هذا الصندوق، إضافة لدور المتدرب)</span>
              {members.length === 0 ? (
                <p className="text-[13px] text-[var(--text-muted)]">لا أعضاء في هذا الصندوق بعد — أضف موظفين من تبويب «الموظفون والوصول».</p>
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
                        className={`min-h-9 rounded-[10px] border-[1.5px] px-3 text-[13px] font-bold transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--card-surface)] text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {m.full_name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] py-3.5">
              <button
                type="button"
                onClick={() => void saveSection('visibility', vis, 'الرؤية والتعلم')}
                disabled={saving === 'visibility'}
                className={saveBtnCls}
              >
                <Save className="h-4 w-4" aria-hidden />
                {saving === 'visibility' ? 'جارٍ الحفظ…' : 'حفظ الرؤية والتعلم'}
              </button>
              {visCustom && (
                <button type="button" onClick={() => void resetSection('visibility', 'سياسة الرؤية')} className={ghostBtnCls}>
                  إعادة تعيين للافتراضي
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {/* المستجيب الأول — على مستوى الصندوق */}
      <section className={`${cardCls} mt-3.5 px-5 py-1.5`}>
        <div className="border-b border-[var(--border-subtle)] py-3">
          <h3 className="text-[15px] font-extrabold text-[var(--text-main)]">المستجيب الأول — على مستوى الصندوق</h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-muted)]">
            {frCustom ? 'إعداد مخصص لهذا الصندوق' : 'يرث الإعدادات العامة'}
          </p>
        </div>
        {!canWriteFr ? (
          <div className="py-3">
            <LockNote />
          </div>
        ) : (
          <>
            <ToggleRow
              title="مفعّل للمحادثات الفردية غير المسندة"
              checked={fr.enabled === true}
              onChange={(v) => setFr({ ...fr, enabled: v })}
            />
            <ToggleRow
              title="ردود الرقابة لا تقتنص المحادثة"
              checked={fr.exclude_oversight !== false}
              onChange={(v) => setFr({ ...fr, exclude_oversight: v })}
            />
            <div className="py-3">
              <InlineNumberField
                label="مهلة صمت المقتنص"
                unit="ساعات"
                min={1}
                max={168}
                value={fr.silence_hours ?? 24}
                onChange={(v) => setFr({ ...fr, silence_hours: v })}
              />
            </div>
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] py-3.5">
              <button
                type="button"
                onClick={() => void saveSection('first_responder', fr, 'المستجيب الأول')}
                disabled={saving === 'first_responder'}
                className={saveBtnCls}
              >
                <Save className="h-4 w-4" aria-hidden />
                {saving === 'first_responder' ? 'جارٍ الحفظ…' : 'حفظ المستجيب الأول'}
              </button>
              {frCustom && (
                <button type="button" onClick={() => void resetSection('first_responder', 'المستجيب الأول')} className={ghostBtnCls}>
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

/* ═══════════════ و) سجل الأحداث ═══════════════ */

function EventsTab({ inbox, staff }: { inbox: InboxAdminItem; staff: StaffOption[] }) {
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
        <button type="button" onClick={() => void load()} disabled={loading} className={ghostBtnCls}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden />
          تحديث
        </button>
      </div>

      <section className={`${cardCls} mt-3 overflow-hidden`}>
        {loading ? (
          <p className="px-5 py-4 text-sm text-[var(--text-muted)]">جارٍ تحميل سجل الأحداث…</p>
        ) : events.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13.5px] text-[var(--text-muted)]">لا توجد أحداث بعد لهذا الصندوق</p>
        ) : (
          events.map((e: any) => {
            const summary = eventDetailsSummary(e, staffName);
            return (
              <div key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-[var(--border-subtle)] px-5 py-3 last:border-b-0">
                <span className="text-sm font-bold text-[var(--text-main)]">{POLICY_ACTION_LABELS[e.action] || e.action}</span>
                {summary && <span className="text-[12.5px] text-[var(--text-muted)]">{summary}</span>}
                <span className="ms-auto flex flex-none items-baseline gap-2 text-[12.5px] text-[var(--text-muted)]">
                  <span>بواسطة: {actorName(e.actor)}</span>
                  <span>{formatEventTime(e.created_at)}</span>
                </span>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
