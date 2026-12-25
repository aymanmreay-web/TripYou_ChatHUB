'use client';

/**
 * جذر الصندوق (PWA-1): عند عروض الهاتف (< lg) تُعرض تجربة الجوال
 * (قائمة/محادثة FOUNDATIONS) وعند عروض سطح المكتب يبقى NativeChatInbox
 * كما هو بلا أي تغيير. التبديل بعد التركيب فقط (matchMedia) حتى لا
 * يحدث عدم تطابق ترطيب — وقبل الحسم تُعرض خلفية الثيم كما يفعل
 * AppShell أثناء المصادقة.
 */
import React from 'react';
import { NativeChatInbox } from './NativeChatInbox';
import { MobileInbox } from '../mobile/MobileInbox';
import { usePhoneWidth } from '../../lib/pwa/usePhoneWidth';

export function InboxRoot() {
  const isPhone = usePhoneWidth();
  if (isPhone === null) {
    return <div className="min-h-[50dvh] bg-[var(--bg-main)]" aria-hidden="true" />;
  }
  return isPhone ? <MobileInbox /> : <NativeChatInbox />;
}
