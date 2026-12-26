'use client';

/**
 * الشريط الجانبي — إعادة بناء WP2 (خطة التنفيذ v2، §5-WP2: G1–G5).
 *
 * شريط أيقونات 72px (رمز --rail-w) يتمدد بالتحويم إلى 264px
 * (--rail-w-open) طافياً فوق المحتوى دون دفعه (المحتوى ثابت الهامش)،
 * بتأخير فتح ~120ms وإغلاق ~250ms. على اللمس/الجوال يبقى درجاً يُفتح
 * بزر (MobileNav) كما كان. الترتيب العمودي: الشعار ← الأقسام ←
 * (حالة النظام وحارس المخاطر) ← فاصل ← الجرس ← الوضع الليلي ←
 * الحساب الموحّد بقائمة واحدة.
 *
 * G4: أُزيلت نقاط حالة الوحدات الخضراء النابضة نهائياً.
 * G5: الوضع الليلي والحساب صفّان منفصلان متعاقبان — لا جوار ولا تراكب.
 * G2: الجرس والإشعارات وحالة النظام وحارس المخاطر والحساب والخروج
 *     انتقلت كلها إلى هنا من الترويسة العريضة المحذوفة.
 * الحركة: حلقة الشعار + حلقة أفاتار المستخدم فقط (سقف §5-WP2)،
 * وتحترم prefers-reduced-motion وتتوقف عند إخفاء التبويب.
 *
 * FIX-OPS: قائمة الجرس تعرض أزرار «موافقة/رفض» عاملة على طلبات
 * الصلاحيات المعلّقة فعلاً (من /api/permission-requests) — قبل الإصلاح
 * كان النقر على الإشعار يعلّمه مقروءاً وينقل المدير إلى صفحة إشعارات
 * لا تعرف request_id، فتضيع إمكانية القرار نهائياً.
 *
 * NAV-FIX: (1) مساحة الشريط تُحسم بالمحلّل البياناتي في
 * lib/navigation/railSpace (ملكية المسار من قوائم الوحدات نفسها،
 * ولزوجة عند المسارات المشتركة) — لا قائمة بادئات يدوية بعد اليوم،
 * فلا يقفز الشريط بين المساحتين عند التنقّل من مساحة الإدارة.
 * (2) زر تثبيت/إلغاء تثبيت في ترويسة الشريط: التثبيت يُبقي الشريط
 * متمدداً ثابتاً ويحجز التخطيط عرضه (AppShell: lg:mr-rail-open)،
 * وبدونه يبقى سلوك WP2 الطافي حرفياً. الحالة في AppContext
 * (tripyou_rail_pinned) وتُستعاد عند التحميل.
 */
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  MessageSquare, Users, CheckSquare, Video, BarChart2, Send,
  Bell, UserCircle, LayoutDashboard, PhoneCall, Inbox,
  Users2, UserCheck, Shield, PenTool, Share2, Zap, Smile,
  FileSpreadsheet, History, Activity, Megaphone, Settings, BellRing, Sparkles,
  Search, Tags, Star, MessageSquareQuote, Palette,
  Sun, Moon, LogOut, CheckCheck, ChevronLeft,
  CheckCircle, XCircle, Loader2, Pin, PinOff
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ModuleContract } from '../../types';
import { fetchCompany } from '../../lib/hubDb';
import { moduleHref } from '../../lib/navigation/moduleHref';
import { useShell } from '../shell/ShellContext';
import { MODULE_ICONS, SectionIcon } from '../shell/sectionIcons';
import {
  SECTION_BY_KEY,
  sectionHref,
  sectionName,
  umbrellaHomeHref,
} from '../../lib/navigation/shell';
import { resolveRailSpace } from '../../lib/navigation/railSpace';
import { supabase } from '../../lib/supabase';

import { toast } from '../common/Toaster';
import { NotificationItem, kindIcon, timeAgo } from '../../lib/notificationsUi';
import { Menu } from '../overlay/Menu';
import { useOverlay } from '../overlay';
import { notify } from '../overlay/notify';
import {
  PendingRequest,
  decidePermissionRequest,
  fetchPendingRequests,
  isNotificationActionable,
  notificationRequestId,
  pendingIdSet,
} from '../../lib/notifications/pendingRequests';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}


export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, userModules, adminModules, accessibleModules, mode, toggleMode, logout, railPinned, setRailPinned } = useApp();
  const { perspective, umbrella, sectionKeys, guardNavigate, setPaletteOpen } = useShell();
  const { ask } = useOverlay();
  const [searchTerm, setSearchTerm] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // ─── تمدد الشريط بالتحويم (سطح المكتب فقط) ───
  const [expanded, setExpanded] = useState(false);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  // الهيكلية 1.3: التبويبان دائماً — «مساحة الموظف» وتبويب المظلة
  // باسمها حسب الدور (الإدارة والإشراف/الإشراف/الإعدادات). الموظف
  // لا يرى قسماً إدارياً في أيٍّ منهما: تبويبه الثاني إعداداته
  // الشخصية فقط، ولو مُنح صلاحيات تشغيلية.
  const canAccessAdmin = true;

  // التبويب النشط في القائمة الجانبية: مساحة الموظف أم لوحة الإدارة
  const [activeTab, setActiveTab] = useState<'user' | 'admin'>('user');

  // NAV-FIX: مزامنة التبويب مع المسار عبر المحلّل البياناتي — ملكية
  // المسار تُشتق من قوائم الوحدات الفعلية (لا قائمة بادئات يدوية)،
  // والمسار المشترك بين المساحتين (مثل /module/contacts) أو غير
  // المعروف يُبقي المساحة الحالية كما هي، فلا قفز صامت بين المساحات.
  // الحسم يعمل عند تغيّر المسار فعلياً فقط: تبديل المستخدم اليدوي
  // للتبويب لا تُلغيه إعادة إنشاء قوائم الوحدات بهويات جديدة.
  const lastPathRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    if (pathname === '/settings' || pathname.startsWith('/settings/')) {
      setActiveTab('admin');
      return;
    }
    setActiveTab((prev) =>
      resolveRailSpace(pathname, prev, canAccessAdmin, userModules, adminModules),
    );
  }, [pathname, canAccessAdmin, userModules, adminModules]);

  // Company branding dynamic state
  const [companyBranding, setCompanyBranding] = useState<{
    company_name: string;
    platform_title: string;
    logo_url: string | null;
  }>({
    company_name: '',
    platform_title: 'TripYou_ChatHUB',
    logo_url: null,
  });

  // Load dynamic branding
  useEffect(() => {
    function applyBranding(parsed: any) {
      setCompanyBranding({
        company_name: parsed.company_name || '',
        platform_title: parsed.platform_title || 'TripYou_ChatHUB',
        logo_url: parsed.logo_url || null,
      });
    }
    async function loadBranding() {
      // هوية الشركة مصدرها الوحيد hub.company_settings عبر fetchCompany
      // (توحيد الهوية 2026-11-24): لا مخزن محلياً موازياً بعد اليوم.
      try {
        const fresh = await fetchCompany();
        if (fresh) applyBranding(fresh);
      } catch (e) {}
    }
    loadBranding();
    window.addEventListener('branding-updated', loadBranding);
    return () => window.removeEventListener('branding-updated', loadBranding);
  }, []);

  // Preserve scroll position
  useEffect(() => {
    const savedPos = sessionStorage.getItem('sidebar_scroll_top');
    if (savedPos && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = parseInt(savedPos, 10);
    }
  }, [pathname]);

  const handleScroll = () => {
    if (scrollContainerRef.current) {
      sessionStorage.setItem('sidebar_scroll_top', scrollContainerRef.current.scrollTop.toString());
    }
  };

  // ─── الإشعارات (انتقلت من الترويسة المحذوفة — نفس المنطق حرفياً) ───
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bellPos, setBellPos] = useState<{ bottom: number; right: number }>({ bottom: 0, right: 80 });
  const staffId = user?.id || null;
  const notificationsRef = useRef(notificationsOpen);
  notificationsRef.current = notificationsOpen;

  const loadNotifications = useCallback(async () => {
    if (!staffId) return;
    try {
      const res = await fetch(`/api/notifications?staff_id=${encodeURIComponent(staffId)}`, { cache: 'no-store' });
      const data = await res.json();
      setNotifications(data.notifications || []);
      setUnreadCount(data.unread || 0);
    } catch { /* صامت */ }
  }, [staffId]);

  // ─── FIX-OPS: الطلبات المعلّقة الحقيقية (للمعتمِدين فقط — الخادم يقرر) ───
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);
  const [decidingRequestId, setDecidingRequestId] = useState<string | null>(null);
  const pendingIds = pendingIdSet(pendingRequests);

  const loadPending = useCallback(async () => {
    const rows = await fetchPendingRequests();
    // null = المستخدم ليس معتمِداً (403) أو خطأ — لا سطح قرار في الجرس
    setPendingRequests(rows ?? []);
  }, []);

  // تحميل أولي + تحديث دوري
  useEffect(() => {
    if (!staffId) return;
    loadNotifications();
    loadPending();
    const interval = setInterval(() => { loadNotifications(); loadPending(); }, 45000);
    return () => clearInterval(interval);
  }, [staffId, loadNotifications, loadPending]);

  // Realtime: إشعار جديد يصل فوراً (الجرس + توست)
  useEffect(() => {
    if (!staffId) return;
    const channel = supabase
      .channel('notifications-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          const n = payload.new as NotificationItem;
          if (!n || n.staff_id !== staffId) return;
          setNotifications((prev) => [n, ...prev].slice(0, 30));
          setUnreadCount((c) => c + 1);
          // طلب صلاحية جديد = طلب معلّق جديد محتمل — حدّث أزرار القرار
          if (n.kind === 'permission_request') loadPending();
          if (!notificationsRef.current) {
            toast({ title: n.title, body: n.body || undefined, kind: 'notification' });
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [staffId, loadPending]);

  const markRead = useCallback(async (id?: string) => {
    if (!staffId) return;
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staff_id: staffId, id, all: !id }),
      });
    } catch { /* صامت */ }
  }, [staffId]);

  const handleNotificationClick = async (n: NotificationItem) => {
    if (!n.read_at) {
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      await markRead(n.id);
    }
    setNotificationsOpen(false);
    if (n.link) router.push(n.link);
  };

  const handleMarkAll = async () => {
    setUnreadCount(0);
    setNotifications((prev) => prev.map((x) => ({ ...x, read_at: x.read_at || new Date().toISOString() })));
    await markRead();
  };

  // ═══ FIX-OPS: قرار موافقة/رفض من الجرس مباشرة ═══
  // الخادم (action=decide) يطبّق الأثر — إسناد المحادثة عند الموافقة على
  // طلب إسناد — ويُشعر الطالب بالنتيجة. التأكيد عبر ask() والإشعار عبر notify().
  const handleBellDecide = async (requestId: string, decision: 'approved' | 'rejected', label: string) => {
    const ok = await ask({
      title: decision === 'approved' ? `الموافقة على ${label}؟` : `رفض ${label}؟`,
      body: decision === 'approved'
        ? 'سيُفعَّل القرار فوراً لهذه المحادثة فقط، وسيصل الطالب إشعار بالنتيجة.'
        : 'سيصل الطالب إشعار بالرفض، ويبقى وضع المحادثة كما هو.',
      confirmLabel: decision === 'approved' ? 'موافقة' : 'رفض',
      danger: decision === 'rejected',
    });
    if (!ok) return;

    setDecidingRequestId(requestId);
    const result = await decidePermissionRequest(requestId, decision);
    setDecidingRequestId(null);

    if (result.ok) {
      notify({
        title: decision === 'approved' ? 'تمت الموافقة — أُشعر الموظف فوراً' : 'تم رفض الطلب — أُشعر الموظف',
        kind: decision === 'approved' ? 'success' : 'info',
      });
      setPendingRequests((prev) => prev.filter((r) => r.id !== requestId));
      if (decision === 'approved' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('hub:conversations-refresh'));
      }
      // الإشعار المرتبط بالطلب يُعلَّم مقروءاً محلياً كما في صفحة الإشعارات
      setNotifications((prev) =>
        prev.map((x) =>
          notificationRequestId(x) === requestId
            ? { ...x, read_at: x.read_at || new Date().toISOString() }
            : x
        )
      );
      loadPending();
    } else {
      notify({ title: result.error, kind: 'error' });
      loadPending();
    }
  };

  // ─── قائمة الحساب الموحّد ───
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountPos, setAccountPos] = useState<{ bottom: number; right: number }>({ bottom: 0, right: 80 });

  const popoverOpen = notificationsOpen || accountMenuOpen;

  // ─── منطق التمدد: فتح بعد ~120ms، إغلاق بعد ~250ms، ولا طيّ أثناء
  //     فتح قائمة منبثقة من الشريط (القوائم ثابتة الموضع بجانب أزرارها) ───
  const clearTimers = useCallback(() => {
    if (openTimerRef.current) { clearTimeout(openTimerRef.current); openTimerRef.current = null; }
    if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null; }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const handleMouseEnter = () => {
    // NAV-FIX: عند التثبيت لا رقصة فتح/إغلاق بالتحويم — الشريط ثابت متمدداً
    if (railPinned) return;
    if (typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches) return;
    if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null; }
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    openTimerRef.current = window.setTimeout(() => setExpanded(true), 120);
  };

  const handleMouseLeave = () => {
    if (railPinned) return;
    if (openTimerRef.current) { clearTimeout(openTimerRef.current); openTimerRef.current = null; }
    if (popoverOpen) return;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setExpanded(false), 250);
  };

  // NAV-FIX: تبديل التثبيت — إلغاء التثبيت يطوي الشريط حتمياً (لا يبقى
  // معلّقاً بحالة تحويم قديمة)، والتثبيت يلغي أي مؤقّتات طيّ عالقة.
  const toggleRailPin = () => {
    if (railPinned) {
      setRailPinned(false);
      setExpanded(false);
    } else {
      clearTimers();
      setRailPinned(true);
    }
  };

  const openNotifications = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setBellPos({ bottom: window.innerHeight - r.bottom, right: window.innerWidth - r.left + 8 });
    setAccountMenuOpen(false);
    if (!notificationsOpen) { loadNotifications(); loadPending(); }
    setNotificationsOpen(!notificationsOpen);
  };

  const openAccountMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAccountPos({ bottom: window.innerHeight - r.bottom, right: window.innerWidth - r.left + 8 });
    setNotificationsOpen(false);
    setAccountMenuOpen(!accountMenuOpen);
  };

  const filterModules = (list: ModuleContract[]) => {
    if (!searchTerm.trim()) return list;
    return list.filter((m) => m.title_ar.includes(searchTerm) || m.key.includes(searchTerm));
  };

  const filteredUserModules = filterModules(userModules);
  // أقسام المظلة الظاهرة للمنظور (مدير: بصلاحياته؛ مشرف: نطاقه؛
  // موظف: الشخصية فقط) بعناوين الكتالوج واسم المشرف إن اختلف.
  const umbrellaModules: ModuleContract[] = sectionKeys
    .map((key) => SECTION_BY_KEY[key])
    .filter(Boolean)
    .map((meta) => {
      const catalog = accessibleModules.find((m) => m.key === meta.key);
      return {
        key: meta.key,
        area: meta.area === 'personal' ? 'personal' : 'admin',
        title_ar: sectionName(meta, perspective, catalog?.title_ar),
        status: catalog?.status || 'live',
        required_permission: catalog?.required_permission ?? null,
        sort: catalog?.sort ?? 999,
      } as ModuleContract;
    });
  const filteredAdminModules = filterModules(umbrellaModules);

  // مسارات الوحدات من lib/navigation/moduleHref (مثبّتة بالاختبارات؛
  // «الإعدادات» تشير إلى مركز الإعدادات الموحّد /settings — المرحلة 11)
  const getModuleHref = (m: ModuleContract) =>
    SECTION_BY_KEY[m.key] && activeTab === 'admin'
      ? sectionHref(SECTION_BY_KEY[m.key])
      : moduleHref(m.key);

  const isModuleActive = (m: ModuleContract) => {
    const href = getModuleHref(m);
    if (href === '/inbox' && (pathname === '/inbox' || pathname === '/')) return true;
    return pathname === href;
  };

  // قائمة العناصر الحالية بحسب التبويب النشط
  const currentModules = activeTab === 'admin' ? filteredAdminModules : filteredUserModules;

  // NAV-FIX: الشريط مفتوح بصرياً عند التثبيت أو التمدد بالتحويم أو درج الجوال
  const railOpen = railPinned || expanded || mobileOpen;
  // النصوص ظاهرة عند فتح الشريط بأي من الحالات الثلاث
  const showLabels = railOpen;

  // FIX-INBOX-2: حلقة ألوان غوغل المتحركة (تصميم WP2) تحيط بصورة الشعار
  // نفسها — كانت محفوظة لفرع الأحرف الاحتياطي فقط، فلا تظهر أبداً متى
  // وُجد شعار شركة فعلي (وهي الحالة الحية دائماً).
  const logoMark = companyBranding.logo_url ? (
    <div className="w-10 h-10 rounded-2xl avatar-ring p-[2px] shrink-0 shadow-md">
      <div className="w-full h-full rounded-[14px] bg-[var(--card-elevated)] flex items-center justify-center p-1 overflow-hidden">
        <img src={companyBranding.logo_url} alt="" aria-hidden="true" className="w-full h-full object-contain" />
      </div>
    </div>
  ) : (
    <div className="w-10 h-10 rounded-2xl avatar-ring p-[2px] shrink-0 shadow-md">
      <div className="w-full h-full rounded-[14px] bg-[var(--card-bg)] flex items-center justify-center text-[var(--text-main)] font-black text-lg">
        {companyBranding.platform_title.slice(0, 2).toUpperCase()}
      </div>
    </div>
  );

  // جسم إشعار واحد (أيقونة + نصوص) — مشترك بين زر الإشعار العادي وبطاقة
  // الإشعار القابل للقرار في قائمة الجرس (FIX-OPS)
  const renderNotificationBody = (n: NotificationItem) => (
    <>
      <div className="mt-0.5 shrink-0">
        {kindIcon(n.kind)}
      </div>
      <div className="flex-1 min-w-0">
        <div className={`text-xs leading-relaxed ${!n.read_at ? 'font-bold text-[var(--text-main)]' : 'text-[var(--text-main)]'}`}>
          {n.title}
        </div>
        {n.body && (
          <div className="text-[11px] text-[var(--text-muted)] line-clamp-2 mt-0.5 leading-relaxed">{n.body}</div>
        )}
        <div className="text-[10px] text-[var(--text-muted)] mt-1">{timeAgo(n.created_at)}</div>
      </div>
      {!n.read_at && <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0 mt-1" />}
    </>
  );

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`fixed top-0 bottom-0 right-0 z-40 bg-[var(--card-bg)]/95 backdrop-blur-xl border-l border-[var(--border-subtle)] transition-all duration-300 flex flex-col w-[min(264px,86vw)] max-w-[86vw] lg:max-w-none ${
          railOpen ? 'lg:w-rail-open shadow-2xl' : 'lg:w-rail'
        } ${
          mobileOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header — الشعار (squircle بحلقة ألوان الثيم الدوّارة) */}
        <div className="h-16 border-b border-[var(--border-subtle)] px-3 flex items-center shrink-0 overflow-hidden">
          <Link href="/inbox" className="flex items-center gap-2.5 overflow-hidden" onClick={onCloseMobile}>
            {logoMark}
            {showLabels && (
              <div className="flex flex-col min-w-0">
                <span className="font-extrabold text-sm tracking-tight text-[var(--text-main)] truncate">
                  {companyBranding.platform_title}
                </span>
                <span className="text-[10px] text-purple-300/80 font-semibold truncate">
                  {companyBranding.company_name}
                </span>
              </div>
            )}
          </Link>
          {/* NAV-FIX: زر تثبيت/إلغاء تثبيت القائمة (سطح المكتب فقط —
              درج الجوال لا يتأثر). يظهر متى ظهرت التسميات؛ والمثبّت
              دائم الظهور لأن التثبيت نفسه يُبقي الشريط مفتوحاً. */}
          {showLabels && (
            <button
              type="button"
              data-rail-pin
              onClick={toggleRailPin}
              className="hidden lg:flex items-center justify-center w-11 h-11 min-h-[44px] min-w-[44px] rounded-2xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--card-elevated)] transition-colors shrink-0 ms-auto"
              title={railPinned ? 'إلغاء تثبيت القائمة' : 'تثبيت القائمة'}
              aria-label={railPinned ? 'إلغاء تثبيت القائمة' : 'تثبيت القائمة'}
              aria-pressed={railPinned}
            >
              {railPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* ════════════════════════════════════════════════════════
            تبويبان رئيسيان: مساحة الموظف / لوحة الإدارة والإشراف
            يظهر تبويب الإدارة فقط للمستخدمين المصرح لهم (Admin / Lead).
            عند الطيّ: زر أيقونة واحد يبدّل التبويب.
           ════════════════════════════════════════════════════════ */}
        {showLabels ? (
            <div className="p-3 pb-0">
              <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--card-elevated)]/80 rounded-2xl border border-[var(--border-subtle)] shadow-inner">
                <button
                  type="button"
                  onClick={() => setActiveTab('user')}
                  className={`py-2 px-2 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 ${
                    activeTab === 'user'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-950/40'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>مساحة الموظف</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className={`py-2 px-2 rounded-xl text-xs font-bold transition-all text-center flex items-center justify-center gap-1.5 ${
                    activeTab === 'admin'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-950/40'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-white/5'
                  }`}
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>{umbrella}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 pb-0 flex justify-center">
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'user' ? 'admin' : 'user')}
                className="w-11 h-11 rounded-2xl bg-[var(--card-elevated)]/80 border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors"
                title={activeTab === 'user' ? `التبديل إلى ${umbrella}` : 'التبديل إلى مساحة الموظف'}
                aria-label="تبديل قسم القائمة"
              >
                {activeTab === 'user' ? <LayoutDashboard className="w-4 h-4" /> : <Users className="w-4 h-4" />}
              </button>
            </div>
          )}

        {/* Quick Search — عند الطيّ زر أيقونة يمدّد الشريط ويركّز الحقل */}
        {showLabels ? (
          <div className="p-3 border-b border-[var(--border-subtle)]">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute right-3 top-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={activeTab === 'admin' ? `بحث في ${umbrella}...` : 'بحث في مساحة الموظف...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-2xl pr-9 pl-3 py-1.5 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-purple-500 transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="فتح لوحة الأوامر"
              className="mt-2 flex min-h-[36px] w-full items-center gap-2 rounded-2xl border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)]"
            >
              <Search className="w-3.5 h-3.5" aria-hidden />
              <span className="flex-1 text-start">لوحة الأوامر — قفز سريع</span>
              <kbd dir="ltr" className="rounded-md border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px]">⌘K</kbd>
            </button>
          </div>
        ) : (
          <div className="p-3 flex justify-center border-b border-[var(--border-subtle)]">
            <button
              type="button"
              aria-label="بحث في القائمة"
              title="بحث"
              onClick={() => {
                setExpanded(true);
                window.setTimeout(() => searchInputRef.current?.focus(), 300);
              }}
              className="w-11 h-11 rounded-2xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--card-elevated)] transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Section with Scroll Preservation */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 space-y-1"
        >
          {/* Header عنوان القسم الحالي عند الفتح */}
          {showLabels && (
            <div className="px-3 pb-2 text-[10px] font-bold text-[var(--text-muted)] tracking-wider uppercase lg:hidden">
              <span>{activeTab === 'admin' ? umbrella : 'مساحة الموظف'}</span>
            </div>
          )}

          <nav className="space-y-1">
            {activeTab === 'admin' && (
              <Link
                href={umbrellaHomeHref(perspective)}
                onClick={(e) => { e.preventDefault(); onCloseMobile(); void guardNavigate(umbrellaHomeHref(perspective)); }}
                className={`flex items-center px-3 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                  pathname === umbrellaHomeHref(perspective)
                    ? 'bg-purple-500/15 text-[var(--text-secondary)] border border-purple-500/30 shadow-sm'
                    : 'text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)] border border-transparent'
                } ${showLabels ? '' : 'justify-center px-2'}`}
                title={!showLabels ? `بيت ${umbrella}` : undefined}
              >
                <div className="flex items-center gap-3">
                  <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden />
                  {showLabels && <span>بيت {umbrella}</span>}
                </div>
              </Link>
            )}
            {currentModules.map((m) => {
              const IconComponent = MODULE_ICONS[m.key] || MessageSquare;
              const active = isModuleActive(m);

              return (
                <Link
                  key={m.key}
                  href={getModuleHref(m)}
                  onClick={(e) => { e.preventDefault(); onCloseMobile(); void guardNavigate(getModuleHref(m)); }}
                  className={`${m.key === 'notifications' ? 'lg:hidden ' : ''}flex items-center px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all ${
                    active
                      ? 'bg-purple-500/15 text-[var(--text-secondary)] border border-purple-500/30 font-bold shadow-sm'
                      : 'text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)] border border-transparent'
                  } ${showLabels ? '' : 'justify-center px-2'}`}
                  title={!showLabels ? m.title_ar : undefined}
                >
                  <div className="flex items-center gap-3">
                    {m.key === 'inboxes' ? (
                      <SectionIcon sectionKey="inboxes" className={`w-4 h-4 shrink-0 ${active ? 'text-purple-400' : 'text-[var(--text-muted)]'}`} />
                    ) : (
                      <IconComponent
                        className={`w-4 h-4 shrink-0 ${active ? 'text-purple-400' : 'text-[var(--text-muted)]'}`}
                      />
                    )}
                    {showLabels && <span>{m.title_ar}</span>}
                  </div>
                  {/* G4: لا نقاط حالة خضراء في القائمة — أُزيلت نهائياً */}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* ════════════════════════════════════════════════════════
            أسفل الشريط: الجرس، ثم الوضع الليلي، ثم الحساب الموحّد —
            صفوف منفصلة متعاقبة (لا تراكب بين الوضع الليلي والصورة — G5).
            رقاقات حالة النظام وحارس المخاطر (تسخين/ساعات هدوء) انتقلت
            إلى سطر حالة شريط المؤلّف في WP5 (G24) — موطنها النهائي.
           ════════════════════════════════════════════════════════ */}
        <div className="mt-auto shrink-0 border-t border-[var(--border-subtle)] bg-[var(--card-bg)]/60 p-3 space-y-1">
          <div className="space-y-1">
            {/* الجرس — الإشعارات */}
            <button
              type="button"
              data-rail-bell
              onClick={openNotifications}
              className={`w-full flex items-center gap-3 px-2 min-h-[44px] min-w-[44px] rounded-2xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--card-elevated)] transition-colors ${showLabels ? '' : 'justify-center'}`}
              title="الإشعارات"
              aria-label="الإشعارات"
            >
              <span className="relative shrink-0 flex items-center justify-center w-6 h-6">
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-lg">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </span>
              {showLabels && <span className="text-xs font-semibold">الإشعارات</span>}
              {/* FIX-OPS: شارة الطلبات المعلّقة بانتظار قرار المدير */}
              {showLabels && pendingRequests.length > 0 && (
                <span className="mr-auto min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center" title="طلبات بانتظار قرارك">
                  {pendingRequests.length}
                </span>
              )}
              {!showLabels && pendingRequests.length > 0 && (
                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" title="طلبات بانتظار قرارك" />
              )}
            </button>

            {/* الوضع الليلي — صف مستقل عن الحساب (G5) */}
            <button
              type="button"
              data-rail-mode
              onClick={toggleMode}
              className={`w-full flex items-center gap-3 px-2 min-h-[44px] min-w-[44px] rounded-2xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--card-elevated)] transition-colors ${showLabels ? '' : 'justify-center'}`}
              title={mode === 'dark' ? 'التحويل للوضع الفاتح' : 'التحويل للوضع الداكن'}
              aria-label="تبديل الوضع"
            >
              <span className="shrink-0 flex items-center justify-center w-6 h-6">
                {mode === 'dark' ? (
                  <Sun className="w-5 h-5 text-amber-400" />
                ) : (
                  <Moon className="w-5 h-5 text-[var(--text-secondary)]" />
                )}
              </span>
              {showLabels && (
                <span className="text-xs font-semibold">{mode === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}</span>
              )}
            </button>

            {/* الحساب الموحّد — قائمة واحدة (ملفي/الخروج) */}
            <button
              type="button"
              data-rail-account
              onClick={openAccountMenu}
              className={`w-full flex items-center gap-3 px-2 min-h-[44px] min-w-[44px] rounded-2xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--card-elevated)] transition-colors ${showLabels ? '' : 'justify-center'}`}
              title={user?.full_name || 'الحساب'}
              aria-label="الحساب"
            >
              <span className="w-9 h-9 rounded-full avatar-ring p-[2px] shrink-0 overflow-hidden">
                {user?.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={user.full_name || 'الحساب'}
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  <span className="w-full h-full rounded-full bg-[var(--card-elevated)] flex items-center justify-center text-[var(--text-main)] font-bold text-sm">
                    {(user?.full_name || 'م').trim().charAt(0) || 'م'}
                  </span>
                )}
              </span>
              {showLabels && (
                <>
                  <span className="flex-1 min-w-0 text-right">
                    <span className="block text-xs font-bold text-[var(--text-main)] truncate">
                      {user?.full_name || 'موظف'}
                    </span>
                    <span className="block text-[10px] text-[var(--text-muted)] truncate">
                      {user?.role_title_ar || user?.role || ''}
                    </span>
                  </span>
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* قائمة الإشعارات — تراكب Menu الموحّد بجانب الجرس (تُرسَم خارج
          <aside> حتى لا يحصرها backdrop-blur في موضع ثابت خاطئ) */}
      <Menu
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        ariaLabel="الإشعارات والتنبيهات"
        className="w-[min(20rem,calc(100vw-2rem))] sm:w-96"
        style={{ bottom: bellPos.bottom, right: bellPos.right }}
      >
        <div className="flex items-center justify-between px-2 py-2 border-b border-[var(--border-subtle)]">
          <span className="font-bold text-xs text-[var(--text-main)]">الإشعارات والتنبيهات</span>
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAll}
              className="flex items-center gap-1 text-[10px] text-purple-400 hover:text-purple-300 font-bold transition-colors"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              تعليم الكل كمقروء
            </button>
          )}
        </div>
        {/* FIX-OPS: مدخل مباشر إلى تبويب القرار بعدّاده الحقيقي */}
        {pendingRequests.length > 0 && (
          <Link
            href="/module/notifications?tab=actionable"
            onClick={() => setNotificationsOpen(false)}
            className="flex items-center justify-between px-3 py-2 bg-amber-400/10 border-b border-[var(--border-subtle)] text-[11px] font-bold text-amber-300 hover:bg-amber-400/15 transition-colors"
          >
            <span>طلبات بانتظار قرارك</span>
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
              {pendingRequests.length}
            </span>
          </Link>
        )}
        <div className="max-h-96 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--text-muted)]">
              لا توجد إشعارات بعد — ستصلك تنبيهات الرسائل الجديدة هنا فوراً
            </div>
          ) : (
            notifications.map((n) => {
              const reqId = notificationRequestId(n);
              const req = reqId ? pendingRequests.find((r) => r.id === reqId) : undefined;
              // قابل للقرار فقط إذا كان الطلب المرتبط ما زال معلّقاً فعلاً —
              // حالة قراءة الإشعار لا تُلغي القرار (FIX-OPS)
              if (!req || !isNotificationActionable(n, pendingIds)) {
                return (
                  <button
                    key={n.id}
                    onClick={() => handleNotificationClick(n)}
                    className={`w-full text-right flex items-start gap-2.5 px-3 py-3 border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--card-elevated)] transition-colors ${
                      !n.read_at ? 'bg-purple-500/5' : ''
                    }`}
                  >
                    {renderNotificationBody(n)}
                  </button>
                );
              }
              const isDeciding = decidingRequestId === req.id;
              return (
                <div
                  key={n.id}
                  className={`px-3 py-3 border-b border-[var(--border-subtle)] last:border-b-0 ${
                    !n.read_at ? 'bg-purple-500/5' : ''
                  }`}
                >
                  <button
                    onClick={() => handleNotificationClick(n)}
                    className="w-full text-right flex items-start gap-2.5 hover:opacity-80 transition-opacity"
                  >
                    {renderNotificationBody(n)}
                  </button>
                  <div className="flex items-center gap-2 mt-2 mr-7">
                    <button
                      type="button"
                      disabled={isDeciding}
                      onClick={() => handleBellDecide(req.id, 'approved', req.type_label || 'الطلب')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isDeciding ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
                      موافقة
                    </button>
                    <button
                      type="button"
                      disabled={isDeciding}
                      onClick={() => handleBellDecide(req.id, 'rejected', req.type_label || 'الطلب')}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/40 border border-rose-500/40 text-rose-300 text-xs font-bold transition-colors disabled:opacity-60"
                    >
                      {isDeciding ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
                      رفض
                    </button>
                    <span className="text-[10px] text-[var(--text-muted)]">بانتظار قرارك</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
        <Link
          href="/module/notifications"
          onClick={() => setNotificationsOpen(false)}
          className="flex items-center justify-center text-[11px] font-bold text-purple-400 hover:text-purple-300 py-2.5 border-t border-[var(--border-subtle)] transition-colors"
        >
          عرض كل الإشعارات
        </Link>
      </Menu>

      {/* قائمة الحساب الموحّد */}
      <Menu
        open={accountMenuOpen}
        onClose={() => setAccountMenuOpen(false)}
        ariaLabel="قائمة الحساب"
        className="w-60"
        style={{ bottom: accountPos.bottom, right: accountPos.right }}
      >
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] mb-1">
          <div className="text-xs font-bold text-[var(--text-main)] truncate">{user?.full_name || 'موظف'}</div>
          <div className="text-[10px] text-[var(--text-muted)] truncate">
            {user?.role_title_ar || user?.role || ''}
          </div>
        </div>
        <Link
          href="/profile"
          onClick={() => setAccountMenuOpen(false)}
          className="flex items-center gap-2.5 px-3 min-h-[44px] rounded-xl hover:bg-[var(--card-elevated)] text-xs font-semibold text-[var(--text-main)] transition-colors"
        >
          <UserCircle className="w-4 h-4 text-[var(--text-muted)]" />
          ملفي
        </Link>
        <button
          type="button"
          onClick={() => {
            setAccountMenuOpen(false);
            logout();
          }}
          className="w-full flex items-center gap-2.5 px-3 min-h-[44px] rounded-xl hover:bg-[var(--card-elevated)] text-xs font-semibold text-rose-400 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          تسجيل الخروج
        </button>
      </Menu>
    </>
  );
}
