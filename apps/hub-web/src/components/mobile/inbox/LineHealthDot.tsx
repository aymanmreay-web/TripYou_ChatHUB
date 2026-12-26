/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * نقطة صحة الخط المشتركة: نقطة ملوّنة + حالة الاتصال نصاً بالعربية.
 * المصدر: connectionStatus من Evolution عبر useInboxData (instances).
 * open ← أخضر «متصل» · connecting ← أصفر «جارٍ الاتصال» ·
 * close/أي حالة أخرى/غياب البيانات ← أحمر «غير متصل».
 * لون النقطة من المصدر المشترك lineHealthMeta حتى لا تتباعد الألوان
 * عن بقية الأسطح، والنص هنا صريح بجانب النقطة (لا تلميح hover فقط).
 */
import React from 'react';
import { lineHealthMeta } from '../../../lib/inbox/lineHealth';

export type LineHealthState = 'open' | 'close' | 'connecting' | string | null | undefined;

export function lineHealthLabel(state: LineHealthState): string {
  if (state === 'open') return 'متصل';
  if (state === 'connecting') return 'جارٍ الاتصال';
  return 'غير متصل';
}

export function LineHealthDot({
  state,
  showLabel = true,
  className = '',
}: {
  state: LineHealthState;
  showLabel?: boolean;
  className?: string;
}) {
  const meta = lineHealthMeta(state);
  const label = lineHealthLabel(state);
  return (
    <span
      className={`inline-flex items-center gap-1 shrink-0 ${className}`}
      data-line-health={state || 'unknown'}
      title={label}
    >
      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} aria-hidden />
      {showLabel && <span className="text-[10px] font-semibold leading-none">{label}</span>}
    </span>
  );
}
