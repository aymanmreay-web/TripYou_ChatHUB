/**
 * P7: استخراج الزملاء المُشار إليهم بـ@الاسم من نص رسالة مجموعة.
 *
 * المؤلّف يُدرج «@الاسم الكامل» عند اختيار زميل — المطابقة هنا على الاسم
 * الكامل كما هو في hub.staff. الأسماء الأطول تُستهلك أولاً حتى لا يدّعي
 * اسمٌ قصير إشارةَ اسمٍ أطول يبدأ به («@أحمد سامي» ليست إشارة لـ«أحمد»).
 * دالة نقية: لا قاعدة ولا شبكة — الكتابة في مسار الإرسال الخادمي.
 */
export interface MentionStaff {
  id: string;
  full_name: string;
}

export function extractMentionedStaff(
  text: string,
  staff: MentionStaff[],
  excludeStaffId?: string | null
): MentionStaff[] {
  if (!text || !text.includes('@') || !staff?.length) return [];
  const candidates = staff
    .filter((s) => s?.id && s.full_name?.trim())
    .sort((a, b) => b.full_name.length - a.full_name.length);
  const consumed: Array<[number, number]> = [];
  const out: MentionStaff[] = [];
  const seen = new Set<string>();
  for (const s of candidates) {
    if (seen.has(s.id)) continue;
    if (excludeStaffId && s.id === excludeStaffId) continue;
    const needle = '@' + s.full_name;
    let idx = text.indexOf(needle);
    while (idx >= 0) {
      const end = idx + needle.length;
      const overlaps = consumed.some(([a, b]) => idx < b && end > a);
      if (!overlaps) {
        consumed.push([idx, end]);
        out.push(s);
        seen.add(s.id);
        break;
      }
      idx = text.indexOf(needle, idx + 1);
    }
  }
  return out;
}
