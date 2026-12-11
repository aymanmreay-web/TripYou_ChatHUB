/**
 * منطق خدمة التأكيد الموحدة ask() النقي — بديل كل window.confirm/alert
 * (القسم 15-ب/4). التطبيع والتحقق هنا، والعرض في OverlayProvider.
 */
import { OVERLAY_TEXTS } from './texts';
import type { AskOptions, NormalizedAskOptions } from './types';

export function normalizeAskOptions(input: AskOptions): NormalizedAskOptions {
  const requireType = input.requireType?.trim() ? input.requireType.trim() : undefined;
  return {
    title: input.title.trim(),
    body: input.body?.trim() ? input.body.trim() : undefined,
    confirmLabel: input.confirmLabel?.trim() || OVERLAY_TEXTS.confirm,
    cancelLabel: input.cancelLabel?.trim() || OVERLAY_TEXTS.cancel,
    danger: !!input.danger,
    requireType,
    extraLabel: input.extraLabel?.trim() ? input.extraLabel.trim() : undefined,
  };
}

/** أخطاء تحقق تظهر كمتن مضمّن، لا كنافذة أصلية. فارغة = صالح. */
export function validateAskOptions(input: AskOptions): string[] {
  const errors: string[] = [];
  if (!input.title || !input.title.trim()) errors.push('عنوان التأكيد مطلوب');
  return errors;
}

/** هل زر التأكيد مفعّل؟ عند requireType لا يُفعَّل إلا بالتطابق الحرفي بعد القص. */
export function canConfirmAsk(opts: NormalizedAskOptions, typed: string): boolean {
  if (!opts.requireType) return true;
  return typed.trim() === opts.requireType;
}
