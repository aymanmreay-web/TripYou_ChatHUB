/**
 * @task عقود منطقة الموبايل الثابتة: عروض الشاشة الواحدة وخصائص
 * هيكل الموبايل بخانات المناطق الثلاث.
 */
import type { ReactNode } from 'react';

export type MobileView = 'list' | 'chat' | 'details';

export interface MobileShellProps {
  activeView: MobileView;
  onViewChange: (view: MobileView) => void;
  list: ReactNode;
  chat: ReactNode;
  details: ReactNode;
  /** عدّاد غير المقروء على تبويب المحادثات. */
  unreadCount?: number;
}
