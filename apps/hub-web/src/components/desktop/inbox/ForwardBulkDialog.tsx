'use client';

/**
 * نافذة اختيار وجهة التحويل الجماعي للرسائل المحددة — مستخرجة من
 * NativeChatInbox في WP10 على Dialog الموحّد بترويسة WindowHeader.
 * قائمة الوجهات وتصفيتها حرفياً كما كانت.
 */
import React from 'react';
import { ArrowRight, Share2, Users } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';
import type { ConversationItem } from '../../../types';

export interface ForwardBulkDialogProps {
  selectedMessages: unknown[];
  conversations: ConversationItem[];
  activeConversation: ConversationItem | null;
  setForwardBulkTargetOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleBulkForward: (chatJid: string) => void;
  getLineDisplayTitle: (name: string) => string;
}

export function ForwardBulkDialog({
  selectedMessages, conversations, activeConversation,
  setForwardBulkTargetOpen, handleBulkForward, getLineDisplayTitle,
}: ForwardBulkDialogProps) {
  return (
  <Dialog
    open
    onClose={() => setForwardBulkTargetOpen(false)}
    contained
    ariaLabel="تحويل الرسائل المحددة"
    panelClassName="border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] rounded-3xl max-w-xl p-6 space-y-4 text-right"
          title={
            <WindowHeader
              bordered
              icon={<Share2 className="h-5 w-5" />}
              title={`تحويل ${selectedMessages.length} رسالة محددة إلى محادثة أخرى`}
            />
          }
  >
    <p className="text-xs text-n-400 leading-relaxed">
      التحويل يتم رسمياً من نفس الخط الذي وردت منه كل رسالة — لكل الرسائل النصية والوسائط.
    </p>
    <div className="max-h-72 overflow-y-auto space-y-1.5 pl-1">
      {conversations
        .filter((c) => c.chat_jid !== activeConversation?.chat_jid)
        .slice(0, 60)
        .map((c) => (
          <Button
            variant="ghost"
            key={c.id}
            onClick={() => {
              setForwardBulkTargetOpen(false);
              handleBulkForward(c.id);
            }}
            className="w-full h-auto justify-start gap-2.5 p-2.5 rounded-xl border border-[var(--border-subtle)] hover:border-[color-mix(in_srgb,var(--accent)_50%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] text-right font-normal"
          >
            <Users className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold text-[var(--text-main)] truncate">{c.title}</div>
              <div className="text-[10px] text-[var(--text-muted)] font-mono truncate" dir="ltr">{getLineDisplayTitle(c.line_id || '')}</div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0 rotate-180" />
          </Button>
        ))}
    </div>
  </Dialog>

  );
}
