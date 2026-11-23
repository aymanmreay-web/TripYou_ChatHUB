import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, writeAudit } from '../../../../../lib/serverAuth';
import { decideResolutionRequest } from '../../../../../lib/csat/server';
import {
  CSAT_NOT_APPLIED_ERROR,
  isMissingRelationError,
  isUuid,
  PERM_APPROVE_RESOLUTION,
} from '../../../../../lib/csat/validation';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * البتّ في طلب حلّ (CSAT-1): POST /api/resolution-requests/[id]/decide
 *   { decision: 'approve' | 'reject', note? }
 * للمشرفين فقط (inbox.approve_resolution — مقترحة في CSAT-1؛ المدير
 * الأعلى يتجاوز دائماً). الاعتماد يحلّ المحادثة ويطلق إرسال الرضا،
 * والرفض يعيدها للعمل ويُشعر الطالب بالملاحظة. قرار مكرر ⇒ 409.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requirePermission(req, PERM_APPROVE_RESOLUTION);
  if (auth instanceof NextResponse) return auth;
  try {
    if (!isUuid(params.id)) {
      return NextResponse.json({ error: 'معرّف الطلب غير صالح' }, { status: 400 });
    }
    const body = await req.json().catch(() => ({}));
    const decision = body.decision;
    if (decision !== 'approve' && decision !== 'reject') {
      return NextResponse.json({ error: 'decision يجب أن تكون approve أو reject' }, { status: 400 });
    }
    const note = typeof body.note === 'string' ? body.note : undefined;
    const result = await decideResolutionRequest(auth, params.id, decision, note);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    await writeAudit(auth.staffId, `resolution.${decision}`, 'resolution_request', params.id, {
      chat_jid: result.request.chat_jid,
      csat: result.csat,
      note: note || null,
    });
    return NextResponse.json({ success: true, request: result.request, csat: result.csat });
  } catch (err) {
    if (isMissingRelationError(err)) {
      return NextResponse.json({ error: CSAT_NOT_APPLIED_ERROR }, { status: 503 });
    }
    console.error('[resolution decide]', (err as any)?.message);
    return NextResponse.json({ error: 'حدث خطأ غير متوقع' }, { status: 500 });
  }
}
