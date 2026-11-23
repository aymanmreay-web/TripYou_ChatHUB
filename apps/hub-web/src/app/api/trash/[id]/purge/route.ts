import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomBytes } from 'node:crypto';
import { q } from '../../../../../lib/pg';
import { writeAudit } from '../../../../../lib/serverAuth';
import { requireSuper, trashDbError } from '../../../../../lib/trash/server';
import { isUuid } from '../../../../../lib/trash/validation';
import { canPurgeState } from '../../../../../lib/trash/restore';
import { tokenExpiry, validatePurgeConfirmation, type PurgeTokenRecord } from '../../../../../lib/trash/confirm';

export const dynamic = 'force-dynamic';

/**
 * POST /api/trash/:id/purge — الحذف النهائي على خطوتين (HUB-103، القسم 16-هـ).
 * للمدير الأعلى فقط.
 * الخطوة 1 {step:'request'}: إصدار رمز تأكيد عشوائي (تُخزَّن بصمته فقط في
 *   hub.app_settings بالمفتاح trash_purge:<id>، صلاحية 10 دقائق) + تدقيق.
 * الخطوة 2 {step:'execute', token, typed:'حذف'}: التحقق الكامل ثم التنفيذ.
 *
 * نطاق التنفيذ هنا: انتقال سجل السلة إلى purged + إزالة صفوف الإخفاء + أثر
 * تدقيقي (tombstone) لا يُحذف. لا يحذف هذا المسار صفوف hub.messages إطلاقاً:
 * التطهير الفعلي للصفوف الأساسية وملفات التخزين خطوة المنسق بعد تطبيق
 * مقترح HUB-103 على القاعدة (انظر HANDOFF).
 */
const tokenKey = (id: string) => `trash_purge:${id}`;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

async function loadItem(id: string) {
  const rows = await q<any>(`select * from hub.trash_registry where id = $1`, [id]);
  return rows[0] || null;
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireSuper(req);
  if (auth instanceof NextResponse) return auth;
  if (!isUuid(params.id)) return NextResponse.json({ error: 'معرّف العنصر غير صالح' }, { status: 400 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }

  try {
    const item = await loadItem(params.id);
    if (!item) return NextResponse.json({ error: 'العنصر غير موجود في سلة المحذوفات' }, { status: 404 });
    const stateCheck = canPurgeState(item);
    if (!stateCheck.ok) return NextResponse.json({ error: stateCheck.error }, { status: 409 });

    if (body?.step === 'request') {
      const token = randomBytes(24).toString('hex');
      const record: PurgeTokenRecord = {
        token_hash: hashToken(token),
        item_id: params.id,
        staff_id: auth.staffId,
        expires_at: tokenExpiry().toISOString(),
      };
      await q(
        `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
         on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
        [tokenKey(params.id), JSON.stringify(record)]
      );
      await writeAudit(auth.staffId, 'trash.purge_request', item.entity_type, item.entity_id, {
        registry_id: item.id,
        title_snapshot: item.title_snapshot,
      });
      return NextResponse.json({ data: { token, expires_at: record.expires_at } });
    }

    if (body?.step === 'execute') {
      const stored = await q<{ value: any }>(
        `select value from hub.app_settings where key = $1`,
        [tokenKey(params.id)]
      );
      const record = (stored[0]?.value as PurgeTokenRecord) || null;
      const check = validatePurgeConfirmation({
        typed: body.typed,
        tokenHash: typeof body.token === 'string' ? hashToken(body.token) : null,
        record,
        itemId: params.id,
        staffId: auth.staffId,
      });
      if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

      if (item.entity_type === 'conversation' && item.chat_jid) {
        await q(`delete from hub.trash_chat_hidden where chat_jid = $1`, [item.chat_jid]);
      }
      if (item.entity_type === 'message') {
        await q(`delete from hub.trash_message_hidden where message_id = $1`, [item.entity_id]);
      }
      const updated = await q<any>(
        `update hub.trash_registry
            set state = 'purged', purged_by = $2, purged_at = now()
          where id = $1 and state = 'trashed'
          returning *`,
        [params.id, auth.staffId]
      );
      if (!updated[0]) {
        return NextResponse.json({ error: 'تغيّرت حالة العنصر أثناء الحذف — حدّث القائمة وحاول مجدداً' }, { status: 409 });
      }
      // الرمز يُستخدم مرة واحدة
      await q(`delete from hub.app_settings where key = $1`, [tokenKey(params.id)]).catch(() => {});
      await writeAudit(auth.staffId, 'trash.purge', item.entity_type, item.entity_id, {
        registry_id: item.id,
        title_snapshot: item.title_snapshot,
        summary: item.summary ?? null,
        deleted_by: item.deleted_by,
        deleted_at: item.deleted_at,
        note: 'tombstone — أثر دائم بعد التطهير (16-هـ)',
      });
      return NextResponse.json({ data: updated[0] });
    }

    return NextResponse.json({ error: 'خطوة غير صالحة — استخدم request ثم execute' }, { status: 400 });
  } catch (err: any) {
    return trashDbError(err, 'تعذر تنفيذ الحذف النهائي');
  }
}
