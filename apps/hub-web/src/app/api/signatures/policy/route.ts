import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../../lib/supabase';
import { requireStaff, can, writeAudit } from '../../../../lib/serverAuth';
import { loadPolicy, loadRoles, savePolicy } from '../../../../lib/signatures/server';
import { signatureErrorMessage } from '../../../../lib/signatures/errors';
import { SignaturePolicy, RoleEnforcement } from '../../../../lib/signatures/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noStore = { headers: { 'Cache-Control': 'no-store, max-age=0' } };

function deny() {
  return NextResponse.json({ error: 'لا تملك صلاحية إدارة التواقيع' }, { status: 403 });
}

/** رسالة العميل: نظيفة من طبقة الخدمة، أو عامة — لا نص خام أبداً (SIG-FIX) */
function clientError(err: any): string {
  const known: string[] = [
    signatureErrorMessage('policy'),
    signatureErrorMessage('policySave'),
    signatureErrorMessage('roles'),
    signatureErrorMessage('settings'),
    signatureErrorMessage('settingsSave'),
  ];
  return known.includes(err?.message) ? err.message : signatureErrorMessage('generic');
}

/**
 * GET /api/signatures/policy — عرض السياسة: لمن يملك signature.manage
 * أو signature.view (SIG-PERM). الحفظ (PUT) يبقى لـ signature.manage فقط.
 * السياسة العامة الحالية + قائمة الأدوار (لشاشة «الأدوار والاستثناءات»).
 *
 * SIG-FIX: الأدوار عبر loadRoles() من طبقة الخدمة — كانت تُقرأ هنا
 * باستعلام name_ar المباشر فانهارت الصفحة كلها بخطأ Postgres خام
 * («column roles.name_ar does not exist») معروضاً للمستخدم حرفياً.
 */
export async function GET(req: Request) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (!can(auth, 'signature.manage') && !can(auth, 'signature.view')) return deny();
  try {
    const supabase = getSupabaseAdmin();
    const loaded = await loadPolicy(supabase);
    const roles = await loadRoles(supabase);
    return NextResponse.json(
      {
        policy: loaded.policy,
        storage: loaded.storage,
        roles,
      },
      noStore
    );
  } catch (err: any) {
    console.error('[signatures/policy] GET:', err);
    return NextResponse.json({ error: clientError(err) }, { status: 500 });
  }
}

/**
 * PUT /api/signatures/policy — حفظ السياسة العامة (إلزام، سماحات، إلزام الأدوار).
 * الحفظ يفحص خطأ القاعدة فعلياً ويعيد 500 عند الفشل — لا نجاح وهمي.
 */
export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (!can(auth, 'signature.manage')) return deny();
  try {
    const body = await req.json().catch(() => null);
    const p = body?.policy;
    if (!p || typeof p !== 'object') {
      return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
    }
    const enforcements = ['optional', 'required', 'by_role'];
    if (!enforcements.includes(p.enforcement)) {
      return NextResponse.json({ error: 'قيمة الإلزام غير صالحة' }, { status: 400 });
    }
    const roleEnforcement: Record<string, RoleEnforcement> = {};
    if (p.roleEnforcement && typeof p.roleEnforcement === 'object') {
      for (const [k, v] of Object.entries(p.roleEnforcement)) {
        if (v === 'required' || v === 'optional' || v === 'exempt') {
          roleEnforcement[String(k).slice(0, 64)] = v;
        }
      }
    }
    const policy: SignaturePolicy = {
      enabled: p.enabled !== false,
      enforcement: p.enforcement,
      allowNameEdit: p.allowNameEdit !== false,
      allowColorChange: p.allowColorChange !== false,
      showLineDefault: p.showLineDefault !== false,
      roleEnforcement,
      // P14: حوكمة المدير — المجموعات تُفعَّل صراحة فقط (=== true)،
      // وسماحا التعديل/الإيقاف الذاتيان افتراضهما السماح (!== false)
      inGroups: p.inGroups === true,
      allowStaffEdit: p.allowStaffEdit !== false,
      allowStaffOptOut: p.allowStaffOptOut !== false,
      // مظهر التوقيع (2026-12-01 21:57): خيارات صريحة فقط (=== true)،
      // والأسلوب من القائمة المعتمدة، والخط نص قصير مقصوص
      sigSeparator: p.sigSeparator === true,
      sigStyle: (['plain', 'box', 'greenBox', 'mono'].includes(p.sigStyle)
        ? p.sigStyle
        : 'plain') as SignaturePolicy['sigStyle'],
      sigBold: p.sigBold === true,
      sigItalic: p.sigItalic === true,
      sigFont: typeof p.sigFont === 'string' ? p.sigFont.slice(0, 60) : '',
    };
    const supabase = getSupabaseAdmin();
    const result = await savePolicy(supabase, policy);
    await writeAudit(auth.staffId, 'signature.policy.update', 'signature_policy', 'system', {
      enforcement: policy.enforcement,
      in_groups: policy.inGroups,
      allow_staff_edit: policy.allowStaffEdit,
      allow_staff_optout: policy.allowStaffOptOut,
      sig_separator: policy.sigSeparator,
      sig_style: policy.sigStyle,
      sig_bold: policy.sigBold,
      sig_italic: policy.sigItalic,
      sig_font: policy.sigFont,
      storage: result.storage,
      pending: result.pending,
    });
    return NextResponse.json({ success: true, policy, ...result }, noStore);
  } catch (err: any) {
    console.error('[signatures/policy] PUT:', err);
    return NextResponse.json({ error: clientError(err) }, { status: 500 });
  }
}
