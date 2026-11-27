import { createHash, randomBytes } from 'node:crypto';

/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore — @simplewebauthn/server optional — installed in production only
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
// @ts-ignore
} from '@simplewebauthn/server';
// @ts-ignore — @simplewebauthn/types optional — installed in production only
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  WebAuthnCredential,
// @ts-ignore
} from '@simplewebauthn/types';

import { q } from '../pg';

/**
 * LOCK-DB (Q-029) — بصمة WebAuthn لفكّ قفل المحادثات وإدارة الأجهزة.
 *
 * البصمة لا تغادر جهاز الموظف أبداً (تصميم WebAuthn): الخادم يخزّن
 * المفتاح العمومي فقط في hub.staff_webauthn_credentials ويتحقق من
 * التوقيعات عبر @simplewebauthn/server (challenge + origin + RP ID +
 * عدّاد التوقيع لمنع إعادة التشغيل).
 *
 * إعدادات RP: الافتراضي اسم مضيف الموقع الحي، وتجاوز بالبيئة عند
 * انتقال النطاق: WEBAUTHN_RP_ID / WEBAUTHN_ORIGIN.
 */

export const RP_NAME = 'TripYou ChatHUB';

export function rpConfig(): { rpID: string; origin: string } {
  return {
    rpID: process.env.WEBAUTHN_RP_ID || 'hub.69.62.122.89.sslip.io',
    origin: process.env.WEBAUTHN_ORIGIN || 'https://hub.69.62.122.89.sslip.io',
  };
}

/* ─────────── تحدّيات ورموز تصعيد قصيرة العمر (ذاكرة العملية) ─────────── */
/* نمط ذاكرة serverAuth القصيرة: التحدّي عابر بطبيعته (5 دقائق) ولا
   يحتاج جدولاً؛ رمز التصعيد أحادي الاستخدام ويُخزَّن تجزئته فقط. */

const CHALLENGE_TTL_MS = 5 * 60_000;
const challenges = new Map<string, { challenge: string; label: string; expires: number }>();

function challengeKey(staffId: string, purpose: string): string {
  return `${staffId}:${purpose}`;
}

function setChallenge(staffId: string, purpose: string, challenge: string, label = ''): void {
  challenges.set(challengeKey(staffId, purpose), {
    challenge,
    label,
    expires: Date.now() + CHALLENGE_TTL_MS,
  });
}

/** يستهلك التحدّي المخزّن (أحادي الاستخدام) — null إن غاب أو انتهى */
function takeChallenge(
  staffId: string,
  purpose: string
): { challenge: string; label: string } | null {
  const key = challengeKey(staffId, purpose);
  const entry = challenges.get(key);
  if (!entry) return null;
  challenges.delete(key);
  if (entry.expires < Date.now()) return null;
  return { challenge: entry.challenge, label: entry.label };
}

const STEPUP_TTL_MS = 5 * 60_000;
const stepups = new Map<string, { staffId: string; expires: number }>();

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** إصدار رمز تصعيد بعد إثبات ناجح (رمز أو بصمة) — لإدارة الأجهزة */
export function issueStepUpToken(staffId: string): string {
  const token = randomBytes(32).toString('hex');
  stepups.set(hashToken(token), { staffId, expires: Date.now() + STEPUP_TTL_MS });
  return token;
}

/** استهلاك رمز تصعيد (أحادي الاستخدام، خاص بصاحبه) */
export function consumeStepUpToken(token: unknown, staffId: string): boolean {
  if (typeof token !== 'string' || !token) return false;
  const key = hashToken(token);
  const entry = stepups.get(key);
  if (!entry) return false;
  stepups.delete(key);
  return entry.staffId === staffId && entry.expires >= Date.now();
}

/** للاختبارات فقط: تصفير المخازن الذاكرية */
export function __resetWebauthnStores(): void {
  challenges.clear();
  stepups.clear();
}

/* ─────────── صفوف الاعتمادات ─────────── */

export interface CredentialRow {
  id: string;
  credential_id: string;
  public_key: string;
  counter: number;
  device_label: string;
  transports: string[];
}

export async function listCredentialRows(staffId: string): Promise<CredentialRow[]> {
  return q<CredentialRow>(
    `select id, credential_id, public_key, counter, device_label, transports
       from hub.staff_webauthn_credentials
      where staff_id = $1
      order by created_at asc`,
    [staffId]
  );
}

async function findCredentialRow(
  staffId: string,
  credentialId: string
): Promise<CredentialRow | null> {
  const rows = await q<CredentialRow>(
    `select id, credential_id, public_key, counter, device_label, transports
       from hub.staff_webauthn_credentials
      where staff_id = $1 and credential_id = $2
      limit 1`,
    [staffId, credentialId]
  );
  return rows[0] || null;
}

function toWebAuthnCredential(row: CredentialRow): WebAuthnCredential {
  return {
    id: row.credential_id,
    publicKey: new Uint8Array(Buffer.from(row.public_key, 'base64url')),
    counter: Number(row.counter) || 0,
    transports: (row.transports || []) as WebAuthnCredential['transports'],
  };
}

/* ─────────── التسجيل ─────────── */

/** خيارات تسجيل جهاز جديد لهذا الموظف (مصادِق منصّة + تحقق مستخدم) */
export async function buildRegistrationOptions(
  staffId: string,
  staffName: string,
  deviceLabel: string
): Promise<Record<string, unknown>> {
  const { rpID } = rpConfig();
  const existing = await listCredentialRows(staffId);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: staffName || staffId,
    userID: new TextEncoder().encode(staffId),
    userDisplayName: staffName || undefined,
    attestationType: 'none',
    excludeCredentials: existing.map((c) => ({
      id: c.credential_id,
      transports: (c.transports || []) as any,
    })),
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'required',
    },
  });
  setChallenge(staffId, 'register', options.challenge, deviceLabel || '');
  return options as unknown as Record<string, unknown>;
}

/** التحقق من ردّ التسجيل وحفظ الاعتماد — المفتاح العمومي فقط */
export async function verifyAndStoreRegistration(
  staffId: string,
  response: RegistrationResponseJSON,
  deviceLabel: string
): Promise<{ ok: true; credentialRowId: string } | { ok: false; error: string }> {
  const pending = takeChallenge(staffId, 'register');
  if (!pending) return { ok: false, error: 'انتهت جلسة التسجيل — أعد المحاولة' };
  const { rpID, origin } = rpConfig();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (e: any) {
    return { ok: false, error: 'تعذّر التحقق من البصمة — أعد المحاولة' };
  }
  if (!verification.verified || !verification.registrationInfo) {
    return { ok: false, error: 'تعذّر التحقق من البصمة — أعد المحاولة' };
  }
  const info = verification.registrationInfo;
  const credential = info.credential;
  const label = (deviceLabel || pending.label || '').slice(0, 60);
  const rows = await q<{ id: string }>(
    `insert into hub.staff_webauthn_credentials
       (staff_id, credential_id, public_key, counter, device_label, transports, device_type, backed_up)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (credential_id) do nothing
     returning id`,
    [
      staffId,
      credential.id,
      Buffer.from(credential.publicKey).toString('base64url'),
      credential.counter || 0,
      label,
      credential.transports || [],
      info.credentialDeviceType || null,
      !!info.credentialBackedUp,
    ]
  );
  if (!rows[0]) return { ok: false, error: 'هذا الجهاز مسجّل لديك من قبل' };
  return { ok: true, credentialRowId: rows[0].id };
}

/* ─────────── الإثبات (فكّ قفل / تصعيد) ─────────── */

export type AssertPurpose = 'unlock' | 'stepup';

/** خيارات إثبات ببصمة مسجّلة — purpose يربط التحدّي بسياقه */
export async function buildAssertionOptions(
  staffId: string,
  purpose: AssertPurpose
): Promise<{ ok: true; options: Record<string, unknown> } | { ok: false; error: string }> {
  const { rpID } = rpConfig();
  const existing = await listCredentialRows(staffId);
  if (existing.length === 0) {
    return { ok: false, error: 'لا توجد بصمة مسجّلة لهذا الحساب' };
  }
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
    allowCredentials: existing.map((c) => ({
      id: c.credential_id,
      transports: (c.transports || []) as any,
    })),
  });
  setChallenge(staffId, `assert-${purpose}`, options.challenge);
  return { ok: true, options: options as unknown as Record<string, unknown> };
}

/** التحقق من إثبات البصمة + تحديث العدّاد وآخر استخدام */
export async function verifyAssertion(
  staffId: string,
  purpose: AssertPurpose,
  response: AuthenticationResponseJSON
): Promise<{ ok: true; credentialRowId: string } | { ok: false; error: string }> {
  const pending = takeChallenge(staffId, `assert-${purpose}`);
  if (!pending) return { ok: false, error: 'انتهت جلسة التحقق — أعد المحاولة' };
  const credentialId = typeof response?.id === 'string' ? response.id : '';
  const row = credentialId ? await findCredentialRow(staffId, credentialId) : null;
  if (!row) return { ok: false, error: 'هذا الجهاز غير مسجّل لهذا الحساب' };
  const { rpID, origin } = rpConfig();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: toWebAuthnCredential(row),
      requireUserVerification: true,
    });
  } catch (e: any) {
    return { ok: false, error: 'تعذّر التحقق من البصمة — أعد المحاولة' };
  }
  if (!verification.verified) {
    return { ok: false, error: 'تعذّر التحقق من البصمة — أعد المحاولة' };
  }
  await q(
    `update hub.staff_webauthn_credentials
        set counter = $2, last_used_at = now()
      where id = $1`,
    [row.id, verification.authenticationInfo.newCounter]
  );
  return { ok: true, credentialRowId: row.id };
}

/** إزالة اعتماد جهاز (بمعرّف الصف) — يخصّ صاحبه حصراً */
export async function removeCredential(staffId: string, rowId: string): Promise<boolean> {
  const rows = await q<{ id: string }>(
    `delete from hub.staff_webauthn_credentials where id = $1 and staff_id = $2 returning id`,
    [rowId, staffId]
  );
  return rows.length > 0;
}
