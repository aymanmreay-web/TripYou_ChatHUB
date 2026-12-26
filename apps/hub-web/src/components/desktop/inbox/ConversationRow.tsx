'use client';

/**
 * صف قائمة المحادثات — أُعيد بناؤه في WP4 (خطة التنفيذ v2، ‏§5-WP4، ‏G11)
 * على تصميم v3: ارتفاعه من رمز WP1 ‏(‎--row-h‎: ‏64 مريحة / 56 مدمجة)،
 * صورة squircle بشارة لون الخط على ركنها، الاسم بخط القائمة (13.5px)
 * والوقت، معاينة بأيقونة نوع آخر رسالة وعلامة «صادرة» عند كونها منا،
 * وعدّاد SLA فقط حين تنتظر محادثة فردية رداً (آخر رسالة من العميل
 * ولم نرد بعدها).
 * لا شارة حالة في الصف (قرار 7: الحالة في الترويسة ولوحة المعلومات،
 * والصف للإشارة السريعة فقط) — وهذا يجعل الصف متوافقاً مع مسح
 * الحالات G13 حين تصبح الحالة NULL.
 *
 * FIX-INBOX-2 (تشخيص 2026-11-24 + قرارات المالك في اليوم نفسه):
 * - قصّ داخلي (overflow-hidden) وسلاسل min-w-0 كاملة حتى لا يفيض
 *   المحتوى على الفواصل عند الأسماء العربية الطويلة والعدّادات الكبيرة.
 * - موضع محجوز ثابت لعدّاد SLA في سطر المعاينة بدل مشاركته العرض.
 * - لا عدّ أعضاء للمجموعات في الصف (يبقى في الترويسة واللوحة).
 * - غير المقروء بلا دائرة عدد خضراء: نقطة بلون التمييز + وقت ومعاينة
 *   بخط عريض ملوّن؛ العدد نفسه يعيش في تبويب «غير المقروءة» فقط.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BarChart3,
  BellOff,
  Check,
  CheckCheck,
  FileText,
  Image as ImageIcon,
  Lock,
  Mic,
  Pin,
  PinOff,
  Sticker,
  Trash2,
  Video,
} from 'lucide-react';
import { ConversationItem } from '../../../types';
import { AR } from '../../../lib/i18n/ar';
import { SlaTimer } from './SlaTimer';
import { slaAppliesTo } from '../../../lib/inbox/uiMaps';
import { Avatar } from '../../ui';

/** أيقونة نوع آخر رسالة بحسب حقل المعاينة (WP4) — بلا أيقونة للنص العادي */
const KIND_ICON: Record<string, typeof Mic | undefined> = {
  audio: Mic,
  image: ImageIcon,
  document: FileText,
  video: Video,
  sticker: Sticker,
  poll: BarChart3,
  text: undefined,
};

/** البادئات الإيموجية التي يبنيها رسم Evolution في نص المعاينة — تُزال عند وجود أيقونة النوع حتى لا تتكرر الإشارة */
const KIND_EMOJI: Record<string, string> = {
  audio: '🎵',
  image: '📷',
  document: '📄',
  video: '🎥',
  sticker: '🎨',
  poll: '📊',
};

interface ConversationRowProps {
  conv: ConversationItem;
  isSelected: boolean;
  onSelect: (id: string) => void;
  getLineDisplayTitle: (id: string) => string;
  /** هل نحن في وضع «كل الخطوط»؟ عندها تظهر شارة الخطوط المتعددة للمحادثات المشتركة */
  multiLine: boolean;
  /** لون شارة الخط على ركن الصورة (من نوع الخط) — يُحسب في الأب من uiMaps */
  lineBadgeColor?: string;
  /** WP9: وضع التحديد الجماعي — النقر يبدّل التحديد لا يفتح المحادثة، وتظهر دائرة التحديد */
  selectMode?: boolean;
  /** WP9: هل هذا الصف محدد داخل وضع التحديد؟ */
  isChecked?: boolean;
  /** WP9: تبديل تحديد الصف (وضع التحديد) */
  onToggleSelect?: (id: string) => void;
  /** WP9: ضغطة مطوّلة على الصف — تدخل وضع التحديد وتحدد هذا الصف */
  onLongPress?: (id: string) => void;
  /**
   * قائمة إجراءات الصف (قاعدة 2026-12-01): الضغطة المستمرة على الجوال
   * أو النقر الأيمن على سطح المكتب يفتحان قائمة الصف (تثبيت/حذف/تحديد)
   * — وعند تمريرها تتقدّم على سلوك WP9 المباشر (دخول التحديد يبقى
   * خياراً داخل القائمة نفسها).
   */
  onLongPressMenu?: (conv: ConversationItem, pos: { x: number; y: number }) => void;
  // قرار المالك 2026-12-02 00:06: السحب يميناً/يساراً مهمة جوال فقط —
  // صف سطح المكتب بلا سحب إطلاقاً؛ إجراءاته من قائمة الصف (نقر أيمن/⋮).
}

export function ConversationRow({
  conv,
  isSelected,
  onSelect,
  lineBadgeColor,
  selectMode = false,
  isChecked = false,
  onToggleSelect,
  onLongPress,
  onLongPressMenu,
}: ConversationRowProps) {
  // WP9: الضغطة المطوّلة (550ms بلا حركة معتبرة) تدخل وضع التحديد؛
  // النقرة التي تلي إطلاقها تُبتلع حتى لا تفتح المحادثة خطأً.
  // 2026-12-01: بوجود قائمة الصف، الضغطة المطوّلة تفتحها (وفيها خيار
  // التحديد نفسه) — لا إجراء من ضغطة واحدة أبداً.
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);

  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    pressStart.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (selectMode || (!onLongPress && !onLongPressMenu)) return;
    pressStart.current = { x: e.clientX, y: e.clientY };
    const start = pressStart.current;
    pressTimer.current = setTimeout(() => {
      suppressClick.current = true;
      if (onLongPressMenu) onLongPressMenu(conv, { x: start.x, y: start.y });
      else if (onLongPress) onLongPress(conv.id);
      pressTimer.current = null;
    }, 550);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pressStart.current) {
      const dx = Math.abs(e.clientX - pressStart.current.x);
      const dy = Math.abs(e.clientY - pressStart.current.y);
      if (dx > 8 || dy > 8) cancelPress();
    }
  };

  const endPointer = () => {
    cancelPress();
  };

  const handleClick = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (selectMode) {
      onToggleSelect?.(conv.id);
      return;
    }
    onSelect(conv.id);
  };
  const kind = conv.last_message_kind;
  const KindIcon = kind ? KIND_ICON[kind] : undefined;

  // نص المعاينة: إزالة البادئة الإيموجية عند رسم أيقونة النوع بدلاً عنها (عرض فقط)
  let preview = (conv.last_message_text || '').replace(/\{(?:name|الاسم|اسم)\}/gi, conv.title || '').replace(/https?:\/\/\S+/g, 'رابط').replace(/\S+@(?:g\.us|s\.whatsapp\.net|lid|newsletter)/g, '');
  const emoji = kind ? KIND_EMOJI[kind] : undefined;
  if (emoji && preview.startsWith(emoji)) {
    preview = preview.slice(emoji.length).trimStart();
  }

  // عدّاد SLA في الصف: فردية فقط، وآخر رسالة من العميل (لم نرد بعدها بعد)
  // P6: خانة العدّاد (w-16) تُحجز فقط حين سيُرسم العدّاد فعلاً — بلا طابع
  // عميل أو بحالة لا ينطبق عليها SLA كان SlaTimer يرجع null وتبقى الخانة
  // فارغة محجوزة في كل صف.
  const showSla =
    !conv.is_group &&
    conv.last_message_from_me !== true &&
    !!conv.last_customer_message_timestamp &&
    slaAppliesTo(conv.status);

  // FIX-INBOX-2: إشارة غير المقروء الجديدة (نقطة + خط عريض ملوّن)
  const unread = conv.unread_count > 0;

  // مصدر الصورة: الرابط المباشر ثم وكيل الصور المحلي (كما كان قبل WP4)
  const proxySrc = conv.chat_jid
    ? `/api/avatars/${encodeURIComponent(conv.chat_jid)}?instance=${encodeURIComponent(conv.line_id || 'Master')}`
    : undefined;
  const avatarSrc = conv.avatar_url || proxySrc;

  return (
    <div className="relative shrink-0 rounded-2xl overflow-hidden" dir="rtl">
    <button
      type="button"
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerLeave={endPointer}
      onContextMenu={
        selectMode
          ? (e) => e.preventDefault()
          : onLongPressMenu
            ? (e) => {
                e.preventDefault();
                onLongPressMenu(conv, { x: e.clientX, y: e.clientY });
              }
            : undefined
      }
      aria-current={isSelected || undefined}
      aria-pressed={selectMode ? isChecked : undefined}
      className={`relative flex h-auto min-h-[72px] shrink-0 w-full touch-pan-y justify-start items-center gap-3 overflow-hidden rounded-2xl border px-3 py-2.5 text-right font-normal transition-all duration-150 bg-[var(--card-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-glow)] ${
        isSelected
          ? 'bg-[color-mix(in_srgb,var(--accent)_12%,var(--card-bg))] border-[var(--border-glow)] shadow-[0_6px_20px_-10px_color-mix(in_srgb,var(--primary)_55%,transparent)]'
          : 'border-transparent hover:bg-[var(--card-elevated)] hover:border-[var(--border-subtle)]'
      } ${selectMode && isChecked ? 'bg-[color-mix(in_srgb,var(--accent)_15%,var(--card-bg))] border-[var(--accent)]/40' : ''}`}
    >
      {isSelected && (
        <span
          aria-hidden="true"
          className="absolute right-0 top-1/2 -translate-y-1/2 h-8 w-1 rounded-l-full bg-[var(--primary)] shadow-[0_0_8px_var(--primary)]"
        />
      )}
      {selectMode && (
        <span
          aria-hidden="true"
          className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 ${
            isChecked
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--ds-on-accent)]'
              : 'border-[var(--text-muted)] bg-transparent'
          }`}
        >
          {isChecked && <Check className="h-3.5 w-3.5" strokeWidth={3.5} />}
        </span>
      )}
      {/* مجموعة عرض على خطين: لا شارة خط ولا تلميح باسم خط (قاعدة المالك:
          لا خطّ في أسطح القراءة) — تُكتم نقطة اللون وتلميح الصورة معاً */}
      <span className="row-avatar relative shrink-0" title={conv.available_lines && conv.available_lines.length > 1 ? undefined : conv.line_title}>
        {/* FIX-INBOX-2 (بند 13، قرار المالك 2026-11-24): محادثة فردية غير
            مقروءة = حلقة غوغل المتحركة حول الصورة (عميل يتحدث/ينتظر الآن)؛
            تختفي فور القراءة، والمجموعات لا تأخذها (إشارتها النقطة + العريض).
            مؤشر حالة يحل محل الشارة الرقمية المحذوفة — موثّق في التسليم
            بخصوص سقف العناصر المتحركة §3-ج. */}
        {unread && !conv.is_group ? (
          <span className="avatar-ring inline-flex shrink-0 rounded-full p-[2px]">
            <Avatar
              name={conv.title}
              seed={conv.chat_jid}
              size={42}
              src={avatarSrc}
              fallbackSrc={conv.avatar_url ? proxySrc : undefined}
              presenceColor={conv.available_lines && conv.available_lines.length > 1 ? undefined : lineBadgeColor}
            />
          </span>
        ) : (
          <Avatar
            name={conv.title}
            seed={conv.chat_jid}
            size={42}
            src={avatarSrc}
            fallbackSrc={conv.avatar_url ? proxySrc : undefined}
            presenceColor={conv.available_lines && conv.available_lines.length > 1 ? undefined : lineBadgeColor}
          />
        )}
      </span>

      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <span className="flex w-full min-w-0 items-center gap-1.5">
          <span data-row-name className="min-w-0 truncate font-semibold text-list text-[var(--text-main)]">
            <bdi dir="auto" className="tabular-nums">{conv.title}</bdi>
          </span>
          <span className="flex-1" />
          {conv.is_pinned && (
            <Pin
              className="h-3.5 w-3.5 shrink-0 rotate-45 text-[var(--accent)]"
              role="img"
              aria-label={AR.list.pinned}
            />
          )}
          <span className={`row-time shrink-0 text-micro ${unread ? 'font-bold text-[var(--accent)]' : 'text-n-400'}`}>
            <bdi>{conv.last_message_at}</bdi>
          </span>
        </span>

        <span className="flex w-full min-w-0 items-center gap-1.5">
          {conv.last_message_from_me && (
            <CheckCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-label="آخر رسالة صادرة منا" />
          )}
          {KindIcon && <KindIcon className="h-3.5 w-3.5 shrink-0 text-n-400" aria-hidden="true" />}
          {conv.is_locked && (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--bad)]" aria-label="محادثة مقفلة بقفلك" />
          )}
          <span className={`row-preview min-w-0 flex-1 truncate text-meta leading-snug ${unread ? 'font-semibold text-[var(--accent)]' : 'text-n-300'}`}>{preview}</span>
          {showSla && (
            <span className="row-sla flex shrink-0 items-center justify-end">
              <SlaTimer since={conv.last_customer_message_timestamp} status={conv.status} isGroup={false} />
            </span>
          )}
        </span>
      </span>

      {conv.is_muted && (
        <BellOff
          className="h-3.5 w-3.5 shrink-0 text-n-400"
          role="img"
          aria-label={AR.select.mutedBadge}
        />
      )}

      {unread && (
        <span
          className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
          role="img"
          aria-label={`رسائل غير مقروءة: ${conv.unread_count}`}
        />
      )}
    </button>
    </div>
  );
}
