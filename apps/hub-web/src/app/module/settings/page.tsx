import { redirect } from 'next/navigation';

/**
 * صفحة إعدادات الشركة القديمة — تقاعدت في المرحلة 11.
 * مركز الإعدادات الموحّد /settings هو سطح الإعدادات الوحيد الآن،
 * وقسم «عام» فيه يدير هوية الشركة والشعار عبر lib/hubDb نفسها،
 * فلا تبقى صفحتا إعدادات. أي رابط قديم إلى هنا يُحوَّل تلقائياً.
 */
export default function LegacyCompanySettingsPage() {
  redirect('/settings');
}
