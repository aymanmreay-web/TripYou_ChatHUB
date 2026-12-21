import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '../../../lib/supabase';

import { requireStaff, can, writeAudit } from '../../../lib/serverAuth';
import { loadPerms, loadPolicy, loadRoles, overlayNewPerms, savePerms } from '../../../lib/signatures/server';
import { canStaffEditSignature } from '../../../lib/signatures/policyDecision';
import {
  appearanceFromPolicy,
  DEFAULT_APPEARANCE,
  SignatureAppearance,
} from '../../../lib/signatures/appearance';
import { signatureErrorMessage } from '../../../lib/signatures/errors';
import { SignaturePerms } from '../../../lib/signatures/types';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/signatures
 * استرجاع إعدادات التوقيع العامة وتواقيع الموظفين من قاعدة البيانات
 *
 * SIG-FIX (2026-11-24): الأدوار تُقرأ عبر loadRoles() من طبقة خدمة
 * التواقيع (name_ar بعد إصلاح DB-FIX ← title_ar ← خريطة AR.roles)
 * بدل استعلام name_ar الأعمى السابق الذي كان خطؤه يُبتلع بصمت فتظهر
 * كل الأدوار «موظف». وحقول الصلاحيات في الرد هي الفعلية (تراكب
 * staff_signature_perms فوق staff_signatures) لا نسخة النموذج القديم
 * وحدها. أخطاء القاعدة تصل العميل عربية نظيفة فقط.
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
    if (cfgErr) {
      console.error('[signatures] settings:', cfgErr);
      throw new Error(signatureErrorMessage('settings'));
    }

    // 2. جلب الموظفين الفعليين
    const { data: staffList, error: staffErr } = await supabase
      .from('staff')
      .select('id, full_name, email, role_id, status, default_line_id');
    if (staffErr) {
      console.error('[signatures] staff:', staffErr);
      throw new Error(signatureErrorMessage('staff'));
    }

    // 3. جلب التواقيع المخصصة للموظفين
    // جدول staff_signatures لا تعريف له في SQL المستودع (17-أ/2): غيابه محتمل،
    // فنتحمل خطأه ونبلّغ عنه بدل إسقاط المسار كله — دون اختلاق صفوف.
    const sigRes = await supabase.from('staff_signatures').select('*');
    const staffSignaturesAvailable = !sigRes.error;
    const staffSignatures = sigRes.data;

    // دمج الأدوار — عبر طبقة الخدمة (SIG-FIX): مصدر واحد وسلسلة سقوط
    // موثّقة، وأي خطأ حقيقي يُبلَّغ بدل ابتلاعه بصمت كما كان يحدث.
    const roles = await loadRoles(supabase);
    const roleMap = new Map(roles.map((r) => [r.id, r.name]));
    const sigMap = new Map((staffSignatures || []).map((s: any) => [s.staff_id, s]));

    // الصلاحيات الفعلية لكل موظف: أساس النموذج القديم ثم تراكب الجديد
    const basePerms = new Map<string, SignaturePerms>();
    for (const st of (staffList || []) as any[]) {
      const sig = sigMap.get(st.id);
      basePerms.set(String(st.id), {
        allowCustomEdit: sig?.allow_custom_edit ?? true,
        canDisable: sig?.can_disable_signature ?? false,
      });
    }
    const effectivePerms = await overlayNewPerms(supabase, basePerms);

    // القسم الذي يعمل به الموظف (لتوقيع القسم — قرار المالك)
    const { data: deptRows, error: deptErr } = await supabase
      .from('staff')
      .select('id, department_id, departments(title_ar)')
      .not('department_id', 'is', null);
    if (deptErr) console.error('[signatures] departments:', deptErr);
    const deptMap = new Map((deptRows || []).map((d: any) => [d.id, d.departments?.title_ar || null]));

    const formattedStaff = (staffList || []).map((st: any) => {
        const department = deptMap.get(st.id) || null;
      const sig = sigMap.get(st.id);
      const perms = effectivePerms.get(String(st.id));
      return {
        id: st.id,
        name: st.full_name || st.email,
        email: st.email,
        role: roleMap.get(st.role_id) || 'موظف',
        default_line: st.default_line_id || 'الرئيسي (Master)',
        department,
        allow_custom_edit: perms?.allowCustomEdit ?? sig?.allow_custom_edit ?? true,
        can_disable_signature: perms?.canDisable ?? sig?.can_disable_signature ?? false,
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
    // مظهر التوقيع (2026-12-01 21:57): يقرأه الصندوق ليغلّف التوقيع
    // المحلي بنفس خيارات المدير، وكتلة التوقيع في الفقاعة لعرضه.
    // أي فشل قراءة = الافتراضات (بلا مظهر) — المظهر لا يعطّل شيئاً.
    let appearance: SignatureAppearance = { ...DEFAULT_APPEARANCE };
    try {
      const { policy } = await loadPolicy(supabase);
      appearance = appearanceFromPolicy(policy);
    } catch {
      /* الافتراضات آمنة */
    }
    return NextResponse.json(
      {
        global: globalConfig || null,
        staff: isManager ? formattedStaff : formattedStaff.filter((s: any) => s.id === auth.staffId),
        staffSignaturesAvailable,
        appearance,
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('[signatures] GET:', err);
    const clean = [
      signatureErrorMessage('settings'),
      signatureErrorMessage('staff'),
      signatureErrorMessage('roles'),
      signatureErrorMessage('perms'),
    ].includes(err?.message);
    return NextResponse.json(
      { error: clean ? err.message : signatureErrorMessage('generic') },
      { status: 500 }
    );
  }
}

/**
 * POST /api/signatures
 * حفظ إعدادات التوقيع العامة وتواقيع الموظفين في قاعدة البيانات
 *
 * SIG-FIX: بوابة الحفظ الذاتي لغير المدير تقرأ الصلاحية الفعلية عبر
 * loadPerms() من طبقة الخدمة (staff_signature_perms أولاً) — كانت
 * تقرأ جدول النموذج القديم وحده فلا تحترم ما يضبطه المدير من صفحة
 * السياسة الجديدة. رسائل الأخطاء عربية نظيفة بلا نص خام.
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
      const perms = await loadPerms(supabase, auth.staffId);
      const { policy } = await loadPolicy(supabase);
      // P14: قرار التعديل الموحّد — منع السياسة العامة أو المنع الفردي
      if (!canStaffEditSignature(policy, perms)) {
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
        console.error('[signatures] self save:', selfSave.error);
        return NextResponse.json({ error: 'تعذّر حفظ توقيعك' }, { status: 500 });
      }
      // R-0: تدقيق حفظ التوقيع الشخصي
      await writeAudit(auth.staffId, 'signatures.update', 'signature', auth.staffId, { self: true });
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
        console.error('[signatures] global save:', globalSave.error);
        return NextResponse.json({ error: 'تعذّر حفظ إعدادات التوقيع العامة' }, { status: 500 });
      }
    }

    // 2. حفظ تواقيع الموظفين الفردية
    // أجزاء المحتوى (custom_part1/2، is_active) تُحفَظ في staff_signatures
    // كما هي اليوم. أما أعلام الصلاحيات الفردية (allow_custom_edit /
    // can_disable) فتُكتَب عبر savePerms() من طبقة الخدمة (SIG-PERM):
    // كانت تُكتَب هنا في جدول النموذج القديم وحده بينما القراءة
    // (loadPerms/overlayNewPerms) تفضّل staff_signature_perms، فتعديل
    // المدير للعلم يُظلَّل بصمت بصفّ الجدول الجديد القديم. savePerms
    // يكتب الجديد أولاً ويسقط للقديم داخلياً عند غياب الجدول.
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
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'staff_id' }
          );
        if (staffSave.error) {
          console.error('[signatures] staff save:', staffSave.error);
          return NextResponse.json(
            { error: 'تعذّر حفظ توقيع الموظف' },
            { status: 500 }
          );
        }
        try {
          await savePerms(supabase, String(st.id), {
            allowCustomEdit: st.allow_custom_edit ?? true,
            canDisable: st.can_disable_signature ?? false,
          });
        } catch (permErr: any) {
          console.error('[signatures] staff perms save:', permErr);
          return NextResponse.json(
            { error: signatureErrorMessage('permsSave') },
            { status: 500 }
          );
        }
      }
    }

    // R-0: تدقيق حفظ إعدادات التواقيع وتواقيع الموظفين
    await writeAudit(auth.staffId, 'signatures.update', 'signature', 'system', {
      global: !!global,
      staff_count: Array.isArray(staff) ? staff.length : 0,
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[signatures] POST:', err);
    const clean = err?.message === signatureErrorMessage('perms');
    return NextResponse.json(
      { error: clean ? err.message : signatureErrorMessage('generic') },
      { status: 500 }
    );
  }
}
