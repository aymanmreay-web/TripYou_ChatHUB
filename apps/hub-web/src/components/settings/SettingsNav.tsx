'use client';

import React from 'react';
import { Building2, Palette, PenLine, Send, Sparkles, Star, Trash2, ScrollText, Inbox, MoonStar } from 'lucide-react';
import {
  visibleSettingsSections,
  type SettingsSectionKey,
} from '../../lib/settings/centre';

export type { SettingsSectionKey };

const SECTION_ICONS: Record<SettingsSectionKey, any> = {
  general: Building2,
  appearance: Palette,
  lines: Send,
  inboxes: Inbox,
  signatures: PenLine,
  gamification: Sparkles,
  csat: Star,
  'quiet-hours': MoonStar,
  trash: Trash2,
  audit: ScrollText,
};

interface Props {
  value: SettingsSectionKey;
  onChange: (v: SettingsSectionKey) => void;
  isSuper: boolean;
}

/** تنقّل أقسام مركز الإعدادات (HUB-103، القسم 15-ج) — تعريف الأقسام وحجبها في lib/settings/centre */
export function SettingsNav({ value, onChange, isSuper }: Props) {
  return (
    <nav aria-label="أقسام الإعدادات" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {visibleSettingsSections(isSuper).map((s) => {
        const Icon = SECTION_ICONS[s.key];
        const active = value === s.key;
        return (
          <button
            key={s.key}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(s.key)}
            className={`flex min-h-[44px] flex-none items-center gap-2 rounded-full px-4 text-sm lg:rounded-2xl ${
              active
                ? 'bg-[var(--accent-soft)] font-bold text-[var(--text-main)]'
                : 'font-medium text-[var(--text-muted)]'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {s.label}
            {s.superOnly && (
              <small className="text-[0.75em] text-[var(--text-muted)]">للمدير الأعلى</small>
            )}
          </button>
        );
      })}
    </nav>
  );
}
