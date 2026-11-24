/**
 * R-0 — نمط الكتابة المحروسة لجداول المقترحات (نفس فلسفة ATT-1/CSAT-1):
 * كود الكتّاب يهبط قبل SQL المقترح (Q-025)، فتتحلل الكتابة برشاقة —
 * عند غياب الجدول/العمود (42P01/42703) تُكتم الكتابة لبقية عمر العملية
 * مع تحذير واحد واضح، وأي خطأ آخر يُسجَّل بصوت عالٍ. لا تُفشل العملية
 * الأصلية أبداً ولا تبتلع خطأ بصمت.
 */

export type QueryFn = <T = any>(sql: string, params?: any[]) => Promise<T[]>;

/** هل الخطأ هو «جدول/عمود غير موجود»؟ (نفس فحص lib/attendance/server.ts) */
export function isMissingRelationError(err: any): boolean {
  const code = err?.code;
  if (code === '42P01' || code === '42703') return true;
  const msg = String(err?.message || '');
  return /does not exist/i.test(msg) && /(relation|column|table)/i.test(msg);
}

export class ProposalLatch {
  private off = false;

  constructor(private label: string) {}

  /** نفّذ كتابة مقترح محروسة — لا ترمِ أبداً */
  async run(fn: () => Promise<void>): Promise<void> {
    if (this.off) return;
    try {
      await fn();
    } catch (e: any) {
      if (isMissingRelationError(e)) {
        this.off = true;
        console.warn(
          `[${this.label}] جدول/عمود المقترح غير مطبّق بعد — تُخطّى الكتابة حتى تطبيق SQL المقترح (Q-025)`
        );
      } else {
        console.error(`[${this.label}]`, e?.message);
      }
    }
  }

  /** لأغراض الاختبار/التشخيص فقط */
  get isOff(): boolean {
    return this.off;
  }
}
