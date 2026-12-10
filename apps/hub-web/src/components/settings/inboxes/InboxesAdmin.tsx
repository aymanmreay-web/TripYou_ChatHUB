'use client';

/**
 * مضيف «إدارة الصناديق» في مركز الإعدادات (إعادة هيكلة إدارة الصناديق) —
 * يحلّ محلّ تثبيت InboxPoliciesPanel في قسم inboxes بصفحة الإعدادات
 * (سطح المكتب). ثلاثة تبويبات يحرّكها ?tab= في العنوان (الافتراضي
 * «الصناديق») ويبدّلها الشريط الجانبي المتحول (InboxMgmtSidebar) عبر
 * lib/navigation/urlParams نفسه:
 * - «الصناديق» (المرحلة 2): InboxCardsTab + نافذة الصندوق الموحّدة.
 * - «إعدادات عامة» (المرحلة 3): GeneralSettingsTab — الافتراضي العام
 *   للإسناد ووضع التعلم، وحفظه بتأكيد يسمّي الصناديق الوارثة.
 * - «إعدادات مخصصة للصناديق» (المرحلة 3): CustomSettingsTab — ترويسة
 *   الصندوق مفتاح تبديل، وستة تبويبات داخلية في ?itab= واختيار الصندوق
 *   في ?inbox=.
 */
import React from 'react';
import { useUrlParam } from '../../../lib/navigation/urlParams';
import { InboxCardsTab } from './InboxCardsTab';
import { GeneralSettingsTab } from './GeneralSettingsTab';
import { CustomSettingsTab } from './CustomSettingsTab';

export function InboxesAdmin(_props: { isSuper: boolean }) {
  const tab = useUrlParam('tab');

  if (tab === 'general') return <GeneralSettingsTab />;
  if (tab === 'custom') return <CustomSettingsTab />;
  return <InboxCardsTab />;
}
