/**
 * رسائل أخطاء التواقيع النظيفة (SIG-FIX) — منطق نقي قابل للاختبار.
 *
 * القاعدة: نص خطأ قاعدة البيانات الخام (Postgres/PostgREST) لا يصل
 * إلى الواجهة أبداً — كما حدث في عطل «column roles.name_ar does not
 * exist» الذي ظهر للمستخدم حرفياً. كل سياق قراءة/كتابة في منظومة
 * التواقيع له رسالة عربية ثابتة واحدة، والخطأ الخام يُسجَّل في سجل
 * الخادم فقط (console.error) لتشخيصه دون تسريبه للعميل.
 */
export type SignatureErrorContext =
  | 'roles'
  | 'policy'
  | 'policySave'
  | 'prefs'
  | 'prefsSave'
  | 'perms'
  | 'permsSave'
  | 'settings'
  | 'settingsSave'
  | 'staff'
  | 'staffSave'
  | 'generic';

const MESSAGES: Record<SignatureErrorContext, string> = {
  roles: 'تعذّر قراءة الأدوار',
  policy: 'تعذّر قراءة سياسة التوقيع',
  policySave: 'تعذّر حفظ سياسة التوقيع',
  prefs: 'تعذّر قراءة تفضيلات التوقيع',
  prefsSave: 'تعذّر حفظ تفضيلات التوقيع',
  perms: 'تعذّر قراءة صلاحيات التوقيع',
  permsSave: 'تعذّر حفظ صلاحيات التوقيع',
  settings: 'تعذّر قراءة إعدادات التوقيع',
  settingsSave: 'تعذّر حفظ إعدادات التوقيع',
  staff: 'تعذّر قراءة بيانات الموظفين',
  staffSave: 'تعذّر حفظ تواقيع الموظفين',
  generic: 'حدث خطأ غير متوقع في منظومة التواقيع',
};

/** الرسالة العربية النظيفة لسياق ما — لا تتضمّن أي نص خام أبداً */
export function signatureErrorMessage(context: SignatureErrorContext): string {
  return MESSAGES[context];
}

/**
 * يسجّل الخطأ الخام في سجل الخادم ويرمي خطأً برسالة نظيفة.
 * يُستخدم في طبقة الخدمة (server.ts) حتى تكون كل الأخطاء التي تعبر
 * المسارات إلى العميل عربية نظيفة بلا استثناء.
 */
export function throwSignatureError(context: SignatureErrorContext, raw: unknown): never {
  console.error(`[signatures] ${context}:`, raw);
  throw new Error(MESSAGES[context]);
}
