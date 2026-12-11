'use client';
/** الهيكلية 1.3: «طلبات الوصول» — قسم المشرف في نطاقه (اللوحة). */
import React from 'react';
import { SectionPage } from '../../../components/admin/SectionPage';
import { AccessSection } from '../../../components/shell/AccessSection';

export default function AdminAccessPage() {
  return (
    <SectionPage moduleKey="access">
      <AccessSection />
    </SectionPage>
  );
}
