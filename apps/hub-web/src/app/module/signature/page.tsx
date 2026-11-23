import { redirect } from 'next/navigation';

/**
 * صفحة «إدارة التواقيع» القديمة — تقاعدت في WP-IA-1.
 * سياسة التواقيع (SignaturePolicyPanel نفسها) تُعرَض الآن داخل قسم
 * «التواقيع» في مركز الإعدادات الموحّد /settings، فلا تبقى نسختان.
 * أي رابط قديم إلى هنا يُحوَّل تلقائياً إلى القسم.
 */
export default function LegacySignaturePage() {
  redirect('/settings?section=signatures');
}
