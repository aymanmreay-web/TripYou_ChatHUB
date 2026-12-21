'use client';

/**
 * ورقة تفاصيل المحادثة للجوال (PWA-1 / W-04.3 + W-04.5):
 * تستضيف ConversationInfoPanel نفسه (لوحة WP7) داخل ورقة سفلية ~92%
 * بعرض كامل — مفتاح «تفاصيل المحادثة | مهام المحادثة» داخل اللوحة
 * نفسها كما بناه FIX-INBOX-2، وقسم المهام هو UpcomingTasksCard نفسه
 * مربوطاً بمعرّف صف القاعدة الحقيقي (db_id).
 *
 * عقدة actions («التحكم بالمحادثة») تُبنى هنا بعناصر لمسية وتستدعي
 * نفس مسارات سطح المكتب: إسناد (مدير فقط)، حالة من تعريفات القاعدة
 * («محلولة» = طلب حلّ CSAT-1 لا حلّ مباشر)، وسوم عبر TagPicker
 * المشترك بمسودة + حفظ، مفضلة، تثبيت/أرشفة (WP8/WP9).
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus, CheckCircle2, RefreshCw, Tags, Star, Pin, PinOff, Archive,
  ArchiveRestore, ChevronLeft, X,
} from 'lucide-react';
import type { ConversationItem, ConversationStatus } from '../../types';
import { AR } from '../../lib/i18n/ar';
import { toast } from '../common/Toaster';
import { statusLabel, STATUS_META } from '../../lib/inbox/uiMaps';
import { ConversationInfoPanel, type PanelContactInfo, type PanelMediaItem } from '../inbox/ConversationInfoPanel';
import { ThemeShortcutActions } from '../inbox/ChatThemeShortcut';

import type { ContactCardChange } from '../inbox/ContactCard';
import { UpcomingTasksCard } from '../tasks/UpcomingTasksCard';
import { TagPicker } from '../tags/TagPicker';
import type { CategorizedTag } from '../../lib/tags/grouping';
import type { MobileInboxData } from './useMobileInboxData';
import { isContactFavorited } from '../../lib/inbox/contactFavorite';
import { MobileSheet } from './MobileSheet';
import { useOverlay } from '../overlay/OverlayProvider';
import { formatChatTranscript, downloadTextFile } from '../../lib/inbox/exportChat';
import { Download, Eraser } from 'lucide-react';

interface MobileConversationDetailsProps {
  open: boolean;
  onClose: () => void;
  data: MobileInboxData;
  pinnedCount: number;
  onMediaItemClick: (item: PanelMediaItem) => void;
  onConversationAction: (item: ConversationItem, action: 'pin' | 'unpin' | 'archive' | 'unarchive') => void;
  /** بندا 3 و4: سمة المحادثة الحالية + تغييرها (تُطبَّق على الخيط) */
  chatThemeKey?: string;
  onThemeChange?: (key: string) => void;
  /** إشارة @ لعضو مجموعة في مؤلّف المحادثة */
  onMentionMember?: (m: { jid: string; name: string; phone: string | null }) => void;
}

export function MobileConversationDetails({
  open, onClose, data, pinnedCount, onMediaItemClick, onConversationAction,
  chatThemeKey, onThemeChange, onMentionMember,
}: MobileConversationDetailsProps) {
  const conv = data.activeConversation;
  const { ask } = useOverlay();
  const [isContactSaved, setIsContactSaved] = useState(false);
  const [contactInfo, setContactInfo] = useState<PanelContactInfo | null>(null);
  const [resolvedPhone, setResolvedPhone] = useState<string | null>(null);

  // فحص الجهة المحفوظة — نفس نقطة /api/contacts/check في سطح المكتب
  useEffect(() => {
    if (!conv?.chat_jid) {
      setIsContactSaved(false);
      setContactInfo(null);
      setResolvedPhone(null);
      return;
    }
    let alive = true;
    fetch(`/api/contacts/check?jid=${encodeURIComponent(conv.chat_jid)}&phone=${encodeURIComponent(conv.phone_or_jid || '')}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { saved: false }))
      .then((json) => {
        if (!alive) return;
        setIsContactSaved(!!json.saved);
        setContactInfo(json.contact || null);
        setResolvedPhone(json.resolved_phone || null);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [conv?.chat_jid, conv?.phone_or_jid]);

  const panelMediaItems = useMemo<PanelMediaItem[]>(
    () =>
      (data.messages || [])
        .filter(
          (m: any) =>
            m.media_url &&
            (m.media_type === 'image' || m.media_type === 'video' || m.media_type === 'document' || m.media_type === 'audio')
        )
        .slice(-120)
        .map((m: any) => ({
          id: String(m.id),
          kind: m.media_type as PanelMediaItem['kind'],
          url: m.media_url as string,
          thumbUrl: m.thumbnail_url || null,
        })),
    [data.messages]
  );

  const handleQuickSaveContact = async () => {
    if (!conv) return;
    try {
      const lineName = conv.line_id || 'Master';
      const isGroup = conv.is_group || conv.chat_jid.includes('@g.us');
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: conv.title,
          // الرقم الحقيقي المحلول أو لا رقم إطلاقاً (قرار المالك
          // 2026-12-01): أرقام المعرّف المشفّر لا تُحفَظ كرقم أبداً.
          primary_phone: isGroup
            ? conv.chat_jid
            : resolvedPhone || (conv.chat_jid.endsWith('@lid') ? undefined : conv.phone_or_jid || undefined),
          wa_jid: conv.chat_jid,
          entity_type: isGroup ? 'group' : 'individual',
          commercial_role: isGroup ? 'b2b' : 'b2c',
          source: 'evolution',
          source_detail: 'evolution:' + lineName,
          tags: isGroup ? ['مجموعة واتساب'] : [],
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setIsContactSaved(true);
        toast({ title: json.is_merged ? 'جهة مسجلة مسبقاً — تم تحديث بياناتها' : `تم حفظ "${conv.title}" في دليل جهات الاتصال`, kind: 'success' });
      } else {
        const err = await res.json().catch(() => ({}));
        toast({ title: 'فشل الحفظ: ' + (err.error || 'خطأ غير معروف'), kind: 'error' });
      }
    } catch (e: any) {
      toast({ title: 'خطأ: ' + (e?.message || ''), kind: 'error' });
    }
  };

  const handleContactChanged = (change: ContactCardChange) => {
    setIsContactSaved(change.saved);
    setContactInfo(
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
    if (change.resolvedPhone) setResolvedPhone(change.resolvedPhone);
  };

  if (!conv) return null;

  const isFavoriteChat = isContactFavorited(data.favoritesList, {
    chatJid: conv.chat_jid,
    isGroup: conv.is_group,
    resolvedPhone,
  });

  // بندا 10/11 (2026-12-01): تصدير المحادثة / مسحها — كسطح المكتب
  const handleExportChat = () => {
    const text = formatChatTranscript(conv.title, (data.messages || []) as any);
    downloadTextFile(`محادثة ${conv.title}.txt`, text);
    toast({ title: 'تم تصدير المحادثة', kind: 'success' });
  };
  const handleClearChat = async () => {
    const res = await ask({
      title: 'مسح المحادثة',
      body: 'سيتم حذف جميع رسائل هذه المحادثة من المنصة نهائياً (تبقى المحادثة نفسها بخصائصها، ولا يتأثر واتساب على الهواتف). متابعة؟',
      confirmLabel: 'مسح الكل',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      const r = await fetch('/api/conversations/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: conv.chat_jid, instance: conv.line_id || 'Master' }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        toast({ title: 'تعذّر مسح المحادثة', body: d.error || undefined, kind: 'error' });
        return;
      }
      data.setMessages([]);
      await data.fetchChats();
      toast({ title: 'تم مسح المحادثة', kind: 'success' });
      onClose();
    } catch {
      toast({ title: 'تعذّر مسح المحادثة', kind: 'error' });
    }
  };

  const handleToggleContactFavorite = () => {
    void data.handleToggleFavorite(
      {
        id: conv.chat_jid,
        title: conv.title,
        subtitle: conv.phone_or_jid || '',
        meta: {
          chat_jid: conv.chat_jid,
          line_id: conv.line_id,
          resolved_phone: resolvedPhone || undefined,
        },
      },
      conv.is_group ? 'group' : 'direct_chat'
    );
  };

  return (
    <MobileSheet open={open} onClose={onClose} variant="tall" ariaLabel={AR.mobile.chat.details}>
      {/* استضافة اللوحة: تحييد تموضعها المطلق/عرضها المكتبي داخل الورقة
          فقط — مكوّن اللوحة نفسه لا يُلمس */}
      <div className="h-full [&>aside]:!static [&>aside]:!h-full [&>aside]:!w-full [&>aside]:!max-w-none [&>aside]:!translate-x-0 [&>aside]:!border-0 [&>aside]:!shadow-none">
        <ConversationInfoPanel
          open={open}
          onClose={onClose}
          conv={conv}
          dbTags={data.dbTags}
          isFavoriteChat={isFavoriteChat}
          onToggleContactFavorite={handleToggleContactFavorite}
          isContactSaved={isContactSaved}
          contactInfo={contactInfo}
          resolvedPhone={resolvedPhone}
          onQuickSaveContact={async () => {
            await handleQuickSaveContact();
            setIsContactSaved(true);
          }}
          mediaItems={panelMediaItems}
          onMediaItemClick={onMediaItemClick}
          canManageGroup={data.can('groups.manage')}
          currentStaffId={data.user?.id || null}
          onMentionMember={onMentionMember}
          onContactChanged={handleContactChanged}
          pinnedCount={pinnedCount}
          getLineDisplayTitle={data.getLineDisplayTitle}
          currentUserName={data.user?.full_name || ''}
          actions={
            <>
              <MobileConversationActions
                data={data}
                isContactSaved={isContactSaved}
                onQuickSaveContact={async () => {
                  await handleQuickSaveContact();
                  setIsContactSaved(true);
                }}
                isFavoriteChat={isFavoriteChat}
                onConversationAction={onConversationAction}
                onExportChat={handleExportChat}
                onClearChat={data.can('inbox.delete') ? handleClearChat : undefined}
              />
              {onThemeChange && (
                <ThemeShortcutActions
                  chatJid={conv.chat_jid}
                  title={conv.title}
                  themeKey={chatThemeKey || 'default'}
                  onThemeChange={onThemeChange}
                />
              )}
            </>
          }
          tasksSection={
            conv.db_id && data.can('tasks.view') ? (
              <div>
                <UpcomingTasksCard conversationId={conv.db_id} linkedLabel={conv.title} canCreate={data.can('tasks.create')} />
              </div>
            ) : null
          }
        />
      </div>
    </MobileSheet>
  );
}

/* ─── عقدة «التحكم بالمحادثة» — عناصر لمسية بنفس دلالات سطح المكتب ─── */
function MobileConversationActions({
  data, isContactSaved, onQuickSaveContact, isFavoriteChat, onConversationAction,
  onExportChat, onClearChat,
}: {
  data: MobileInboxData;
  isContactSaved: boolean;
  onQuickSaveContact: () => Promise<void>;
  isFavoriteChat: boolean;
  onConversationAction: (item: ConversationItem, action: 'pin' | 'unpin' | 'archive' | 'unarchive') => void;
  onExportChat?: () => void;
  onClearChat?: () => void;
}) {
  const conv = data.activeConversation;
  const [assignOpen, setAssignOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagDraftIds, setTagDraftIds] = useState<string[]>([]);
  if (!conv) return null;

  const statusOptions = data.statusDefs.length > 0
    ? data.statusDefs.map((d) => ({ key: d.key as string, label: d.title_ar }))
    : Object.keys(STATUS_META).map((k) => ({ key: k, label: statusLabel(k as ConversationStatus) }));
  const statusDisabled = !data.can('inbox.change_status') && (conv as any).assigned_staff_id !== data.user?.id;

  const categorizedTags: CategorizedTag[] = data.dbTags.map((t) => ({
    id: t.id,
    name: t.name,
    color: t.hex_color,
    scope: t.scope || 'both',
    category_key: t.category_key ?? null,
  }));

  const saveTagDraft = async () => {
    const current = data.activeConvTagIds;
    const toAdd = tagDraftIds.filter((id) => !current.includes(id));
    const toRemove = current.filter((id) => !tagDraftIds.includes(id));
    for (const id of [...toAdd, ...toRemove]) {
      // toggleConversationTag يقرأ الحالة الحالية قبل كل تبديل — تسلسلياً
      // eslint-disable-next-line no-await-in-loop
      await data.toggleConversationTag(id);
    }
    setTagsOpen(false);
  };

  const rowCls =
    'flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-[14px] font-medium text-[var(--text-main)]';

  return (
    <div className="flex flex-col gap-2" dir="rtl">
      {/* الإسناد */}
      {data.isManager ? (
        <button type="button" className={rowCls} onClick={() => setAssignOpen(true)}>
          <UserPlus className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="flex-1 truncate text-right">
            الإسناد: {conv.assigned_staff_name || 'غير مسند'}
          </span>
          <ChevronLeft className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
        </button>
      ) : (
        <div className={rowCls} aria-label="الإسناد">
          <UserPlus className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="flex-1 truncate">{conv.assigned_staff_name || 'غير مسند'}</span>
        </div>
      )}

      {/* الحالة */}
      <button
        type="button"
        className={`${rowCls} disabled:opacity-50`}
        disabled={statusDisabled}
        onClick={() => setStatusOpen(true)}
      >
        <RefreshCw className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
        <span className="flex-1 truncate text-right">الحالة: {statusLabel(conv.status)}</span>
        <ChevronLeft className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
      </button>

      {/* طلب الحلّ / إعادة الفتح — CSAT-1 */}
      {conv.status !== 'resolved' ? (
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--ok)]/40 bg-[var(--ok)]/15 px-3 text-[14px] font-semibold text-[var(--ok)]"
          onClick={() => data.updateStatus('resolved')}
          title="طلب حلّ المحادثة — يعتمده المشرف، وعند الاعتماد فقط تُحلّ ويُرسل تقييم الرضا للعميل"
        >
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          طلب حلّ
        </button>
      ) : (
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/15 px-3 text-[14px] font-semibold text-[var(--accent)]"
          onClick={() => data.updateStatus('open')}
        >
          <RefreshCw className="h-5 w-5" aria-hidden="true" />
          إعادة الفتح
        </button>
      )}

      {/* الوسوم — العدّاد لوسومنا فقط؛ تسميات واتساب قسمها أدناه (P11) */}
      <button
        type="button"
        className={rowCls}
        onClick={() => {
          setTagDraftIds(data.activeConvTagIds);
          setTagsOpen(true);
        }}
      >
        <Tags className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
        <span className="flex-1 truncate text-right">
          الوسوم{Math.max(0, data.activeConvTagIds.length - (data.activeWaTags?.length ?? 0)) > 0 ? ` (${Math.max(0, data.activeConvTagIds.length - (data.activeWaTags?.length ?? 0))})` : ''}
        </span>
        <ChevronLeft className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
      </button>

      {/* P11: تسميات واتساب الأصلية — عرض فقط */}
      {(data.activeWaTags?.length ?? 0) > 0 && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2.5">
          <div className="mb-1.5 text-[11px] font-bold text-[var(--text-muted)]">
            وسوم واتساب — من تطبيق واتساب، للعرض فقط
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(data.activeWaTags ?? []).map((t) => (
              <span
                key={t.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] px-2 py-0.5 text-[11px] text-[var(--text-main)]"
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.color || 'var(--primary)' }} />
                {t.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* فصل الخصائص (2026-12-01): زرّ المفضلة أُزيل من هنا —
          المفضلة خاصية جهة الاتصال وتبديلها من تبويب «جهة الاتصال»
          في اللوحة نفسها. يبقى التثبيت والأرشفة (خصائص محادثة). */}
      {/* تثبيت + أرشفة */}
      <div className="flex gap-2">
        <button
          type="button"
          className="flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 text-[13px] font-medium text-[var(--text-main)]"
          onClick={() => onConversationAction(conv, conv.is_pinned ? 'unpin' : 'pin')}
          aria-pressed={!!conv.is_pinned}
        >
          {conv.is_pinned ? <PinOff className="h-5 w-5" aria-hidden="true" /> : <Pin className="h-5 w-5" aria-hidden="true" />}
          {conv.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}
        </button>
        <button
          type="button"
          className="flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 text-[13px] font-medium text-[var(--text-main)]"
          onClick={() => onConversationAction(conv, conv.is_archived ? 'unarchive' : 'archive')}
          aria-pressed={!!conv.is_archived}
        >
          {conv.is_archived ? <ArchiveRestore className="h-5 w-5" aria-hidden="true" /> : <Archive className="h-5 w-5" aria-hidden="true" />}
          {conv.is_archived ? 'إخراج' : 'أرشفة'}
        </button>
      </div>
      {/* بندا 10/11: تصدير / مسح المحادثة */}
      <div className="flex gap-2">
        <button
          type="button"
          className="flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 text-[13px] font-medium text-[var(--text-main)]"
          onClick={onExportChat}
        >
          <Download className="h-5 w-5" aria-hidden="true" />
          تصدير المحادثة
        </button>
        {onClearChat && (
          <button
            type="button"
            className="flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 text-[13px] font-medium text-rose-300"
            onClick={() => void onClearChat()}
          >
            <Eraser className="h-5 w-5" aria-hidden="true" />
            مسح المحادثة
          </button>
        )}
      </div>

      {/* حفظ جهة الاتصال */}
      {!isContactSaved && (
        <button
          type="button"
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/15 px-3 text-[14px] font-semibold text-[var(--accent)]"
          onClick={() => void onQuickSaveContact()}
        >
          <UserPlus className="h-5 w-5" aria-hidden="true" />
          حفظ جهة اتصال
        </button>
      )}

      {/* ورقة الإسناد */}
      <MobileSheet open={assignOpen} onClose={() => setAssignOpen(false)} title="إسناد المحادثة" ariaLabel="إسناد المحادثة">
        <div className="flex flex-col px-2 pb-4" dir="rtl">
          {data.availableStaff
            .map((s) => (
              <button
                key={s.id || 'unassigned'}
                type="button"
                className="flex min-h-[52px] items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-[var(--text-main)]"
                onClick={() => {
                  data.assignStaff(s.name);
                  setAssignOpen(false);
                }}
              >
                <span className="flex-1 text-right">{s.name}</span>
                <span className="text-xs text-[var(--text-muted)]">{s.role}</span>
              </button>
            ))}
        </div>
      </MobileSheet>

      {/* ورقة الحالة */}
      <MobileSheet open={statusOpen} onClose={() => setStatusOpen(false)} title="حالة المحادثة" ariaLabel="حالة المحادثة">
        <div className="flex flex-col px-2 pb-4" dir="rtl">
          {statusOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              className="flex min-h-[52px] items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-[var(--text-main)]"
              onClick={() => {
                data.updateStatus(opt.key as ConversationStatus);
                setStatusOpen(false);
              }}
              aria-pressed={conv.status === opt.key}
            >
              <span className="flex-1 text-right">{opt.label}</span>
              {conv.status === opt.key && <CheckCircle2 className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />}
            </button>
          ))}
          <p className="px-3 pt-2 text-xs leading-relaxed text-[var(--text-muted)]">
            اختيار «محلولة» يرسل طلب حلّ إلى المشرف — لا تُحلّ المحادثة ولا يُرسل تقييم الرضا إلا عند اعتماده.
          </p>
        </div>
      </MobileSheet>

      {/* ورقة الوسوم — TagPicker المشترك بمسودة + حفظ */}
      <MobileSheet open={tagsOpen} onClose={() => setTagsOpen(false)} title="وسوم المحادثة" variant="tall" ariaLabel="وسوم المحادثة">
        <div className="flex h-full flex-col" dir="rtl">
          <div className="min-h-0 flex-1 overflow-y-auto px-3">
            <TagPicker
              tags={categorizedTags}
              categories={data.tagCategories}
              selectedIds={tagDraftIds}
              onToggle={(tag) =>
                setTagDraftIds((prev) =>
                  prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]
                )
              }
              scope="conversation"
            />
          </div>
          <div className="flex shrink-0 gap-2 border-t border-[var(--border-subtle)] p-3">
            <button
              type="button"
              onClick={() => void saveTagDraft()}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[var(--accent)] text-[15px] font-semibold text-white"
            >
              حفظ الوسوم
            </button>
            <button
              type="button"
              onClick={() => setTagsOpen(false)}
              className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border border-[var(--border-subtle)] px-4 text-[15px] font-medium text-[var(--text-main)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              إلغاء
            </button>
          </div>
        </div>
      </MobileSheet>
    </div>
  );
}
