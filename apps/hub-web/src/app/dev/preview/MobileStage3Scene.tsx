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
import { Toaster } from '../../../components/common/Toaster';
import { MobileShellProvider } from '../../../components/mobile/MobileShellContext';
import { MobileTabBar } from '../../../components/mobile/MobileTabBar';
import { MobileSettings } from '../../../components/mobile/MobileSettings';
import { MobileMeetings } from '../../../components/mobile/MobileMeetings';
import { MobileReports } from '../../../components/mobile/MobileReports';
import { VoiceOfficeProvider } from '../../../components/voice/VoiceOfficeContext';
import AdminDashboardPage from '../../admin_dashboard/page';
import CampaignsPage from '../../module/campaigns/page';
import CampaignsAdminPage from '../../module/campaigns_admin/page';
// صفحة وحدة الصناديق القديمة صارت تحويلاً إلى مركز الإعدادات (إعادة هيكلة
// إدارة الصناديق، المرحلة 2) — مشهد المعاينة يعرض مكوّن الجوال مباشرة
import { MobileInboxesAdmin } from '../../../components/mobile/MobileInboxesAdmin';
import LabelsPage from '../../module/labels/page';
import GroupsAdminPage from '../../module/groups_admin/page';
import StaffPage from '../../module/staff/page';
import RolesPage from '../../module/roles/page';
import { MobileChannels } from '../../../components/mobile/MobileChannels';
import { MobileSystemHealth } from '../../../components/mobile/MobileSystemHealth';
import { MobileAuditModule } from '../../../components/mobile/MobileAuditModule';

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
    id: 'cmp-1', title: 'عروض موسم الشتاء', status: 'running', line_instance: 'Sells_2',
    text: 'مرحبًا {name}، عروض الشتاء وصلت — خصم حتى ٢٥٪ على باقات مختارة.',
    throttle: {}, total_recipients: 240, recipients_count: 240, sent_count: 180,
    failed_count: 4, skipped_count: 0, scheduled_at: null,
    created_at: new Date(now - 86_400_000).toISOString(), created_by: null,
  },
  {
    id: 'cmp-2', title: 'تذكير بالحجوزات المعلقة', status: 'draft', line_instance: 'Master',
    text: 'مرحبًا {name}، حجوزاتك بانتظار الإتمام.',
    throttle: { approval: { status: 'pending', reasons: ['أكثر من ٥٠٠ مستلم'] } },
    total_recipients: 640, recipients_count: 640, sent_count: 0,
    failed_count: 0, skipped_count: 0, scheduled_at: null,
    created_at: new Date(now - 172_800_000).toISOString(), created_by: null,
  },
];

const FIXTURE_DIAGNOSTICS = [
  {
    instance_name: 'Sells_2', title_ar: 'المبيعات 2', kind: 'sales', status: 'connected',
    health: { score: 88, band: 'good', band_label: 'جيدة', exclusion_reason: null, components: [] },
    caps: { manual_daily_cap: null, warmup_stage_cap: null, effective_daily_cap: 500, sent_today: 132, remaining_today: 368 },
    rates: { failure_7d: 0.02, optout_7d: 0.001, reply_ratio_7d: 0.64, sent_7d: 812 },
    breaker: { tripped: false },
    warmup: { in_warmup: false, until: null, age_days: 45, stage_label: null },
    recent_events: [],
  },
  {
    instance_name: 'Master', title_ar: 'الرئيسي', kind: 'main', status: 'connected',
    health: {
      score: 41, band: 'fragile', band_label: 'هشّة',
      exclusion_reason: 'القاطع منطَلق بعد محاولات فاشلة متتالية',
      components: [{ label: 'محاولات فاشلة', effect: -30, detail: '3 محاولات' }],
    },
    caps: { manual_daily_cap: null, warmup_stage_cap: 100, effective_daily_cap: 100, sent_today: 12, remaining_today: 88 },
    rates: { failure_7d: 0.21, optout_7d: 0.004, reply_ratio_7d: 0.31, sent_7d: 96 },
    breaker: { tripped: true },
    warmup: { in_warmup: true, until: null, age_days: 3, stage_label: 'تسخين — المرحلة الأولى' },
    recent_events: [],
  },
];

const FIXTURE_LINES_LIST = [
  { instance_name: 'Master', title_ar: 'الرئيسي', status: 'connected' },
  { instance_name: 'Sells_2', title_ar: 'المبيعات 2', status: 'connected' },
];

const FIXTURE_GROUPS = [
  {
    group_jid: '120363000@g.us', subject: 'عملاء الرحلات', display_name: 'عملاء الرحلات',
    picture_url: null, avatar_url: null, description: 'مجموعة متابعة حجوزات الموسم',
    announcement: false, restricted: false, participant_count: 34, pending_join: 1,
    our_lines: [{ instance_name: 'Sells_2', line_title: 'المبيعات 2', is_admin: true, is_super_admin: false, source: 'roster' }],
  },
  {
    group_jid: '120363111@g.us', subject: 'فريق المبيعات الداخلي', display_name: null,
    picture_url: null, avatar_url: null, description: null,
    announcement: true, restricted: false, participant_count: 9, pending_join: 0,
    our_lines: [{ instance_name: 'Master', line_title: 'الرئيسي', is_admin: false, is_super_admin: false, source: 'roster' }],
  },
];

const FIXTURE_ROLES_MATRIX = {
  roles: [
    { id: 'role-super', key: 'super_admin', title_ar: 'المدير الأعلى', staff_count: 1 },
    { id: 'role-agent', key: 'agent', title_ar: 'موظف مبيعات', staff_count: 4 },
  ],
  permissions: [
    { key: 'inbox.view', grp: 'inbox', label_ar: 'عرض المحادثات', desc_ar: null, super_only: false },
    { key: 'signature.manage', grp: 'admin', label_ar: 'إدارة التواقيع', desc_ar: null, super_only: true },
  ],
  matrix: [{ role_id: 'role-agent', permission_key: 'inbox.view' }],
  departments: [],
};

const FIXTURE_SIGNATURES = {
  staff: [
    { id: 'st-1', name: 'Denis', role: 'agent', default_line: 'المبيعات 2', department: null, allow_custom_edit: true, can_disable_signature: false },
    { id: 'st-2', name: 'سارة', role: 'agent', default_line: 'الرئيسي', department: null, allow_custom_edit: false, can_disable_signature: false },
  ],
};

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
    if (path.startsWith('/api/lines/diagnostics')) return json({ data: FIXTURE_DIAGNOSTICS });
    if (path.startsWith('/api/lines')) return json({ lines: FIXTURE_LINES_LIST });
    if (path.startsWith('/api/tags/whatsapp')) return json({ labels: [{ id: 'wa-1', name: 'عملاء VIP', count: 12 }, { id: 'wa-2', name: 'حجوزات مؤكدة', count: 30 }] });
    if (path.startsWith('/api/tags/categories')) return json({ available: true, categories: [] });
    if (path.startsWith('/api/tags')) return json({ tags: [] });
    if (path.startsWith('/api/csat/today')) return json({ available: true, avgScore: 4.6, responded: 18, pendingResolutions: 2 });
    if (path.startsWith('/api/roles-matrix')) return json(FIXTURE_ROLES_MATRIX);
    if (path.startsWith('/api/signatures')) return json(FIXTURE_SIGNATURES);
    if (path.startsWith('/api/groups')) return json({ groups: FIXTURE_GROUPS });
    if (path.startsWith('/api/inboxes')) {
      if (path.includes('/policy')) {
        return json({
          policy: {
            auto_assign: { enabled: true, strategy: 'least_loaded' },
            visibility: { mode: 'visible_readonly', keep_request_options: true, learning: { enabled: false, staff_ids: [] } },
          },
          supervisor_id: null,
        });
      }
      if (path.includes('/auto-open-rules')) return json({ rules: [{ id: 'r1', enabled: true }] });
      return json({ inboxes: [{ id: 'ib-1', name: 'المبيعات' }, { id: 'ib-2', name: 'الدعم' }] });
    }
    if (path.startsWith('/api/staff')) return json({ staff: [{ id: 'st-1', full_name: 'Denis' }] });
    if (path.startsWith('/api/meetings')) {
      if (init?.method === 'POST') return json({ meeting: { id: 'mtg-new', title: 'اجتماع فوري' } });
      const at = (h: number, m: number) => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };
      return json({
        meetings: [
          { id: 'mtg-1', title: 'اجتماع المبيعات الأسبوعي', starts_at: at(10, 0), ends_at: at(11, 0), organizer_name: 'م. أيمن مريعي', cancelled_at: null, ended_at: null, participants: [{ staff_id: 'st-1', full_name: 'Denis', role: 'invitee' }, { staff_id: 'st-2', full_name: 'سارة الحلبي', role: 'invitee' }] },
          { id: 'mtg-2', title: 'مراجعة حجوزات الموسم', starts_at: at(23, 30), ends_at: at(23, 59), organizer_name: 'م. أيمن مريعي', cancelled_at: null, ended_at: null, participants: [{ staff_id: 'st-2', full_name: 'سارة الحلبي', role: 'invitee' }] },
        ],
      });
    }
    if (path.startsWith('/api/campaigns/audience')) return json({ count: 128 });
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
    if (path.startsWith('/api/audit')) {
      return json({
        data: [
          { id: 1, actor_id: 'u1', actor_name: 'م. أيمن مريعي', action: 'campaign.breaker.reset', target_type: 'line', target_id: 'Master', detail: null, ip_masked: null, at: new Date(now - 7_200_000).toISOString() },
          { id: 2, actor_id: null, actor_name: null, action: 'inbox.auto_assign', target_type: 'conversation', target_id: 'c-9', detail: null, ip_masked: null, at: new Date(now - 10_800_000).toISOString() },
        ],
        total: 2, page: 1, page_size: 50,
      });
    }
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
  { key: 'channels', label: 'القنوات' },
  { key: 'health', label: 'صحة النظام' },
  { key: 'audit', label: 'التدقيق' },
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
      <Toaster />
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
        {scene === 'inboxes' && <MobileInboxesAdmin key="inboxes" />}
        {scene === 'labels' && <LabelsPage key="labels" />}
        {scene === 'groups' && <GroupsAdminPage key="groups" />}
        {scene === 'staff' && <StaffPage key="staff" />}
        {scene === 'roles' && <RolesPage key="roles" />}
        {scene === 'channels' && <MobileChannels key="channels" />}
        {scene === 'health' && <MobileSystemHealth key="health" />}
        {scene === 'audit' && <MobileAuditModule key="audit" />}

        <MobileTabBar />
      </MobileShellProvider>
    </OverlayProvider>
  );
}
