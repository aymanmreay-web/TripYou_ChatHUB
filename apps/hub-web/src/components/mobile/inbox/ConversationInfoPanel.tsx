/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * لوحة المعلومات — WP7 (خطة التنفيذ v2، G25/G26) على لوحة v3 ‏InfoPanel.
 *
 * عرضها من رمز WP1 ‏(--info-w = 320px، ويحترم تخصيص المظهر)، وجانبها
 * من سمة المظهر infoPanelSide (نهاية افتراضياً). تبويبان فقط كما في
 * اللوحة: «المحادثة» لما يخص هذه المحادثة (مهلة الرد، التحكم، الخط
 * والإسناد، وسومها، مهامها، وسائطها) و«جهة الاتصال» لما يخص الشخص
 * عبر كل الخطوط — وللمجموعات يحلّ محلّه تبويب «الأعضاء».
 *
 * FIX-INBOX-2: التركيب صار عموداً محجوزاً داخل التخطيط على الشاشات
 * الكبيرة (lg:static بعرض w-info نفسه؛ درج منزلق تحت lg فقط كما كان)،
 * وأعلى العمود مفتاح وضعين: «تفاصيل المحادثة» (هذا المحتوى كما هو)
 * أو «مهام المحادثة» — مهام المحادثة المفتوحة في العمود نفسه.
 *
 * معلومات الجهة قابلة للضغط: تفتح بطاقة جهة الاتصال العائمة المشتركة
 * (ContactCard) بقراءة سريعة وتعديل مباشر. وللمحادثات المشفّرة @lid
 * تُعرَض الجهة باسمها ورقمها المحلولَين من /api/contacts/check (G26)
 * بدل أرقام المعرّف المشفّر.
 *
 * عرض وتنقّل فقط — الإجراءات تبقى في مواضعها (فتحة actions القادمة
 * من NativeChatInbox تحمل الإسناد/الحالة/الوسوم/الحلّ كما هي).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight, Building2, Clock, Download, FileText, History, IdCard, Image as ImageIcon, Info, Lock,
  Mail, MapPin, MessageSquare, Music, NotebookPen, Phone, Save, ShieldCheck,
  SlidersHorizontal, Star, Tag, UserPlus, Users, Video, X,
} from 'lucide-react';
import {
  activityEventLabel, statusLabel as activityStatusLabel, type ActivityEvent,
} from '../../../lib/inbox/activityLog';
import { ConversationItem } from '../../../types';
import { initialsOrLetter } from '../../../lib/nameUtils';
import { statusBadge, statusBadgeStyle, statusLabel, slaAppliesTo, slaLevelFor, SLA_CRITICAL_MIN } from '../../../lib/inbox/uiMaps';
import { isLidJid } from '../../../lib/contacts/phoneMatch';
import { SlaTimer } from './SlaTimer';
import { MediaGallerySection } from './MediaGallerySection';
import { GroupAdminSection } from './GroupAdminSection';
import { ContactCard, type ContactCardChange, type ContactCardContact } from './ContactCard';
import { Avatar, Badge, Button, IconButton, Segmented, TagChip } from '../../ui';
import { notify } from '../../overlay/notify';
import { Menu } from '../../overlay/Menu';
import { useOverlay } from '../../overlay/OverlayProvider';
import { AR } from '../../../lib/i18n/ar';

const T = AR.infoPanel;
/** لون وسم افتراضي يُستخدَم فقط عند غياب hex_color في البيانات */
const FALLBACK_TAG_COLOR = '#8b5cf6';

export interface PanelMediaItem {
  id: string;
  kind: 'image' | 'video' | 'document' | 'audio' | 'other';
  url: string;
  thumbUrl?: string | null;
}

/** بيانات الجهة المحفوظة كما تصل من /api/contacts/check الموسّع (WP7) */
export interface PanelContactInfo {
  id: string;
  display_name: string;
  primary_phone_e164?: string | null;
  avatar_url?: string | null;
  company?: string | null;
  city?: string | null;
  district?: string | null;
  email?: string | null;
  notes?: string | null;
  is_favorite?: boolean | null;
}

interface ConversationInfoPanelProps {
  open: boolean;
  onClose: () => void;
  conv: ConversationItem | null;
  dbTags: { id: string; name: string; hex_color: string; category_key?: string | null }[];
  isFavoriteChat: boolean;
  isContactSaved: boolean;
  pinnedCount: number;
  getLineDisplayTitle: (id: string) => string;
  currentUserName: string;
  /** أدوات التحكم الكاملة (إسناد، حالة، حل، وسوم، مفضلة، قفل) — تبويب المحادثة */
  actions?: React.ReactNode;
  /** قسم مهام المحادثة المفتوحة (وحدة المهام) — يُعرَض في وضع «مهام
   *  المحادثة» من عمود اللوحة نفسه (FIX-INBOX-2)، لا داخل تبويب التفاصيل */
  tasksSection?: React.ReactNode;
  /** WP7: الجهة المحفوظة المحلولة (من فحص /api/contacts/check) لتبويب الجهة */
  contactInfo?: PanelContactInfo | null;
  /** WP7: الرقم المحلول لمعرّف @lid من بيانات الأعضاء */
  resolvedPhone?: string | null;
  /** WP7: حفظ سريع للجهة من شريط «غير محفوظة» (نفس مسار الترويسة) */
  onQuickSaveContact?: () => void | Promise<void>;
  /** WP7: وسائط الرسائل المحمّلة فعلياً في المحادثة (لا أرقام مختلقة) */
  mediaItems?: PanelMediaItem[];
  /** WP7: فتح وسائط في العارض القائم */
  onMediaItemClick?: (item: PanelMediaItem) => void;
  /** WP7: انعكاس فوري لأي حفظ/تعديل من البطاقة العائمة في الأب */
  onContactChanged?: (change: ContactCardChange) => void;
  /**
   * بند المالك 2026-12-01 (فصل الخصائص): تبديل مفضلة جهة الاتصال من
   * تبويب «جهة الاتصال» نفسه — المفضلة بهوية الجهة الموحّدة عبر
   * الخطوط (lib/inbox/contactFavorite)، لا خاصية محادثة.
   */
  onToggleContactFavorite?: () => void;
  /** مطابقة واتساب (بند 8): هل يستطيع المستخدم إدارة المجموعات
   *  (groups.manage)؟ يحكم قسم «إدارة المجموعة» في تبويب الأعضاء */
  canManageGroup?: boolean;
  /** اسم الصندوق الذي فُتحت منه المحادثة (خصائص المحادثة — منظور
   *  القراءة للصناديق لا للخطوط) */
  inboxName?: string | null;
  /** معرّف الموظف الحالي — لقسم «طلبات مرتبطة» في تبويب المشاركين */
  currentStaffId?: string | null;
  /** تصدير المحادثة (رقاقة الترويسة) — نفس مسار قائمة الترويسة */
  onExportChat?: () => void;
  /** إشارة @ لعضو مجموعة في المؤلّف (قائمة العضو) */
  onMentionMember?: (m: { jid: string; name: string; phone: string | null }) => void;
  /** مراسلة عضو مجموعة خاصة (قائمة العضو) — تنقّل المضيف للمحادثة الفردية */
  onMessageMember?: (phone: string, name: string) => void;
  /** ChatHUB v2: فتح حوار «طلب نقل لزميل» القائم (RequestAccessDialog) */
  onRequestTransfer?: () => void;
  /** ChatHUB v2: فتح حوار «طلب مشاركة زميل» القائم (RequestAccessDialog) */
  onRequestParticipate?: () => void;
}

function InfoRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 [@media(hover:none)]:py-3.5 border-t border-[var(--border-subtle)] first:border-t-0">
      <span className="flex items-center gap-2 text-meta font-semibold text-[var(--text-muted)] shrink-0">
        {icon}
        {label}
      </span>
      <span className="text-list text-[var(--text-main)] font-medium truncate">{children}</span>
    </div>
  );
}

function SectionCard({
  icon, title, extra, children,
}: {
  icon: React.ReactNode; title: string; extra?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
      {/* div لا header: قاعدة ثيم غوغل العامة (header::before بشريط متحرك)
          مخصصة لترويسات الصفحات، وكانت تُحرّك عناوين بطاقات اللوحة فوق
          سقف الحركة §3-ج — FIX-INBOX-2 يعيد العدد إلى 3 */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1">
        <h3 className="flex items-center gap-1.5 text-list font-bold text-[var(--text-main)]">
          <span className="text-[var(--text-muted)]">{icon}</span>
          {title}
        </h3>
        {extra}
      </div>
      <div className="px-3.5 pb-3 pt-1">{children}</div>
    </section>
  );
}

/** بطاقة مهلة الرد: عدّاد حي + شريط تقدّم حقيقي نحو عتبة الحرج (10 دقائق) */
function SlaCard({ conv }: { conv: ConversationItem }) {
  const since = conv.last_customer_message_timestamp;
  const active = !!since && slaAppliesTo(conv.status);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active, since]);

  let pct = 0;
  let levelClass = 'bg-[var(--primary)]';
  if (active && since) {
    const elapsedMin = Math.max(0, (now - new Date(since).getTime()) / 60000);
    pct = Math.min(100, Math.round((elapsedMin / SLA_CRITICAL_MIN) * 100));
    const level = slaLevelFor(elapsedMin, conv.status);
    levelClass = level === 'critical' ? 'bg-rose-500' : level === 'warning' ? 'bg-amber-500' : 'bg-emerald-500';
  }

  return (
    <SectionCard
      icon={<Clock className="w-4 h-4" />}
      title={T.slaTitle}
      extra={active ? <SlaTimer since={since} status={conv.status} isGroup={conv.is_group} showLabel /> : undefined}
    >
      {active ? (
        <>
          <div className="h-1.5 rounded-full bg-[var(--card-surface)] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full transition-[width] duration-1000 ${levelClass}`} style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]" style={{ lineHeight: '1.65' }}>{T.slaRule}</p>
        </>
      ) : (
        <p className="text-xs leading-relaxed text-[var(--text-muted)]" style={{ lineHeight: '1.65' }}>{T.slaIdle}</p>
      )}
    </SectionCard>
  );
}

interface GroupMember {
  participant_jid: string;
  phone_number: string | null;
  participant_name: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_admin: boolean;
  is_super_admin: boolean;
  is_our_line: boolean | string;
  our_line_title: string | null;
}

export function ConversationInfoPanel({
  open, onClose, conv, dbTags, isFavoriteChat, isContactSaved, pinnedCount, getLineDisplayTitle, currentUserName,
  actions, tasksSection, contactInfo, resolvedPhone, onQuickSaveContact, mediaItems, onMediaItemClick, onContactChanged,
  onRequestTransfer, onRequestParticipate, onToggleContactFavorite, canManageGroup,
  inboxName, currentStaffId, onExportChat, onMentionMember, onMessageMember,
}: ConversationInfoPanelProps) {
  // FIX-INBOX-2: وضع العمود — «تفاصيل المحادثة» أو «مهام المحادثة» المفتوحة
  const [mode, setMode] = useState<'details' | 'tasks'>('details');
  // فصل الخصائص (2026-12-01): ثلاثة تبويبات للمجموعات — المحادثة /
  // الأعضاء / جهة الاتصال — وتبويبان للفردية (المحادثة / جهة الاتصال).
  const [tab, setTab] = useState<'conversation' | 'participants' | 'activity' | 'resolution' | 'members' | 'contact'>('conversation');
  const [side, setSide] = useState<'end' | 'start'>('end');
  const [mediaExpanded, setMediaExpanded] = useState(false);
  const [members, setMembers] = useState<GroupMember[] | null>(null);
  const [internalNotes, setInternalNotes] = useState<{ id: string; body: string; created_at: string; author_name: string | null }[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [participants, setParticipants] = useState<{ staff_id: string; full_name: string; created_at?: string }[]>([]);
  // ChatHUB v2 بند 4ب: حالة رضا العميل — القالب النشط من إعدادات CSAT
  // وآخر ردّ عميل لهذه المحادثة من مسار القراءة المخصص.
  const [csatActive, setCsatActive] = useState<{ nameAr: string; options: string[] } | null>(null);
  const [csatLast, setCsatLast] = useState<{
    raw_label: string | null; score: number | null; nps_category: string | null;
    state_key: string | null; created_at: string;
  } | null>(null);
  const [csatLoaded, setCsatLoaded] = useState(false);
  // محاكاة المالك (2026-12-01): سجل النشاط + الخصائص من مسار النشاط،
  // تصنيفات المحادثة كقوائم متسلسلة، وقوالب CSAT للمنتقي داخل اللوحة.
  const [activity, setActivity] = useState<{
    events: ActivityEvent[];
    properties: { messageCount: number; lastActivityAt: string | null; isGroup: boolean; status: string | null; createdAt: string | null } | null;
  }>({ events: [], properties: null });
  const [tagCategories, setTagCategories] = useState<{ key: string; name_ar: string; scope?: string | null; sort_order?: number }[]>([]);
  const [tagsOverride, setTagsOverride] = useState<string[] | null>(null);
  const [csatTemplates, setCsatTemplates] = useState<{ key: string; nameAr: string }[]>([]);
  const [csatConfig, setCsatConfig] = useState<any>(null);
  const [linkedRequests, setLinkedRequests] = useState<any[]>([]);
  const { ask } = useOverlay();
  // قائمة عضو المجموعة (محاكاة المالك): معلومات/مراسلة/إشارة/إدارة
  const [memberMenu, setMemberMenu] = useState<{ m: GroupMember; top: number; left: number } | null>(null);

  const handleMemberManage = async (op: 'remove' | 'promote' | 'demote', m: GroupMember) => {
    if (!conv?.chat_jid || !m.phone_number) return;
    const name = m.display_name || m.participant_name || m.phone_number;
    if (op === 'remove') {
      const res = await ask({
        title: 'إزالة عضو من المجموعة؟',
        body: `سيُزال ${name} من المجموعة على واتساب فعلياً.`,
        confirmLabel: 'إزالة',
        danger: true,
      });
      if (!res.confirmed) return;
    }
    try {
      const r = await fetch('/api/groups/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'participants', group_jid: conv.chat_jid, op, numbers: [m.phone_number] }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error || 'failed');
      notify({ title: op === 'remove' ? 'أُزيل العضو من المجموعة' : op === 'promote' ? 'رُقّي العضو إلى مشرف' : 'أُزيلت إشرافية العضو', kind: 'success' });
      setMembers(null);
      setMembersState('idle');
      setMembersNonce((n) => n + 1);
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر تنفيذ الإجراء', kind: 'error' });
    }
  };

  useEffect(() => {
    if (!open || !conv?.chat_jid) return;
    let cancelled = false;
    const inst = conv.line_id || 'Master';
    fetch(`/api/conversations/notes?chat_jid=${encodeURIComponent(conv.chat_jid)}&instance=${encodeURIComponent(inst)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && Array.isArray(d?.notes)) setInternalNotes(d.notes); })
      .catch(() => {});
    fetch(`/api/conversations/participants?chat_jid=${encodeURIComponent(conv.chat_jid)}&instance=${encodeURIComponent(inst)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && Array.isArray(d?.participants)) setParticipants(d.participants); })
      .catch(() => {});
    fetch('/api/settings/csat-templates')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        const activeKey = d?.data?.active;
        setCsatConfig(d?.data ?? null);
        if (Array.isArray(d?.templates)) {
          setCsatTemplates(d.templates.map((t: any) => ({ key: t.key, nameAr: t.nameAr || t.key })));
        }
        const resolved = Array.isArray(d?.templates)
          ? d.templates.find((t: any) => t.key === activeKey) || d.templates[0]
          : null;
        if (resolved) {
          setCsatActive({
            nameAr: resolved.nameAr || '',
            options: (resolved.options || []).map((o: any) => o.label).filter(Boolean),
          });
        }
      })
      .catch(() => {});
    // سجل النشاط + الخصائص + تصنيفات الوسوم + الطلبات المرتبطة
    fetch(`/api/conversations/activity?chat_jid=${encodeURIComponent(conv.chat_jid)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        setActivity({ events: Array.isArray(d.events) ? d.events : [], properties: d.properties ?? null });
      })
      .catch(() => {});
    fetch('/api/tags/categories')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && Array.isArray(d?.categories)) setTagCategories(d.categories);
      })
      .catch(() => {});
    if (currentStaffId) {
      fetch(`/api/permission-requests?staff_id=${encodeURIComponent(currentStaffId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled || !d) return;
          const all = Array.isArray(d?.requests) ? d.requests : [];
          setLinkedRequests(all.filter((r: any) => r.chat_jid === conv.chat_jid));
        })
        .catch(() => {});
    }
    fetch(`/api/conversations/csat?chat_jid=${encodeURIComponent(conv.chat_jid)}&instance=${encodeURIComponent(inst)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        setCsatLast(d?.response ?? null);
        setCsatLoaded(true);
      })
      .catch(() => { if (!cancelled) setCsatLoaded(true); });
    return () => { cancelled = true; };
  }, [open, conv?.chat_jid, conv?.line_id, currentStaffId]);


  // تصنيفات المحادثة (قوائم متسلسلة): اختيار وسم واحد لكل تصنيف —
  // إسناد وسوم قائمة فقط عبر مسار الوسوم نفسه؛ لا تُمسّ التعريفات.
  const effectiveTags = tagsOverride ?? conv?.tags ?? [];
  const handleClassificationChange = async (categoryKey: string, newTagId: string) => {
    if (!conv?.chat_jid) return;
    const catTags = dbTags.filter((t) => (t.category_key || 'general') === categoryKey);
    const currentName = effectiveTags.find((n) => catTags.some((t) => t.name === n));
    const current = currentName ? catTags.find((t) => t.name === currentName) : null;
    const next = newTagId ? catTags.find((t) => t.id === newTagId) : null;
    if ((current?.id || '') === (next?.id || '')) return;
    const inst = conv.line_id || 'Master';
    const post = async (tag_id: string, action: 'add' | 'remove') => {
      const r = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: conv.chat_jid, instance: inst, tag_id, action }),
      });
      if (!r.ok) throw new Error('tag');
    };
    try {
      if (current) await post(current.id, 'remove');
      if (next) await post(next.id, 'add');
      const names = effectiveTags.filter((n) => n !== currentName);
      if (next) names.push(next.name);
      setTagsOverride(names);
      notify({ title: 'حُفظ التصنيف', kind: 'success' });
    } catch {
      notify({ title: 'تعذّر حفظ التصنيف — حاول مجدداً', kind: 'error' });
    }
  };

  // منتقي قالب CSAT المفعّل داخل اللوحة (المدير/المشرف بصلاحية القوالب)
  const handleCsatActivate = async (key: string) => {
    if (!csatConfig) return;
    try {
      const r = await fetch('/api/settings/csat-templates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: key, overrides: csatConfig.overrides ?? {} }),
      });
      if (!r.ok) throw new Error('csat');
      const d = await r.json();
      setCsatConfig(d?.data ?? { ...csatConfig, active: key });
      const t = csatTemplates.find((x) => x.key === key);
      if (t) setCsatActive({ nameAr: t.nameAr, options: csatActive?.options ?? [] });
      notify({ title: 'فُعّل قالب الرضا — سيُرسل عند اعتماد حلّ المحادثة', kind: 'success' });
    } catch {
      notify({ title: 'تعذّر تفعيل القالب — يحتاج صلاحية إدارة القوالب', kind: 'error' });
    }
  };

  const handleAddInternalNote = async () => {
    const body = noteDraft.trim();
    if (!body || !conv?.chat_jid || savingNote) return;
    setSavingNote(true);
    try {
      const res = await fetch('/api/conversations/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_jid: conv.chat_jid,
          instance: conv.line_id || 'Master',
          body,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.note) setInternalNotes((prev) => [data.note, ...prev]);
        setNoteDraft('');
        notify({ title: 'أُضيفت الملاحظة الداخلية — لا تصل للعميل أبداً', kind: 'success' });
      }
    } finally {
      setSavingNote(false);
    }
  };
  const [membersState, setMembersState] = useState<'idle' | 'loading' | 'error' | 'done'>('idle');
  const membersRequestedFor = React.useRef<string | null>(null);
  // عدّاد إعادة جلب الأعضاء بعد إجراءات إدارة المجموعة (إضافة/مغادرة)
  const [membersNonce, setMembersNonce] = useState(0);
  const [contactTags, setContactTags] = useState<{ id: string; name: string; color: string }[] | null>(null);
  const [cardTarget, setCardTarget] = useState<{
    jid: string; phoneOrJid?: string; fallbackName?: string; avatarUrl?: string | null; isGroup?: boolean;
  } | null>(null);
  // انعكاس فوري من البطاقة قبل وصول تحديث الأب
  const [contactOverride, setContactOverride] = useState<PanelContactInfo | null>(null);
  const [savedOverride, setSavedOverride] = useState<boolean | null>(null);

  // جانب اللوحة من سمة المظهر (WP-IA-1) — يُقرأ عند كل فتح
  useEffect(() => {
    if (open) setSide(document.documentElement.dataset.infoSide === 'start' ? 'start' : 'end');
  }, [open ]);

  // تصفير حالة اللوحة عند تبديل المحادثة
  useEffect(() => {
    setMode('details');
    setTab('conversation');
    setMediaExpanded(false);
    setMembers(null);
    setMembersState('idle');
    membersRequestedFor.current = null;
    setContactTags(null);
    setCsatActive(null);
    setCsatLast(null);
    setCsatLoaded(false);
    setContactOverride(null);
    setSavedOverride(null);
    setCardTarget(null);
    setActivity({ events: [], properties: null });
    setTagsOverride(null);
    setLinkedRequests([]);
  }, [conv?.id]);

  const effContact: PanelContactInfo | null = contactOverride ?? contactInfo ?? null;
  const effSaved = savedOverride ?? isContactSaved;
  const lid = conv ? isLidJid(conv.chat_jid) : false;
  const displayPhone = conv
    ? resolvedPhone || effContact?.primary_phone_e164 || (lid ? null : conv.phone_or_jid)
    : null;
  const displayName = conv
    ? lid && effContact?.display_name
      ? effContact.display_name
      : conv.title
    : '';

  // أعضاء المجموعة عند فتح تبويب الأعضاء (مسار الأعضاء القائم).
  // الحارس مرجع لا حالة: تغيير membersState نفسه كان يعيد تشغيل الأثر
  // فيلغي نتيجة الجلب الأول ويترك التبويب على «جارٍ الجلب» للأبد.
  useEffect(() => {
    if (!open || tab !== 'members' || !conv?.is_group) return;
    const guardKey = `${conv.chat_jid}#${membersNonce}`;
    if (membersRequestedFor.current === guardKey) return;
    membersRequestedFor.current = guardKey;
    let alive = true;
    setMembersState('loading');
    fetch(`/api/groups/participants?group_jid=${encodeURIComponent(conv.chat_jid)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        if (json && Array.isArray(json.participants)) {
          setMembers(json.participants);
          setMembersState('done');
        } else {
          setMembersState('error');
        }
      })
      .catch(() => { if (alive) setMembersState('error'); });
    return () => { alive = false; };
  }, [open, tab, conv?.is_group, conv?.chat_jid, membersNonce]);

  // وسوم الجهة (قراءة فقط هنا — التعديل في البطاقة) عند فتح تبويب الجهة
  useEffect(() => {
    if (!open || tab !== 'contact' || !effContact?.id || contactTags !== null) return;
    let alive = true;
    fetch(`/api/contacts/${effContact.id}/tags`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        setContactTags(
          (json?.tags || []).map((t: any) => ({ id: t.id, name: t.name_ar, color: t.color }))
        );
      })
      .catch(() => { if (alive) setContactTags([]); });
    return () => { alive = false; };
  }, [open, tab, conv?.is_group, effContact?.id, contactTags]);

  const handleCardChanged = useCallback(
    (change: ContactCardChange) => {
      // الانعكاس المحلي يخص جهة هذه المحادثة فقط لا أعضاء المجموعة
      if (cardTarget && conv && cardTarget.jid === conv.chat_jid) {
        setSavedOverride(change.saved);
        setContactOverride(
          change.contact
            ? {
                id: change.contact.id,
                display_name: change.contact.display_name,
                primary_phone_e164: change.contact.primary_phone_e164,
                avatar_url: change.contact.avatar_url,
                company: change.contact.company,
                city: change.contact.city,
                district: change.contact.district,
                email: change.contact.email,
                notes: change.contact.notes,
                is_favorite: change.contact.is_favorite,
              }
            : null
        );
        setContactTags(null); // تُعاد قراءتها عند بقاء التبويب مفتوحاً
      }
      onContactChanged?.(change);
    },
    [cardTarget, conv, onContactChanged]
  );

  const media = useMemo(() => mediaItems || [], [mediaItems]);
  const shownMedia = mediaExpanded ? media : media.slice(0, 8);

  const sideCls =
    side === 'start'
      ? `right-0 border-s ${open ? 'translate-x-0' : 'translate-x-full'}`
      : `left-0 border-e ${open ? 'translate-x-0' : '-translate-x-full'}`;

  return (
    <>
      <aside
        aria-label={T.panelTitle}
        aria-hidden={!open}
        className={`info-panel-aside absolute inset-y-0 z-40 w-info max-w-[88%] bg-[var(--card-bg)] border-[var(--border-subtle)] shadow-2xl flex flex-col min-h-0 overflow-hidden transition-transform duration-300 ease-out lg:static lg:z-auto lg:h-full lg:max-w-none lg:shrink-0 lg:translate-x-0 lg:shadow-none ${open ? 'lg:flex' : 'lg:hidden'} ${side === 'start' ? 'lg:order-first' : ''} ${sideCls}`}
      >
        {!conv ? (
          <div className="flex-1 flex items-center justify-center text-meta text-[var(--text-muted)] p-6 text-center">
            {T.pickConversation}
          </div>
        ) : (
          <>
            {/* FIX-INBOX-2: مفتاح وضع العمود + الإغلاق — «تفاصيل المحادثة»
                أو «مهام المحادثة» المفتوحة، في نفس العمود وبنفس العرض */}
            <div className="flex items-center gap-2 px-3 pt-3 pb-2 shrink-0">
              <Segmented
                block
                ariaLabel={T.panelTitle}
                value={mode}
                onChange={(v) => setMode(v)}
                options={[
                  { value: 'details', label: T.panelTitle },
                  { value: 'tasks', label: T.modeTasks },
                ]}
              />
              <IconButton
                onClick={onClose}
                aria-label={T.close}
                className="p-1.5 min-h-[44px] min-w-[44px] rounded-xl shrink-0"
                icon={<X className="w-4 h-4" />}
              />
            </div>

            {/* تبويبا التفاصيل (يظهران في وضع التفاصيل فقط) */}
            {mode === 'details' && (
              <div className="flex items-center gap-2 px-3 pb-2 shrink-0">
                <Segmented
                  block
                  ariaLabel={T.panelTitle}
                  value={tab}
                  onChange={(v) => setTab(v as typeof tab)}
                  options={[
                    { value: 'conversation', label: 'التفاصيل' },
                    { value: 'participants', label: 'المشاركون والطلبات' },
                    { value: 'activity', label: 'سجل النشاط' },
                    { value: 'resolution', label: 'الحلّ و CSAT' },
                    ...(conv.is_group ? [{ value: 'members', label: T.tabMembers }] : []),
                    { value: 'contact', label: T.tabContact },
                  ]}
                />
              </div>
            )}

            {mode === 'details' && (
              <div className="flex items-center gap-1.5 px-3 pb-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => setTab('contact')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-meta font-semibold text-[var(--text-main)]"
                >
                  <IdCard className="w-3.5 h-3.5" />
                  بطاقة جهة الاتصال
                </button>
                <button
                  type="button"
                  onClick={() => setMode('tasks')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-meta font-semibold text-[var(--text-main)]"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                  مهمة مرتبطة
                </button>
                {onExportChat && (
                  <button
                    type="button"
                    onClick={onExportChat}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-meta font-semibold text-[var(--text-main)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    تصدير المحادثة
                  </button>
                )}
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 pb-6 space-y-3">
              {mode === 'tasks' ? (
                tasksSection ?? (
                  <p className="text-meta leading-relaxed text-[var(--text-muted)] text-center px-2 py-4">
                    {T.tasksPreparing}
                  </p>
                )
              ) : tab === 'conversation' ? (
                <>
                  <SlaCard conv={conv} />

                  {/* خصائص المحادثة (محاكاة المالك): الصندوق منظور
                      القراءة — لا صفّ خط إطلاقاً (قاعدته) */}
                  <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                    <div className="px-3.5 pt-3 pb-1">
                      <h3 className="text-list font-bold text-[var(--text-main)]">خصائص المحادثة</h3>
                    </div>
                    <InfoRow icon={<MessageSquare className="w-3.5 h-3.5" />} label="الصندوق">
                      {inboxName || '—'}
                    </InfoRow>
                    <InfoRow icon={<MessageSquare className="w-3.5 h-3.5" />} label="عدد الرسائل">
                      {activity.properties ? activity.properties.messageCount : '—'}
                    </InfoRow>
                    <InfoRow icon={<Clock className="w-3.5 h-3.5" />} label="مهلة الرد (SLA)">
                      {conv.last_customer_message_timestamp && slaAppliesTo(conv.status)
                        ? 'مهلة نشطة — بانتظار رد الفريق'
                        : 'لا مهلة نشطة — آخر رسالة من الفريق'}
                    </InfoRow>
                    <InfoRow icon={<History className="w-3.5 h-3.5" />} label="آخر نشاط">
                      {activity.properties?.lastActivityAt
                        ? new Date(activity.properties.lastActivityAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
                        : '—'}
                    </InfoRow>
                    <InfoRow icon={<Users className="w-3.5 h-3.5" />} label="النوع">
                      {conv.is_group ? 'مجموعة' : 'فردية'}
                    </InfoRow>
                  </section>

                  {actions && (
                    <SectionCard icon={<SlidersHorizontal className="w-4 h-4" />} title={T.controlsTitle}>
                      <div className="flex flex-col items-stretch gap-2 [&>*]:min-w-0">{actions}</div>
                    </SectionCard>
                  )}

                  <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                    {/* قاعدة المالك 2026-12-01: لا يُكتب الخط إطلاقاً في أسطح
                        القراءة — الخط لاختيار الإرسال في المؤلّف فقط، ومنظور
                        القراءة للصناديق. لذلك لا صفّ «الخط» هنا ولا صفّ خطوط
                        مشتركة، لأي محادثة. */}
                    <InfoRow icon={<UserPlus className="w-3.5 h-3.5" />} label={T.assignedTo}>
                      {conv.assigned_staff_name || T.unassigned}
                    </InfoRow>
                    <InfoRow icon={<ShieldCheck className="w-3.5 h-3.5" />} label={T.replyRight}>
                      {conv.assigned_staff_name && conv.assigned_staff_name !== currentUserName
                        ? T.replySuggestOnly
                        : T.replyFull}
                    </InfoRow>
                    {/* فصل الخصائص (2026-12-01): المفضلة خاصية جهة
                        اتصال — انتقلت لتبويب «جهة الاتصال» كزرّ تبديل،
                        ولم تعد تظهر ضمن خصائص المحادثة. */}
                    <InfoRow icon={<Lock className="w-3.5 h-3.5" />} label={AR.list.pinned}>
                      {pinnedCount > 0 ? `${pinnedCount} / 5` : '—'}
                    </InfoRow>
                  </section>

                  {/* تصنيفات المحادثة — قوائم متسلسلة (محاكاة المالك):
                      وسم واحد لكل تصنيف بقائمته، و«غير محدد» = بلا وسم.
                      الإسناد فقط — تعريفات الوسوم لا تُمسّ أبداً. */}
                  <SectionCard icon={<Tag className="w-4 h-4" />} title="تصنيفات المحادثة">
                    <div className="space-y-2.5">
                      {tagCategories
                        .filter((c) => c.scope !== 'contact')
                        .slice()
                        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
                        .map((cat, idx) => {
                          const catTags = dbTags.filter((t) => (t.category_key || 'general') === cat.key);
                          if (catTags.length === 0) return null;
                          const currentName = effectiveTags.find((n) => catTags.some((t) => t.name === n));
                          const current = currentName ? catTags.find((t) => t.name === currentName) : null;
                          return (
                            <label key={cat.key} className="block">
                              <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">
                                {String(idx + 1).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d])} · {cat.name_ar}
                              </span>
                              <select
                                value={current?.id || ''}
                                onChange={(e) => void handleClassificationChange(cat.key, e.target.value)}
                                className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 text-list text-[var(--text-main)] outline-none"
                              >
                                <option value="">— غير محدد —</option>
                                {catTags.map((t) => (
                                  <option key={t.id} value={t.id}>{t.name}</option>
                                ))}
                              </select>
                            </label>
                          );
                        })}
                      {(() => {
                        const categorizedNames = new Set(
                          tagCategories.flatMap((c) => dbTags.filter((t) => (t.category_key || 'general') === c.key).map((t) => t.name))
                        );
                        const rest = effectiveTags.filter((n) => !categorizedNames.has(n));
                        if (rest.length === 0) return null;
                        return (
                          <div className="flex gap-1.5 flex-wrap pt-1">
                            {rest.map((tagName) => {
                              const t = dbTags.find((x) => x.name === tagName);
                              return <TagChip key={tagName} name={tagName} color={t?.hex_color || FALLBACK_TAG_COLOR} />;
                            })}
                          </div>
                        );
                      })()}
                    </div>
                  </SectionCard>

                  {/* الملاحظات الداخلية للمحادثة — لا تصل للعميل أبداً */}
                  <SectionCard icon={<NotebookPen className="w-4 h-4" />} title="ملاحظات داخلية — لا تصل للعميل">
                    <div className="space-y-2">
                      {internalNotes.length > 0 ? (
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {internalNotes.map((n) => (
                            <div
                              key={n.id}
                              className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-2.5 py-2 text-xs text-[var(--text-main)]"
                            >
                              <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] mb-0.5">
                                <span className="font-bold">{n.author_name || 'موظف'}</span>
                                <span>{new Date(n.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
                              </div>
                              <p className="whitespace-pre-wrap leading-relaxed">{n.body}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-meta text-[var(--text-muted)]">لا ملاحظات داخلية بعد.</div>
                      )}
                      <textarea
                        dir="rtl"
                        rows={2}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="اكتب ملاحظة داخلية للفريق..."
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 py-1.5 text-xs text-right text-[var(--text-main)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--primary)]"
                      />
                      <p className="text-[10px] text-[var(--text-muted)]">اكتب @ لمنشن زميل — تصله إشارة فورية عند حفظ الملاحظة.</p>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!noteDraft.trim() || savingNote}
                        onClick={handleAddInternalNote}
                        className="w-full"
                      >
                        {savingNote ? 'جاري الحفظ...' : 'إضافة ملاحظة داخلية'}
                      </Button>
                    </div>
                  </SectionCard>

                  {/* معرض الوسائط والروابط والمستندات (بند 1): من
                      الرسائل المخزّنة بعدّادات — يحل محل شبكة الوسائط
                      المحمّلة فقط */}
                  <MediaGallerySection chatJid={conv.chat_jid} onMediaItemClick={onMediaItemClick} />
                </>
              ) : tab === 'participants' ? (
                /* ─── تبويب المشاركون والطلبات (محاكاة المالك) ─── */
                <>
                  <SectionCard icon={<Users className="w-4 h-4" />} title="المشاركون في هذه المحادثة">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-list font-medium text-[var(--text-main)]">
                          {conv.assigned_staff_name || 'غير مسندة بعد'}
                        </span>
                        <span className="text-meta text-[var(--text-muted)]">المسند إليه (المالك) — قراءة + رد</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                        <span className="text-list font-medium text-[var(--text-main)]">مشرف الصندوق</span>
                        <span className="text-meta text-[var(--text-muted)]">مشاركة قراءة دائمة بحكم الدور</span>
                      </div>
                      {participants.map((pt) => (
                        <div key={pt.staff_id} className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                          <span className="text-list font-medium text-[var(--text-main)]">{pt.full_name}</span>
                          <span className="text-meta text-[var(--text-muted)]">
                            مشاركة — قراءة + رد
                            {pt.created_at ? ` · منذ ${new Date(pt.created_at).toLocaleDateString('ar-SY-u-nu-latn', { dateStyle: 'medium' })}` : ''}
                          </span>
                        </div>
                      ))}
                      <p className="text-meta leading-relaxed text-[var(--text-muted)] border-t border-[var(--border-subtle)] pt-2">
                        الملكية لا تنتقل بالمشاركة — المشارك يردّ باسمه وتوقيعه، وكل منحٍ له مدة انتهاء من سياسات الفتح.
                      </p>
                    </div>
                  </SectionCard>

                  {(onRequestTransfer || onRequestParticipate) && (
                    <SectionCard icon={<Users className="w-4 h-4" />} title="طلبات الزملاء">
                      <div className="flex flex-col gap-2">
                        {onRequestTransfer && (
                          <Button variant="secondary" size="sm" onClick={onRequestTransfer} className="w-full justify-start gap-2">
                            <ArrowLeftRight className="w-4 h-4" />
                            طلب نقل
                          </Button>
                        )}
                        {onRequestParticipate && (
                          <Button variant="secondary" size="sm" onClick={onRequestParticipate} className="w-full justify-start gap-2">
                            <UserPlus className="w-4 h-4" />
                            طلب مشاركة
                          </Button>
                        )}
                        <p className="text-meta leading-relaxed text-[var(--text-muted)]">
                          النقل يغيّر المسنَد إليه بعد موافقة المشرف، والمشاركة تُبقي الإسناد كما هو وتضيف زميلاً مشاركاً.
                        </p>
                      </div>
                    </SectionCard>
                  )}

                  <SectionCard icon={<History className="w-4 h-4" />} title="طلبات مرتبطة">
                    <div className="space-y-2">
                      {linkedRequests.length > 0 ? (
                        linkedRequests.map((r: any) => (
                          <div key={r.id} className="flex items-center justify-between gap-2">
                            <span className="text-list text-[var(--text-main)]">
                              {r.type_label || r.type || 'طلب'}
                              {r.target_name ? ` — إلى ${r.target_name}` : ''}
                            </span>
                            <span className="text-meta text-[var(--text-muted)]">
                              {r.expired
                                ? 'منتهي'
                                : r.status === 'approved'
                                  ? 'معتمد'
                                  : r.status === 'rejected'
                                    ? 'مرفوض'
                                    : 'معلّق'}
                              {' · '}
                              {new Date(r.created_at).toLocaleDateString('ar-SY-u-nu-latn', { dateStyle: 'medium' })}
                            </span>
                          </div>
                        ))
                      ) : (
                        <span className="text-meta text-[var(--text-muted)]">لا طلبات مرتبطة بهذه المحادثة بعد.</span>
                      )}
                      <p className="text-meta leading-relaxed text-[var(--text-muted)]">
                        طلبات المشاركة المعلّقة تنتهي تلقائياً بعد 24 ساعة إن لم تُحسم.
                      </p>
                    </div>
                  </SectionCard>
                </>
              ) : tab === 'activity' ? (
                /* ─── تبويب سجل النشاط (محاكاة المالك — البند الأول) ─── */
                <SectionCard icon={<History className="w-4 h-4" />} title="سجل نشاط المحادثة">
                  {activity.events.length > 0 ? (
                    <div className="space-y-0">
                      {activity.events.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-baseline justify-between gap-3 border-t border-dashed border-[var(--border-subtle)] py-2 first:border-t-0 first:pt-0 last:pb-0"
                        >
                          <span className="text-list text-[var(--text-main)]">{activityEventLabel(ev)}</span>
                          <span className="shrink-0 text-meta text-[var(--text-muted)]">
                            {new Date(ev.at).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className="text-meta text-[var(--text-muted)]">
                      لا أحداث مسجلة بعد.
                    </span>
                  )}
                </SectionCard>
              ) : tab === 'resolution' ? (
                /* ─── تبويب الحلّ و CSAT (محاكاة المالك) ─── */
                <>
                  <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                    <div className="px-3.5 pt-3 pb-1">
                      <h3 className="text-list font-bold text-[var(--text-main)]">حالة المحادثة</h3>
                    </div>
                    <InfoRow icon={<ShieldCheck className="w-3.5 h-3.5" />} label="الحالة">
                      {statusLabel(conv.status) || activityStatusLabel(conv.status)}
                    </InfoRow>
                    <InfoRow icon={<UserPlus className="w-3.5 h-3.5" />} label={T.assignedTo}>
                      {conv.assigned_staff_name || T.unassigned}
                    </InfoRow>
                    <p className="px-3.5 py-2.5 text-meta leading-relaxed text-[var(--text-muted)]">
                      «محلولة» لا تُنفَّذ مباشرة — من قسم التحكّم في تبويب التفاصيل: طلب حلّ، ثم موافقة مشرف، ثم يُرسل قالب رضا العميل المفعّل داخل المحادثة.
                    </p>
                  </section>
                                    {/* ChatHUB v2 بند 4ب: رضا العميل — القالب النشط وآخر ردّ */}
                  <SectionCard icon={<Star className="w-4 h-4" />} title="رضا العميل (CSAT)">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-meta font-semibold text-[var(--text-muted)]">القالب النشط</span>
                        <span className="text-list font-medium text-[var(--text-main)]">
                          {csatActive ? csatActive.nameAr : '—'}
                        </span>
                      </div>
                      {csatActive && csatActive.options.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {csatActive.options.map((label) => (
                            <span
                              key={label}
                              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--card-surface)] border border-[var(--border-subtle)] text-[var(--text-main)]"
                            >
                              {label}
                            </span>
                          ))}
                        </div>
                      )}

                      {csatTemplates.length > 1 && csatConfig && (
                        <label className="block">
                          <span className="mb-1 block text-meta font-semibold text-[var(--text-muted)]">القالب المفعّل — يختاره المدير/المشرف ويُرسل فعليًا عند الحلّ</span>
                          <select
                            value={csatConfig.active || ''}
                            onChange={(e) => void handleCsatActivate(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 text-list text-[var(--text-main)] outline-none"
                          >
                            {csatTemplates.map((t) => (
                              <option key={t.key} value={t.key}>{t.nameAr}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <div className="border-t border-[var(--border-subtle)] pt-2">
                        <span className="block text-meta font-semibold text-[var(--text-muted)] mb-1">آخر ردّ من العميل</span>
                        {!csatLoaded ? (
                          <span className="text-meta text-[var(--text-muted)]">جارٍ التحميل…</span>
                        ) : csatLast ? (
                          <span className="text-list text-[var(--text-main)]">
                            <b>{csatLast.raw_label || csatLast.state_key || '—'}</b>
                            {typeof csatLast.score === 'number' && (
                              <span className="text-[var(--text-muted)]"> · الدرجة {csatLast.score}/5</span>
                            )}
                            {csatLast.nps_category && (
                              <span className="text-[var(--text-muted)]"> · NPS: {csatLast.nps_category}</span>
                            )}
                            <span className="block text-meta text-[var(--text-muted)] mt-0.5">
                              {new Date(csatLast.created_at).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}
                            </span>
                          </span>
                        ) : (
                          <span className="text-meta text-[var(--text-muted)]">لا ردّ رضا مسجل لهذه المحادثة بعد.</span>
                        )}
                      </div>
                    </div>
                  </SectionCard>
                </>
              ) : tab === 'members' ? (
                /* ─── تبويب الأعضاء (للمجموعات) ─── */
                <>
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                  <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1">
                    <h3 className="flex items-center gap-1.5 text-list font-bold text-[var(--text-main)]">
                      <span className="text-[var(--text-muted)]"><Users className="w-4 h-4" /></span>
                      {T.tabMembers}
                      {conv.participant_count ? ` (${conv.participant_count})` : members ? ` (${members.length})` : ''}
                    </h3>
                  </div>
                  <div className="pb-2">
                    {membersState === 'loading' && (
                      <p className="px-3.5 py-4 text-meta text-[var(--text-muted)] text-center">{T.membersLoading}</p>
                    )}
                    {membersState === 'error' && (
                      <p className="px-3.5 py-4 text-meta text-[var(--text-muted)] text-center">{T.membersError}</p>
                    )}
                    {membersState === 'done' && (members?.length || 0) === 0 && (
                      <p className="px-3.5 py-4 text-meta text-[var(--text-muted)] text-center">{T.membersEmpty}</p>
                    )}
                    {(members || []).map((m) => {
                      const name = m.display_name || m.participant_name || m.phone_number || m.participant_jid;
                      const rowInner = (
                        <>
                          <Avatar name={name} src={m.avatar_url || undefined} size={34} />
                          <span className="flex-1 min-w-0 text-start">
                            <span className="block truncate text-list font-medium text-[var(--text-main)]">{name}</span>
                            <span className="block truncate text-meta text-[var(--text-muted)]">
                              {m.phone_number ? (
                                <bdi dir="ltr" className="font-mono">{`+${m.phone_number}`}</bdi>
                              ) : (
                                T.lidAccount
                              )}
                            </span>
                          </span>
                          {m.is_super_admin ? (
                            <Badge tone="brand">{T.memberSuperAdmin}</Badge>
                          ) : m.is_admin ? (
                            <Badge tone="neutral">{T.memberAdmin}</Badge>
                          ) : null}
                          {(m.is_our_line === true || m.is_our_line === 'true') && (
                            <Badge tone="ok">{m.our_line_title || T.ourLine}</Badge>
                          )}
                        </>
                      );
                      return m.phone_number ? (
                        <Button
                          key={m.participant_jid}
                          variant="ghost"
                          className="flex w-full items-center gap-2.5 px-3.5 py-2 h-auto min-h-[44px] justify-start"
                          onClick={(e) => {
                            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                            setMemberMenu({
                              m,
                              top: Math.min(r.bottom + 4, window.innerHeight - 320),
                              left: Math.max(8, Math.min(r.left, window.innerWidth - 248)),
                            });
                          }}
                        >
                          {rowInner}
                        </Button>
                      ) : (
                        <div key={m.participant_jid} className="flex w-full items-center gap-2.5 px-3.5 py-2 min-h-[44px]">
                          {rowInner}
                        </div>
                      );
                    })}
                  </div>
                </section>
                {/* إدارة المجموعة من داخل المحادثة (بندا 2 و8) */}
                <GroupAdminSection
                  chatJid={conv.chat_jid}
                  canManage={!!canManageGroup}
                  onMembersChanged={() => {
                    setMembers(null);
                    setMembersState('idle');
                    setMembersNonce((n) => n + 1);
                  }}
                />
                </>
              ) : (
                /* ─── تبويب جهة الاتصال (للفردية) ─── */
                <>
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3.5 py-4 flex flex-col items-center text-center gap-2">
                    {/* إصلاح تداخل الترويسة: الصورة زرّ وحدها، والاسم
                        والرقم كتلتان مستقلتان في التدفق الطبيعي بسطرين
                        منفصلين وتباعد مريح — لا يمكن أن يتداخلا مهما
                        طال الاسم العربي أو الرقم الدولي */}
                    <Button
                      variant="ghost"
                      aria-label={T.openCardHint}
                      onClick={() =>
                        setCardTarget({
                          jid: conv.chat_jid,
                          phoneOrJid: conv.phone_or_jid,
                          fallbackName: displayName,
                          avatarUrl: effContact?.avatar_url || conv.avatar_url,
                        })
                      }
                      className="h-auto rounded-full p-0"
                    >
                      <span className="relative block">
                        {effContact?.avatar_url || conv.avatar_url ? (
                          <Avatar name={displayName} src={effContact?.avatar_url || conv.avatar_url} size={64} />
                        ) : (
                          <span className="w-16 h-16 rounded-[34%] bg-[var(--card-surface)] border border-[var(--border-subtle)] flex items-center justify-center font-bold text-xl text-[var(--text-main)] overflow-hidden">
                            {conv.is_group ? <Users className="w-7 h-7" /> : initialsOrLetter(displayName, conv.avatar_letter)}
                          </span>
                        )}
                      </span>
                    </Button>
                    <b className="block w-full min-w-0 break-words px-1 text-base-ui leading-relaxed text-[var(--text-main)]" style={{ fontFamily: 'var(--font-head)' }}>
                      {displayName && (displayName.startsWith('+') || /^\+?\d+$/.test(displayName.replace(/\s+/g, ''))) ? (
                        <bdi dir="ltr" className="font-mono">{displayName}</bdi>
                      ) : (
                        displayName
                      )}
                    </b>
                    {!conv.is_group && displayPhone && displayPhone !== displayName ? (
                      <span className="mt-0.5 flex items-center gap-1 text-list leading-normal text-[var(--text-muted)]">
                        <bdi dir="ltr" className="font-mono">{displayPhone}</bdi>
                      </span>
                    ) : !conv.is_group && !displayPhone && lid ? (
                      <span className="text-meta text-[var(--text-muted)]">{T.lidUnresolved}</span>
                    ) : null}
                    <span className="flex items-center gap-2 flex-wrap justify-center">
                      {statusLabel(conv.status) && (
                        <span
                          className={`status-chip text-meta px-2 py-0.5 rounded-full font-semibold ${statusBadge(conv.status)}`}
                          style={statusBadgeStyle(conv.status)}
                        >
                          {statusLabel(conv.status)}
                        </span>
                      )}
                      <Badge tone={effSaved ? 'ok' : 'warn'}>{effSaved ? T.savedYes : T.savedNo}</Badge>
                      {lid && resolvedPhone && <Badge tone="neutral">{T.resolvedViaMembers}</Badge>}
                    </span>
                    <small className="text-meta text-[var(--text-muted)]">
                      {conv.is_group ? `${T.groupChat}${conv.participant_count ? ` · ${conv.participant_count} ${T.memberCount}` : ''}` : T.directChat}
                    </small>
                    <Button
                      variant="secondary"
                      className="mt-1.5 min-h-[44px] w-full"
                      onClick={() =>
                        setCardTarget({
                          jid: conv.chat_jid,
                          phoneOrJid: conv.phone_or_jid,
                          fallbackName: displayName,
                          avatarUrl: effContact?.avatar_url || conv.avatar_url,
                          isGroup: conv.is_group || undefined,
                        })
                      }
                    >
                      <IdCard className="w-4 h-4" aria-hidden />
                      {T.fullCard}
                    </Button>
                    {/* فصل الخصائص: المفضلة خاصية الجهة نفسها — زرّ
                        التبديل هنا (بهوية الجهة الموحّدة)، لا في تبويب
                        المحادثة. */}
                    {onToggleContactFavorite && (
                      <Button
                        variant={isFavoriteChat ? 'primary' : 'secondary'}
                        className="mt-1.5 min-h-[44px] w-full"
                        onClick={onToggleContactFavorite}
                        aria-pressed={isFavoriteChat}
                      >
                        <Star className={`w-4 h-4 ${isFavoriteChat ? 'fill-current' : ''}`} aria-hidden />
                        {isFavoriteChat ? 'في المفضلة — إزالة' : 'إضافة للمفضلة'}
                      </Button>
                    )}
                  </div>

                  {!effSaved && (
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3.5 py-3">
                      <p className="flex items-start gap-1.5 text-meta leading-relaxed text-[var(--text-muted)]">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                        {T.unsavedBanner}
                      </p>
                      <Button
                        variant="primary"
                        className="mt-2 min-h-[44px] w-full"
                        disabled={!onQuickSaveContact}
                        onClick={() => void onQuickSaveContact?.()}
                      >
                        <Save className="w-4 h-4" aria-hidden />
                        {T.saveContact}
                      </Button>
                    </div>
                  )}

                  {(effContact || effSaved) && (
                    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                      <InfoRow icon={<UserPlus className="w-3.5 h-3.5" />} label={T.name}>
                        {displayName}
                      </InfoRow>
                      {!conv.is_group && (
                        <InfoRow icon={<Phone className="w-3.5 h-3.5" />} label={T.phone}>
                          {displayPhone ? (
                            <bdi dir="ltr" className="font-mono">{displayPhone}</bdi>
                          ) : (
                            T.lidAccount
                          )}
                        </InfoRow>
                      )}
                      {effContact && (
                        <>
                          <InfoRow icon={<Building2 className="w-3.5 h-3.5" />} label={T.company}>
                            {effContact.company || <span className="text-[var(--text-muted)]">{T.notAdded}</span>}
                          </InfoRow>
                          <InfoRow icon={<MapPin className="w-3.5 h-3.5" />} label={T.city}>
                            {effContact.city || <span className="text-[var(--text-muted)]">{T.notAdded}</span>}
                          </InfoRow>
                          {effContact.district && (
                            <InfoRow icon={<MapPin className="w-3.5 h-3.5" />} label={T.district}>
                              {effContact.district}
                            </InfoRow>
                          )}
                          {effContact.email && (
                            <InfoRow icon={<Mail className="w-3.5 h-3.5" />} label={T.email}>
                              <bdi dir="ltr">{effContact.email}</bdi>
                            </InfoRow>
                          )}
                          <InfoRow icon={<NotebookPen className="w-3.5 h-3.5" />} label={T.notes}>
                            {effContact.notes || <span className="text-[var(--text-muted)]">{T.notAdded}</span>}
                          </InfoRow>
                        </>
                      )}
                    </section>
                  )}

                  {!effContact && !effSaved && (
                    <p className="text-meta leading-relaxed text-[var(--text-muted)] text-center px-2">
                      {T.saveDetailsHint}
                    </p>
                  )}

                  {effContact && contactTags && contactTags.length > 0 && (
                    <SectionCard icon={<Tag className="w-4 h-4" />} title={T.contactTags}>
                      <div className="flex gap-1.5 flex-wrap">
                        {contactTags.map((t) => (
                          <TagChip key={t.id} name={t.name} color={t.color || FALLBACK_TAG_COLOR} />
                        ))}
                      </div>
                    </SectionCard>
                  )}

                  {!conv.is_group && (
                  <SectionCard icon={<MessageSquare className="w-4 h-4" />} title={T.contactLines}>
                    <div className="flex flex-col">
                      {(conv.available_lines && conv.available_lines.length > 0 ? conv.available_lines : [conv.line_id || 'Master']).map(
                        (lineId) => (
                          <div
                            key={lineId}
                            className="flex items-center justify-between gap-2 py-1.5 border-t border-[var(--border-subtle)] first:border-t-0"
                          >
                            <span className="flex items-center gap-2 text-list text-[var(--text-main)] font-medium">
                              <span className={`w-2 h-2 rounded-full ${lineId === conv.line_id ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'}`} aria-hidden />
                              <bdi dir="ltr">{getLineDisplayTitle(lineId)}</bdi>
                            </span>
                            {lineId === conv.line_id && <Badge tone="ok">{T.currentLine}</Badge>}
                          </div>
                        )
                      )}
                    </div>
                  </SectionCard>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </aside>

      {/* بطاقة جهة الاتصال العائمة المشتركة (WP5/WP7) */}
      {/* قائمة عضو المجموعة (محاكاة المالك): لا «نسخ الرقم» في أي
          قائمة — الرقم ظاهر في الصف للعرض فقط */}
      <Menu
        open={memberMenu !== null}
        onClose={() => setMemberMenu(null)}
        ariaLabel="خيارات عضو المجموعة"
        style={memberMenu ? { top: memberMenu.top, left: memberMenu.left, width: 232 } : undefined}
        className="w-[232px]"
      >
        {memberMenu && (
          <div dir="rtl">
            <div className="px-3 pb-1.5 pt-1 text-meta font-semibold text-[var(--text-muted)]">
              عضو المجموعة — {memberMenu.m.display_name || memberMenu.m.participant_name || memberMenu.m.phone_number}
            </div>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2 px-3 py-2 text-list"
              onClick={() => {
                const m = memberMenu.m;
                setMemberMenu(null);
                if (m.phone_number) {
                  setCardTarget({
                    jid: `${m.phone_number}@s.whatsapp.net`,
                    phoneOrJid: `+${m.phone_number}`,
                    fallbackName: m.display_name || m.participant_name || m.phone_number,
                    avatarUrl: m.avatar_url,
                  });
                }
              }}
            >
              معلومات جهة الاتصال
            </Button>
            {onMessageMember && memberMenu.m.phone_number && (
              <Button
                variant="ghost"
                className="w-full justify-start gap-2 px-3 py-2 text-list"
                onClick={() => {
                  const m = memberMenu.m;
                  setMemberMenu(null);
                  onMessageMember(m.phone_number!, m.display_name || m.participant_name || m.phone_number!);
                }}
              >
                مراسلة خاصة
              </Button>
            )}
            {onMentionMember && memberMenu.m.phone_number && (
              <Button
                variant="ghost"
                className="w-full justify-start gap-2 px-3 py-2 text-list"
                onClick={() => {
                  const m = memberMenu.m;
                  setMemberMenu(null);
                  onMentionMember({
                    jid: m.participant_jid,
                    name: m.display_name || m.participant_name || m.phone_number!,
                    phone: m.phone_number,
                  });
                }}
              >
                إشارة @ في المؤلّف
              </Button>
            )}
            {canManageGroup && memberMenu.m.phone_number && !memberMenu.m.is_super_admin && (
              <>
                {!memberMenu.m.is_admin ? (
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-2 px-3 py-2 text-list"
                    onClick={() => { const m = memberMenu.m; setMemberMenu(null); void handleMemberManage('promote', m); }}
                  >
                    ترقية إلى مشرف مجموعة
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    className="w-full justify-start gap-2 px-3 py-2 text-list"
                    onClick={() => { const m = memberMenu.m; setMemberMenu(null); void handleMemberManage('demote', m); }}
                  >
                    إزالة الإشراف
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="w-full justify-start gap-2 px-3 py-2 text-list text-rose-300"
                  onClick={() => { const m = memberMenu.m; setMemberMenu(null); void handleMemberManage('remove', m); }}
                >
                  إزالة من المجموعة
                </Button>
              </>
            )}
          </div>
        )}
      </Menu>

      {cardTarget && conv && (
        <ContactCard
          key={cardTarget.jid}
          open={!!cardTarget}
          onClose={() => setCardTarget(null)}
          jid={cardTarget.jid}
          phoneOrJid={cardTarget.phoneOrJid}
          fallbackName={cardTarget.fallbackName}
          avatarUrl={cardTarget.avatarUrl}
          isGroup={cardTarget.isGroup}
          onChanged={handleCardChanged}
        />
      )}
    </>
  );
}
