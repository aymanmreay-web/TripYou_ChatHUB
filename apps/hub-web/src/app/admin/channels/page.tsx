'use client';
/**
 * الهيكلية 1.3: «قنوات التواصل» بفروع اللوحة — خطوط واتس
 * (LinesPanel كما هو)، حماية الحملات عند الإرسال (بيتها الواحد
 * هنا)، والبريد/تيليجرام/إنستغرام ومسنجر واجهات مصممة قيد
 * التجهيز (الربط الفعلي مرحلة 3). الجوال بسطحه المصمم MobileChannels.
 */
import React from 'react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileChannels } from '../../../components/mobile/MobileChannels';
import { SectionPage } from '../../../components/admin/SectionPage';
import { LinesPanel } from '../../../components/settings/LinesPanel';
import { AddWhatsAppLine } from '../../../components/settings/lines/AddWhatsAppLine';
import { CampaignProtectionSettings } from '../../../components/settings/CampaignProtectionSettings';
import { EmailChannelsPanel } from '../../../components/channels/EmailChannelsPanel';
import { MeetingsGifPanel } from '../../../components/channels/MeetingsGifPanel';
import { TelegramPanel } from '../../../components/channels/TelegramPanel';
import { useUrlParam } from '../../../lib/navigation/urlParams';

function ChannelsBranches() {
  const branch = useUrlParam('branch') || 'whatsapp';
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
      {branch === 'email' && <EmailChannelsPanel />}
      {branch === 'meetings' && <MeetingsGifPanel mode="meeting" />}
      {branch === 'gif' && <MeetingsGifPanel mode="gif" />}
      {branch === 'telegram' && <TelegramPanel />}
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
