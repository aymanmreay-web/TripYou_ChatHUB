/**
 * حزام المعاينة WP0 — خطة التنفيذ v2، القسم 3-أ.
 *
 * بوابة صلبة على مستوى المسار: لا يُرسم أي مشهد إلا عند
 * PREVIEW_FIXTURES=1 في بيئة الخادم. في بناء الإنتاج دون هذا المتغير
 * يعيد المسار 404 (يثبته tests/visual/run-gate.mjs). الحارس هنا في
 * مكوّن خادم يُقيَّم عند كل طلب (force-dynamic) — لا إخفاء واجهة فقط.
 */
import { notFound } from 'next/navigation';
import { PreviewScene } from '../PreviewScene';
import { PREVIEW_SCENES, type PreviewSceneName } from '../scenes';
import { migrateThemeKey, type AppTheme } from '../../../../lib/themes';
import type { AppMode } from '../../../../context/AppContext';

export const dynamic = 'force-dynamic';

/** «google-d» → { theme: 'theme-google', mode: 'dark' } — صيغة القسم 3-أ. */
function parseThemeParam(raw: string | undefined): { theme: AppTheme; mode: AppMode } {
  if (!raw) return { theme: 'theme-google', mode: 'dark' };
  const m = raw.match(/^([a-z]+)-([ld])$/);
  if (m) {
    return {
      theme: migrateThemeKey(`theme-${m[1]}`),
      mode: m[2] === 'l' ? 'light' : 'dark',
    };
  }
  // قبول مفتاح الثيم الكامل (theme-graphite) مع وضع اختياري
  return { theme: migrateThemeKey(raw), mode: 'dark' };
}

export default function PreviewPage({
  params,
  searchParams,
}: {
  params: { scene: string };
  searchParams: { theme?: string; density?: string; w?: string; select?: string; newchat?: string };
}) {
  if (process.env.PREVIEW_FIXTURES !== '1') {
    notFound();
  }
  if (!(PREVIEW_SCENES as string[]).includes(params.scene)) {
    notFound();
  }
  const { theme, mode } = parseThemeParam(searchParams.theme);
  const density = searchParams.density === 'compact' ? 'compact' : 'comfortable';
  const w = Number(searchParams.w);
  return (
    <PreviewScene
      scene={params.scene as PreviewSceneName}
      theme={theme}
      mode={mode}
      density={density}
      width={Number.isFinite(w) && w > 0 ? w : undefined}
      wp9Select={searchParams.select === '1'}
      wp9NewChat={searchParams.newchat === '1'}
    />
  );
}
