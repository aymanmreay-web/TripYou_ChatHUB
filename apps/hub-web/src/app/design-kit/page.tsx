'use client';

import React, { useState } from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { Monitor, Palette, Zap } from 'lucide-react';
import { Avatar, NameCapsule, Segmented, Switch, FeatureCard, Button, IconButton, Badge, FilterChip, TagChip, FavoriteStar, PinLockBadge, ListRow } from '../../components/ui';
import { Bell, Plus, Trash2 } from 'lucide-react';
import { FONT_OPTIONS } from '../../lib/fontOptions';
import { useApp } from '../../context/AppContext';

/**
 * صفحة مرجعية للمراجعة (design kit): تعرض المكونات الجديدة بالثيم النشط.
 * جرّب تبديل الثيم والوضع من الهيدر، والخط من القائمة أدناه (معاينة فقط، لا يُحفظ).
 */
export default function DesignKitPage() {
  const { theme } = useApp();
  const [seg, setSeg] = useState<'a' | 'b' | 'c'>('a');
  const [chip, setChip] = useState<'all' | 'mine'>('all');
  const [fav, setFav] = useState(true);
  const [on, setOn] = useState(true);
  const [font, setFont] = useState(FONT_OPTIONS[0].id);
  const fam = FONT_OPTIONS.find((f) => f.id === font)!.family;

  return (
    <AppShell>
      <div dir="rtl" className="mx-auto max-w-3xl space-y-6 px-2 py-6 text-right sm:px-4" style={{ ['--font-ui' as string]: fam, ['--font-head' as string]: fam }}>
        <header>
          <h1 className="text-2xl font-bold text-[var(--text-main)]" style={{ fontFamily: 'var(--font-head)' }}>
            نظام التصميم
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            الثيم النشط: <bdi className="isolate-latin font-mono">{theme}</bdi>
          </p>
        </header>

        <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
          <h2 className="font-semibold text-[var(--text-main)]">الخطوط</h2>
          <div className="flex flex-wrap gap-2">
            {FONT_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFont(f.id)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${font === f.id ? 'bg-[var(--primary)] text-white' : 'bg-[var(--card-surface)] text-[var(--text-main)]'}`}
                style={{ fontFamily: f.family }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <p className="text-lg text-[var(--text-main)]">أهلاً بك في TripYou، لديك رسالة جديدة من أبو فهد.</p>
        </section>

        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
          <h2 className="font-semibold text-[var(--text-main)]">الأفاتار</h2>
          <div className="flex flex-wrap items-center gap-4">
            <Avatar name="ليلى الغامدي" />
            <Avatar name="أبو فهد العنزي" ring />
            <Avatar name="م. أيمن مريعي" presenceColor="#34A853" size={56} />
            <NameCapsule name="سارة العتيبي" />
            <NameCapsule name="م. أيمن مريعي" large />
          </div>
        </section>

        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
          <h2 className="font-semibold text-[var(--text-main)]">المكوّنات الموحّدة (WP3)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">
              <Plus size={16} aria-hidden="true" />
              محادثة جديدة
            </Button>
            <Button variant="secondary">إسناد</Button>
            <Button variant="danger">
              <Trash2 size={16} aria-hidden="true" />
              حذف
            </Button>
            <Button variant="ghost">إلغاء</Button>
            <IconButton aria-label="التنبيهات" icon={<Bell size={18} aria-hidden="true" />} />
            <FavoriteStar active={fav} onToggle={() => setFav((v) => !v)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterChip selected={chip === 'all'} count={12} onClick={() => setChip('all')}>الكل</FilterChip>
            <FilterChip selected={chip === 'mine'} count={4} onClick={() => setChip('mine')}>محادثاتي</FilterChip>
            <Badge tone="brand">قيد المعالجة</Badge>
            <Badge tone="ok">محلولة</Badge>
            <Badge tone="warn">متأخرة</Badge>
            <Badge tone="bad">محظورة</Badge>
            <Badge tone="neutral">جديدة</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <TagChip name="حجوزات" color="#8b5cf6" onRemove={() => undefined} />
            <TagChip name="عمليات" color="#0ea5e9" />
            <PinLockBadge pinned withLabel />
            <PinLockBadge locked withLabel />
          </div>
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
            <ListRow
              start={<Avatar name="ليلى الغامدي" size={40} />}
              title="ليلى الغامدي"
              description="شكراً لكم، تم تأكيد الحجز بنجاح"
              meta="10:24"
              end={<PinLockBadge pinned />}
              onClick={() => undefined}
            />
            <ListRow
              start={<Avatar name="أبو فهد العنزي" size={40} />}
              title="أبو فهد العنزي"
              description="هل يمكن تغيير موعد الرحلة؟"
              meta="09:58"
              selected
              onClick={() => undefined}
            />
          </div>
        </section>

        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
          <h2 className="font-semibold text-[var(--text-main)]">التبويب والمفتاح</h2>
          <Segmented
            value={seg}
            onChange={setSeg}
            options={[
              { value: 'a', label: 'الكل', count: 7 },
              { value: 'b', label: 'لي', count: 3 },
              { value: 'c', label: 'رادار', count: 1 },
            ]}
          />
          <label className="flex items-center justify-between gap-3 text-[var(--text-main)]">
            <span>ألوان جوجل المتحركة</span>
            <Switch checked={on} onChange={setOn} ariaLabel="ألوان جوجل المتحركة" />
          </label>
          <div className="gbar rounded-full" />
        </section>
        <section className="rounded-3xl bg-[var(--bg-main)] px-4 py-10" aria-label="بطاقات الميزات المتوهجة">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-3 mx-auto w-full max-w-[936px]" dir="ltr">
            <FeatureCard title="Hardware" description="My entire desktop setup is built for power. It is silent, durable, and holds my focus." icon={<Monitor size={32} strokeWidth={2.5} />} gradient="linear-gradient(137deg, #FF3D77 0%, #FFB1CE 45%, #FF9D3C 100%)" delay={0.1} />
            <FeatureCard title="Studio" description="Studio is where I define every single pixel. It is the hub for each canvas I deliver." icon={<Palette size={32} strokeWidth={2.5} />} gradient="linear-gradient(137deg, #FFFFFF 0%, #7DD3FC 45%, #06B6D4 100%)" delay={0.2} />
            <FeatureCard title="Motion" description="I use Motion to build lively prototypes, bridging the gap between views and code." icon={<Zap size={32} strokeWidth={2.5} />} gradient="linear-gradient(137deg, #4361EE 0%, #E0AEFF 45%, #F72585 100%)" delay={0.3} />
          </div>
        </section>
      </div>
    </AppShell>
  );
}
