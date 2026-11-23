import { redirect } from 'next/navigation';

/**
 * صفحة «المظهر والتخصيص» القديمة — تقاعدت في WP-IA-1.
 * محتواها كاملاً (التبويبات السبعة) انتقل إلى قسم «المظهر والثيمات» داخل
 * مركز الإعدادات الموحّد /settings (components/settings/AppearancePanel)،
 * فلا تبقى نسختان. أي رابط قديم إلى هنا يُحوَّل تلقائياً إلى القسم.
 */
export default function LegacyAppearancePage() {
  redirect('/settings?section=appearance');
}
