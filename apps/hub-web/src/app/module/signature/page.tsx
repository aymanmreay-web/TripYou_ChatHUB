'use client';

import React from 'react';
import { AppShell } from '../../../components/layout/AppShell';
import { SignaturePolicyPanel } from '../../../components/signatures/SignaturePolicyPanel';

/**
 * صفحة إدارة التواقيع (HUB-102) — أُعيد بناؤها فوق نموذج السياسة الموحد:
 * سياسة عامة واحدة (إلزام/سماحات/أدوار) + معاينة بنفس composeSignature.
 *
 * الصفحة السابقة (661 سطراً) كانت تبدأ ببيانات موظفين وهمية INITIAL_STAFF
 * وتحرّر نموذج الأجزاء الثلاثة القديم الذي لا يُنفَّذ فعلياً عند الإرسال
 * (مشكلتا 17-أ/3 و17-أ/10) — استُبدلت بالكامل. تفضيلات كل موظف وصلاحياته
 * الفردية (allow_custom_edit / can_disable) ما زالت تُدار من مسار
 * /api/signatures الحالي، وتوقيع الموظف نفسه من بطاقة «توقيعي» في ملفي.
 */
export default function SignatureSettingsPage() {
  return (
    <AppShell>
      <div className="max-w-3xl mx-auto py-6 px-2 sm:px-4 space-y-6">
        <div>
          <h1 className="text-xl font-bold" style={{ color: 'var(--text-main)' }}>
            التواقيع
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
            سياسة المدير الأعلى — الإلزام والسماحات والأدوار والاستثناءات.
          </p>
        </div>
        <SignaturePolicyPanel />
      </div>
    </AppShell>
  );
}
