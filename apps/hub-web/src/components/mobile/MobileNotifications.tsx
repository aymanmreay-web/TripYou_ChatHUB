'use client';

/**
 * نافذة إشعارات الجوال (W-12 + بطاقات القرار W-12.1) — نفس منطق صفحة
 * سطح المكتب حرفياً: نفس /api/notifications وقناة realtime، ونفس
 * مصدر حقيقة القرارات (lib/notifications/pendingRequests فوق
 * /api/permission-requests — FIX-OPS)، لكن بهيكل الجوال: شريط 52px،
 * فلاتر قابلة للتمرير، وأزرار قرار ≥48px. غير المقروء = نقطة مميزة
 * + عنوان عريض (قاعدة FOUNDATIONS — لا شارات خضراء).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, RefreshCw, ShieldCheck, ShieldAlert, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import { NotificationItem, kindIcon, kindLabel, timeAgo } from '../../lib/notificationsUi';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import {
  PendingRequest,
  countPendingRequests,
  decidePermissionRequest,
  fetchPendingRequests,
  isNotificationActionable,
  isRequestExpired,
  notificationRequestId,
  pendingIdSet,
} from '../../lib/notifications/pendingRequests';
import { MobileScreen, MobileBarButton } from './MobileScreen';

export function MobileNotifications() {
  const { user } = useApp();
  const { ask } = useOverlay();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread' | 'actionable'>('all');
  const [loading, setLoading] = useState(true);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const staffId = user?.id || null;

  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [isApprover, setIsApprover] = useState<boolean | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);

  const canDecide = user?.role === 'super_admin' || user?.role === 'sales_lead' ||
    user?.role === 'manager' || user?.role === 'admin' ||
    Boolean(user?.email_masked?.toLowerCase().includes('ayman'));

  const showActionableTab = isApprover === true || (isApprover === null && canDecide);
  const pendingIds = pendingIdSet(pendingRequests);

  const load = useCallback(async () => {
    if (!staffId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/notifications?staff_id=${encodeURIComponent(staffId)}&limit=80`, { cache: 'no-store' });
      const data = await res.json();
      setItems(data.notifications || []);
      setUnread(data.unread || 0);
    } catch {
      notify({ title: 'تعذر تحميل الإشعارات', kind: 'error' });
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  const loadPending = useCallback(async () => {
    const rows = await fetchPendingRequests();
    if (rows === null) {
      setIsApprover(false);
      setPendingRequests([]);
    } else {
      setIsApprover(true);
      setPendingRequests(rows);
    }
  }, []);

  useEffect(() => {
    load();
    loadPending();
    const interval = setInterval(() => { load(); loadPending(); }, 30000);
    return () => clearInterval(interval);
  }, [load, loadPending]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rid = params.get('request_id');
      if (rid) {
        setHighlightId(rid);
        setFilter('actionable');
      } else if (params.get('tab') === 'actionable') {
        setFilter('actionable');
      }
    } catch { /* صامت */ }
  }, []);

  useEffect(() => {
    if (highlightId && highlightRef.current) {
      highlightRef.current.focus({ preventScroll: false });
    }
  }, [highlightId, pendingRequests]);

  useEffect(() => {
    if (!staffId) return;
    const channel = supabase
      .channel('notifications-page-realtime-mobile')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          const n = payload.new as NotificationItem;
          if (!n || n.staff_id !== staffId) return;
          setItems((prev) => [n, ...prev].slice(0, 80));
          setUnread((c) => c + 1);
          if (n.kind === 'permission_request') loadPending();
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [staffId, loadPending]);

  const markRead = async (id?: string) => {
    if (!staffId) return;
    if (id) {
      setItems((prev) => prev.map((x) => (x.id === id ? { ...x, read_at: x.read_at || new Date().toISOString() } : x)));
      setUnread((c) => Math.max(0, c - 1));
    } else {
      setItems((prev) => prev.map((x) => ({ ...x, read_at: x.read_at || new Date().toISOString() })));
      setUnread(0);
    }
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staff_id: staffId, id, all: !id }),
      });
    } catch { /* صامت */ }
  };

  const decide = async (
    requestId: string,
    decision: 'approved' | 'rejected',
    label: string,
    notificationId?: string
  ) => {
    const ok = await ask({
      title: decision === 'approved' ? `الموافقة على ${label}؟` : `رفض ${label}؟`,
      body: decision === 'approved'
        ? 'سيُفعَّل القرار فوراً لهذه المحادثة فقط، وسيصل الطالب إشعار بالنتيجة.'
        : 'سيصل الطالب إشعار بالرفض، ويبقى وضع المحادثة كما هو.',
      confirmLabel: decision === 'approved' ? 'موافقة' : 'رفض',
      danger: decision === 'rejected',
    });
    if (!ok) return;

    if (notificationId) setDecidingId(notificationId);
    setDecidingRequestId(requestId);
    const result = await decidePermissionRequest(requestId, decision);
    setDecidingId(null);
    setDecidingRequestId(null);

    if (result.ok) {
      notify({
        title: decision === 'approved' ? 'تمت الموافقة — أُشعر الموظف فوراً' : 'تم رفض الطلب — أُشعر الموظف',
        kind: decision === 'approved' ? 'success' : 'info',
      });
      setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
      if (notificationId) {
        setItems((prev) =>
          prev.map((x) => (x.id === notificationId ? { ...x, read_at: x.read_at || new Date().toISOString() } : x))
        );
        setUnread((c) => Math.max(0, c - 1));
      }
      loadPending();
    } else {
      notify({ title: result.error, kind: 'error' });
      loadPending();
    }
  };

  const handleDecideNotification = (notification: NotificationItem, decision: 'approved' | 'rejected') => {
    const requestId = notificationRequestId(notification);
    if (!requestId) {
      notify({ title: 'تعذر العثور على معرف الطلب', kind: 'error' });
      return;
    }
    const req = pendingRequests.find((r) => r.id === requestId);
    decide(requestId, decision, req?.type_label || 'الطلب', notification.id);
  };

  const openItem = async (n: NotificationItem) => {
    if (!n.read_at) await markRead(n.id);
    if (n.link) router.push(n.link);
  };

  const visible =
    filter === 'unread'
      ? items.filter((n) => !n.read_at)
      : filter === 'actionable'
      ? items.filter((n) => isNotificationActionable(n, pendingIds))
      : items;

  const showPendingCards = filter === 'actionable' && isApprover === true;
  const isEmpty = visible.length === 0 && !(showPendingCards && pendingRequests.length > 0);

  const decideButtons = (onApprove: () => void, onReject: () => void, busy: boolean) => (
    <div className="mt-2 flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={onApprove}
        className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--ok)]/50 bg-[var(--ok)]/15 px-3 text-[13px] font-bold text-[var(--ok)] transition-colors disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
        موافقة
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onReject}
        className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--bad)]/50 bg-[var(--bad)]/15 px-3 text-[13px] font-bold text-[var(--bad)] transition-colors disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
        رفض
      </button>
    </div>
  );

  return (
    <MobileScreen
      title="الإشعارات"
      subtitle={unread > 0 ? `${unread} غير مقروء` : 'كل تنبيهاتك في مكان واحد'}
      actions={
        <>
          {unread > 0 && (
            <MobileBarButton label="تعليم الكل كمقروء" onClick={() => void markRead()}>
              <CheckCheck className="h-5 w-5" aria-hidden="true" />
            </MobileBarButton>
          )}
          <MobileBarButton label="تحديث" onClick={() => { load(); loadPending(); }}>
            <RefreshCw className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </MobileBarButton>
        </>
      }
    >
      {/* فلاتر قابلة للتمرير أفقياً */}
      <div className="flex gap-2 overflow-x-auto px-3 pb-1 pt-3 scrollbar-none" dir="rtl">
        {([
          ['all', `الكل (${items.length})`],
          ['unread', `غير المقروء (${unread})`],
          ...(showActionableTab ? [['actionable', `بانتظار قرارك (${countPendingRequests(pendingRequests)})`]] : []),
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key as typeof filter)}
            className={`flex min-h-[44px] shrink-0 items-center rounded-full px-4 text-[13px] font-bold transition-colors ${
              filter === key
                ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                : 'border border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* بطاقات الطلبات المعلّقة (W-12.1) */}
      {showPendingCards && pendingRequests.length > 0 && (
        <div className="mx-3 mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--warn)]/50 bg-[var(--card-bg)]">
          {pendingRequests.map((r) => {
            const isDeciding = decidingRequestId === r.id;
            const isHighlighted = highlightId === r.id;
            const isExpired = isRequestExpired(r);
            return (
              <div
                key={r.id}
                ref={isHighlighted ? highlightRef : undefined}
                tabIndex={isHighlighted ? -1 : undefined}
                className={`px-4 py-3.5 outline-none ${isHighlighted ? 'bg-[var(--warn)]/10 ring-2 ring-inset ring-[var(--warn)]/60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warn)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-bold text-[var(--text-main)]">{r.type_label || r.type}</span>
                      {r.escalated && !isExpired && (
                        <span className="rounded-lg border border-[var(--bad)]/40 bg-[var(--bad)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--bad)]">مصعّد</span>
                      )}
                      {isExpired ? (
                        <span className="rounded-lg border border-[var(--bad)]/40 bg-[var(--bad)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--bad)]">منتهي</span>
                      ) : (
                        <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">بانتظار قرارك</span>
                      )}
                    </div>
                    <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                      {r.staff_name || 'موظف'} — {r.chat_name || r.chat_jid || 'محادثة'}
                      {r.line_title ? ` • ${r.line_title}` : ''}
                      {r.inbox_name ? ` • ${r.inbox_name}` : ''}
                    </div>
                    {r.type === 'transfer' && (
                      <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                        نقل الإسناد: من {r.assignee_name || 'غير مسند حالياً'} ← إلى {r.target_name || 'زميل'}
                      </div>
                    )}
                    {r.reason && <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">السبب: {r.reason}</div>}
                    <div className="mt-1.5 text-[10px] text-[var(--text-muted)]">{timeAgo(r.created_at)}</div>
                  </div>
                </div>
                {isExpired ? (
                  <div className="mt-2 text-[11px] leading-relaxed text-[var(--bad)]">
                    انتهت صلاحية هذا الطلب (أكثر من 24 ساعة دون قرار) — لم يعد قابلاً للاعتماد أو الرفض، ويمكن للموظف إنشاء طلب جديد.
                  </div>
                ) : (
                  decideButtons(
                    () => decide(r.id, 'approved', r.type_label || 'الطلب'),
                    () => decide(r.id, 'rejected', r.type_label || 'الطلب'),
                    isDeciding
                  )
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* القائمة */}
      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 p-10 text-[13px] text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          جارٍ تحميل الإشعارات…
        </div>
      ) : isEmpty ? (
        <div className="m-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-10 text-center">
          <Bell className="mx-auto mb-3 h-10 w-10 text-[var(--text-muted)] opacity-50" aria-hidden="true" />
          <p className="text-sm text-[var(--text-muted)]">
            {filter === 'unread' ? 'لا توجد إشعارات غير مقروءة — ممتاز!' :
             filter === 'actionable' ? 'لا توجد طلبات بانتظار قرارك حالياً' :
             'لا توجد إشعارات بعد'}
          </p>
        </div>
      ) : visible.length > 0 ? (
        <div className="mx-3 mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)]">
          {visible.map((n) => {
            const isActionable = isNotificationActionable(n, pendingIds);
            const isDeciding = decidingId === n.id;
            return (
              <div key={n.id} className={`px-4 py-3.5 ${!n.read_at ? 'bg-[var(--accent)]/5' : ''}`}>
                <button
                  type="button"
                  onClick={() => void openItem(n)}
                  className="flex w-full items-start gap-3 text-right"
                >
                  <div className="mt-0.5 shrink-0">{kindIcon(n.kind)}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[15px] text-[var(--text-main)] ${!n.read_at ? 'font-bold' : ''}`}>{n.title}</span>
                      <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-muted)]">
                        {kindLabel(n.kind)}
                      </span>
                    </div>
                    {n.body && <div className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{n.body}</div>}
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                      <span>{timeAgo(n.created_at)}</span>
                      {n.instance_name && <span>• خط <bdi dir="ltr">{n.instance_name}</bdi></span>}
                    </div>
                  </div>
                  {!n.read_at && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />}
                </button>
                {isActionable && decideButtons(
                  () => handleDecideNotification(n, 'approved'),
                  () => handleDecideNotification(n, 'rejected'),
                  isDeciding
                )}
                {user?.role === 'super_admin' && isActionable && (
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    <span>بصفتك المدير الأعلى يمكنك الموافقة الفورية أو الرفض دون الرجوع لأحد</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </MobileScreen>
  );
}
