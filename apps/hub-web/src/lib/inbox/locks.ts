import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { q } from '../pg';
import { findConversationId } from './pinsArchives';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number }
) => Promise<Buffer>;

/**
 * LOCK-DB (Q-029، هجرة 0016) — قفل المحادثات الخادمي لكل موظف + فكّه
 * بالرمز السري أو البصمة.
 *
 * النموذج: القفل صف في hub.conversation_locks يملكه الموظف الذي وضعه
 * (نمط WP8 — موظف آخر لا يراه ولا يتأثر به). ما دام القفل قائماً ولا
 * منحة فكّ سارية في hub.conversation_unlock_grants لهذا الموظف، يُحجب
 * محتوى المحادثة خادمياً (قائمة/رسائل/إرسال/تحويل). الفكّ الناجح يمنح
 * نافذة 30 دقيقة (قرار موثّق في مقترح LOCK-DB §٢).
 *
 * الرمز السري: رمز واحد لكل موظف (لا لكل محادثة)، يُخزَّن تجزئة scrypt
 * مملّحة فقط في hub.staff_lock_pins — لا نص صريح في أي مكان، ولا يُكتب
 * الرمز أو تجزئته في أي رد أو سجل أو log. حدّ المحاولات: 5 فاشلة
 * متتالية ← إيقاف 15 دقيقة يرفض حتى الرمز الصحيح.
 */

export const UNLOCK_WINDOW_MINUTES = 30;
export const PIN_MAX_FAILED_ATTEMPTS = 5;
export const PIN_LOCKOUT_MINUTES = 15;

export const MSG_LOCKED_CONTENT = 'هذه المحادثة مقفلة لديك — فكّ القفل أولاً لعرض محتواها';
export const MSG_LOCKED_SEND = 'هذه المحادثة مقفلة لديك — فكّ القفل أولاً قبل الإرسال';
export const MSG_LOCKED_FORWARD = 'محادثة المصدر مقفلة لديك — فكّ القفل أولاً قبل التحويل';
export const MSG_PIN_WRONG = 'الرمز السري غير صحيح، يُرجى المحاولة ثانية';
export const MSG_NO_LOCK_IDENTITY =
  'عيّن رمز قفل شخصياً أو سجّل بصمتك أولاً من «ملفي» لتتمكن من قفل المحادثات';

/* ───────────────────────── الرمز السري (scrypt) ───────────────────────── */

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32, saltBytes: 16 };

/** صيغة الرمز صالحة؟ 4–6 أرقام (نفس نسخ الواجهة القائمة) — خطأ عربي أو null */
export function validateLockPin(pin: unknown): string | null {
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) {
    return 'يجب أن يتكوّن الرمز من 4 إلى 6 أرقام';
  }
  return null;
}

/** تجزئة الرمز للتخزين: scrypt$N$r$p$<salt base64>$<hash base64> */
export async function hashLockPin(pin: string): Promise<string> {
  const salt = randomBytes(SCRYPT.saltBytes);
  const hash = await scryptAsync(pin, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
  });
  return [
    'scrypt',
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString('base64'),
    hash.toString('base64'),
  ].join('$');
}

/** تحقق ثابت الزمن من رمز مقابل تجزئة مخزّنة — أي خلل في الصيغة = رفض */
export async function verifyLockPin(pin: string, stored: string): Promise<boolean> {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
    const salt = Buffer.from(parts[4], 'base64');
    const expected = Buffer.from(parts[5], 'base64');
    if (salt.length === 0 || expected.length === 0) return false;
    const actual = await scryptAsync(pin, salt, expected.length, { N, r, p });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/* ───────────────────────── صف رمز الموظف وحدّ المحاولات ───────────────────────── */

export interface PinRow {
  pin_hash: string;
  failed_attempts: number;
  locked_until: string | null;
}

export async function getPinRow(staffId: string): Promise<PinRow | null> {
  const rows = await q<PinRow>(
    `select pin_hash, failed_attempts, locked_until from hub.staff_lock_pins where staff_id = $1`,
    [staffId]
  );
  return rows[0] || null;
}

/** هل الموظف موقوف حالياً عن محاولات الرمز؟ يعيد دقائق الانتظار أو 0 */
export function pinLockoutMinutesLeft(row: PinRow | null, now = Date.now()): number {
  if (!row?.locked_until) return 0;
  const left = new Date(row.locked_until).getTime() - now;
  return left > 0 ? Math.ceil(left / 60_000) : 0;
}

async function registerPinFailure(staffId: string, row: PinRow): Promise<void> {
  const attempts = (row.failed_attempts || 0) + 1;
  if (attempts >= PIN_MAX_FAILED_ATTEMPTS) {
    await q(
      `update hub.staff_lock_pins
          set failed_attempts = 0,
              locked_until = now() + ($2 || ' minutes')::interval,
              updated_at = now()
        where staff_id = $1`,
      [staffId, String(PIN_LOCKOUT_MINUTES)]
    );
  } else {
    await q(
      `update hub.staff_lock_pins set failed_attempts = $2, updated_at = now() where staff_id = $1`,
      [staffId, attempts]
    );
  }
}

async function registerPinSuccess(staffId: string): Promise<void> {
  await q(
    `update hub.staff_lock_pins set failed_attempts = 0, locked_until = null, updated_at = now()
      where staff_id = $1`,
    [staffId]
  );
}

export type PinCheck =
  | { ok: true }
  | { ok: false; reason: 'no_pin' | 'wrong_pin' | 'locked_out'; lockoutMinutes?: number };

/**
 * تحقق مركزي من رمز الموظف مع حدّ المحاولات — يُستخدم في الفكّ، وتأكيد
 * إدارة الأجهزة، وتغيير الرمز. النجاح يصفّر العدّاد، والفشل يعدّ وقد
 * يشغّل الإيقاف.
 */
export async function checkStaffPin(staffId: string, pin: unknown): Promise<PinCheck> {
  const row = await getPinRow(staffId);
  if (!row) return { ok: false, reason: 'no_pin' };
  const left = pinLockoutMinutesLeft(row);
  if (left > 0) return { ok: false, reason: 'locked_out', lockoutMinutes: left };
  const valid = typeof pin === 'string' && (await verifyLockPin(pin, row.pin_hash));
  if (!valid) {
    await registerPinFailure(staffId, row);
    const after = await getPinRow(staffId);
    const leftAfter = pinLockoutMinutesLeft(after);
    if (leftAfter > 0) return { ok: false, reason: 'locked_out', lockoutMinutes: leftAfter };
    return { ok: false, reason: 'wrong_pin' };
  }
  await registerPinSuccess(staffId);
  return { ok: true };
}

/** تعيين/تغيير رمز القفل: تغيير قائم يتطلب الرمز الحالي (يمرّ بحدّ المحاولات) */
export async function setStaffPin(
  staffId: string,
  newPin: unknown,
  currentPin?: unknown
): Promise<{ ok: true } | { ok: false; reason: 'invalid' | 'wrong_pin' | 'locked_out'; error?: string; lockoutMinutes?: number }> {
  const invalid = validateLockPin(newPin);
  if (invalid) return { ok: false, reason: 'invalid', error: invalid };
  const existing = await getPinRow(staffId);
  if (existing) {
    const check = await checkStaffPin(staffId, currentPin);
    if (!check.ok) {
      return check.reason === 'locked_out'
        ? { ok: false, reason: 'locked_out', lockoutMinutes: check.lockoutMinutes }
        : { ok: false, reason: 'wrong_pin' };
    }
  }
  const hash = await hashLockPin(String(newPin));
  await q(
    `insert into hub.staff_lock_pins (staff_id, pin_hash, failed_attempts, locked_until, updated_at)
     values ($1, $2, 0, null, now())
     on conflict (staff_id) do update
       set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now()`,
    [staffId, hash]
  );
  return { ok: true };
}

/* ───────────────────────── حالة القفل والمنح ───────────────────────── */

export interface LockState {
  locked: boolean;
  /** منحة فكّ سارية الآن */
  unlocked: boolean;
  grantExpiresAt: string | null;
  grantMethod: string | null;
}

/** حالة قفل محادثة واحدة عند موظف (بمعرّف الصف) */
export async function getLockState(staffId: string, conversationId: string): Promise<LockState> {
  const rows = await q<{ locked_at: string; expires_at: string | null; method: string | null }>(
    `select l.locked_at, g.expires_at, g.method
       from hub.conversation_locks l
       left join hub.conversation_unlock_grants g
         on g.staff_id = l.staff_id and g.conversation_id = l.conversation_id
      where l.staff_id = $1 and l.conversation_id = $2
      limit 1`,
    [staffId, conversationId]
  );
  const row = rows[0];
  if (!row) return { locked: false, unlocked: false, grantExpiresAt: null, grantMethod: null };
  const unlocked = !!row.expires_at && new Date(row.expires_at).getTime() > Date.now();
  return {
    locked: true,
    unlocked,
    grantExpiresAt: unlocked ? row.expires_at : null,
    grantMethod: unlocked ? row.method : null,
  };
}

/** هل محتوى هذه المحادثة محجوب عن هذا الموظف الآن؟ (بمعرّف الصف) */
export async function isWithheld(staffId: string, conversationId: string): Promise<boolean> {
  const state = await getLockState(staffId, conversationId);
  return state.locked && !state.unlocked;
}

/** حجب بالهوية الظاهرة (chat_jid + اسم الخط) — لمسارات Evolution */
export async function isWithheldByJid(
  staffId: string,
  chatJid: string,
  instance: string
): Promise<boolean> {
  const convId = await findConversationId(chatJid, instance);
  if (!convId) return false;
  return isWithheld(staffId, convId);
}

/**
 * مجموعة chat_jid المحجوبة عن الموظف على خط واحد — لحجب معاينات القائمة.
 * تُرجع فقط المحادثات المقفلة بلا منحة سارية.
 */
export async function withheldJidsForInstance(
  staffId: string,
  instance: string
): Promise<Set<string>> {
  const rows = await q<{ chat_jid: string }>(
    `select c.chat_jid
       from hub.conversation_locks l
       join hub.conversations c on c.id = l.conversation_id
       join hub.lines li on li.id = c.line_id
       left join hub.conversation_unlock_grants g
         on g.staff_id = l.staff_id and g.conversation_id = l.conversation_id
      where l.staff_id = $1 and li.instance_name = $2
        and (g.expires_at is null or g.expires_at <= now())`,
    [staffId, instance]
  );
  return new Set(rows.map((r) => r.chat_jid));
}

/* ───────────────────────── العمليات ───────────────────────── */

/** هل يملك الموظف هوية قفل (رمز معيّن أو اعتماد بصمة واحد على الأقل)؟ */
export async function hasLockIdentity(staffId: string): Promise<boolean> {
  const rows = await q<{ n: number }>(
    `select (
       (select count(*) from hub.staff_lock_pins where staff_id = $1) +
       (select count(*) from hub.staff_webauthn_credentials where staff_id = $1)
     )::int as n`,
    [staffId]
  );
  return (rows[0]?.n || 0) > 0;
}

/** قفل محادثة (إنشاء صف القفل — تكراره نجاح صامت) */
export async function lockConversation(staffId: string, conversationId: string): Promise<void> {
  await q(
    `insert into hub.conversation_locks (staff_id, conversation_id)
     values ($1, $2)
     on conflict (staff_id, conversation_id) do nothing`,
    [staffId, conversationId]
  );
}

/** منح فكّ مؤقت بعد تحقق ناجح (رمز أو بصمة) — نافذة UNLOCK_WINDOW_MINUTES */
export async function grantUnlock(
  staffId: string,
  conversationId: string,
  method: 'pin' | 'webauthn'
): Promise<{ expiresAt: string }> {
  const rows = await q<{ expires_at: string }>(
    `insert into hub.conversation_unlock_grants (staff_id, conversation_id, method, granted_at, expires_at)
     values ($1, $2, $3, now(), now() + ($4 || ' minutes')::interval)
     on conflict (staff_id, conversation_id) do update
       set method = excluded.method, granted_at = excluded.granted_at, expires_at = excluded.expires_at
     returning expires_at`,
    [staffId, conversationId, method, String(UNLOCK_WINDOW_MINUTES)]
  );
  return { expiresAt: rows[0].expires_at };
}

/** فكّ بالرمز: تحقق مركزي ثم منحة — نتيجة مهيكلة لرسائل عربية نظيفة */
export async function unlockWithPin(
  staffId: string,
  conversationId: string,
  pin: unknown
): Promise<
  | { ok: true; expiresAt: string }
  | { ok: false; reason: 'not_locked' | 'no_pin' | 'wrong_pin' | 'locked_out'; lockoutMinutes?: number }
> {
  const state = await getLockState(staffId, conversationId);
  if (!state.locked) return { ok: false, reason: 'not_locked' };
  const check = await checkStaffPin(staffId, pin);
  if (!check.ok) {
    return check.reason === 'locked_out'
      ? { ok: false, reason: 'locked_out', lockoutMinutes: check.lockoutMinutes }
      : { ok: false, reason: check.reason };
  }
  const grant = await grantUnlock(staffId, conversationId, 'pin');
  return { ok: true, expiresAt: grant.expiresAt };
}

/** إعادة القفل الفورية: حذف المنحة (القفل نفسه يبقى) */
export async function relockConversation(staffId: string, conversationId: string): Promise<void> {
  await q(
    `delete from hub.conversation_unlock_grants where staff_id = $1 and conversation_id = $2`,
    [staffId, conversationId]
  );
}

/** إزالة القفل نهائياً: القفل ومنحته معاً */
export async function removeLock(staffId: string, conversationId: string): Promise<void> {
  await q(
    `delete from hub.conversation_unlock_grants where staff_id = $1 and conversation_id = $2`,
    [staffId, conversationId]
  );
  await q(
    `delete from hub.conversation_locks where staff_id = $1 and conversation_id = $2`,
    [staffId, conversationId]
  );
}

/* ───────────────── تجاوز المدير الأعلى (P12) ───────────────── */

export interface ConversationLockOwner {
  staff_id: string;
  full_name: string | null;
  locked_at: string;
}

/** أصحاب أقفال محادثة واحدة (أي موظف قفلها) — لتدقيق التجاوز وتسميته */
export async function listConversationLockOwners(
  conversationId: string
): Promise<ConversationLockOwner[]> {
  return q<ConversationLockOwner>(
    `select l.staff_id, s.full_name, l.locked_at
       from hub.conversation_locks l
       left join hub.staff s on s.id = l.staff_id
      where l.conversation_id = $1
      order by l.locked_at asc`,
    [conversationId]
  );
}

/**
 * P12 — الفتح القسري بصلاحية المدير الأعلى: يزيل قفل هذه المحادثة
 * بعينها (صفوف كل من قفلها + منحهم) ويعيد أصحاب الأقفال ليُدقَّق كل
 * تجاوز باسم صاحبه الأصلي. لا يمسّ hub.staff_lock_pins إطلاقاً —
 * رمز كل موظف يبقى سارياً لمحادثاته الأخرى، وهذه المحادثة نفسها
 * يمكن قفلها مجدداً بعد الفتح. البوابة (super_admin فقط) تُفرض في
 * المسار قبل الاستدعاء، لا هنا.
 */
export async function forceUnlockConversation(
  conversationId: string
): Promise<ConversationLockOwner[]> {
  const owners = await listConversationLockOwners(conversationId);
  if (owners.length === 0) return owners;
  await q(
    `delete from hub.conversation_unlock_grants where conversation_id = $1`,
    [conversationId]
  );
  await q(
    `delete from hub.conversation_locks where conversation_id = $1`,
    [conversationId]
  );
  return owners;
}

/* ───────────────────────── لقطة الواجهة ───────────────────────── */

export interface MyLockEntry {
  conversation_id: string;
  chat_jid: string;
  instance: string;
  locked_at: string;
  unlocked: boolean;
  grant_expires_at: string | null;
  grant_method: string | null;
}

export interface MyCredential {
  id: string;
  device_label: string;
  created_at: string;
  last_used_at: string | null;
}

/** كل ما تحتاجه الواجهة: أقفالي + هل عيّنت رمزاً + أجهزة بصمتي (بلا أي سرّ) */
export async function getMyLockSnapshot(staffId: string): Promise<{
  locks: MyLockEntry[];
  pinSet: boolean;
  credentials: MyCredential[];
}> {
  const locks = await q<MyLockEntry>(
    `select l.conversation_id, c.chat_jid, li.instance_name as instance, l.locked_at,
            (g.expires_at is not null and g.expires_at > now()) as unlocked,
            case when g.expires_at > now() then g.expires_at else null end as grant_expires_at,
            case when g.expires_at > now() then g.method else null end as grant_method
       from hub.conversation_locks l
       join hub.conversations c on c.id = l.conversation_id
       join hub.lines li on li.id = c.line_id
       left join hub.conversation_unlock_grants g
         on g.staff_id = l.staff_id and g.conversation_id = l.conversation_id
      where l.staff_id = $1
      order by l.locked_at desc`,
    [staffId]
  );
  const pin = await getPinRow(staffId);
  const credentials = await q<MyCredential>(
    `select id, device_label, created_at, last_used_at
       from hub.staff_webauthn_credentials
      where staff_id = $1
      order by created_at asc`,
    [staffId]
  );
  return { locks, pinSet: !!pin, credentials };
}

/**
 * بوابة فرض آمنة لمسارات المحتوى: أي عطل في طبقة الأقفال يُسجَّل ولا
 * يُسقط الصندوق (نمط فحوص طبقة الـAPI القائمة) — يبقى نموذج الوصول
 * العام (denyConversation) هو الحارس الأساسي.
 */
export async function withheldByJidSafe(
  staffId: string,
  chatJid: string,
  instance: string
): Promise<boolean> {
  try {
    return await isWithheldByJid(staffId, chatJid, instance);
  } catch (e: any) {
    console.error('[locks] withheld check failed:', e?.message);
    return false;
  }
}

export async function withheldJidsSafe(staffId: string, instance: string): Promise<Set<string>> {
  try {
    return await withheldJidsForInstance(staffId, instance);
  } catch (e: any) {
    console.error('[locks] withheld set failed:', e?.message);
    return new Set();
  }
}
