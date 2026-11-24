/**
 * المكتب الصوتي (VO-1) — أسماء الغرف وقواعد الوصول إليها.
 *
 * نموذج الغرف في LiveKit:
 * - غرفة مكتب واحدة مشتركة `voice-office`: نداء البثّ (1 إلى الكل) يحدث
 *   داخلها — من دخل المكتب يسمع، ومن ضغط زر النداء نشر صوته فيها.
 * - غرفة نداء مباشر لكل زوج (منادٍ ← هدف): `page-<callerId>-<targetId>`
 *   تُولد لحظة النداء وتنتهي بتركه (1 إلى 1).
 *
 * هذا الملف نقي بلا أي اعتماديات (يُستخدم من الخادم والعميل والاختبارات).
 */

/** غرفة المكتب الصوتي المشتركة (نداء البثّ). */
export const OFFICE_ROOM = 'voice-office';

/** قناة إشارات النداء اللحظية (Supabase Realtime Broadcast) — نمط قنوات الكتابة/التنبيه في الصندوق. */
export const VOICE_SIGNAL_CHANNEL = 'voice-pages';

/** نوع إشارة النداء على قناة الإشارات. */
export interface PageSignal {
  room: string;
  fromId: string;
  fromName: string;
  toId: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/** اسم غرفة النداء المباشر لزوج (منادٍ، هدف) — حتمي حتى يستطيع الطرفان اشتقاقه. */
export function pageRoomName(callerId: string, targetId: string): string {
  return `page-${callerId}-${targetId}`;
}

/** تفكيك اسم غرفة نداء مباشر؛ null إن لم يكن اسماً صالحاً. */
export function parsePageRoom(room: unknown): { callerId: string; targetId: string } | null {
  if (typeof room !== 'string' || !room.startsWith('page-')) return null;
  const rest = room.slice('page-'.length);
  // معرّفا UUID طول كلٍّ منهما 36 حرفاً وبينهما شرطة واحدة فاصلة
  if (rest.length !== 36 + 1 + 36) return null;
  const callerId = rest.slice(0, 36);
  const targetId = rest.slice(37);
  if (rest[36] !== '-' || !isUuid(callerId) || !isUuid(targetId)) return null;
  if (callerId === targetId) return null;
  return { callerId, targetId };
}

export function isOfficeRoom(room: unknown): room is string {
  return room === OFFICE_ROOM;
}

/**
 * هل يحق لهذا الموظف دخول الغرفة المطلوبة؟
 * - غرفة المكتب: أي حامل لصلاحية الاجتماعات (يفرضها المسار قبل الاستدعاء).
 * - غرفة نداء: المنادِي أو الهدف فقط.
 * أي اسم آخر مرفوض.
 */
export function canAccessRoom(staffId: string, room: unknown): boolean {
  if (isOfficeRoom(room)) return true;
  const parsed = parsePageRoom(room);
  if (!parsed) return false;
  return parsed.callerId === staffId || parsed.targetId === staffId;
}
