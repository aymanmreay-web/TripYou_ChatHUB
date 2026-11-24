'use client';

/**
 * جذر الصندوق (PWA-1): عند عروض الهاتف (< lg) تُعرض تجربة الجوال
 * (قائمة/محادثة FOUNDATIONS) وعند عروض سطح المكتب يبقى NativeChatInbox
 * كما هو بلا أي تغيير. التبديل بعد التركيب فقط (matchMedia) حتى لا
 * يحدث عدم تطابق ترطيب — وقبل الحسم تُعرض خلفية الثيم كما يفعل
 * AppShell أثناء المصادقة.
 */
import React, { useEffect, useState } from 'react';
import { NativeChatInbox } from './NativeChatInbox';
import { MobileInbox } from '../mobile/MobileInbox';

const PHONE_QUERY = '(max-width: 1023.5px)';

export function InboxRoot() {
  const [isPhone, setIsPhone] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sync = () => setIsPhone(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  if (isPhone === null) {
    return <div className="min-h-[50dvh] bg-[var(--bg-main)]" aria-hidden="true" />;
  }
  return isPhone ? <MobileInbox /> : <NativeChatInbox />;
}
