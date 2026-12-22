/**
 * @task مساعد وسم الرسائل المحذوفة للجميع وحفظ حالتها عبر الجلب والتحديث (الحزمة 3/4)
 */
import type { ChatMessage } from '../../types';

export async function markDbRevokedRecords(chatId: string, data: any): Promise<void> {
  try {
    const { q } = await import('../pg');
    const rows = await q<{ wa_message_id: string }>(
      `select wa_message_id from hub.messages where chat_jid = $1 and is_revoked = true`,
      [chatId]
    );
    if (!rows.length) return;
    const revSet = new Set(rows.map((r) => r.wa_message_id));
    const recs = Array.isArray(data?.messages?.records) ? data.messages.records : Array.isArray(data) ? data : null;
    if (!recs) return;
    for (const rec of recs) {
      if (rec?.key?.id && revSet.has(rec.key.id)) rec.is_revoked = true;
    }
  } catch { /* غير حرج */ }
}

export function preserveRevokedOnReconcile(prev: ChatMessage[], mapped: ChatMessage[]): ChatMessage[] {
  const keys = new Set(
    prev.filter((m) => m.is_deleted && m.deleted_kind === 'for_everyone').flatMap((m) => [m.id, m.msg_key_id].filter(Boolean) as string[])
  );
  if (!keys.size) return mapped;
  return mapped.map((m) =>
    (keys.has(m.id) || (m.msg_key_id && keys.has(m.msg_key_id))) && (!m.body || m.body === '(رسالة)')
      ? { ...m, is_deleted: true, deleted_kind: 'for_everyone' as const, body: '', media_url: undefined }
      : m
  );
}
