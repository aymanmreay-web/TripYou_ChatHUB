'use client';
/**
 * الهيكلية 1.3: «النظام والهوية» بفروعها المفصولة (عام/المظهر/
 * التحفيز/الهدوء/التكاملات/السلة) داخل هيكل القسم — زال ازدواج
 * سطح مركز الإعدادات وعمود SettingsNav من التدفق كلياً.
 */
import React from 'react';
import { SectionPage } from '../../../components/admin/SectionPage';
import { SystemSection } from '../../../components/shell/SystemSection';

export default function AdminSystemPage() {
  return (
    <SectionPage moduleKey="system">
      <SystemSection />
    </SectionPage>
  );
}
