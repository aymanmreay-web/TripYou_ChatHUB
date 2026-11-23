import { NextRequest, NextResponse } from 'next/server';

import { requirePermission } from '../../../lib/serverAuth';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/access-requests — مُتقاعد (ASSIGN-FIX، تدقيق الإسناد §9 إصلاح 7).
 *
 * هذا المسار كان ينشئ إشعارات فقط دون أي صف طلب — إشعارات «غير قابلة
 * للقرار» لا يستطيع أحد اعتمادها أو رفضها. الطلبات الحقيقية تمر الآن عبر
 * نظام الطلبات الموحد POST /api/permission-requests (action=request)،
 * وواجهة الصندوق رُحّلت إليه. يُبقى المسار كقشرة 410 (بعد بوابة الصلاحية
 * نفسها كما كان) حتى لا يفشل أي عميل قديم بصمت، ولا يكتب شيئاً في أي جدول.
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.request_access');
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(
    {
      error:
        'هذا المسار متقاعد — تُرفع طلبات الوصول والإسناد عبر نظام الطلبات الموحد (/api/permission-requests) لتكون قابلة للقرار والتنفيذ',
    },
    { status: 410 }
  );
}
