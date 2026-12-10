/**
 * منطق الوقت النقي للصندوق.
 *
 * P8: ساعات الهدوء موحّدة — لم تعد نافذة مثبّتة (01:00–07:00 مكة)؛ العميل
 * يعمل بسياسة «ساعات الهدوء» الموحّدة نفسها التي تفرضها الحملات والخادم
 * (hub.app_settings ‏'campaign_protection'.quiet_hours عبر loadQuietHours)،
 * والافتراضي الآمن عند تعذّر الجلب هو افتراضي السياسة نفسه:
 * 22:00–08:00 Asia/Damascus. الفرض الحقيقي خادمي في مسار الإرسال؛ هذه
 * الطبقة للتحذير المسبق وورقة التأكيد فقط.
 */
import {
  DEFAULT_QUIET_HOURS,
  normalizeQuietHours,
  type QuietHours,
} from '../campaigns/protection';
import { inSendWindow } from '../campaigns/pacing';

export type { QuietHours };

let activePolicy: QuietHours = { ...DEFAULT_QUIET_HOURS };
let loadStarted = false;

/** السياسة الفعّالة حالياً في هذا العميل (المخزّنة بعد جلبها، وإلا الافتراضي) */
export function getQuietHoursPolicy(): QuietHours {
  return activePolicy;
}

/** اعتماد سياسة قادمة من الخادم (تُطبَّع — أي حقل فاسد يعود لافتراضيه) */
export function setQuietHoursPolicy(raw: unknown): QuietHours {
  activePolicy = normalizeQuietHours(raw);
  return activePolicy;
}

/** هل اللحظة داخل ساعات الهدوء وفق السياسة (الممرَّرة أو الفعّالة)؟ */
export function isQuietHoursNow(now: Date = new Date(), policy: QuietHours = activePolicy): boolean {
  if (!policy.enabled) return false;
  return inSendWindow(now, policy.from_hour, policy.to_hour, policy.timezone || 'Asia/Damascus');
}

/**
 * جلب السياسة المخزّنة مرة واحدة من مسار قراءة الهدوء للصندوق
 * (/api/inbox/quiet-hours — يقرأ loadQuietHours نفسه). أي فشل يبقي
 * الافتراضي الآمن ولا يرمي أبداً.
 */
export async function ensureQuietHoursPolicy(
  fetchFn: typeof fetch = fetch
): Promise<QuietHours> {
  if (loadStarted) return activePolicy;
  loadStarted = true;
  try {
    const res = await fetchFn('/api/inbox/quiet-hours', { cache: 'no-store' });
    if (res.ok) {
      const json = await res.json();
      if (json?.data) setQuietHoursPolicy(json.data);
    }
  } catch { /* الافتراضي الآمن يبقى فعّالاً */ }
  return activePolicy;
}

/** @deprecated بقي للتوافق فقط — النافذة المثبّتة على مكة أُلغيت في P8 */
export function getKsaHour(now: Date = new Date()): number {
  return (now.getUTCHours() + 3) % 24;
}
