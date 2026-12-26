'use client';

/**
 * جذر الصندوق ونقطة قرار شجرته الوحيدة (المرحلة صفر): فئة الجهاز
 * من الخادم، وكل شجرة تحمل بحزمة ديناميكية منفصلة فلا يحمل الجوال
 * كود اللابتوب ولا العكس. هذا الملف وحده يستورد الشجرتين وهو
 * الاستثناء الموثق الوحيد في بوابة منع الاستيراد العابر.
 */
import React from 'react';
import dynamic from 'next/dynamic';
import { useDeviceTree } from '../../mobile/PhoneSwitch';

const MobileInbox = dynamic(() => import('../../mobile/MobileInbox').then((m) => m.MobileInbox), {
  ssr: false,
});
const NativeChatInbox = dynamic(() => import('./NativeChatInbox').then((m) => m.NativeChatInbox), {
  ssr: false,
});

export function InboxRoot() {
  const tree = useDeviceTree();
  if (tree === null) {
    return <div className="min-h-[50dvh] bg-[var(--bg-main)]" aria-hidden="true" />;
  }
  return tree === 'mobile' ? <MobileInbox /> : <NativeChatInbox />;
}
