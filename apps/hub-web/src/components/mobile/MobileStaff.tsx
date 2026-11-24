'use client';

/**
 * الموظفون للجوال (W-24) — تصميم المعتمد حرفياً: عدّاد في الترويسة
 * وزر «+ موظف»، بحث، وصفوف crow (صورة 48 + الاسم + «الدور · صندوق
 * X» + سطر حضور بنقطة ملونة)، والنقر يفتح ورقة الموظف: بطل
 * (صورة/اسم/دور) + kv الصندوق والحضور + مفتاح «الحساب مفعّل» +
 * «تغيير الدور». البيانات والإجراءات من مسارات صفحة سطح المكتب
 * نفسها (hubDb: fetchStaffAll/fetchRoles/fetchLines/fetchInboxes/
 * saveStaffMember/setStaffStatus) والحضور من /api/attendance/today.
 * زر «إعادة تعيين كلمة المرور» في التصميم لا مقابل إنتاجياً له في
 * أي سطح (لا تدفق إعادة تعيين في التطبيق) فلا يُعرض زر وهمي.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import {
  fetchInboxes,
  fetchLines,
  fetchRoles,
  fetchStaffAll,
  saveStaffMember,
  setStaffStatus,
  type InboxRow,
  type LineOption,
  type RoleRow,
  type StaffRow,
} from '../../lib/hubDb';
import { attendanceApi, type StaffDay } from '../attendance/api';
import { Avatar } from '../ui';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { MobileSheet } from './MobileSheet';
import { CrowRow, DesignSwitch, KvRow, LoadNote, SearchBar } from './adminKit';

const PRESENCE: Record<StaffDay['presence'], { label: string; dot: string }> = {
  active: { label: 'متصل الآن', dot: 'bg-[var(--ok)]' },
  idle: { label: 'خامل', dot: 'bg-[var(--warn)]' },
  offline: { label: 'غير متصل', dot: 'bg-[var(--text-muted)]' },
};

export function MobileStaff() {
  const router = useRouter();
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [lines, setLines] = useState<LineOption[]>([]);
  const [inboxes, setInboxes] = useState<InboxRow[]>([]);
  const [presence, setPresence] = useState<Map<string, StaffDay>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<StaffRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [st, rl, ln, ib] = await Promise.all([
        fetchStaffAll(),
        fetchRoles().catch(() => [] as RoleRow[]),
        fetchLines().catch(() => [] as LineOption[]),
        fetchInboxes().catch(() => [] as InboxRow[]),
      ]);
      setStaff(st);
      setRoles(rl);
      setLines(ln);
      setInboxes(ib);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الموظفين');
    }
    try {
      const today = await attendanceApi.today();
      setPresence(new Map((today.staff || []).map((d) => [d.staff_id, d])));
    } catch { /* الحضور تحسيني */ }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const inboxName = useCallback(
    (s: StaffRow) =>
      s.inbox_ids
        .map((id) => inboxes.find((i) => i.id === id)?.name_ar)
        .filter(Boolean)
        .join('، ') || '—',
    [inboxes]
  );

  const filtered = useMemo(() => {
    if (!staff) return [];
    const q = query.trim();
    if (!q) return staff;
    return staff.filter(
      (s) =>
        s.name.includes(q) ||
        s.role_title_ar.includes(q) ||
        inboxName(s).includes(q) ||
        s.email.includes(q)
    );
  }, [staff, query, inboxName]);

  const toggleActive = async (s: StaffRow, on: boolean) => {
    setBusy(true);
    try {
      await setStaffStatus(s.id, on ? 'active' : 'suspended');
      setStaff((prev) =>
        (prev || []).map((x) => (x.id === s.id ? { ...x, status: on ? 'active' : 'suspended' } : x))
      );
      setOpen((prev) => (prev && prev.id === s.id ? { ...prev, status: on ? 'active' : 'suspended' } : prev));
      notify({ title: on ? `فُعّل حساب ${s.name}` : `أُوقف حساب ${s.name}`, kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر تغيير حالة الحساب', kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <MobileScreen
      title="الموظفون"
      onBack={() => router.back()}
      actions={
        <span className="flex shrink-0 items-center gap-2">
          {staff && <span className="text-[12px] font-bold text-[var(--accent)]">{staff.length} موظف</span>}
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex min-h-[44px] items-center rounded-[13px] bg-[var(--accent)] px-3.5 text-[13.5px] font-bold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> موظف
          </button>
        </span>
      }
    >
      <div dir="rtl">
        <SearchBar value={query} onChange={setQuery} placeholder="بحث بالاسم أو الدور…" ariaLabel="بحث في الموظفين" />
        <div className="px-3.5 pb-5">
          {!staff ? (
            <LoadNote error={error} />
          ) : filtered.length === 0 ? (
            <LoadNote empty="لا يوجد موظفون مطابقون" />
          ) : (
            filtered.map((s) => {
              const pres = presence.get(s.id);
              const active = s.status === 'active';
              return (
                <CrowRow
                  key={s.id}
                  leading={<Avatar name={s.name} seed={s.id} size={48} />}
                  title={s.name}
                  sub={`${s.role_title_ar} · صندوق ${inboxName(s)}`}
                  extra={
                    <span className="mt-[3px] flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          !active ? 'bg-[var(--text-muted)]' : pres ? PRESENCE[pres.presence].dot : 'bg-[var(--text-muted)]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {!active ? 'حساب موقوف' : pres ? PRESENCE[pres.presence].label : 'غير متصل'}
                      </span>
                    </span>
                  }
                  onClick={() => setOpen(s)}
                />
              );
            })
          )}
        </div>
      </div>

      {/* ورقة الموظف */}
      <MobileSheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open?.name || ''}
        ariaLabel="بيانات الموظف"
      >
        {open && (
          <div className="px-4 pb-6" dir="rtl">
            <div className="flex flex-col items-center pb-2 pt-1 text-center">
              <Avatar name={open.name} seed={open.id} size={72} />
              <div className="mt-2 text-[16px] font-bold text-[var(--text-main)]">{open.name}</div>
              <div className="mt-0.5 text-[12.5px] font-bold text-[var(--accent)]">{open.role_title_ar}</div>
            </div>
            <KvRow k="الصندوق">{inboxName(open)}</KvRow>
            <KvRow k="الحضور">
              {open.status !== 'active'
                ? 'حساب موقوف'
                : presence.get(open.id)
                  ? PRESENCE[presence.get(open.id)!.presence].label
                  : 'غير متصل'}
            </KvRow>
            <KvRow k="البريد">
              <bdi dir="ltr">{open.email}</bdi>
            </KvRow>
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px]">
              <span className="text-[13px] font-semibold text-[var(--text-main)]">الحساب مفعّل</span>
              <DesignSwitch
                on={open.status === 'active'}
                onToggle={(v) => void toggleActive(open, v)}
                label="تفعيل الحساب"
                disabled={busy}
              />
            </div>
            <div className="mt-4 flex gap-2">
              <Link
                href="/module/roles"
                className="flex min-h-[46px] flex-1 items-center justify-center rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] text-[13.5px] font-bold text-[var(--text-main)]"
              >
                تغيير الدور
              </Link>
            </div>
          </div>
        )}
      </MobileSheet>

      {/* ورقة دعوة موظف جديد */}
      <MobileStaffAddSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        roles={roles}
        lines={lines}
        inboxes={inboxes}
        onSaved={() => {
          setAddOpen(false);
          void load();
        }}
      />
    </MobileScreen>
  );
}

function MobileStaffAddSheet({
  open, onClose, roles, lines, inboxes, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  roles: RoleRow[];
  lines: LineOption[];
  inboxes: InboxRow[];
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [lineId, setLineId] = useState('');
  const [inboxId, setInboxId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setEmail('');
      setPhone('');
      setRoleKey(roles[0]?.key || '');
      setLineId(lines[0]?.id || '');
      setInboxId(inboxes[0]?.id || '');
    }
  }, [open, roles, lines, inboxes]);

  const save = async () => {
    if (!name.trim() || !email.trim() || !roleKey) {
      notify({ title: 'الاسم والبريد والدور مطلوبة', kind: 'error' });
      return;
    }
    setSaving(true);
    try {
      const role = roles.find((r) => r.key === roleKey);
      await saveStaffMember(
        {
          id: '',
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          role: roleKey,
          role_title_ar: role?.title_ar || '',
          status: 'pending',
          line_ids: lineId ? [lineId] : [],
          inbox_ids: inboxId ? [inboxId] : [],
          can_lock_conversations: false,
          department_id: null,
          permissions_count: 0,
        },
        true
      );
      notify({ title: `أُضيف ${name.trim()} — بانتظار التفعيل`, kind: 'success' });
      onSaved();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر إضافة الموظف', kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'min-h-[48px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[14.5px] text-[var(--text-main)]';
  const lbl = 'mb-1.5 block text-[12.5px] font-bold text-[var(--text-secondary)]';

  return (
    <MobileSheet open={open} onClose={onClose} title="دعوة موظف جديد" ariaLabel="دعوة موظف جديد" variant="tall">
      <div className="space-y-3.5 px-4 pb-6" dir="rtl">
        <div>
          <label className={lbl} htmlFor="ms-name">الاسم</label>
          <input id="ms-name" className={fieldCls} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className={lbl} htmlFor="ms-email">البريد الإلكتروني</label>
          <input id="ms-email" className={fieldCls} dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className={lbl} htmlFor="ms-phone">الهاتف</label>
          <input id="ms-phone" className={fieldCls} dir="ltr" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div>
          <label className={lbl} htmlFor="ms-role">الدور</label>
          <select id="ms-role" className={fieldCls} value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
            {roles.map((r) => (
              <option key={r.id} value={r.key}>{r.title_ar}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={lbl} htmlFor="ms-line">الخط الافتراضي</label>
          <select id="ms-line" className={fieldCls} value={lineId} onChange={(e) => setLineId(e.target.value)}>
            <option value="">— بلا خط —</option>
            {lines.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={lbl} htmlFor="ms-inbox">الصندوق</label>
          <select id="ms-inbox" className={fieldCls} value={inboxId} onChange={(e) => setInboxId(e.target.value)}>
            <option value="">— بلا صندوق —</option>
            {inboxes.map((i) => (
              <option key={i.id} value={i.id}>{i.name_ar}</option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex min-h-[50px] w-full items-center justify-center rounded-[13px] bg-[var(--accent)] text-[14px] font-bold text-white disabled:opacity-50"
        >
          {saving ? 'جارٍ الإضافة…' : 'إضافة الموظف'}
        </button>
      </div>
    </MobileSheet>
  );
}
