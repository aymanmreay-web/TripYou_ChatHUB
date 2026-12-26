'use client';

/**
 * نافذة طلب ترخيص الوصول/الإسناد من المشرف — مستخرجة من
 * NativeChatInbox في WP10 على Dialog الموحّد بترويسة WindowHeader.
 * أنواع الطلب الخمسة ومنتقي هدف النقل والمبررات حرفياً كما كانت.
 */
import React from 'react';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';
import type { ConversationItem } from '../../../types';

export type RequestAccessType = 'read' | 'reply' | 'reassign' | 'participate' | 'transfer';

export interface RequestAccessDialogProps {
  setRequestAccessModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  requestAccessSent: boolean;
  requestAccessType: RequestAccessType;
  setRequestAccessType: React.Dispatch<React.SetStateAction<RequestAccessType>>;
  requestTransferTargetId: string;
  setRequestTransferTargetId: React.Dispatch<React.SetStateAction<string>>;
  availableStaff: { id: string; name: string; role: string }[];
  currentUserId: string | undefined;
  requestAccessReason: string;
  setRequestAccessReason: React.Dispatch<React.SetStateAction<string>>;
  requestAccessError: string | null;
  requestAccessSending: boolean;
  activeConversation: ConversationItem | null;
  submitAccessRequest: () => void;
}

export function RequestAccessDialog({
  setRequestAccessModalOpen, requestAccessSent, requestAccessType, setRequestAccessType,
  requestTransferTargetId, setRequestTransferTargetId, availableStaff, currentUserId,
  requestAccessReason, setRequestAccessReason, requestAccessError, requestAccessSending,
  activeConversation, submitAccessRequest,
}: RequestAccessDialogProps) {
  const user = { id: currentUserId };
  return (
  <Dialog open onClose={() => setRequestAccessModalOpen(false)} contained ariaLabel="طلب ترخيص الوصول" panelClassName="border border-[color-mix(in_srgb,var(--warn)_30%,transparent)] rounded-3xl p-6 max-w-md space-y-4 shadow-2xl text-right"
          title={
            <WindowHeader
              icon={<ShieldAlert className="h-5 w-5" />}
              tone="warn"
              title="طلب ترخيص وصول / إسناد"
              subtitle="يذهب الطلب للمشرف العام لاعتماده"
            />
          } >
      {requestAccessSent ? (
        <div className="p-4 rounded-2xl bg-[color-mix(in_srgb,var(--ok)_10%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[var(--ok)] text-center space-y-2">
          <CheckCircle2 className="w-7 h-7 mx-auto text-[var(--ok)]" />
          <p className="text-xs font-bold">تم إرسال طلب الترخيص والمبررات بنجاح!</p>
          <p className="text-[11px] text-n-400">
            تم إشعار الجهة المسؤولة بالطلب وسيتم فتح المحادثة تلقائياً فور اعتمادها.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          <p className="text-xs text-n-300 leading-relaxed">
            المحادثة المستهدفة: <strong className="text-[var(--text-main)] font-mono">{activeConversation?.title}</strong>
          </p>

          {/* خيارات نوع الطلب الثلاثية */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-[var(--accent)]">حدد نوع الصلاحية المطلوبة:</label>
            <div className="grid grid-cols-1 gap-1.5 text-xs">
              <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                requestAccessType === 'read' ? 'bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-[var(--accent)] text-[var(--ds-on-accent)]' : 'bg-n-950/50 border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] text-n-400 hover:text-n-200'
              }`}>
                <input
                  type="radio"
                  name="accessType"
                  value="read"
                  checked={requestAccessType === 'read'}
                  onChange={() => setRequestAccessType('read')}
                  className="text-[var(--accent)] focus:ring-0"
                />
                <div>
                  <span className="font-bold block">1. طلب قراءة فقط</span>
                  <span className="text-[10px] text-n-400">للاطلاع على السياق وسجل المحادثة دون إرسال</span>
                </div>
              </label>

              <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                requestAccessType === 'reply' ? 'bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-[var(--accent)] text-[var(--ds-on-accent)]' : 'bg-n-950/50 border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] text-n-400 hover:text-n-200'
              }`}>
                <input
                  type="radio"
                  name="accessType"
                  value="reply"
                  checked={requestAccessType === 'reply'}
                  onChange={() => setRequestAccessType('reply')}
                  className="text-[var(--accent)] focus:ring-0"
                />
                <div>
                  <span className="font-bold block">2. طلب قراءة وتعديل مؤقت</span>
                  <span className="text-[10px] text-n-400">للتدخل السريع والرد على استفسار عاجل</span>
                </div>
              </label>

              <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                requestAccessType === 'reassign' ? 'bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-[var(--accent)] text-[var(--ds-on-accent)]' : 'bg-n-950/50 border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] text-n-400 hover:text-n-200'
              }`}>
                <input
                  type="radio"
                  name="accessType"
                  value="reassign"
                  checked={requestAccessType === 'reassign'}
                  onChange={() => setRequestAccessType('reassign')}
                  className="text-[var(--accent)] focus:ring-0"
                />
                <div>
                  <span className="font-bold block">3. طلب إسناد كامل ودائم</span>
                  <span className="text-[10px] text-n-400">نقل مسؤولية العميل والمتابعة بالكامل إليك</span>
                </div>
              </label>

              <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                requestAccessType === 'participate' ? 'bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-[var(--accent)] text-[var(--ds-on-accent)]' : 'bg-n-950/50 border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] text-n-400 hover:text-n-200'
              }`}>
                <input
                  type="radio"
                  name="accessType"
                  value="participate"
                  checked={requestAccessType === 'participate'}
                  onChange={() => setRequestAccessType('participate')}
                  className="text-[var(--accent)] focus:ring-0"
                />
                <div>
                  <span className="font-bold block">4. طلب مشاركة بالمحادثة</span>
                  <span className="text-[10px] text-n-400">تنضم كمشارك نشط: ترى المحتوى وترد مع زميلك دون أن تصبح المسند إليه، وتبقى مشاركتك حتى بعد إسناد المحادثة لغيرك</span>
                </div>
              </label>

              <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                requestAccessType === 'transfer' ? 'bg-[color-mix(in_srgb,var(--accent)_60%,transparent)] border-[var(--accent)] text-[var(--ds-on-accent)]' : 'bg-n-950/50 border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] text-n-400 hover:text-n-200'
              }`}>
                <input
                  type="radio"
                  name="accessType"
                  value="transfer"
                  checked={requestAccessType === 'transfer'}
                  onChange={() => setRequestAccessType('transfer')}
                  className="text-[var(--accent)] focus:ring-0"
                />
                <div>
                  <span className="font-bold block">5. طلب نقل الإسناد إلى زميل</span>
                  <span className="text-[10px] text-n-400">تنتقل مسؤولية المحادثة ومتابعتها إلى الزميل الذي تختاره فور اعتماد المشرف، ويُوثَّق النقل في سجل المحادثة</span>
                </div>
              </label>
            </div>
          </div>

          {/* منتقي هدف النقل — من قائمة موظفي القاعدة نفسها (availableStaff) */}
          {requestAccessType === 'transfer' && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[var(--accent)]">الزميل المستهدف بالنقل:</label>
              <select
                value={requestTransferTargetId}
                onChange={(e) => setRequestTransferTargetId(e.target.value)}
                className="w-full text-xs p-2.5 bg-n-950 border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] rounded-xl text-[var(--ds-on-accent)] outline-none focus:border-[var(--accent)]"
              >
                <option value="">— اختر زميلاً —</option>
                {availableStaff.filter((s) => s.id && s.id !== user?.id).map((s) => (
                  <option key={s.id} value={s.id}>{s.name} — {s.role}</option>
                ))}
              </select>
            </div>
          )}

          {/* حقل كتابة المبررات وسبب الطلب */}
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-[var(--warn)]">سبب ومبررات الطلب (مهم لاعتماد المشرف):</label>
            <textarea
              value={requestAccessReason}
              onChange={(e) => setRequestAccessReason(e.target.value)}
              placeholder="اكتب هنا سبب طلبك بالتفصيل ليتمكن المشرف أو صاحب القفل من الموافقة..."
              className="w-full text-xs p-3 bg-n-950 border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] rounded-xl text-[var(--ds-on-accent)] outline-none focus:border-[var(--accent)] resize-none h-20 placeholder:text-n-600"
            />
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 pt-2">
        {!requestAccessSent ? (
          <div className="flex-1 space-y-2">
            {requestAccessError && (
              <div className="p-2 rounded-xl bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] text-[var(--bad)] text-[11px] font-bold text-center">
                {requestAccessError}
              </div>
            )}
            <Button
              variant="primary"
              onClick={submitAccessRequest}
              disabled={requestAccessSending || !activeConversation}
              className={`w-full h-auto py-2.5 text-[var(--ds-on-accent)] text-xs font-bold shadow-md shadow-[color-mix(in_srgb,var(--accent)_40%,transparent)] ${
                requestAccessSending
                  ? 'bg-n-600 cursor-not-allowed opacity-60'
                  : 'bg-gradient-to-r from-[var(--warn)] to-[var(--accent)] hover:from-[var(--warn)] hover:to-[var(--accent)]'
              }`}
            >
              {requestAccessSending ? '...جارٍ إرسال الطلب' : 'إرسال الطلب والمبررات الآن'}
            </Button>
          </div>
        ) : (
          <Button
            variant="primary"
            onClick={() => setRequestAccessModalOpen(false)}
            className="flex-1 h-auto py-2.5 bg-[var(--accent)] hover:bg-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-bold"
          >
            إغلاق
          </Button>
        )}
      </div>
  </Dialog>

  );
}
