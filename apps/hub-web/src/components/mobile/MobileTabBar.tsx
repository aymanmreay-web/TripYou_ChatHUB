'use client';

/**
 * شريط تبويبات الجوال (PWA-1 / FOUNDATIONS §3) — يحل محل MobileNav.
 *
 * خمس وجهات: المحادثات (شارة غير المقروء عدداً صغيراً بلون التمييز —
 * لا دائرة خضراء)، المهام، جهات الاتصال، الإشعارات (نقطة عند وجود
 * غير مقروء/معلّقات)، و«المزيد» ورقة سفلية لا درجاً جانبياً: ملفي،
 * المفضلة، الحملات، الردود الجاهزة، الاجتماعات، تقاريري + قسم الإدارة
 * كاملاً حسب الصلاحية (نفس بوابة الشريط الجانبي) + الإعدادات +
 * تثبيت التطبيق + تسجيل الخروج.
 *
 * الارتفاع 52px + منطقة الأمان (تصميم W-01 حرفياً)، الأيقونة 23px
 * والعنوان 10.5px/600، وخلفية صلبة معتمة بالكامل (قاعدة المالك
 * 2026-11-24: لا قوائم/أشرطة شفافة على الجوال). هدف اللمس ≥48px
 * عرضاً لكل تبويب. الشريط يختفي داخل شاشة المحادثة
 * (يحلّ المؤلّف محله) ويعود عند الرجوع — عبر سياق هيكل الجوال.
 */
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  MessageCircle, ListChecks, Users, Bell, CircleUserRound, LayoutGrid, Star, Send,
  MessageSquareQuote, Video, BarChart2, UserCircle, LayoutDashboard,
  PhoneCall, Inbox, Tags, Users2, UserCheck, Shield, PenTool,
  Share2, FileSpreadsheet, History, Activity, Megaphone, Zap, Smile, Moon, BellRing, Sparkles,
  Palette, Settings, LogOut, Download, Check, Share, PlusSquare,
  type LucideIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useOverlay } from '../overlay/OverlayProvider';
import { Avatar } from '../ui';
import { AR } from '../../lib/i18n/ar';
import { moduleHref } from '../../lib/navigation/moduleHref';
import { useShell } from '../shell/ShellContext';
import { umbrellaHomeHref } from '../../lib/navigation/shell';
import {
  MOBILE_TABS, activeTabForPath, formatTabBadge, type MobileTabKey,
} from '../../lib/pwa/tabs';
import {
  getInstallServerSnapshot, getInstallSnapshot, promptInstall,
  resolveInstallUiState, subscribeInstall,
} from '../../lib/pwa/install';
import { useMobileShell } from './MobileShellContext';
import { MobileSheet } from './MobileSheet';

const TAB_ICONS: Record<MobileTabKey, LucideIcon> = {
  chats: MessageCircle,
  tasks: ListChecks,
  contacts: Users,
  notifications: Bell,
  more: CircleUserRound,
};

const TAB_LABELS: Record<MobileTabKey, string> = {
  chats: AR.mobile.tabs.chats,
  tasks: AR.mobile.tabs.tasks,
  contacts: AR.mobile.tabs.contacts,
  notifications: AR.mobile.tabs.notifications,
  more: AR.mobile.tabs.more,
};

/** أيقونات الوحدات — نفس خريطة الشريط الجانبي */
const MODULE_ICONS: Record<string, LucideIcon> = {
  inbox: MessageCircle,
  contacts: Users,
  favorites: Star,
  tasks: ListChecks,
  meetings: Video,
  my_reports: BarChart2,
  campaigns: Send,
  canned: MessageSquareQuote,
  notifications: Bell,
  profile: UserCircle,
  admin_dashboard: LayoutDashboard,
  inboxes: Inbox,
  channels: Share2,
  campaigns_admin: Megaphone,
  automations: Zap,
  labels: Tags,
  groups_admin: Users2,
  signatures: PenTool,
  staff: UserCheck,
  roles: Shield,
  csat: Smile,
  reports: FileSpreadsheet,
  audit: History,
  health: Activity,
  system: Settings,
  myspace: Sparkles,
  myappearance: Palette,
  myquiet: Moon,
  mynotifs: BellRing,
  lines: PhoneCall,
  signature: PenTool,
  appearance: Palette,
};

/** وحدات تظهر كأقسام مستقلة في التبويبات — لا تُكرَّر في شبكة «المزيد» */
const TAB_MODULE_KEYS = new Set(['inbox', 'tasks', 'contacts', 'profile']);

export function MobileTabBar() {
  const pathname = usePathname() || '/';
  const { user, userModules, logout } = useApp();
  const { perspective, umbrella, guardNavigate } = useShell();
  const { ask } = useOverlay();
  const shell = useMobileShell();
  const [moreOpen, setMoreOpen] = useState(false);
  const [notifUnread, setNotifUnread] = useState(0);
  const install = useSyncExternalStore(
    subscribeInstall,
    getInstallSnapshot,
    getInstallServerSnapshot
  );

  const activeTab = activeTabForPath(pathname);

  // نقطة الإشعارات: نفس مصدر جرس الشريط الجانبي (/api/notifications)
  const loadNotifUnread = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetch(`/api/notifications?staff_id=${encodeURIComponent(user.id)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      setNotifUnread(data.unread || 0);
    } catch { /* صامت — النقطة تحسينية */ }
  }, [user?.id]);

  useEffect(() => {
    loadNotifUnread();
    const t = setInterval(loadNotifUnread, 60_000);
    return () => clearInterval(t);
  }, [loadNotifUnread]);

  const moreModules = useMemo(
    () => userModules.filter((m) => !TAB_MODULE_KEYS.has(m.key) && m.key !== 'inbox'),
    [userModules]
  );

  const installUi = resolveInstallUiState({
    standalone: install.standalone,
    hasDeferredPrompt: Boolean(install.deferredPrompt),
    platform: install.platform,
  });

  const handleLogout = async () => {
    const res = await ask({
      title: AR.mobile.more.logoutConfirmTitle,
      body: AR.mobile.more.logoutConfirmBody,
      confirmLabel: AR.mobile.more.logout,
      danger: true,
    });
    if (res.confirmed) {
      setMoreOpen(false);
      await logout();
    }
  };

  const chatsBadge = formatTabBadge(shell.chatsUnreadTotal);

  return (
    <>
      {!shell.inConversation && !shell.bulkBarActive && (
        <nav
          aria-label="التنقل الرئيسي"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--card-bg)] lg:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          dir="rtl"
        >
          <div className="flex h-[56px] items-stretch">
            {MOBILE_TABS.map((tab) => {
              const Icon = TAB_ICONS[tab.key];
              const isActive = activeTab === tab.key;
              const content = (
                <>
                  <span className="relative">
                    <Icon
                      className={`h-[23px] w-[23px] ${isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}
                      aria-hidden="true"
                    />
                    {tab.key === 'chats' && chatsBadge && (
                      <span className="absolute -top-1.5 end-[-10px] flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold tabular-nums text-white">
                        {chatsBadge}
                      </span>
                    )}
                    {tab.key === 'notifications' && notifUnread > 0 && (
                      <span
                        className="absolute -top-[3px] start-[calc(50%+1px)] h-2 w-2 rounded-full bg-[var(--accent)]"
                        role="img"
                        aria-label="توجد إشعارات غير مقروءة"
                      />
                    )}
                  </span>
                  <span
                    className={`text-[11px] font-bold leading-none ${
                      isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {TAB_LABELS[tab.key]}
                  </span>
                </>
              );
              const cls = 'mx-1 my-1.5 flex min-w-[48px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl py-1'
                + (isActive ? ' bg-[var(--accent-soft)]' : '');
              if (tab.key === 'more') {
                return (
                  <button
                    key={tab.key}
                    type="button"
                    className={cls}
                    onClick={() => setMoreOpen(true)}
                    aria-haspopup="dialog"
                  >
                    {content}
                  </button>
                );
              }
              return (
                <Link
                  key={tab.key}
                  href={tab.href || '/'}
                  className={cls}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {content}
                </Link>
              );
            })}
          </div>
        </nav>
      )}

      <MobileSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={AR.mobile.more.title}
        variant="tall"
        ariaLabel={AR.mobile.more.title}
      >
        <div className="px-4 pb-6" dir="rtl">
          {/* ملفي */}
          <Link
            href="/profile"
            onClick={() => setMoreOpen(false)}
            className="mb-4 flex min-h-[56px] items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2"
          >
            <Avatar name={user?.full_name || ''} seed={user?.id || ''} size={44} src={user?.avatar_url} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-[var(--text-main)]">
                {user?.full_name || ''}
              </span>
              <span className="block truncate text-xs text-[var(--text-muted)]">
                {user?.role_title_ar || AR.mobile.more.profile}
              </span>
            </span>
          </Link>

          {/* شبكة الوحدات المتاحة للمستخدم */}
          <div className="grid grid-cols-3 gap-2">
            {moreModules.map((m) => {
              const Icon = MODULE_ICONS[m.key] || LayoutGrid;
              const href = moduleHref(m.key);
              return (
                <Link
                  key={m.key}
                  href={href}
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-1 py-2 text-center"
                >
                  <Icon className="h-6 w-6 text-[var(--accent)]" aria-hidden="true" />
                  <span className="text-[11px] font-medium leading-tight text-[var(--text-main)]">
                    {m.title_ar}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* الهيكلية 1.3: تبويب المظلة باسمه حسب الدور — ورقة «المزيد»
              تحمل مساحة الموظف، والمظلة تُفتح بيتاً بمجموعاتها ثم
              تغوص أقسامها بشاشاتها (لا شبكة أقسام مكررة هنا، ولا
              عناصر شريط سفلي مكررة). الموظف: «الإعدادات» الشخصية فقط. */}
          <button
            type="button"
            onClick={() => { setMoreOpen(false); void guardNavigate(umbrellaHomeHref(perspective)); }}
            className="mb-4 mt-5 flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-start"
          >
            <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              {perspective === 'employee'
                ? <Settings className="h-[22px] w-[22px]" aria-hidden="true" />
                : <LayoutDashboard className="h-[22px] w-[22px]" aria-hidden="true" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-[var(--text-main)]">{umbrella}</span>
              <span className="block truncate text-xs text-[var(--text-muted)]">
                {perspective === 'employee'
                  ? 'إعداداتك الشخصية فقط'
                  : perspective === 'supervisor'
                    ? 'نطاق إشرافك: صندوقك وفريقك وطلباتك'
                    : 'كل أقسام الإدارة في مظلة واحدة'}
              </span>
            </span>
          </button>

          <div className="flex flex-col divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)]">
            {installUi === 'prompt' && (
              <button
                type="button"
                onClick={async () => {
                  const outcome = await promptInstall();
                  if (outcome === 'accepted') setMoreOpen(false);
                }}
                className="flex min-h-[52px] items-center gap-3 px-4 text-right text-[15px] font-medium text-[var(--text-main)]"
              >
                <Download className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
                {AR.mobile.more.install}
              </button>
            )}
            {installUi === 'installed' && (
              <div className="flex min-h-[52px] items-center gap-3 px-4 text-[15px] font-medium text-[var(--text-muted)]">
                <Check className="h-5 w-5 text-[var(--ok)]" aria-hidden="true" />
                {AR.mobile.more.installed}
              </div>
            )}
            {installUi === 'ios-instructions' && (
              <div className="px-4 py-3">
                <div className="flex items-center gap-3 text-[15px] font-semibold text-[var(--text-main)]">
                  <Share className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
                  {AR.mobile.more.installIosTitle}
                </div>
                <ol className="mt-2 flex list-none flex-col gap-1.5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                  <li className="flex items-center gap-2">
                    <Share className="h-4 w-4 shrink-0" aria-hidden="true" /> {AR.mobile.more.installIosStep1}
                  </li>
                  <li className="flex items-center gap-2">
                    <PlusSquare className="h-4 w-4 shrink-0" aria-hidden="true" /> {AR.mobile.more.installIosStep2}
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" /> {AR.mobile.more.installIosStep3}
                  </li>
                </ol>
              </div>
            )}
            {installUi === 'chrome-instructions' && (
              <div className="flex min-h-[52px] items-center gap-3 px-4 text-[13.5px] text-[var(--text-muted)]">
                <Download className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                {AR.mobile.more.installChromeHint}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="flex min-h-[52px] items-center gap-3 px-4 text-right text-[15px] font-medium text-[var(--bad)]"
            >
              <LogOut className="h-5 w-5" aria-hidden="true" />
              {AR.mobile.more.logout}
            </button>
          </div>
        </div>
      </MobileSheet>
    </>
  );
}
