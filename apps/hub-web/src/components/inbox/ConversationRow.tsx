'use client';

/**
 * صف قائمة المحادثات — أُعيد بناؤه في WP4 (خطة التنفيذ v2، ‏§5-WP4، ‏G11)
 * على تصميم v3: ارتفاعه من رمز WP1 ‏(‎--row-h‎: ‏64 مريحة / 56 مدمجة)،
 * صورة squircle بشارة لون الخط على ركنها، الاسم بخط القائمة (13.5px)
 * والوقت، معاينة بأيقونة نوع آخر رسالة وعلامة «صادرة» عند كونها منا،
 * رمز الأعضاء بلا كلمات للمجموعات، شارة غير مقروء، وعدّاد SLA فقط حين
 * تنتظر محادثة فردية رداً (آخر رسالة من العميل ولم نرد بعدها).
 * لا شارة حالة في الصف (قرار 7: الحالة في الترويسة ولوحة المعلومات،
 * والصف للإشارة السريعة فقط) — وهذا يجعل الصف متوافقاً مع مسح
 * الحالات G13 حين تصبح الحالة NULL.
 */
import React from 'react';
import {
  BarChart3,
  CheckCheck,
  FileText,
  Image as ImageIcon,
  Mic,
  Sticker,
  Video,
  Users,
} from 'lucide-react';
import { ConversationItem } from '../../types';
import { SlaTimer } from './SlaTimer';
import { Avatar, Button } from '../ui';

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
}

export function ConversationRow({ conv, isSelected, onSelect, lineBadgeColor }: ConversationRowProps) {
  const kind = conv.last_message_kind;
  const KindIcon = kind ? KIND_ICON[kind] : undefined;

  // نص المعاينة: إزالة البادئة الإيموجية عند رسم أيقونة النوع بدلاً عنها (عرض فقط)
  let preview = conv.last_message_text || '';
  const emoji = kind ? KIND_EMOJI[kind] : undefined;
  if (emoji && preview.startsWith(emoji)) {
    preview = preview.slice(emoji.length).trimStart();
  }

  // عدّاد SLA في الصف: فردية فقط، وآخر رسالة من العميل (لم نرد بعدها بعد)
  const showSla = !conv.is_group && conv.last_message_from_me !== true;

  // مصدر الصورة: الرابط المباشر ثم وكيل الصور المحلي (كما كان قبل WP4)
  const proxySrc = conv.chat_jid
    ? `/api/avatars/${encodeURIComponent(conv.chat_jid)}?instance=${encodeURIComponent(conv.line_id || 'Master')}`
    : undefined;
  const avatarSrc = conv.avatar_url || proxySrc;

  return (
    <Button
      variant="ghost"
      onClick={() => onSelect(conv.id)}
      aria-current={isSelected || undefined}
      className={`h-[var(--row-h)] min-h-0 [@media(hover:none)]:min-h-0 w-full justify-start gap-2.5 rounded-none px-3 py-0 text-right font-normal ${
        isSelected
          ? 'bg-[var(--card-elevated)] shadow-[0_10px_28px_-16px_color-mix(in_srgb,var(--text-main)_45%,transparent)] ring-1 ring-[var(--border-glow)]'
          : ''
      }`}
    >
      <span className="relative shrink-0" title={conv.line_title}>
        <Avatar
          name={conv.title}
          seed={conv.chat_jid}
          size={40}
          src={avatarSrc}
          fallbackSrc={conv.avatar_url ? proxySrc : undefined}
          presenceColor={lineBadgeColor}
        />
      </span>

      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span className="flex items-center gap-1.5">
          <span data-row-name className="truncate font-semibold text-list text-[var(--text-main)]">
            {conv.title}
          </span>
          {conv.is_group && conv.participant_count ? (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 text-micro text-n-400"
              title={`عدد الأعضاء: ${conv.participant_count}`}
            >
              <Users className="h-3 w-3" aria-hidden="true" />
              <bdi>{conv.participant_count}</bdi>
            </span>
          ) : null}
          <span className="flex-1" />
          <span className="shrink-0 text-micro text-n-400">
            <bdi>{conv.last_message_at}</bdi>
          </span>
        </span>

        <span className="flex items-center gap-1.5">
          {conv.last_message_from_me && (
            <CheckCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-label="آخر رسالة صادرة منا" />
          )}
          {KindIcon && <KindIcon className="h-3.5 w-3.5 shrink-0 text-n-400" aria-hidden="true" />}
          <span className="truncate text-meta leading-snug text-n-300">{preview}</span>
          {showSla && (
            <SlaTimer since={conv.last_customer_message_timestamp} status={conv.status} isGroup={false} />
          )}
        </span>
      </span>

      {conv.unread_count > 0 && (
        <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-micro font-bold text-[var(--bubble-user-text)]">
          <bdi>{conv.unread_count}</bdi>
        </span>
      )}
    </Button>
  );
}
