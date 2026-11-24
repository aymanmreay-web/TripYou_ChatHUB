'use client';

/**
 * وحدة الصناديق للجوال (W-22) — بطاقات التصميم: ترويسة البطاقة
 * بصورة المسؤول الحالي واسمه، وصفوف سياسات بمفاتيح عاملة (الإسناد
 * التلقائي مع ملاحظة الاستراتيجية، الفتح التلقائي، وضع التعلم) ثم
 * «الرؤية» بلسانَي التصميم. الحفظ عبر مسارات InboxPoliciesPanel
 * نفسها: PUT /api/inboxes/:id/policy {section, value} لكل قسم،
 * وPATCH /api/inboxes لتعيين المشرف. قيم الرؤية الحقيقية في
 * الإنتاج ثنائية (ظاهر — قراءة فقط / مخفي) فتُعرض باسميها
 * الحقيقيين داخل نمط اللسانين نفسه.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '../../lib/apiFetch';
import { Avatar } from '../ui';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { DesignSwitch, LoadNote, NoteLine } from './adminKit';

const STRATEGY_LABELS: Record<string, string> = {
  rotation: 'دوران دائري',
  least_loaded: 'الأقل حملاً',
  longest_waiting: 'الأقدم انتظاراً',
  capacity_weighted: 'موزون بالسعة',
  tag_routed: 'توجيه بالوسوم',
};

interface InboxCard {
  id: string;
  name: string;
  supervisorId: string | null;
  supervisorName: string;
  autoAssign: { enabled: boolean; strategy: string };
  autoAssignRaw: Record<string, unknown>;
  autoOpen: boolean;
  learning: boolean;
  visibility: 'hidden' | 'visible_readonly';
  visibilityRaw: Record<string, any>;
}

async function api(path: string, method?: string, body?: unknown) {
  const res = await apiFetch(path, {
    method: method || 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || 'تعذر تنفيذ الطلب');
  return json;
}

export function MobileInboxesAdmin() {
  const router = useRouter();
  const [cards, setCards] = useState<InboxCard[] | null>(null);
  const [staff, setStaff] = useState<{ id: string; full_name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ibJson, stJson] = await Promise.all([
        api('/api/inboxes'),
        api('/api/staff').catch(() => ({ staff: [] })),
      ]);
      const list: any[] = Array.isArray(ibJson) ? ibJson : ibJson.inboxes || ibJson.data || [];
      const staffList: any[] = Array.isArray(stJson) ? stJson : stJson.staff || [];
      setStaff(staffList.map((s: any) => ({ id: s.id, full_name: s.full_name || s.name || '' })));
      const out: InboxCard[] = [];
      for (const ib of list) {
        const [pol, rules] = await Promise.all([
          api(`/api/inboxes/${ib.id}/policy`).catch(() => ({})),
          api(`/api/inboxes/${ib.id}/auto-open-rules`).catch(() => ({ rules: [] })),
        ]);
        const p = pol?.policy || {};
        const supId = pol?.supervisor_id || ib.supervisor_id || null;
        const sup = staffList.find((s: any) => s.id === supId);
        const ruleList: any[] = Array.isArray(rules?.rules) ? rules.rules : [];
        out.push({
          id: ib.id,
          name: ib.name_ar || ib.name || 'صندوق',
          supervisorId: supId,
          supervisorName: sup ? sup.full_name || sup.name : 'بلا مشرف مسجل',
          autoAssign: {
            enabled: p.auto_assign?.enabled === true,
            strategy: p.auto_assign?.strategy || 'rotation',
          },
          autoAssignRaw: (p.auto_assign || {}) as Record<string, unknown>,
          autoOpen: ruleList.some((r: any) => r.enabled !== false),
          learning: p.visibility?.learning?.enabled === true,
          visibility: p.visibility?.mode === 'visible_readonly' ? 'visible_readonly' : 'hidden',
          visibilityRaw: (p.visibility || {}) as Record<string, any>,
        });
      }
      setCards(out);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل الصناديق');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const patchCard = (id: string, patch: Partial<InboxCard>) =>
    setCards((prev) => (prev || []).map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const saveSection = async (card: InboxCard, section: string, value: unknown, patch: Partial<InboxCard>) => {
    const key = `${card.id}:${section}`;
    setBusyKey(key);
    patchCard(card.id, patch);
    try {
      await api(`/api/inboxes/${card.id}/policy`, 'PUT', { section, value });
      notify({ title: `حُفظت سياسات صندوق «${card.name}»`, kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر حفظ السياسة', kind: 'error' });
      await load();
    } finally {
      setBusyKey(null);
    }
  };

  const setSupervisor = async (card: InboxCard, staffId: string) => {
    setBusyKey(`${card.id}:supervisor`);
    try {
      await api('/api/inboxes', 'PATCH', { id: card.id, supervisor_id: staffId || null });
      const sup = staff.find((s) => s.id === staffId);
      patchCard(card.id, {
        supervisorId: staffId || null,
        supervisorName: sup ? sup.full_name : 'بلا مشرف مسجل',
      });
      notify({ title: `حُفظ مشرف صندوق «${card.name}»`, kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر حفظ المشرف', kind: 'error' });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <MobileScreen title="الصناديق" onBack={() => router.back()}>
      <div dir="rtl">
        <NoteLine>
          سياسات كل صندوق تتحكم في الإسناد والفتح والرؤية — التبديل هنا يسري فورًا على تشغيل الصندوق
        </NoteLine>
        <div className="px-3.5 pb-5">
          {!cards ? (
            <LoadNote error={error} />
          ) : cards.length === 0 ? (
            <LoadNote empty="لا توجد صناديق مسجلة" />
          ) : (
            cards.map((c) => (
              <div key={c.id} className="mb-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px]">
                <div className="flex items-center gap-2.5">
                  <Avatar name={c.supervisorName} seed={c.supervisorId || c.id} size={40} />
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[14px] text-[var(--text-main)]">صندوق «{c.name}»</b>
                    <span className="block truncate text-[12px] text-[var(--text-secondary)]">
                      المسؤول الحالي: {c.supervisorName}
                    </span>
                  </div>
                </div>

                <PolicyRow
                  label="الإسناد التلقائي"
                  note={c.autoAssign.enabled ? STRATEGY_LABELS[c.autoAssign.strategy] || c.autoAssign.strategy : undefined}
                  on={c.autoAssign.enabled}
                  busy={busyKey === `${c.id}:auto_assign`}
                  onToggle={(v) =>
                    void saveSection(
                      c,
                      'auto_assign',
                      { ...c.autoAssignRaw, enabled: v },
                      { autoAssign: { ...c.autoAssign, enabled: v } }
                    )
                  }
                />
                <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px]">
                  <span className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--text-main)]">
                    الفتح التلقائي
                    <span className="ms-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">— تحكمه قواعد الفتح في سطح المكتب</span>
                  </span>
                  <span className={`shrink-0 text-[13px] font-bold ${c.autoOpen ? 'text-[var(--ok)]' : 'text-[var(--text-muted)]'}`}>
                    {c.autoOpen ? 'مفعّل بقاعدة' : 'بلا قواعد'}
                  </span>
                </div>
                <PolicyRow
                  label="وضع التعلم"
                  on={c.learning}
                  busy={busyKey === `${c.id}:visibility`}
                  onToggle={(v) =>
                    void saveSection(
                      c,
                      'visibility',
                      { ...c.visibilityRaw, mode: c.visibility, learning: { ...(c.visibilityRaw.learning || {}), enabled: v } },
                      { learning: v, visibilityRaw: { ...c.visibilityRaw, learning: { ...(c.visibilityRaw.learning || {}), enabled: v } } }
                    )
                  }
                />

                <div className="mb-1.5 mt-3 text-[12.5px] font-bold text-[var(--text-secondary)]">الرؤية</div>
                <div className="flex gap-1.5" role="group" aria-label="رؤية الصندوق">
                  {(
                    [
                      { key: 'visible_readonly' as const, label: 'ظاهر — قراءة فقط' },
                      { key: 'hidden' as const, label: 'مخفي' },
                    ]
                  ).map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      aria-pressed={c.visibility === o.key}
                      disabled={busyKey === `${c.id}:visibility`}
                      onClick={() =>
                        void saveSection(
                          c,
                          'visibility',
                          { ...c.visibilityRaw, mode: o.key },
                          { visibility: o.key, visibilityRaw: { ...c.visibilityRaw, mode: o.key } }
                        )
                      }
                      className={`min-h-[40px] flex-1 rounded-full border px-3 text-[12.5px] font-bold disabled:opacity-50 ${
                        c.visibility === o.key
                          ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>

                <div className="mt-3">
                  <label className="mb-1.5 block text-[12.5px] font-bold text-[var(--text-secondary)]" htmlFor={`sup-${c.id}`}>
                    مشرف الصندوق
                  </label>
                  <select
                    id={`sup-${c.id}`}
                    value={c.supervisorId || ''}
                    disabled={busyKey === `${c.id}:supervisor`}
                    onChange={(e) => void setSupervisor(c, e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[13.5px] text-[var(--text-main)]"
                  >
                    <option value="">— بلا مشرف مسجل —</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>{s.full_name}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </MobileScreen>
  );
}

function PolicyRow({
  label, note, on, onToggle, busy,
}: {
  label: string;
  note?: string;
  on: boolean;
  onToggle: (v: boolean) => void;
  busy?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-[9px]">
      <span className="min-w-0 flex-1 text-[13px] font-semibold text-[var(--text-main)]">
        {label}
        {note && (
          <span className="ms-1.5 text-[11.5px] font-medium text-[var(--text-muted)]">— {note}</span>
        )}
      </span>
      <DesignSwitch on={on} onToggle={onToggle} label={label} disabled={busy} />
    </div>
  );
}
