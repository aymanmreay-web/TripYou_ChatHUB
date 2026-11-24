import { NextResponse } from 'next/server';
import { q } from './pg';
import { Caller, can } from './serverAuth';
import { computeConversationAccess } from './conversationAccess';

/**
 * فحص النطاق على الخادم: تصريح الخط + ملكية المحادثة.
 * LINE_ACCESS_MODE=off يوقف فحص الخطوط مؤقتاً (للنشر التدريجي قبل تعبئة line_access).
 */
const FORBID = (msg: string) => NextResponse.json({ error: msg }, { status: 403 });

export async function lineScope(caller: Caller, instance: string): Promise<{ read: boolean; send: boolean }> {
  if (caller.isSuper || process.env.LINE_ACCESS_MODE === 'off') return { read: true, send: true };
  if (!instance) return { read: false, send: false };
  const rows = await q<{ can_read: boolean; can_send: boolean }>(
    `select la.can_read, la.can_send
       from hub.line_access la
       join hub.lines l on l.id = la.line_id
      where la.staff_id = $1 and l.instance_name = $2
      limit 1`,
    [caller.staffId, instance]
  );
  return { read: !!rows[0]?.can_read, send: !!rows[0]?.can_send };
}

/** يعيد null إذا مسموح، وإلا استجابة 403 */
export async function denyLine(caller: Caller, instance: string, mode: 'read' | 'send'): Promise<NextResponse | null> {
  const s = await lineScope(caller, instance);
  if (mode === 'read' ? s.read : s.send) return null;
  return FORBID(mode === 'read' ? 'لا تملك تصريحاً بهذا الخط' : 'لا تملك تصريح الإرسال من هذا الخط');
}

/** الخطوط التي يراها الموظف (للقوائم) */
export async function readableInstances(caller: Caller): Promise<string[] | 'all'> {
  if (caller.isSuper || process.env.LINE_ACCESS_MODE === 'off') return 'all';
  const rows = await q<{ instance_name: string }>(
    `select l.instance_name from hub.line_access la join hub.lines l on l.id = la.line_id
      where la.staff_id = $1 and la.can_read = true`,
    [caller.staffId]
  );
  return rows.map((r) => r.instance_name);
}

/**
 * وصول لمحادثة محددة: تصريح الخط أولاً (بوابة الدخول)، ثم نموذج الرؤية
 * الواحد على الخادم (lib/conversationAccess — ASSIGN-FIX): المسند إليه،
 * صاحب المنح المعتمد (ومنها نوع assignment نفسه)، مشرف الصندوق المسجل،
 * وحامل «رؤية جميع المحادثات» يرون المحتوى كاملاً. المحادثة غير المسندة
 * تمر (للاقتناص) كما كانت، والمسندة لزميل بلا منح تُحجب.
 */
export async function denyConversation(
  caller: Caller,
  chatJid: string,
  instance: string,
  mode: 'read' | 'send'
): Promise<NextResponse | null> {
  const line = await denyLine(caller, instance, mode);
  if (line) return line;
  if (caller.isSuper || can(caller, 'inbox.view_all')) return null;

  const access = await computeConversationAccess(caller, chatJid, instance);
  if (access.level === 'full') return null;
  // ASSIGN-C1: وضع التعلم (§12.5) — قراءة فقط، والإرسال ممنوع خادمياً هنا
  // مهما قالت الواجهة؛ فلا مسار إرسال يتجاوز هذا الفحص.
  if (access.level === 'learning') {
    return mode === 'read'
      ? null
      : FORBID('وضع التعلم: يمكنك قراءة محادثات زملائك للتعلّم فقط — الإرسال غير متاح في هذا الوضع');
  }
  // ASSIGN-C1: رؤية قراءة فقط (سياسة الصندوق الظاهرة أو مشاركة بلا إرسال)
  if (access.level === 'readonly') {
    return mode === 'read'
      ? null
      : FORBID('هذه المحادثة ظاهرة لك للقراءة فقط — الإرسال غير متاح بمستوى وصولك الحالي');
  }
  if (!access.assignedStaffId) return null; // غير مسندة (للاقتناص) أو لا صف لها بعد
  return FORBID('هذه المحادثة مسندة لموظف آخر — اطلب صلاحية القراءة');
}
