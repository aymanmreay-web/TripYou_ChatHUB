'use client';

/**
 * نافذة «الرقم غير متواجد في المجموعة / يلزم إذن» — مستخرجة من
 * NativeChatInbox في WP10 على Dialog الموحّد بترويسة WindowHeader.
 * الخيارات والمنطق حرفياً كما كانا (اختيار خط آخر، تصرف المدير الأعلى
 * المباشر، أو رفع طلب للمشرف) — الحالة والمعالجات من الأب بنفس الأسماء.
 */
import React from 'react';
import { Ban, PhoneCall, ShieldAlert, Users, Zap } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';
import { toast } from '../../common/Toaster';
import type { ConversationItem } from '../../../types';

export interface LineBlockDialogProps {
  lineBlockModal: { line: string; reason: string };
  setLineBlockModal: React.Dispatch<React.SetStateAction<{ line: string; reason: string } | null>>;
  getLineDisplayTitle: (name: string) => string;
  activeConversation: ConversationItem | null;
  lastIncomingLine: string | null;
  allowedSendInstances: { name: string }[];
  sendLineStatus: Map<string, { allowed: boolean; reason: string }>;
  setSendingLineInstance: React.Dispatch<React.SetStateAction<string>>;
  isSuperAdmin: boolean;
  setConvGrants: React.Dispatch<React.SetStateAction<Set<string>>>;
  submitPermissionRequest: (type: 'assignment' | 'read' | 'read_write' | 'line_reply' | 'group_join', lineName?: string) => void;
  reqSentType: string;
}

export function LineBlockDialog({
  lineBlockModal, setLineBlockModal, getLineDisplayTitle, activeConversation,
  lastIncomingLine, allowedSendInstances, sendLineStatus, setSendingLineInstance,
  isSuperAdmin, setConvGrants, submitPermissionRequest, reqSentType,
}: LineBlockDialogProps) {
  const router = useRouter();
  return (
  <Dialog
    open
    onClose={() => setLineBlockModal(null)}
    contained
    ariaLabel="تنبيه خط الإرسال"
    panelClassName="border border-[color-mix(in_srgb,var(--warn)_50%,transparent)] rounded-2xl max-w-md p-6 space-y-4 text-right"
          title={
            <WindowHeader
              icon={<Ban className="h-5 w-5" />}
              tone="warn"
              title={
                lineBlockModal.reason.includes('عضو')
                  ? `🚫 الرقم «${getLineDisplayTitle(lineBlockModal.line)}» ليس عضواً في المجموعة`
                  : `⚠️ الرقم «${getLineDisplayTitle(lineBlockModal.line)}» يحتاج إذن الإرسال`
              }
              subtitle={<bdi dir="ltr">{lineBlockModal.line}</bdi>}
            />
          }
  >
    <p className="text-xs text-n-300 leading-relaxed bg-[color-mix(in_srgb,var(--warn)_30%,transparent)] p-3 rounded-xl border border-[color-mix(in_srgb,var(--warn)_40%,transparent)]">
      {lineBlockModal.reason.includes('عضو')
        ? `الخط «${getLineDisplayTitle(lineBlockModal.line)}» غير مشارك في مجموعة «${activeConversation?.title}». واتساب لا يسمح بالإرسال إلى مجموعة إلا من رقم عضو فيها. اختر رقماً آخر مشاركاً، أو اطلب إضافة هذا الرقم.`
        : `العميل تواصل عبر «${getLineDisplayTitle(lastIncomingLine || activeConversation?.line_id || '')}». الرد من رقم مختلف قد يُربك العميل أو يتسبب في رفضه للرسالة. يلزم إذن صريح من المدير.`}
    </p>

    <div className="flex flex-col gap-2 pt-1">
      {/* الخيار الأول: اختيار خط آخر مناسب */}
      <Button
        variant="primary"
        onClick={() => {
          const firstAllowed = allowedSendInstances.find((i) => sendLineStatus.get(i.name)?.allowed);
          if (firstAllowed) {
            setSendingLineInstance(firstAllowed.name);
            toast({ title: `✅ تم اختيار: ${getLineDisplayTitle(firstAllowed.name)}`, kind: 'success' });
          } else {
            toast({ title: 'لا يوجد خط آخر متاح حالياً', kind: 'error' });
          }
          setLineBlockModal(null);
        }}
        className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-[var(--accent)] hover:bg-[var(--accent)] text-[var(--ds-on-accent)] gap-2"
      >
        <PhoneCall className="w-4 h-4" />
        {lineBlockModal.reason.includes('عضو') ? 'اختيار رقم آخر مشارك في المجموعة' : 'العودة لخط الوارد الأصلي (موصى به)'}
      </Button>

      {/* الخيار الثاني: super_admin → تصرف مباشر | الموظف → رفع طلب */}
      {isSuperAdmin ? (
        lineBlockModal.reason.includes('عضو') ? (
          <Button
            variant="primary"
            onClick={() => {
              // super_admin: فتح صفحة إدارة المجموعة مباشرة
              router.push(`/module/groups?group=${encodeURIComponent(activeConversation?.chat_jid || '')}`);
              setLineBlockModal(null);
            }}
            className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-[color-mix(in_srgb,var(--ok)_90%,transparent)] hover:bg-[var(--ok)] text-[var(--ds-on-accent)] gap-2"
          >
            <Users className="w-4 h-4" />
            إضافة الرقم للمجموعة مباشرة (صلاحية مدير أعلى)
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              // super_admin: منح إذن فوري لنفسه
              if (activeConversation) {
                const grantKey = `${activeConversation.chat_jid}|${lineBlockModal.line}`;
                setConvGrants((prev) => new Set(Array.from(prev).concat([grantKey])));
                setSendingLineInstance(lineBlockModal.line);
                toast({ title: `✅ منحت نفسك إذن الإرسال من «${getLineDisplayTitle(lineBlockModal.line)}»`, kind: 'success' });
              }
              setLineBlockModal(null);
            }}
            className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-[color-mix(in_srgb,var(--ok)_90%,transparent)] hover:bg-[var(--ok)] text-[var(--ds-on-accent)] gap-2"
          >
            <Zap className="w-4 h-4" />
            منح إذن الإرسال الآن (صلاحية مدير أعلى)
          </Button>
        )
      ) : lineBlockModal.reason.includes('عضو') ? (
        <Button
          variant="primary"
          onClick={() => {
            submitPermissionRequest('group_join', lineBlockModal.line);
            setLineBlockModal(null);
          }}
          disabled={reqSentType === 'group_join-sending' || reqSentType === 'group_join-sent'}
          className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-[color-mix(in_srgb,var(--warn)_90%,transparent)] hover:bg-[var(--warn)] disabled:opacity-60 text-[var(--ds-on-accent)] gap-2"
        >
          <ShieldAlert className="w-4 h-4" />
          {reqSentType === 'group_join-sent' ? '✅ تم إرسال طلب الانضمام' : 'رفع طلب للمشرف لضم هذا الرقم إلى المجموعة'}
        </Button>
      ) : (
        <Button
          variant="primary"
          onClick={() => {
            submitPermissionRequest('line_reply', lineBlockModal.line);
            setLineBlockModal(null);
          }}
          disabled={reqSentType === 'line_reply-sending' || reqSentType === 'line_reply-sent'}
          className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-[color-mix(in_srgb,var(--warn)_90%,transparent)] hover:bg-[var(--warn)] disabled:opacity-60 text-[var(--ds-on-accent)] gap-2"
        >
          <ShieldAlert className="w-4 h-4" />
          {reqSentType === 'line_reply-sent' ? '✅ تم إرسال طلب الإذن' : 'طلب ترخيص الرد من هذا الخط من المدير'}
        </Button>
      )}

      <Button
        variant="secondary"
        onClick={() => setLineBlockModal(null)}
        className="w-full h-auto px-4 py-2 text-xs"
      >
        إلغاء
      </Button>
    </div>
  </Dialog>


  );
}
