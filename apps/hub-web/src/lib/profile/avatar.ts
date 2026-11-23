/**
 * رفع الصورة الشخصية (المرحلة 10): تُرفع الصورة المقصوصة إلى مخزن
 * branding نفسه المستعمل لشعار الشركة (hubDb.uploadLogo)، وتُحفظ
 * وصلتها في بيانات حساب الدخول (user_metadata.avatar_url) — وهي
 * المصدر الذي يقرأه loadAuthState أصلاً، فلا تغيير في قاعدة البيانات.
 */
import { supabase } from '../supabase';

export async function uploadAvatarImage(staffId: string, blob: Blob): Promise<string> {
  const safeId = (staffId || 'me').replace(/[^a-zA-Z0-9-]/g, '');
  const path = `avatars/${safeId}-${Date.now()}.png`;
  const { error } = await supabase.storage
    .from('branding')
    .upload(path, blob, { upsert: true, contentType: 'image/png' });
  if (error) throw new Error(error.message);
  return supabase.storage.from('branding').getPublicUrl(path).data.publicUrl;
}

/** حفظ وصلة الصورة في بيانات حساب الدخول حتى تظهر في كل جلسة */
export async function setMyAvatarUrl(url: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { avatar_url: url } });
  if (error) throw new Error(error.message);
}
