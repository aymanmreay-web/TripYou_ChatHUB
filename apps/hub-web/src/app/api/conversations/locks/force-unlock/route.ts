import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../../lib/serverAuth';
import {
  findConversationId,
  validateChatInstanceInput,
} from '../../../../../lib/inbox/pinsArchives';
import { forceUnlockConversation } from '../../../../../lib/inbox/locks';
import {
  LOCK_ADMIN_OVERRIDE_ACTION,
  MSG_FORCE_UNLOCK_SUPER_ONLY,
  adminOverrideAuditDetail,
  forceUnlockGate,
} from '../../../../../lib/inbox/lockOverride';

export const dynamic = 'force-dynamic';

/**
 * P12 — فتح قسري لقفل محادثة بصلاحية المدير الأعلى فقط (قرار المالك
 * 2026-12-01): يزيل قفل المحادثة المطلوبة بعينها أياً كان من قفلها،
 * بلا رمز صاحب القفل وبلا أي مساس بـhub.staff_lock_pins. البوابة
 * خادمية صلبة: requireStaff ثم isSuper — أي دور آخر يُرفض 403 هنا
 * لا في الواجهة. كل تجاوز يُدقَّق بحدث مميِّز lock.admin_override
 * لكل صاحب قفل أصلي (الفاعل = المدير الأعلى في actor_id).
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (forceUnlockGate(auth.isSuper) !== 'allowed') {
    return NextResponse.json({ error: MSG_FORCE_UNLOCK_SUPER_ONLY }, { status: 403 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (!convId) {
      return NextResponse.json({ error: 'لم يُعثر على هذه المحادثة' }, { status: 404 });
    }
    const owners = await forceUnlockConversation(convId);
    if (owners.length === 0) {
      return NextResponse.json({ error: 'هذه المحادثة غير مقفلة' }, { status: 409 });
    }
    for (const owner of owners) {
      await writeAudit(auth.staffId, LOCK_ADMIN_OVERRIDE_ACTION, 'conversation', convId,
        adminOverrideAuditDetail({
          chatJid: valid.value.chatJid,
          instance: valid.value.instance,
          lockedByStaffId: owner.staff_id,
          lockedByName: owner.full_name,
          lockedAt: owner.locked_at,
        })
      );
    }
    return NextResponse.json({
      success: true,
      cleared_locks: owners.length,
      lockers: owners.map((o) => o.full_name || o.staff_id),
    });
  } catch (err: any) {
    console.error('[conversation locks force-unlock POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر فتح قفل المحادثة' }, { status: 500 });
  }
}
