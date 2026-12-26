'use client';

/**
 * نافذة معاينة وإرسال دفعة الوسائط — مستخرجة من NativeChatInbox في
 * WP10 على Dialog الموحّد بترويسة WindowHeader. الشبكة وتبديل الجودة
 * والوصف والأزرار حرفياً كما كانت (إغلاق Esc/الخلفية يبقي العناصر،
 * وزر الإغلاق/إلغاء يفرّغها — كما كان).
 */
import React from 'react';
import { ChevronDown, ChevronUp, FileText, FileUp, Loader2, Music, Plus, Send, Video, X } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button, IconButton } from '../../ui';

export interface BatchAttachmentItem {
  id: string;
  file: File;
  base64: string;
  previewUrl: string;
  fileName: string;
  mimeType: string;
  mediaType: 'image' | 'video' | 'audio' | 'document';
  sizeStr: string;
}

export interface BatchSendDialogProps {
  batchAttachments: BatchAttachmentItem[];
  setBatchAttachments: React.Dispatch<React.SetStateAction<BatchAttachmentItem[]>>;
  setMultiSendModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isHdQuality: boolean;
  setIsHdQuality: React.Dispatch<React.SetStateAction<boolean>>;
  batchCaption: string;
  setBatchCaption: React.Dispatch<React.SetStateAction<string>>;
  isSendingMedia: boolean;
  handleSendBatchAttachments: () => void;
  /** إضافة ملفات أخرى إلى الدفعة دون إغلاق المعاينة (اختياري) */
  onAddMoreFiles?: (files: FileList) => void;
}

export function BatchSendDialog({
  batchAttachments, setBatchAttachments, setMultiSendModalOpen,
  isHdQuality, setIsHdQuality, batchCaption, setBatchCaption,
  isSendingMedia, handleSendBatchAttachments, onAddMoreFiles,
}: BatchSendDialogProps) {
  const addMoreInputRef = React.useRef<HTMLInputElement>(null);
  const moveItem = (idx: number, dir: -1 | 1) => {
    setBatchAttachments((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [it] = next.splice(idx, 1);
      next.splice(target, 0, it);
      return next;
    });
  };
  return (
  <Dialog open onClose={() => { setMultiSendModalOpen(false); }} contained ariaLabel="معاينة وإرسال دفعة الوسائط" panelClassName="border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] rounded-3xl max-w-2xl p-6 space-y-4 text-right"
          title={
            <WindowHeader
              bordered
              icon={<FileUp className="h-5 w-5" />}
              title={`معاينة وإرسال دفعة الوسائط (${batchAttachments.length} عناصر)`}
            />
          }>
      {/* شبكة معاينة العناصر */}
      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5 max-h-64 overflow-y-auto p-2 rounded-2xl bg-[color-mix(in_srgb,var(--bg-main)_40%,transparent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)]">
        {batchAttachments.map((item, idx) => (
          <div key={item.id} className="relative group/thumb rounded-xl overflow-hidden border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] bg-n-900 aspect-square flex items-center justify-center">
            {item.mediaType === 'image' ? (
              <img src={item.previewUrl} alt={item.fileName} className="w-full h-full object-cover" />
            ) : item.mediaType === 'video' ? (
              <div className="flex flex-col items-center justify-center text-[var(--accent)] p-1 text-center">
                <Video className="w-6 h-6" />
                <span className="text-[9px] mt-1 font-mono">فيديو</span>
              </div>
            ) : item.mediaType === 'audio' ? (
              <div className="flex flex-col items-center justify-center text-[var(--accent)] p-1 text-center">
                <Music className="w-6 h-6" />
                <span className="text-[9px] mt-1 font-mono">صوت</span>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-[var(--accent)] p-1 text-center">
                <FileText className="w-6 h-6" />
                <span className="text-[8px] mt-0.5 truncate max-w-full px-1">{item.fileName}</span>
              </div>
            )}

            <IconButton
              onClick={() => setBatchAttachments((prev) => prev.filter((_, i) => i !== idx))}
              className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 absolute top-1 right-1 w-5 h-5 p-0 rounded-full bg-[var(--bad)] hover:bg-[var(--bad)] hover:text-[var(--ds-on-accent)] text-[var(--ds-on-accent)] opacity-0 group-hover/thumb:opacity-100"
              title="حذف هذا العنصر"
              aria-label="حذف هذا العنصر"
              icon={<X className="w-3 h-3" />}
            />

            {/* ترتيب الإرسال: تقديم/تأخير العنصر داخل الدفعة */}
            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-[color-mix(in_srgb,var(--bg-main)_70%,transparent)] text-[var(--ds-on-accent)] text-[9px] font-bold tabular-nums">
              {idx + 1}
            </span>
            <span className="absolute bottom-1 left-1 flex gap-0.5 opacity-0 group-hover/thumb:opacity-100">
              <IconButton
                onClick={() => moveItem(idx, -1)}
                disabled={idx === 0}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 w-5 h-5 p-0 rounded-full bg-[color-mix(in_srgb,var(--bg-main)_70%,transparent)] hover:bg-[color-mix(in_srgb,var(--bg-main)_90%,transparent)] text-[var(--ds-on-accent)] disabled:opacity-30"
                title="تقديم العنصر"
                aria-label="تقديم العنصر"
                icon={<ChevronUp className="w-3 h-3" />}
              />
              <IconButton
                onClick={() => moveItem(idx, 1)}
                disabled={idx === batchAttachments.length - 1}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 w-5 h-5 p-0 rounded-full bg-[color-mix(in_srgb,var(--bg-main)_70%,transparent)] hover:bg-[color-mix(in_srgb,var(--bg-main)_90%,transparent)] text-[var(--ds-on-accent)] disabled:opacity-30"
                title="تأخير العنصر"
                aria-label="تأخير العنصر"
                icon={<ChevronDown className="w-3 h-3" />}
              />
            </span>
          </div>
        ))}

        {/* إضافة المزيد إلى الدفعة دون إغلاق المعاينة */}
        {onAddMoreFiles && (
          <button
            type="button"
            onClick={() => addMoreInputRef.current?.click()}
            className="rounded-xl border border-dashed border-[color-mix(in_srgb,var(--accent)_50%,transparent)] bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] aspect-square flex flex-col items-center justify-center gap-1 text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] transition-colors"
            title="إضافة ملفات أخرى إلى الدفعة"
          >
            <Plus className="w-6 h-6" />
            <span className="text-[9px] font-bold">إضافة المزيد</span>
          </button>
        )}
      </div>
      {onAddMoreFiles && (
        <input
          ref={addMoreInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) onAddMoreFiles(e.target.files);
            e.target.value = '';
          }}
        />
      )}

      {/* تبديل الجودة HD يظهر فقط إذا كانت المرفقات تحتوي على صور */}
      {batchAttachments.some((b) => b.mediaType === 'image') && (
      <div className="flex items-center justify-between bg-n-900/60 p-3 rounded-2xl border border-[color-mix(in_srgb,var(--accent)_40%,transparent)]">
        <span className="text-xs text-n-300 font-medium">جودة إرسال الصور:</span>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => setIsHdQuality(false)}
            className={`h-auto px-3 py-1.5 text-xs font-semibold ${
              !isHdQuality
                ? 'bg-[var(--accent)] text-[var(--ds-on-accent)] shadow'
                : 'bg-n-800 text-n-400 hover:text-[var(--ds-on-accent)]'
            }`}
          >
            دقة قياسية (سريع)
          </Button>
          <Button
            variant="ghost"
            onClick={() => setIsHdQuality(true)}
            className={`h-auto px-3 py-1.5 text-xs font-semibold gap-1 ${
              isHdQuality
                ? 'bg-gradient-to-r from-[var(--warn)] to-[var(--warn)] text-n-950 font-bold shadow'
                : 'bg-n-800 text-n-400 hover:text-[var(--ds-on-accent)]'
            }`}
          >
            <span>🌟 دقة فائقة</span>
          </Button>
        </div>
      </div>
      )}

      {/* الوصف المصاحب */}
      <div className="space-y-1.5">
        <label className="text-xs text-n-300 font-medium">نص الرسالة المصاحب للدفعة:</label>
        <input
          type="text"
          value={batchCaption}
          onChange={(e) => setBatchCaption(e.target.value)}
          placeholder="اكتب وصفاً للدفعة (اختياري)..."
          className="w-full bg-[var(--bg-main)] text-sm text-[var(--text-main)] px-4 py-2.5 rounded-xl border border-[color-mix(in_srgb,var(--accent)_60%,transparent)] focus:border-[var(--accent)] outline-none placeholder:text-n-500"
        />
      </div>

      {/* الأزرار */}
      <div className="flex items-center justify-end gap-3 pt-2">
        <Button
          variant="secondary"
          onClick={() => {
            setMultiSendModalOpen(false);
            setBatchAttachments([]);
          }}
          disabled={isSendingMedia}
          className="h-auto px-4 py-2 text-xs"
        >
          إلغاء
        </Button>
        <Button
          variant="primary"
          onClick={handleSendBatchAttachments}
          disabled={isSendingMedia || batchAttachments.length === 0}
          className="h-auto px-5 py-2 bg-gradient-to-r from-[var(--accent)] to-[var(--accent)] hover:from-[var(--accent)] hover:to-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-bold shadow-lg gap-2 disabled:opacity-50"
        >
          {isSendingMedia ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري إرسال الدفعة...</span>
            </>
          ) : (
            <>
              <span>إرسال ({batchAttachments.length}) الآن</span>
              <Send className="w-3.5 h-3.5 rotate-180" />
            </>
          )}
        </Button>
      </div>
  </Dialog>

  );
}
