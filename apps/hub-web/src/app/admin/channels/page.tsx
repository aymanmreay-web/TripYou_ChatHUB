'use client';
/**
 * الهيكلية 1.3: «قنوات التواصل» بفروع اللوحة — خطوط واتس
 * (LinesPanel كما هو)، حماية الحملات عند الإرسال (بيتها الواحد
 * هنا)، والبريد/تيليجرام/إنستغرام ومسنجر واجهات مصممة قيد
 * التجهيز (الربط الفعلي مرحلة 3). الجوال بسطحه المصمم MobileChannels.
 */
import React from 'react';
import { Mail, Send, Share2 } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileChannels } from '../../../components/mobile/MobileChannels';
import { SectionPage } from '../../../components/admin/SectionPage';
import { LinesPanel } from '../../../components/settings/LinesPanel';
import { AddWhatsAppLine } from '../../../components/settings/lines/AddWhatsAppLine';
import { CampaignProtectionSettings } from '../../../components/settings/CampaignProtectionSettings';
import { useUrlParam } from '../../../lib/navigation/urlParams';

const COMING: Record<string, { title: string; desc: string; icon: React.ReactNode }> = {
  email: {
    title: 'البريد الإلكتروني',
    desc: 'صناديق بريد شخصية ومشتركة وحملات منفصلة داخل الصندوق الموحّد — الربط بأي مزود بريد، وبيانات الاعتماد مشفرة ومعزولة لكل شركة.',
    icon: <Mail className="h-5 w-5 text-[var(--accent)]" aria-hidden />,
  },
  telegram: {
    title: 'تيليجرام',
    desc: 'ربط حساب تيليجرام بحيث تصل كل محادثة إلى صندوقها في الوارد الموحّد كواتساب تماماً — الجلسة تُعامل ككلمة مرور مشفرة.',
    icon: <Send className="h-5 w-5 text-[var(--accent)]" aria-hidden />,
  },
  social: {
    title: 'إنستغرام ومسنجر',
    desc: 'رسائل إنستغرام ومسنجر في الصندوق الموحّد نفسه، بنفس الإسناد والوسوم والتواقيع.',
    icon: <Share2 className="h-5 w-5 text-[var(--accent)]" aria-hidden />,
  },
};

function ChannelsBranches() {
  const branch = useUrlParam('branch') || 'whatsapp';
  const coming = COMING[branch];
  return (
    <div className="space-y-4">
      {branch === 'whatsapp' && (
        <>
          <div className="flex justify-start">
            <AddWhatsAppLine />
          </div>
          <LinesPanel />
        </>
      )}
      {branch === 'protect' && <CampaignProtectionSettings />}
      {coming && (
        <section aria-label={coming.title} className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
          <h2 className="flex items-center gap-2 font-bold">{coming.icon} {coming.title}</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">{coming.desc}</p>
          <p className="mt-3 text-xs font-semibold text-[var(--text-muted)]">
            قيد التجهيز — الواجهة مصممة ومكانها محجوز في الهيكلية، والتفعيل في مرحلة القنوات.
          </p>
        </section>
      )}
    </div>
  );
}

export default function AdminChannelsPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileChannels />
        </AppShell>
      }
      desktop={
        <SectionPage moduleKey="channels">
          <ChannelsBranches />
        </SectionPage>
      }
    />
  );
}
