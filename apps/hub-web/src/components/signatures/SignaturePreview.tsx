'use client';

import React from 'react';
import { ComposedSignature } from '../../lib/signatures/composeSignature';
import {
  DEFAULT_APPEARANCE,
  SignatureAppearance,
} from '../../lib/signatures/appearance';
import { signatureBoxStyle, signatureFontStyle } from '../../lib/signatures/useAppearance';

/**
 * معاينة التوقيع كما سيظهر للعميل — فقاعة رسالة فيها سطر التوقيع أسفل النص.
 * تعرض ناتج composeSignature نفسه (لا تركيب ثانٍ هنا) فتطابق المعاينة المُرسَل.
 * عند تفعيل أي خيار مظهر (2026-12-01) تُعرَض الشريحة المُرسَلة حرفياً
 * (styledText: فاصل/عريض/مائل/مونوسبيس) بخط ومربع المنصة المختارين.
 */
export function SignaturePreview({
  composed,
  sampleBody = 'السلام عليكم، وصلنا التحويل وجارٍ تأكيد الحجز.',
  appearance = DEFAULT_APPEARANCE,
}: {
  composed: ComposedSignature;
  sampleBody?: string;
  appearance?: SignatureAppearance;
}) {
  const { parts } = composed;
  const styledSlice =
    composed.applied && composed.styledText && composed.styledText !== composed.text
      ? composed.styledText
      : null;
  return (
    <div
      className="rounded-2xl rounded-tr-md p-3 text-white shadow-sm"
      style={{ background: 'var(--accent)' }}
    >
      <p className="text-xs leading-relaxed">{sampleBody}</p>
      {composed.applied ? (
        styledSlice ? (
          <p
            className="mt-1.5 text-[11px] leading-relaxed opacity-95 whitespace-pre-wrap rounded-lg px-2 py-1"
            style={{ ...signatureFontStyle(appearance), ...signatureBoxStyle(appearance) }}
          >
            {styledSlice}
          </p>
        ) : (
          <p className="mt-1.5 text-[11px] leading-relaxed opacity-90 flex items-center gap-1 flex-wrap">
          <span>{parts.name}</span>
          {parts.dotColor && (
            <>
              <span aria-hidden>·</span>
              <span
                aria-label="نقطة اللون"
                className="inline-block w-2.5 h-2.5 rounded-full border border-white/50"
                style={{ background: parts.dotColor }}
              />
            </>
          )}
          {parts.lineLabel && (
            <>
              <span aria-hidden>·</span>
              <span>{parts.lineLabel}</span>
            </>
          )}
          </p>
        )
      ) : (
        <p className="mt-1.5 text-[11px] opacity-75">— بلا توقيع على هذه الرسالة —</p>
      )}
    </div>
  );
}
