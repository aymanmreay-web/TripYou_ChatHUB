/**
 * حسم نص الإرسال وتوقيعه — ربط HUB-102 في مسار إرسال الصندوق (المرحلة 9).
 *
 * القاعدة (قرار الخيار «أ» + مفتاح SIGNATURE_AUTO_COMPOSE):
 *   - يُستدعى أولاً مسار التركيب الخادمي POST /api/signatures/compose
 *     بـ signature_mode:'auto'. الخادم وحده يقرر: المفتاح مُطفأ (أو السياسة
 *     لا تنطبق) → applied:false، فيُتابَع بالسلوك القديم حرفياً
 *     (buildSignature المحلي) — توافق كامل، فلا يتغير أي نص مُرسَل.
 *   - applied:true → النص المُرسَل هو ناتج الخادم نفسه، والتوقيع يُمرَّر
 *     في حقل signature بجسم طلب الإرسال فيملأ الخادم عمود
 *     messages.signature القائم، ويظهر في الرسالة المحلية المتفائلة —
 *     فالمعاينة المحلية = المُرسَل = المخزّن (دالة تركيب واحدة).
 *   - أي فشل شبكي/خادمي في الاستدعاء → تراجع صامت للسلوك القديم؛
 *     التوقيع لا يعطّل الإرسال أبداً.
 */

export interface SendTextResolution {
  /** النص الكامل الذي يُرسل فعلياً إلى Evolution */
  textToSend: string;
  /** توقيع كائن الرسالة المحلي المتفائل (undefined = بلا توقيع) */
  localSignature?: string;
  /**
   * قيمة حقل signature في جسم طلب الإرسال الخادمي.
   * undefined تعني «لا تُرسل الحقل أصلاً» — السلوك القديم حرفياً عند إطفاء المفتاح.
   */
  storedSignature?: string;
  /** هل طُبّق تركيب الخادم (المفتاح مفعّل وانطبقت السياسة)؟ */
  applied: boolean;
}

type FetchFn = typeof fetch;

/** مهلة استدعاء التركيب — بعدها يُتابَع بالسلوك القديم حتى لا يتأخر الإرسال */
const COMPOSE_TIMEOUT_MS = 4000;

export async function resolveSendText(args: {
  /** نص الرسالة كما كتبه الموظف (دون أي توقيع) */
  text: string;
  /** مرجع خط الإرسال الفعّال */
  line: string;
  /** معرّف الموظف المُرسل (يُمرَّر للخادم عند التطبيق فقط) */
  staffId?: string | null;
  /** ناتج buildSignature المحلي الحالي: '' أو '\n\n…' — مسار التراجع الكامل */
  legacySignature: string;
  /** محادثة مجموعة؟ قاعدة المالك المطلقة: لا توقيع في المجموعات أبداً */
  isGroup?: boolean;
  /** مفتاح التوقيع عند الموظف مُطفأ — يحكم المسارين المحلي والخادمي معاً */
  staffOptOut?: boolean;
  fetchFn?: FetchFn;
}): Promise<SendTextResolution> {
  // المجموعات وإطفاء الموظف: النص الخام حرفياً — لا تركيب محلي ولا خادمي،
  // ولا يُستدعى مسار التركيب أصلاً. هذا هو الحسم الذي لا يتجاوزه أي مسار
  // تراجع (فشل الشبكة/المفتاح المُطفأ كانا يعيدان التوقيع إلى المجموعات).
  if (args.isGroup || args.staffOptOut) {
    return {
      textToSend: args.text,
      localSignature: undefined,
      storedSignature: undefined,
      applied: false,
    };
  }
  const legacy: SendTextResolution = {
    textToSend: `${args.text}${args.legacySignature}`,
    localSignature: args.legacySignature.trim() || undefined,
    storedSignature: undefined,
    applied: false,
  };

  const doFetch = args.fetchFn || fetch;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      timer = setTimeout(() => controller.abort(), COMPOSE_TIMEOUT_MS);
    }
    const res = await doFetch('/api/signatures/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signature_mode: 'auto',
        line: args.line,
        text: args.text,
      }),
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return legacy;
    const json: any = await res.json().catch(() => null);
    if (!json || json.applied !== true || typeof json.text !== 'string' || !json.text) {
      return legacy;
    }
    const signature =
      typeof json.signature === 'string' && json.signature ? json.signature : undefined;
    return {
      textToSend: json.text,
      localSignature: signature,
      storedSignature: signature,
      applied: true,
    };
  } catch {
    return legacy;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
