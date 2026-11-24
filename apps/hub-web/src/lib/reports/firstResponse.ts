/**
 * R-0 بند 1 — إصلاح صيغة «زمن أول رد» (العيب الحي الموثّق في دراسة التقارير 1-ب).
 *
 * الصيغة القديمة في /api/admin/kpis جمّعت أول واردة بـ(conversation_id, sent_by)
 * وربطتها بأول صادرة بشرط fi.sent_by = fo.sent_by — لكن `sent_by` للواردة
 * NULL دائماً (مسار التخزين لا يكتبه للوارد)، ومقارنة NULL لا تطابق أبداً،
 * فكان المتوسط المعروض NULL مقنّعاً أو ناتج صفوف شاذة.
 *
 * الصيغة المصحّحة (الدراسة م-5-أ): التجميع بالمحادثة وحدها؛ أول صادرة
 * (sent_by ≠ NULL — الردود من هاتف الخط بلا موظف لا تُنسب لأحد) لاحقة
 * لأول واردة؛ والإسناد لصاحب أول صادرة. الأزمنة بالأوقات الفعّالة
 * (طابع واتساب الحقيقي من raw_payload حيثما وُجد — G-3 قراءةً).
 * الإصلاح بأثر رجعي كامل لأن الرقم يُحسب عند الطلب من رسائل مخزّنة.
 */
import { EFFECTIVE_AT_SQL } from './waTime';

/**
 * مقاطع CTE لزمن أول رد — تُبنى منها استعلامات اللوحة والتقارير.
 * تنتج: first_in(conversation_id, at)، first_out(conversation_id, staff_id, at)،
 * fr(staff_id, conversation_id, seconds).
 */
export const FIRST_RESPONSE_CTES = `
  msgs as (
    select m.conversation_id, m.direction, m.sent_by,
           ${EFFECTIVE_AT_SQL('m')} as at
    from hub.messages m
  ),
  first_in as (
    select conversation_id, min(at) as at
    from msgs
    where direction = 'in'
    group by conversation_id
  ),
  first_out as (
    select distinct on (g.conversation_id)
           g.conversation_id, g.sent_by as staff_id, g.at
    from msgs g
    join first_in fi on fi.conversation_id = g.conversation_id
    where g.direction = 'out' and g.sent_by is not null and g.at >= fi.at
    order by g.conversation_id, g.at asc
  ),
  fr as (
    select fo.staff_id, fo.conversation_id,
           extract(epoch from (fo.at - fi.at)) as seconds
    from first_out fo
    join first_in fi on fi.conversation_id = fo.conversation_id
  )`;

export interface MessageTimingRow {
  conversation_id: string;
  direction: 'in' | 'out' | string;
  sent_by: string | null;
  at: Date | string;
}

export interface FirstResponse {
  conversation_id: string;
  staff_id: string;
  seconds: number;
}

/**
 * مرآة نقية لدلالات FIRST_RESPONSE_CTES — تُثبّتها الاختبارات حرفياً:
 * تجميع بالمحادثة وحدها، أول صادرة منسوبة لاحقة لأول واردة.
 * (الأزمنة هنا محسوبة سلفاً بالأوقات الفعّالة من effectiveMessageTime.)
 */
export function computeFirstResponses(rows: MessageTimingRow[]): FirstResponse[] {
  const firstIn = new Map<string, number>();
  for (const r of rows) {
    if (r.direction !== 'in') continue;
    const t = new Date(r.at).getTime();
    const prev = firstIn.get(r.conversation_id);
    if (prev === undefined || t < prev) firstIn.set(r.conversation_id, t);
  }
  const best = new Map<string, FirstResponse & { t: number }>();
  for (const r of rows) {
    if (r.direction !== 'out' || !r.sent_by) continue;
    const fi = firstIn.get(r.conversation_id);
    if (fi === undefined) continue;
    const t = new Date(r.at).getTime();
    if (t < fi) continue;
    const prev = best.get(r.conversation_id);
    if (!prev || t < prev.t) {
      best.set(r.conversation_id, {
        conversation_id: r.conversation_id,
        staff_id: r.sent_by,
        seconds: (t - fi) / 1000,
        t,
      });
    }
  }
  return Array.from(best.values()).map(({ t: _t, ...rest }) => rest);
}
