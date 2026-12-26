'use client';

/**
 * نافذة معاينة وإرسال مرفق واحد — مستخرجة من NativeChatInbox في WP10
 * على Dialog الموحّد بترويسة WindowHeader. المعاينة والوصف وملخص
 * المستلم والأزرار حرفياً كما كانت.
 */
import React from 'react';
import { FileText, FileUp, Loader2, Music, Send } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';

export interface AttachmentSendDialogProps {
  selectedAttachment: {
    file: File;
    base64: string;
    previewUrl: string;
    fileName: string;
    mimeType: string;
    mediaType: 'image' | 'video' | 'audio' | 'document';
    caption: string;
  };
  setSelectedAttachment: React.Dispatch<React.SetStateAction<AttachmentSendDialogProps['selectedAttachment'] | null>>;
  setAttachmentModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeConversationTitle: string | undefined;
  selectedInstanceName: string;
  isSendingMedia: boolean;
  handleSendAttachment: () => void;
}

export function AttachmentSendDialog({
  selectedAttachment, setSelectedAttachment, setAttachmentModalOpen,
  activeConversationTitle, selectedInstanceName, isSendingMedia, handleSendAttachment,
}: AttachmentSendDialogProps) {
  const activeConversation = { title: activeConversationTitle };
  return (
  <Dialog
    open
    onClose={() => {
      setAttachmentModalOpen(false);
      setSelectedAttachment(null);
    }}
    contained
    ariaLabel="إرسال مرفق عبر واتساب"
    panelClassName="border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] rounded-3xl max-w-lg p-6 space-y-4 text-right"
          title={
            <WindowHeader
              bordered
              icon={<FileUp className="h-5 w-5" />}
              title="إرسال مرفق عبر واتساب"
            />
          }
  >
      {/* Preview of file */}
      <div className="rounded-2xl bg-[color-mix(in_srgb,var(--bg-main)_40%,transparent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] p-4 flex flex-col items-center justify-center">
        {selectedAttachment.mediaType === 'image' ? (
          <div className="max-h-64 overflow-hidden rounded-xl">
            <img
              src={selectedAttachment.previewUrl}
              alt={selectedAttachment.fileName}
              className="max-h-64 object-contain rounded-xl"
            />
          </div>
        ) : selectedAttachment.mediaType === 'audio' ? (
          <div className="flex items-center gap-3 p-4 text-[var(--accent)]">
            <Music className="w-10 h-10" />
            <audio controls src={selectedAttachment.previewUrl} className="h-8" />
          </div>
        ) : selectedAttachment.mediaType === 'video' ? (
          <video controls src={selectedAttachment.previewUrl} className="max-h-64 rounded-xl" />
        ) : (
          <div className="flex items-center gap-3 p-4 text-[var(--accent)]">
            <FileText className="w-10 h-10 text-[var(--accent)]" />
            <div className="text-right">
              <div className="font-semibold text-[var(--text-main)] text-sm">{selectedAttachment.fileName}</div>
              <div className="text-xs text-n-400 font-mono mt-0.5">
                {(selectedAttachment.file.size / 1024).toFixed(1)} KB • {selectedAttachment.mimeType}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Caption Input */}
      <div className="space-y-1.5">
        <label className="text-xs text-n-300 font-medium">الوصف المصاحب:</label>
        <input
          type="text"
          value={selectedAttachment.caption}
          onChange={(e) =>
            setSelectedAttachment((prev) => (prev ? { ...prev, caption: e.target.value } : null))
          }
          placeholder="اكتب تعليقاً على المرفق (اختياري)..."
          className="w-full bg-[var(--bg-main)] text-sm text-[var(--text-main)] px-4 py-2.5 rounded-xl border border-[color-mix(in_srgb,var(--accent)_60%,transparent)] focus:border-[var(--accent)] outline-none placeholder:text-n-500"
        />
      </div>

      {/* Recipient summary */}
      <div className="text-xs text-n-400 flex items-center justify-between px-1">
        <span>المستلم: <strong className="text-[var(--accent)]">{activeConversation?.title}</strong></span>
        <span>الخط: <strong className="text-[var(--ok)] font-mono">{selectedInstanceName}</strong></span>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button
          variant="secondary"
          onClick={() => {
            setAttachmentModalOpen(false);
            setSelectedAttachment(null);
          }}
          disabled={isSendingMedia}
          className="h-auto px-4 py-2 text-xs"
        >
          إلغاء
        </Button>
        <Button
          variant="primary"
          onClick={handleSendAttachment}
          disabled={isSendingMedia}
          className="h-auto px-5 py-2 bg-gradient-to-r from-[var(--accent)] to-[var(--accent)] hover:from-[var(--accent)] hover:to-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-bold shadow-lg shadow-[color-mix(in_srgb,var(--accent)_50%,transparent)] gap-2 disabled:opacity-50"
        >
          {isSendingMedia ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري الرفع والإرسال...</span>
            </>
          ) : (
            <>
              <span>إرسال المرفق الآن</span>
              <Send className="w-3.5 h-3.5 rotate-180" />
            </>
          )}
        </Button>
      </div>
  </Dialog>

  );
}
