'use client';

/**
 * تبويب «إعدادات عامة» (إعادة هيكلة إدارة الصناديق، المرحلة 3 — اللوحة
 * المعتمدة): قسم عام خالص على مستوى النظام، منفصل بوضوح عن أي إعداد
 * مخصص لصندوق: بطاقة «الإسناد التلقائي — الافتراضي العام» (مفعّل /
 * مفتاح الإيقاف العام / يشمل المجموعات) عبر GET/PUT
 * /api/inboxes/auto-assign-global، وبطاقة «وضع التعلم — الافتراضي العام»
 * عبر GET/PUT /api/inboxes/policy-defaults.
 *
 * الحفظ لا يتم فوراً: أولاً تأكيد ask() يسمّي الصناديق الوارثة (التي لا
 * تملك قسم auto_assign مخزّناً — تُحسب من GET سياسة كل صندوق) وعددها،
 * وزر التأكيد «حفظ وتطبيق»؛ لا يُرسل أي PUT قبل التأكيد.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Info, Save, Settings2 } from 'lucide-react';
import { useOverlay } from '../../overlay/OverlayProvider';
import { notify } from '../../overlay/notify';
import { InboxIcon } from './InboxIcon';
import { apiJson, fetchInboxesAdmin } from './inboxAdminShared';
import { LockNote, ToggleRow, cardCls, cardHeadCls, cardTitleCls, saveBtnCls } from './inboxSettingsUi';

interface GlobalDraft {
  enabled: boolean;
  killSwitch: boolean;
  includesGroups: boolean;
}

/** «يشمل المجموعات» من شكلَي العام: include_groups الصريح أو skip_groups الإرثي */
function globalIncludesGroups(global: any): boolean {
  if (!global || typeof global !== 'object') return false;
  if (typeof global.include_groups === 'boolean') return global.include_groups;
  return global.skip_groups !== false;
}

function sectionIsEmpty(v: any): boolean {
  return v === null || v === undefined || (typeof v === 'object' && Object.keys(v).length === 0);
}

export function GeneralSettingsTab() {
  const { ask } = useOverlay();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [canWrite, setCanWrite] = useState(false);
  const [draft, setDraft] = useState<GlobalDraft>({ enabled: false, killSwitch: false, includesGroups: false });
  const [learningDefault, setLearningDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [g, d] = await Promise.all([
        apiJson('/api/inboxes/auto-assign-global'),
        apiJson('/api/inboxes/policy-defaults'),
      ]);
      const global = g?.global || {};
      setDraft({
        enabled: global.enabled === true,
        killSwitch: global.kill_switch === true,
        includesGroups: globalIncludesGroups(global),
      });
      setCanWrite(g?.can_write === true);
      setLearningDefault(d?.defaults?.learning_enabled === true);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الإعدادات العامة');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** الصناديق الوارثة لقسم الإسناد: لا قسم auto_assign مخزّناً لديها */
  const computeInheritingInboxes = useCallback(async (): Promise<string[]> => {
    const inboxes = await fetchInboxesAdmin();
    const names: string[] = [];
    await Promise.all(
      inboxes.map(async (ib) => {
        try {
          const pol = await apiJson(`/api/inboxes/${ib.id}/policy`);
          if (sectionIsEmpty(pol?.policy?.auto_assign)) names.push(ib.name_ar);
        } catch {
          /* صندوق لا تُقرأ سياسته لا يُحسب وارثاً */
        }
      })
    );
    return names;
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const inheriting = await computeInheritingInboxes();
      const body =
        inheriting.length === 0
          ? 'لا توجد صناديق ترث الإعدادات العامة حالياً — جميع الصناديق تملك إعداد إسناد مخصصاً، ولن يتأثر أي صندوق بهذا الحفظ.'
          : `ستنطبق القيم الجديدة على ${inheriting.length} من الصناديق التي ترث الإعدادات العامة: ${inheriting.join('، ')}. الصناديق ذات الإعداد المخصص لن تتأثر.`;
      const res = await ask({
        title: 'حفظ الإعدادات العامة',
        body,
        confirmLabel: 'حفظ وتطبيق',
        cancelLabel: 'إلغاء',
      });
      if (!res.confirmed) return;
      await apiJson('/api/inboxes/auto-assign-global', 'PUT', {
        enabled: draft.enabled,
        kill_switch: draft.killSwitch,
        include_groups: draft.includesGroups,
        skip_groups: !draft.includesGroups,
      });
      await apiJson('/api/inboxes/policy-defaults', 'PUT', { learning_enabled: learningDefault });
      notify({ kind: 'success', title: 'حُفظت الإعدادات العامة', body: 'طُبّقت القيم الجديدة على الصناديق الوارثة.' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ الإعدادات العامة', body: e?.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div dir="rtl">
      <div className="border-b-2 border-[var(--border-subtle)] pb-2.5">
        <h2 className="flex items-center gap-[9px] text-[17px] font-extrabold text-[var(--text-main)]">
          <Settings2 className="h-5 w-5 text-[var(--accent)]" aria-hidden />
          إعدادات عامة
        </h2>
        <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
          تُطبَّق على مستوى النظام، وترثها الصناديق التي لا تملك إعداداً مخصصاً.
        </p>
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-[var(--text-muted)]">جارٍ تحميل الإعدادات العامة…</p>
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
      ) : (
        <>
          {!canWrite && (
            <div className="mt-4">
              <LockNote text="الإعدادات العامة ومفتاح الإيقاف العام بيد مدير النظام الأعلى — يمكنك الاطلاع عليها دون تعديل." />
            </div>
          )}

          {/* الإسناد التلقائي — الافتراضي العام */}
          <section className={`${cardCls} mt-4`}>
            <div className={cardHeadCls}>
              <h3 className={cardTitleCls}>الإسناد التلقائي — الافتراضي العام</h3>
            </div>
            <div className="px-5 py-1.5">
              <ToggleRow
                title="الإسناد التلقائي مفعّل"
                hint="القيمة الافتراضية للصناديق دون إعداد مخصص"
                checked={draft.enabled}
                onChange={(v) => setDraft({ ...draft, enabled: v })}
                disabled={!canWrite}
              />
              <ToggleRow
                title="مفتاح الإيقاف العام"
                hint="يوقف الإسناد التلقائي في جميع الصناديق فوراً"
                checked={draft.killSwitch}
                onChange={(v) => setDraft({ ...draft, killSwitch: v })}
                disabled={!canWrite}
              />
              <ToggleRow
                title="يشمل المجموعات"
                hint="تطبيق الإسناد على محادثات المجموعات افتراضياً"
                checked={draft.includesGroups}
                onChange={(v) => setDraft({ ...draft, includesGroups: v })}
                disabled={!canWrite}
              />
            </div>
          </section>

          {/* وضع التعلم — الافتراضي العام */}
          <section className={`${cardCls} mt-3.5`}>
            <div className={cardHeadCls}>
              <h3 className={cardTitleCls}>وضع التعلم — الافتراضي العام</h3>
            </div>
            <div className="px-5 py-1.5">
              <ToggleRow
                title="وضع التعلم مفعّل افتراضياً"
                hint="قيمة افتراضية فقط — لا تفرض التفعيل على أي صندوق"
                checked={learningDefault}
                onChange={setLearningDefault}
                disabled={!canWrite}
              />
            </div>
          </section>

          <div className="mt-3.5 flex items-center gap-2.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-2.5 text-[13px] text-[var(--text-muted)]">
            <Info className="h-4 w-4 flex-none" aria-hidden />
            <span>تنطبق هذه القيم على الصناديق التي لا تملك إعداداً مخصصاً.</span>
          </div>

          {canWrite && (
            <div className="mt-4 flex justify-start border-t border-[var(--border-subtle)] pt-3.5">
              <button type="button" onClick={() => void save()} disabled={saving} className={saveBtnCls}>
                <Save className="h-4 w-4" aria-hidden />
                {saving ? 'جارٍ الحفظ…' : 'حفظ التغييرات'}
              </button>
            </div>
          )}

          <p className="mt-6 flex items-center gap-2 text-[12.5px] text-[var(--text-muted)]">
            <InboxIcon className="h-4 w-4" />
            لتخصيص صندوق بعينه، انتقل إلى تبويب «إعدادات مخصصة للصناديق».
          </p>
        </>
      )}
    </div>
  );
}
