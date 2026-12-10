import React from 'react';

/**
 * رمز الصناديق الموحّد المعتمد من المالك (لوحة إدارة الصناديق
 * lwh-d-hykl-dr-lsndyq): صندوق ثلاثي الأبعاد مفتوح تبرز من داخله فقاعة
 * محادثة فيها سطرا رسالة. يُرسم بضربات currentColor حتى يأخذ لون موضعه:
 * أبيض على بلاطة ملوّنة بلون الصندوق، أو بلون النص في صفوف التنقّل.
 */
export function InboxIcon({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      style={style}
    >
      <rect x="8.8" y="1.2" width="6.4" height="4.8" rx="1.6" />
      <path d="M10.7 6 12 8.4 13.3 6" />
      <path d="M10.6 2.9h2.8" />
      <path d="M10.6 4.4h1.8" />
      <path d="M4.6 14.2 12 10.6 9.4 8.2 2 11.8Z" />
      <path d="M19.4 14.2 12 10.6l2.6-2.4L22 11.8Z" />
      <path d="M4.6 14.2 12 17.8l7.4-3.6v4L12 21.8l-7.4-3.6Z" />
      <path d="M12 17.8v4" />
    </svg>
  );
}
