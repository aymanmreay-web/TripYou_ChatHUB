import { redirect } from 'next/navigation';

/**
 * إدارة الصناديق انتقلت إلى مركز الإعدادات (إعادة هيكلة إدارة الصناديق،
 * المرحلة 2 — قرار المالك: النقر على «إدارة الصناديق» يفتح قسم الصناديق
 * في /settings حيث يتحول الشريط الجانبي إلى «إدارة الصناديق»).
 * هذا المسار القديم يحوّل تلقائياً ولا يعرض أي واجهة.
 */
export default function InboxesModuleRedirect() {
  redirect('/settings?section=inboxes');
}
