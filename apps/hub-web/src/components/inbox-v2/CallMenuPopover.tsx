/**
 * @task مكوّن قائمة الاتصال الرباعية النهائية مع اختيار مزوّد الاجتماع (الحزمة 12)
 */
'use client';

import React from 'react';
import { Calendar, Phone, Video } from 'lucide-react';
import { CALL_MENU_ACTIONS, type CallMenuAction } from '../../lib/inbox/callMenuSpec';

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
      className="max-h-[calc(100dvh-24px)] w-60 overflow-y-auto rounded-2xl border p-1.5 text-right shadow-2xl"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
    >
      {CALL_MENU_ACTIONS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          onClick={() => onSelect(item.id)}
          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-opacity duration-200 hover:opacity-80"
        >
          {iconFor(item.id)}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}
