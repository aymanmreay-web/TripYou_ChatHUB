'use client';

/**
 * حوار تحويل رسالة واحدة إلى محادثة أخرى — مستخرج من NativeChatInbox
 * في WP10 (كان أصلاً على Dialog الموحّد)؛ ترويسته اصطفت الآن على
 * WindowHeader القياسية. البحث وقائمة الوجهات حرفياً كما كانتا.
 */
import React from 'react';
import { Search, Share2 } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';
import { AR } from '../../../lib/i18n/ar';
import type { ChatMessage, ConversationItem } from '../../../types';

export interface ForwardMessageDialogProps {
  forwardModalMsg: ChatMessage;
  setForwardModalMsg: React.Dispatch<React.SetStateAction<ChatMessage | null>>;
  forwardSearch: string;
  setForwardSearch: React.Dispatch<React.SetStateAction<string>>;
  conversations: ConversationItem[];
  handleForwardMessage: (conv: ConversationItem) => void;
  getLineDisplayTitle: (name: string) => string;
  selectedInstanceName: string;
}

export function ForwardMessageDialog({
  forwardModalMsg, setForwardModalMsg, forwardSearch, setForwardSearch,
  conversations, handleForwardMessage, getLineDisplayTitle, selectedInstanceName,
}: ForwardMessageDialogProps) {
  return (
  <Dialog
    open
    onClose={() => setForwardModalMsg(null)}
    contained
    ariaLabel={AR.chat.forwardTitle}
    panelClassName="border border-[var(--border-glow)] rounded-3xl max-w-xl p-6 space-y-4 text-right"
          title={
            <WindowHeader
              bordered
              icon={<Share2 className="h-5 w-5" />}
              title={AR.chat.forwardTitle}
              subtitle={
                <>
                  سيتم التحويل من خط <b className="text-[var(--accent-text)]">{getLineDisplayTitle(forwardModalMsg.line_id || selectedInstanceName)}</b>{' '}
                  (الخط الذي وردت منه الرسالة) إلى المحادثة الهدف — للإرسال لمجموعة يجب أن يكون رقم المصدر عضواً فيها.
                </>
              }
            />
          }
  >
      <div className="relative">
        <Search className="w-4 h-4 absolute right-3 top-3 text-n-400" />
        <input
          type="text"
          value={forwardSearch}
          onChange={(e) => setForwardSearch(e.target.value)}
          placeholder="ابحث عن اسم العميل أو المجموعة..."
          className="w-full bg-[var(--bg-main)] pr-9 pl-3 py-2 text-xs rounded-xl border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] text-[var(--text-main)] outline-none focus:border-[var(--accent)]"
        />
      </div>
      <div className="max-h-60 overflow-y-auto space-y-1.5">
        {(() => {
          const seen = new Set<string>();
          return conversations
            .filter((c) => {
              if (c.chat_jid === forwardModalMsg.chat_jid) return false;
              if (seen.has(c.chat_jid)) return false;
              seen.add(c.chat_jid);
              if (!forwardSearch) return true;
              const q = forwardSearch.toLowerCase();
              return c.title.toLowerCase().includes(q) || (c.phone_or_jid && c.phone_or_jid.includes(q));
            })
            .map((conv) => (
              <Button
                variant="ghost"
                key={conv.id}
                onClick={() => handleForwardMessage(conv)}
                className="w-full h-auto justify-between text-right p-2.5 bg-n-900/60 hover:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] border border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] hover:border-[color-mix(in_srgb,var(--accent)_30%,transparent)] font-normal"
              >
                <div>
                  <div className="font-semibold text-[var(--text-main)] text-xs">{conv.title}</div>
                  <div className="text-[10px] text-n-400 font-mono" dir="ltr"><bdi dir="ltr">{conv.phone_or_jid}</bdi></div>
                </div>
                <span className="text-[11px] text-[var(--accent)] font-bold">إرسال ↵</span>
              </Button>
            ));
        })()}
      </div>
  </Dialog>
  );
}
