/**
 * @task عقود منطقة المحادثة الثابتة: رسالة هيكلية وخصائص هيكل المحادثة،
 * مستقلة عن مصدر البيانات ليُربط لاحقاً دون تغيير الواجهة.
 */
import type { ReactNode } from 'react';

export interface ChatMessageItem {
  id: string;
  body: string;
  /** وقت معروض جاهز بأرقام غربية مثل ‎14:30‎. */
  timeLabel?: string;
  /** رسالة صادرة منا (جهة الإرسال) أم واردة. */
  own?: boolean;
  statusLabel?: string;
}

export interface ChatShellProps {
  title: string;
  subtitle?: string;
  messages: ChatMessageItem[];
  composerValue: string;
  onComposerChange: (value: string) => void;
  onSend: () => void;
  /** زر رجوع للموبايل؛ غيابه يخفي الزر. */
  onBack?: () => void;
  headerActions?: ReactNode;
  loading?: boolean;
  composerDisabled?: boolean;
  composerPlaceholder?: string;
  emptyTitle?: string;
}
