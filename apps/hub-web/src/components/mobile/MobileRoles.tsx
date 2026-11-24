'use client';

/**
 * الأدوار والصلاحيات للجوال (W-25) — تصميم المعتمد حرفياً: صفوف
 * أدوار (بلاطة درع + الاسم + «N من M صلاحيات ممنوحة»)، والنقر يفتح
 * ورقة صلاحيات الدور: صفوف kv بكل صلاحية في الكتالوج (الاسم +
 * المفتاح) ومفتاح تبديل عامل. الحفظ فوري عبر POST /api/roles-matrix
 * (نفس مسار صفحة سطح المكتب، تدقيق خادمي)، ومنح الصلاحيات الحساسة
 * يمرّ بتأكيد ask() كما في المكتب (SENSITIVE_PERMISSIONS)، ودور
 * مدير النظام الأعلى مقفل بنيوياً كما في الخادم والتصميم معاً.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch';
import { SENSITIVE_PERMISSIONS } from '../../lib/permissionLabels';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { MobileSheet } from './MobileSheet';
import { CrowRow, DesignSwitch, IconTile, LoadNote, NoteLine } from './adminKit';

interface RoleRow {
  id: string;
  key: string;
  title_ar: string;
  staff_count: number;
}

interface PermRow {
  key: string;
  grp: string;
  label_ar: string;
  desc_ar: string;
  super_only: boolean;
}

export function MobileRoles() {
  const router = useRouter();
  const { ask } = useOverlay();
  const [roles, setRoles] = useState<RoleRow[] | null>(null);
  const [perms, setPerms] = useState<PermRow[]>([]);
  const [matrix, setMatrix] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [openRole, setOpenRole] = useState<RoleRow | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/roles-matrix', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'تعذر تحميل الأدوار والصلاحيات');
      setRoles(Array.isArray(json.roles) ? json.roles : []);
      setPerms(Array.isArray(json.permissions) ? json.permissions : []);
      const m = new Set<string>();
      (Array.isArray(json.matrix) ? json.matrix : []).forEach((r: any) =>
        m.add(`${r.role_id}:${r.permission_key}`)
      );
      setMatrix(m);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الأدوار والصلاحيات');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const grantedCount = useCallback(
    (roleId: string) => perms.filter((p) => matrix.has(`${roleId}:${p.key}`)).length,
    [perms, matrix]
  );

  const toggle = async (role: RoleRow, perm: PermRow, on: boolean) => {
    if (role.key === 'super_admin') return;
    if (on && SENSITIVE_PERMISSIONS.has(perm.key)) {
      const res = await ask({
        title: 'منح صلاحية حساسة',
        body: `صلاحية «${perm.label_ar}» (${perm.key}) حساسة. منحها لدور «${role.title_ar}» يوسّع سلطته فوراً. متابعة؟`,
        confirmLabel: 'منح الصلاحية',
        danger: true,
      });
      if (!res.confirmed) return;
    }
    const k = `${role.id}:${perm.key}`;
    setBusyKey(k);
    setMatrix((prev) => {
      const next = new Set(prev);
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });
    try {
      const res = await apiFetch('/api/roles-matrix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role_id: role.id, permission_key: perm.key, on }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'تعذر حفظ التغيير');
      notify({
        title: on ? `مُنحت «${perm.label_ar}» لدور «${role.title_ar}»` : `سُحبت «${perm.label_ar}» من دور «${role.title_ar}»`,
        kind: 'success',
      });
    } catch (e: any) {
      setMatrix((prev) => {
        const next = new Set(prev);
        if (on) next.delete(k);
        else next.add(k);
        return next;
      });
      notify({ title: e?.message || 'تعذر حفظ التغيير', kind: 'error' });
    } finally {
      setBusyKey(null);
    }
  };

  const openIsSuper = openRole?.key === 'super_admin';
  const sheetPerms = useMemo(() => perms, [perms]);

  return (
    <MobileScreen title="الأدوار والصلاحيات" onBack={() => router.back()}>
      <div dir="rtl">
        <NoteLine>
          كل صلاحية في الكتالوج تُمنح لأي دور وتُسحب منه من هنا — النقر على دور يفتح صلاحياته بمفاتيح تبديل عاملة
        </NoteLine>
        <div className="px-3.5 pb-5">
          {!roles ? (
            <LoadNote error={error} />
          ) : roles.length === 0 ? (
            <LoadNote empty="لا توجد أدوار معرّفة" />
          ) : (
            roles.map((r) => (
              <CrowRow
                key={r.id}
                leading={<IconTile icon={ShieldCheck} />}
                title={r.title_ar}
                sub={
                  r.key === 'super_admin'
                    ? 'كل صلاحيات الكتالوج'
                    : `${grantedCount(r.id)} من ${perms.length} صلاحيات ممنوحة`
                }
                onClick={() => setOpenRole(r)}
              />
            ))
          )}
        </div>
      </div>

      <MobileSheet
        open={!!openRole}
        onClose={() => setOpenRole(null)}
        title={openRole ? `صلاحيات دور «${openRole.title_ar}»` : ''}
        ariaLabel="صلاحيات الدور"
        variant="tall"
      >
        {openRole && (
          <div className="px-4 pb-6" dir="rtl">
            {openIsSuper && (
              <div className="mb-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
                دور مدير النظام الأعلى يحمل كل الصلاحيات بنيويًا — المفاتيح معروضة للاطلاع فقط.
              </div>
            )}
            {sheetPerms.map((p) => {
              const on = openIsSuper ? true : matrix.has(`${openRole.id}:${p.key}`);
              return (
                <div key={p.key} className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px]">
                  <span className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-[var(--text-main)]">
                    {p.label_ar}{' '}
                    <span dir="ltr" className="text-[11px] font-medium text-[var(--text-muted)]">
                      {p.key}
                    </span>
                    {p.super_only && (
                      <span className="block text-[11px] font-medium text-[var(--warn)]">محصورة بمدير النظام الأعلى</span>
                    )}
                  </span>
                  <DesignSwitch
                    on={on}
                    onToggle={(v) => void toggle(openRole, p, v)}
                    label={`${p.label_ar} — ${openRole.title_ar}`}
                    disabled={openIsSuper || busyKey === `${openRole.id}:${p.key}`}
                  />
                </div>
              );
            })}
          </div>
        )}
      </MobileSheet>
    </MobileScreen>
  );
}
