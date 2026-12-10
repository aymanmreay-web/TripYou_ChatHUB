import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { loadQuietHours } from '../../../../lib/campaigns/server';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * P8: قراءة سياسة ساعات الهدوء الموحّدة لأي موظف صندوق (inbox.view) —
 * لتغذية تحذير العميل وورقة التأكيد بالسياسة المخزّنة نفسها التي يفرضها
 * حارس الإرسال الخادمي. القراءة فقط: التعديل يبقى للمدير الأعلى وحده من
 * قسم «ساعات الهدوء» (/api/settings/quiet-hours). المصدر واحد:
 * loadQuietHours فوق hub.app_settings ‏'campaign_protection'.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadQuietHours(q) });
}
