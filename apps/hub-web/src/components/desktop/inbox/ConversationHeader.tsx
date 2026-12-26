'use client';

/**
 * ترويسة المحادثة — مستخرجة حرفياً من NativeChatInbox (المرحلة 8، القسم 14).
 * نقل شكلي فقط: نفس العناصر والسلوك، والحالة والمنطق بقيا في الأب ويُمرَّران
 * كخصائص بنفس الأسماء الأصلية حتى لا يتغير أي سلوك.
 */
import React, { useEffect, useState } from 'react';
import {
  ArrowRight, CheckCircle2, CheckSquare, ChevronDown, Contact, Download, Eraser, Palette, Search,
  Share2, SlidersHorizontal, Star, Tags, UserPlus, Users, Video, Volume2,
} from 'lucide-react';
import type { ConversationItem } from '../../../types';
import { initialsOrLetter } from '../../../lib/nameUtils';
import { toast } from '../../common/Toaster';
import { SlaTimer } from './SlaTimer';
import { Button, IconButton } from '../../ui';
import { Menu } from '../../overlay/Menu';
import { AR } from '../../../lib/i18n/ar';

export interface ConversationHeaderProps {
  activeConversation: ConversationItem;
  contactMenuOpen: boolean;
  setContactMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isContactSaved: boolean;
  handleQuickSaveContact: () => void;
  handleToggleFavorite: (...args: any[]) => any;
  selectedInstanceName: string;
  msgSelectionMode: boolean;
  setMsgSelectionMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedMsgIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  infoPanelOpen: boolean;
  setInfoPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowMobileChat: React.Dispatch<React.SetStateAction<boolean>>;
  setTagMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  /** WP5 (G15): فتح بطاقة جهة الاتصال العائمة — اختياري؛ غيابه يبقي سلوك القائمة وحده */
  onOpenContactCard?: () => void;
  /** WP6: نص مؤشر الكتابة (عميل/فريق) — يظهر تحت سطر العنوان */
  typingLabel?: string | null;
  /** WP6: فتح بحث داخل المحادثة */
  onOpenSearch?: () => void;
  /**
   * VO-2: بدء اجتماع عميل من هذه المحادثة (فيديو/صوتي) — اختياري؛
   * غيابه (لا صلاحية meetings.create أو محادثة مجموعة) يخفي الزر.
   * التنفيذ في الأب: إنشاء الاجتماع ثم إرسال بطاقة الرابط عبر API
   * الإرسال نفسه الذي يستخدمه المؤلّف.
   */
  onClientMeeting?: (mode: 'video' | 'audio') => void;
  /** بندا 10/11 (2026-12-01): تصدير المحادثة ملفاً / مسح رسائلها — اختياريان */
  onExportChat?: () => void;
  onClearChat?: () => void;
  /** الرسائل المنجّمة: فتح العرض العالمي للرسائل المميزة بنجمة (نفس درج
   *  زر InboxTopRow — تبويب الرسائل في FavoritesDrawer) — اختياري */
  onOpenStarred?: () => void;
  /** مطابقة واتساب بندا 3 و4: سمة المحادثة / إضافة اختصار — اختياريان */
  onOpenTheme?: () => void;
  onAddShortcut?: () => void;
  /** P6: فتح درج إدارة المجموعة (الدرج نفسه من وحدة الإدارة) — اختياري؛
      يمرّره الأب لمحادثات المجموعات فقط وبصلاحية groups.view */
  onOpenGroupManage?: () => void;
}

export function ConversationHeader({
  activeConversation, contactMenuOpen, setContactMenuOpen, isContactSaved,
  handleQuickSaveContact, handleToggleFavorite, selectedInstanceName,
  msgSelectionMode, setMsgSelectionMode, setSelectedMsgIds, infoPanelOpen,
  setInfoPanelOpen, setShowMobileChat, setTagMenuOpen, onOpenContactCard, typingLabel, onOpenSearch,
  onClientMeeting, onOpenGroupManage, onExportChat, onClearChat, onOpenTheme, onAddShortcut, onOpenStarred,
}: ConversationHeaderProps) {
  // VO-2: قائمة نوع اجتماع العميل — Menu الموحدة وموضعها من مستطيل
  // الزر (نفس نمط قائمة خيارات الجهة في WP10).
  const [meetingMenuOpen, setMeetingMenuOpen] = useState(false);
  const [meetingMenuPos, setMeetingMenuPos] = useState<{ right: number; bottom: number } | null>(null);
  const toggleMeetingMenu = (e: React.MouseEvent<HTMLElement>) => {
    if (!meetingMenuOpen) {
      const r = e.currentTarget.getBoundingClientRect();
      setMeetingMenuPos({ right: r.right, bottom: r.bottom });
    }
    setMeetingMenuOpen((v) => !v);
  };
  // FIX-INBOX-2: مصدر الصورة موحّد مع صفوف القائمة (ConversationRow) —
  // الرابط المباشر أولاً ثم وكيل الصور /api/avatars/<jid> عند غيابه أو
  // فشله، وبعدهما الأحرف/أيقونة المجموعة (نفس تراجع مكوّن Avatar).
  // WP10: قائمة خيارات الجهة عبر Menu الموحدة — الموضع يُلتقط من مستطيل
  // الزر الفاتح (قائمة ثابتة الموضع بمحاذاة حافته)، والإغلاق بـEscape
  // وبالنقر خارجها من الأساسيات بدل الخلفية اليدوية الحاجبة.
  const contactMenuBtnRef = React.useRef<HTMLButtonElement | null>(null);
  const toggleContactMenu = () => {
    setContactMenuOpen((v) => !v);
  };

  const proxySrc = `/api/avatars/${encodeURIComponent(activeConversation.chat_jid)}?instance=${encodeURIComponent(activeConversation.line_id || 'Master')}`;
  const [imgStage, setImgStage] = useState(0);
  useEffect(() => { setImgStage(0); }, [activeConversation.chat_jid, activeConversation.avatar_url]);
  const headerImgSrc =
    imgStage === 0
      ? activeConversation.avatar_url || proxySrc
      : imgStage === 1 && activeConversation.avatar_url
        ? proxySrc
        : undefined;

  return (
    <>
    {/* Chat Header with Assignment Cycle & SLA Timers */}
    <div className="bg-[var(--card-bg)] border-b border-[var(--border-subtle)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-3">
        <IconButton
          onClick={() => setShowMobileChat(false)}
          aria-label={AR.overlay.back}
          className="md:hidden p-1.5 min-h-[44px] min-w-[44px] rounded-lg"
          icon={<ArrowRight className="w-5 h-5" />}
        />

        {/* WP5 (G14): صورة المحادثة بإطار متحرك — عنصر الحركة الثالث
            والأخير ضمن سقف §5 (شعار الشريط + أفاتار المستخدم + هذه).
            الضغط عليها يفتح بطاقة جهة الاتصال العائمة. */}
        <div
          className={`w-11 h-11 rounded-2xl avatar-ring p-[2px] shrink-0 shadow-sm ${onOpenContactCard ? 'cursor-pointer' : ''}`}
          onClick={onOpenContactCard}
          title={onOpenContactCard ? AR.chat.cardFullOpen : undefined}
        >
          <div
            className={`w-full h-full rounded-[14px] flex items-center justify-center font-bold text-sm overflow-hidden border ${
              activeConversation.is_group
                ? 'bg-[var(--card-elevated)] text-[var(--text-main)] border-[var(--border-subtle)]'
                : 'bg-[var(--card-surface)] text-[var(--text-main)] border-[var(--border-subtle)]'
            }`}
          >
            {headerImgSrc ? (
              <img
                src={headerImgSrc}
                onError={() => setImgStage((s) => s + 1)}
                alt={activeConversation.title}
                className="w-full h-full object-cover"
              />
            ) : activeConversation.is_group ? (
              <Users className="w-5 h-5" />
            ) : (
              initialsOrLetter(activeConversation.title, activeConversation.avatar_letter)
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center gap-2">
            {/* WP5 (G15): الاسم يفتح بطاقة جهة الاتصال العائمة، والسهم
                الصغير وحده يفتح قائمة الخيارات السريعة كما كانت */}
            <div className="relative flex items-center gap-0.5">
              <Button
                variant="ghost"
                onClick={() => (onOpenContactCard ? onOpenContactCard() : toggleContactMenu())}
                className="h-auto min-h-0 w-auto p-0 justify-start gap-1 font-bold text-sm text-[var(--text-main)] hover:text-[var(--accent)] hover:bg-transparent [@media(hover:none)]:min-h-0"
                title={AR.chat.cardFullOpen}
              >
                <bdi dir="ltr" className="font-mono">{activeConversation.title}</bdi>
              </Button>
              <IconButton
                ref={contactMenuBtnRef}
                onClick={toggleContactMenu}
                className="h-6 w-6 min-h-0 p-0 rounded-md text-[var(--text-muted)] hover:text-[var(--text-main)] [@media(hover:none)]:min-h-0"
                title="خيارات هذه الجهة"
                aria-label="خيارات هذه الجهة"
                icon={<ChevronDown className="w-3.5 h-3.5" />}
              />

              <Menu
                open={contactMenuOpen}
                onClose={() => setContactMenuOpen(false)}
                ariaLabel="خيارات هذه الجهة"
                anchored="bottom"
                anchorRef={contactMenuBtnRef}
                className="w-56"
              >
                    {onOpenContactCard && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onOpenContactCard();
                        }}
                        className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                      >
                        <Contact className="w-3.5 h-3.5" />
                        {AR.chat.cardFullOpen}
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setContactMenuOpen(false);
                        if (!isContactSaved) handleQuickSaveContact();
                      }}
                      className={`w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold ${
                        isContactSaved ? 'text-[var(--ok)] bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] cursor-default' : 'text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {isContactSaved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      {isContactSaved ? 'جهة اتصال مسجلة ✓' : 'حفظ كجهة اتصال'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setContactMenuOpen(false);
                        handleToggleFavorite(
                          {
                            id: activeConversation.id,
                            title: activeConversation.title,
                            subtitle: activeConversation.phone_or_jid,
                            meta: { chat_jid: activeConversation.chat_jid, instance_name: activeConversation.line_id || selectedInstanceName, is_group: activeConversation.is_group },
                          },
                          activeConversation.is_group ? 'group' : 'direct_chat'
                        );
                      }}
                      className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--warn)]"
                    >
                      <Star className="w-3.5 h-3.5" />
                      إضافة للمفضلة
                    </Button>
                    {onOpenStarred && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onOpenStarred();
                        }}
                        className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--warn)]"
                      >
                        <Star className="w-3.5 h-3.5" />
                        الرسائل المنجّمة
                      </Button>
                    )}
                    {onOpenTheme && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onOpenTheme();
                        }}
                        className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        سمة المحادثة
                      </Button>
                    )}
                    {onAddShortcut && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onAddShortcut();
                        }}
                        className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        إضافة اختصار
                      </Button>
                    )}
                    {onExportChat && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onExportChat();
                        }}
                        className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        تصدير المحادثة
                      </Button>
                    )}
                    {onClearChat && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setContactMenuOpen(false);
                          onClearChat();
                        }}
                        className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--bad)]"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        مسح المحادثة
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setContactMenuOpen(false);
                        setTagMenuOpen(true);
                      }}
                      className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-cyan-300"
                    >
                      <Tags className="w-3.5 h-3.5" />
                      وسوم المحادثة
                    </Button>
              </Menu>
            </div>
            {/* وسم أعضاء المجموعة بنمط ناعم */}
            {activeConversation.is_group && activeConversation.participant_count && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--accent)_15%,transparent)] text-[var(--accent)] border border-[color-mix(in_srgb,var(--accent)_25%,transparent)] font-semibold shrink-0 flex items-center gap-1">
                <Users className="w-3 h-3 opacity-70" />
                <span>{activeConversation.participant_count}</span>
              </span>
            )}

            {/* FIX-INBOX-2 (قرار المالك 2026-11-24): لا شارة حالة في
                الترويسة — الحالة تُقرأ في لوحة المعلومات وتبويبات القائمة */}

            {/* عداد SLA النبّاض المختصر في سطر العنوان — P9: يصعّد عند الحرجة */}
            <SlaTimer
              since={activeConversation.last_message_from_me ? null : activeConversation.last_customer_message_timestamp}
              status={activeConversation.status}
              isGroup={activeConversation.is_group}
              escalate={{
                chatJid: activeConversation.chat_jid,
                instance: activeConversation.line_id || selectedInstanceName,
              }}
            />
          </div>
          {/* WP6: مؤشر الكتابة (عميل يكتب / زميل يكتب) */}
          {typingLabel && (
            <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[var(--accent-text)]" role="status">
              <span className="flex gap-0.5" aria-hidden>
                <span className="w-1 h-1 rounded-full bg-[var(--accent)] animate-pulse" />
                <span className="w-1 h-1 rounded-full bg-[var(--accent)] animate-pulse [animation-delay:150ms]" />
                <span className="w-1 h-1 rounded-full bg-[var(--accent)] animate-pulse [animation-delay:300ms]" />
              </span>
              {typingLabel}
            </div>
          )}
        </div>
      </div>

      {/* زر التحكم بالمحادثة المصمم بأناقة التطبيقات الاحترافية */}
      <div className="flex items-center gap-2">
        {onClientMeeting && (
          <>
            <Button
              variant="ghost"
              onClick={toggleMeetingMenu}
              aria-expanded={meetingMenuOpen}
              className="h-11 md:h-ctl px-2.5 rounded-xl border text-[11px] font-semibold gap-1.5 bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              title={AR.meetings.toolbarChoose}
            >
              <Video className="w-3.5 h-3.5" />
              <span>{AR.meetings.toolbarMeeting}</span>
            </Button>
            <Menu
              open={meetingMenuOpen}
              onClose={() => setMeetingMenuOpen(false)}
              ariaLabel={AR.meetings.toolbarChoose}
              className="w-72"
              style={
                meetingMenuPos
                  ? {
                      left: Math.max(8, Math.min(meetingMenuPos.right - 288, window.innerWidth - 296)),
                      top: Math.min(meetingMenuPos.bottom + 8, window.innerHeight - 260),
                    }
                  : undefined
              }
            >
              <p className="px-3 pb-1 pt-2 text-[11px] font-bold text-[var(--text-muted)]">{AR.meetings.toolbarChoose}</p>
              <Button
                variant="ghost"
                onClick={() => { setMeetingMenuOpen(false); onClientMeeting('video'); }}
                className="w-full h-auto justify-start gap-2.5 px-3 py-2 text-right hover:bg-[var(--card-elevated)]"
              >
                <Video className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                <span>
                  <span className="block text-xs font-bold text-[var(--text-main)]">{AR.meetings.videoMeeting}</span>
                  <span className="block text-[11px] font-normal text-[var(--text-muted)]">{AR.meetings.toolbarVideoDesc}</span>
                </span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => { setMeetingMenuOpen(false); onClientMeeting('audio'); }}
                className="w-full h-auto justify-start gap-2.5 px-3 py-2 text-right hover:bg-[var(--card-elevated)]"
              >
                <Volume2 className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                <span>
                  <span className="block text-xs font-bold text-[var(--text-main)]">{AR.meetings.audioMeeting}</span>
                  <span className="block text-[11px] font-normal text-[var(--text-muted)]">{AR.meetings.toolbarAudioDesc}</span>
                </span>
              </Button>
              <p className="px-3 pb-2 pt-1 text-[10px] leading-relaxed text-[var(--text-muted)]">{AR.meetings.toolbarSameRoom}</p>
            </Menu>
          </>
        )}
        {onOpenSearch && (
          <IconButton
            onClick={onOpenSearch}
            aria-label={AR.chat.searchInConversation}
            title={AR.chat.searchInConversation}
            className="h-11 w-11 md:h-8 md:w-8 min-h-0 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] [@media(hover:none)]:min-h-0"
            icon={<Search className="w-4 h-4" />}
          />
        )}
        {onOpenGroupManage && (
          <Button
            variant="ghost"
            onClick={onOpenGroupManage}
            className="h-11 md:h-ctl px-2.5 rounded-xl border text-[11px] font-semibold gap-1.5 bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            title="إدارة المجموعة — الاسم والصورة والأعضاء والإعدادات"
          >
            <Users className="w-3.5 h-3.5" />
            <span>إدارة المجموعة</span>
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => { setMsgSelectionMode((v) => !v); setSelectedMsgIds(new Set()); }}
          className={`h-11 md:h-ctl px-2.5 rounded-xl border text-[11px] font-semibold gap-1.5 ${
            msgSelectionMode
              ? 'bg-[var(--accent-soft)] text-[var(--primary)] border-[var(--border-glow)]'
              : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
          }`}
          title="تحديد رسائل — نسخ/تحويل/حذف للجميع"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span>تحديد</span>
        </Button>

        <IconButton
          onClick={() => setInfoPanelOpen((v) => !v)}
          aria-pressed={infoPanelOpen}
          aria-label={infoPanelOpen ? 'إغلاق لوحة المعلومات' : 'فتح لوحة المعلومات'}
          className={`h-11 w-11 md:h-8 md:w-8 min-h-0 rounded-xl border transition-colors ${
            infoPanelOpen
              ? 'bg-[color-mix(in_srgb,var(--accent)_25%,transparent)] border-[var(--accent)] text-[var(--accent)] ring-1 ring-[color-mix(in_srgb,var(--accent)_50%,transparent)]'
              : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
          } [@media(hover:none)]:min-h-0`}
          title="تفاصيل ومهام المحادثة"
          icon={<SlidersHorizontal className="w-4 h-4" />}
        />
      </div>
    </div>
    </>
  );
}
