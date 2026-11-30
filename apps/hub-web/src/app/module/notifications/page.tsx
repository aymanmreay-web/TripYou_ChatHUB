'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, RefreshCw, ShieldCheck, ShieldAlert, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileNotifications } from '../../../components/mobile/MobileNotifications';
import { useApp } from '../../../context/AppContext';
import { supabase } from '../../../lib/supabase';
import { NotificationItem, kindIcon, kindLabel, timeAgo } from '../../../lib/notificationsUi';
import { useOverlay } from '../../../components/overlay';
import { notify } from '../../../components/overlay/notify';
import {
  PendingRequest,
  countPendingRequests,
  decidePermissionRequest,
  fetchPendingRequests,
  isNotificationActionable,
  isRequestExpired,
  notificationRequestId,
  pendingIdSet,
} from '../../../lib/notifications/pendingRequests';

/**
 * FIX-OPS: مصدر الحقيقة للقرارات هو hub.line_send_requests عبر
 * /api/permission-requests — لا حالة قراءة الإشعارات. قبل الإصلاح كانت
 * الأزرار وعدّاد تبويب «طلبات بانتظار قرارك» مشروطين بـ read_at، فكان
 * مجرد فتح الإشعار (أو «تعليم الكل كمقروء») يُخفي القرار إلى الأبد
 * والطلب ما زال معلّقاً، وكان العدّاد يخرج (0) والطلبات قائمة.
 */

function NotificationsPageContent() {
  const { user } = useApp();
  const { ask } = useOverlay();
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<'all' | 'unread' | 'actionable'>('all');
  const [loading, setLoading] = useState(true);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const staffId = user?.id || null;

  // ─── FIX-OPS: الطلبات المعلّقة الحقيقية من الخادم ───
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  // null = لم تُعرف بعد (قبل أول جلب) — عندها نعتمد التخمين القديم لعرض التبويب فقط
  const [isApprover, setIsApprover] = useState<boolean | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);

  // هل المستخدم الحالي مشرف أو مدير (تخمين عرض أولي — الخادم هو الحَكَم الفعلي)
  const canDecide = user?.role === 'super_admin' || user?.role === 'sales_lead' ||
    user?.role === 'manager' || user?.role === 'admin';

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

  // جلب الطلبات المعلّقة: نجاح الجلب (200) يعني أن المستخدم معتمِد فعلاً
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

  // رابط عميق من الجرس: ?request_id=... (&chat=...) أو ?tab=actionable
  // ينقل المدير مباشرة إلى تبويب القرار ويُبرز الطلب المطلوب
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

  // تركيز بطاقة الطلب المُبرز عند ظهورها (بلا تمرير برمجي محظور في الحراس)
  useEffect(() => {
    if (highlightId && highlightRef.current) {
      highlightRef.current.focus({ preventScroll: false });
    }
  }, [highlightId, pendingRequests]);

  // Realtime: إشعار جديد يظهر فوراً في القائمة
  useEffect(() => {
    if (!staffId) return;
    const channel = supabase
      .channel('notifications-page-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          const n = payload.new as NotificationItem;
          if (!n || n.staff_id !== staffId) return;
          setItems((prev) => [n, ...prev].slice(0, 80));
          setUnread((c) => c + 1);
          // إشعار طلب جديد قد يعني طلباً معلّقاً جديداً — حدّث قائمة القرار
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

  // ═══ قرار الموافقة أو الرفض — عبر /api/permission-requests (action=decide) ═══
  // الخادم يطبّق الأثر (إسناد المحادثة عند الموافقة على طلب إسناد) ويُشعر الطالب.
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
      // إزالة متفائلة ثم تحديث موثوق من الخادم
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

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
      <div className="space-y-6 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
      {/* الرأس */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-main)] flex items-center gap-2">
            <Bell className="w-5 h-5 text-purple-400" />
            الإشعارات
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            كل تنبيهات الرسائل والإسناد والحملات في مكان واحد — فورية عبر الاتصال الحي
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { load(); loadPending(); }}
            className="p-2 rounded-xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors"
            title="تحديث"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {unread > 0 && (
            <button
              onClick={() => markRead()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-600/20 border border-purple-500/40 text-purple-300 hover:bg-purple-600/30 text-xs font-bold transition-colors"
            >
              <CheckCheck className="w-4 h-4" />
              تعليم الكل كمقروء ({unread})
            </button>
          )}
        </div>
      </div>

      {/* الفلاتر — عدّاد «بانتظار قرارك» من الطلبات المعلّقة الحقيقية (FIX-OPS) */}
      <div className="flex gap-2 flex-wrap">
        {([
          ['all', `الكل (${items.length})`],
          ['unread', `غير المقروء (${unread})`],
          ...(showActionableTab ? [['actionable', `طلبات بانتظار قرارك (${countPendingRequests(pendingRequests)})`]] : []),
        ] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              filter === key
                ? 'bg-purple-600 text-white shadow-lg'
                : 'bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* بطاقات الطلبات المعلّقة — تظهر في تبويب القرار من سجل الطلبات نفسه،
          فلا تختفي بقراءة الإشعارات ولا بسقف جلبها */}
      {showPendingCards && pendingRequests.length > 0 && (
        <div className="rounded-2xl bg-[var(--card-bg)] border border-amber-400/40 overflow-hidden divide-y divide-[var(--border-subtle)]">
          {pendingRequests.map((r) => {
            const isDeciding = decidingRequestId === r.id;
            const isHighlighted = highlightId === r.id;
            const isExpired = isRequestExpired(r);
            return (
              <div
                key={r.id}
                ref={isHighlighted ? highlightRef : undefined}
                tabIndex={isHighlighted ? -1 : undefined}
                className={`flex flex-col gap-2 px-4 py-3.5 outline-none ${isHighlighted ? 'bg-amber-400/10 ring-2 ring-inset ring-amber-400/60' : ''}`}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 shrink-0"><ShieldAlert className="w-4 h-4 text-amber-400" /></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-[var(--text-main)]">{r.type_label || r.type}</span>
                      {r.escalated && !isExpired && (
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-rose-600/20 border border-rose-500/40 text-rose-300">مصعّد</span>
                      )}
                      {isExpired ? (
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-rose-600/20 border border-rose-500/40 text-rose-300">منتهي</span>
                      ) : (
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                          بانتظار قرارك
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                      {r.staff_name || 'موظف'} — {r.chat_name || r.chat_jid || 'محادثة'}
                      {r.line_title ? ` • ${r.line_title}` : ''}
                      {r.inbox_name ? ` • ${r.inbox_name}` : ''}
                    </div>
                    {r.type === 'transfer' && (
                      <div className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                        نقل الإسناد: من {r.assignee_name || 'غير مسند حالياً'} ← إلى {r.target_name || 'زميل'}
                      </div>
                    )}
                    {r.reason && <div className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">السبب: {r.reason}</div>}
                    <div className="text-[10px] text-[var(--text-muted)] mt-1.5">{timeAgo(r.created_at)}</div>
                  </div>
                </div>
                {isExpired ? (
                  <div className="text-[11px] text-rose-300 mt-1 mr-7">
                    انتهت صلاحية هذا الطلب (أكثر من 24 ساعة دون قرار) — لم يعد قابلاً للاعتماد أو الرفض، ويمكن للموظف إنشاء طلب جديد.
                  </div>
                ) : (
                <div className="flex items-center gap-2 mt-1 mr-7">
                  <button
                    disabled={isDeciding}
                    onClick={() => decide(r.id, 'approved', r.type_label || 'الطلب')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors disabled:opacity-60"
                  >
                    {isDeciding ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
                    موافقة
                  </button>
                  <button
                    disabled={isDeciding}
                    onClick={() => decide(r.id, 'rejected', r.type_label || 'الطلب')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/40 border border-rose-500/40 text-rose-300 text-xs font-bold transition-colors disabled:opacity-60"
                  >
                    {isDeciding ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
                    رفض
                  </button>
                  <span className="text-[10px] text-n-500 mr-1">— بانتظار قرارك</span>
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* القائمة */}
      {isEmpty ? (
        <div className="p-10 rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-center">
          <Bell className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3 opacity-50" />
          <p className="text-sm text-[var(--text-muted)]">
            {filter === 'unread' ? 'لا توجد إشعارات غير مقروءة — ممتاز!' :
             filter === 'actionable' ? 'لا توجد طلبات بانتظار قرارك حالياً' :
             'لا توجد إشعارات بعد'}
          </p>
        </div>
      ) : visible.length > 0 ? (
        <div className="rounded-2xl bg-[var(--card-bg)] border border-[var(--border-subtle)] overflow-hidden divide-y divide-[var(--border-subtle)]">
          {visible.map((n) => {
            const isActionable = isNotificationActionable(n, pendingIds);
            const isDeciding = decidingId === n.id;

            return (
              <div
                key={n.id}
                className={`flex flex-col gap-2 px-4 py-3.5 transition-colors ${
                  !n.read_at ? 'bg-purple-500/5' : ''
                } ${isActionable ? 'border-r-2 border-amber-400/60' : ''}`}
              >
                {/* صف الإشعار الرئيسي */}
                <button
                  onClick={() => openItem(n)}
                  className="w-full text-right flex items-start gap-3 hover:opacity-80 transition-opacity"
                >
                  <div className="mt-0.5 shrink-0">{kindIcon(n.kind)}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-sm ${!n.read_at ? 'font-bold' : ''} text-[var(--text-main)]`}>{n.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-lg bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                        {kindLabel(n.kind)}
                      </span>
                    </div>
                    {n.body && <div className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">{n.body}</div>}
                    <div className="text-[10px] text-[var(--text-muted)] mt-1.5 flex items-center gap-2">
                      <span>{timeAgo(n.created_at)}</span>
                      {n.instance_name && <span>• خط <bdi dir="ltr">{n.instance_name}</bdi></span>}
                    </div>
                  </div>
                  {!n.read_at && <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0 mt-1.5" />}
                </button>

                {/* ════════════════════════════════
                    أزرار القرار — تظهر ما دام الطلب معلّقاً فعلاً في
                    hub.line_send_requests، ولو كان الإشعار مقروءاً (FIX-OPS)
                    ════════════════════════════════ */}
                {isActionable && (
                  <div className="flex items-center gap-2 mt-1 mr-7">
                    <button
                      disabled={isDeciding}
                      onClick={() => handleDecideNotification(n, 'approved')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isDeciding ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
                      موافقة
                    </button>
                    <button
                      disabled={isDeciding}
                      onClick={() => handleDecideNotification(n, 'rejected')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/40 border border-rose-500/40 text-rose-300 text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isDeciding ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
                      رفض
                    </button>
                    <span className="text-[10px] text-n-500 mr-1">— بانتظار قرارك</span>
                  </div>
                )}

                {/* ملاحظة خاصة: super_admin يرى أن يتخذ القرار فوراً لنفسه */}
                {user?.role === 'super_admin' && isActionable && (
                  <div className="mr-7 text-[10px] text-purple-300/60 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>بصفتك المدير الأعلى يمكنك الموافقة الفورية أو الرفض دون الرجوع لأحد</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
      </div>
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <AppShell>
      <PhoneSwitch mobile={<MobileNotifications />} desktop={<NotificationsPageContent />} />
    </AppShell>
  );
}
