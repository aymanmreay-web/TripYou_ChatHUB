/**
 * @task عقود منطقة القائمة الثابتة: عنصر محادثة وخصائص هيكل القائمة،
 * مستقلة عن مصدر البيانات ليُربط لاحقاً دون تغيير الواجهة.
 */
export interface ConversationListItem {
  id: string;
  title: string;
  preview?: string;
  /** وقت معروض جاهز بأرقام غربية مثل ‎14:30‎. */
  timeLabel?: string;
  unreadCount?: number;
  pinned?: boolean;
  muted?: boolean;
}

export interface ConversationListShellProps {
  items: ConversationListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  title?: string;
  loading?: boolean;
  emptyTitle?: string;
}
