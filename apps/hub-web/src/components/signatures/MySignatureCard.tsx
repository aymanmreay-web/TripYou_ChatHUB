'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PenTool, Loader2, Save, RotateCcw, Eye, Lock, AlertTriangle } from 'lucide-react';
import { Card } from '@tripyou/ui';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/apiFetch';
import { notify } from '../overlay/notify';
import { Switch } from '../ui/Switch';
import { composeSignature } from '../../lib/signatures/composeSignature';
import {
  canStaffEditSignature,
  canStaffDisableSignature,
  staffSignatureModeOf,
} from '../../lib/signatures/policyDecision';
import {
  SignaturePolicy,
  SignaturePrefs,
  SignaturePerms,
  DOT_COLORS,
} from '../../lib/signatures/types';
import { SignaturePreview } from './SignaturePreview';

interface MeResponse {
  staff: { id: string; name: string; roleKey: string };
  policy: SignaturePolicy;
  prefs: SignaturePrefs;
  perms: SignaturePerms;
  lineLabel: string | null;
  readOnlyReason: string | null;
}

/**
 * بطاقة «توقيعي» في ملفي (HUB-102) — وفق لوحة «ملفي والتواقيع» في التصميم v3.
 * تعمل فوق GET/POST /api/signatures/me (توقيع المستدعي فقط)، والمعاينة الحية
 * بنفس composeSignature التي يركّب بها الخادم عند الإرسال.
 * SIG-FIX: التنبيهات عبر notify() الموحّدة.
 */
export function MySignatureCard() {
  const { selectedLine } = useApp();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [base, setBase] = useState<MeResponse | null>(null);
  const [draft, setDraft] = useState<SignaturePrefs | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<SignaturePrefs | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/signatures/me', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل التوقيع');
      setBase(json);
      setDraft(json.prefs);
      setSavedSnapshot(json.prefs);
    } catch (e: any) {
      setLoadError(e.message || 'تعذر تحميل التوقيع');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const lineLabel = selectedLine?.title_ar || base?.lineLabel || null;

  const preview = useMemo(() => {
    if (!base || !draft) return null;
    return composeSignature({
      staffName: base.staff.name,
      roleKey: base.staff.roleKey,
      lineName: lineLabel,
      policy: base.policy,
      prefs: draft,
      perms: base.perms,
    });
  }, [base, draft, lineLabel]);

  if (loading) {
    return (
      <Card variant="subtle" className="p-6">
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          جاري تحميل توقيعك...
        </div>
      </Card>
    );
  }

  if (loadError || !base || !draft || !preview) {
    return (
      <Card variant="subtle" className="p-6">
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--bad)' }}>
          <AlertTriangle className="w-4 h-4" />
          {loadError || 'تعذر تحميل التوقيع'}
          <button onClick={load} className="underline font-bold min-h-[44px] px-2">
            إعادة المحاولة
          </button>
        </div>
      </Card>
    );
  }

  // P14: الأقفال بقرارات policyDecision الموحّدة نفسها التي ينفّذها
  // الخادم — الواجهة تعكس الحوكمة ولا تبتكرها
  const readOnly = !canStaffEditSignature(base.policy, base.perms);
  const nameLocked = readOnly || !base.policy.allowNameEdit;
  const colorLocked = readOnly || !base.policy.allowColorChange;
  const mustApply = staffSignatureModeOf(base.policy, base.staff.roleKey) === 'forced';
  const disableLocked =
    readOnly || !canStaffDisableSignature(base.policy, base.perms, base.staff.roleKey);
  const dirty = JSON.stringify(draft) !== JSON.stringify(savedSnapshot);
  const effectiveEnabled = draft.enabled ?? true;

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch('/api/signatures/me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل حفظ التوقيع');
      setSavedSnapshot(draft);
      notify({
        title:
          json.pending?.length > 0
            ? 'حُفظ توقيعك — بعض الحقول تُفعَّل بعد ترحيل القاعدة المقترح'
            : 'تم حفظ توقيعك — سيُلحق برسائلك الصادرة',
        kind: 'success',
      });
    } catch (e: any) {
      notify({ title: e.message || 'فشل حفظ التوقيع', kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card variant="subtle" className="p-6 space-y-4">
      <div className="flex items-center gap-2.5">
        <span
          className="p-2 rounded-xl border"
          style={{ color: 'var(--accent)', borderColor: 'var(--border)' }}
        >
          <PenTool className="w-5 h-5" />
        </span>
        <div>
          <h2 className="text-base font-bold" style={{ color: 'var(--text-main)' }}>
            توقيعي
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            الشكل في سطر واحد: الاسم · نقطة اللون · اسم الخط. يُركَّب من الخادم عند الإرسال.
          </p>
        </div>
      </div>

      {base.readOnlyReason && (
        <div
          className="flex items-center gap-2 p-3 rounded-xl text-xs"
          style={{ color: 'var(--warn)', border: '1px solid var(--border)' }}
        >
          <Lock className="w-3.5 h-3.5 shrink-0" />
          {base.readOnlyReason}
        </div>
      )}

      {/* التفعيل */}
      <div className="flex items-center justify-between gap-3 min-h-[44px]">
        <span className="text-xs font-medium" style={{ color: 'var(--text-main)' }}>
          إضافة التوقيع تلقائياً للرسائل
          {disableLocked && mustApply && (
            <span className="block text-[10px]" style={{ color: 'var(--text-muted)' }}>
              التوقيع إلزامي حسب سياسة المدير — لا يمكنك إيقافه
            </span>
          )}
          {disableLocked && !mustApply && !readOnly && (
            <span className="block text-[10px]" style={{ color: 'var(--text-muted)' }}>
              إيقاف التوقيع غير مسموح حسب سياسة المدير
            </span>
          )}
        </span>
        <Switch
          checked={effectiveEnabled}
          disabled={disableLocked}
          onChange={(v) => setDraft({ ...draft, enabled: v })}
          ariaLabel="إضافة التوقيع تلقائياً للرسائل"
        />
      </div>

      {/* الاسم المعروض */}
      <div>
        <label className="text-[11px] mb-1 flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          الاسم المعروض
          {nameLocked && (
            <span className="text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1" style={{ border: '1px solid var(--border)' }}>
              <Lock className="w-2.5 h-2.5" /> يديره المشرف
            </span>
          )}
        </label>
        <input
          type="text"
          dir="rtl"
          value={draft.displayName ?? ''}
          disabled={nameLocked}
          onChange={(e) => setDraft({ ...draft, displayName: e.target.value || null })}
          placeholder={base.staff.name}
          className="w-full rounded-xl px-3 py-2 text-xs text-right disabled:opacity-50 min-h-[44px]"
          style={{
            background: 'var(--card-bg)',
            border: '1px solid var(--border)',
            color: 'var(--text-main)',
          }}
        />
        <p className="text-[10px] mt-1" style={{ color: 'var(--text-muted)' }}>
          اتركه فارغاً ليُشتق من اسمك في النظام ويتبع أي تغيير فيه فوراً.
        </p>
      </div>

      {/* لون النقطة */}
      <div className="flex items-center justify-between gap-3 min-h-[44px]">
        <span className="text-xs font-medium" style={{ color: 'var(--text-main)' }}>
          لون النقطة
        </span>
        <div className="flex items-center gap-2" role="radiogroup" aria-label="لون النقطة">
          {DOT_COLORS.map((c) => {
            const active = draft.dotColor === c.value;
            return (
              <button
                key={c.key}
                role="radio"
                aria-checked={active}
                aria-label={c.label_ar}
                disabled={colorLocked}
                onClick={() => setDraft({ ...draft, dotColor: active ? null : c.value })}
                className="w-8 h-8 rounded-full disabled:opacity-40"
                style={{
                  background: c.value,
                  outline: active ? '2px solid var(--accent)' : 'none',
                  outlineOffset: 2,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* إظهار الخط */}
      <div className="flex items-center justify-between gap-3 min-h-[44px]">
        <span className="text-xs font-medium" style={{ color: 'var(--text-main)' }}>
          إظهار الخط
          <span className="block text-[10px]" style={{ color: 'var(--text-muted)' }}>
            يظهر «واتساب {lineLabel || 'اسم الخط'}» في نهاية التوقيع
          </span>
        </span>
        <Switch
          checked={draft.showLine ?? base.policy.showLineDefault}
          disabled={readOnly}
          onChange={(v) => setDraft({ ...draft, showLine: v })}
          ariaLabel="إظهار الخط في التوقيع"
        />
      </div>

      {/* المعاينة الحية */}
      <div>
        <div className="text-[10px] mb-1.5 flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          <Eye className="w-3 h-3" />
          المعاينة الحيّة — نفس دالة composeSignature التي تُركّب الرسالة الفعلية
        </div>
        <SignaturePreview composed={preview} />
      </div>

      {/* حفظ / تراجع */}
      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving || readOnly || !dirty}
          className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-xs font-bold disabled:opacity-50 min-h-[44px]"
          style={{ background: 'var(--accent)' }}
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          حفظ
        </button>
        <button
          onClick={() => setDraft(savedSnapshot)}
          disabled={!dirty || saving}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50 min-h-[44px]"
          style={{ border: '1px solid var(--border)', color: 'var(--text-main)' }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          تراجع
        </button>
      </div>
    </Card>
  );
}
