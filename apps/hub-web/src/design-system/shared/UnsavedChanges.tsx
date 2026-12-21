/**
 * @task حارس تغييرات غير محفوظة: شارة بجانب الحفظ، تأكيد موحد عند
 * محاولة المغادرة، وتنبيه المتصفح عند إغلاق الصفحة. خطاف محلي في shared.
 */
'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog } from '../windows/Dialog';
import { Badge } from './Badge';
import { Button } from './Button';

export interface UnsavedGuard {
  isDirty: boolean;
  confirmOpen: boolean;
  /** اطلب المغادرة: ينفذ فوراً إن لا تغييرات، وإلا يفتح التأكيد الموحد. */
  requestLeave: (action: () => void) => void;
  confirmLeave: () => void;
  cancelLeave: () => void;
}

export function useUnsavedChangesGuard(isDirty: boolean): UnsavedGuard {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pendingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const requestLeave = useCallback((action: () => void) => {
    if (!isDirty) { action(); return; }
    pendingRef.current = action;
    setConfirmOpen(true);
  }, [isDirty]);

  const confirmLeave = useCallback(() => {
    setConfirmOpen(false);
    const action = pendingRef.current;
    pendingRef.current = null;
    action?.();
  }, []);

  const cancelLeave = useCallback(() => {
    setConfirmOpen(false);
    pendingRef.current = null;
  }, []);

  return { isDirty, confirmOpen, requestLeave, confirmLeave, cancelLeave };
}

/** شارة تظهر بجانب زر الحفظ فقط عند وجود تغييرات غير محفوظة. */
export function UnsavedBadge({ isDirty }: { isDirty: boolean }) {
  if (!isDirty) return null;
  return <Badge tone="danger">غير محفوظ</Badge>;
}

export interface UnsavedConfirmProps {
  guard: UnsavedGuard;
  /** إجراء حفظ اختياري يظهر كخيار أول في التأكيد. */
  onSave?: () => void;
  children?: ReactNode;
}

/** نافذة التأكيد الموحدة للمغادرة مع تغييرات غير محفوظة. */
export function UnsavedConfirm({ guard, onSave }: UnsavedConfirmProps) {
  return (
    <Dialog
      open={guard.confirmOpen}
      onClose={guard.cancelLeave}
      title="تغييرات غير محفوظة"
      size="sm"
      footer={(
        <>
          {onSave ? (
            <Button
              variant="primary"
              onClick={() => { onSave(); guard.confirmLeave(); }}
            >
              حفظ ومغادرة
            </Button>
          ) : null}
          <Button variant="danger" onClick={guard.confirmLeave}>مغادرة دون حفظ</Button>
          <Button variant="secondary" onClick={guard.cancelLeave}>البقاء</Button>
        </>
      )}
    >
      <p className="text-base" style={{ color: 'var(--ds-text-muted)' }}>
        توجد تغييرات لم تُحفظ بعد. المغادرة الآن تفقدها.
      </p>
    </Dialog>
  );
}
