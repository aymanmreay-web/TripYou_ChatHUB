/**
 * @task قائمة الاتصال الرباعية النهائية كما التخيلية: ورقة سفلية جوالاً
 * بعنوان وبنود كبيرة بأيقونات خضراء مربعة ووصف تحت كل بند، وقائمة
 * ذكية سطحاً بنفس البنود.
 */
'use client';

import React from 'react';
import { Calendar, CalendarClock, Phone, Video } from 'lucide-react';
import { CALL_MENU_ACTIONS, type CallMenuAction } from '../../lib/inbox/callMenuSpec';
import { V2SheetItem, V2SmartMenu } from './V2SmartMenu';

interface Props {
  x: number;
  y: number;
  convTitle?: string;
  onSelect: (actionId: CallMenuAction['id']) => void;
  onClose: () => void;
}

const META: Record<CallMenuAction['id'], { desc: string; icon: typeof Phone }> = {
  voice_instant: { desc: 'مكالمة واتساب صوتية', icon: Phone },
  video_instant: { desc: 'مكالمة واتساب فيديو', icon: Video },
  schedule_whatsapp: { desc: 'تاريخ ووقت ونوع المكالمة مع رابط الانضمام', icon: CalendarClock },
  schedule_meeting: { desc: 'برنامج وتاريخ ووقت مع رابط الاجتماع', icon: Calendar },
};

export function CallMenuPopover({ x, y, convTitle, onSelect, onClose }: Props) {
  return (
    <V2SmartMenu x={x} y={y} width={300} onClose={onClose}>
      <div className="px-2 pb-1 pt-1 text-[14px] font-extrabold leading-snug"
        style={{ color: 'var(--ds-text-muted)' }}>
        المكالمات والاجتماعات{convTitle ? ` — ${convTitle}` : ''}
      </div>
      {CALL_MENU_ACTIONS.map((item, i) => {
        const meta = META[item.id];
        const Icon = meta.icon;
        return (
          <React.Fragment key={item.id}>
            {i === 2 && (
              <div aria-hidden className="mx-2 my-1 border-t" style={{ borderColor: 'var(--ds-border)' }} />
            )}
            <V2SheetItem label={item.label} desc={meta.desc} color="var(--ds-sheet-green)"
              onClick={() => onSelect(item.id)}>
              <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </V2SheetItem>
          </React.Fragment>
        );
      })}
    </V2SmartMenu>
  );
}
