/** @task عينات ألوان الثيمات السبعة المعتمدة ولون إقلاع المنصة، وهي القيم الصلبة الوحيدة المسموحة داخل مجلد الثيمات. */
import type { AppTheme } from '../../lib/themes';

export interface ThemePreset {
  key: AppTheme;
  label: string;
  colors: [string, string, string, string];
  hint?: string;
}

/** مفاتيح الثيمات هي أسماء فئات globals.css الحقيقية. */
export const THEME_PRESETS: ThemePreset[] = [
  { key: 'theme-google', label: 'جوجل', colors: ['#4285F4', '#EA4335', '#FBBC04', '#34A853'] },
  { key: 'theme-purple', label: 'بنفسجي ملكي', colors: ['#7C3AED', '#A855F7', '#F59E0B', '#C084FC'] },
  { key: 'theme-blue', label: 'محيط', colors: ['#0EA5E9', '#06B6D4', '#6366F1', '#22D3EE'] },
  { key: 'theme-emerald', label: 'زمرد', colors: ['#10B981', '#34D399', '#FBBF24', '#059669'] },
  { key: 'theme-sunset', label: 'غروب', colors: ['#F97316', '#EF4444', '#FBBF24', '#EC4899'] },
  { key: 'theme-graphite', label: 'جرافيت', colors: ['#64748B', '#94A3B8', '#CBD5E1', '#475569'] },
  { key: 'theme-glow', label: 'متوهج', colors: ['#4361EE', '#E0AEFF', '#F72585', '#7DD3FC'], hint: 'بطاقات بحدود متدرجة وتوهج ملوّن' },
];

/** لون شريط المتصفح عند الإقلاع قبل جلب تفضيل المستخدم من قاعدة البيانات. */
export const DEFAULT_THEME_COLOR = '#07040E';
