'use client';

/**
 * صينية الكتابة (شريط إدخال المحادثة مع طبقات الحُرّاس) — مستخرجة حرفياً
 * من NativeChatInbox (المرحلة 8، القسم 14: Composer). نقل شكلي فقط:
 * أشرطة التحديد والوصول وتحذير خط الإرسال والرد المقتبس والتسجيل الصوتي
 * ومنتقيات الردود الجاهزة والإيموجي وخط الإرسال وحقل الإدخال كما هي،
 * والحالة والمنطق في الأب يُمرَّران كخصائص بنفس الأسماء الأصلية.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Ban, BarChart3, Camera, Check, ChevronDown, Contact, FileText, GraduationCap, Image as ImageIcon, Loader2, Lock, MapPin, Mic, Moon, Paperclip, PhoneCall,
  Reply, Send, ShieldAlert, Smile, Sparkles, Trash2, Unlock, Video, X, Zap,
} from 'lucide-react';
import { notify } from '../../overlay/notify';
import { Button, IconButton } from '../../ui';
import { Menu } from '../../overlay/Menu';
import { AR } from '../../../lib/i18n/ar';
import type { ChatMessage, ConversationItem } from '../../../types';
import { toast } from '../../common/Toaster';
import { ComposerInput, ComposerInputHandle } from './ComposerInput';
import { LineHealthDot } from './LineHealthDot';
import { EmojiPicker } from './EmojiPicker';
import { RecordingClock } from './RecordingClock';

/** شكل عنصر الرد الجاهز كما في حالة الأب (CannedQuick) */
export interface ComposerCannedItem {
  id: string;
  title: string;
  body: string;
  shortcut: string | null;
  category: string | null;
}

export interface ComposerProps {
  msgSelectionMode: boolean;
  selectedMsgIds: Set<string>;
  selectedMessages: ChatMessage[];
  can: (perm: string) => boolean;
  handleBulkShare: () => any;
  handleBulkDelete: () => any;
  setForwardBulkTargetOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setMsgSelectionMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedMsgIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  activeConversation: ConversationItem | null;
  contentAccess: string;
  ownsConversationLine: boolean;
  reqSentType: string;
  submitPermissionRequest: (type: 'assignment' | 'read' | 'read_write' | 'line_reply' | 'group_join', lineName?: string) => any;
  isManager: boolean;
  user: any;
  currentInbox: { id: string } | null | undefined;
  sendLineStatus: Map<string, { allowed: boolean; reason: string }>;
  /** P10: صحة الخطوط (اسم النسخة ← connectionStatus) لنقاط صحة حبّة المؤلّف */
  lineHealth?: Record<string, string>;
  effectiveSendInstance: string;
  lineIdMap: Record<string, string>;
  grantRequestState: 'none' | 'sending' | 'sent';
  setGrantRequestState: React.Dispatch<React.SetStateAction<'none' | 'sending' | 'sent'>>;
  replyingToMessage: ChatMessage | null;
  setReplyingToMessage: React.Dispatch<React.SetStateAction<ChatMessage | null>>;
  isRecordingVoice: boolean;
  handleCancelVoiceRecording: () => void;
  handleStopAndSendVoiceRecording: () => any;
  isSendingMedia: boolean;
  handleSendMessage: (e?: React.FormEvent) => void;
  fileInputRef: React.MutableRefObject<HTMLInputElement | null>;
  handleMultiFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => any;
  cannedOpen: boolean;
  setCannedOpen: React.Dispatch<React.SetStateAction<boolean>>;
  cannedSearch: string;
  setCannedSearch: React.Dispatch<React.SetStateAction<string>>;
  cannedList: ComposerCannedItem[];
  handleInsertCanned: (item: ComposerCannedItem) => any;
  expandCannedBody: (body: string) => string;
  showEmojiPicker: boolean;
  setShowEmojiPicker: React.Dispatch<React.SetStateAction<boolean>>;
  handleInsertEmoji: (emoji: string) => void;
  sendLineMenuOpen: boolean;
  setSendLineMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  allowedSendInstances: { name: string }[];
  handleChooseSendLine: (lineName: string) => void;
  getLineDisplayTitle: (id: string) => string;
  composerRef: React.MutableRefObject<ComposerInputHandle | null>;
  handleComposerTextChange: (v: string) => void;
  handleComposerKeyDown: (e: React.KeyboardEvent) => void;
  isSending: boolean;
  isBreakerTripped: boolean;
  hasText: boolean;
  handleStartVoiceRecording: () => any;
  /** WP5 (G24): ساعات الهدوء نشطة الآن — تُعرض رقاقتها في سطر حالة المؤلّف */
  isQuietHoursActive: boolean;
  /** إرسال رسالة غنية (ملصق/موقع/جهة اتصال) عبر Evolution /rich */
  onSendRich?: (kind: 'sticker' | 'location' | 'contact', payload: Record<string, any>) => void;
  /** بند 6: معاينة وسائط من شريط الوسائط الحديثة في عارض الأب — اختياري */
  onPreviewMedia?: (url: string, kind: 'image' | 'video') => void;
}

export function Composer({
  msgSelectionMode, selectedMsgIds, selectedMessages, can, handleBulkShare,
  handleBulkDelete, setForwardBulkTargetOpen, setMsgSelectionMode,
  setSelectedMsgIds, activeConversation, contentAccess, ownsConversationLine,
  reqSentType, submitPermissionRequest, isManager, user, currentInbox,
  sendLineStatus, effectiveSendInstance, lineHealth, lineIdMap, grantRequestState,
  setGrantRequestState, replyingToMessage, setReplyingToMessage,
  isRecordingVoice, handleCancelVoiceRecording, handleStopAndSendVoiceRecording,
  isSendingMedia, handleSendMessage, fileInputRef, handleMultiFileInputChange,
  cannedOpen, setCannedOpen, cannedSearch, setCannedSearch, cannedList,
  handleInsertCanned, expandCannedBody, showEmojiPicker, setShowEmojiPicker,
  handleInsertEmoji, sendLineMenuOpen, setSendLineMenuOpen,
  allowedSendInstances, handleChooseSendLine, getLineDisplayTitle,
  composerRef, handleComposerTextChange, handleComposerKeyDown, isSending,
  isBreakerTripped, hasText, handleStartVoiceRecording, isQuietHoursActive,
  onSendRich, onPreviewMedia,
}: ComposerProps) {
  const [recordingLocked, setRecordingLocked] = useState(false);
  const [pickerTab, setPickerTab] = useState<'emoji' | 'sticker'>('emoji');
  const [richDialogKind, setRichDialogKind] = useState<'location' | 'contact' | null>(null);
  const [locForm, setLocForm] = useState({ name: '', address: '', latitude: '33.5138', longitude: '36.2765' });
  const [contactForm, setContactForm] = useState({ fullName: '', phoneNumber: '', organization: '' });
  // منتقيات المؤلّف الأربعة (ردود جاهزة/مرفقات/إيموجي/خط الإرسال) متموضعة موضعياً
  // مباشرة فوق أزرارها داخل حاويات relative، فلا تنزاح إلى جانب الصفحة أبداً.
  const [attachTrayOpen, setAttachTrayOpen] = useState(false);
  const attachBtnRef = useRef<HTMLButtonElement | null>(null);
  const cannedBtnRef = useRef<HTMLButtonElement | null>(null);
  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);
  const sendLineBtnRef = useRef<HTMLButtonElement | null>(null);

  const openFilePicker = (acceptTypes: string) => {
    if (!fileInputRef.current) return;
    fileInputRef.current.accept = acceptTypes;
    fileInputRef.current.click();
    setAttachTrayOpen(false);
  };

  /* بند 6 (مطابقة واتساب): كاميرا مباشرة + استطلاع من الصينية +
     شريط وسائط المحادثة الحديثة */
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollMulti, setPollMulti] = useState(false);
  const [pollSending, setPollSending] = useState(false);
  const [recentMedia, setRecentMedia] = useState<{ id: string; url: string; kind: string }[]>([]);
  const recentMediaFor = useRef<string | null>(null);

  useEffect(() => {
    if (!attachTrayOpen || !activeConversation) return;
    const jid = activeConversation.chat_jid;
    if (recentMediaFor.current === jid) return;
    recentMediaFor.current = jid;
    fetch(`/api/conversations/media-gallery?chat_jid=${encodeURIComponent(jid)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const items = Array.isArray(json?.gallery?.media) ? json.gallery.media : [];
        setRecentMedia(items.filter((m: any) => m.url).slice(0, 14));
      })
      .catch(() => {});
  }, [attachTrayOpen, activeConversation]);

  const sendPoll = async () => {
    const options = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!activeConversation || !pollQuestion.trim() || options.length < 2 || pollSending) return;
    setPollSending(true);
    try {
      const res = await fetch('/api/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          instanceName: effectiveSendInstance,
          chat_jid: activeConversation.chat_jid,
          question: pollQuestion.trim(),
          options,
          selectableCount: pollMulti ? options.length : 1,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'تعذّر إرسال الاستطلاع');
      notify({ title: 'أُرسل الاستطلاع', kind: 'success' });
      setPollOpen(false);
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollMulti(false);
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر إرسال الاستطلاع', kind: 'error' });
    } finally {
      setPollSending(false);
    }
  };

  useEffect(() => {
    if (replyingToMessage) {
      composerRef.current?.focus();
    }
  }, [replyingToMessage, composerRef]);

  return (
    <>
    {/* Chat Input Bar with Risk Guard Checks */}
    <div className="bg-[var(--card-bg)] border-t border-[var(--border-subtle)] p-3 shrink-0 space-y-2">

      {/* WP5 (G24): سطر حالة النظام وحارس المخاطر — موطنه النهائي هنا
          بعد نقله من أسفل الشريط الجانبي (حالة الاتصال + التسخين +
          ساعات الهدوء عند نشاطها) في صف واحد نحيف */}
      {/* م8: شريط إجراءات التحديد المتعدد */}
      {msgSelectionMode && selectedMsgIds.size > 0 && (
        <div className="rounded-2xl border border-[var(--border-glow)] bg-[var(--accent-soft)] px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap" dir="rtl">
          <span className="text-xs font-bold text-[var(--primary)]">{selectedMsgIds.size} رسالة محددة</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {selectedMessages.length > 0 && (
              <Button
                variant="secondary"
                onClick={() => { setForwardBulkTargetOpen(true); }}
                className="h-auto px-3 py-1.5 text-[11px] font-bold hover:border-[var(--border-glow)]"
              >
                تحويل ({selectedMessages.length})
              </Button>
            )}
            {can('inbox.forward') && (
    <Button
              variant="secondary"
              onClick={handleBulkShare}
              className="h-auto px-3 py-1.5 text-[11px] font-bold hover:border-[var(--border-glow)]"
            >
              مشاركة
            </Button>
    )}
            {can('inbox.revoke') && (
    <Button
              variant="danger"
              onClick={handleBulkDelete}
              className="h-auto px-3 py-1.5 text-[11px] font-bold bg-[color-mix(in_srgb,var(--bad)_20%,transparent)] border-[color-mix(in_srgb,var(--bad)_40%,transparent)] text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_30%,transparent)]"
            >
              حذف للجميع
            </Button>
    )}
            <Button
              variant="ghost"
              onClick={() => { setMsgSelectionMode(false); setSelectedMsgIds(new Set()); }}
              className="h-auto px-3 py-1.5 text-[11px] font-bold"
            >
              إلغاء
            </Button>
          </div>
        </div>
      )}

      {/* طبقات الرؤية: هيكل المحادثة المسندة لغيره + أزرار الطلبات */}
      {activeConversation && contentAccess === 'shell' && (
        <div className="rounded-2xl border border-n-500/40 bg-n-900/40 px-4 py-3 flex items-center justify-between gap-3 flex-wrap" dir="rtl">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldAlert className="w-4 h-4 text-n-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-n-200">مسندة لزميلك — المحتوى غير متاح لك</div>
              <div className="text-[10px] text-n-400 mt-0.5">
                {ownsConversationLine
                  ? 'تملك خط هذه المحادثة — يمكنك طلب القراءة أو المشاركة في الرد (الإسناد يبقى لزميلك)'
                  : 'لا تملك خطاً من خطوط هذه المحادثة — لا يمكن طلب الوصول'}
              </div>
            </div>
          </div>
          {ownsConversationLine && reqSentType !== 'read' && reqSentType !== 'read_write' && (
            <div className="flex items-center gap-1.5 shrink-0">
              <Button variant="ghost" onClick={() => submitPermissionRequest('read', activeConversation.available_lines?.[0] || activeConversation.line_id)}
                disabled={reqSentType === 'read-sending'}
                className="h-auto px-3 py-2 text-[11px] font-bold bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] hover:text-[var(--accent)] disabled:opacity-60">
                طلب قراءة
              </Button>
              <Button variant="ghost" onClick={() => submitPermissionRequest('read_write', activeConversation.available_lines?.[0] || activeConversation.line_id)}
                disabled={reqSentType === 'read_write-sending'}
                className="h-auto px-3 py-2 text-[11px] font-bold bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] hover:text-[var(--accent)] disabled:opacity-60">
                طلب قراءة وكتابة
              </Button>
            </div>
          )}
          {reqSentType === 'read' && <span className="text-[10px] px-3 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--warn)_15%,transparent)] border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] text-[var(--warn)] font-bold shrink-0">⏳ طلب القراءة معلق</span>}
          {reqSentType === 'read_write' && <span className="text-[10px] px-3 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--warn)_15%,transparent)] border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] text-[var(--warn)] font-bold shrink-0">⏳ طلب المشاركة معلق</span>}
        </div>
      )}

      {/* طلب الإسناد — محادثة غير مسندة تظهر للموظف (اقتناص العميل) */}
      {activeConversation && !isManager && contentAccess === 'full' && !(activeConversation as any).assigned_staff_id && !activeConversation.assigned_staff_name && reqSentType !== 'assignment' && (
        <div className="rounded-2xl border border-[color-mix(in_srgb,var(--ok)_40%,transparent)] bg-[color-mix(in_srgb,var(--ok)_30%,transparent)] px-4 py-2.5 flex items-center justify-between gap-3" dir="rtl">
          <span className="text-xs text-[var(--ok)] font-semibold">محادثة غير مسندة — يمكنك طلب اقتناصها</span>
          <Button variant="primary" onClick={() => submitPermissionRequest('assignment')}
            disabled={reqSentType === 'assignment-sending'}
            className="h-auto px-3 py-1.5 text-[11px] font-bold bg-[var(--ok)] hover:bg-[var(--ok)] text-[var(--ds-on-accent)] disabled:opacity-60">
            طلب الإسناد لي
          </Button>
        </div>
      )}
      {reqSentType === 'assignment' && (
        <div className="rounded-2xl border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] bg-[color-mix(in_srgb,var(--warn)_30%,transparent)] px-4 py-2 text-center text-[11px] text-[var(--warn)] font-bold" dir="rtl">
          ⏳ طلب الإسناد معلق — المشرف سيوافق أو يرشح الأفضل
        </div>
      )}

      {/* C4: تحذير صارم — لا إرسال من رقم مختلف عن خط الوارد دون إذن مدير */}
      {activeConversation && sendLineStatus.get(effectiveSendInstance)?.allowed === false && (() => {
        const st = sendLineStatus.get(effectiveSendInstance);
        const isIncomingNoAuth = st?.reason?.includes('خط الوارد');
        return (
          <div className="rounded-2xl border border-[color-mix(in_srgb,var(--bad)_50%,transparent)] bg-[color-mix(in_srgb,var(--bad)_40%,transparent)] px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap" dir="rtl">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldAlert className="w-4 h-4 text-[var(--bad)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--bad)]">
                  الإرسال من هذا الخط محظور — {st?.reason || 'يلزم إذن المدير'}
                </div>
                <div className="text-[10px] text-[color-mix(in_srgb,var(--bad)_80%,transparent)] mt-0.5 leading-relaxed">
                  {isIncomingNoAuth
                    ? 'المحادثة وردت على هذا الخط وهو مرتبط بصندوقك، لكنه غير مصرح لك به شخصياً — اطلب إذناً من المدير ليُفعَّل لك.'
                    : 'العميل راسلك من رقم آخر — الرد من رقم مختلف يربكه ويتطلب موافقة المدير. عند الرفض يلزمك الرد من نفس الرقم الوارد.'}
                </div>
              </div>
            </div>
            {grantRequestState === 'sent' ? (
              <span className="text-[10px] px-3 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--warn)_15%,transparent)] border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] text-[var(--warn)] font-bold shrink-0">
                ⏳ طلبك معلق بموافقة المدير — ستصلك النتيجة إشعاراً
              </span>
            ) : (
              <Button
                onClick={async () => {
                  if (!user?.id || !activeConversation) return;
                  const lineId = lineIdMap[effectiveSendInstance];
                  if (!lineId) { toast({ title: 'تعذر تحديد الخط — حاول تحديث الصفحة', kind: 'error' }); return; }
                  setGrantRequestState('sending');
                  try {
                    const res = await fetch('/api/permission-requests', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        action: 'request',
                        type: activeConversation.is_group ? 'group_join' : 'line_reply',
                        staff_id: user.id,
                        line_id: lineId,
                        chat_jid: activeConversation.chat_jid,
                        inbox_id: currentInbox?.id || null,
                        reason: st?.reason || 'رد من خط غير الوارد',
                      }),
                    });
                    const json = await res.json();
                    if (res.ok) {
                      setGrantRequestState('sent');
                      toast({ title: json.already_pending ? 'طلبك معلق بالفعل بموافقة المدير' : 'أُرسل طلب الإذن إلى المدير', kind: 'success' });
                    } else {
                      toast({ title: json.error || 'فشل إرسال الطلب', kind: 'error' });
                      setGrantRequestState('none');
                    }
                  } catch { setGrantRequestState('none'); }
                }}
                disabled={grantRequestState === 'sending'}
                className="h-auto gap-1.5 px-3.5 py-2 bg-[var(--warn)] hover:bg-[var(--warn)] disabled:opacity-60 text-[var(--ds-on-accent)] text-[11px] font-bold shadow-md"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                {grantRequestState === 'sending' ? 'جاري الإرسال...' : 'طلب إذن من المدير'}
              </Button>
            )}
          </div>
        );
      })()}

      {/* الرد المقتبس إن وجد */}
      {replyingToMessage && (
        <div className="flex items-center justify-between bg-[color-mix(in_srgb,var(--accent)_70%,transparent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] rounded-2xl px-4 py-2 text-xs">
          <div className="flex items-center gap-2.5 border-r-2 border-[var(--accent)] pr-3 min-w-0">
            <Reply className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-[var(--accent)] block">{replyingToMessage.sender_name}</span>
              <span className="text-n-200 truncate block text-[11px]">{replyingToMessage.body || 'مرفق وسائط'}</span>
            </div>
          </div>
          <IconButton
            onClick={() => setReplyingToMessage(null)}
            className="h-auto w-auto min-h-0 p-1.5 rounded-xl text-n-400 hover:text-[var(--text-main)] hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0"
            title="إلغاء الرد"
            aria-label="إلغاء الرد"
            icon={<X className="w-4 h-4" />}
          />
        </div>
      )}

      {/* ASSIGN-C1 (§12.5): وضع التعلم — شارة واضحة وقراءة فقط */}
      {contentAccess === 'learning' && (
        <div className="bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] border border-[color-mix(in_srgb,var(--ok)_20%,transparent)] rounded-2xl p-3 flex items-center gap-2 text-[var(--ok)] dark:text-[var(--ok)] text-xs font-semibold">
          <GraduationCap className="w-4 h-4 shrink-0" />
          <span>وضع التعلم — تشاهد محادثة زميلك للقراءة والتعلّم فقط، ولا يمكنك الإرسال أو التدخل.</span>
        </div>
      )}

      {/* ASSIGN-C1 (§12.4): وصول قراءة فقط — المحادثة مسندة لزميل وسياسة
          الصندوق تُبقيها ظاهرة؛ خيارات الطلب تبقى إن أبقاها المشرف مفعّلة. */}
      {activeConversation && contentAccess === 'readonly' && (
        <div className="bg-surface border border-line rounded-2xl p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted">
            هذه المحادثة مسندة إلى {activeConversation.assigned_staff_name || 'زميلك'} — تظهر لك للقراءة فقط.
          </span>
          {((activeConversation as any)?.server_keep_options ?? true) && (
            <>
              <Button type="button" variant="ghost" onClick={() => submitPermissionRequest('read_write', activeConversation.available_lines?.[0] || activeConversation.line_id)}
                disabled={reqSentType === 'read_write-sending'}
                className="h-9 px-3 rounded-xl bg-accent/10 text-accent text-xs font-bold hover:bg-accent/20 disabled:opacity-60">
                طلب كتابة
              </Button>
              <Button type="button" variant="ghost" onClick={() => submitPermissionRequest('assignment', activeConversation.available_lines?.[0] || activeConversation.line_id)}
                disabled={reqSentType === 'assignment-sending'}
                className="h-9 px-3 rounded-xl bg-surface-muted text-text text-xs font-bold hover:bg-surface disabled:opacity-60">
                طلب إسناد إليّ
              </Button>
            </>
          )}
        </div>
      )}

      {/* شريط الإدخال أو شريط تسجيل الصوت الحي — مخفي في وضعي التعلم والقراءة فقط */}
      {contentAccess === 'learning' || contentAccess === 'readonly' ? null : isRecordingVoice ? (
        <div className="flex items-center justify-between gap-2.5 bg-[color-mix(in_srgb,var(--bad)_40%,transparent)] border border-[color-mix(in_srgb,var(--bad)_40%,transparent)] rounded-2xl p-2.5 text-[var(--ds-on-accent)]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-3 h-3 rounded-full bg-[var(--bad)] animate-ping shrink-0" />
            <RecordingClock className="font-mono text-sm font-bold text-[var(--bad)] shrink-0" />
            {/* موجة حية متحركة */}
            <div className="hidden sm:flex items-center gap-0.5 h-6 px-2" aria-hidden="true">
              {[10, 18, 12, 22, 16, 24, 14, 20, 11, 19, 15, 22, 13, 17].map((h, idx) => (
                <span
                  key={idx}
                  className="w-[3px] rounded-full bg-[color-mix(in_srgb,var(--bad)_80%,transparent)] animate-pulse"
                  style={{ height: `${h}px`, animationDelay: `${idx * 70}ms` }}
                />
              ))}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRecordingLocked((v) => !v)}
              className={`h-9 px-2.5 rounded-xl text-[11px] font-bold gap-1 ${
                recordingLocked ? 'bg-[var(--bad)] text-[var(--ds-on-accent)]' : 'bg-n-800/80 text-[var(--bad)] hover:bg-n-700'
              }`}
              title="تثبيت التسجيل للاستمرار بدون ضغط"
            >
              {recordingLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{recordingLocked ? 'مثبّت' : 'تثبيت'}</span>
            </Button>
            <IconButton
              onClick={() => { setRecordingLocked(false); handleCancelVoiceRecording(); }}
              className="p-2 min-h-[40px] min-w-[40px] rounded-xl bg-n-800 hover:bg-n-700 text-n-300"
              title="إلغاء التسجيل"
              aria-label="إلغاء التسجيل"
              icon={<Trash2 className="w-4 h-4 text-[var(--bad)]" />}
            />
            <Button
              variant="primary"
              onClick={() => { setRecordingLocked(false); handleStopAndSendVoiceRecording(); }}
              disabled={isSendingMedia}
              className="h-auto px-4 py-2 min-h-[40px] bg-[var(--ok)] hover:bg-[var(--ok)] text-[var(--ds-on-accent)] font-bold text-xs gap-1.5 shadow-md"
              title="إنهاء وإرسال التسجيل الصوتي عبر واتساب"
            >
              {isSendingMedia ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 rotate-180" />}
              <span>إرسال الصوت</span>
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSendMessage} className="flex flex-col gap-2 relative">
          <input
            type="file"
            multiple
            ref={fileInputRef}
            onChange={handleMultiFileInputChange}
            className="hidden"
            accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,audio/*,video/*,.zip,.rar"
          />
          {/* بند 6: إدخال الكاميرا المباشر (يلتقط صورة على الهاتف) */}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            ref={cameraInputRef}
            onChange={handleMultiFileInputChange}
            className="hidden"
          />

          {/* بند 6: شريط وسائط المحادثة الحديثة أثناء فتح الصينية */}
          {attachTrayOpen && recentMedia.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1" aria-label="وسائط المحادثة الحديثة">
              <span className="shrink-0 text-[10px] font-bold text-[var(--text-muted)]">حديثة:</span>
              {recentMedia.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title="معاينة الوسائط"
                  onClick={() => {
                    if (onPreviewMedia && (m.kind === 'image' || m.kind === 'video')) onPreviewMedia(m.url, m.kind);
                    else window.open(m.url, '_blank', 'noopener');
                  }}
                  className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)]"
                >
                  {m.kind === 'image' ? (
                    <img src={m.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-[var(--card-elevated)] text-[var(--text-muted)]">
                      <Video className="h-5 w-5" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

                    <div className="flex items-center gap-1.5">
          {/* الشريط الأنيق (تصميم المالك المعتمد 2026-12-01): مشبك
              المرفقات يفتح صينية مضمّنة على الشريط نفسه — اختيار خط
              الإرسال يختفي تماماً أثناء فتحها وزر الإيموجي يبقى ظاهراً */}
          {can('inbox.send_media') && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setAttachTrayOpen((prev) => !prev)}
              className={`h-10 w-10 p-0 shrink-0 rounded-full ${
                attachTrayOpen ? 'bg-[var(--accent)] text-[var(--ds-on-accent)] hover:text-[var(--ds-on-accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
              title="المرفقات"
              aria-label="المرفقات"
              aria-expanded={attachTrayOpen}
            >
              <Paperclip className="w-5 h-5" />
            </Button>
          )}

          {attachTrayOpen && can('inbox.send_media') && (
            <div className="flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[color-mix(in_srgb,var(--accent)_5%,transparent)] px-2 py-1">
              <button type="button" onClick={() => { setAttachTrayOpen(false); openFilePicker('image/*'); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                <ImageIcon className="w-5 h-5 text-[var(--ok)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">صورة</span>
              </button>
              <button type="button" onClick={() => { setAttachTrayOpen(false); openFilePicker('video/*'); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                <Video className="w-5 h-5 text-[var(--accent)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">فيديو</span>
              </button>
              <button type="button" onClick={() => { setAttachTrayOpen(false); openFilePicker('application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip,.rar'); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                <FileText className="w-5 h-5 text-[var(--accent)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">ملف</span>
              </button>
              {onSendRich && (
                <>
                  <button type="button" onClick={() => { setAttachTrayOpen(false); setRichDialogKind('location'); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                    <MapPin className="w-5 h-5 text-[var(--bad)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">موقع</span>
                  </button>
                  <button type="button" onClick={() => { setAttachTrayOpen(false); setRichDialogKind('contact'); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                    <Contact className="w-5 h-5 text-[var(--accent)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">جهة اتصال</span>
                  </button>
                </>
              )}
              <button type="button" onClick={() => { setAttachTrayOpen(false); setPickerTab('sticker'); setShowEmojiPicker(true); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                <Sparkles className="w-5 h-5 text-[var(--warn)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">ملصقات</span>
              </button>
              <button type="button" onClick={() => { setAttachTrayOpen(false); cameraInputRef.current?.click(); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                <Camera className="w-5 h-5 text-[var(--ok)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">كاميرا</span>
              </button>
              {can('inbox.polls') && (
                <button type="button" onClick={() => { setAttachTrayOpen(false); setPollOpen(true); }} className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-[var(--card-elevated)]">
                  <BarChart3 className="w-5 h-5 text-[var(--warn)]" /><span className="text-[10px] font-semibold text-[var(--text-main)]">استطلاع</span>
                </button>
              )}
            </div>
          )}

{/* زر الإيموجي */}
          <div className="relative shrink-0">
            <Button
              ref={emojiBtnRef}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              className="h-11 w-11 md:h-10 md:w-10 p-0 text-[var(--text-muted)] hover:text-[var(--warn)] shrink-0"
              title="لوحة الرموز التعبيرية (الإيموجي)"
            >
              <Smile className="w-5 h-5" />
            </Button>

            <Menu
              open={showEmojiPicker}
              onClose={() => setShowEmojiPicker(false)}
              ariaLabel="لوحة الرموز التعبيرية والملصقات"
              flush
              anchored
              anchorRef={emojiBtnRef}
              className="w-[340px] max-w-[92vw] overflow-hidden"
            >
              <div className="flex border-b border-[var(--border-subtle)] bg-[var(--card-elevated)] text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setPickerTab('emoji')}
                  className={`flex-1 py-2 ${pickerTab === 'emoji' ? 'text-[var(--primary)] border-b-2 border-[var(--primary)]' : 'text-[var(--text-muted)]'}`}
                >
                  😊 وجوه تعبيرية
                </button>
                <button
                  type="button"
                  onClick={() => setPickerTab('sticker')}
                  className={`flex-1 py-2 ${pickerTab === 'sticker' ? 'text-[var(--primary)] border-b-2 border-[var(--primary)]' : 'text-[var(--text-muted)]'}`}
                >
                  ✨ ملصقات سريعة
                </button>
              </div>
              {pickerTab === 'emoji' ? (
                <EmojiPicker
                  onPick={(em) => handleInsertEmoji(em)}
                  fallback={
                    <div className="p-3 grid grid-cols-8 gap-1.5 text-xl">
                      {['😀','😂','🤣','😍','🥰','😘','😜','😎','🥳','🤔','🤫','🙄','😬','😴','👍','👎','👏','🙌','🙏','🤝','🔥','❤️','🎉','✨','🇸🇦','🌹','✈️','🏨','💼','📞','💬','✅','❌','⚠️','💯','👌','🤲','👋','💪','🎯'].map((em) => (
                        <Button
                          variant="ghost"
                          key={em}
                          onClick={() => {
                            handleInsertEmoji(em);
                          }}
                          className="h-auto w-auto min-h-0 p-1 rounded-lg text-xl hover:bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] hover:scale-125 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0"
                        >
                          {em}
                        </Button>
                      ))}
                    </div>
                  }
                />
              ) : (
                <div className="p-3 grid grid-cols-5 gap-2 text-2xl">
                  {['🎉','🌟','✈️','🏨','🧳','🌍','🎁','🥳','🚀','💼','👋','🙏','😊','👍','💙'].map((st) => (
                    <Button
                      variant="ghost"
                      key={st}
                      onClick={() => {
                        setShowEmojiPicker(false);
                        if (onSendRich) onSendRich('sticker', { sticker: st });
                        else handleInsertEmoji(st);
                      }}
                      className="h-10 w-10 min-h-0 p-0 rounded-xl hover:bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] hover:scale-110"
                      title="إرسال ملصق"
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              )}
            </Menu>
          </div>

                      <div className="flex-1" />
            {/* خط الإرسال — زر مدمج صغير يفتح قائمة الخطوط (لا يأكل مساحة الكتابة) */}
            {!attachTrayOpen && (
          <div className="relative shrink-0">
            <Button
              ref={sendLineBtnRef}
              variant="ghost"
              onClick={() => setSendLineMenuOpen((v) => !v)}
              className={`h-10 px-2.5 rounded-xl border text-[11px] font-semibold gap-1.5 max-w-[220px] ${
                sendLineStatus.get(effectiveSendInstance)?.allowed === false
                  ? 'bg-[color-mix(in_srgb,var(--bad)_60%,transparent)] border-[color-mix(in_srgb,var(--bad)_50%,transparent)] text-[var(--bad)] hover:text-[var(--bad)]'
                  : 'bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-[var(--accent)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
              }`}
              title="خط الإرسال — اضغط لاختيار الخط الذي ستُرسل منه"
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0" />
              {/* P10 + نقطة الصحة المشتركة: نقطة ملوّنة وحالة الاتصال نصاً بجانب حبّة خط الإرسال */}
              <LineHealthDot state={lineHealth?.[effectiveSendInstance]} />
              <span className="truncate">{getLineDisplayTitle(effectiveSendInstance)}</span>
              <ChevronDown className="w-3 h-3 shrink-0" />
            </Button>

            <Menu
              open={sendLineMenuOpen}
              onClose={() => setSendLineMenuOpen(false)}
              ariaLabel="خط الإرسال"
              anchored
              anchorRef={sendLineBtnRef}
              className="w-64"
            >
                  <div className="px-2.5 py-1.5 text-[10px] font-bold text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
                    خط الإرسال — اختر الرقم الذي ستُرسل منه
                  </div>
                  {allowedSendInstances.map((inst) => {
                    const st = sendLineStatus.get(inst.name);
                    const isCurrent = inst.name === effectiveSendInstance;
                    return (
                      <Button
                        variant="ghost"
                        key={inst.name}
                        onClick={() => handleChooseSendLine(inst.name)}
                        className={`w-full h-auto justify-start gap-2 px-2.5 py-2 text-xs font-semibold text-right ${
                          isCurrent
                            ? 'bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] text-[var(--accent)]'
                            : st && !st.allowed
                            ? 'text-n-500 hover:bg-[color-mix(in_srgb,var(--bad)_30%,transparent)] hover:text-[var(--bad)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {/* P10: نقطة الصحة للاتصال لا للإذن — الإذن بأيقونة الحظر، والحالة نصاً */}
                        <LineHealthDot state={lineHealth?.[inst.name]} />
                        <span className="flex-1 truncate">{getLineDisplayTitle(inst.name)}</span>
                        {st?.allowed === false && <Ban className="w-3.5 h-3.5 shrink-0 text-[var(--bad)]" />}
                        {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </Button>
                    );
                  })}
            </Menu>
          </div>

                      )}
          </div>

          <div className="flex items-end gap-2">
            <div className="relative flex-1">
<ComposerInput
            ref={composerRef}
            onTextChange={handleComposerTextChange}
            onKeyDown={handleComposerKeyDown}
            placeholder="اكتب رسالتك... ( / للردود الجاهزة، Enter للإرسال)"
            disabled={isSending || isBreakerTripped}
            className="w-full h-ctl ps-11 bg-[var(--card-elevated)] text-sm text-[var(--text-main)] px-4 py-1.5 rounded-2xl border border-[var(--border-subtle)] focus:border-[var(--accent)] outline-none placeholder:text-[var(--text-muted)] disabled:opacity-50"
          />

          {/* ⚡ م4: زر الردود الجاهزة مع المنتقي القابل للبحث */}
          <div className="absolute start-1 bottom-1 z-10">
            <Button
              ref={cannedBtnRef}
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCannedOpen((v) => !v)}
              className="h-8 w-8 p-0 text-[var(--warn)] hover:text-[var(--warn)] shrink-0 rounded-full"
              title="الردود الجاهزة — أو اكتب / في حقل الإرسال"
            >
              <Zap className="w-5 h-5" />
            </Button>

            <Menu
              open={cannedOpen}
              onClose={() => { setCannedOpen(false); setCannedSearch(''); }}
              ariaLabel="الردود الجاهزة"
              flush
              anchored
              anchorRef={cannedBtnRef}
              className="w-80 overflow-hidden"
            >
                  <div className="p-2.5 border-b border-[var(--border-subtle)]">
                    <input
                      autoFocus
                      type="text"
                      value={cannedSearch}
                      onChange={(e) => setCannedSearch(e.target.value)}
                      placeholder="ابحث في الردود الجاهزة..."
                      className="w-full bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {cannedList.length === 0 ? (
                      <div className="p-5 text-center text-xs text-[var(--text-muted)]">
                        لا توجد ردود جاهزة — أضفها من صفحة "الردود الجاهزة"
                      </div>
                    ) : (() => {
                      const s = cannedSearch.trim().toLowerCase();
                      const filteredCanned = s
                        ? cannedList.filter((c) => c.title.toLowerCase().includes(s) || c.body.toLowerCase().includes(s) || (c.shortcut || '').toLowerCase().includes(s))
                        : cannedList;
                      return filteredCanned.length === 0 ? (
                        <div className="p-4 text-center text-xs text-[var(--text-muted)]">لا نتائج مطابقة</div>
                      ) : (
                        filteredCanned.map((c) => (
                          <Button
                            variant="ghost"
                            key={c.id}
                            onClick={() => handleInsertCanned(c)}
                            className="w-full h-auto flex-col items-stretch justify-start gap-0 rounded-none text-right px-3 py-2.5 hover:bg-[var(--card-elevated)] border-b border-[var(--border-subtle)] last:border-b-0 font-normal"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[var(--text-main)] truncate">{c.title}</span>
                              {c.shortcut && (
                                <code className="text-[9px] px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--accent)_15%,transparent)] text-[var(--accent)] shrink-0" dir="ltr">{c.shortcut}</code>
                              )}
                            </div>
                            <p className="text-[10px] text-[var(--text-muted)] mt-0.5 line-clamp-1 leading-relaxed">{expandCannedBody(c.body)}</p>
                          </Button>
                        ))
                      );
                    })()}
                  </div>
            </Menu>
          </div>

                      </div>
            {!hasText ? (
            <IconButton
              onClick={handleStartVoiceRecording}
              disabled={isBreakerTripped}
              className="h-11 w-11 md:h-10 md:w-10 rounded-2xl bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-[var(--ds-on-accent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] shadow-sm"
              title="تسجيل رسالة صوتية"
              aria-label="تسجيل رسالة صوتية"
              icon={<Mic className="w-5 h-5" />}
            />
          ) : (
            <Button
              type="submit"
              variant="primary"
              disabled={!hasText || isSending || isBreakerTripped}
              className="h-11 w-11 md:h-10 md:w-10 p-0 rounded-full flex items-center justify-center bg-gradient-to-r from-[var(--accent)] to-[var(--accent)] hover:from-[var(--accent)] hover:to-[var(--accent)] text-[var(--ds-on-accent)] font-semibold disabled:opacity-40 shadow-sm shrink-0"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4 rotate-180" />
              )}
            </Button>
          )}
                  </div>
</form>
      )}

      {/* نافذة إرسال موقع جغرافي أو جهة اتصال عبر Evolution */}
      {richDialogKind && onSendRich && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--bg-main)_50%,transparent)] flex items-center justify-center p-4"
          onClick={() => setRichDialogKind(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-main)]">
                {richDialogKind === 'location' ? '📍 مشاركة موقع جغرافي' : '👤 مشاركة جهة اتصال'}
              </h3>
              <button
                type="button"
                onClick={() => setRichDialogKind(null)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {richDialogKind === 'location' ? (
              <div className="space-y-2 text-xs">
                <input
                  dir="rtl"
                  placeholder="اسم المكان (مثال: مكتب TripYou - المالكي)"
                  value={locForm.name}
                  onChange={(e) => setLocForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-[var(--text-main)]"
                />
                <input
                  dir="rtl"
                  placeholder="العنوان التفصيلي"
                  value={locForm.address}
                  onChange={(e) => setLocForm((p) => ({ ...p, address: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-[var(--text-main)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    dir="ltr"
                    placeholder="Latitude"
                    value={locForm.latitude}
                    onChange={(e) => setLocForm((p) => ({ ...p, latitude: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-[var(--text-main)] font-mono"
                  />
                  <input
                    dir="ltr"
                    placeholder="Longitude"
                    value={locForm.longitude}
                    onChange={(e) => setLocForm((p) => ({ ...p, longitude: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-[var(--text-main)] font-mono"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="ghost" size="sm" onClick={() => setRichDialogKind(null)}>إلغاء</Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      const lat = parseFloat(locForm.latitude);
                      const lng = parseFloat(locForm.longitude);
                      if (Number.isNaN(lat) || Number.isNaN(lng)) {
                        toast({ title: 'إحداثيات غير صالحة', kind: 'error' });
                        return;
                      }
                      onSendRich('location', {
                        latitude: lat,
                        longitude: lng,
                        name: locForm.name || 'موقع مُشارك',
                        address: locForm.address || '',
                      });
                      setRichDialogKind(null);
                    }}
                  >
                    إرسال الموقع
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <input
                  dir="rtl"
                  placeholder="الاسم الكامل"
                  value={contactForm.fullName}
                  onChange={(e) => setContactForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-[var(--text-main)]"
                />
                <input
                  dir="ltr"
                  placeholder="+9639..."
                  value={contactForm.phoneNumber}
                  onChange={(e) => setContactForm((p) => ({ ...p, phoneNumber: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-[var(--text-main)] font-mono"
                />
                <input
                  dir="rtl"
                  placeholder="الشركة (اختياري)"
                  value={contactForm.organization}
                  onChange={(e) => setContactForm((p) => ({ ...p, organization: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-[var(--text-main)]"
                />
                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="ghost" size="sm" onClick={() => setRichDialogKind(null)}>إلغاء</Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      if (!contactForm.fullName.trim() || !contactForm.phoneNumber.trim()) {
                        toast({ title: 'الاسم والرقم مطلوبان', kind: 'error' });
                        return;
                      }
                      onSendRich('contact', contactForm);
                      setRichDialogKind(null);
                    }}
                  >
                    إرسال جهة الاتصال
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* بند 6: نافذة إنشاء استطلاع رأي (الإرسال موجود عبر /api/polls) */}
      {pollOpen && activeConversation && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-[color-mix(in_srgb,var(--bg-main)_50%,transparent)] flex items-center justify-center p-4"
          onClick={() => setPollOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[var(--card-bg)] border border-[var(--border)] p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-main)]">استطلاع رأي جديد</h3>
              <button
                type="button"
                onClick={() => setPollOpen(false)}
                className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)]"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              dir="rtl"
              placeholder="سؤال الاستطلاع"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-sm text-[var(--text-main)]"
            />
            <div className="space-y-2">
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    dir="rtl"
                    placeholder={`خيار ${i + 1}`}
                    value={opt}
                    onChange={(e) => setPollOptions((prev) => prev.map((o, j) => (j === i ? e.target.value : o)))}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-right text-sm text-[var(--text-main)]"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      aria-label="حذف الخيار"
                      onClick={() => setPollOptions((prev) => prev.filter((_, j) => j !== i))}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--bad)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ''])}
                  className="text-xs font-bold text-[var(--accent-text)]"
                >
                  + إضافة خيار
                </button>
              )}
            </div>
            <label className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-main)]">
              <span>السماح باختيارات متعددة</span>
              <input
                type="checkbox"
                checked={pollMulti}
                onChange={(e) => setPollMulti(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setPollOpen(false)}>إلغاء</Button>
              <Button
                variant="primary"
                size="sm"
                disabled={pollSending || !pollQuestion.trim() || pollOptions.map((o) => o.trim()).filter(Boolean).length < 2}
                onClick={() => void sendPoll()}
              >
                {pollSending ? 'جارٍ الإرسال…' : 'إرسال الاستطلاع'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
