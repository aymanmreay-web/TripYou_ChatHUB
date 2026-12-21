/**
 * @task مسار هيكل صفحة المحادثات الجديد من الصفر خلف علم
 * ‎NEXT_PUBLIC_CHAT_V2‎ المطفأ افتراضياً: ثلاث مناطق بفواصل متساوية
 * على سطح المكتب ونسخة موبايل مخصصة، دون تبديل الصفحة الحية.
 */
'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { MessageSquare } from 'lucide-react';
import { ConversationListShell, type ConversationListItem } from '../../design-system/list';
import { ChatShell, type ChatMessageItem } from '../../design-system/chat';
import { DetailsShell } from '../../design-system/details';
import { MobileShell, type MobileView } from '../../design-system/mobile';
import { CommandPalette, EmptyState } from '../../design-system/shared';
import { dsFont, pad } from '../../design-system/shared/ds';

/** علم التشغيل: مطفأ افتراضياً، يُفعّل بـ ‎1‎ أو ‎true‎ فقط. */
const CHAT_V2_ENABLED = ['1', 'true'].includes(
  (process.env.NEXT_PUBLIC_CHAT_V2 ?? '').toLowerCase(),
);

/** عناصر هيكلية محايدة صراحة، لا تدّعي أنها بيانات حقيقية. */
const PLACEHOLDER_ITEMS: ConversationListItem[] = [1, 2, 3].map((n) => ({
  id: `placeholder-${n}`,
  title: `محادثة ${n}`,
  preview: '—',
  timeLabel: '--:--',
}));

const PLACEHOLDER_MESSAGES: ChatMessageItem[] = [
  { id: 'placeholder-in', body: '—', timeLabel: '--:--' },
  { id: 'placeholder-out', body: '—', timeLabel: '--:--', own: true },
];

export default function InboxV2Page() {
  const [selectedId, setSelectedId] = useState<string | null>(PLACEHOLDER_ITEMS[0].id);
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState('');
  const [mobileView, setMobileView] = useState<MobileView>('list');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [localMessages, setLocalMessages] = useState<ChatMessageItem[]>(PLACEHOLDER_MESSAGES);

  const items = useMemo(
    () => PLACEHOLDER_ITEMS.filter((it) => it.title.includes(search.trim())),
    [search],
  );
  const selected = PLACEHOLDER_ITEMS.find((it) => it.id === selectedId) ?? null;

  if (!CHAT_V2_ENABLED) {
    return (
      <main
        dir="rtl"
        className="flex min-h-dvh flex-col items-center justify-center"
        style={{ ...dsFont, background: 'var(--ds-bg)', color: 'var(--ds-text)', padding: pad(6) }}
      >
        <EmptyState icon={MessageSquare} title="هذه الصفحة غير مفعّلة بعد" />
        <Link
          href="/inbox"
          className="text-base font-medium underline"
          style={{ color: 'var(--ds-accent)' }}
        >
          الذهاب إلى المحادثات
        </Link>
      </main>
    );
  }

  const selectAndOpen = (id: string) => {
    setSelectedId(id);
    setMobileView('chat');
  };

  const sendLocal = () => {
    const body = composer.trim();
    if (!body) return;
    // إرسال محلي هيكلي فقط لاختبار التفاعل، لا يصل لأي خادم.
    setLocalMessages((prev) => [
      ...prev,
      { id: `local-${prev.length}`, body, own: true },
    ]);
    setComposer('');
  };

  const list = (
    <ConversationListShell
      items={items}
      selectedId={selectedId}
      onSelect={selectAndOpen}
      searchValue={search}
      onSearchChange={setSearch}
    />
  );
  const chatFor = (mobile: boolean) => (
    <ChatShell
      title={selected?.title ?? 'المحادثة'}
      messages={selected ? localMessages : []}
      composerValue={composer}
      onComposerChange={setComposer}
      onSend={sendLocal}
      onBack={mobile ? () => setMobileView('list') : undefined}
      composerDisabled={!selected}
    />
  );
  const detailsFor = (mobile: boolean) => (
    <DetailsShell
      title={selected?.title ?? 'التفاصيل'}
      sections={selected ? [{
        id: 'placeholder',
        title: 'معلومات',
        rows: [
          { label: 'الاسم', value: selected.title },
          { label: 'آخر نشاط', value: '--:--' },
        ],
      }] : []}
      onClose={mobile ? () => setMobileView('chat') : undefined}
    />
  );

  return (
    <main
      dir="rtl"
      className="h-dvh"
      style={{ ...dsFont, background: 'var(--ds-bg)', color: 'var(--ds-text)' }}
    >
      {/* سطح المكتب: قائمة/محادثة/تفاصيل بفواصل متساوية */}
      <div
        className="hidden h-full lg:grid"
        style={{
          gridTemplateColumns: 'minmax(18rem, 22rem) minmax(0, 1fr) minmax(16rem, 20rem)',
        }}
      >
        <div className="min-h-0 border-e" style={{ borderColor: 'var(--ds-border)' }}>{list}</div>
        <div className="min-h-0">{chatFor(false)}</div>
        <div className="min-h-0 border-s" style={{ borderColor: 'var(--ds-border)' }}>{detailsFor(false)}</div>
      </div>
      {/* الموبايل: نسخة مخصصة بشاشة واحدة وتنقل سفلي */}
      <div className="h-full lg:hidden">
        <MobileShell
          activeView={mobileView}
          onViewChange={setMobileView}
          list={list}
          chat={chatFor(true)}
          details={detailsFor(true)}
        />
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        items={PLACEHOLDER_ITEMS.map((it) => ({
          id: it.id, label: `فتح ${it.title}`, icon: MessageSquare,
        }))}
        onSelect={selectAndOpen}
      />
    </main>
  );
}
