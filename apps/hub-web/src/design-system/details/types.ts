/**
 * @task عقود منطقة التفاصيل الثابتة: أقسام وصفوف تسمية/قيمة وخصائص
 * هيكل التفاصيل، مستقلة عن مصدر البيانات ليُربط لاحقاً دون تغيير الواجهة.
 */
import type { ReactNode } from 'react';

export interface DetailsRow {
  label: string;
  value: ReactNode;
}

export interface DetailsSection {
  id: string;
  title: string;
  rows: DetailsRow[];
}

export interface DetailsShellProps {
  title: string;
  subtitle?: string;
  sections: DetailsSection[];
  /** زر إغلاق اختياري؛ غيابه يخفي الزر. */
  onClose?: () => void;
  footer?: ReactNode;
  loading?: boolean;
  emptyTitle?: string;
}
