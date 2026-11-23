import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/supabase';

import { requireStaff, can } from '../../../lib/serverAuth';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/signatures
 * استرجاع إعدادات التوقيع العامة وتواقيع الموظفين من قاعدة البيانات
 */
export async function GET(req: Request) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supabase = getSupabaseAdmin();

    // 1. جلب إعدادات التوقيع العامة — مع فحص الخطأ فعلياً (HUB-102)
    const { data: globalConfig, error: cfgErr } = await supabase
      .from('signature_settings')
      .select('*')
      .eq('scope_type', 'system')
      .maybeSingle();
    if (cfgErr) throw new Error(`تعذر قراءة إعدادات التوقيع: ${cfgErr.message}`);

    // 2. جلب الموظفين الفعليين
    const { data: staffList, error: staffErr } = await supabase
      .from('staff')
      .select('id, full_name, email, role_id, status, default_line_id');
    if (staffErr) throw new Error(`تعذر قراءة الموظفين: ${staffErr.message}`);

    // 3. جلب التواقيع المخصصة للموظفين
    // جدول staff_signatures لا تعريف له في SQL المستودع (17-أ/2): غيابه محتمل،
    // فنتحمل خطأه ونبلّغ عنه بدل إسقاط المسار كله — دون اختلاق صفوف.
    const sigRes = await supabase.from('staff_signatures').select('*');
    const staffSignaturesAvailable = !sigRes.error;
    const staffSignatures = sigRes.data;

    // دمج الأدوار
    const { data: roles } = await supabase.from('roles').select('id, name_ar, key');
    const roleMap = new Map((roles || []).map((r: any) => [r.id, r.name_ar || r.key]));
    const sigMap = new Map((staffSignatures || []).map((s: any) => [s.staff_id, s]));

    // القسم الذي يعمل به الموظف (لتوقيع القسم — قرار المالك)
    const { data: deptRows } = await supabase
      .from('staff')
      .select('id, department_id, departments(title_ar)')
      .not('department_id', 'is', null);
    const deptMap = new Map((deptRows || []).map((d: any) => [d.id, d.departments?.title_ar || null]));

    const formattedStaff = (staffList || []).map((st: any) => {
        const department = deptMap.get(st.id) || null;
      const sig = sigMap.get(st.id);
      return {
        id: st.id,
        name: st.full_name || st.email,
        email: st.email,
        role: roleMap.get(st.role_id) || 'موظف',
        default_line: st.default_line_id || 'الرئيسي (Master)',
        department,
        allow_custom_edit: sig?.allow_custom_edit ?? true,
        can_disable_signature: sig?.can_disable_signature ?? false,
        custom_part1: sig?.custom_part1 || `*${st.full_name || 'الموظف'}* (${roleMap.get(st.role_id) || 'فريق العمل'})`,
        custom_part2: sig?.custom_part2 || 'قسم خدمة العملاء',
        custom_part3: sig?.custom_part3 || 'TripYou للسياحة والسفر ✈️',
        is_active: sig?.is_active ?? true,
      };
    });

    // الخصوصية (HUB-102، 17-أ/6): القائمة الكاملة للمدير فقط (signature.manage).
    // غير المدير يتلقى صفه وحده — وهو كل ما تحتاجه «ملفي» والصندوق فعلياً،
    // فيبقى التوافق مع الواجهات الحالية دون كشف تواقيع بقية الموظفين.
    const isManager = can(auth, 'signature.manage');
    return NextResponse.json(
      {
        global: globalConfig || null,
        staff: isManager ? formattedStaff : formattedStaff.filter((s: any) => s.id === auth.staffId),
        staffSignaturesAvailable,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * POST /api/signatures
 * حفظ إعدادات التوقيع العامة وتواقيع الموظفين في قاعدة البيانات
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const supabase = getSupabaseAdmin();
    const body = await req.json();
    const { global } = body;
    let { staff } = body;

    // بلا صلاحية إدارة التواقيع: لا إعدادات عامة، ويعدّل توقيعه الشخصي فقط (إن سُمح له) دون المساس بالأعلام
    const isManager = can(auth, 'signature.manage');
    if (!isManager) {
      if (global) return NextResponse.json({ error: 'لا تملك صلاحية تعديل إعدادات التواقيع العامة' }, { status: 403 });
      const mine = Array.isArray(staff) ? staff.find((s: any) => s?.id === auth.staffId) : null;
      if (!mine) return NextResponse.json({ error: 'لا تملك صلاحية تعديل توقيع غيرك' }, { status: 403 });
      const cur = await supabase.from('staff_signatures').select('allow_custom_edit').eq('staff_id', auth.staffId).maybeSingle();
      if (cur.data && cur.data.allow_custom_edit === false) {
        return NextResponse.json({ error: 'تعديل توقيعك الشخصي غير مسموح لك' }, { status: 403 });
      }
      const selfSave = await supabase
        .from('staff_signatures')
        .upsert(
          { staff_id: auth.staffId, custom_part1: mine.custom_part1, custom_part2: mine.custom_part2, updated_at: new Date().toISOString() },
          { onConflict: 'staff_id' }
        );
      // فحص الخطأ فعلياً (HUB-102، إصلاح 17-أ/2): لا success:true عند فشل الحفظ
      if (selfSave.error) {
        return NextResponse.json({ error: `تعذر حفظ توقيعك: ${selfSave.error.message}` }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }

    // 1. حفظ الإعدادات العامة
    if (global) {
      const globalSave = await supabase
        .from('signature_settings')
        .upsert(
          {
            scope_type: 'system',
            scope_id: 'default',
            part1_enabled: global.part1?.enabled ?? true,
            part1_label_ar: global.part1?.label_ar,
            part1_template: global.part1?.template,
            part1_editable_by: global.part1?.editable_by,
            part1_required: global.part1?.required ?? true,
            part2_enabled: global.part2?.enabled ?? true,
            part2_label_ar: global.part2?.label_ar,
            part2_template: global.part2?.template,
            part2_editable_by: global.part2?.editable_by,
            part2_required: global.part2?.required ?? false,
            part3_enabled: global.part3?.enabled ?? true,
            part3_label_ar: global.part3?.label_ar,
            part3_template: global.part3?.template,
            part3_editable_by: global.part3?.editable_by,
            part3_required: global.part3?.required ?? false,
            separator: global.separator || ' — ',
            send_mode: global.send_mode || 'always',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'scope_type,scope_id' }
        );
      if (globalSave.error) {
        return NextResponse.json({ error: `تعذر حفظ إعدادات التوقيع العامة: ${globalSave.error.message}` }, { status: 500 });
      }
    }

    // 2. حفظ تواقيع الموظفين الفردية
    if (Array.isArray(staff)) {
      for (const st of staff) {
        if (!st.id) continue;
        const staffSave = await supabase
          .from('staff_signatures')
          .upsert(
            {
              staff_id: st.id,
              custom_part1: st.custom_part1,
              custom_part2: st.custom_part2,
              // ⛔ custom_part3 لا يُحفَظ أبداً — يُحقَن تلقائياً من اسم الخط وقت الإرسال
              is_active: st.is_active ?? true,
              allow_custom_edit: st.allow_custom_edit ?? true,
              can_disable_signature: st.can_disable_signature ?? false,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'staff_id' }
          );
        if (staffSave.error) {
          return NextResponse.json(
            { error: `تعذر حفظ توقيع الموظف ${st.id}: ${staffSave.error.message}` },
            { status: 500 }
          );
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

