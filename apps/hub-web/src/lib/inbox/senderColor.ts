/**
 * ألوان أسماء مرسلي المجموعات — من ملف التصميم المعتمد (W-02):
 * الألوان الثلاثة الموثّقة حرفيًا في تجهيزات التصميم لأسماء المرسلين
 * داخل فقاعات المحادثة (كهرماني / سماوي / زمردي). يُسند اللون بثبات
 * لكل مرسل عبر تجزئة djb2 لمفتاحه (key_participant عادةً) — نفس لون
 * المرسل في كل محادثة وكل جلسة، كما يفعل واتساب.
 */
export const SENDER_NAME_COLORS = ['#F59E0B', '#38BDF8', '#34D399'] as const;

export function senderNameColor(key: string | null | undefined): string {
  const s = (key || '').trim();
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  }
  return SENDER_NAME_COLORS[h % SENDER_NAME_COLORS.length];
}
