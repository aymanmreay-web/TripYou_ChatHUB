/**
 * R-0 / G-1 — أحداث انتقال حالة الرسالة (delivered/read/...).
 *
 * قبل R-0: ويب هوك `messages.update` يحدّث `hub.messages.status` لحظياً
 * بلا أي طابع زمني للانتقال وبـcatch فارغ يبتلع الأخطاء — فزمن-حتى-التسليم/
 * القراءة غير قابل للحساب، والتحديثات الضائعة لا تُرى.
 *
 * ما يفعله هذا الكاتب (محروساً بـProposalLatch حتى تطبيق مقترح Q-025):
 *  1. صف في `hub.message_status_events` لكل انتقال يُعالج.
 *  2. اختصارا `delivered_at/read_at` على `hub.messages` (أول وصول فقط).
 * التاريخ قبل يوم تطبيق الـSQL مفقود نهائياً — الأزمنة صادقة من التفعيل فقط.
 */
import { ProposalLatch, type QueryFn } from './guarded';

/** الحالة → عمود الاختصار على hub.messages (null = لا اختصار لها) */
export const STATUS_SHORTCUT_COLUMN: Record<string, 'delivered_at' | 'read_at'> = {
  delivered: 'delivered_at',
  read: 'read_at',
};

export function shortcutColumnForStatus(status: string): 'delivered_at' | 'read_at' | null {
  return STATUS_SHORTCUT_COLUMN[status] ?? null;
}

const eventsLatch = new ProposalLatch('message-status-events');
const shortcutLatch = new ProposalLatch('message-status-shortcut');

export interface MessageStatusEventInput {
  waMessageId: string;
  chatJid: string;
  status: string;
}

/**
 * تسجيل انتقال حالة رسالة — لا يرمي أبداً، ولا يمسّ منطق تحديث الحالة
 * القائم في الويب هوك (يبقى هو صاحب `hub.messages.status` الوحيد).
 */
export async function recordMessageStatusEvent(
  query: QueryFn,
  input: MessageStatusEventInput
): Promise<void> {
  const { waMessageId, chatJid, status } = input;
  if (!waMessageId || !status) return;

  await eventsLatch.run(async () => {
    await query(
      `insert into hub.message_status_events (message_id, wa_message_id, chat_jid, status)
       values (
         (select id from hub.messages
           where wa_message_id = $1 and chat_jid = $2
           order by created_at desc limit 1),
         $1, $2, $3)`,
      [waMessageId, chatJid || '', status]
    );
  });

  const col = shortcutColumnForStatus(status);
  if (col) {
    await shortcutLatch.run(async () => {
      // اسم العمود من خريطة ثابتة أعلاه فقط — لا إدخال خارجي
      await query(
        `update hub.messages set ${col} = coalesce(${col}, now())
          where wa_message_id = $1 and chat_jid = $2 and direction = 'out'`,
        [waMessageId, chatJid || '']
      );
    });
  }
}
