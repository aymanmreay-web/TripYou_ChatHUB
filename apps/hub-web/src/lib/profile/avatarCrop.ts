/**
 * حسابات قصّ الصورة الشخصية (المرحلة 10: رفع وقص الصورة) — دوال نقية.
 * النموذج: مربع قصّ بجانب = أصغر بُعد في الصورة مقسوماً على التكبير،
 * ومركزه يتحرك ضمن الرخو المتاح بحسب إزاحتين معياريتين في [-1, 1].
 * المستطيل الناتج يبقى دائماً داخل حدود الصورة.
 */
export interface CropState {
  /** التكبير: 1 = بلا تكبير، حتى 4 */
  scale: number;
  /** إزاحة أفقية معيارية في [-1, 1] */
  offsetX: number;
  /** إزاحة عمودية معيارية في [-1, 1] */
  offsetY: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  side: number;
}

export const DEFAULT_CROP: CropState = { scale: 1, offsetX: 0, offsetY: 0 };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** تطبيع حالة قصّ قادمة من منزلقات الواجهة إلى النطاقات الآمنة */
export function clampCropState(s: CropState): CropState {
  return {
    scale: clamp(Number.isFinite(s.scale) ? s.scale : 1, 1, 4),
    offsetX: clamp(Number.isFinite(s.offsetX) ? s.offsetX : 0, -1, 1),
    offsetY: clamp(Number.isFinite(s.offsetY) ? s.offsetY : 0, -1, 1),
  };
}

/** مستطيل القص بالمصدر (بكسل) لصورة بأبعاد معطاة وحالة قصّ معطاة */
export function computeCropRect(imgW: number, imgH: number, raw: CropState): CropRect {
  const s = clampCropState(raw);
  const side = Math.min(imgW, imgH) / s.scale;
  const slackX = (imgW - side) / 2;
  const slackY = (imgH - side) / 2;
  const cx = imgW / 2 + s.offsetX * slackX;
  const cy = imgH / 2 + s.offsetY * slackY;
  return {
    sx: clamp(cx - side / 2, 0, Math.max(0, imgW - side)),
    sy: clamp(cy - side / 2, 0, Math.max(0, imgH - side)),
    side,
  };
}
