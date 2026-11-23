import { redirect } from 'next/navigation';

/**
 * صفحة «الخطوط» القديمة — تقاعدت في WP-IA-1.
 * إدارة خطوط واتساب كاملة (حالة الجلسات، المسميات الداخلية، الحصص اليومية،
 * ربط QR) انتقلت إلى قسم «الخطوط والإرسال» داخل مركز الإعدادات الموحّد
 * /settings (components/settings/LinesPanel)، فلا تبقى نسختان.
 * أي رابط قديم إلى هنا يُحوَّل تلقائياً إلى القسم.
 */
export default function LegacyLinesPage() {
  redirect('/settings?section=lines');
}
