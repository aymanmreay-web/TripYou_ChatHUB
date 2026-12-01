import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../../lib/supabase';
import { requireStaff } from '../../../../lib/serverAuth';
import { resolveSignature, savePrefs, loadPerms, loadPolicy } from '../../../../lib/signatures/server';
import { signatureErrorMessage } from '../../../../lib/signatures/errors';
import { SignaturePrefs } from '../../../../lib/signatures/types';
import { canStaffEditSignature, canStaffDisableSignature } from '../../../../lib/signatures/policyDecision';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noStore = { headers: { 'Cache-Control': 'no-store, max-age=0' } };

/** رسالة العميل: نظيفة من طبقة الخدمة، أو عامة — لا نص خام أبداً (SIG-FIX) */
function clientError(err: any): string {
  const known: string[] = [
    signatureErrorMessage('policy'),
    signatureErrorMessage('prefs'),
    signatureErrorMessage('prefsSave'),
    signatureErrorMessage('perms'),
  ];
  return known.includes(err?.message) ? err.message : signatureErrorMessage('generic');
}

/**
 * GET /api/signatures/me?line=<مرجع الخط اختياري>
 * يعيد التوقيع الفعّال للمستدعي نفسه فقط — بعد تطبيق السياسة والصلاحيات —
 * مركَّباً بنفس composeSignature التي يستخدمها الإرسال والمعاينة.
 * لا يرى أي موظف توقيع غيره من هذا المسار (إصلاح مشكلة 17-أ/6).
 */
export async function GET(req: Request) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supabase = getSupabaseAdmin();
    const lineRef = new URL(req.url).searchParams.get('line');
    // الخط الافتراضي للموظف (لاسم الخط في المعاينة عند غياب المرجع)
    const { data: me } = await supabase
      .from('staff')
      .select('default_line_id')
      .eq('id', auth.staffId)
      .maybeSingle();
    const resolved = await resolveSignature(supabase, {
      staffId: auth.staffId,
      staffName: auth.fullName,
      roleKey: auth.roleKey,
      lineRef,
      defaultLineId: me?.default_line_id,
    });
    return NextResponse.json(
      {
        staff: { id: auth.staffId, name: auth.fullName, roleKey: auth.roleKey },
        policy: resolved.policy,
        policyStorage: resolved.policyStorage,
        prefs: resolved.prefs,
        prefsStorage: resolved.prefsStorage,
        perms: resolved.perms,
        lineLabel: resolved.lineLabel,
        readOnlyReason: resolved.readOnlyReason,
        signature: resolved.composed,
      },
      noStore
    );
  } catch (err: any) {
    console.error('[signatures/me] GET:', err);
    return NextResponse.json({ error: clientError(err) }, { status: 500 });
  }
}

/**
 * POST /api/signatures/me
 * حفظ تفضيلات المستدعي نفسه فقط: { displayName, dotColor, showLine, enabled }.
 * بوابتا حوكمة المدير (P14) — الفحص في الخادم، والواجهة للإيضاح فقط:
 *   1. التعديل: يُرفض الحفظ كلياً إن منعته السياسة العامة
 *      (allow_staff_edit = false) أو منعت الإدارة هذا الموظف فردياً
 *      (allow_custom_edit = false) — قرار canStaffEditSignature.
 *   2. الإيقاف: يُرفض طلب إيقاف التوقيع (enabled=false) ممن لا يحق له
 *      الإيقاف الذاتي — الوضع الإلزامي له، أو منع السياسة العامة
 *      للإيقاف الذاتي — قرار canStaffDisableSignature. استثناء الإدارة
 *      الفردي (can_disable) يبيحه في الحالتين.
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supabase = getSupabaseAdmin();
    const [perms, policyLoaded] = await Promise.all([
      loadPerms(supabase, auth.staffId),
      loadPolicy(supabase),
    ]);
    if (!canStaffEditSignature(policyLoaded.policy, perms)) {
      return NextResponse.json(
        { error: 'منعك المدير من تعديل توقيعك — الحقول للقراءة فقط' },
        { status: 403 }
      );
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
    }
    const prefs: SignaturePrefs = {
      displayName:
        body.displayName === undefined ? null : body.displayName === null ? null : String(body.displayName).slice(0, 120),
      dotColor:
        body.dotColor === undefined ? null : body.dotColor === null ? null : String(body.dotColor).slice(0, 32),
      showLine: body.showLine === undefined ? null : body.showLine === null ? null : Boolean(body.showLine),
      enabled: body.enabled === undefined ? null : body.enabled === null ? null : Boolean(body.enabled),
    };
    if (
      prefs.enabled === false &&
      !canStaffDisableSignature(policyLoaded.policy, perms, auth.roleKey)
    ) {
      return NextResponse.json(
        { error: 'إيقاف التوقيع غير مسموح لك حسب سياسة المدير' },
        { status: 403 }
      );
    }
    if (prefs.dotColor && !/^#[0-9a-fA-F]{6}$/.test(prefs.dotColor)) {
      return NextResponse.json({ error: 'لون النقطة غير صالح' }, { status: 400 });
    }
    const result = await savePrefs(supabase, auth.staffId, prefs);
    return NextResponse.json({ success: true, prefs, ...result }, noStore);
  } catch (err: any) {
    console.error('[signatures/me] POST:', err);
    return NextResponse.json({ error: clientError(err) }, { status: 500 });
  }
}
