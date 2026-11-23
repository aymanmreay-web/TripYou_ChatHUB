import { NextRequest, NextResponse } from 'next/server';
import { requireStaff, can, denyUnless } from '../../../lib/serverAuth';
import { denyConversation } from '../../../lib/access';
import {
  createResolutionRequest,
  findConversation,
  listMyRequests,
  listPendingRequests,
} from '../../../lib/csat/server';
import { CSAT_NOT_APPLIED_ERROR, isMissingRelationError, PERM_APPROVE_RESOLUTION } from '../../../lib/csat/validation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * طلبات اعتماد الحلّ (CSAT-1 — سير عمل المالك المعتمد 2026-11-23):
 * «محلولة» لا تُنفَّذ مباشرة؛ الموظف يطلب والمشرف يعتمد.
 *
 * POST /api/resolution-requests { chat_jid, instance }
 *   ينشئ طلباً معلّقاً ويُشعر المشرفين. الصلاحية: نفس قاعدة تغيير
 *   الحالة في PATCH /api/conversations (صاحب المحادثة + inbox.reply،
 *   أو inbox.change_status) + تصريح الخط عبر denyConversation.
 * GET  /api/resolution-requests            → طابور المعلّقة (المشرفون)
 * GET  /api/resolution-requests?mine=1     → طلباتي الأخيرة (أي موظف)
 * قبل تطبيق مقترح CSAT-1: 503 عربية (نمط HUB-103).
 */

function dbError(err: unknown): NextResponse {
  if (isMissingRelationError(err)) {
    return NextResponse.json({ error: CSAT_NOT_APPLIED_ERROR }, { status: 503 });
  }
  console.error('[resolution-requests]', (err as any)?.message);
  return NextResponse.json({ error: 'حدث خطأ غير متوقع' }, { status: 500 });
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const mine = new URL(req.url).searchParams.get('mine');
    if (mine) {
      return NextResponse.json({ items: await listMyRequests(auth.staffId) });
    }
    const denied = denyUnless(auth, PERM_APPROVE_RESOLUTION);
    if (denied) return denied;
    return NextResponse.json({ items: await listPendingRequests() });
  } catch (err) {
    return dbError(err);
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json().catch(() => ({}));
    const chatJid = String(body.chat_jid || '');
    const instance = String(body.instance || '');
    if (!chatJid || !instance) {
      return NextResponse.json({ error: 'chat_jid و instance مطلوبان' }, { status: 400 });
    }
    const d = await denyConversation(auth, chatJid, instance, 'read');
    if (d) return d;

    const conv = await findConversation(chatJid, instance);
    if (!conv) return NextResponse.json({ error: 'المحادثة غير موجودة' }, { status: 404 });

    // قاعدة تغيير الحالة نفسها في PATCH: صاحب المحادثة يكفيه الرد، وغيره يحتاج inbox.change_status
    const isMine = conv.assigned_staff_id === auth.staffId;
    if (!(isMine && can(auth, 'inbox.reply')) && !can(auth, 'inbox.change_status')) {
      return NextResponse.json({ error: 'لا تملك صلاحية طلب حلّ هذه المحادثة' }, { status: 403 });
    }

    const result = await createResolutionRequest(auth, conv);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ success: true, request: result.request }, { status: 201 });
  } catch (err) {
    return dbError(err);
  }
}
