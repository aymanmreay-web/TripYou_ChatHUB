/**
 * @task وسم الرسائل المحذوفة للجميع من قاعدة البيانات (خادم فقط)
 */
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
