import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { evoFetch } from '../../../../lib/evolution';
import {
  normalizeWaLabels,
  buildLabelAssociations,
} from '../../../../lib/tags/whatsapp';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * تسميات WhatsApp Business (FIX-TAGS)
 *
 * GET /api/tags/whatsapp
 *   → التسميات المزامنة المخزّنة (hub_tags حيث kind='whatsapp') مع عدد
 *     المحادثات المرتبطة فعلياً من hub.conversation_tags — أرقام حقيقية
 *     من القاعدة، لا قيماً وهمية.
 *
 * POST /api/tags/whatsapp/sync   (tags.manage)
 *   لكل خط: يجلب التسميات من Evolution (/label/findLabels) ويخزّنها في
 *   hub_tags (kind='whatsapp', whatsapp_label_id)، ثم يجلب المحادثات
 *   (/chat/findChats) ويعيد بناء ارتباطات التسميات بمحادثات ذلك الخط من
 *   حقل labels الذي تعيده Evolution — هكذا تظهر التسمية على محادثاتها
 *   في صندوق الوارد عبر نظام وسوم المحادثات القائم.
 *   الارتباطات تُبنى فقط مما تكشفه Evolution وقت المزامنة؛ المحادثات التي
 *   لا يعيدها findChats لا يمكن ربطها بأثر رجعي (يُذكر في الحزمة).
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q<any>(
      `select t.id, t.key, t.name_ar, t.color, t.whatsapp_label_id, t.is_active,
              count(ct.conversation_id)::int as chats_count
       from hub.hub_tags t
       left join hub.conversation_tags ct on ct.tag_id = t.id
       where t.kind = 'whatsapp'
       group by t.id
       order by t.sort_order asc, t.name_ar asc`
    );
    return NextResponse.json({
      labels: rows.map((r) => ({
        id: r.id,
        key: r.key,
        name_ar: r.name_ar,
        color: r.color,
        whatsapp_label_id: r.whatsapp_label_id,
        is_active: r.is_active !== false,
        chats_count: r.chats_count || 0,
      })),
    });
  } catch (err: any) {
    console.error('[GET /api/tags/whatsapp]', err.message);
    return NextResponse.json({ error: err.message, labels: [] }, { status: 500 });
  }
}

interface LineSyncResult {
  instance: string;
  labels: number;
  associations: number;
  error?: string;
  /** TAGS-V3: تنبيه جزئي — التسميات حُفظت لكن خطوة الارتباطات تعثّرت */
  warning?: string;
}

async function syncLine(instance: string): Promise<LineSyncResult> {
  const result: LineSyncResult = { instance, labels: 0, associations: 0 };

  // 1) التسميات من Evolution
  const labelsPayload = await evoFetch(`/label/findLabels/${encodeURIComponent(instance)}`);
  const labels = normalizeWaLabels(labelsPayload);
  result.labels = labels.length;

  // 2) تخزين/تحديث التسميات في hub_tags — المفتاح يتضمّن اسم الخط لأن
  //    معرّفات تسميات واتساب فريدة لكل حساب (خط) فقط.
  const tagIdByLabelId = new Map<string, string>();
  for (const label of labels) {
    const key = `wa_${instance}_${label.id}`.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 120);
    const rows = await q<{ id: string }>(
      `insert into hub.hub_tags (key, name_ar, color, kind, whatsapp_label_id, scope, sort_order)
       values ($1, $2, $3, 'whatsapp', $4, 'conversation', 0)
       on conflict (key) do update
         set name_ar = excluded.name_ar,
             color = excluded.color,
             whatsapp_label_id = excluded.whatsapp_label_id,
             is_active = true
       returning id`,
      [key, label.name, label.color, label.id]
    );
    if (rows[0]) tagIdByLabelId.set(label.id, rows[0].id);
  }

  // 3) المحادثات وارتباطاتها — إعادة بناء كاملة لهذا الخط فقط.
  // TAGS-V3: تعثّر findChats (مهلة/حمولة ضخمة) كان يُسقِط الخط كله فتضيع
  // التسميات المحفوظة بنجاح في الخطوة 2 ويُبلَّغ «0 مزامنة · كل الخطوط
  // فاشلة». الآن: التسميات تبقى محفوظة، والتعثّر تنبيه جزئي فقط.
  let chatsPayload: any;
  try {
    chatsPayload = await evoFetch(`/chat/findChats/${encodeURIComponent(instance)}`, {
      method: 'POST',
      body: { where: {} },
    });
  } catch (err: any) {
    result.warning = `حُفظت التسميات لكن تعذّر جلب المحادثات لربطها: ${err?.message || 'خطأ Evolution'}`;
    return result;
  }
  const chats = Array.isArray(chatsPayload)
    ? chatsPayload
    : chatsPayload?.chats ?? chatsPayload?.response ?? chatsPayload?.data ?? [];

  const convRows = await q<{ id: string; chat_jid: string }>(
    `select id, chat_jid from hub.conversations where line_id = $1`,
    [instance]
  );
  const convByJid = new Map(convRows.map((r) => [r.chat_jid, r.id]));
  const associations = buildLabelAssociations(
    chats,
    new Set(tagIdByLabelId.keys()),
    convByJid
  );

  // مسح ارتباطات تسميات هذا الخط ثم إدخال الحالية (تسميات واتساب تُدار من
  // واتساب نفسه؛ المزامنة هي مصدر الحقيقة لها — وسومنا اليدوية لا تُمسّ)
  const waTagIds = Array.from(tagIdByLabelId.values());
  if (waTagIds.length > 0) {
    await q(
      `delete from hub.conversation_tags where tag_id = any($1::uuid[])`,
      [waTagIds]
    );
  }
  for (const a of associations) {
    const tagId = tagIdByLabelId.get(a.whatsapp_label_id);
    if (!tagId) continue;
    await q(
      `insert into hub.conversation_tags (conversation_id, tag_id)
       values ($1, $2)
       on conflict do nothing`,
      [a.conversation_id, tagId]
    );
    result.associations += 1;
  }
  return result;
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'tags.manage');
  if (auth instanceof NextResponse) return auth;
  try {
    const lines = await q<{ instance_name: string }>(
      `select instance_name from hub.lines where instance_name is not null order by created_at asc`
    );
    const results: LineSyncResult[] = [];
    for (const line of lines) {
      try {
        results.push(await syncLine(line.instance_name));
      } catch (err: any) {
        results.push({
          instance: line.instance_name,
          labels: 0,
          associations: 0,
          error: err?.message || 'فشل الاتصال بـ Evolution',
        });
      }
    }
    const totals = {
      labels: results.reduce((s, r) => s + r.labels, 0),
      associations: results.reduce((s, r) => s + r.associations, 0),
      lines_ok: results.filter((r) => !r.error).length,
      lines_failed: results.filter((r) => r.error).length,
    };
    // R-0: تدقيق مزامنة تسميات واتساب
    await writeAudit(auth.staffId, 'tags.whatsapp_sync', 'tag', 'whatsapp', { ...totals });
    return NextResponse.json({ results, totals });
  } catch (err: any) {
    console.error('[POST /api/tags/whatsapp/sync]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
