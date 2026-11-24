'use client';

/**
 * سياق هيكل الجوال (PWA-1): جسر صغير بين شريط التبويبات (في AppShell)
 * وسطح المحادثات (في صفحة الصندوق):
 *  - inConversation: محادثة مفتوحة الآن → الشريط يختفي ويحلّ المؤلّف
 *    محله (FOUNDATIONS §3)، ويعود عند الرجوع.
 *  - chatsUnreadTotal: مجموع غير المقروء من نفس مصدر قائمة المحادثات
 *    (useConversationList عبر خط بيانات الجوال) — تنشره القائمة عند
 *    تركيبها، والشريط يعرضه شارةً صغيرة بلون التمييز.
 */
import React, { createContext, useContext, useMemo, useState } from 'react';

export interface MobileShellContextValue {
  inConversation: boolean;
  setInConversation: (v: boolean) => void;
  /** شريط إجراءات جماعي ظاهر (وضع التحديد) — يحل محل شريط التبويبات */
  bulkBarActive: boolean;
  setBulkBarActive: (v: boolean) => void;
  chatsUnreadTotal: number;
  setChatsUnreadTotal: (n: number) => void;
}

const FALLBACK: MobileShellContextValue = {
  inConversation: false,
  setInConversation: () => {},
  bulkBarActive: false,
  setBulkBarActive: () => {},
  chatsUnreadTotal: 0,
  setChatsUnreadTotal: () => {},
};

const MobileShellContext = createContext<MobileShellContextValue>(FALLBACK);

export function MobileShellProvider({ children }: { children: React.ReactNode }) {
  const [inConversation, setInConversation] = useState(false);
  const [bulkBarActive, setBulkBarActive] = useState(false);
  const [chatsUnreadTotal, setChatsUnreadTotal] = useState(0);
  const value = useMemo(
    () => ({
      inConversation, setInConversation,
      bulkBarActive, setBulkBarActive,
      chatsUnreadTotal, setChatsUnreadTotal,
    }),
    [inConversation, bulkBarActive, chatsUnreadTotal]
  );
  return <MobileShellContext.Provider value={value}>{children}</MobileShellContext.Provider>;
}

export function useMobileShell(): MobileShellContextValue {
  return useContext(MobileShellContext);
}
