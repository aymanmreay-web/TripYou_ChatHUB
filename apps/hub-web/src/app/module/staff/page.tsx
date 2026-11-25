'use client';

import { apiFetch } from '../../../lib/apiFetch';
import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  Plus,
  Edit2,
  Shield,
  PhoneCall,
  Inbox,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  Unlock,
  AlertTriangle,
  RefreshCw,
  Save,
  X,
  Mail,
  UserPlus,
  ShieldCheck,
  Sliders,
  Check,
  Building2,
  ArrowRight
} from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileStaff } from '../../../components/mobile/MobileStaff';
import { MobileScreen } from '../../../components/mobile/MobileScreen';
import { useOverlay } from '../../../components/overlay/OverlayProvider';
import { Dialog } from '../../../components/overlay/Dialog';
import { WindowHeader } from '../../../components/overlay/WindowHeader';
import { fetchStaffAll, fetchRoles, fetchLines, fetchInboxes, saveStaffMember, setStaffStatus, StaffRow, RoleRow, LineOption, InboxRow } from '../../../lib/hubDb';
import { useEffect as _useEffect } from 'react';
// ATT-1: الورديات والحضور — قوالب وإسنادات متعددة ومراقبة اليوم وعدّاد بجانب الاسم
import { useApp } from '../../../context/AppContext';
import { ShiftsPanel } from '../../../components/attendance/ShiftsPanel';
import { AssignmentsPanel } from '../../../components/attendance/AssignmentsPanel';
import { MonitoringPanel, AttendanceChip } from '../../../components/attendance/MonitoringPanel';
import { attendanceApi, type StaffDay } from '../../../components/attendance/api';

type StaffMember = StaffRow;

function StaffManagementPageContent() {
  const { ask } = useOverlay();
  const { user } = useApp();
  const canManageStaff = !!user && (user.role === 'super_admin' || (user.permissions || []).includes('staff.manage'));
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [lines, setLines] = useState<LineOption[]>([]);
  const [inboxes, setInboxes] = useState<InboxRow[]>([]);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  // م8: الأقسام — ربط الموظفين بالأقسام (يظهر في التوقيع)
  const [departmentsList, setDepartmentsList] = useState<{ id: string; title_ar: string; staff_count?: number }[]>([]);
  // تبويب إدارة الشركة: staff = الموظفون / departments = الأقسام وربطهم / shifts = الورديات والحضور (ATT-1)
  const [companyTab, setCompanyTab] = useState<'staff' | 'departments' | 'shifts'>('staff');
  useEffect(() => {
    apiFetch('/api/roles-matrix')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setDepartmentsList((j.departments || []).map((d: any) => ({ id: d.id, title_ar: d.title_ar }))))
      .catch(() => {});
  }, []);
  // ATT-1: عدّادات حضور اليوم بجانب أسماء الموظفين (فشل صامت عند غياب الصلاحية/البيانات)
  const [todayMap, setTodayMap] = useState<Record<string, StaffDay>>({});
  useEffect(() => {
    attendanceApi
      .today()
      .then((d) => setTodayMap(Object.fromEntries(d.staff.map((s) => [s.staff_id, s]))))
      .catch(() => {});
  }, []);
  const [isNewModal, setIsNewModal] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // استثناءات الصلاحيات الفردية للموظف (سماح / منع)
  const [overridesStaff, setOverridesStaff] = useState<StaffMember | null>(null);
  const [overridesData, setOverridesData] = useState<{
    rolePermissions: string[];
    allPermissions: Array<{ key: string; grp: string; label_ar: string; desc_ar: string | null; super_only: boolean }>;
    overridesMap: Record<string, 'allow' | 'deny'>;
    originalKeys: string[];
  } | null>(null);
  const [overridesLoading, setOverridesLoading] = useState(false);
  const [overridesSaving, setOverridesSaving] = useState(false);
  const [overridesSearch, setOverridesSearch] = useState('');

  const openOverridesModal = async (st: StaffMember) => {
    setOverridesStaff(st);
    setOverridesLoading(true);
    setOverridesSearch('');
    try {
      const res = await apiFetch(`/api/staff/${st.id}/overrides`);
      if (!res.ok) throw new Error('تعذر تحميل استثناءات الموظف');
      const json = await res.json();
      const map: Record<string, 'allow' | 'deny'> = {};
      const origKeys: string[] = [];
      (json.overrides || []).forEach((o: any) => {
        map[o.permission_key] = o.effect;
        origKeys.push(o.permission_key);
      });
      setOverridesData({
        rolePermissions: json.role_permissions || [],
        allPermissions: json.all_permissions || [],
        overridesMap: map,
        originalKeys: origKeys,
      });
    } catch (err: any) {
      showNotification(err.message);
    } finally {
      setOverridesLoading(false);
    }
  };

  const handleSaveOverrides = async () => {
    if (!overridesStaff || !overridesData) return;
    setOverridesSaving(true);
    try {
      // جمع كل التغييرات بما فيها التي حُذفت للعودة للوضع الافتراضي
      const items: Array<{ permission_key: string; effect: 'allow' | 'deny' | 'default' }> = [];
      for (const [k, effect] of Object.entries(overridesData.overridesMap)) {
        items.push({ permission_key: k, effect });
      }
      for (const k of overridesData.originalKeys) {
        if (!overridesData.overridesMap[k]) {
          items.push({ permission_key: k, effect: 'default' });
        }
      }
      const res = await apiFetch(`/api/staff/${overridesStaff.id}/overrides`, {
        method: 'POST',
        body: JSON.stringify({ overrides: items }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'تعذر حفظ الاستثناءات');
      }
      showNotification(`تم حفظ استثناءات الصلاحيات لـ ${overridesStaff.name}`);
      setOverridesStaff(null);
    } catch (err: any) {
      showNotification(err.message);
    } finally {
      setOverridesSaving(false);
    }
  };

  const reload = async () => {
    try {
      const [st, rl, ln, ib] = await Promise.all([fetchStaffAll(), fetchRoles(), fetchLines(), fetchInboxes()]);
      setStaff(st);
      setRoles(rl);
      setLines(ln);
      setInboxes(ib);
    } catch (e: any) {
      setSaveError(`تعذّر تحميل البيانات: ${e.message}`);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const showNotification = (msg: string) => {
    setActionSuccess(msg);
    setTimeout(() => setActionSuccess(null), 3500);
  };

  const handleApproveStaff = (st: StaffMember) => {
    setEditingStaff({ ...st, status: 'active' });
    setIsNewModal(false);
  };

  const handleToggleSuspend = async (id: string) => {
    const cur = staff.find((s) => s.id === id);
    if (!cur) return;
    setSaveError(null);
    try {
      await setStaffStatus(id, cur.status === 'active' ? 'suspended' : 'active');
      await reload();
      showNotification('تم تحديث حالة الموظف');
    } catch (e: any) {
      setSaveError(`تعذّر التحديث: ${e.message}`);
    }
  };

  const handleSaveStaffModal = async () => {
    if (!editingStaff) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveStaffMember(editingStaff, isNewModal);
      await reload();
      const name = editingStaff.name;
      setEditingStaff(null);
      setIsNewModal(false);
      showNotification(`تم حفظ "${name}"`);
    } catch (e: any) {
      setSaveError(`تعذّر الحفظ: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  const pendingApprovals = staff.filter((s) => s.status === 'pending');
  const activeAndSuspended = staff.filter((s) => s.status !== 'pending');

  // ─── تبويب «إدارة الشركة»: الأقسام + ربط الموظفين بالأقسام ───
  const [deptBusy, setDeptBusy] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editingDeptName, setEditingDeptName] = useState('');

  const deptCall = async (payload: Record<string, unknown>) => {
    setDeptBusy(true);
    try {
      const res = await apiFetch('/api/roles-matrix', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشل التنفيذ');
      showNotification('تم الحفظ');
      const fresh = await apiFetch('/api/roles-matrix').then((r) => r.json());
      setDepartmentsList((fresh.departments || []).map((d: any) => ({ id: d.id, title_ar: d.title_ar, staff_count: d.staff_count })));
      await reload();
    } catch (e: any) {
      setSaveError(e.message);
    } finally {
      setDeptBusy(false);
    }
  };

  // ─── تبويب «الورديات والحضور» (ATT-1): القوالب والإسنادات المتعددة ومراقبة اليوم ───
  if (companyTab === 'shifts') {
    return (
      <>
        <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6" dir="rtl">
          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <button
              onClick={() => setCompanyTab('staff')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors mb-1.5"
            >
              <ArrowRight className="w-3.5 h-3.5" /> رجوع إلى الموظفين
            </button>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--primary)] flex items-center justify-center text-white shadow-lg">
                <Clock className="w-5 h-5" />
              </div>
              الورديات والدوام والحضور
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
              قوالب الورديات وإسناداتها المتعددة لكل موظف — ومراقبة اليوم تُبنى على هذه الإسنادات وتخصيصات المدير لكل موظف
            </p>
          </div>

          <ShiftsPanel canManage={canManageStaff} />
          <AssignmentsPanel
            staff={staff.filter((s) => s.status === 'active').map((s) => ({ id: s.id, full_name: s.name }))}
            canManage={canManageStaff}
          />
          <MonitoringPanel />
        </div>
      </>
    );
  }

  if (companyTab === 'departments') {
    const deptCounts = new Map<string, number>();
    for (const s of staff) {
      if (s.department_id) deptCounts.set(s.department_id, (deptCounts.get(s.department_id) || 0) + 1);
    }
    return (
      <>
        <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6" dir="rtl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
            <div>
              <button
                onClick={() => setCompanyTab('staff')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors mb-1.5"
              >
                <ArrowRight className="w-3.5 h-3.5" /> رجوع إلى الموظفين
              </button>
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[var(--warn)] flex items-center justify-center text-n-950 shadow-lg">
                  <Building2 className="w-5 h-5" />
                </div>
                إدارة الشركة — الأقسام وربط الموظفين
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                أنشئ الأقسام، سمِّها، واربط كل موظف بقسمه — القسم يظهر تلقائياً في توقيع الموظف
              </p>
            </div>
            <div className="flex items-center gap-3">
              {saveError && <div className="px-3.5 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] text-[var(--bad)] text-xs font-bold">{saveError}</div>}
              {actionSuccess && <div className="px-3.5 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[var(--ok)] text-xs font-bold">{actionSuccess}</div>}
            </div>
          </div>

          {/* إنشاء قسم جديد */}
          <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)]">
            <Plus className="w-4 h-4 text-purple-400 shrink-0" />
            <input
              type="text"
              value={newDeptName}
              onChange={(e) => setNewDeptName(e.target.value)}
              placeholder="اسم القسم الجديد (مثال: قسم الحجوزات)"
              className="flex-1 bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-purple-500"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newDeptName.trim()) {
                  deptCall({ action: 'dept_create', title_ar: newDeptName });
                  setNewDeptName('');
                }
              }}
            />
            <button
              disabled={!newDeptName.trim() || deptBusy}
              onClick={() => {
                deptCall({ action: 'dept_create', title_ar: newDeptName });
                setNewDeptName('');
              }}
              className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold"
            >
              إنشاء القسم
            </button>
          </div>

          {/* بطاقات الأقسام */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {departmentsList.map((d) => {
              const members = staff.filter((s) => s.department_id === d.id);
              return (
                <div key={d.id} className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    {editingDeptId === d.id ? (
                      <div className="flex items-center gap-2 flex-1">
                        <input
                          value={editingDeptName}
                          onChange={(e) => setEditingDeptName(e.target.value)}
                          className="flex-1 bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-purple-500"
                        />
                        <button
                          onClick={() => {
                            deptCall({ action: 'dept_rename', id: d.id, title_ar: editingDeptName });
                            setEditingDeptId(null);
                          }}
                          className="p-1.5 rounded-lg bg-[var(--ok)] text-white"
                          title="حفظ الاسم"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setEditingDeptId(null)} className="p-1.5 rounded-lg bg-n-700 text-white" title="إلغاء">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="text-sm font-bold text-[var(--text-main)]">{d.title_ar}</div>
                          <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{deptCounts.get(d.id) || 0} موظف مرتبط</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => { setEditingDeptId(d.id); setEditingDeptName(d.title_ar); }}
                            className="p-1.5 rounded-lg bg-[var(--card-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
                            title="إعادة تسمية القسم"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={async () => {
                              const res = await ask({
                                title: `حذف قسم «${d.title_ar}»؟ سيتم فك ارتباط ${deptCounts.get(d.id) || 0} موظف به.`,
                                danger: true,
                              });
                              if (res.confirmed) {
                                deptCall({ action: 'dept_delete', id: d.id });
                              }
                            }}
                            className="p-1.5 rounded-lg bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_30%,transparent)]"
                            title="حذف القسم"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  {/* أعضاء القسم */}
                  <div className="flex flex-wrap gap-1.5">
                    {members.map((m) => (
                      <span key={m.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-main)]">
                        {m.name}
                        <button
                          onClick={() => deptCall({ action: 'dept_unassign', staff_id: m.id })}
                          className="text-[var(--bad)] hover:opacity-80"
                          title="فك الارتباط"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    {members.length === 0 && <span className="text-[11px] text-[var(--text-muted)]">لا موظفين مرتبطين</span>}
                  </div>

                  {/* إضافة موظف للقسم */}
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) deptCall({ action: 'dept_assign', staff_ids: [e.target.value], department_id: d.id });
                    }}
                    className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] focus:outline-none focus:border-purple-500 cursor-pointer"
                  >
                    <option value="">+ ربط موظف بهذا القسم...</option>
                    {staff.filter((s) => s.department_id !== d.id).map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              );
            })}
            {departmentsList.length === 0 && (
              <div className="col-span-full p-8 text-center text-xs text-[var(--text-muted)]">
                لا أقسام بعد — اكتب اسم القسم أعلاه واضغط إنشاء
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  const filteredStaff = activeAndSuspended.filter((s) => {
    const matchSearch =
      s.name.includes(search) ||
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      s.phone.includes(search);
    const matchRole = filterRole === 'all' || s.role === filterRole;
    const matchStatus = filterStatus === 'all' || s.status === filterStatus;
    return matchSearch && matchRole && matchStatus;
  });

  return (
    <>
      <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--primary)] flex items-center justify-center text-white shadow-lg">
                <UserCheck className="w-5 h-5" />
              </div>
              إدارة فريق العمل، الخطوط، والصلاحيات
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
              ترخيص الموظفين الجدد عبر Google، ربط الأرقام والصناديق، والتحكم بصلاحية قفل المحادثات
            </p>

            {/* تبويبات إدارة الشركة: الموظفون / الأقسام — بنية الشركة الحقيقية */}
            <div className="flex items-center gap-1.5 mt-3 p-1 bg-[var(--card-elevated)]/80 rounded-2xl border border-[var(--border-subtle)] w-fit">
              <button
                onClick={() => setCompanyTab('staff')}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  companyTab === 'staff'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-950/40'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" /> الموظفون
              </button>
              <button
                onClick={async () => {
                  setCompanyTab('departments');
                  try {
                    const fresh = await apiFetch('/api/roles-matrix').then((r) => r.json());
                    setDepartmentsList((fresh.departments || []).map((d: any) => ({ id: d.id, title_ar: d.title_ar, staff_count: d.staff_count })));
                  } catch { /* صامت */ }
                }}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  (companyTab as string) === 'departments'
                    ? 'bg-[var(--warn)] text-n-950 shadow-md'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" /> إدارة الشركة والأقسام
              </button>
              <button
                onClick={() => setCompanyTab('shifts')}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                  (companyTab as string) === 'shifts'
                    ? 'bg-teal-600 text-white shadow-md shadow-teal-950/40'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" /> الورديات والحضور
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {saveError && (
              <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] text-[var(--bad)] text-xs font-bold max-w-md">
                {saveError}
              </div>
            )}
            {actionSuccess && (
              <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[var(--ok)] text-xs font-bold animate-in fade-in">
                <CheckCircle2 className="w-4 h-4" />
                {actionSuccess}
              </div>
            )}

            <button
              onClick={() => {
                setEditingStaff({
                  id: '',
                  name: '',
                  email: '',
                  phone: '',
                  role: 'support_agent',
                  role_title_ar: '',
                  status: 'active',
                  line_ids: [],
                  inbox_ids: [],
                  can_lock_conversations: false,
                  department_id: null,
                  permissions_count: 0,
                });
                setIsNewModal(true);
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[var(--primary)] hover:opacity-90 text-white font-bold text-xs sm:text-sm shadow-lg transition-all"
            >
              <UserPlus className="w-4 h-4" />
              إضافة موظف جديد يدوياً
            </button>
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            1. قسم خاص: طلبات الانضمام بانتظار ترخيص المدير
           ═════════════════════════════════════════════════════════ */}
        {pendingApprovals.length > 0 && (
          <div className="p-5 rounded-3xl bg-gradient-to-br from-[var(--card-elevated)] via-[var(--card-bg)] to-[var(--bg-main)] border-2 border-[color-mix(in_srgb,var(--warn)_40%,transparent)] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[color-mix(in_srgb,var(--warn)_20%,transparent)] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-3 h-3 rounded-full bg-[var(--warn)] animate-ping" />
                <h3 className="font-extrabold text-sm sm:text-base text-[var(--warn)]">
                  طلبات موظفين جدد بانتظار ترخيص المشرف ({pendingApprovals.length})
                </h3>
              </div>
              <span className="text-[11px] text-[var(--warn)] bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] px-3 py-1 rounded-full border border-[color-mix(in_srgb,var(--warn)_30%,transparent)]">
                سجلوا عبر Google ولم يُمنحوا ترخيصاً بعد
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {pendingApprovals.map((st) => (
                <div
                  key={st.id}
                  className="p-4 rounded-2xl bg-[var(--card-elevated)] border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[var(--text-main)] text-sm">{st.name}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[color-mix(in_srgb,var(--warn)_18%,transparent)] text-[var(--warn)] border border-[color-mix(in_srgb,var(--warn)_40%,transparent)]">
                        معلق
                      </span>
                    </div>
                    <div className="text-xs text-purple-300 font-mono flex items-center gap-1">
                      <Mail className="w-3 h-3" />
                      {st.email}
                    </div>
                    <div className="text-[11px] text-n-400">{st.phone}</div>
                  </div>

                  <div className="pt-2 border-t border-n-800 flex items-center justify-between">
                    <span className="text-[10px] text-n-500">يحتاج تعيين الخطوط والدور</span>
                    <button
                      onClick={() => handleApproveStaff(st)}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--warn)] hover:opacity-90 text-n-950 font-bold text-xs shadow-md transition-all flex items-center gap-1.5"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      ترخيص وتعيين الصلاحيات
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ═════════════════════════════════════════════════════════
            2. أدوات البحث والفلترة
           ═════════════════════════════════════════════════════════ */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--card-elevated)] p-4 rounded-2xl border border-[var(--border-subtle)]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-n-400 absolute right-3.5 top-3" />
            <input
              type="text"
              placeholder="بحث بالاسم، البريد الإلكتروني، أو رقم الهاتف..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-n-900/80 border border-n-700 rounded-xl pr-10 pl-3 py-2 text-xs text-white placeholder-n-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value)}
              className="bg-n-900 border border-n-700 rounded-xl px-3 py-2 text-xs text-n-300 focus:outline-none"
            >
              <option value="all">كافة الأدوار</option>
              {roles.map((r) => (
                <option key={r.key} value={r.key}>{r.title_ar}</option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-n-900 border border-n-700 rounded-xl px-3 py-2 text-xs text-n-300 focus:outline-none"
            >
              <option value="all">كافة الحالات</option>
              <option value="active">نشط ومفعل</option>
              <option value="suspended">موقوف مؤقتاً</option>
            </select>
          </div>
        </div>

        {/* ═════════════════════════════════════════════════════════
            3. جدول الموظفين الموسع والدقيق
           ═════════════════════════════════════════════════════════ */}
        <div className="overflow-x-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] shadow-xl">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-n-900/80 text-n-400">
                <th className="p-4 font-bold">الموظف والبيانات</th>
                <th className="p-4 font-bold">الدور والقسم</th>
                <th className="p-4 font-bold">الخطوط المسموحة (Line Access)</th>
                <th className="p-4 font-bold">الصناديق المسندة</th>
                <th className="p-4 font-bold text-center">صلاحية قفل المحادثات</th>
                <th className="p-4 font-bold text-center">الحالة</th>
                <th className="p-4 font-bold text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filteredStaff.map((st) => (
                <tr key={st.id} className="hover:bg-purple-900/10 transition-colors">
                  
                  {/* الموظف والبيانات */}
                  <td className="p-4">
                    <div className="font-extrabold text-sm text-[var(--text-main)]">{st.name}</div>
                    <div className="text-[11px] text-purple-300 font-mono mt-0.5">{st.email}</div>
                    <div className="text-[10px] text-n-400 mt-0.5">{st.phone}</div>
                    {todayMap[st.id] && (
                      <div className="mt-1">
                        <AttendanceChip day={todayMap[st.id]} />
                      </div>
                    )}
                  </td>

                  {/* الدور والقسم */}
                  <td className="p-4">
                    <span className="inline-block px-2.5 py-1 rounded-xl text-xs font-bold bg-purple-500/10 text-purple-300 border border-purple-500/30">
                      {st.role_title_ar}
                    </span>
                  </td>

                  {/* الخطوط المسموحة */}
                  <td className="p-4">
                    <div className="flex flex-wrap gap-1.5 max-w-xs">
                      {st.line_ids.map((lid, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-lg bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] text-[var(--ok)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[10px] font-semibold flex items-center gap-1"
                        >
                          <PhoneCall className="w-2.5 h-2.5" />
                          {lines.find((l) => l.id === lid)?.name || '—'}
                        </span>
                      ))}
                    </div>
                  </td>

                  {/* الصناديق */}
                  <td className="p-4">
                    <div className="flex flex-wrap gap-1.5 max-w-xs">
                      {st.inbox_ids.map((iid, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] text-[10px] font-semibold flex items-center gap-1"
                        >
                          <Inbox className="w-2.5 h-2.5" />
                          {inboxes.find((i) => i.id === iid)?.name_ar || '—'}
                        </span>
                      ))}
                    </div>
                  </td>

                  {/* صلاحية قفل المحادثات */}
                  <td className="p-4 text-center">
                    {st.can_lock_conversations ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[color-mix(in_srgb,var(--warn)_15%,transparent)] text-[var(--warn)] border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] text-[10px] font-bold">
                        <Lock className="w-3 h-3" />
                        يملك صلاحية القفل
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-n-800 text-n-400 border border-n-700 text-[10px]">
                        <Unlock className="w-3 h-3" />
                        غير مسموح
                      </span>
                    )}
                  </td>

                  {/* الحالة */}
                  <td className="p-4 text-center">
                    {st.status === 'active' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        نشط
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/30 text-xs font-bold">
                        <XCircle className="w-3.5 h-3.5" />
                        موقوف
                      </span>
                    )}
                  </td>

                  {/* الإجراءات */}
                  <td className="p-4 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => openOverridesModal(st)}
                        className="p-1.5 rounded-xl bg-[color-mix(in_srgb,var(--warn)_18%,transparent)] hover:bg-[var(--warn)] text-[var(--warn)] hover:text-n-950 transition-all border border-[color-mix(in_srgb,var(--warn)_30%,transparent)]"
                        title="استثناءات الصلاحيات الفردية (سماح / منع خاص)"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => {
                          setEditingStaff(st);
                          setIsNewModal(false);
                        }}
                        className="p-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600 text-purple-300 hover:text-white transition-all border border-purple-500/30"
                        title="تعديل الموظف والصلاحيات"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        onClick={() => handleToggleSuspend(st.id)}
                        className={`p-1.5 rounded-xl transition-all border ${
                          st.status === 'active'
                            ? 'bg-[color-mix(in_srgb,var(--bad)_10%,transparent)] hover:bg-[var(--bad)] text-[var(--bad)] hover:text-white border-[color-mix(in_srgb,var(--bad)_30%,transparent)]'
                            : 'bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] hover:bg-[var(--ok)] text-[var(--ok)] hover:text-white border-[color-mix(in_srgb,var(--ok)_30%,transparent)]'
                        }`}
                        title={st.status === 'active' ? 'تجميد الحساب مؤقتاً' : 'إعادة تفعيل الحساب'}
                      >
                        {st.status === 'active' ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ═════════════════════════════════════════════════════════
            نافذة الترخيص وتعيين الصلاحيات المتقدمة (WP11: Dialog الموحّد)
           ═════════════════════════════════════════════════════════ */}
        <Dialog
          open={!!editingStaff}
          onClose={() => setEditingStaff(null)}
          ariaLabel={isNewModal ? 'إضافة وترخيص موظف جديد' : 'تعديل صلاحيات وترخيص الموظف'}
          panelClassName="max-w-xl rounded-3xl p-6"
          title={
            <WindowHeader
              icon={<ShieldCheck className="h-5 w-5" aria-hidden />}
              title={isNewModal ? 'إضافة وترخيص موظف جديد' : `تعديل صلاحيات وترخيص: ${editingStaff?.name ?? ''}`}
              bordered
            />
          }
        >
          {editingStaff && (
            <div className="space-y-5 pt-4 text-right">
              {/* البيانات الأساسية */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-n-300">الاسم الكامل:</label>
                  <input
                    type="text"
                    value={editingStaff.name}
                    onChange={(e) => setEditingStaff({ ...editingStaff, name: e.target.value })}
                    className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-n-300">البريد الإلكتروني (Google):</label>
                  <input
                    type="email"
                    value={editingStaff.email}
                    onChange={(e) => setEditingStaff({ ...editingStaff, email: e.target.value })}
                    className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] font-mono focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* اختيار الدور والقسم */}
              <div className="grid grid-cols-1 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-n-300">الدور الوظيفي في النظام:</label>
                  <select
                    value={editingStaff.role}
                    onChange={(e) => {
                      const r = roles.find(role => role.key === e.target.value);
                      setEditingStaff({
                        ...editingStaff,
                        role: e.target.value,
                        role_title_ar: r ? r.title_ar : editingStaff.role_title_ar
                      });
                    }}
                    className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {roles.map((r) => (
                      <option key={r.key} value={r.key}>{r.title_ar}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* تعيين الخطوط المسموحة (Line Access) */}
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <PhoneCall className="w-3.5 h-3.5 text-[var(--ok)]" />
                  الخطوط المسموح للموظف القراءة والإرسال منها:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {lines.map((ln) => {
                    const isAssigned = editingStaff.line_ids.includes(ln.id);
                    return (
                      <button
                        key={ln.id}
                        type="button"
                        onClick={() => {
                          const nextLines = isAssigned
                            ? editingStaff.line_ids.filter(l => l !== ln.id)
                            : [...editingStaff.line_ids, ln.id];
                          setEditingStaff({ ...editingStaff, line_ids: nextLines });
                        }}
                        className={`p-2.5 rounded-xl border text-xs font-semibold text-right transition-all flex items-center justify-between ${
                          isAssigned
                            ? 'bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] text-[var(--ok)] border-[color-mix(in_srgb,var(--ok)_40%,transparent)] shadow'
                            : 'bg-[var(--card-elevated)] text-n-400 border-[var(--border-subtle)]'
                        }`}
                      >
                        <span>{ln.name}</span>
                        {isAssigned && <Check className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* تعيين الصناديق المسموحة (Inbox Access) */}
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <label className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <Inbox className="w-3.5 h-3.5 text-[var(--accent)]" />
                  الصناديق المسندة للموظف:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inboxes.map((ibx) => {
                    const isAssigned = editingStaff.inbox_ids.includes(ibx.id);
                    return (
                      <button
                        key={ibx.id}
                        type="button"
                        onClick={() => {
                          const nextInboxes = isAssigned
                            ? editingStaff.inbox_ids.filter(i => i !== ibx.id)
                            : [...editingStaff.inbox_ids, ibx.id];
                          setEditingStaff({ ...editingStaff, inbox_ids: nextInboxes });
                        }}
                        className={`p-2.5 rounded-xl border text-xs font-semibold text-right transition-all flex items-center justify-between ${
                          isAssigned
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[color-mix(in_srgb,var(--accent)_40%,transparent)] shadow'
                            : 'bg-[var(--card-elevated)] text-n-400 border-[var(--border-subtle)]'
                        }`}
                      >
                        <span>{ibx.name_ar}</span>
                        {isAssigned && <Check className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ميزة قفل المحادثات (Conversation Lock Permission) */}
              <div className="p-3.5 rounded-2xl bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-[var(--warn)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    صلاحية قفل المحادثات التابعة لخطه (Lock Conversation)
                  </span>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    تمكين الموظف من قفل المحادثة على خطه المسموح لمنع أي موظف آخر من التداخل أو الرد عليها
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingStaff({
                      ...editingStaff,
                      can_lock_conversations: !editingStaff.can_lock_conversations
                    });
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    editingStaff.can_lock_conversations
                      ? 'bg-[var(--warn)] text-n-950 border-[var(--warn)]'
                      : 'bg-[var(--card-elevated)] text-n-400 border-[var(--border-subtle)]'
                  }`}
                >
                  {editingStaff.can_lock_conversations ? 'مفعّلة ومسموحة' : 'معطلة'}
                </button>
              </div>

              {/* أزرار الإجراء */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="min-h-[44px] px-4 rounded-full text-xs text-[var(--text-main)] bg-[var(--card-surface)]"
                >
                  إلغاء
                </button>

                <button
                  type="button"
                  onClick={handleSaveStaffModal}
                  disabled={saving}
                  className={`min-h-[44px] px-6 rounded-full text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-opacity ${
                    saving
                      ? 'bg-n-600 cursor-not-allowed opacity-60'
                      : 'bg-[var(--primary)] hover:opacity-90'
                  }`}
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? '...جارٍ الحفظ' : 'اعتماد الترخيص وحفظ الصلاحيات'}</span>
                </button>
              </div>

            </div>
          )}
        </Dialog>

        {/* ═════════════════════════════════════════════════════════
            نافذة استثناءات الصلاحيات الفردية للموظف (سماح / منع) — WP11: Dialog الموحّد
           ═════════════════════════════════════════════════════════ */}
        <Dialog
          open={!!overridesStaff}
          onClose={() => setOverridesStaff(null)}
          ariaLabel="استثناءات الصلاحيات الفردية"
          panelClassName="max-w-2xl rounded-3xl p-6"
          title={
            <WindowHeader
              icon={<Sliders className="h-5 w-5" aria-hidden />}
              tone="warn"
              title={<>استثناءات الصلاحيات الفردية: {overridesStaff?.name ?? ''}</>}
              subtitle={
                <>
                  <span>الدور الأساسي: </span>
                  <span className="font-bold text-[var(--text-secondary)]">{overridesStaff?.role_title_ar ?? ''}</span>
                  <span> — تتيح لك هذه الشاشة منح صلاحية غير موجودة بدوره أو حجب صلاحية يملكها دوره.</span>
                </>
              }
              bordered
            />
          }
        >
          {overridesStaff && (
            <div className="space-y-5 pt-4 text-right">
              {overridesLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-n-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-[var(--warn)]" />
                  <span className="text-xs">جارٍ تحميل بيانات الصلاحيات...</span>
                </div>
              ) : overridesData ? (
                <div className="space-y-4">
                  {/* شريط البحث في الصلاحيات */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-n-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      dir="rtl"
                      value={overridesSearch}
                      onChange={(e) => setOverridesSearch(e.target.value)}
                      placeholder="ابحث بالاسم العربي أو الرمز..."
                      className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl pr-9 pl-3 py-2 text-xs text-right text-[var(--text-main)] placeholder:text-n-500 focus:outline-none focus:border-[var(--warn)]"
                    />
                  </div>

                  {/* قائمة الصلاحيات */}
                  <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                    {overridesData.allPermissions
                      .filter((p) => {
                        if (!overridesSearch.trim()) return true;
                        const term = overridesSearch.toLowerCase();
                        return (
                          p.label_ar.toLowerCase().includes(term) ||
                          p.key.toLowerCase().includes(term) ||
                          (p.desc_ar && p.desc_ar.toLowerCase().includes(term))
                        );
                      })
                      .map((p) => {
                        const inRole = overridesData.rolePermissions.includes(p.key);
                        const effect = overridesData.overridesMap[p.key]; // 'allow' | 'deny' | undefined

                        return (
                          <div
                            key={p.key}
                            className={`p-3 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              effect === 'allow'
                                ? 'bg-[color-mix(in_srgb,var(--ok)_8%,transparent)] border-[color-mix(in_srgb,var(--ok)_45%,transparent)]'
                                : effect === 'deny'
                                ? 'bg-[color-mix(in_srgb,var(--bad)_8%,transparent)] border-[color-mix(in_srgb,var(--bad)_45%,transparent)]'
                                : inRole
                                ? 'bg-[var(--card-elevated)] border-[color-mix(in_srgb,var(--accent)_30%,transparent)]'
                                : 'bg-[var(--card-elevated)] border-[var(--border-subtle)]'
                            }`}
                          >
                            <div className="space-y-0.5 text-right flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-bold text-xs text-[var(--text-main)]">{p.label_ar}</span>
                                <bdi dir="ltr" className="font-mono text-[10px] text-n-400">
                                  {p.key}
                                </bdi>
                                {p.super_only && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--warn)_18%,transparent)] text-[var(--warn)] border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] font-bold">
                                    مدير أعلى
                                  </span>
                                )}
                              </div>
                              {p.desc_ar && <p className="text-[11px] text-n-400 leading-relaxed">{p.desc_ar}</p>}
                              <div className="text-[10px] text-n-500 flex items-center gap-1 mt-1">
                                <span>الوضع بالدور: </span>
                                <span className={inRole ? 'text-[var(--text-secondary)] font-semibold' : 'text-n-400'}>
                                  {inRole ? 'مسموح افتراضياً للدور' : 'غير ممنوح للدور'}
                                </span>
                              </div>
                            </div>

                            {/* أزرار التحكم بالاستثناء */}
                            <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...overridesData.overridesMap };
                                  delete next[p.key];
                                  setOverridesData({ ...overridesData, overridesMap: next });
                                }}
                                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all ${
                                  effect === undefined
                                    ? 'bg-n-700 text-white border-n-500 shadow'
                                    : 'bg-n-900/80 text-n-400 border-n-800 hover:bg-n-800'
                                }`}
                                title="الاعتماد على الدور دون استثناء"
                              >
                                افتراضي الدور
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOverridesData({
                                    ...overridesData,
                                    overridesMap: { ...overridesData.overridesMap, [p.key]: 'allow' },
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all ${
                                  effect === 'allow'
                                    ? 'bg-[var(--ok)] text-white border-[var(--ok)] shadow-md'
                                    : 'bg-[color-mix(in_srgb,var(--ok)_8%,transparent)] text-[var(--ok)] border-[color-mix(in_srgb,var(--ok)_25%,transparent)] hover:bg-[color-mix(in_srgb,var(--ok)_15%,transparent)]'
                                }`}
                                title="منح صلاحية فردية (سماح خاص)"
                              >
                                سماح
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOverridesData({
                                    ...overridesData,
                                    overridesMap: { ...overridesData.overridesMap, [p.key]: 'deny' },
                                  });
                                }}
                                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all ${
                                  effect === 'deny'
                                    ? 'bg-[var(--bad)] text-white border-[var(--bad)] shadow-md'
                                    : 'bg-[color-mix(in_srgb,var(--bad)_8%,transparent)] text-[var(--bad)] border-[color-mix(in_srgb,var(--bad)_25%,transparent)] hover:bg-[color-mix(in_srgb,var(--bad)_15%,transparent)]'
                                }`}
                                title="حجب صلاحية فردية (منع خاص)"
                              >
                                منع
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>

                  {/* أزرار الحفظ والإلغاء */}
                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() => setOverridesStaff(null)}
                      className="min-h-[44px] px-4 rounded-full text-xs text-[var(--text-main)] bg-[var(--card-surface)]"
                    >
                      إلغاء
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveOverrides}
                      disabled={overridesSaving}
                      className={`min-h-[44px] px-6 rounded-full text-n-950 text-xs sm:text-sm font-bold flex items-center gap-2 transition-opacity ${
                        overridesSaving
                          ? 'bg-n-600 cursor-not-allowed opacity-60'
                          : 'bg-[var(--warn)] hover:opacity-90'
                      }`}
                    >
                      <Save className="w-4 h-4" />
                      <span>{overridesSaving ? '...جارٍ الحفظ' : 'حفظ الاستثناءات الفردية'}</span>
                    </button>
                  </div>
                </div>
              ) : null}

            </div>
          )}
        </Dialog>

      </div>
    </>
  );
}

export default function StaffManagementPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileStaff />
        </AppShell>
      }
      desktop={
        <AppShell>
          <StaffManagementPageContent />
        </AppShell>
      }
    />
  );
}
