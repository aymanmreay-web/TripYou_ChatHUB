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
            className="h-auto w-full justify-start gap-1.5 rounded-none bg-purple-950/60 border-b border-purple-500/30 px-4 py-1 text-[10px] text-purple-300 hover:text-purple-200 hover:bg-purple-950/60"
            title="إظهار شريط الرسائل المثبتة مجدداً"
          >
            <Pin className="w-3 h-3" />
            إظهار الشريط المثبت ({pins.length})
          </Button>
    );
  }
  const curPin = pins[pinnedIndex % pins.length] || pins[0];
  return (
            <div className="bg-gradient-to-r from-purple-950/90 via-n-900/95 to-purple-950/90 border-b border-purple-500/30 px-4 py-2 flex items-center justify-between text-xs text-white shrink-0 shadow-md">
              <div
                className="flex items-center gap-2.5 cursor-pointer hover:text-purple-300 transition-colors flex-1 min-w-0"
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
                <Pin className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0 rotate-45" />
                <span className="font-bold text-amber-300 shrink-0">
                  رسالة مثبتة ({((pinnedIndex % pins.length) + 1)}/{pins.length}):
                </span>
                <span className="text-purple-300 font-semibold shrink-0">{curPin.sender_name}:</span>
                <span className="truncate text-n-300">{curPin.body || curPin.file_name || 'مرفق وسائط'}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 mr-3">
                {pins.length > 1 && (
                  <>
                    <IconButton
                      onClick={() => setPinnedIndex((prev) => (prev > 0 ? prev - 1 : pins.length - 1))}
                      className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg bg-white/5 hover:bg-white/15 hover:text-n-300 text-n-300"
                      title="الرسالة المثبتة السابقة"
                      aria-label="الرسالة المثبتة السابقة"
                      icon={<ChevronRight className="w-3.5 h-3.5" />}
                    />
                    <IconButton
                      onClick={() => setPinnedIndex((prev) => (prev < pins.length - 1 ? prev + 1 : 0))}
                      className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg bg-white/5 hover:bg-white/15 hover:text-n-300 text-n-300"
                      title="الرسالة المثبتة التالية"
                      aria-label="الرسالة المثبتة التالية"
                      icon={<ChevronLeft className="w-3.5 h-3.5" />}
                    />
                  </>
                )}
                <IconButton
                  onClick={onDismiss}
                  className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg hover:bg-white/10 text-n-400 hover:text-n-200"
                  title="إخفاء الشريط مؤقتاً — التثبيت يبقى محفوظاً"
                  aria-label="إخفاء شريط الرسائل المثبتة مؤقتاً"
                  icon={<X className="w-3.5 h-3.5" />}
                />
                <IconButton
                  onClick={() => onUnpin(curPin.id)}
                  className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg hover:bg-rose-500/20 text-n-400 hover:text-rose-400"
                  title="إلغاء تثبيت هذه الرسالة نهائياً"
                  aria-label="إلغاء تثبيت هذه الرسالة نهائياً"
                  icon={<PinOff className="w-3.5 h-3.5" />}
                />
              </div>
            </div>
  );
}
