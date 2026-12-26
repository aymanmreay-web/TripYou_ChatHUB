'use client';

/**
 * شريط الرسائل المثبتة أعلى المحادثة + زر إظهاره عند إخفائه —
 * مستخرج من NativeChatInbox في WP10 دون تغيير: نفس القفز الموسّط
 * داخل حاوية الرسائل (بلا تمرير أسلاف)، والتنقل بين المثبتات،
 * والإخفاء المؤقت، وإلغاء التثبيت.
 */
import React from 'react';
import { ChevronLeft, ChevronRight, Pin, PinOff, X } from 'lucide-react';
import { Button, IconButton } from '../../ui';

export interface PinnedBarMessage {
  id: string;
  sender_name?: string;
  body?: string;
  file_name?: string;
}

export interface PinnedMessagesBarProps {
  pins: PinnedBarMessage[];
  pinnedIndex: number;
  setPinnedIndex: React.Dispatch<React.SetStateAction<number>>;
  dismissed: boolean;
  onDismiss: () => void;
  onShow: () => void;
  onUnpin: (messageId: string) => void;
  messagesContainerRef: React.RefObject<HTMLDivElement | null>;
}

export function PinnedMessagesBar({
  pins, pinnedIndex, setPinnedIndex, dismissed, onDismiss, onShow, onUnpin, messagesContainerRef,
}: PinnedMessagesBarProps) {
  if (dismissed) {
    return (
          <Button
            variant="ghost"
            onClick={onShow}
            className="h-auto w-full justify-start gap-1.5 rounded-none bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-b border-[color-mix(in_srgb,var(--accent)_30%,transparent)] px-4 py-1 text-[10px] text-[var(--accent)] hover:text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_60%,transparent)]"
            title="إظهار شريط الرسائل المثبتة مجدداً"
          >
            <Pin className="w-3 h-3" />
            إظهار الشريط المثبت ({pins.length})
          </Button>
    );
  }
  const curPin = pins[pinnedIndex % pins.length] || pins[0];
  return (
            <div className="bg-gradient-to-r from-[var(--accent)] via-n-900/95 to-[var(--accent)] border-b border-[color-mix(in_srgb,var(--accent)_30%,transparent)] px-4 py-2 flex items-center justify-between text-xs text-[var(--ds-on-accent)] shrink-0 shadow-md">
              <div
                className="flex items-center gap-2.5 cursor-pointer hover:text-[var(--accent)] transition-colors flex-1 min-w-0"
                onClick={() => {
                  const el = document.getElementById(`msg-${curPin.id}`);
                  const box = messagesContainerRef.current;
                  if (el && box) {
                    // توسيط الرسالة داخل حاوية الرسائل فقط — بلا تمرير أسلاف حتى لا يتحرك المستند
                    const delta = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
                    box.scrollTo({ top: box.scrollTop + delta - (box.clientHeight - el.clientHeight) / 2, behavior: 'smooth' });
                  }
                }}
                title="اضغط للانتقال المباشر إلى مكان الرسالة المثبتة"
              >
                <Pin className="w-3.5 h-3.5 text-[var(--warn)] fill-[var(--warn)] shrink-0 rotate-45" />
                <span className="font-bold text-[var(--warn)] shrink-0">
                  رسالة مثبتة ({((pinnedIndex % pins.length) + 1)}/{pins.length}):
                </span>
                <span className="text-[var(--accent)] font-semibold shrink-0">{curPin.sender_name}:</span>
                <span className="truncate text-n-300">{curPin.body || curPin.file_name || 'مرفق وسائط'}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 mr-3">
                {pins.length > 1 && (
                  <>
                    <IconButton
                      onClick={() => setPinnedIndex((prev) => (prev > 0 ? prev - 1 : pins.length - 1))}
                      className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg bg-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] hover:text-n-300 text-n-300"
                      title="الرسالة المثبتة السابقة"
                      aria-label="الرسالة المثبتة السابقة"
                      icon={<ChevronRight className="w-3.5 h-3.5" />}
                    />
                    <IconButton
                      onClick={() => setPinnedIndex((prev) => (prev < pins.length - 1 ? prev + 1 : 0))}
                      className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg bg-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] hover:text-n-300 text-n-300"
                      title="الرسالة المثبتة التالية"
                      aria-label="الرسالة المثبتة التالية"
                      icon={<ChevronLeft className="w-3.5 h-3.5" />}
                    />
                  </>
                )}
                <IconButton
                  onClick={onDismiss}
                  className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] text-n-400 hover:text-n-200"
                  title="إخفاء الشريط مؤقتاً — التثبيت يبقى محفوظاً"
                  aria-label="إخفاء شريط الرسائل المثبتة مؤقتاً"
                  icon={<X className="w-3.5 h-3.5" />}
                />
                <IconButton
                  onClick={() => onUnpin(curPin.id)}
                  className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg hover:bg-[color-mix(in_srgb,var(--bad)_20%,transparent)] text-n-400 hover:text-[var(--bad)]"
                  title="إلغاء تثبيت هذه الرسالة نهائياً"
                  aria-label="إلغاء تثبيت هذه الرسالة نهائياً"
                  icon={<PinOff className="w-3.5 h-3.5" />}
                />
              </div>
            </div>
  );
}
