import { checkStaffPin, getPinRow } from './locks';
import { consumeStepUpToken, listCredentialRows } from './lockWebauthn';

/**
 * LOCK-DB — إثبات متصاعد (step-up) لإدارة هوية القفل: تسجيل جهاز بصمة
 * جديد، إزالة جهاز، إزالة قفل نهائياً. القاعدة:
 *  - لا هوية قفل بعد (لا رمز ولا اعتماد): يكفي تسجيل الدخول — إعداد أول.
 *  - يوجد رمز: الرمز الصحيح (بحدّ المحاولات) أو رمز تصعيد سارٍ.
 *  - لا رمز لكن توجد اعتمادات: رمز تصعيد من إثبات بصمة ناجح حصراً.
 * غياب الإثبات لا يحرق محاولة رمز — الحرق فقط عند تقديم رمز خاطئ فعلاً.
 */
export type ProofResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export async function verifyManagementProof(
  staffId: string,
  body: any
): Promise<ProofResult> {
  const pinRow = await getPinRow(staffId);
  const credentials = await listCredentialRows(staffId);
  if (!pinRow && credentials.length === 0) return { ok: true };

  if (
    typeof body?.stepup_token === 'string' &&
    consumeStepUpToken(body.stepup_token, staffId)
  ) {
    return { ok: true };
  }

  if (pinRow && typeof body?.pin === 'string') {
    const check = await checkStaffPin(staffId, body.pin);
    if (check.ok) return { ok: true };
    if (check.reason === 'locked_out') {
      return {
        ok: false,
        status: 429,
        error: `محاولات كثيرة خاطئة — أُوقفت محاولات الرمز ${check.lockoutMinutes} دقيقة`,
      };
    }
    return { ok: false, status: 403, error: 'الرمز السري غير صحيح' };
  }

  return {
    ok: false,
    status: 403,
    error: pinRow
      ? 'أدخل رمز القفل أو أكّد ببصمتك أولاً لإتمام هذا الإجراء'
      : 'أكّد ببصمتك أولاً لإتمام هذا الإجراء',
  };
}
