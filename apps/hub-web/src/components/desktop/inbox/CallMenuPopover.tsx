/**
 * @task مكوّن قائمة الاتصال الرباعية النهائية مع اختيار مزوّد الاجتماع (الحزمة 12)
 */
'use client';

import React from 'react';
import { Calendar, Phone, Video } from 'lucide-react';
import { CALL_MENU_ACTIONS, type CallMenuAction } from '../../../lib/inbox/callMenuSpec';

interface Props {
  onSelect: (actionId: CallMenuAction['id']) => void;
}

export function CallMenuPopover({ onSelect }: Props) {
  const iconFor = (id: CallMenuAction['id']) => {
    if (id === 'voice_instant') return <Phone className="h-4 w-4" strokeWidth={1.75} />;
    if (id === 'video_instant') return <Video className="h-4 w-4" strokeWidth={1.75} />;
    return <Calendar className="h-4 w-4" strokeWidth={1.75} />;
  };

  return (
    <div
      dir="rtl"
      role="menu"
      className="w-60 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-1.5 text-right shadow-2xl"
    >
      {CALL_MENU_ACTIONS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={() => onSelect(item.id)}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--card-elevated)]"
        >
          {iconFor(item.id)}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}
