'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Loader2, Save, RotateCcw, AlertTriangle } from 'lucide-react';
import { Card } from '@tripyou/ui';
import { apiFetch } from '../../lib/apiFetch';
import { notify } from '../overlay/notify';
import { Switch } from '../ui/Switch';
import { Segmented } from '../ui/Segmented';
import { composeSignature } from '../../lib/signatures/composeSignature';
import {
  SignaturePolicy,
  SignatureEnforcement,
  RoleEnforcement,
  DOT_COLORS,
} from '../../lib/signatures/types';
import { SignaturePreview } from './SignaturePreview';

interface RoleRow {
  id: string;
  key: string;
  name: string;
}

/**
 * لوحة سياسة التواقيع للمدير (HUB-102) — وفق لوحة «سياسة التواقيع» في التصميم v3.
 * تعمل فوق GET/PUT /api/signatures/policy. لا بيانات موظفين وهمية:
 * الأدوار تأتي من القاعدة، والمعاينة بعينة معلنة صراحة وبنفس composeSignature.
 * SIG-FIX: التنبيهات عبر notify() الموحّدة، ورسائل الخطأ القادمة من
 * الخادم عربية نظيفة بضمان طبقة الخدمة (لا نص Postgres خام أبداً).
 * الواجهة بلا خصائص (props) — ذاتية الاحتواء لتبقى قابلة للتضمين كما هي.
 */
export function SignaturePolicyPanel() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [storage, setStorage] = useState<string>('');
  const [draft, setDraft] = useState<SignaturePolicy | null>(null);
  const [saved, setSaved] = useState<SignaturePolicy | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch('/api/signatures/policy', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل سياسة التواقيع');
      setDraft(json.policy);
      setSaved(json.policy);
      setRoles(json.roles || []);
      setStorage(json.storage || '');
    } catch (e: any) {
      setLoadError(e.message || 'تعذر تحميل سياسة التواقيع');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const preview = useMemo(() => {
    if (!draft) return null;
    return composeSignature({
      staffName: 'سارة العمري',
      roleKey: roles[0]?.key,
      lineName: 'Sales-1',
      policy: draft,
      prefs: { displayName: null, dotColor: DOT_COLORS[0].value, showLine: null, enabled: null },
      perms: { allowCustomEdit: true, canDisable: false },
    });
  }, [draft, roles]);

  if (loading) {
    return (
      <Card variant="subtle" className="p-6">
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin" /> جاري تحميل سياسة التواقيع...
        </div>
      </Card>
    );
  }

  if (loadError || !draft || !preview) {
    return (
      <Card variant="subtle" className="p-6">
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--bad)' }}>
          <AlertTriangle className="w-4 h-4" />
          {loadError || 'تعذر تحميل سياسة التواقيع'}
          <button onClick={load} className="underline font-bold min-h-[44px] px-2">
            إعادة المحاولة
          </button>
        </div>
      </Card>
    );
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch('/api/signatures/policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy: draft }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل حفظ السياسة');
      setSaved(draft);
      setStorage(json.storage || storage);
      notify({
        title:
          json.pending?.length > 0
            ? 'حُفظت السياسة جزئياً — بعض البنود تُخزَّن بعد ترحيل القاعدة المقترح'
            : 'تم حفظ سياسة التواقيع',
        kind: 'success',
      });
    } catch (e: any) {
      notify({ title: e.message || 'فشل حفظ السياسة', kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const toggleRow = (
    label: string,
    hint: string | undefined,
    value: boolean,
    onChange: (v: boolean) => void
  ) => (
    <div className="flex items-center justify-between gap-3 min-h-[44px]">
      <span className="text-xs font-medium" style={{ color: 'var(--text-main)' }}>
        {label}
        {hint && (
          <span className="block text-[10px]" style={{ color: 'var(--text-muted)' }}>
            {hint}
          </span>
        )}
      </span>
      <Switch checked={value} onChange={onChange} ariaLabel={label} />
    </div>
  );

  return (
    <div className="space-y-4">
      <Card variant="subtle" className="p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <span className="p-2 rounded-xl border" style={{ color: 'var(--accent)', borderColor: 'var(--border)' }}>
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--text-main)' }}>
              سياسة التواقيع
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              مصدر واحد للحقيقة — تُطبَّق على «ملفي» وعلى تركيب الخادم عند الإرسال.
              {storage === 'legacy' && ' (تعمل حالياً فوق جداول التواقيع الحالية حتى يُعتمد ترحيل HUB-102)'}
            </p>
          </div>
        </div>

        {/* الإلزام */}
        <div>
          <div className="text-xs font-bold mb-2" style={{ color: 'var(--text-main)' }}>
            الإلزام
          </div>
          <Segmented<SignatureEnforcement>
            ariaLabel="إلزام التوقيع"
            value={draft.enforcement}
            onChange={(v) => setDraft({ ...draft, enforcement: v })}
            options={[
              { value: 'optional', label: 'اختياري' },
              { value: 'required', label: 'إلزامي للجميع' },
              { value: 'by_role', label: 'حسب الدور' },
            ]}
            block
          />
        </div>

        {toggleRow('تفعيل التوقيع على مستوى الشركة', 'إيقافه يلغي التوقيع عن جميع الموظفين', draft.enabled, (v) =>
          setDraft({ ...draft, enabled: v })
        )}
        {toggleRow(
          'التوقيع في المجموعات',
          'مُفعَّل عند التسليم (قرار المالك 2026-12-01) — عند إيقافه لا يُرفق التوقيع برسائل المجموعات ويبقى للمحادثات الفردية فقط',
          draft.inGroups,
          (v) => setDraft({ ...draft, inGroups: v })
        )}
        {toggleRow('السماح للموظف بتعديل الاسم المعروض', undefined, draft.allowNameEdit, (v) =>
          setDraft({ ...draft, allowNameEdit: v })
        )}
        {toggleRow('السماح بتغيير اللون', undefined, draft.allowColorChange, (v) =>
          setDraft({ ...draft, allowColorChange: v })
        )}
        {toggleRow('إظهار اسم الخط في التوقيع', 'القيمة الافتراضية — يستطيع الموظف تغييرها لنفسه', draft.showLineDefault, (v) =>
          setDraft({ ...draft, showLineDefault: v })
        )}

        {/* حوكمة المدير (P14) — إنفاذها خادمي، وهذه الواجهة ضبطها فقط */}
        {toggleRow(
          'السماح للموظف بتعديل توقيعه بنفسه',
          'إيقافه يجعل حقول «توقيعي» للقراءة فقط عند جميع الموظفين — تعديل المدير يبقى متاحاً دائماً',
          draft.allowStaffEdit,
          (v) => setDraft({ ...draft, allowStaffEdit: v })
        )}
        {toggleRow(
          'السماح للموظف بإيقاف توقيعه بنفسه',
          'إيقافه يبقي التوقيع مطبقاً حتى في الوضع الاختياري — استثناءات الإدارة الفردية تبقى نافذة',
          draft.allowStaffOptOut,
          (v) => setDraft({ ...draft, allowStaffOptOut: v })
        )}
      </Card>

      {/* الأدوار والاستثناءات */}
      {draft.enforcement === 'by_role' && (
        <Card variant="subtle" className="p-6 space-y-2">
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>
            الأدوار والاستثناءات
          </h3>
          {roles.length === 0 && (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              لا أدوار مقروءة من القاعدة.
            </p>
          )}
          {roles.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 min-h-[44px]">
              <span className="text-xs" style={{ color: 'var(--text-main)' }}>
                {r.name}
              </span>
              <Segmented<RoleEnforcement>
                ariaLabel={`إلزام التوقيع لدور ${r.name}`}
                size="sm"
                value={draft.roleEnforcement[r.key] || 'optional'}
                onChange={(v) =>
                  setDraft({ ...draft, roleEnforcement: { ...draft.roleEnforcement, [r.key]: v } })
                }
                options={[
                  { value: 'required', label: 'إلزامي' },
                  { value: 'optional', label: 'اختياري' },
                  { value: 'exempt', label: 'معفى' },
                ]}
              />
            </div>
          ))}
        </Card>
      )}

      {/* المعاينة */}
      <Card variant="subtle" className="p-6 space-y-2">
        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
          المعاينة الحيّة — نفس دالة composeSignature التي تُركّب الرسالة الفعلية (عينة: سارة العمري · Sales-1)
        </div>
        <SignaturePreview composed={preview} />
      </Card>

      {/* التوافق والإطلاق */}
      <Card variant="subtle" className="p-6">
        <h3 className="text-sm font-bold mb-1" style={{ color: 'var(--text-main)' }}>
          التوافق والإطلاق
        </h3>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          تفعيل التركيب من الخادم خلف مفتاح تشغيل: signature_mode = auto. الرسائل المخزّنة لا تتغير؛
          تُضاف السطر عند الإرسال فقط، ويُملأ عمود signature القائم. دون المفتاح أو الوضع يبقى
          السلوك القديم كما هو بالكامل.
        </p>
      </Card>

      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={saving || !dirty}
          className="flex-1 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-xs font-bold disabled:opacity-50 min-h-[44px]"
          style={{ background: 'var(--accent)' }}
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          حفظ السياسة
        </button>
        <button
          onClick={() => saved && setDraft(saved)}
          disabled={!dirty || saving}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50 min-h-[44px]"
          style={{ border: '1px solid var(--border)', color: 'var(--text-main)' }}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          تراجع
        </button>
      </div>
    </div>
  );
}
