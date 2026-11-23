import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * دمج أصناف Tailwind بوعي بالتعارض (WP3): أصناف className الممرَّرة
 * للمكوّنات الموحّدة تلغي أصناف الأساس المتعارضة بدل التنافس معها
 * بحسب ترتيب ملف CSS.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
