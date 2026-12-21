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

/**
 * توقيع الوسائط (أمر المالك 2026-12-01 21:40): التوقيع لا يقتصر على
 * النص — يركب في تعليق الوسائط بنفس سياسة النص (تركيب الخادم أولاً،
 * بما فيه بوابة المجموعات ومفاتيح المدير): تعليق مكتوب ⇒ يُلحق به
 * التوقيع؛ بلا تعليق ⇒ التوقيع نفسه يصبح التعليق. الصوت لا يحمل
 * تعليقاً في واتساب — يُمرَّر التوقيع في حقل signature فيخزّنه الخادم
 * مع الرسالة ويظهر في الفقاعة.
 */
export async function composeMediaCaption(args: {
  caption: string;
  line: string;
  staffId?: string | null;
  legacySignature: string;
  isGroup?: boolean;
  staffOptOut?: boolean;
  fetchFn?: FetchFn;
}): Promise<{ caption: string; signature?: string }> {
  const cap = (args.caption || '').trim();
  const resolved = await resolveSendText({
    text: cap,
    line: args.line,
    staffId: args.staffId,
    legacySignature: args.legacySignature,
    isGroup: args.isGroup,
    staffOptOut: args.staffOptOut,
    fetchFn: args.fetchFn,
  });
  if (cap) {
    return { caption: resolved.textToSend, signature: resolved.localSignature };
  }
  const sig = (resolved.localSignature || args.legacySignature || '').trim();
  return { caption: sig, signature: sig || undefined };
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
  /**
   * محادثة مجموعة؟ بوابتها سياسة المدير (P14): تُمرَّر للخادم وهو
   * الحاكم — افتراضياً مُطفأة فيبقى حظر P1، والتراجع المحلي للمجموعات
   * بلا توقيع دائماً (buildSignature يعيد '' لها) فلا يتسلل توقيع
   * لمجموعة عبر أي مسار تراجع.
   */
  isGroup?: boolean;
  /** مفتاح التوقيع عند الموظف مُطفأ — يحكم المسارين المحلي والخادمي معاً */
  staffOptOut?: boolean;
  fetchFn?: FetchFn;
}): Promise<SendTextResolution> {
  // إطفاء الموظف من المؤلّف: النص الخام حرفياً — لا تركيب محلي ولا
  // خادمي، ولا يُستدعى مسار التركيب أصلاً (سلوك ما قبل P14 حرفياً).
  // المجموعات لم تعد تُحسم هنا (كانت قاعدة P1 المطلقة): تُستدعى
  // التركيبة الخادمية بـ is_group، وقرار policy.inGroups عند الخادم.
  if (args.staffOptOut) {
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
        // P14: بوابة المجموعات عند الخادم (policy.inGroups)
        is_group: args.isGroup === true,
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
