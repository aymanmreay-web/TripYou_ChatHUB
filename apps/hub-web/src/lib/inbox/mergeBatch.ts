/**
 * جلب دفعات دمج القاعدة لقائمة المحادثات — FIX-INBOX-2 (البند ٤ من تشخيص
 * 2026-11-24): الطلب الواحد بكل المعرّفات كان يتجاوز حدّ ترويسات Node
 * (16KB) عند ~926 محادثة فيفشل كلياً وبصمت، فلا تصل أي حالة/إسناد/وصول
 * إلى الواجهة. هنا تُجزّأ المعرّفات إلى دفعات صغيرة (≤100 لكل طلب)،
 * وتُجمَع نتائج الدفعات الناجحة، ويُبلَّغ عدد الدفعات الفاشلة للمستهلك
 * ليُعلن الفشل للمستخدم بدل ابتلاعه.
 */

export interface DbConversationBatchItem {
  chat_jid: string;
  /** اسم نسخة Evolution لصف القاعدة هذا (l.instance_name) */
  instance_name?: string;
  /** معرّف صف hub.conversations الحقيقي (UUID) — لربط بطاقة المهام */
  db_id?: string;
  status?: string;
  assigned_staff_name?: string;
  assigned_staff_id?: string;
  access_level?: string;
  access_via?: string;
  access_keep_options?: boolean;
  resolved_title?: string | null;
  /** WP9: المحادثة في سلة المحذوفات (trash_registry بحالة trashed) — تُخفى من القائمة كلها حتى تُستعاد */
  trashed?: boolean;
  avatar_url?: string | null;
  tags?: { id: string; name: string; color: string }[];
}

export interface ConversationsBatchResult {
  items: DbConversationBatchItem[];
  /** عدد الدفعات التي فشلت (ردّ غير ناجح أو استثناء شبكة) */
  failedChunks: number;
  totalChunks: number;
}

/** حجم الدفعة الواحدة — يبقي سطر الطلب بعيداً جداً عن حدّ الترويسات */
export const MERGE_CHUNK_SIZE = 100;

type FetchFn = (url: string, init?: { cache: 'no-store' }) => Promise<{
  ok: boolean;
  json: () => Promise<any>;
}>;

/**
 * يطلب عناصر القاعدة لكل المعرّفات على دفعات. لا يرمي أبداً: الفشل
 * يُحصى في failedChunks وتُعاد عناصر الدفعات الناجحة وحدها.
 */
export async function fetchConversationsBatch(
  jids: string[],
  instances: string[],
  fetchFn: FetchFn = fetch as unknown as FetchFn
): Promise<ConversationsBatchResult> {
  const uniqueJids = Array.from(new Set(jids));
  const chunks: string[][] = [];
  for (let i = 0; i < uniqueJids.length; i += MERGE_CHUNK_SIZE) {
    chunks.push(uniqueJids.slice(i, i + MERGE_CHUNK_SIZE));
  }
  const items: DbConversationBatchItem[] = [];
  let failedChunks = 0;
  const instParam = encodeURIComponent(instances.join(','));
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const res = await fetchFn(
          `/api/conversations?jids=${encodeURIComponent(chunk.join(','))}&instances=${instParam}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          failedChunks++;
          return;
        }
        const data = await res.json();
        if (Array.isArray(data?.items)) items.push(...(data.items as DbConversationBatchItem[]));
      } catch {
        failedChunks++;
      }
    })
  );
  return { items, failedChunks, totalChunks: chunks.length };
}

/**
 * معرّف القاعدة الصحيح لعنصر قائمة: الصف المطابق لخطّ العنصر نفسه
 * (instance_name === line_id)، وعند غيابه أول صف بنفس المعرّف —
 * لأن نفس العميل قد يملك صفوفاً على خطوط عدة (محادثات موحّدة).
 */
export function pickDbId(
  items: DbConversationBatchItem[],
  chatJid: string,
  lineId?: string | null
): string | undefined {
  const rows = items.filter((x) => x.chat_jid === chatJid && x.db_id);
  if (rows.length === 0) return undefined;
  const exact = lineId ? rows.find((x) => x.instance_name === lineId) : undefined;
  return (exact || rows[0]).db_id;
}
