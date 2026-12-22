/**
 * @task حفظ حالة الرسائل المحذوفة للجميع عبر الجلب والتحديث (عميل وخادم)
 */
import type { ChatMessage } from '../../types';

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
