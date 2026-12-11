'use client';
/** الهيكلية 1.2: بيت القسم الجديد — يستضيف المكوّن الحالي كما هو حتى هيكل المظلة في 1.3. */
import React from 'react';
import { SectionPage } from '../../../components/admin/SectionPage';
import { SignaturePolicyPanel } from '../../../components/signatures/SignaturePolicyPanel';

export default function AdminSignaturesPage() {
  return (
    <SectionPage moduleKey="signatures">
      <div className="max-w-3xl">
        <SignaturePolicyPanel />
      </div>
    </SectionPage>
  );
}
