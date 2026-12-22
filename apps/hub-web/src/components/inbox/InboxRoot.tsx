'use client';

/**
 * جذر الصندوق (PWA-1): عند عروض الهاتف (< lg) تُعرض تجربة الجوال
 * (قائمة/محادثة FOUNDATIONS) وعند عروض سطح المكتب يبقى NativeChatInbox
 * كما هو بلا أي تغيير. التبديل بعد التركيب فقط (matchMedia) حتى لا
 * يحدث عدم تطابق ترطيب — وقبل الحسم تُعرض خلفية الثيم كما يفعل
 * AppShell أثناء المصادقة.
 */
import React from 'react';
import { InboxV2Workspace } from '../inbox-v2/InboxV2Workspace';

export function InboxRoot() {
  return <InboxV2Workspace />;
}
