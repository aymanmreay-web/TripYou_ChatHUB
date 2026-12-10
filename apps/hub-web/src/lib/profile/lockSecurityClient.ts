/**
 * LOCK-DB (Q-029) — عميل قفل المحادثات والبصمة للمتصفح: غلاف رفيع فوق
 * مسارات /api/conversations/locks وحزمتَي WebAuthn. البصمة تتمّ داخل
 * جهاز الموظف (startRegistration/startAuthentication) — لا يغادر
 * المتصفحَ إلا الردود العمومية الموقّعة كما يفرض البروتوكول.
 */
/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore — @simplewebauthn/browser optional — installed in production only
import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
// @ts-ignore
} from '@simplewebauthn/browser';
import { apiFetch } from '../apiFetch';

export interface LockEntry {
  conversation_id: string;
  chat_jid: string;
  instance: string;
  locked_at: string;
  unlocked: boolean;
  grant_expires_at: string | null;
  grant_method: string | null;
}

export interface LockCredential {
  id: string;
  device_label: string;
  created_at: string;
  last_used_at: string | null;
}

export interface LockSnapshot {
  locks: LockEntry[];
  pin_set: boolean;
  credentials: LockCredential[];
}

async function jsonOrThrow(res: Response): Promise<any> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(
      typeof data?.error === 'string' && data.error ? data.error : 'تعذّر تنفيذ العملية'
    );
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

const jsonInit = (method: string, body: any): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const BASE = '/api/conversations/locks';

export const lockApi = {
  async snapshot(): Promise<LockSnapshot> {
    const data = await jsonOrThrow(await apiFetch(BASE, { cache: 'no-store' }));
    return data.data as LockSnapshot;
  },

  async lock(chatJid: string, instance: string, title?: string): Promise<void> {
    await jsonOrThrow(
      await apiFetch(BASE, jsonInit('POST', { chat_jid: chatJid, instance, title }))
    );
  },

  async removeLock(
    chatJid: string,
    instance: string,
    proof: { pin?: string; stepup_token?: string }
  ): Promise<void> {
    await jsonOrThrow(
      await apiFetch(BASE, jsonInit('DELETE', { chat_jid: chatJid, instance, ...proof }))
    );
  },

  async unlockWithPin(chatJid: string, instance: string, pin: string): Promise<string> {
    const data = await jsonOrThrow(
      await apiFetch(`${BASE}/unlock`, jsonInit('POST', { chat_jid: chatJid, instance, pin }))
    );
    return data.expires_at as string;
  },

  async relock(chatJid: string, instance: string): Promise<void> {
    await jsonOrThrow(
      await apiFetch(`${BASE}/unlock`, jsonInit('DELETE', { chat_jid: chatJid, instance }))
    );
  },

  /** P12: فتح قسري بصلاحية المدير الأعلى — الخادم يرفض أي دور آخر (403) */
  async forceUnlock(
    chatJid: string,
    instance: string
  ): Promise<{ cleared_locks: number; lockers: string[] }> {
    const data = await jsonOrThrow(
      await apiFetch(`${BASE}/force-unlock`, jsonInit('POST', { chat_jid: chatJid, instance }))
    );
    return {
      cleared_locks: Number(data?.cleared_locks || 0),
      lockers: Array.isArray(data?.lockers) ? data.lockers : [],
    };
  },

  async setPin(pin: string, currentPin?: string): Promise<void> {
    await jsonOrThrow(
      await apiFetch(
        `${BASE}/pin`,
        jsonInit('POST', { pin, ...(currentPin ? { current_pin: currentPin } : {}) })
      )
    );
  },

  async stepUpWithPin(pin: string): Promise<string> {
    const data = await jsonOrThrow(
      await apiFetch(`${BASE}/stepup`, jsonInit('POST', { pin }))
    );
    return data.stepup_token as string;
  },

  /** هل يدعم هذا الجهاز/المتصفح بصمة منصّة؟ */
  async fingerprintAvailable(): Promise<boolean> {
    try {
      return browserSupportsWebAuthn() && (await platformAuthenticatorIsAvailable());
    } catch {
      return false;
    }
  },

  /** تسجيل بصمة هذا الجهاز بوسم — proof: رمز أو رمز تصعيد عند وجود هوية قفل */
  async registerFingerprint(
    label: string,
    proof: { pin?: string; stepup_token?: string }
  ): Promise<void> {
    const options = await jsonOrThrow(
      await apiFetch(`${BASE}/webauthn/register`, jsonInit('POST', { label, ...proof }))
    );
    let response: any;
    try {
      response = await startRegistration({ optionsJSON: options });
    } catch {
      throw new Error('أُلغي تسجيل البصمة أو تعذّر إتمامه على هذا الجهاز');
    }
    await jsonOrThrow(
      await apiFetch(
        `${BASE}/webauthn/register/verify`,
        jsonInit('POST', { response, label })
      )
    );
  },

  /** إثبات بصمة لغرض التصعيد — يعيد رمز التصعيد */
  async stepUpWithFingerprint(): Promise<string> {
    const options = await jsonOrThrow(
      await apiFetch(`${BASE}/webauthn/assert`, jsonInit('POST', { purpose: 'stepup' }))
    );
    let response: any;
    try {
      response = await startAuthentication({ optionsJSON: options });
    } catch {
      throw new Error('أُلغي التحقق بالبصمة أو تعذّر إتمامه');
    }
    const data = await jsonOrThrow(
      await apiFetch(
        `${BASE}/webauthn/assert/verify`,
        jsonInit('POST', { response, purpose: 'stepup' })
      )
    );
    return data.stepup_token as string;
  },

  /** فكّ قفل محادثة بالبصمة — يعيد وقت انتهاء المنحة */
  async unlockWithFingerprint(chatJid: string, instance: string): Promise<string> {
    const options = await jsonOrThrow(
      await apiFetch(`${BASE}/webauthn/assert`, jsonInit('POST', { purpose: 'unlock' }))
    );
    let response: any;
    try {
      response = await startAuthentication({ optionsJSON: options });
    } catch {
      throw new Error('أُلغي التحقق بالبصمة أو تعذّر إتمامه');
    }
    const data = await jsonOrThrow(
      await apiFetch(
        `${BASE}/webauthn/assert/verify`,
        jsonInit('POST', { response, purpose: 'unlock', chat_jid: chatJid, instance })
      )
    );
    return data.expires_at as string;
  },

  async removeFingerprint(
    rowId: string,
    proof: { pin?: string; stepup_token?: string }
  ): Promise<void> {
    await jsonOrThrow(
      await apiFetch(
        `${BASE}/webauthn/credentials`,
        jsonInit('DELETE', { id: rowId, ...proof })
      )
    );
  },
};
