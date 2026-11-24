/**
 * نموذج الاجتماعات (VO-2) — منطق نقي بلا اعتماديات قاعدة/شبكة، يتقاسمه
 * الخادم والواجهة والاختبارات.
 *
 * قرارات المالك (دراسة الاجتماعات، الجولات 1–3):
 * - الاجتماعات فيديو وللجهتين: داخلية (فريق، بنموذج Teams) وعميل
 *   (رابط داخل محادثة الواتساب، ينضم باسم ضيف بلا حساب).
 * - اجتماع العميل بخيارين «فيديو»/«صوتي» — نفس الغرفة والرابط؛ الصوتي
 *   يفتح دون طلب كاميرا وقابل للترقية أثناء المكالمة.
 * - لا تسجيل من أي نوع — لا شيء هنا يمنح أو يفعّل أي قدرة تسجيل.
 */

export type MeetingKind = 'internal' | 'client';
export type MeetingMode = 'video' | 'audio';
export type MeetingState = 'upcoming' | 'live' | 'ended' | 'cancelled';

export interface MeetingRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  kind: MeetingKind;
  mode: MeetingMode;
  organizer_id: string | null;
  organizer_name?: string | null;
  contact_id: string | null;
  conversation_id: string | null;
  cancelled_at: string | null;
  ended_at: string | null;
  created_at: string;
  /** دور المستدعي في هذا الاجتماع (يُحسب خادمياً لكل قائمة). */
  my_role?: 'organizer' | 'invitee' | null;
  /** أسماء المشاركين (داخلية) — للعرض في القائمة/التقويم. */
  participants?: { staff_id: string; full_name: string; role: string; joined_at: string | null }[];
}

/** اسم غرفة LiveKit لاجتماع — حتمي من معرّفه حتى يشتقّه الطرفان. */
export function meetingRoomName(meetingId: string): string {
  return `meeting-${meetingId}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/** تفكيك اسم غرفة اجتماع؛ null إن لم يكن اسماً صالحاً. */
export function parseMeetingRoom(room: unknown): string | null {
  if (typeof room !== 'string' || !room.startsWith('meeting-')) return null;
  const id = room.slice('meeting-'.length);
  return isUuid(id) ? id : null;
}

/** مهلة ما بعد وقت النهاية المجدول يبقى فيها الاجتماع «جارٍ» قابلاً للدخول. */
export const LIVE_GRACE_MS = 2 * 60 * 60 * 1000;

/**
 * حالة الاجتماع محسوبة من صفّه والآن — لا عمود حالة مخزّن:
 * ملغي بقرار صريح ← cancelled؛ انتهى بقرار المنظّم ← ended؛ بدأ ولم
 * ينتهِ (ضمن مهلة ما بعد النهاية المجدول) ← live؛ قبله ← upcoming؛
 * تجاوز المهلة دون إنهاء صريح ← ended ضمنياً (لا يبقى «جارٍ» للأبد).
 */
export function meetingState(m: Pick<MeetingRow, 'starts_at' | 'ends_at' | 'cancelled_at' | 'ended_at'>, nowMs: number): MeetingState {
  if (m.cancelled_at) return 'cancelled';
  if (m.ended_at) return 'ended';
  const start = Date.parse(m.starts_at);
  const end = Date.parse(m.ends_at);
  if (nowMs < start) return 'upcoming';
  if (nowMs <= end + LIVE_GRACE_MS) return 'live';
  return 'ended';
}

/** نصّ بطاقة الاجتماع كما تصل العميل داخل محادثة الواتساب. */
export function buildClientCardText(opts: { mode: MeetingMode; joinUrl: string }): string {
  const kind = opts.mode === 'video' ? 'اجتماع فيديو' : 'اجتماع صوتي';
  const hint =
    opts.mode === 'video'
      ? 'انضم إلينا بالفيديو والصوت لشرح كل التفاصيل وجهاً لوجه.'
      : 'انضم إلينا بالصوت فقط — دون كاميرا، ويمكن تشغيل الكاميرا أثناء المكالمة عند الحاجة.';
  return `📅 ${kind} — TripYou\n${hint}\n\nرابط الانضمام:\n${opts.joinUrl}\n\nيفتح الرابط في متصفحك مباشرة — دون تثبيت تطبيق ودون تسجيل دخول.`;
}

// ─── مساعدات التقويم (وقت محلي — متصفحات الفريق على توقيت دمشق) ───

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** شبكة شهر: أسابيع × 7 أيام تبدأ بالاثنين، بأيام من الشهرين المجاورين لملء الصفوف. */
export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  // الاثنين = بداية الأسبوع: إزاحة (getDay: الأحد 0 … السبت 6)
  const lead = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - lead);
  const days: Date[] = [];
  for (let i = 0; i < 42; i++) {
    days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }
  return days;
}

/** اجتماعات يوم بعينه من قائمة (بوقت البدء المحلي). */
export function meetingsOnDay<T extends { starts_at: string }>(list: T[], day: Date): T[] {
  return list.filter((m) => sameDay(new Date(m.starts_at), day));
}

/** ترتيب القائمة: الجارية أولاً (الأقرب بدءاً)، ثم القادمة، بحسب وقت البدء. */
export function sortMeetings<T extends { starts_at: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}
