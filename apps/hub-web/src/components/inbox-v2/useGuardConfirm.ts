/**
 * @task تأكيد حارس الإرسال الخادمي في واجهة المحادثات الجديدة
 * ساعات الهدوء والرد عبر الخطوط يطلبان تأكيداً صريحاً: ورقة التأكيد
 * الموحدة ask() ثم إعادة الإرسال بعلم التأكيد، ورسالة الخادم تظهر
 * كما هي عند أي منع آخر فلا فشل صامت ولا رسالة عامة مضللة.
 */
'use client';

import { useCallback } from 'react';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { sendErrorOf, type SendConfirmFlags } from '../../lib/inbox-v2/api';

export function useGuardConfirm() {
  const { ask } = useOverlay();

  const withGuardConfirm = useCallback(async (
    attempt: (flags?: SendConfirmFlags) => Promise<Response>,
  ): Promise<Response> => {
    let res = await attempt();
    if (res.ok) return res;
    const { code, error } = await sendErrorOf(res);
    if (code !== 'quiet_hours' && code !== 'cross_line_confirm_required') return res;
    const verdict = await ask({
      title: code === 'quiet_hours' ? 'ساعات الهدوء نشطة' : 'الرد من خط آخر',
      body: error || 'يحتاج الإرسال تأكيداً صريحاً.',
      confirmLabel: 'تأكيد الإرسال',
      danger: code !== 'quiet_hours',
    });
    if (!verdict.confirmed) return res;
    res = await attempt(code === 'quiet_hours'
      ? { overrideQuiet: true } : { crossLineConfirmed: true });
    return res;
  }, [ask]);

  const sendFailed = useCallback(async (res: Response, fallback: string) => {
    const { error } = await sendErrorOf(res);
    notify({ kind: 'error', title: error || fallback });
  }, []);

  return { withGuardConfirm, sendFailed };
}
