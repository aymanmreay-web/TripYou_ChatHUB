/**
 * R-0 / G-6 — كاتب أحداث اتصال الخطوط في `hub.line_events`.
 *
 * الجدول صُمم في الهجرة 0002 لكنه لم يُطبَّق على القاعدة الحية أبداً
 * (تحقق حي 2026-11-24) — فكاتب الحملات القائم (lib/campaigns/server.ts
 * logLineEvent) يكتب في الفراغ محروساً، وتاريخ انقطاعات الخطوط غير مسجل.
 * مقترح Q-025 يعيد إنشاء الجدول بتعريف 0002 نفسه؛ حتى تطبيقه يتحلل هذا
 * الكاتب برشاقة (ProposalLatch) كسائر كتّاب R-0.
 *
 * المصدر: أحداث `connection.update` من ويب هوك Evolution — لم يكن لها
 * أي فرع معالجة قبل R-0. زمن تشغيل الخطوط قبل التفعيل غير قابل للاسترجاع.
 */
import { ProposalLatch, type QueryFn } from './guarded';

/** حالة اتصال Evolution → اسم حدث الخط (null = لا حدث يُسجل) */
export function evolutionConnectionEventName(state: unknown): string | null {
  if (typeof state !== 'string' || !state) return null;
  switch (state) {
    case 'open':
      return 'connected';
    case 'close':
      return 'disconnected';
    case 'connecting':
      return 'connecting';
    case 'refused':
      return 'connection_refused';
    default:
      return `connection_${state}`;
  }
}

const latch = new ProposalLatch('line-events');

/**
 * تسجيل حدث اتصال لخط (يُحلّ من اسم المثيل) — لا يرمي أبداً،
 * ولا يمسّ حالة الخط المخزّنة (لها مساراتها القائمة).
 */
export async function recordLineConnectionEvent(
  query: QueryFn,
  input: { instanceName: string; state: unknown; detail?: Record<string, unknown> | null }
): Promise<void> {
  const event = evolutionConnectionEventName(input.state);
  if (!event || !input.instanceName) return;
  await latch.run(async () => {
    const lines = await query<{ id: string }>(
      `select id from hub.lines where instance_name = $1 limit 1`,
      [input.instanceName]
    );
    const lineId = lines[0]?.id;
    if (!lineId) return;
    await query(`insert into hub.line_events (line_id, event, detail) values ($1, $2, $3::jsonb)`, [
      lineId,
      event,
      JSON.stringify({ instance: input.instanceName, state: String(input.state), ...(input.detail ?? {}) }),
    ]);
  });
}
