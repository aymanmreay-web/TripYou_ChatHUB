import React from 'react';
import { Star } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AR } from '../../lib/i18n/ar';

/**
 * نجمة المفضلة الموحّدة (WP3 — G9): زر تبديل بـ aria-pressed،
 * والنجمة الممتلئة بلون --g3 (ذهبي الثيم) لا بلون ثابت.
 */
export interface FavoriteStarProps {
  active: boolean;
  onToggle: () => void;
  size?: number;
  className?: string;
}

export function FavoriteStar({ active, onToggle, size = 18, className }: FavoriteStarProps) {
  const label = active ? AR.ui.favoriteRemove : AR.ui.favoriteAdd;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-ctl w-ctl shrink-0 items-center justify-center rounded-xl transition-colors [@media(hover:none)]:h-11 [@media(hover:none)]:w-11',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-glow)]',
        active ? 'text-[var(--g3)]' : 'text-n-400 hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]',
        className,
      )}
    >
      <Star size={size} fill={active ? 'var(--g3)' : 'none'} aria-hidden="true" />
    </button>
  );
}
