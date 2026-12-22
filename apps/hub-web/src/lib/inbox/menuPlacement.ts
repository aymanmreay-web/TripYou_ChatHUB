/**
 * @task موضع القوائم الذكي الكامل الظهور (عطل حي 2026-12-22)
 * القائمة تفتح كاملة دائماً: تنزل إن اتسعت المساحة تحت نقطة الفتح،
 * وتصعد فوقها إن ضاقت، وتُحبس داخل الشاشة مع تمرير داخلي عند الحاجة.
 * الحبس بارتفاع مفترض أصغر من طول القائمة الحقيقي كان يقصّ آخر خياراتها.
 */
export interface MenuPlacement { left: number; top: number; maxHeight: number; }

export function placeMenu(
  x: number, y: number, width: number, height: number,
  viewportWidth: number, viewportHeight: number, margin = 12,
): MenuPlacement {
  const maxHeight = Math.max(120, viewportHeight - margin * 2);
  const h = Math.min(height || maxHeight, maxHeight);
  const left = Math.max(margin, Math.min(x, viewportWidth - width - margin));
  let top = y;
  if (y + h > viewportHeight - margin) top = y - h; // تصعد فوق نقطة الفتح
  top = Math.max(margin, Math.min(top, viewportHeight - margin - h));
  return { left, top, maxHeight };
}
