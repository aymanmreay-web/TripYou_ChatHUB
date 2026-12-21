/**
 * P10: طابور إرسال ذاكري عند انقطاع الشبكة (سلوك المرجع v8).
 *
 * الفكرة: جسم طلب الإرسال يُبنى مرة واحدة (بتوقيعه المحسوم) ثم يُحاوَل؛
 * فشل الشبكة (fetch يرمي — لا ردّ من الخادم أصلاً) يضع الرسالة في الطابور
 * بحالة queued وتُغسل تلقائياً عند عودة الاتصال بنفس الجسم حرفياً. ردّ
 * خادمي بالرفض ليس انقطاعاً: فشل نهائي failed ولا يدخل الطابور أبداً.
 * مسار الإرسال الناجح لا يمرّ من هنا بأي تغيير.
 */

export interface PendingTextSend {
  /** معرّف الرسالة المتفائلة في قائمة الرسائل */
  id: string;
  url: string;
  body: Record<string, any>;
}

export type SendAttemptResult =
  | { kind: 'ok'; waId?: string }
  | { kind: 'rejected'; status: number; error?: string }
  | { kind: 'offline' };

type FetchFn = (url: string, init: Record<string, any>) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}>;

/** محاولة إرسال واحدة مصنّفة: نجاح / رفض خادمي نهائي / انقطاع شبكة */
export async function attemptTextSend(
  fetchFn: FetchFn,
  url: string,
  body: Record<string, any>
): Promise<SendAttemptResult> {
  let res: Awaited<ReturnType<FetchFn>>;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { kind: 'offline' };
  }
  if (res.ok) {
    // ردّ المسار هو ردّ Evolution نفسه وفيه key.id الحقيقي — يُختم على
    // الفقاعة المتفائلة (msg_key_id) فتُطابَق هويتها عند الجلب التالي
    // بدل بقائها شبحاً بجانب نسختها الحقيقية (ازدواج 2026-12-01 20:03).
    const data = await res.json().catch(() => null);
    const waId = typeof data?.key?.id === 'string' && data.key.id ? data.key.id : undefined;
    return { kind: 'ok', waId };
  }
  const errData = await res.json().catch(() => ({}));
  return { kind: 'rejected', status: res.status, error: errData?.error };
}

/** طابور ذاكري بسيط — يموت بموت الجلسة كما يقتضي «ذاكري» */
export class MemorySendQueue {
  private items: PendingTextSend[] = [];

  add(item: PendingTextSend): void {
    if (!this.items.some((i) => i.id === item.id)) this.items.push(item);
  }

  remove(id: string): void {
    this.items = this.items.filter((i) => i.id !== id);
  }

  list(): PendingTextSend[] {
    return [...this.items];
  }

  get size(): number {
    return this.items.length;
  }
}
