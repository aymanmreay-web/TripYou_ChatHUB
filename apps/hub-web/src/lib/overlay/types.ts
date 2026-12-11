/**
 * أنواع نظام التراكبات الموحّد (المرحلة 2، القسم 15 من الخطة الرئيسية).
 * ثلاثة أنواع تراكب فقط: Dialog لقرار قصير، Panel/ Sheet للمحتوى الغني
 * بتبويبات أو خطوات، وMenu/Popover للخيارات السريعة.
 */
export type OverlayKind = 'dialog' | 'panel' | 'menu';

/** الأنواع «الأولية» التي لا يتكدّس منها إلا واحد في وقت واحد (قاعدة المستوى الواحد). */
export type PrimaryOverlayKind = 'dialog' | 'panel';

export interface AskOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** خطر: زر التأكيد بلون الخطر وأيقونة تحذير. */
  danger?: boolean;
  /** كلمة يجب كتابتها حرفياً لتفعيل التأكيد (للحذف النهائي مثلاً). */
  requireType?: string;
  /** خيار ثالث اختياري (حارس التغييرات: حفظ/تجاهل/بقاء) — يُحسم بـreason='extra'. */
  extraLabel?: string;
}

export type AskCancelReason = 'cancel' | 'escape' | 'backdrop' | 'replaced' | 'programmatic' | 'extra';

export type AskResolution =
  | { confirmed: true }
  | { confirmed: false; reason: AskCancelReason };

export interface NormalizedAskOptions {
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  requireType?: string;
  extraLabel?: string;
}

export type NotifyKind = 'success' | 'error' | 'info' | 'notification' | 'banner';

export interface NotifyInput {
  title: string;
  body?: string;
  kind?: NotifyKind;
  durationMs?: number;
}

export interface NormalizedNotify {
  title: string;
  body?: string;
  /** نوع العرض في Toaster القائم (banner يُعرض كمعلومة لاصقة). */
  toastKind: 'success' | 'error' | 'info' | 'notification';
  kind: NotifyKind;
  durationMs: number;
  /** banner: حالة نظام مستمرة لا تختفي بسرعة. */
  sticky: boolean;
  /** مفتاح إزالة التكرار داخل قائمة الانتظار. */
  dedupeKey: string;
}
