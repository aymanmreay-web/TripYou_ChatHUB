'use client';

/**
 * PWA-3 — مشهد معاينة نوافذ الأعمال والإدارة: مكوّنات الإنتاج نفسها
 * (إعدادات الجوال + محتويات صفحات الإدارة الملفوفة + الاجتماعات +
 * التقارير) فوق مُعترض fetch يقدّم JSON ثابتاً لمسارات واجهاتها
 * الحقيقية — للتحقق بالنقر ومصفوفة الشاشات. PREVIEW_FIXTURES=1 فقط.
 * (الأسطح المعتمدة على Supabase مباشرة كقوائم hubDb تظهر بحالاتها
 * الفارغة/الخطأ داخل المشهد — تُتحقق حياً بعد النشر بلا جلسة هنا.)
 */
import React, { useEffect, useState } from 'react';
import { OverlayProvider } from '../../../components/overlay/OverlayProvider';
import { MobileShellProvider } from '../../../components/mobile/MobileShellContext';
import { MobileTabBar } from '../../../components/mobile/MobileTabBar';
import { MobileSettings } from '../../../components/mobile/MobileSettings';
import { MobileMeetings } from '../../../components/mobile/MobileMeetings';
import { MobileReports } from '../../../components/mobile/MobileReports';
import { VoiceOfficeProvider } from '../../../components/voice/VoiceOfficeContext';
import AdminDashboardPage from '../../admin_dashboard/page';
import CampaignsPage from '../../module/campaigns/page';
import CampaignsAdminPage from '../../module/campaigns_admin/page';
import InboxesPage from '../../module/inboxes/page';
import LabelsPage from '../../module/labels/page';
import GroupsAdminPage from '../../module/groups_admin/page';
import StaffPage from '../../module/staff/page';
import RolesPage from '../../module/roles/page';

const now = Date.now();

const FIXTURE_KPIS = {
  generated_at: new Date(now).toISOString(),
  totals: {
    conversations_24h: 132, msgs_in_24h: 486, msgs_out_24h: 452,
    escalated: 3, resolved_24h: 41, auto_replies_24h: 18,
  },
  lines: [
    { instance_name: 'Master', title_ar: 'الرئيسي', status: 'connected', sent_today: 210, daily_cap: 500 },
    { instance_name: 'Sells_2', title_ar: 'المبيعات 2', status: 'connected', sent_today: 130, daily_cap: 300 },
  ],
  daily: Array.from({ length: 14 }, (_, i) => ({
    day: `2026-11-${10 + i}`,
    msgs_in: 300 + i * 9,
    msgs_out: 280 + i * 7,
  })),
};

const FIXTURE_CAMPAIGNS = [
  {
    id: 'cmp-1', name: 'عروض موسم الشتاء', status: 'running', mode: 'classic',
    created_at: new Date(now - 86_400_000).toISOString(),
    stats: { total: 240, sent: 180, failed: 4, pending: 56 },
  },
  {
    id: 'cmp-2', name: 'تذكير بالحجوزات المعلقة', status: 'draft', mode: 'classic',
    created_at: new Date(now - 172_800_000).toISOString(),
    stats: { total: 0, sent: 0, failed: 0, pending: 0 },
  },
];

const FIXTURE_CATALOG = {
  max_scope: 'all',
  families: [
    { key: 'conversations', title: 'المحادثات' },
    { key: 'performance', title: 'الأداء' },
  ],
  lines: [{ id: 'line-1', title: 'المبيعات 2' }],
  staff: [{ id: 'staff-1', name: 'أحمد' }],
  reports: [
    {
      key: 'conversations_volume', code: 'أ-1', family: 'conversations', title: 'حجم المحادثات',
      formula: 'عدد المحادثات المفتوحة في الفترة', kind: 'table', ranged: true,
      filters: [], mine: true, gap: null, defaultScope: null,
    },
    {
      key: 'first_response', code: 'ب-1', family: 'performance', title: 'زمن أول رد',
      formula: 'متوسط دقائق أول رد', kind: 'table', ranged: true,
      filters: [], mine: true, gap: null, defaultScope: null,
    },
  ],
};

const FIXTURE_REPORT_RESULT = {
  code: 'أ-1', title: 'حجم المحادثات', familyTitle: 'المحادثات',
  rangeLabel: 'آخر 30 يوماً', generatedAt: new Date(now).toISOString(), timezone: 'Asia/Damascus',
  kpis: [{ label: 'الإجمالي', value: '132' }],
  series: [], heatmap: null,
  columns: [
    { key: 'day', label: 'اليوم' },
    { key: 'count', label: 'المحادثات' },
  ],
  rows: [
    { day: 'الأحد', count: 42 },
    { day: 'الاثنين', count: 51 },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installStage3Fetch() {
  const original = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const path = url.startsWith('http') ? new URL(url).pathname + new URL(url).search : url;
    if (path.startsWith('/api/admin/kpis')) return json(FIXTURE_KPIS);
    if (path.startsWith('/api/permission-requests')) return json({ requests: [] });
    if (path.startsWith('/api/campaigns/suppressions')) return json({ data: [] });
    if (path.startsWith('/api/campaigns/meta')) return json({ data: [] });
    if (path.startsWith('/api/campaigns/audiences')) return json({ data: [] });
    if (path === '/api/campaigns' || path.startsWith('/api/campaigns?')) {
      if (method === 'GET') return json({ data: FIXTURE_CAMPAIGNS });
      return json({ ok: true });
    }
    if (path.startsWith('/api/lines/diagnostics')) return json({ data: [] });
    if (path.startsWith('/api/lines')) return json({ data: [] });
    if (path.startsWith('/api/tags/categories')) return json({ categories: [] });
    if (path.startsWith('/api/tags')) return json({ tags: [] });
    if (path.startsWith('/api/settings/campaign-protection')) {
      return json({
        data: {
          default_line_daily_cap: 500,
          quiet_hours: { enabled: true, from_hour: 22, to_hour: 8, timezone: 'Asia/Damascus' },
          global_freq_per_day: 1, global_freq_per_week: 3,
          cooldown_days_after_campaign: 2, approval_threshold: 500,
          approval_for_cold: true, force_optout_line_for_cold: false,
          warmup_curve: [{ max_age_days: 7, daily_cap: 100 }],
          breaker: { consecutive_failures: 5, failure_rate_window: 20, failure_rate_max: 0.3, optout_rate_max: 0.05, optout_min_sample: 20 },
          min_health_for_campaign: 30,
        },
        can_edit: true,
      });
    }
    if (path.startsWith('/api/reports/catalog')) return json({ data: FIXTURE_CATALOG });
    if (path.startsWith('/api/reports/settings')) return json({ data: { first_response_target_sec: 300, editable: true } });
    if (/^\/api\/reports\/[^/]+/.test(path)) return json({ data: FIXTURE_REPORT_RESULT });
    if (path.startsWith('/api/voice/online')) return json({ staff: [] });
    if (path.startsWith('/api/voice/pages')) return json({ pages: [] });
    if (path.startsWith('/api/notifications')) return json({ notifications: [], unread: 0 });
    if (path.startsWith('/api/audit')) return json({ data: [], total: 0 });
    return original(input as any, init);
  }) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

const SCENES = [
  { key: 'settings', label: 'الإعدادات' },
  { key: 'dashboard', label: 'لوحة الإدارة' },
  { key: 'campaigns', label: 'الحملات' },
  { key: 'campaigns_admin', label: 'إدارة الحملات' },
  { key: 'meetings', label: 'الاجتماعات' },
  { key: 'reports', label: 'التقارير' },
  { key: 'inboxes', label: 'الصناديق' },
  { key: 'labels', label: 'الوسوم والحالات' },
  { key: 'groups', label: 'المجموعات' },
  { key: 'staff', label: 'الموظفون' },
  { key: 'roles', label: 'الأدوار' },
] as const;

type SceneKey = (typeof SCENES)[number]['key'];

export function MobileStage3Scene() {
  const [scene, setScene] = useState<SceneKey>('settings');

  if (typeof window !== 'undefined' && !(window as any).__stage3FetchInstalled) {
    (window as any).__stage3FetchInstalled = true;
    installStage3Fetch();
  }
  useEffect(() => () => {
    delete (window as any).__stage3FetchInstalled;
  }, []);

  return (
    <OverlayProvider>
      <MobileShellProvider>
        <div
          className="fixed left-1/2 top-2 z-[70] flex max-w-[96vw] -translate-x-1/2 gap-1 overflow-x-auto rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] p-1 shadow-xl scrollbar-none"
          dir="rtl"
        >
          {SCENES.map((s) => (
            <button
              key={s.key}
              type="button"
              data-stage3-scene={s.key}
              onClick={() => setScene(s.key)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                scene === s.key ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {scene === 'settings' && <MobileSettings key="settings" />}
        {scene === 'dashboard' && <AdminDashboardPage key="dashboard" />}
        {scene === 'campaigns' && <CampaignsPage key="campaigns" />}
        {scene === 'campaigns_admin' && <CampaignsAdminPage key="campaigns_admin" />}
        {scene === 'meetings' && (
          <VoiceOfficeProvider key="meetings">
            <MobileMeetings />
          </VoiceOfficeProvider>
        )}
        {scene === 'reports' && <MobileReports key="reports" />}
        {scene === 'inboxes' && <InboxesPage key="inboxes" />}
        {scene === 'labels' && <LabelsPage key="labels" />}
        {scene === 'groups' && <GroupsAdminPage key="groups" />}
        {scene === 'staff' && <StaffPage key="staff" />}
        {scene === 'roles' && <RolesPage key="roles" />}

        <MobileTabBar />
      </MobileShellProvider>
    </OverlayProvider>
  );
}
