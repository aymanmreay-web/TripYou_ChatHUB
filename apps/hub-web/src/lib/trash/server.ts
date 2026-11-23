/**
 * مساعدات خادم سلة المحذوفات (HUB-103) — تُستخدم في مسارات API فقط.
 * الفرض: المدير الأعلى وحده (caller.isSuper من serverAuth). لا تعتمد على
 * إخفاء الواجهة، ولا على can() وحده (لأنه يقبل أي صلاحية ممنوحة).
 */
import { NextResponse } from 'next/server';
import { getCaller, type Caller } from '../serverAuth';
import { isMissingRelationError, TRASH_NOT_APPLIED_ERROR } from './validation';

export async function requireSuper(req: Request): Promise<Caller | NextResponse> {
  const caller = await getCaller(req);
  if (!caller) return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  if (!caller.isSuper) {
    return NextResponse.json({ error: 'سلة المحذوفات متاحة للمدير الأعلى فقط' }, { status: 403 });
  }
  return caller;
}

/** خطأ موحّد عند غياب جداول السلة (المقترح لم يُطبَّق بعد) أو أي فشل قاعدة */
export function trashDbError(err: unknown, fallback: string): NextResponse {
  if (isMissingRelationError(err)) {
    return NextResponse.json({ error: TRASH_NOT_APPLIED_ERROR }, { status: 503 });
  }
  console.error('[trash]', (err as any)?.message);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
