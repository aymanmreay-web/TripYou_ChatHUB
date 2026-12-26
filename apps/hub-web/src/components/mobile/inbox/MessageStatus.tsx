/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * علامات إيصال الرسالة الصادرة — الحالات الست (WP5 — G16).
 *
 * قيد الإرسال: ساعة باهتة. أُرسلت: ✓ مفردة باهتة. سُلّمت: ✓✓ باهتة.
 * قُرئت: ✓✓ متوهجة. شُغّلت (صوتية): ✓✓ متوهجة. فشلت: علامة تنبيه
 * حمراء مع زر إعادة محاولة يعيد نص الرسالة إلى الملحن (طبقة عرض
 * فقط — منطق الإرسال لا يُمس). كل حالة بتسمية عربية من ar.ts.
 */
import React from 'react';
import { AlertCircle, Check, CheckCheck, Clock, RotateCcw } from 'lucide-react';
import type { MessageStatus } from '../../../types';
import { AR } from '../../../lib/i18n/ar';
import { IconButton } from '../../ui';

const GLOW = '[filter:drop-shadow(0_0_3px_currentColor)]';

export function MessageStatusTicks({
  status,
  onRetry,
}: {
  status?: MessageStatus;
  onRetry?: () => void;
}) {
  if (!status) return null;

  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 text-[var(--bad)]" data-status={status}>
        <AlertCircle className="h-3.5 w-3.5" aria-hidden />
        <span role="img" aria-label={AR.chat.statusFailed} title={AR.chat.statusFailed}>
          {AR.chat.statusFailed}
        </span>
        {onRetry && (
          <IconButton
            aria-label={AR.chat.statusRetry}
            title={AR.chat.statusRetry}
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={(e) => {
              e.stopPropagation();
              onRetry();
            }}
            className="h-6 w-6 text-[var(--bad)] hover:bg-black/10"
          />
        )}
      </span>
    );
  }

  switch (status) {
    case 'queued':
    case 'sending':
      return (
        <span
          className="inline-flex items-center opacity-70"
          role="img"
          aria-label={AR.chat.statusSending}
          title={AR.chat.statusSending}
          data-status={status}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden />
        </span>
      );
    case 'sent':
      return (
        <span
          className="inline-flex items-center opacity-70"
          role="img"
          aria-label={AR.chat.statusSent}
          title={AR.chat.statusSent}
          data-status={status}
        >
          <Check className="h-3.5 w-3.5" aria-hidden />
        </span>
      );
    case 'delivered':
      return (
        <span
          className="inline-flex items-center opacity-70"
          role="img"
          aria-label={AR.chat.statusDelivered}
          title={AR.chat.statusDelivered}
          data-status={status}
        >
          <CheckCheck className="h-3.5 w-3.5" aria-hidden />
        </span>
      );
    case 'read':
      return (
        <span
          className="inline-flex items-center text-cyan-200"
          role="img"
          aria-label={AR.chat.statusRead}
          title={AR.chat.statusRead}
          data-status={status}
        >
          <CheckCheck className={`h-3.5 w-3.5 ${GLOW}`} aria-hidden />
        </span>
      );
    case 'played':
      return (
        <span
          className="inline-flex items-center text-cyan-200"
          role="img"
          aria-label={AR.chat.statusPlayed}
          title={AR.chat.statusPlayed}
          data-status={status}
        >
          <CheckCheck className={`h-3.5 w-3.5 ${GLOW}`} aria-hidden />
        </span>
      );
    default:
      return null;
  }
}
