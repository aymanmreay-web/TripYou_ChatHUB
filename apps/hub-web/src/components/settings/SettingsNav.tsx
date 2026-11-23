'use client';

import React from 'react';
import { Building2, Palette, PenLine, Send, Sparkles, Trash2, ScrollText } from 'lucide-react';

export const SETTINGS_SECTIONS = [
  { key: 'general', label: 'عام', icon: Building2 },
  { key: 'appearance', label: 'المظهر والثيمات', icon: Palette },
  { key: 'lines', label: 'الخطوط والإرسال', icon: Send },
  { key: 'signatures', label: 'التواقيع', icon: PenLine },
  { key: 'gamification', label: 'مساحتي والتحفيز', icon: Sparkles },
  { key: 'trash', label: 'سلة المحذوفات', icon: Trash2, superOnly: true },
  { key: 'audit', label: 'سجل التدقيق', icon: ScrollText, superOnly: true },
] as const;

export type SettingsSectionKey = (typeof SETTINGS_SECTIONS)[number]['key'];

interface Props {
  value: SettingsSectionKey;
  onChange: (v: SettingsSectionKey) => void;
  isSuper: boolean;
}

/** تنقّل أقسام مركز الإعدادات (HUB-103، القسم 15-ج: مركز إعدادات واحد بأقسام جانبية) */
export function SettingsNav({ value, onChange, isSuper }: Props) {
  return (
    <nav aria-label="أقسام الإعدادات" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {SETTINGS_SECTIONS.filter((s) => !('superOnly' in s && s.superOnly) || isSuper).map((s) => {
        const Icon = s.icon;
        const active = value === s.key;
        return (
          <button
            key={s.key}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onChange(s.key as SettingsSectionKey)}
            className={`flex min-h-[44px] flex-none items-center gap-2 rounded-full px-4 text-sm lg:rounded-2xl ${
              active
                ? 'bg-[var(--accent-soft)] font-bold text-[var(--text-main)]'
                : 'font-medium text-[var(--text-muted)]'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {s.label}
            {'superOnly' in s && s.superOnly && (
              <small className="text-[0.75em] text-[var(--text-muted)]">للمدير الأعلى</small>
            )}
          </button>
        );
      })}
    </nav>
  );
}
