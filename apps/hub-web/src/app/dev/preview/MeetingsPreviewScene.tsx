'use client';

/**
 * مشهد معاينة قسم الاجتماعات (VO-2) — مكوّنات الإنتاج نفسها فوق بيانات
 * ثابتة زمنياً (تُولّد من «الآن» حتى تظهر الحالات حية/قادمة/منتهية كما
 * في التشغيل الحقيقي)، لالتقاط ورقة بوابة الحزمة مقابل معاينة التصميم
 * المعتمدة. لا شبكة ولا LiveKit فعلي: الغرفة بوضع preview الثابت.
 */
import React from 'react';
import { MeetingsSection } from '../../../components/meetings/MeetingsSection';
import { MeetingRoom } from '../../../components/meetings/MeetingRoom';
import type { MeetingRow } from '../../../lib/meetings/model';
import type { StaffOption } from '../../../components/meetings/StaffPicker';

const H = 3600_000;
const now = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();

const STAFF: StaffOption[] = [
  { id: 's1', fullName: 'Ayman Mreay', online: true, isSelf: true },
  { id: 's2', fullName: 'Denis', online: true },
  { id: 's3', fullName: 'Ege Kaya', online: true },
  { id: 's4', fullName: 'Info ResvBAR', online: false },
  { id: 's5', fullName: 'سارة الأحمد', online: true },
  { id: 's6', fullName: 'محمد الشامي', online: false },
];

const MEETINGS: MeetingRow[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'اجتماع الفريق اليومي',
    starts_at: iso(now - 20 * 60_000),
    ends_at: iso(now + 40 * 60_000),
    kind: 'internal',
    mode: 'video',
    organizer_id: 's1',
    organizer_name: 'Ayman Mreay',
    contact_id: null,
    conversation_id: null,
    cancelled_at: null,
    ended_at: null,
    created_at: iso(now - 2 * H),
    my_role: 'organizer',
    participants: [
      { staff_id: 's1', full_name: 'Ayman Mreay', role: 'organizer', joined_at: iso(now - 18 * 60_000) },
      { staff_id: 's2', full_name: 'Denis', role: 'invitee', joined_at: iso(now - 15 * 60_000) },
      { staff_id: 's3', full_name: 'Ege Kaya', role: 'invitee', joined_at: null },
    ],
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    title: 'اجتماع عميل — تأكيد تفاصيل الحجز',
    starts_at: iso(now + 2 * H),
    ends_at: iso(now + 4 * H),
    kind: 'client',
    mode: 'video',
    organizer_id: 's1',
    organizer_name: 'Ayman Mreay',
    contact_id: 'c1',
    conversation_id: 'conv1',
    cancelled_at: null,
    ended_at: null,
    created_at: iso(now - H),
    my_role: 'organizer',
    participants: [{ staff_id: 's1', full_name: 'Ayman Mreay', role: 'organizer', joined_at: null }],
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    title: 'مراجعة حجوزات الأسبوع',
    starts_at: iso(now + 26 * H),
    ends_at: iso(now + 27 * H),
    kind: 'internal',
    mode: 'video',
    organizer_id: 's2',
    organizer_name: 'Denis',
    contact_id: null,
    conversation_id: null,
    cancelled_at: null,
    ended_at: null,
    created_at: iso(now - 3 * H),
    my_role: 'invitee',
    participants: [
      { staff_id: 's2', full_name: 'Denis', role: 'organizer', joined_at: null },
      { staff_id: 's1', full_name: 'Ayman Mreay', role: 'invitee', joined_at: null },
    ],
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    title: 'اجتماع عميل — استفسار عمرة',
    starts_at: iso(now - 26 * H),
    ends_at: iso(now - 24 * H),
    kind: 'client',
    mode: 'audio',
    organizer_id: 's1',
    organizer_name: 'Ayman Mreay',
    contact_id: 'c2',
    conversation_id: 'conv2',
    cancelled_at: null,
    ended_at: iso(now - 24 * H),
    created_at: iso(now - 30 * H),
    my_role: 'organizer',
    participants: [{ staff_id: 's1', full_name: 'Ayman Mreay', role: 'organizer', joined_at: iso(now - 26 * H) }],
  },
];

export function MeetingsPreviewScene() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-6">
      <MeetingsSection canCreate previewData={{ meetings: MEETINGS, staff: STAFF }} />
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
        <MeetingRoom token="preview" url="wss://preview" mode="video" title="اجتماع الفريق اليومي" isOrganizer preview onLeave={() => {}} onEnd={async () => {}} />
      </div>
    </div>
  );
}
