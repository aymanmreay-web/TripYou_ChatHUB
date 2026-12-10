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
  ArrowLeftRight, Building2, Clock, FileText, IdCard, Image as ImageIcon, Info, Lock,
  Mail, MapPin, MessageSquare, Music, NotebookPen, Phone, Save, ShieldCheck,
  SlidersHorizontal, Star, Tag, UserPlus, Users, Video, X,
} from 'lucide-react';
import { ConversationItem } from '../../types';
import { initialsOrLetter } from '../../lib/nameUtils';
import { statusBadge, statusBadgeStyle, statusLabel, slaAppliesTo, slaLevelFor, SLA_CRITICAL_MIN } from '../../lib/inbox/uiMaps';
import { isLidJid } from '../../lib/contacts/phoneMatch';
import { SlaTimer } from './SlaTimer';
import { ContactCard, type ContactCardChange, type ContactCardContact } from './ContactCard';
import { Avatar, Badge, Button, IconButton, Segmented, TagChip } from '../ui';
import { notify } from '../overlay/notify';
import { AR } from '../../lib/i18n/ar';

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
  dbTags: { id: string; name: string; hex_color: string }[];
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
  onRequestTransfer, onRequestParticipate,
}: ConversationInfoPanelProps) {
  // FIX-INBOX-2: وضع العمود — «تفاصيل المحادثة» أو «مهام المحادثة» المفتوحة
  const [mode, setMode] = useState<'details' | 'tasks'>('details');
  const [tab, setTab] = useState<'conversation' | 'party'>('conversation');
  const [side, setSide] = useState<'end' | 'start'>('end');
  const [mediaExpanded, setMediaExpanded] = useState(false);
  const [members, setMembers] = useState<GroupMember[] | null>(null);
  const [internalNotes, setInternalNotes] = useState<{ id: string; body: string; created_at: string; author_name: string | null }[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [participants, setParticipants] = useState<{ staff_id: string; full_name: string }[]>([]);
  // ChatHUB v2 بند 4ب: حالة رضا العميل — القالب النشط من إعدادات CSAT
  // وآخر ردّ عميل لهذه المحادثة من مسار القراءة المخصص.
  const [csatActive, setCsatActive] = useState<{ nameAr: string; options: string[] } | null>(null);
  const [csatLast, setCsatLast] = useState<{
    raw_label: string | null; score: number | null; nps_category: string | null;
    state_key: string | null; created_at: string;
  } | null>(null);
  const [csatLoaded, setCsatLoaded] = useState(false);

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
    fetch(`/api/conversations/csat?chat_jid=${encodeURIComponent(conv.chat_jid)}&instance=${encodeURIComponent(inst)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        setCsatLast(d?.response ?? null);
        setCsatLoaded(true);
      })
      .catch(() => { if (!cancelled) setCsatLoaded(true); });
    return () => { cancelled = true; };
  }, [open, conv?.chat_jid, conv?.line_id]);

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
    if (!open || tab !== 'party' || !conv?.is_group) return;
    if (membersRequestedFor.current === conv.chat_jid) return;
    membersRequestedFor.current = conv.chat_jid;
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
  }, [open, tab, conv?.is_group, conv?.chat_jid]);

  // وسوم الجهة (قراءة فقط هنا — التعديل في البطاقة) عند فتح تبويب الجهة
  useEffect(() => {
    if (!open || tab !== 'party' || conv?.is_group || !effContact?.id || contactTags !== null) return;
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
                  onChange={(v) => setTab(v)}
                  options={[
                    { value: 'conversation', label: T.tabConversation },
                    { value: 'party', label: conv.is_group ? T.tabMembers : T.tabContact },
                  ]}
                />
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

                  {actions && (
                    <SectionCard icon={<SlidersHorizontal className="w-4 h-4" />} title={T.controlsTitle}>
                      <div className="flex flex-col items-stretch gap-2 [&>*]:min-w-0">{actions}</div>
                    </SectionCard>
                  )}

                  <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                    <InfoRow icon={<MessageSquare className="w-3.5 h-3.5" />} label={T.line}>
                      <bdi dir="ltr">{getLineDisplayTitle(conv.line_id || 'Master')}</bdi>
                    </InfoRow>
                    <InfoRow icon={<UserPlus className="w-3.5 h-3.5" />} label={T.assignedTo}>
                      {conv.assigned_staff_name || T.unassigned}
                    </InfoRow>
                    <InfoRow icon={<ShieldCheck className="w-3.5 h-3.5" />} label={T.replyRight}>
                      {conv.assigned_staff_name && conv.assigned_staff_name !== currentUserName
                        ? T.replySuggestOnly
                        : T.replyFull}
                    </InfoRow>
                    {conv.available_lines && conv.available_lines.length > 1 && (
                      <InfoRow icon={<MessageSquare className="w-3.5 h-3.5" />} label={T.sharedLines}>
                        <bdi dir="ltr">{conv.available_lines.map((l) => getLineDisplayTitle(l)).join(' • ')}</bdi>
                      </InfoRow>
                    )}
                    <InfoRow
                      icon={<Star className={`w-3.5 h-3.5 ${isFavoriteChat ? 'fill-amber-400 text-amber-400' : ''}`} />}
                      label={T.favorite}
                    >
                      {isFavoriteChat ? T.isFavorite : T.notFavorite}
                    </InfoRow>
                    <InfoRow icon={<Lock className="w-3.5 h-3.5" />} label={AR.list.pinned}>
                      {pinnedCount > 0 ? `${pinnedCount} / 5` : '—'}
                    </InfoRow>
                  </section>

                  <SectionCard icon={<Tag className="w-4 h-4" />} title={T.convTags}>
                    <div className="flex gap-1.5 flex-wrap">
                      {(conv.tags || []).length > 0 ? (
                        (conv.tags || []).map((tagName) => {
                          const t = dbTags.find((x) => x.name === tagName);
                          return <TagChip key={tagName} name={tagName} color={t?.hex_color || FALLBACK_TAG_COLOR} />;
                        })
                      ) : (
                        <span className="text-meta text-[var(--text-muted)]">{T.noConvTags}</span>
                      )}
                    </div>
                  </SectionCard>

                  {/* المشاركون في المحادثة (دون تغيير المسنَد إليه) */}
                  <SectionCard icon={<Users className="w-4 h-4" />} title="المشاركون في المحادثة">
                    {participants.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {participants.map((p) => (
                          <span
                            key={p.staff_id}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--card-surface)] border border-[var(--border-subtle)] text-[var(--text-main)]"
                          >
                            <span>🤝</span>
                            <span>{p.full_name}</span>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-meta text-[var(--text-muted)]">لا مشاركون بعد — المسنَد إليه فقط</span>
                    )}
                  </SectionCard>

                  {/* ChatHUB v2 بند 4أ: طلبات الزملاء — نقل المحادثة لزميل
                      أو مشاركة زميل فيها (نفس حوار الطلبات القائم) */}
                  {(onRequestTransfer || onRequestParticipate) && (
                    <SectionCard icon={<Users className="w-4 h-4" />} title="طلبات الزملاء">
                      <div className="flex flex-col gap-2">
                        {onRequestTransfer && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={onRequestTransfer}
                            className="w-full justify-start gap-2"
                          >
                            <ArrowLeftRight className="w-4 h-4" />
                            نقل لزميل
                          </Button>
                        )}
                        {onRequestParticipate && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={onRequestParticipate}
                            className="w-full justify-start gap-2"
                          >
                            <UserPlus className="w-4 h-4" />
                            مشاركة زميل
                          </Button>
                        )}
                        <p className="text-meta leading-relaxed text-[var(--text-muted)]">
                          النقل يغيّر المسنَد إليه بعد موافقة المشرف، والمشاركة تُبقي الإسناد كما هو وتضيف زميلاً مشاركاً.
                        </p>
                      </div>
                    </SectionCard>
                  )}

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
                              {new Date(csatLast.created_at).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' })}
                            </span>
                          </span>
                        ) : (
                          <span className="text-meta text-[var(--text-muted)]">لا ردّ رضا مسجل لهذه المحادثة بعد.</span>
                        )}
                      </div>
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

                  {media.length > 0 && (
                    <SectionCard
                      icon={<ImageIcon className="w-4 h-4" />}
                      title={T.mediaTitle}
                      extra={
                        media.length > 8 ? (
                          <Button variant="ghost" onClick={() => setMediaExpanded((v) => !v)} className="h-auto px-2 py-1 text-meta">
                            {mediaExpanded ? T.showLess : T.showAll}
                          </Button>
                        ) : undefined
                      }
                    >
                      <div className="grid grid-cols-4 gap-1.5">
                        {shownMedia.map((m) => {
                          const clickable = (m.kind === 'image' || m.kind === 'video') && !!onMediaItemClick;
                          const inner =
                            m.kind === 'image' ? (
                              <img src={m.thumbUrl || m.url} alt={T.mediaImage} className="w-full h-full object-cover" loading="lazy" />
                            ) : (
                              <span className="w-full h-full flex items-center justify-center bg-[var(--card-surface)] text-[var(--text-muted)]">
                                {m.kind === 'video' ? <Video className="w-5 h-5" /> : m.kind === 'document' ? <FileText className="w-5 h-5" /> : m.kind === 'audio' ? <Music className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
                              </span>
                            );
                          return clickable ? (
                            <Button
                              key={m.id}
                              variant="ghost"
                              aria-label={m.kind === 'video' ? T.mediaVideo : T.mediaImage}
                              onClick={() => onMediaItemClick?.(m)}
                              className="aspect-square h-auto w-full overflow-hidden rounded-lg p-0"
                            >
                              {inner}
                            </Button>
                          ) : (
                            <div key={m.id} className="aspect-square overflow-hidden rounded-lg">
                              {inner}
                            </div>
                          );
                        })}
                        {!mediaExpanded && media.length > 8 && (
                          <div className="aspect-square rounded-lg bg-[var(--card-surface)] flex items-center justify-center text-list font-bold text-[var(--text-muted)]">
                            +{media.length - 8}
                          </div>
                        )}
                      </div>
                      <p className="mt-2 text-meta text-[var(--text-muted)]">
                        {T.mediaFromLoaded} · {media.length}
                      </p>
                    </SectionCard>
                  )}
                </>
              ) : conv.is_group ? (
                /* ─── تبويب الأعضاء (للمجموعات — يحلّ محلّ تبويب الجهة) ─── */
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
                  <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1">
                    <h3 className="flex items-center gap-1.5 text-list font-bold text-[var(--text-main)]">
                      <span className="text-[var(--text-muted)]"><Users className="w-4 h-4" /></span>
                      {T.tabMembers}
                      {members ? ` (${members.length})` : conv.participant_count ? ` (${conv.participant_count})` : ''}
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
                          onClick={() =>
                            setCardTarget({
                              jid: `${m.phone_number}@s.whatsapp.net`,
                              phoneOrJid: `+${m.phone_number}`,
                              fallbackName: name,
                              avatarUrl: m.avatar_url,
                            })
                          }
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
              ) : (
                /* ─── تبويب جهة الاتصال (للفردية) ─── */
                <>
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3.5 py-4 flex flex-col items-center text-center gap-1.5">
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
                      className="h-auto flex-col gap-1.5 px-3 py-1"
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
                      <b className="block text-base-ui text-[var(--text-main)] leading-snug" style={{ fontFamily: 'var(--font-head)' }}>
                        {displayName && (displayName.startsWith('+') || /^\+?\d+$/.test(displayName.replace(/\s+/g, ''))) ? (
                          <bdi dir="ltr" className="font-mono">{displayName}</bdi>
                        ) : (
                          displayName
                        )}
                      </b>
                    </Button>
                    {displayPhone && displayPhone !== displayName ? (
                      <span className="flex items-center gap-1 text-list text-[var(--text-muted)]">
                        <bdi dir="ltr" className="font-mono">{displayPhone}</bdi>
                      </span>
                    ) : !displayPhone && lid ? (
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
                        })
                      }
                    >
                      <IdCard className="w-4 h-4" aria-hidden />
                      {T.fullCard}
                    </Button>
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
                      <InfoRow icon={<Phone className="w-3.5 h-3.5" />} label={T.phone}>
                        {displayPhone ? (
                          <bdi dir="ltr" className="font-mono">{displayPhone}</bdi>
                        ) : (
                          T.lidAccount
                        )}
                      </InfoRow>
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
                </>
              )}
            </div>
          </>
        )}
      </aside>

      {/* بطاقة جهة الاتصال العائمة المشتركة (WP5/WP7) */}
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
