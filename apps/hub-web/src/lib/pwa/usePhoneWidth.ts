'use client';

/**
 * كشف عرض الهاتف (< lg = نقطة تحوّل سطح المكتب في Tailwind).
 * يعيد null قبل الحسم بعد التركيب حتى لا يحدث عدم تطابق ترطيب —
 * المستهلك يعرض خلفية الثيم أثناءها كما يفعل AppShell.
 */
import { useEffect, useState } from 'react';

export const PHONE_QUERY = '(max-width: 1023.5px)';

export function usePhoneWidth(): boolean | null {
  const [isPhone, setIsPhone] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sync = () => setIsPhone(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return isPhone;
}
