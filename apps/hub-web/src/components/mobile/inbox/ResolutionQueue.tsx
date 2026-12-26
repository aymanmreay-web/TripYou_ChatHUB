/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * طابور طلبات اعتماد الحلّ (CSAT-1) — لوحة المشرف داخل صندوق الوارد:
 * تبويب «بانتظار الاعتماد» (للمشرفين: اعتماد ⇒ تُحلّ المحادثة ويُرسل
 * نموذج الرضا؛ رفض بملاحظة ⇒ تعود المحادثة للعمل ويُشعَر الطالب)،
 * وتبويب «طلباتي» لكل موظف. الاعتماد/الرفض عبر ask() الموحّدة —
 * لا نوافذ أصلية أبداً، والفرض الحقيقي في الخادم.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, RefreshCw, XCircle } from 'lucide-react';
import { Panel } from '../../overlay';
import { useOverlay } from '../../overlay/OverlayProvider';
import { notify } from '../../overlay/notify';
import { Button } from '../../ui';
import { RESOLUTION_STATUS_LABELS, type ResolutionRequestStatus } from '../../../lib/csat/stateMachine';

export interface ResolutionQueueItem {
  id: string;
  chat_jid: string;
  instance_name: string | null;
  contact_name: string | null;
  requester_name: string | null;
  status: ResolutionRequestStatus;
  created_at: string;
  decision_note: string | null;
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** يملك inbox.approve_resolution (أو مدير أعلى) — يرى تبويب الطابور */
  canApprove: boolean;
}

export function ResolutionQueue({ open, onClose, canApprove }: Props) {
  const { ask } = useOverlay();
  const [tab, setTab] = useState<string>(canApprove ? 'pending' : 'mine');
  const [items, setItems] = useState<ResolutionQueueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = tab === 'mine' ? '/api/resolution-requests?mine=1' : '/api/resolution-requests';
      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل طلبات الحلّ');
      setItems(Array.isArray(json.items) ? json.items : []);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل طلبات الحلّ');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    if (!open) return;
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [open, load]);

  const decide = async (item: ResolutionQueueItem, decision: 'approve' | 'reject') => {
    if (decision === 'approve') {
      const res = await ask({
        title: 'اعتماد حلّ المحادثة؟',
        body: `سيتم تعليم محادثة ${item.contact_name || item.chat_jid} كمحلولة، وسيُرسل للعميل نموذج تقييم الرضا إن كان مؤهلاً (حد مرة كل ٧ أيام).`,
        confirmLabel: 'اعتماد الحلّ',
      });
      if (!res.confirmed) return;
    } else {
      const res = await ask({
        title: 'رفض طلب الحلّ؟',
        body: 'ستعود المحادثة إلى العمل المفتوح وسيصل الطالبَ إشعارٌ بالرفض وملاحظتك.',
        confirmLabel: 'رفض الطلب',
        danger: true,
      });
      if (!res.confirmed) return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/resolution-requests/${item.id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note: decision === 'reject' ? note : undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذر تنفيذ القرار');
      notify({
        title: decision === 'approve' ? 'اعتُمد الحلّ وحُلّت المحادثة' : 'رُفض الطلب وعادت المحادثة للعمل',
        kind: 'success',
      });
      setRejectingId(null);
      setNote('');
      await load();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذر تنفيذ القرار', kind: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const tabs = canApprove
    ? [
        { id: 'pending', label: 'بانتظار الاعتماد' },
        { id: 'mine', label: 'طلباتي' },
      ]
    : [{ id: 'mine', label: 'طلباتي' }];

  return (
    <Panel
      open={open}
      onClose={() => onClose()}
      ariaLabel="طلبات اعتماد الحلّ"
      title={
        <span className="flex items-center gap-2 font-bold text-[var(--text-main)]">
          <ClipboardList className="h-5 w-5 text-[var(--accent)]" aria-hidden />
          طلبات اعتماد الحلّ
        </span>
      }
      tabs={tabs}
      activeTab={tab}
      onTabChange={setTab}
    >
      <div className="flex-1 overflow-y-auto p-4 pt-2">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-xs text-[var(--text-muted)]">
            {tab === 'pending'
              ? 'الاعتماد يحلّ المحادثة ويُرسل نموذج رضا العميل؛ الرفض يعيدها للعمل.'
              : 'حالة طلبات الحلّ التي أرسلتها.'}
          </p>
          <Button variant="ghost" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden /> تحديث
          </Button>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-[var(--card-elevated)] p-3 text-sm text-[var(--bad)]">
            {error}
          </p>
        )}
        {!error && !loading && items.length === 0 && (
          <p className="py-10 text-center text-sm text-[var(--text-muted)]">
            {tab === 'pending' ? 'لا طلبات بانتظار الاعتماد الآن' : 'لا طلبات حلّ مرسلة بعد'}
          </p>
        )}

        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <b className="block truncate text-sm text-[var(--text-main)]">
                    {item.contact_name || item.chat_jid}
                  </b>
                  <small className="text-[var(--text-muted)]">
                    طلبها {item.requester_name || 'موظف'} ·{' '}
                    {new Date(item.created_at).toLocaleString('ar-SY-u-nu-latn', {
                      hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short',
                    })}
                    {item.instance_name ? ` · ${item.instance_name}` : ''}
                  </small>
                </div>
                <span className="flex-none rounded-full bg-[var(--card-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  {RESOLUTION_STATUS_LABELS[item.status] || item.status}
                </span>
              </div>

              {item.status !== 'pending' && item.decision_note && (
                <p className="mt-2 text-xs text-[var(--text-muted)]">ملاحظة المشرف: {item.decision_note}</p>
              )}

              {tab === 'pending' && item.status === 'pending' && (
                <>
                  {rejectingId === item.id && (
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="سبب الرفض (اختياري — يصل إلى الطالب)"
                      aria-label="سبب الرفض"
                      className="mt-2 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]"
                    />
                  )}
                  <div className="mt-2 flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => decide(item, 'approve')}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden /> اعتماد الحلّ
                    </Button>
                    {rejectingId === item.id ? (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => decide(item, 'reject')}
                      >
                        تأكيد الرفض
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => { setRejectingId(item.id); setNote(''); }}
                      >
                        <XCircle className="h-4 w-4" aria-hidden /> رفض
                      </Button>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
