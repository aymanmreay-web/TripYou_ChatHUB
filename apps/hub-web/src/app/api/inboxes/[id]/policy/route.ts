import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../../lib/serverAuth';
import {
  POLICY_SECTION_KEYS,
  PolicySection,
  canReadPolicy,
  getInboxPolicy,
  getInboxSupervisorId,
  getPolicyDefaults,
  normalizeVisibility,
  policyWriteDenial,
  validatePolicySection,
  writePolicySection,
  effectiveLearningEnabled,
} from '../../../../../lib/inboxPolicy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C1 (Q-024) — سياسة صندوق واحد (تدقيق الإسناد §12.6/§12.7).
 *
 * GET  /api/inboxes/[id]/policy — قراءة السياسة المخزّنة + الفعّالة
 *      (يراها: المدير الأعلى، مشرف الصندوق، أعضاؤه — من تتأثر رؤيتهم بها).
 * PUT  /api/inboxes/[id]/policy — كتابة قسم واحد {section, value} بفرض
 *      نطاق خادمي صارم: مفتاح عائلة القسم + كون الكاتب مشرف الصندوق
 *      المسجّل (أو مديراً أعلى). كل كتابة تُسجَّل policy_change قبل/بعد.
 */

const SECTIONS = Object.keys(POLICY_SECTION_KEYS) as PolicySection[];

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const inboxId = params.id;
    const supervisorId = await getInboxSupervisorId(inboxId);
    if (supervisorId === undefined) {
      return NextResponse.json({ error: 'الصندوق غير موجود' }, { status: 404 });
    }
    if (!(await canReadPolicy(auth, inboxId))) {
      return NextResponse.json({ error: 'لا تملك صلاحية عرض سياسة هذا الصندوق' }, { status: 403 });
    }
    const [policy, defaults] = await Promise.all([getInboxPolicy(inboxId), getPolicyDefaults()]);
    const visibility = normalizeVisibility(policy?.visibility);
    // أعضاء الصندوق (لشاشات الإدارة: جماهير القواعد وقوائم المتعلمين —
    // مشرف الصندوق يبني جماهيره من أعضائه فقط، §12.7)
    const { q } = await import('../../../../../lib/pg');
    const members = await q(
      `select s.id, s.full_name, r.key as role_key
       from hub.inbox_access ia join hub.staff s on s.id = ia.staff_id
       left join hub.roles r on r.id = s.role_id
       where ia.inbox_id = $1 and s.status = 'active' order by s.full_name`,
      [inboxId]
    );
    return NextResponse.json({
      success: true,
      inbox_id: inboxId,
      supervisor_id: supervisorId,
      policy: policy
        ? {
            auto_assign: policy.auto_assign,
            auto_assign_state: policy.auto_assign_state,
            visibility: policy.visibility,
            first_responder: policy.first_responder,
            updated_by: policy.updated_by,
            updated_at: policy.updated_at,
          }
        : null,
      defaults,
      effective: {
        visibility_mode: visibility.mode,
        keep_request_options: visibility.keep_request_options,
        learning_enabled: effectiveLearningEnabled(policy, defaults),
      },
      can_write: {
        ...Object.fromEntries(
          SECTIONS.map((s) => [s, policyWriteDenial(auth, s, supervisorId) === null])
        ),
        // قواعد الفتح تُكتب من مسار قواعدها لا من هذا المسار (لا عمود لها في صف السياسة)
        auto_open: policyWriteDenial(auth, 'auto_open', supervisorId) === null,
      },
      members,
    });
  } catch (err: any) {
    console.error('[inbox policy GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const inboxId = params.id;
    const body = await req.json().catch(() => null);
    const section = body?.section as PolicySection;
    const value = body?.value;
    if (!SECTIONS.includes(section)) {
      return NextResponse.json(
        { error: 'قسم سياسة غير صالح — الأقسام: auto_assign / auto_open / first_responder / visibility' },
        { status: 400 }
      );
    }
    // value = null تعني «إعادة تعيين إلى الافتراضي العام» (§12.7): يُخزَّن
    // غياب القيمة فيرث القسمُ الافتراضيَّ العام.
    const isReset = value === null;
    if (!isReset) {
      const invalid = validatePolicySection(section, value);
      if (invalid) return NextResponse.json({ error: invalid }, { status: 400 });
    }

    const supervisorId = await getInboxSupervisorId(inboxId);
    const denial = policyWriteDenial(auth, section, supervisorId);
    if (denial) {
      return NextResponse.json({ error: denial }, { status: supervisorId === undefined ? 404 : 403 });
    }

    // قسم auto_open في §12 يُخزَّن بقواعد hub.inbox_auto_open_rules لا بصف
    // السياسة — كتابته هنا تُرفض بصدق؛ مساره هو /auto-open-rules (C2).
    if (section === 'auto_open') {
      return NextResponse.json(
        { error: 'قواعد الفتح التلقائي تُدار من مسار قواعد الفتح — لا تُكتب في صف السياسة' },
        { status: 400 }
      );
    }

    const after = await writePolicySection({ inboxId, section, value, actorId: auth.staffId });
    return NextResponse.json({
      success: true,
      inbox_id: inboxId,
      policy: {
        auto_assign: after.auto_assign,
        auto_assign_state: after.auto_assign_state,
        visibility: after.visibility,
        first_responder: after.first_responder,
        updated_by: after.updated_by,
        updated_at: after.updated_at,
      },
    });
  } catch (err: any) {
    console.error('[inbox policy PUT]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
