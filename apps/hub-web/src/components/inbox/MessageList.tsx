'use client';

/**
 * منطقة رسائل المحادثة (بوابات الوصول + قائمة الفقاعات) — مستخرجة حرفياً
 * من NativeChatInbox (المرحلة 8، القسم 14). نقل شكلي فقط بنفس السلوك:
 * بوابات PIN/الاقتناص/الزميل، التحميل، الفراغ، وخريطة الفقاعات كما هي،
 * والحالة والمنطق في الأب يُمرَّران كخصائص بنفس الأسماء الأصلية.
 */
import React from 'react';
import {
  CheckCircle2, Loader2, Lock, ShieldAlert, Unlock, UserPlus,
} from 'lucide-react';
import type { ChatMessage, ConversationItem } from '../../types';
import { MessageBubble, MessageBubbleActions } from './MessageBubble';

export interface MessageListProps {
  messagesContainerRef: React.MutableRefObject<HTMLDivElement | null>;
  handleMessagesScroll: () => void;
  messagesEndRef: React.MutableRefObject<HTMLDivElement | null>;
  activeConversation: ConversationItem | null;
  lockedChatsPinMap: Record<string, string>;
  unlockedSessionChats: Record<string, boolean>;
  isSuperAdmin: boolean;
  contentAccess: string;
  reqSentType: string;
  submitPermissionRequest: (type: 'assignment' | 'read' | 'read_write' | 'line_reply' | 'group_join', lineName?: string) => any;
  setPinError: React.Dispatch<React.SetStateAction<string>>;
  setPinInput: React.Dispatch<React.SetStateAction<string>>;
  setPinModalMode: React.Dispatch<React.SetStateAction<'set' | 'unlock'>>;
  setPinModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setRequestAccessSent: React.Dispatch<React.SetStateAction<boolean>>;
  setRequestAccessSending: React.Dispatch<React.SetStateAction<boolean>>;
  setRequestAccessError: React.Dispatch<React.SetStateAction<string | null>>;
  setRequestAccessReason: React.Dispatch<React.SetStateAction<string>>;
  setRequestAccessType: React.Dispatch<React.SetStateAction<'read' | 'reply' | 'reassign'>>;
  setRequestAccessModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  loadingMessages: boolean;
  messages: ChatMessage[];
  favoriteMsgIds: Set<string>;
  msgSelectionMode: boolean;
  selectedMsgIds: Set<string>;
  bubbleActions: MessageBubbleActions;
  selectedInstanceName: string;
}

export function MessageList({
  messagesContainerRef, handleMessagesScroll, messagesEndRef,
  activeConversation, lockedChatsPinMap, unlockedSessionChats, isSuperAdmin,
  contentAccess, reqSentType, submitPermissionRequest,
  setPinError, setPinInput, setPinModalMode, setPinModalOpen,
  setRequestAccessSent, setRequestAccessSending, setRequestAccessError,
  setRequestAccessReason, setRequestAccessType, setRequestAccessModalOpen,
  loadingMessages, messages, favoriteMsgIds, msgSelectionMode,
  selectedMsgIds, bubbleActions, selectedInstanceName,
}: MessageListProps) {
  return (
    <div ref={messagesContainerRef} onScroll={handleMessagesScroll} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3.5 bg-[var(--bg-main)]">
      {/* ══════════════════════════════════════════════════════════════
          🔐 بوابة الأمان — مبنية على contentAccess (قرار المالك)
          ══════════════════════════════════════════════════════════════ */}
      {activeConversation && lockedChatsPinMap[activeConversation.id] && !unlockedSessionChats[activeConversation.id] && !isSuperAdmin ? (
        /* 🔒 PIN Lock — محادثة مقفلة بكلمة سر */
        <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <Lock className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-bold text-[var(--text-main)]">هذه المحادثة مشفرة ومقفلة برمز أمان PIN</h3>
            <p className="text-xs text-[var(--text-muted)]">
              تم قفل محتوى هذه المحادثة لحماية خصوصية البيانات. طلب فتح القفل يذهب حصراً للموظف الذي قام بقفلها، أو يمكنك إدخال الرمز السري إذا كنت تملكه.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              onClick={() => {
                setPinError('');
                setPinInput('');
                setPinModalMode('unlock');
                setPinModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-lg shadow-purple-900/40 transition-all"
            >
              <Unlock className="w-4 h-4" />
              <span>إدخال رمز PIN لفك القفل</span>
            </button>
            <button
              onClick={() => {
                setRequestAccessSent(false);
                setRequestAccessSending(false);
                setRequestAccessError(null);
                setRequestAccessReason('');
                setRequestAccessType('read');
                setRequestAccessModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium border border-slate-700 transition-all"
            >
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <span>طلب فك القفل من صاحب القفل</span>
            </button>
          </div>
        </div>
      ) : activeConversation && contentAccess === 'unassigned_locked' ? (
        /* 🟢 بوابة الاقتناص — محادثة شاغرة بلا إسناد (للموظف العادي فقط) */
        <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Unlock className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-2">
            <h3 className="text-base font-bold text-[var(--text-main)]">محادثة جديدة غير مسندة</h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              هذه المحادثة متاحة ولم تُسنَد لأحد بعد. يمكنك اقتناصها وإسنادها لنفسك، أو طلب إذن قراءة فقط من المشرف.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {reqSentType === 'assignment-sent' ? (
              <div className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>تم إرسال طلب الاقتناص — بانتظار موافقة المشرف</span>
              </div>
            ) : (
              <button
                disabled={reqSentType === 'assignment-sending'}
                onClick={() => submitPermissionRequest('assignment')}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 text-white text-xs font-bold shadow-lg shadow-emerald-900/40 transition-all"
              >
                <UserPlus className="w-4 h-4" />
                <span>🙋 اقتناص المحادثة وإسنادها لي</span>
              </button>
            )}
            {reqSentType === 'read-sent' ? (
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-300 text-xs">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تم إرسال طلب إذن القراءة</span>
              </div>
            ) : (
              <button
                disabled={reqSentType === 'read-sending'}
                onClick={() => submitPermissionRequest('read')}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-300 text-xs font-medium border border-slate-700 transition-all"
              >
                <ShieldAlert className="w-4 h-4 text-blue-400" />
                <span>👁️ طلب إذن قراءة فقط من المشرف</span>
              </button>
            )}
          </div>
        </div>
      ) : activeConversation && contentAccess === 'shell' && !unlockedSessionChats[activeConversation.id] ? (
        /* 🛡️ بوابة الزميل — محادثة مسندة لشخص آخر */
        <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-center p-6 space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-2">
            <h3 className="text-base font-bold text-[var(--text-main)]">المحادثة قيد المتابعة بواسطة زميل</h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              هذه المحادثة مسندة حالياً للموظف{' '}
              <strong className="text-amber-300 font-semibold">{activeConversation.assigned_staff_name}</strong>.{' '}
              محتوى الرسائل محجوب لمنع تضارب الردود. يمكنك تقديم طلب رسمي للمشرف للاطلاع أو الاستلام.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {reqSentType === 'read-sent' || reqSentType === 'read_write-sent' ? (
              <div className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>تم إرسال طلبك — بانتظار رد المشرف</span>
              </div>
            ) : (
              <>
                <button
                  disabled={reqSentType.endsWith('-sending')}
                  onClick={() => submitPermissionRequest('read')}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-purple-600 hover:from-amber-500 hover:to-purple-500 disabled:opacity-60 text-white text-xs font-bold shadow-lg shadow-purple-900/40 transition-all"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>👁️ طلب إذن الاطلاع فقط</span>
                </button>
                <button
                  disabled={reqSentType.endsWith('-sending')}
                  onClick={() => submitPermissionRequest('assignment')}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-300 text-xs font-medium border border-slate-700 transition-all"
                >
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  <span>🔁 طلب نقل الإسناد إليّ</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : loadingMessages ? (
        <div className="flex flex-col items-center justify-center h-48 text-[var(--text-muted)] gap-2">
          <Loader2 className="w-6 h-6 text-purple-400 animate-spin" />
          <span className="text-xs">جاري تحميل سجل الرسائل الفعلي...</span>
        </div>
      ) : messages.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 text-[var(--text-muted)] text-xs">
          <span>لا توجد رسائل سابقة في هذه المحادثة</span>
        </div>
      ) : (
        messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            msg={msg}
            convTitle={activeConversation?.title}
            convLineId={activeConversation?.line_id}
            convIsGroup={!!activeConversation?.is_group}
            fallbackInstance={selectedInstanceName}
            isFavorite={favoriteMsgIds.has(msg.id)}
            selectionMode={msgSelectionMode}
            isSelected={selectedMsgIds.has(msg.id)}
            actions={bubbleActions}
          />
        ))
      )}
      <div ref={messagesEndRef} />
    </div>
  );
}
