'use client';

/**
 * PWA-2 — مشهد معاينة نوافذ العمليات اليومية: مكوّنات الجوال الإنتاجية
 * (إشعارات/مهام/جهات/مفضلة/ردود جاهزة/ملفي) تعمل دون تعديل فوق
 * مُعترض fetch يقدّم JSON ثابتاً لمسارات واجهاتها الحقيقية نفسها —
 * للتحقق بالنقر عند عرض الهاتف. يُفعّل فقط تحت PREVIEW_FIXTURES=1.
 */
import React, { useEffect, useState } from 'react';
import { OverlayProvider } from '../../../components/overlay/OverlayProvider';
import { MobileShellProvider } from '../../../components/mobile/MobileShellContext';
import { MobileTabBar } from '../../../components/mobile/MobileTabBar';
import { MobileNotifications } from '../../../components/mobile/MobileNotifications';
import { MobileTasks } from '../../../components/mobile/MobileTasks';
import { MobileContacts } from '../../../components/mobile/MobileContacts';
import { MobileFavorites } from '../../../components/mobile/MobileFavorites';
import { MobileCanned } from '../../../components/mobile/MobileCanned';
import { MobileProfile } from '../../../components/mobile/MobileProfile';
import { FIXTURE_USER } from './fixtures/context';

const now = Date.now();
const iso = (msAgo: number) => new Date(now - msAgo).toISOString();

const FIXTURE_NOTIFICATIONS = [
  {
    id: 'n-1', staff_id: FIXTURE_USER.id, kind: 'permission_request',
    title: 'طلب إسناد محادثة', body: 'طلب دينيس إسناد محادثة عميل إليه',
    link: '/module/notifications?request_id=req-1', read_at: null, created_at: iso(5 * 60_000),
    meta: { request_id: 'req-1' },
  },
  {
    id: 'n-2', staff_id: FIXTURE_USER.id, kind: 'task_assigned',
    title: 'مهمة جديدة مُسندة إليك', body: 'متابعة حجز فندق مكة',
    link: '/module/tasks', read_at: null, created_at: iso(50 * 60_000),
  },
  {
    id: 'n-3', staff_id: FIXTURE_USER.id, kind: 'info',
    title: 'اكتملت مزامنة الوسوم', body: null,
    link: null, read_at: iso(20 * 60_000), created_at: iso(120 * 60_000),
  },
];

const FIXTURE_PENDING = [
  {
    id: 'req-1', type: 'assignment', type_label: 'طلب إسناد',
    chat_jid: '963900000001@s.whatsapp.net', reason: 'العميل يتحدث معي منذ الأمس',
    status: 'pending', created_at: iso(5 * 60_000), escalated: false,
    staff_name: 'دينيس', line_title: 'المبيعات 2', instance_name: 'Sells_2',
    inbox_name: 'المبيعات', chat_name: 'عميل تجريبي',
  },
];

const FIXTURE_TASKS = [
  {
    id: 't-1', title: 'متابعة حجز فندق مكة', description: 'تأكيد توفر الغرف لليلة ٢٥',
    status: 'open', priority: 2, assignee_id: FIXTURE_USER.id, assignee_name: FIXTURE_USER.full_name,
    creator_name: 'المدير', due_at: new Date(now + 2 * 3_600_000).toISOString(),
    created_at: iso(3_600_000), updated_at: iso(3_600_000),
  },
  {
    id: 't-2', title: 'إرسال عرض سعر الطيران', description: null,
    status: 'in_progress', priority: 3, assignee_id: FIXTURE_USER.id, assignee_name: FIXTURE_USER.full_name,
    creator_name: FIXTURE_USER.full_name, due_at: new Date(now - 3_600_000).toISOString(),
    created_at: iso(86_400_000), updated_at: iso(86_400_000),
  },
  {
    id: 't-3', title: 'مراجعة قائمة الأسعار الأسبوعية', description: 'قسم التأشيرات',
    status: 'done', priority: 4, assignee_id: FIXTURE_USER.id, assignee_name: FIXTURE_USER.full_name,
    creator_name: 'المدير', due_at: null,
    created_at: iso(172_800_000), updated_at: iso(172_800_000),
  },
];

const FIXTURE_CONTACTS = [
  {
    id: 'c-1', display_name: 'أحمد الشامي', company: 'شركة الأفق', entity_type: 'individual',
    commercial_role: 'b2c', source: 'manual', primary_phone: '+963 900 000 001',
    primary_phone_e164: '+963900000001', wa_jid: '963900000001@s.whatsapp.net',
    email: 'ahmad@example.com', city: 'دمشق', is_favorite: true, notes: 'عميل دائم',
    tags: ['عميل VIP'], created_at: iso(864_000_000),
  },
  {
    id: 'c-2', display_name: 'مجموعة حجوزات العائلة', company: '', entity_type: 'group',
    commercial_role: 'b2c', source: 'evolution', primary_phone: '', primary_phone_e164: '',
    wa_jid: '120363000000000000@g.us', is_favorite: false, tags: [], created_at: iso(432_000_000),
  },
  {
    id: 'c-3', display_name: 'فندق الشام الكبير', company: 'فنادق الشام', entity_type: 'organization',
    commercial_role: 'vendor', source: 'excel_import', primary_phone: '+963 11 000 0000',
    primary_phone_e164: '+963110000000', city: 'دمشق', is_favorite: false, tags: [], created_at: iso(1_728_000_000),
  },
];

const FIXTURE_FAVORITES = [
  { id: 'f-1', category: 'direct_chat', item_id: '963900000001', title: 'أحمد الشامي', subtitle: 'محادثة فردية', created_at: iso(86_400_000) },
  { id: 'f-2', category: 'message', item_id: 'm-1', title: 'تأكيد الحجز النهائي', subtitle: 'رسالة مميزة', created_at: iso(172_800_000) },
];

const FIXTURE_CANNED = [
  { id: 'cr-1', title: 'ترحيب أولي', body: 'أهلاً بك في TripYou! كيف يمكنني مساعدتك اليوم؟', shortcut: 'welcome', category: 'greeting' },
  { id: 'cr-2', title: 'طلب بيانات الحجز', body: 'فضلاً أرسل: الاسم الكامل، عدد المسافرين، وتواريخ السفر المرنة.', shortcut: 'data', category: 'general' },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** مُعترض fetch للمشهد: يخدم مسارات المرحلة ٢ فقط ويمرّر الباقي */
function installStage2Fetch() {
  const original = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const path = url.startsWith('http') ? new URL(url).pathname + new URL(url).search : url;
    if (path.startsWith('/api/notifications')) {
      if (method === 'POST') return json({ ok: true });
      return json({ notifications: FIXTURE_NOTIFICATIONS, unread: 2 });
    }
    if (path.startsWith('/api/permission-requests')) {
      if (method === 'POST') return json({ ok: true });
      return json({ requests: FIXTURE_PENDING });
    }
    if (path.startsWith('/api/tasks')) {
      if (method === 'GET') return json({ data: FIXTURE_TASKS, total: FIXTURE_TASKS.length });
      return json({ data: FIXTURE_TASKS[0] });
    }
    if (path.startsWith('/api/staff')) {
      return json({ data: [{ id: 's-2', full_name: 'دينيس' }, { id: 's-3', full_name: 'موظف تجريبي' }] });
    }
    if (path.startsWith('/api/contacts/stats')) {
      return json({ total: 128, by_entity_type: { individuals: 110, groups: 12, organizations: 6 } });
    }
    if (/^\/api\/contacts\/[^/]+\/tags/.test(path)) {
      return json({ tags: [] });
    }
    if (path.startsWith('/api/contacts')) {
      if (method === 'GET') return json({ contacts: FIXTURE_CONTACTS, total: FIXTURE_CONTACTS.length });
      return json({ ok: true });
    }
    if (path.startsWith('/api/tags/categories')) return json({ categories: [] });
    if (path.startsWith('/api/favorites')) {
      if (method === 'DELETE') return json({ ok: true });
      return json({ data: FIXTURE_FAVORITES });
    }
    if (path.startsWith('/api/canned-responses')) {
      if (method === 'GET') return json(FIXTURE_CANNED);
      return json({ ok: true });
    }
    return original(input as any, init);
  }) as typeof window.fetch;
  return () => {
    window.fetch = original;
  };
}

const SCENES = [
  { key: 'notifications', label: 'الإشعارات' },
  { key: 'tasks', label: 'المهام' },
  { key: 'contacts', label: 'جهات الاتصال' },
  { key: 'favorites', label: 'المفضلة' },
  { key: 'canned', label: 'الردود الجاهزة' },
  { key: 'profile', label: 'ملفي' },
] as const;

type SceneKey = (typeof SCENES)[number]['key'];

export function MobileStage2Scene() {
  const [scene, setScene] = useState<SceneKey>('notifications');

  /* التثبيت أثناء التصيير (قبل تأثيرات الأطفال) حتى يلتقط أول جلب */
  if (typeof window !== 'undefined' && !(window as any).__stage2FetchInstalled) {
    (window as any).__stage2FetchInstalled = true;
    installStage2Fetch();
  }
  useEffect(() => () => {
    delete (window as any).__stage2FetchInstalled;
  }, []);

  return (
    <OverlayProvider>
      <MobileShellProvider>
        {/* مبدّل مشاهد الحزام — يطفو فوق شاشة الجوال لغرض التحقق فقط */}
        <div
          className="fixed left-1/2 top-2 z-[70] flex -translate-x-1/2 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] p-1 shadow-xl"
          dir="rtl"
        >
          {SCENES.map((s) => (
            <button
              key={s.key}
              type="button"
              data-stage2-scene={s.key}
              onClick={() => setScene(s.key)}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                scene === s.key ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {scene === 'notifications' && <MobileNotifications key="notifications" />}
        {scene === 'tasks' && <MobileTasks key="tasks" />}
        {scene === 'contacts' && <MobileContacts key="contacts" />}
        {scene === 'favorites' && <MobileFavorites key="favorites" />}
        {scene === 'canned' && <MobileCanned key="canned" />}
        {scene === 'profile' && <MobileProfile key="profile" />}

        <MobileTabBar />
      </MobileShellProvider>
    </OverlayProvider>
  );
}
