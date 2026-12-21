/**
 * WP9 (G27): تنفيذ الإجراءات الجماعية على المحادثات المحددة.
 *
 * الانضباط (نفس درس FIX-INBOX-2): التنفيذ مُجزّأ بدفعات متوازية صغيرة حتى
 * لا تنمو أي دفعة مع حجم التحديد (تحديد 926 محادثة = نفس شكل الشبكة)،
 * وكل فشل يُجمَع ويُعرَض في الملخص — لا بُكم ولا نجاح مدّعى. كل إجراء
 * يمرّ عبر المسارات القائمة نفسها التي يستخدمها الإجراء الفردي (تثبيت/
 * أرشفة WP8، PATCH المحادثات للإسناد/الحالة/القراءة، POST الوسوم،
 * POST المهام) فتبقى فحوص الصلاحيات الخادمية هي الحاكمة لكل عنصر.
 */

export interface BulkTarget {
  /** معرّف عنصر القائمة (قد يكون موحّداً unified__ للمجموعات) */
  id: string;
  chat_jid: string;
  /** اسم نسخة الخط (line_id في عناصر القائمة هو اسم النسخة) */
  instance: string;
  title: string;
  db_id?: string;
  is_group: boolean;
  is_pinned?: boolean;
  is_archived?: boolean;
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface BulkItemResult {
  target: BulkTarget;
  ok: boolean;
  error?: string;
}

export interface BulkOutcome {
  results: BulkItemResult[];
  okCount: number;
  failCount: number;
}

export const BULK_CHUNK_SIZE = 8;

/** تنفيذ fn على كل هدف بدفعات متوازية محدودة؛ الفشل يُجمَع ولا يوقف البقية. */
export async function runBulk(
  targets: BulkTarget[],
  fn: (t: BulkTarget) => Promise<void>,
  chunkSize: number = BULK_CHUNK_SIZE
): Promise<BulkOutcome> {
  const results: BulkItemResult[] = [];
  for (let i = 0; i < targets.length; i += chunkSize) {
    const chunk = targets.slice(i, i + chunkSize);
    const settled = await Promise.allSettled(chunk.map((t) => fn(t)));
    settled.forEach((s, idx) => {
      const target = chunk[idx];
      if (s.status === 'fulfilled') results.push({ target, ok: true });
      else
        results.push({
          target,
          ok: false,
          error: s.reason instanceof Error ? s.reason.message : 'فشل غير معروف',
        });
    });
  }
  const okCount = results.filter((r) => r.ok).length;
  return { results, okCount, failCount: results.length - okCount };
}

/** قراءة خطأ الخادم العربي أو رمي خطأ عام — لا رسائل خام غريبة للمستخدم. */
export async function ensureOk(res: Response, fallback: string): Promise<any> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.error === 'string' && data.error ? data.error : fallback);
  return data;
}

const jsonInit = (method: string, body: any): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/* ── تثبيت/أرشفة: مسارات WP8 نفسها (الحدّ 10 يفرضه مشغّل القاعدة) ── */

export function pinAction(fetchFn: FetchFn) {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations/pins',
      jsonInit('POST', { chat_jid: t.chat_jid, instance: t.instance, title: t.title })
    );
    await ensureOk(res, 'تعذّر تثبيت المحادثة');
  };
}

export function unpinAction(fetchFn: FetchFn) {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations/pins',
      jsonInit('DELETE', { chat_jid: t.chat_jid, instance: t.instance })
    );
    await ensureOk(res, 'تعذّر إزالة تثبيت المحادثة');
  };
}

export function archiveAction(fetchFn: FetchFn) {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations/archives',
      jsonInit('POST', { chat_jid: t.chat_jid, instance: t.instance, title: t.title })
    );
    await ensureOk(res, 'تعذّر أرشفة المحادثة');
  };
}

export function unarchiveAction(fetchFn: FetchFn) {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations/archives',
      jsonInit('DELETE', { chat_jid: t.chat_jid, instance: t.instance })
    );
    await ensureOk(res, 'تعذّر إخراج المحادثة من الأرشيف');
  };
}

/* ── LOCK-DB: القفل الجماعي عبر مسار القفل الخادمي الفردي نفسه ── */

export function lockAction(fetchFn: FetchFn) {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations/locks',
      jsonInit('POST', { chat_jid: t.chat_jid, instance: t.instance, title: t.title })
    );
    await ensureOk(res, 'تعذّر قفل المحادثة');
  };
}

/* ── إسناد/حالة/قراءة: PATCH المحادثات القائم بفحوصه لكل حقل ── */

export function patchAction(fetchFn: FetchFn, patch: Record<string, any>) {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations',
      jsonInit('PATCH', { chat_jid: t.chat_jid, instance: t.instance, ...patch })
    );
    await ensureOk(res, 'تعذّر تطبيق التعديل');
  };
}

/* ── وسوم: POST المحادثات القائم (all_lines كما في التدفق الفردي) ── */

export function tagAction(fetchFn: FetchFn, tagId: string, action: 'add' | 'remove') {
  return async (t: BulkTarget) => {
    const res = await fetchFn(
      '/api/conversations',
      jsonInit('POST', { chat_jid: t.chat_jid, instance: t.instance, tag_id: tagId, action, all_lines: true })
    );
    await ensureOk(res, 'تعذّر تطبيق الوسم');
  };
}

/* ── مهمة من المحادثة: POST المهام القائم (تحتاج معرّف القاعدة الحقيقي) ── */

export function taskAction(fetchFn: FetchFn, titleFor: (t: BulkTarget) => string) {
  return async (t: BulkTarget) => {
    if (!t.db_id) throw new Error('لم يصل معرّف المحادثة من القاعدة بعد — أعد المحاولة بعد اكتمال التحميل');
    const res = await fetchFn(
      '/api/tasks',
      jsonInit('POST', { title: titleFor(t), conversation_id: t.db_id })
    );
    await ensureOk(res, 'تعذّر إنشاء المهمة');
  };
}

/* ── النقل إلى السلة: طلب واحد بكل العناصر (الخادم للمدير الأعلى فقط) ── */

export async function trashConversations(
  fetchFn: FetchFn,
  targets: BulkTarget[]
): Promise<BulkOutcome> {
  const res = await fetchFn(
    '/api/conversations/trash',
    jsonInit('POST', {
      items: targets.map((t) => ({ chat_jid: t.chat_jid, instance: t.instance, title: t.title })),
    })
  );
  const data = await ensureOk(res, 'تعذّر نقل المحادثات إلى السلة');
  const byKey = new Map<string, { ok: boolean; error?: string }>();
  for (const r of Array.isArray(data?.results) ? data.results : []) {
    byKey.set(`${r.chat_jid}|${r.instance}`, { ok: !!r.ok, error: r.error });
  }
  const results = targets.map((t) => {
    const r = byKey.get(`${t.chat_jid}|${t.instance}`);
    return r
      ? { target: t, ok: r.ok, error: r.error }
      : { target: t, ok: false, error: 'لا نتيجة من الخادم' };
  });
  const okCount = results.filter((r) => r.ok).length;
  return { results, okCount, failCount: results.length - okCount };
}

/* ── مسح محتوى المحادثات (بند 7): نفس مسار المسح الفردي لكل هدف ── */

export function clearConversations(fetchFn: FetchFn, targets: BulkTarget[]): Promise<BulkOutcome> {
  return runBulk(targets, async (t) => {
    const res = await fetchFn(
      '/api/conversations/clear',
      jsonInit('POST', { chat_jid: t.chat_jid, instance: t.instance })
    );
    await ensureOk(res, 'تعذّر مسح المحادثة');
  });
}

/* ── مساعدات التحديد النقية ── */

export function toggleSelected(selected: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** أهداف التحديد من عناصر القائمة المرئية حالياً (بترتيب القائمة) */
export function targetsOf<T extends BulkTarget>(items: T[], selected: ReadonlySet<string>): T[] {
  return items.filter((c) => selected.has(c.id));
}
