'use client';

/**
 * نافذة تأكيد الإرسال في ساعات الهدوء (حارس المخاطر) — مستخرجة من
 * NativeChatInbox في WP10 على Dialog الموحّد بترويسة WindowHeader
 * القياسية. المحتوى والسلوك حرفياً كما كانا (نفس النصوص والأزرار
 * والمعالجات الممرَّرة من الأب).
 */
import React from 'react';
import { Moon } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';

export interface QuietHoursConfirmDialogProps {
  setQuietConfirmOpen: React.Dispatch<React.SetStateAction<boolean>>;
  pendingSendText: string;
  setPendingSendText: React.Dispatch<React.SetStateAction<string>>;
  executeSendMessage: (textToSend: string, opts?: { quietOverride?: boolean }) => void;
}

export function QuietHoursConfirmDialog({
  setQuietConfirmOpen, pendingSendText, setPendingSendText, executeSendMessage,
}: QuietHoursConfirmDialogProps) {
  return (
  <Dialog
    open
    onClose={() => {
      setQuietConfirmOpen(false);
      setPendingSendText('');
    }}
    contained
    ariaLabel="تأكيد الإرسال في ساعات الهدوء"
    panelClassName="border border-[color-mix(in_srgb,var(--warn)_50%,transparent)] rounded-2xl max-w-md p-6 space-y-4 text-right"
    title={
      <WindowHeader
        icon={<Moon className="h-5 w-5 animate-pulse" />}
        tone="warn"
        title="تحذير حارس المخاطر: ساعات الهدوء نشطة!"
        subtitle="ساعات الهدوء الموحّدة نشطة الآن وفق سياسة الإعدادات"
      />
    }
  >
      <p className="text-xs text-n-300 leading-relaxed bg-[color-mix(in_srgb,var(--warn)_30%,transparent)] p-3 rounded-xl border border-[color-mix(in_srgb,var(--warn)_40%,transparent)]">
        أنت على وشك إرسال رسالة إلى العميل في وقت متأخر. قد يتسبب ذلك في إزعاج العميل أو تلقي بلاغات سبام قد تؤدي لحظر رقمك على واتساب.
      </p>

      <div className="p-3 bg-[var(--bg-main)] rounded-xl border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-xs text-[var(--accent)] font-mono">
        &quot;{pendingSendText}&quot;
      </div>

      <div className="flex items-center justify-end gap-3 pt-2">
        <Button
          variant="secondary"
          onClick={() => {
            setQuietConfirmOpen(false);
            setPendingSendText('');
          }}
          className="h-auto px-4 py-2 text-xs"
        >
          إلغاء والانتظار حتى الصباح
        </Button>
        <Button
          variant="primary"
          onClick={() => executeSendMessage(pendingSendText, { quietOverride: true })}
          className="h-auto px-4 py-2 text-xs font-bold bg-[var(--warn)] hover:bg-[var(--warn)] text-[var(--ds-on-accent)] shadow-lg shadow-[color-mix(in_srgb,var(--warn)_50%,transparent)]"
        >
          تأكيد الإرسال الاستثنائي الآن
        </Button>
      </div>
  </Dialog>

  );
}
