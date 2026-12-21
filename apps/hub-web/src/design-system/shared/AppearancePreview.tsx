/**
 * @task معاينة مظهر مرجعية: تعرض المكونات والأيقونات ليتجلى أثر تبديل
 * الثيم واللون والكثافة والحركة والكتم، دون حفظ أي تفضيل بنفسها.
 */
'use client';

import { useState } from 'react';
import {
  Archive, Bell, BellOff, Check, MessageSquare, Pin, Search, Send,
  Settings, Star, Trash2, Volume2, VolumeX,
} from 'lucide-react';
import { dsFont, dsTransition, pad } from './ds';
import { Badge } from './Badge';
import { Button } from './Button';
import { DsIcon } from './DsIcon';
import { EmptyState } from './EmptyState';
import { IconButton } from './IconButton';
import { SearchField } from './SearchField';
import { SkeletonRow } from './Skeleton';
import { Toggle } from './Toggle';
import { SmartMenu } from '../windows/SmartMenu';
import { DatePicker } from '../pickers/DatePicker';
import { TimePicker } from '../pickers/TimePicker';

export interface AppearancePreviewProps {
  /** حالة كتم خارجية اختيارية؛ عند غيابها حالة محلية للمعاينة فقط. */
  muted?: boolean;
  onMutedChange?: (muted: boolean) => void;
}

const ICONS = [
  { icon: MessageSquare, label: 'محادثة' },
  { icon: Search, label: 'بحث' },
  { icon: Pin, label: 'تثبيت' },
  { icon: Archive, label: 'أرشفة' },
  { icon: Star, label: 'تمييز' },
  { icon: Trash2, label: 'حذف' },
  { icon: Settings, label: 'إعدادات' },
  { icon: Check, label: 'تم' },
];

export function AppearancePreview({ muted, onMutedChange }: AppearancePreviewProps) {
  const [localMuted, setLocalMuted] = useState(false);
  const [toggleOn, setToggleOn] = useState(true);
  const [query, setQuery] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const isMuted = muted ?? localMuted;
  const setMuted = (next: boolean) => {
    if (onMutedChange) onMutedChange(next);
    else setLocalMuted(next);
  };

  const section = (title: string, body: React.ReactNode) => (
    <section
      className="border"
      style={{
        ...dsTransition,
        background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
        borderRadius: 'var(--ds-radius-lg)', boxShadow: 'var(--ds-shadow-sm)',
        padding: pad(4),
      }}
    >
      <h3 className="mb-3 text-base font-semibold" style={{ color: 'var(--ds-text)' }}>{title}</h3>
      {body}
    </section>
  );

  return (
    <div
      dir="rtl"
      className="flex flex-col"
      style={{
        ...dsFont, ...dsTransition, gap: pad(4), padding: pad(4),
        background: 'var(--ds-bg)', color: 'var(--ds-text)',
      }}
    >
      {section('الأزرار والشارات', (
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={Send} flipIconRtl>إرسال</Button>
          <Button variant="secondary">إلغاء</Button>
          <Button variant="ghost">تجاهل</Button>
          <Button variant="danger" icon={Trash2}>حذف</Button>
          <Badge>3</Badge>
          <Badge tone="neutral">12</Badge>
          <Badge tone="danger">غير محفوظ</Badge>
          <SmartMenu
            triggerLabel="إجراءات"
            items={[
              { id: 'pin', label: 'تثبيت', icon: Pin },
              { id: 'archive', label: 'أرشفة', icon: Archive },
              { id: 'delete', label: 'حذف', icon: Trash2, danger: true },
            ]}
            onSelect={() => undefined}
          />
        </div>
      ))}
      {section('البحث والتبديل والكتم', (
        <div className="flex flex-col gap-3">
          <SearchField value={query} onChange={setQuery} label="بحث" placeholder="ابحث…" />
          <div className="flex flex-wrap items-center gap-4">
            <Toggle checked={toggleOn} onChange={setToggleOn} label="تفعيل" />
            <span className="inline-flex items-center gap-2">
              <IconButton
                icon={isMuted ? VolumeX : Volume2}
                label={isMuted ? 'إلغاء الكتم' : 'كتم'}
                variant="secondary"
                active={isMuted}
                onClick={() => setMuted(!isMuted)}
              />
              <IconButton
                icon={isMuted ? BellOff : Bell}
                label={isMuted ? 'إلغاء كتم الإشعارات' : 'كتم الإشعارات'}
                variant="secondary"
                active={isMuted}
                onClick={() => setMuted(!isMuted)}
              />
              <span className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>
                {isMuted ? 'مكتوم' : 'الصوت يعمل'}
              </span>
            </span>
          </div>
        </div>
      ))}
      {section('التاريخ والوقت', (
        <div className="flex flex-wrap gap-4">
          <DatePicker value={date} onChange={setDate} label="التاريخ" />
          <TimePicker value={time} onChange={setTime} label="الوقت" />
        </div>
      ))}
      {section('الأيقونات', (
        <div className="flex flex-wrap gap-3">
          {ICONS.map(({ icon, label }) => (
            <span key={label} className="flex flex-col items-center gap-1" style={{ color: 'var(--ds-text-muted)' }}>
              <DsIcon icon={icon} />
              <span className="text-xs">{label}</span>
            </span>
          ))}
          <span className="flex flex-col items-center gap-1" style={{ color: 'var(--ds-accent)' }}>
            <DsIcon icon={Send} size={22} flipRtl />
            <span className="text-xs">إرسال</span>
          </span>
        </div>
      ))}
      {section('التحميل والفراغ', (
        <div className="grid gap-2 md:grid-cols-2">
          <div className="border" style={{ borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-md)' }}>
            <SkeletonRow />
            <SkeletonRow />
          </div>
          <div className="border" style={{ borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-md)' }}>
            <EmptyState title="لا عناصر" />
          </div>
        </div>
      ))}
    </div>
  );
}
