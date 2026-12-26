'use client';

/**
 * المرفقات والصوت (WP10 — استخراج بنيوي من NativeChatInbox): اختيار
 * مرفق واحد وإرساله، دفعات الوسائط وجودتها، وتسجيل الملاحظات
 * الصوتية — حرفياً كما كانت.
 */
import { useRef, useState } from 'react';
import { toast } from '../../common/Toaster';
import type { ChatMessage, ConversationItem } from '../../../types';
import { composeMediaCaption } from '../../../lib/inbox/signatureSend';

export interface UseAttachmentsParams {
  activeConversation: ConversationItem | null;
  selectedInstanceName: string;
  effectiveSendInstance: string;
  isBreakerTripped: boolean;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setConversations: React.Dispatch<React.SetStateAction<ConversationItem[]>>;
  setConsecutiveErrors: React.Dispatch<React.SetStateAction<number>>;
  user: any;
  /** حارس الرد عبر الخطوط (المالك 2026-12-01 21:14) — يُبنى في الصندوق ويُمرَّر */
  resolveCrossLineSend: (sendInstance: string) => Promise<{ proceed: boolean; confirmed: boolean }>;
  /** توقيع الوسائط (2026-12-01): بانٍ محلي من خط الأنابيب + مفتاح الموظف */
  buildSignature?: (lineName: string, isGroup?: boolean) => string;
  includeSignature?: boolean;
}

export function useAttachments({
  activeConversation, selectedInstanceName, effectiveSendInstance,
  isBreakerTripped, setMessages, setConversations, setConsecutiveErrors, user,
  resolveCrossLineSend, buildSignature, includeSignature,
}: UseAttachmentsParams) {
  // --- مرفقات الوسائط (Media & Attachments) ---
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachmentModalOpen, setAttachmentModalOpen] = useState<boolean>(false);
  const [selectedAttachment, setSelectedAttachment] = useState<{
    file: File;
    base64: string;
    previewUrl: string;
    mediaType: 'image' | 'document' | 'audio' | 'video';
    mimeType: string;
    fileName: string;
    caption: string;
  } | null>(null);
  const [isSendingMedia, setIsSendingMedia] = useState<boolean>(false);

  // ─── تسجيل الصوت الحي (Live Voice Note Recorder) ───
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);

  // ─── إرسال وسائط متعددة حتى 25 صورة و 5 فيديو و 5 ملفات (Batch Sending) ───
  const [batchAttachments, setBatchAttachments] = useState<{
    id: string;
    file: File;
    base64: string;
    previewUrl: string;
    mediaType: 'image' | 'document' | 'audio' | 'video';
    mimeType: string;
    fileName: string;
    sizeStr: string;
  }[]>([]);
  const [multiSendModalOpen, setMultiSendModalOpen] = useState<boolean>(false);
  const [isHdQuality, setIsHdQuality] = useState<boolean>(true);
  const [batchCaption, setBatchCaption] = useState<string>('');

  // تحميل ملفات إلى عناصر دفعة (تحقق من الحدود + قراءة base64) — مسار
  // مشترك بين اختيار الملفات والسحب والإفلات واللصق والإضافة اللاحقة.
  const loadBatchItems = async (files: File[]) => {
    let imageCount = 0;
    let videoCount = 0;
    let docCount = 0;

    for (const f of files) {
      if (f.type.startsWith('image/')) imageCount++;
      else if (f.type.startsWith('video/')) videoCount++;
      else docCount++;
    }

    if (imageCount > 25) {
      toast({ title: 'الحد الأقصى للصور دفعة واحدة هو 25 صورة.', kind: 'info' });
      return null;
    }
    if (videoCount > 5) {
      toast({ title: 'الحد الأقصى لمقاطع الفيديو دفعة واحدة هو 5 مقاطع.', kind: 'info' });
      return null;
    }
    if (docCount > 5) {
      toast({ title: 'الحد الأقصى للمستندات دفعة واحدة هو 5 ملفات.', kind: 'info' });
      return null;
    }

    const loadedItems: {
      id: string;
      file: File;
      base64: string;
      previewUrl: string;
      mediaType: 'image' | 'document' | 'audio' | 'video';
      mimeType: string;
      fileName: string;
      sizeStr: string;
    }[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let mediaType: 'image' | 'document' | 'audio' | 'video' = 'document';
      if (file.type.startsWith('image/')) mediaType = 'image';
      else if (file.type.startsWith('audio/')) mediaType = 'audio';
      else if (file.type.startsWith('video/')) mediaType = 'video';

      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });

      const kb = file.size / 1024;
      const sizeStr = kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(0)} KB`;

      loadedItems.push({
        id: `batch-item-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        base64,
        previewUrl: URL.createObjectURL(file),
        mediaType,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        sizeStr,
      });
    }

    return loadedItems;
  };

  const handleMultiFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const loadedItems = await loadBatchItems(Array.from(fileList));
    if (!loadedItems) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setBatchAttachments(loadedItems);
    setMultiSendModalOpen(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // إضافة ملفات إلى الدفعة المفتوحة حالياً (زر «إضافة المزيد» في المعاينة)
  const handleAppendBatchFiles = async (fileList: FileList | File[]) => {
    const files: File[] = Array.from(fileList as ArrayLike<File>);
    if (files.length === 0) return;
    const loadedItems = await loadBatchItems(files);
    if (!loadedItems) return;
    setBatchAttachments((prev) => [...prev, ...loadedItems]);
    setMultiSendModalOpen(true);
  };

  // مدخل الملفات الخارجية (سحب وإفلات / لصق): ملف واحد يفتح معاينة
  // المرفق المفرد، ومتعدد يفتح معاينة الدفعة — لا إرسال قبل المعاينة أبداً.
  const handleExternalFiles = async (fileList: FileList | File[]) => {
    const files: File[] = Array.from(fileList as ArrayLike<File>);
    if (files.length === 0) return;
    if (files.length === 1) {
      openSingleFilePreview(files[0]);
      return;
    }
    const loadedItems = await loadBatchItems(files);
    if (!loadedItems) return;
    setBatchAttachments(loadedItems);
    setMultiSendModalOpen(true);
  };

  // ─── إرسال الدفعة بالكامل مع إظهار المعاينة الفورية في المحادثة ───
  const handleSendBatchAttachments = async () => {
    if (!activeConversation || batchAttachments.length === 0 || isSendingMedia) return;
    // حارس الرد عبر الخطوط (21:14): يُحسم مرة واحدة لخط الدفعة كله قبل
    // أي إرسال — منع للموظف أو تأكيد صارم واحد للمدير عن الدفعة كلها.
    const batchLine =
      (effectiveSendInstance && effectiveSendInstance !== 'all' ? effectiveSendInstance : '') ||
      (selectedInstanceName && selectedInstanceName !== 'all' ? selectedInstanceName : '') ||
      activeConversation.line_id ||
      activeConversation.available_lines?.[0] ||
      '';
    const crossLine = await resolveCrossLineSend(batchLine);
    if (!crossLine.proceed) return;
    setIsSendingMedia(true);

    try {
      for (let idx = 0; idx < batchAttachments.length; idx++) {
        const item = batchAttachments[idx];
        // توقيع الوسائط (21:40): التعليق على العنصر الأول فقط — يُركَّب
        // بالتوقيع، وبلا تعليق يصبح التوقيع هو التعليق.
        let captionToSend = idx === 0 ? batchCaption : '';
        let mediaSignature: string | undefined;
        if (idx === 0 && buildSignature) {
          const composed = await composeMediaCaption({
            caption: captionToSend,
            line: batchLine,
            staffId: user?.id,
            legacySignature: buildSignature(batchLine, !!activeConversation.is_group),
            isGroup: !!activeConversation.is_group,
            staffOptOut: includeSignature === false,
          });
          captionToSend = composed.caption;
          mediaSignature = composed.signature;
        }

        const sendLine =
          (effectiveSendInstance && effectiveSendInstance !== 'all' ? effectiveSendInstance : '') ||
          (selectedInstanceName && selectedInstanceName !== 'all' ? selectedInstanceName : '') ||
          activeConversation.line_id ||
          activeConversation.available_lines?.[0] ||
          '';
        if (!sendLine) {
          throw new Error('لم يتم تحديد خط إرسال صالح');
        }
        // إضافة متفائلة فورية للمحادثة
        const optimisticMsg: ChatMessage = {
          id: `sent-batch-${Date.now()}-${idx}`,
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: captionToSend || item.fileName,
          media_type: item.mediaType,
          media_url: item.previewUrl,
          file_name: item.fileName,
          file_size: item.sizeStr,
          sender_name: user.full_name,
          status: 'sending',
          line_id: sendLine,
          ts: Date.now(),
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, optimisticMsg]);

        const res = await fetch(`/api/evolution/instances/${sendLine}/media`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: activeConversation.chat_jid,
            mediaType: item.mediaType,
            mimeType: item.mimeType,
            media: item.base64,
            caption: captionToSend,
            ...(mediaSignature ? { signature: mediaSignature, staff_id: user?.id } : {}),
            fileName: item.fileName,
            quality: isHdQuality ? 'hd' : 'standard',
            ...(activeConversation.line_id ? { conversation_instance: activeConversation.line_id } : {}),
            ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setMessages((prev) => prev.filter((m) => m.id !== optimisticMsg.id));
          throw new Error(errData.error || `فشل إرسال ${item.fileName}`);
        }

        const sentData = await res.json().catch(() => null);
        const sentKeyId: string | undefined = sentData?.key?.id || undefined;

        // تحديث الحالة إلى 'sent' مع حفظ msg_key_id الحقيقي وبقاء media_url كاحتياطي
        setMessages((prev) =>
          prev.map((m) =>
            m.id === optimisticMsg.id
              ? { ...m, id: sentKeyId || m.id, msg_key_id: sentKeyId, status: 'sent' }
              : m
          )
        );

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  last_message_text: captionToSend || (item.mediaType === 'image' ? '📷 صورة' : `📄 ${item.fileName}`),
                  last_message_at: 'الآن',
                }
              : c
          )
        );
      }

      setBatchAttachments([]);
      setBatchCaption('');
      setMultiSendModalOpen(false);
    } catch (err: any) {
      toast({ title: `خطأ أثناء إرسال الدفعة: ${err.message}`, kind: 'error' });
    } finally {
      setIsSendingMedia(false);
    }
  };

  // --- معاينة مرفق مفرد من كائن ملف (اختيار/سحب/لصق) ---
  const openSingleFilePreview = (file: File) => {

    let mediaType: 'image' | 'document' | 'audio' | 'video' = 'document';
    if (file.type.startsWith('image/')) mediaType = 'image';
    else if (file.type.startsWith('audio/')) mediaType = 'audio';
    else if (file.type.startsWith('video/')) mediaType = 'video';

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      setSelectedAttachment({
        file,
        base64,
        previewUrl: URL.createObjectURL(file),
        mediaType,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        caption: '',
      });
      setAttachmentModalOpen(true);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  // --- معالجة اختيار ملف للإرفاق ---
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    openSingleFilePreview(file);
  };

  // --- إرسال المرفق عبر Evolution API ---
  const handleSendAttachment = async () => {
    if (!selectedAttachment || !activeConversation || isSendingMedia) return;

    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! لا يمكن إرسال المرفقات قبل إعادة الضبط.', kind: 'error', durationMs: 8000 });
      return;
    }

    // حارس الرد عبر الخطوط (21:14) — قبل أي إرسال
    const crossLine = await resolveCrossLineSend(effectiveSendInstance);
    if (!crossLine.proceed) return;

    setIsSendingMedia(true);
    try {
      // توقيع الوسائط (21:40): التعليق يُركَّب بالتوقيع كالنص تماماً
      let captionToSend = selectedAttachment.caption;
      let mediaSignature: string | undefined;
      if (buildSignature) {
        const composed = await composeMediaCaption({
          caption: captionToSend,
          line: effectiveSendInstance,
          staffId: user?.id,
          legacySignature: buildSignature(effectiveSendInstance, !!activeConversation.is_group),
          isGroup: !!activeConversation.is_group,
          staffOptOut: includeSignature === false,
        });
        captionToSend = composed.caption;
        mediaSignature = composed.signature;
      }
      const res = await fetch(`/api/evolution/instances/${effectiveSendInstance}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: activeConversation.chat_jid,
          mediaType: selectedAttachment.mediaType,
          mimeType: selectedAttachment.mimeType,
          media: selectedAttachment.base64,
          caption: captionToSend,
          ...(mediaSignature ? { signature: mediaSignature, staff_id: user?.id } : {}),
          fileName: selectedAttachment.fileName,
          ...(activeConversation.line_id ? { conversation_instance: activeConversation.line_id } : {}),
          ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
        }),
      });

      if (res.ok) {
        setConsecutiveErrors(0);
        const sentData = await res.json();
        const sentKeyId: string | undefined = sentData?.key?.id || undefined;
        const newMsg: ChatMessage = {
          id: sentKeyId || ('media-' + Date.now()),
          msg_key_id: sentKeyId,
          ts: Date.now(),
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: selectedAttachment.caption || (selectedAttachment.mediaType === `image` ? `📷 صورة` : `📄 ${selectedAttachment.fileName}`),
          media_type: selectedAttachment.mediaType,
          // للرسائل الصادرة المؤقتة: نستخدم blob URL مباشرةً حتى إعادة تحميل المحادثة
          media_url: sentKeyId ? undefined : selectedAttachment.previewUrl,
          file_name: selectedAttachment.fileName,
          sender_name: user.full_name,
          status: 'sent',
          line_id: effectiveSendInstance || selectedInstanceName,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, newMsg]);

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  last_message_text: selectedAttachment.caption || (selectedAttachment.mediaType === 'image' ? '📷 صورة' : `📄 ${selectedAttachment.fileName}`),
                  last_message_at: 'الآن',
                }
              : c
          )
        );

        setAttachmentModalOpen(false);
        setSelectedAttachment(null);
      } else {
        const errData = await res.json();
        toast({ title: `فشل إرسال المرفق: ${errData.error || res.statusText}`, kind: 'error' });
      }
    } catch (err: any) {
      toast({ title: `خطأ في الاتصال أثناء إرسال المرفق: ${err.message}`, kind: 'error' });
    } finally {
      setIsSendingMedia(false);
    }
  };

  // ─── بدء تسجيل الصوت الحي ───
  const handleStartVoiceRecording = async () => {
    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! لا يمكن التسجيل.', kind: 'error', durationMs: 8000 });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      audioChunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mr.start(200);
      setIsRecordingVoice(true);
    } catch (err: any) {
      toast({ title: `تعذر الوصول إلى الميكروفون: ${err.message || 'يرجى تفعيل صلاحية الميكروفون في المتصفح'}`, kind: 'error' });
    }
  };

  // ─── إلغاء تسجيل الصوت ───
  const handleCancelVoiceRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
      } catch (e) {}
    }
    setIsRecordingVoice(false);
    audioChunksRef.current = [];
  };

  // ─── إنهاء التسجيل وإرساله فوراً عبر واتساب ───
  const handleStopAndSendVoiceRecording = async () => {
    if (!mediaRecorderRef.current || !activeConversation) return;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);

    const mr = mediaRecorderRef.current;
    mr.onstop = async () => {
      try {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/ogg; codecs=opus' });
        mr.stream.getTracks().forEach((t) => t.stop());

        const reader = new FileReader();
        reader.onload = async () => {
          const fullBase64 = reader.result as string;
          const rawBase64 = fullBase64.includes(';base64,') ? fullBase64.split(';base64,')[1] : fullBase64;
          if (!rawBase64) return;

          // حارس الرد عبر الخطوط (21:14) — البصمة الصوتية ردٌّ كغيرها
          const crossLine = await resolveCrossLineSend(selectedInstanceName);
          if (!crossLine.proceed) return;

          setIsSendingMedia(true);
          try {
            const res = await fetch(`/api/evolution/instances/${selectedInstanceName}/media`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: activeConversation.chat_jid,
                mediaType: 'audio',
                mimeType: 'audio/ogg; codecs=opus',
                media: rawBase64,
                fileName: 'voice_note.ogg',
                ...(activeConversation.line_id ? { conversation_instance: activeConversation.line_id } : {}),
                ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
              }),
            });

            if (res.ok) {
              const resData = await res.json();
              setConsecutiveErrors(0);
              const sentKeyId: string | undefined = resData?.key?.id || undefined;
              const newMsg: ChatMessage = {
                id: sentKeyId || ('voice-' + Date.now()),
                msg_key_id: sentKeyId,
                ts: Date.now(),
                conversation_id: activeConversation.id,
                chat_jid: activeConversation.chat_jid,
                direction: 'out',
                body: '',
                media_type: 'audio',
                media_url: undefined,
                sender_name: user.full_name,
                status: 'sent',
                line_id: selectedInstanceName,
                created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
              };

              setMessages((prev) => [...prev, newMsg]);
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === activeConversation.id
                    ? { ...c, last_message_text: '🎵 تسجيل صوتي', last_message_at: 'الآن' }
                    : c
                )
              );
            } else {
              const err = await res.json();
              toast({ title: `فشل إرسال البصمة الصوتية: ${err.error || res.statusText}`, kind: 'error' });
            }
          } catch (err: any) {
            toast({ title: `خطأ أثناء إرسال التسجيل: ${err.message}`, kind: 'error' });
          } finally {
            setIsSendingMedia(false);
          }
        };
        reader.readAsDataURL(audioBlob);
      } catch (err: any) {
        toast({ title: `خطأ في معالجة الصوت: ${err.message}`, kind: 'error' });
      }
    };

    mr.stop();
    setIsRecordingVoice(false);
  };

  return {
    fileInputRef, attachmentModalOpen, setAttachmentModalOpen,
    selectedAttachment, setSelectedAttachment, isSendingMedia, setIsSendingMedia,
    isRecordingVoice, handleFileInputChange, handleSendAttachment,
    batchAttachments, setBatchAttachments, multiSendModalOpen, setMultiSendModalOpen,
    isHdQuality, setIsHdQuality, batchCaption, setBatchCaption,
    handleMultiFileInputChange, handleSendBatchAttachments,
    handleAppendBatchFiles, handleExternalFiles,
    handleStartVoiceRecording, handleCancelVoiceRecording, handleStopAndSendVoiceRecording,
  };
}
