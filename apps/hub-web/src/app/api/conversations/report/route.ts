import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { denyConversation } from '../../../../lib/access';
import { resolveTenantForStaff } from '../../../../lib/tenant';
import { findConversationId } from '../../../../lib/inbox/pinsArchives';

export const dynamic = 'force-dynamic';

const REASONS = new Set(['spam', 'abuse', 'fraud', 'other']);

/**
 * إبلاغ عن محادثة (زر الإبلاغ بجانب التصدير — الجولتان 8 و9):
 * صف في hub.conversation_reports مربوط بالمحادثة والمبلّغ ومستأجر
 * الشركة، مع تدقيق. لا حذف رسائل ولا حظر تلقائي ولا مساس بواتساب.
 * قبل تطبيق ترحيل 0027: 503 عربية صريحة لا نجاح وهمي.
 * POST { chat_jid, instance, reason, note? } — inbox.view + وصول مثبت
 * GET  — بلاغات مستأجري المفتوحة (للمشرفين بصلاحية inbox.view_all)
 */
function missingRelation(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  return code === '42P01' || /conversation_reports/.test(String((err as Error)?.message || ''));
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => ({}));
  const chatJid = String(body?.chat_jid || '');
  const instance = String(body?.instance || '');
  const reason = String(body?.reason || 'other');
  const note = typeof body?.note === 'string' ? body.note.slice(0, 500) : null;
  if (!chatJid || !instance) {
    return NextResponse.json({ error: 'المحادثة والخط مطلوبان' }, { status: 400 });
  }
  if (!REASONS.has(reason)) {
    return NextResponse.json({ error: 'سبب إبلاغ غير صالح' }, { status: 400 });
  }
  const denied = await denyConversation(auth, chatJid, instance, 'read');
  if (denied) return denied;
  try {
    const tenant = await resolveTenantForStaff(auth.staffId);
    const conversationId = await findConversationId(chatJid, instance).catch(() => null);
    const rows = await q<{ id: string }>(
      `insert into hub.conversation_reports
         (tenant_id, conversation_id, chat_jid, instance, reporter_staff_id, reason, note)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [tenant.tenantId, conversationId, chatJid, instance, auth.staffId, reason, note],
    );
    await writeAudit(auth.staffId, 'conversation.report', 'conversation', chatJid, { reason });
    return NextResponse.json({ success: true, id: rows[0].id }, { status: 201 });
  } catch (err) {
    if (missingRelation(err)) {
      return NextResponse.json(
        { error: 'الإبلاغ غير مفعّل على قاعدة البيانات بعد — يلزم تطبيق ترحيل البلاغات عند النشر.' },
        { status: 503 },
      );
    }
    console.error('[conversation report POST]', (err as Error)?.message);
    return NextResponse.json({ error: 'تعذّر تسجيل الإبلاغ' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view_all');
  if (auth instanceof NextResponse) return auth;
  try {
    const tenant = await resolveTenantForStaff(auth.staffId);
    const rows = await q(
      `select id, chat_jid, instance, reason, note, status, created_at
         from hub.conversation_reports
        where ($1::uuid is null or tenant_id is null or tenant_id = $1)
        order by created_at desc limit 100`,
      [tenant.tenantId],
    );
    return NextResponse.json({ items: rows });
  } catch (err) {
    if (missingRelation(err)) return NextResponse.json({ items: [], configured: false });
    console.error('[conversation report GET]', (err as Error)?.message);
    return NextResponse.json({ error: 'تعذّر جلب البلاغات' }, { status: 500 });
  }
}
