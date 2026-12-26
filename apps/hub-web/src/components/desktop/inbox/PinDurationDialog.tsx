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
  <Dialog open onClose={() => setPinModalMsg(null)} contained ariaLabel="اختيار مدة تثبيت الرسالة" panelClassName="border border-amber-500/40 rounded-3xl max-w-sm p-5 space-y-4 text-right" title={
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
          className="w-full h-auto justify-between text-right p-3 bg-n-900 hover:bg-purple-900/40 hover:text-white border border-white/10 hover:border-purple-500/40 text-xs text-white"
        >
          <span>24 ساعة (يوم واحد)</span>
          <span className="text-n-400 font-mono text-[11px]">24h</span>
        </Button>
        <Button
          variant="ghost"
          onClick={() => handlePinMessage(pinModalMsg, '7d')}
          className="w-full h-auto justify-between text-right p-3 bg-purple-950/40 hover:bg-purple-900/50 hover:text-purple-200 border border-purple-500/40 text-xs text-purple-200 font-bold shadow"
        >
          <span>7 أيام (أسبوع - الخيار الافتراضي)</span>
          <span className="text-purple-300 font-mono text-[11px]">7d</span>
        </Button>
        <Button
          variant="ghost"
          onClick={() => handlePinMessage(pinModalMsg, '30d')}
          className="w-full h-auto justify-between text-right p-3 bg-n-900 hover:bg-purple-900/40 hover:text-white border border-white/10 hover:border-purple-500/40 text-xs text-white"
        >
          <span>30 يوماً (شهر كامل)</span>
          <span className="text-n-400 font-mono text-[11px]">30d</span>
        </Button>
      </div>
  </Dialog>

  );
}
