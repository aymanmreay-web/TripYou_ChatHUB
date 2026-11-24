import { q } from '../pg';

/**
 * WP8 (G28) — تثبيت المحادثات وأرشفتها لكل موظف.
 *
 * البيانات في جدولين حقيقيين: hub.conversation_pins و hub.conversation_archives
 * (هجرة 0015، مقترح Q-027). التثبيت خاص بكل موظف وحدّه 10 يُفرض بمشغّل في
 * قاعدة البيانات (ERRCODE P0010) — الفحص المسبق هنا للرسالة الودودة فقط،
 * والمشغّل هو الحاجز الحقيقي ضد أي سباق. الأرشفة خاصة بكل موظف، وتخرج
 * المحادثة من أرشيف مسندِها تلقائياً بمشغّل قاعدة عند وصول رسالة عميل جديدة.
 */

export const PIN_LIMIT = 10;
export const PIN_LIMIT_ERRCODE = 'P0010';
export const PIN_LIMIT_MESSAGE =
  'وصلت إلى الحد الأقصى للتثبيت (10 محادثات). أزل تثبيت إحدى المحادثات أولاً.';

/** هل هذا الخطأ هو رفض مشغّل حدّ التثبيت في القاعدة؟ */
export function isPinLimitError(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  if (!e) return false;
  return e.code === PIN_LIMIT_ERRCODE || String(e.message ?? '').includes('PIN_LIMIT_EXCEEDED');
}

export interface ChatInstanceInput {
  chatJid: string;
  instance: string;
  title?: string;
}

export function validateChatInstanceInput(
  body: any
): { ok: true; value: ChatInstanceInput } | { ok: false; error: string } {
  const chatJid = typeof body?.chat_jid === 'string' ? body.chat_jid.trim() : '';
  const instance = typeof body?.instance === 'string' ? body.instance.trim() : '';
  if (!chatJid || !instance) {
    return { ok: false, error: 'chat_jid و instance مطلوبان' };
  }
  return {
    ok: true,
    value: {
      chatJid,
      instance,
      title: typeof body?.title === 'string' ? body.title : undefined,
    },
  };
}

/**
 * ضمان وجود صف المحادثة وإعادة معرّفه — بنفس شكل ensureConversation في
 * مسار المحادثات (محادثة ظاهرة في قائمة الموظف قد لا تملك صفاً بعد).
 */
export async function resolveConversationId(
  chatJid: string,
  instance: string,
  title?: string
): Promise<string | null> {
  const rows = await q<{ id: string }>(
    `with line as (
       select id from hub.lines where instance_name = $2 limit 1
     ), ins as (
       insert into hub.conversations (chat_jid, line_id, title, is_group)
       select $1, line.id, coalesce($3, split_part($1, '@', 1)), $1 like '%@g.us'
       from line
       on conflict (chat_jid, line_id) do nothing
       returning id
     )
     select id from ins
     union all
     select c.id from hub.conversations c
     join hub.lines l on l.id = c.line_id
     where c.chat_jid = $1 and l.instance_name = $2
     limit 1`,
    [chatJid, instance, title || null]
  );
  return rows[0]?.id ?? null;
}

/** معرّف محادثة قائمة فقط (لعمليات الإزالة — لا إنشاء صفوف). */
export async function findConversationId(
  chatJid: string,
  instance: string
): Promise<string | null> {
  const rows = await q<{ id: string }>(
    `select id from hub.conversations
      where chat_jid = $1
        and line_id = (select id from hub.lines where instance_name = $2 limit 1)
      limit 1`,
    [chatJid, instance]
  );
  return rows[0]?.id ?? null;
}
