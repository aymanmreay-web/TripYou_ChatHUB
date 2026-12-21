import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../../lib/supabase';
import { requireStaff } from '../../../../lib/serverAuth';
import { resolveSignature, isAutoComposeEnabled } from '../../../../lib/signatures/server';
import { signatureErrorMessage } from '../../../../lib/signatures/errors';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/signatures/compose — التركيب من الخادم (الخيار «أ»، القسم 17-ب/4).
 *
 * الجسم: { signature_mode?: 'auto', line?: <مرجع الخط>, text?: <نص الرسالة>,
 *           is_group?: <المحادثة مجموعة؟ — بوابتها سياسة المدير P14> }
 *
 * السلوك:
 *   - signature_mode ≠ 'auto'  → لا تركيب (applied:false, reason:'mode_not_auto')
 *     ويُعاد النص كما هو — التوافق الكامل مع المرسلين القدامى.
 *   - مفتاح SIGNATURE_AUTO_COMPOSE مُطفأ (أو عموده غير مطبق بعد على القاعدة)
 *     → لا تركيب (reason:'flag_disabled').
 *   - غير ذلك: يُركَّب توقيع المستدعي بـ composeSignature نفسها، ويُعاد:
 *       signature = سطر التوقيع (ليُملأ به عمود messages.signature القائم)،
 *       text      = النص الأصلي + '\n\n' + التوقيع (جسم واتساب كما هو اليوم).
 *
 * هذا المسار لا يرسل ولا يخزّن شيئاً بنفسه؛ مسارات الإرسال تستدعيه (انظر
 * مقتطف الربط الدقيق في HANDOFF HUB-102 — الربط بيد المنسق).
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
    }
    const text = typeof body.text === 'string' ? body.text : '';
    if (body.signature_mode !== 'auto') {
      return NextResponse.json({ applied: false, reason: 'mode_not_auto', signature: '', text });
    }
    const supabase = getSupabaseAdmin();
    if (!(await isAutoComposeEnabled(supabase))) {
      return NextResponse.json({ applied: false, reason: 'flag_disabled', signature: '', text });
    }
    // P14: المجموعات لم تعد مرفوضة هنا رفضاً مطلقاً (كانت قاعدة P1) —
    // تُمرَّر للتركيب، وبوابة policy.inGroups في composeSignature هي
    // الحاكمة (افتراضياً مُطفأة فيبقى الحظر قائماً حتى يفعّله المدير).
    const resolved = await resolveSignature(supabase, {
      staffId: auth.staffId,
      staffName: auth.fullName,
      roleKey: auth.roleKey,
      lineRef: typeof body.line === 'string' ? body.line : null,
      isGroup: body.is_group === true,
    });
    if (!resolved.composed.applied) {
      return NextResponse.json({
        applied: false,
        reason: resolved.composed.reason || 'not_applied',
        signature: '',
        text,
      });
    }
    // مظهر التوقيع (2026-12-01 21:57): الشريحة المُرسَلة والمخزّنة هي
    // المغلَّفة بخيارات المدير (فاصل/عريض/مائل/مونوسبيس)؛ بلا خيارات
    // تساوي styledText النصَّ الخام حرفياً فيبقى السلوك كما هو.
    const signature = resolved.composed.styledText || resolved.composed.text;
    return NextResponse.json({
      applied: true,
      signature,
      parts: resolved.composed.parts,
      text: text ? `${text}\n\n${signature}` : signature,
    });
  } catch (err: any) {
    console.error('[signatures/compose] POST:', err);
    const known: string[] = [
      signatureErrorMessage('policy'),
      signatureErrorMessage('prefs'),
      signatureErrorMessage('perms'),
    ];
    return NextResponse.json(
      { error: known.includes(err?.message) ? err.message : signatureErrorMessage('generic') },
      { status: 500 }
    );
  }
}
