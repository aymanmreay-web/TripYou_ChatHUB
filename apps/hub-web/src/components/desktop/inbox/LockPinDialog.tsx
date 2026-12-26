'use client';

/**
 * نافذة قفل/فك قفل المحادثة (LOCK-DB) — مستخرجة من NativeChatInbox في
 * WP10 على Dialog الموحّد بترويسة WindowHeader. منطق الرمز/البصمة
 * والإزالة النهائية حرفياً كما كان — الحالة والمعالجات من الأب.
 */
import React from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { Button } from '../../ui';

export interface LockPinDialogProps {
  pinModalMode: 'setup' | 'unlock';
  pinModalBulk: boolean;
  closePinModal: () => void;
  lockIdentity: { pin_set: boolean; credentials: unknown[] };
  pinInput: string;
  setPinInput: React.Dispatch<React.SetStateAction<string>>;
  pinConfirmInput: string;
  setPinConfirmInput: React.Dispatch<React.SetStateAction<string>>;
  pinError: string;
  setPinError: React.Dispatch<React.SetStateAction<string>>;
  pinBusy: boolean;
  handlePinSetupConfirm: () => void;
  /** مهمة 9: تعيين الرمز مع تسجيل بصمة الجهاز (تظهر عند دعم الجهاز فقط) */
  handlePinSetupWithFingerprint?: () => void;
  fingerprintAvailable?: boolean;
  /** مهمة 9: من فكّ القفل بلا هوية — التبديل إلى إعداد رمز يفكّ بعدها */
  onRequestSetupFromUnlock?: () => void;
  handlePinUnlockConfirm: () => void;
  handleFingerprintUnlock: () => void;
  handleRemoveLockWithPin: () => void;
  handleRemoveLockWithFingerprint: () => void;
}

export function LockPinDialog({
  pinModalMode, pinModalBulk, closePinModal, lockIdentity,
  pinInput, setPinInput, pinConfirmInput, setPinConfirmInput,
  pinError, setPinError, pinBusy,
  handlePinSetupConfirm, handlePinUnlockConfirm, handleFingerprintUnlock,
  handleRemoveLockWithPin, handleRemoveLockWithFingerprint,
  handlePinSetupWithFingerprint, fingerprintAvailable, onRequestSetupFromUnlock,
}: LockPinDialogProps) {
  return (
  <Dialog open onClose={closePinModal} contained ariaLabel="قفل المحادثة" panelClassName="border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] rounded-3xl p-6 max-w-sm space-y-4 shadow-2xl"
          title={
            <WindowHeader
              icon={<Lock className="h-5 w-5" />}
              title={pinModalMode === 'setup' ? 'تعيين رمز قفل شخصي' : 'فك قفل المحادثة'}
              subtitle={
                pinModalMode === 'setup'
                  ? 'رمز واحد لكل محادثاتك المقفلة — يُحفظ مشفّراً على الخادم ويعمل على كل أجهزتك'
                  : 'فكّ القفل يفتح المحادثة 30 دقيقة ثم تُقفل تلقائياً'
              }
            />
          } >
      <div className="space-y-2">
        {(pinModalMode === 'setup' || lockIdentity.pin_set) && (
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value.replace(/\D/g, ''));
              setPinError('');
            }}
            placeholder={pinModalMode === 'setup' ? 'الرمز الجديد (4–6 أرقام)' : 'أدخل رمز قفلك الشخصي...'}
            aria-label="رمز القفل"
            className="w-full text-center tracking-[0.5em] text-lg font-mono py-2.5 px-4 bg-n-950 border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] rounded-xl text-[var(--ds-on-accent)] outline-none focus:border-[var(--accent)] transition-colors"
            autoFocus
          />
        )}
        {pinModalMode === 'setup' && (
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinConfirmInput}
            onChange={(e) => {
              setPinConfirmInput(e.target.value.replace(/\D/g, ''));
              setPinError('');
            }}
            placeholder="تأكيد الرمز الجديد"
            aria-label="تأكيد رمز القفل"
            className="w-full text-center tracking-[0.5em] text-lg font-mono py-2.5 px-4 bg-n-950 border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] rounded-xl text-[var(--ds-on-accent)] outline-none focus:border-[var(--accent)] transition-colors"
          />
        )}
        {pinModalMode === 'unlock' && !lockIdentity.pin_set && lockIdentity.credentials.length === 0 && (
          <div className="space-y-2">
            <p className="text-xs text-n-300 text-center leading-relaxed">
              هذه المحادثة مقفلة لكن حسابك بلا رمز قفل ولا بصمة مسجّلة — عيّن رمزاً الآن وسيُفكّ قفلها به فوراً، ولن تُقفل محادثة لك بعدها دون وسيلة فتح تعرفها.
            </p>
            {onRequestSetupFromUnlock && (
              <Button
                variant="primary"
                onClick={onRequestSetupFromUnlock}
                disabled={pinBusy}
                className="w-full h-auto py-2.5 bg-[var(--accent)] hover:bg-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-bold shadow-md shadow-[color-mix(in_srgb,var(--accent)_30%,transparent)]"
              >
                تعيين رمز قفل الآن وفكّ القفل
              </Button>
            )}
          </div>
        )}
        {pinModalMode === 'unlock' && !lockIdentity.pin_set && lockIdentity.credentials.length > 0 && (
          <p className="text-xs text-n-300 text-center leading-relaxed">
            لا رمز قفل معيّناً لحسابك — فكّ ببصمتك أدناه.
          </p>
        )}
        {pinError && <p className="text-xs text-[var(--bad)] text-center font-medium">{pinError}</p>}
      </div>

      {pinModalMode === 'setup' ? (
        <div className="space-y-2 pt-2">
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              onClick={() => void handlePinSetupConfirm()}
              disabled={pinBusy}
              className="flex-1 h-auto py-2.5 bg-[var(--accent)] hover:bg-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-bold shadow-md shadow-[color-mix(in_srgb,var(--accent)_30%,transparent)]"
            >
              {pinModalBulk ? 'تعيين الرمز وقفل المحدد' : 'تعيين الرمز وقفل المحادثة'}
            </Button>
            <Button
              variant="secondary"
              onClick={closePinModal}
              className="h-auto px-4 py-2.5 text-xs"
            >
              إلغاء
            </Button>
          </div>
          {fingerprintAvailable && lockIdentity.credentials.length === 0 && handlePinSetupWithFingerprint && (
            <Button
              variant="secondary"
              onClick={() => void handlePinSetupWithFingerprint()}
              disabled={pinBusy}
              className="w-full h-auto py-2.5 text-xs font-bold"
            >
              <Fingerprint className="w-4 h-4" />
              تعيين الرمز + تسجيل بصمة هذا الجهاز
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2 pt-2">
          <div className="flex items-center gap-2">
            {lockIdentity.pin_set && (
              <Button
                variant="primary"
                onClick={() => void handlePinUnlockConfirm()}
                disabled={pinBusy}
                className="flex-1 h-auto py-2.5 bg-[var(--accent)] hover:bg-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-bold shadow-md shadow-[color-mix(in_srgb,var(--accent)_30%,transparent)]"
              >
                فك القفل بالرمز
              </Button>
            )}
            {lockIdentity.credentials.length > 0 && (
              <Button
                variant={lockIdentity.pin_set ? 'secondary' : 'primary'}
                onClick={() => void handleFingerprintUnlock()}
                disabled={pinBusy}
                className="flex-1 h-auto py-2.5 text-xs font-bold"
              >
                <Fingerprint className="w-4 h-4" />
                فك القفل بالبصمة
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={closePinModal}
              className="h-auto px-4 py-2.5 text-xs"
            >
              إلغاء
            </Button>
          </div>
          <div className="flex items-center justify-center gap-2">
            {lockIdentity.pin_set && (
              <Button
                variant="ghost"
                onClick={() => void handleRemoveLockWithPin()}
                disabled={pinBusy}
                className="h-auto px-3 py-1.5 text-[11px] text-[var(--bad)] hover:text-[var(--bad)]"
              >
                إزالة القفل نهائياً (بالرمز المدخل)
              </Button>
            )}
            {lockIdentity.credentials.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => void handleRemoveLockWithFingerprint()}
                disabled={pinBusy}
                className="h-auto px-3 py-1.5 text-[11px] text-[var(--bad)] hover:text-[var(--bad)]"
              >
                إزالة القفل نهائياً (بالبصمة)
              </Button>
            )}
          </div>
        </div>
      )}
  </Dialog>

  );
}
