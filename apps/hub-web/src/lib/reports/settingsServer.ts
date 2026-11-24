/**
 * R-1 — IO إعدادات التقارير على hub.app_settings (مفتاح 'reports').
 * عند غياب الصف تعود الافتراضيات من settings.ts — لا SQL جديد.
 */
import { q } from '../pg';
import {
  REPORTS_SETTINGS_KEY,
  normalizeReportsSettings,
  type ReportsSettings,
} from './settings';

export async function loadReportsSettings(): Promise<ReportsSettings> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1`,
      [REPORTS_SETTINGS_KEY],
    );
    return normalizeReportsSettings(rows[0]?.value);
  } catch {
    return normalizeReportsSettings(null);
  }
}

export async function saveReportsSettings(value: ReportsSettings): Promise<void> {
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
    [REPORTS_SETTINGS_KEY, JSON.stringify(value)],
  );
}
