'use client';

/**
 * نافذة إنشاء/تعديل الصندوق الموحّدة (إعادة هيكلة إدارة الصناديق،
 * المرحلة 2 — اللوحة المعتمدة): نفس النافذة للإنشاء والتعديل، تستعملها
 * بطاقات الصناديق الآن وتبويب «نظرة عامة» في المرحلة 3.
 *
 * الأقسام: البيانات الأساسية (البدء من صندوق قائم — إنشاء فقط، ينسخ
 * اللون/النوع/الخطوط/المشرف/الأعضاء وحالة وراثة السياسات؛ الاسم يبقى
 * فارغاً) ← الاسم والوصف ← نوع المحادثات (مع «حسب الوسوم» ومنتقي
 * الوسوم المصنّف) ← مشرف الصندوق (قبل اللون، من /api/staff عبر .data)
 * ← لون الصندوق (جاهز + ModernColorPicker) ← الخطوط التابعة (معرّفات
 * uuid من /api/lines) ← الموظفون (اختيار + يمكنه الرد/يمكنه الإسناد).
 * الحفظ عبر واجهات المرحلة 1: POST /api/inboxes للإنشاء و
 * PUT /api/inboxes/[id] للتعديل؛ إزالة موظف قائم من الصندوق تتم عبر
 * DELETE /api/inboxes/[id]/members لأن PUT يُدخل/يحدّث فقط.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { notify } from '../../overlay/notify';
import { ModernColorPicker } from '../../common/ModernColorPicker';
import { TagPicker } from '../../tags/TagPicker';
import type { CategorizedTag, TagCategoryDef } from '../../../lib/tags/grouping';
import { InboxIcon } from './InboxIcon';
import {
  INBOX_COLOR_SWATCHES,
  apiJson,
  emitInboxesUpdated,
  fetchInboxMembers,
  lineDisplayName,
  type InboxAdminItem,
  type InboxFilterType,
  type LineOptionFull,
  type StaffOption,
} from './inboxAdminShared';

export type InboxDialogState =
  | { mode: 'create'; presetLineInstance?: string }
  | { mode: 'edit'; inbox: InboxAdminItem }
  | null;

interface MemberState {
  on: boolean;
  can_reply: boolean;
  can_assign: boolean;
}

interface InboxFormDialogProps {
  state: InboxDialogState;
  inboxes: InboxAdminItem[];
  staff: StaffOption[];
  lines: LineOptionFull[];
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  'min-h-[44px] w-full rounded-[9px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]';
const labelCls = 'mb-[5px] block text-[12.5px] font-extrabold text-[var(--text-muted)]';

function Toggle({
  on,
  disabled,
  onChange,
  ariaLabel,
}: {
  on: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-[25px] w-11 flex-none rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
        on ? 'bg-[var(--accent)]' : 'bg-[var(--border-subtle)]'
      }`}
    >
      <span
        className={`absolute top-[3px] h-[19px] w-[19px] rounded-full bg-white shadow transition-all ${
          on ? 'inset-inline-start-[22px]' : 'inset-inline-start-[3px]'
        }`}
      />
    </button>
  );
}

export function InboxFormDialog({ state, inboxes, staff, lines, onClose, onSaved }: InboxFormDialogProps) {
  const open = state !== null;
  const isEdit = state?.mode === 'edit';
  const editInbox = state?.mode === 'edit' ? state.inbox : null;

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

  // أعضاء الصندوق قبل التعديل (لحذف من أُلغي اختيارهم) + أقسام سياسات
  // مصدر النسخ (تُكتب على الصندوق الجديد بعد إنشائه، بأفضل جهد)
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
        for (const m of rows) {
          next[m.staff_id] = { on: true, can_reply: m.can_reply, can_assign: m.can_assign };
        }
        return next;
      });
    } catch { /* بلا أعضاء محمّلين تبقى القائمة فارغة الاختيار */ } finally {
      setMembersLoading(false);
    }
  };

  // تهيئة النموذج عند كل فتح
  useEffect(() => {
    if (!state) return;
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

  // سجل الوسوم وتصنيفاتها لمنتقي «حسب الوسوم»
  useEffect(() => {
    if (!open) return;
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
      } catch { /* المنتقي يبقى فارغاً دون تعطيل بقية النموذج */ }
    })();
  }, [open ]);

  const handleCopySource = async (sourceId: string) => {
    setCopySourceId(sourceId);
    copyPolicySectionsRef.current = {};
    if (!sourceId) {
      // عودة إلى صندوق فارغ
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
    // حالة وراثة السياسات: الأقسام المخزّنة في المصدر تُنسخ بعد الإنشاء
    try {
      const pol = await apiJson(`/api/inboxes/${src.id}/policy`);
      const sections: Record<string, unknown> = {};
      for (const key of ['auto_assign', 'visibility', 'first_responder']) {
        const v = pol?.policy?.[key];
        if (v && typeof v === 'object' && Object.keys(v).length > 0) sections[key] = v;
      }
      copyPolicySectionsRef.current = sections;
    } catch { /* النسخ السياسي بأفضل جهد */ }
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
        // إزالة الموظفين الذين أُلغي اختيارهم (PUT يُدخل/يحدّث فقط)
        const removed = Array.from(originalMemberIdsRef.current).filter((id) => !members[id]?.on);
        for (const staffId of removed) {
          await apiJson(`/api/inboxes/${editInbox.id}/members`, 'DELETE', { staff_id: staffId }).catch(() => {});
        }
        notify({ kind: 'success', title: 'تم حفظ تعديلات الصندوق', body: trimmed });
      } else {
        const created = await apiJson('/api/inboxes', 'POST', payload);
        // نسخ أقسام السياسات المخزّنة من صندوق المصدر (حالة الوراثة المنسوخة)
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

  if (!open) return null;

  const isPresetColor = INBOX_COLOR_SWATCHES.includes(color);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      ariaLabel={isEdit ? 'تعديل الصندوق' : 'إضافة صندوق جديد'}
      panelClassName="max-w-[640px] rounded-[14px] p-[22px]"
      title={
        <WindowHeader
          icon={<InboxIcon className="h-5 w-5" />}
          title={isEdit ? 'تعديل الصندوق' : 'إضافة صندوق جديد'}
          subtitle="أنشئ صندوقاً واربطه بالخطوط والموظفين."
          bordered
        />
      }
    >
      <div dir="rtl" className="mt-4">
        {/* ── البيانات الأساسية ── */}
        <div>
          <h4 className="mb-2.5 text-[13.5px] font-extrabold text-[var(--accent)]">البيانات الأساسية</h4>

          {!isEdit && (
            <div className="mb-[26px]">
              <label className={labelCls} htmlFor="ib-form-base">البدء من صندوق قائم (اختياري)</label>
              <select
                id="ib-form-base"
                className={inputCls}
                value={copySourceId}
                onChange={(e) => void handleCopySource(e.target.value)}
              >
                <option value="">صندوق فارغ — من الصفر</option>
                {inboxes.map((ib) => (
                  <option key={ib.id} value={ib.id}>{ib.name_ar}</option>
                ))}
              </select>
            </div>
          )}

          <div className="mb-[26px]">
            <label className={labelCls} htmlFor="ib-form-name">اسم الصندوق</label>
            <input
              id="ib-form-name"
              type="text"
              className={inputCls}
              placeholder="مثال: صندوق المبيعات"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="mb-[26px]">
            <label className={labelCls} htmlFor="ib-form-desc">الوصف</label>
            <textarea
              id="ib-form-desc"
              className={`${inputCls} min-h-16 resize-y py-2.5`}
              placeholder="وصف مختصر يظهر في قوائم الصناديق"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-x-8 min-[641px]:grid-cols-2">
            <div className="mb-[26px]">
              <label className={labelCls} htmlFor="ib-form-type">نوع المحادثات</label>
              <select
                id="ib-form-type"
                className={inputCls}
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as InboxFilterType)}
              >
                <option value="all">الكل</option>
                <option value="dm">فردية فقط</option>
                <option value="groups">مجموعات فقط</option>
                <option value="tags">حسب الوسوم</option>
              </select>
            </div>
            <div className="mb-[26px]">
              <label className={labelCls} htmlFor="ib-form-sup">مشرف الصندوق</label>
              <select
                id="ib-form-sup"
                className={inputCls}
                value={supervisorId}
                onChange={(e) => setSupervisorId(e.target.value)}
              >
                <option value="">— بلا مشرف —</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name}{s.role_name ? ` — ${s.role_name}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filterType === 'tags' && (
            <div className="mb-[26px]">
              <span className={labelCls}>وسوم المحادثات</span>
              <div className="rounded-[10px] border border-[var(--border-subtle)] p-3">
                <TagPicker
                  tags={tags}
                  categories={categories}
                  scope="conversation"
                  selectedIds={tagIds}
                  onToggle={(t) =>
                    setTagIds((prev) => (prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]))
                  }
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
                  className={`h-[30px] w-[30px] rounded-[9px] border-2 ${
                    color === c ? 'border-[var(--text-main)] shadow-[inset_0_0_0_2px_var(--card-bg)]' : 'border-transparent'
                  }`}
                  style={{ background: c }}
                />
              ))}
              <span className={!isPresetColor ? 'rounded-[10px] ring-2 ring-[var(--text-main)] ring-offset-2 ring-offset-[var(--card-bg)]' : ''}>
                <ModernColorPicker value={color} onChange={setColor} />
              </span>
            </div>
          </div>
        </div>

        {/* ── الخطوط التابعة ── */}
        <div className="mt-3.5 border-t border-[var(--border-subtle)] pt-3.5">
          <h4 className="mb-2.5 text-[13.5px] font-extrabold text-[var(--accent)]">الخطوط التابعة</h4>
          {lines.length === 0 ? (
            <p className="text-[13px] text-[var(--text-muted)]">لا توجد خطوط مسجلة.</p>
          ) : (
            lines.map((l) => {
              const on = lineIds.includes(l.id);
              return (
                <label
                  key={l.id}
                  className="mb-2 flex min-h-12 cursor-pointer items-center gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-[13px] py-2.5"
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => toggleLine(l.id, e.target.checked)}
                    className="h-[18px] w-[18px] accent-[var(--accent)]"
                  />
                  <span className="text-sm font-bold text-[var(--text-main)]">{lineDisplayName(l)}</span>
                  <span className="ms-auto inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[var(--text-muted)]">
                    <i className={`h-[7px] w-[7px] rounded-full not-italic ${on ? 'bg-[var(--ok)]' : 'bg-[var(--border-subtle)]'}`} aria-hidden />
                    {on ? 'مرتبط' : 'غير مرتبط'}
                  </span>
                </label>
              );
            })
          )}
        </div>

        {/* ── الموظفون ── */}
        <div className="mt-3.5 border-t border-[var(--border-subtle)] pt-3.5">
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
                <div
                  key={s.id}
                  className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2.5"
                >
                  <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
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
                  <div className="flex gap-4 max-[520px]:w-full max-[520px]:border-t max-[520px]:border-[var(--border-subtle)] max-[520px]:pt-2">
                    <span className="flex min-h-10 items-center gap-[7px] whitespace-nowrap text-[12.5px] font-semibold text-[var(--text-main)]">
                      يمكنه الرد
                      <Toggle
                        on={m.can_reply}
                        disabled={!m.on}
                        onChange={(v) => setMember(s.id, { can_reply: v })}
                        ariaLabel={`يمكنه الرد — ${s.full_name}`}
                      />
                    </span>
                    <span className="flex min-h-10 items-center gap-[7px] whitespace-nowrap text-[12.5px] font-semibold text-[var(--text-main)]">
                      يمكنه الإسناد
                      <Toggle
                        on={m.can_assign}
                        disabled={!m.on}
                        onChange={(v) => setMember(s.id, { can_assign: v })}
                        ariaLabel={`يمكنه الإسناد — ${s.full_name}`}
                      />
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ── الإجراءات ── */}
        <div className="mt-[18px] flex flex-wrap justify-start gap-2.5">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="min-h-10 rounded-[10px] bg-[var(--accent)] px-4 text-[13.5px] font-bold text-white disabled:opacity-50"
          >
            {saving ? 'جارٍ الحفظ…' : 'حفظ الصندوق'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-10 rounded-[10px] border-[1.5px] border-[var(--border-subtle)] bg-[var(--card-bg)] px-4 text-[13.5px] font-bold text-[var(--text-main)] disabled:opacity-50"
          >
            إلغاء
          </button>
        </div>
      </div>
    </Dialog>
  );
}
