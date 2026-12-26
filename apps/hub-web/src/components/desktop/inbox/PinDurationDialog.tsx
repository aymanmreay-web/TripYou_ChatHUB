'use client';

/**
 * نافذة اختيار مدة تثبيت الرسالة — مستخرجة من NativeChatInbox في WP10
 * على Dialog الموحّد بترويسة WindowHeader. الخيارات حرفياً كما كانت.
 */
import React from 'react';
import { Pin } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';

export interface PinDurationDialogProps {
  pinModalMsg: any;
  setPinModalMsg: React.Dispatch<React.SetStateAction<any>>;
  handlePinMessage: (msg: any, duration: '24h' | '7d' | '30d') => void;
}

export function PinDurationDialog({ pinModalMsg, setPinModalMsg, handlePinMessage }: PinDurationDialogProps) {
  return (
  <Dialog open onClose={() => setPinModalMsg(null)} contained ariaLabel="اختيار مدة تثبيت الرسالة" panelClassName="border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] rounded-3xl max-w-sm p-5 space-y-4 text-right" title={
            <WindowHeader
              bordered
              icon={<Pin className="h-5 w-5 rotate-45" />}
              tone="warn"
              title="تثبيت الرسالة في المحادثة"
              subtitle="اختر مدة تثبيت الرسالة كما في واتساب الرسمي:"
            />
          }>
      <div className="space-y-2">
        <Button
          variant="ghost"
          onClick={() => handlePinMessage(pinModalMsg, '24h')}
          className="w-full h-auto justify-between text-right p-3 bg-n-900 hover:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] hover:text-[var(--ds-on-accent)] border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-xs text-[var(--ds-on-accent)]"
        >
          <span>24 ساعة (يوم واحد)</span>
          <span className="text-n-400 font-mono text-[11px]">24h</span>
        </Button>
        <Button
          variant="ghost"
          onClick={() => handlePinMessage(pinModalMsg, '7d')}
          className="w-full h-auto justify-between text-right p-3 bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_50%,transparent)] hover:text-[var(--accent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-xs text-[var(--accent)] font-bold shadow"
        >
          <span>7 أيام (أسبوع - الخيار الافتراضي)</span>
          <span className="text-[var(--accent)] font-mono text-[11px]">7d</span>
        </Button>
        <Button
          variant="ghost"
          onClick={() => handlePinMessage(pinModalMsg, '30d')}
          className="w-full h-auto justify-between text-right p-3 bg-n-900 hover:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] hover:text-[var(--ds-on-accent)] border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-xs text-[var(--ds-on-accent)]"
        >
          <span>30 يوماً (شهر كامل)</span>
          <span className="text-n-400 font-mono text-[11px]">30d</span>
        </Button>
      </div>
  </Dialog>

  );
}
