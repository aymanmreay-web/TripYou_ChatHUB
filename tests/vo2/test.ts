/**
 * VO-2 — اختبارات قسم الاجتماعات وزرّ اجتماع العميل.
 * منطق خالص (حالة الاجتماع/التقويم/بطاقة الرابط/رمز الضيف) + فحوص
 * مصدرية: نافذة WP10 الموحدة، حظر التسجيل هيكلياً، إرسال الرابط عبر
 * API الإرسال نفسه، وفرض الصلاحيات على المسارات.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  buildClientCardText,
  meetingRoomName,
  meetingState,
  meetingsOnDay,
  monthGrid,
  parseMeetingRoom,
  sameDay,
  sortMeetings,
  type MeetingRow,
} from '../../apps/hub-web/src/lib/meetings/model';
import { guestTokenFor, guestTokenHash, verifyGuestToken } from '../../apps/hub-web/src/lib/meetings/guestToken';

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}
function eq(name: string, a: unknown, b: unknown) {
  check(name, a === b, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
}
function read(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
}

const MID = '123e4567-e89b-42d3-a456-426614174000';
const H = 3600_000;
const NOW = Date.UTC(2026, 10, 24, 12, 0, 0);
const base: MeetingRow = {
  id: MID,
  title: 'اجتماع',
  starts_at: new Date(NOW - H).toISOString(),
  ends_at: new Date(NOW + H).toISOString(),
  kind: 'internal',
  mode: 'video',
  organizer_id: 's1',
  organizer_name: null,
  contact_id: null,
  conversation_id: null,
  cancelled_at: null,
  ended_at: null,
  created_at: new Date(NOW - 2 * H).toISOString(),
  my_role: 'organizer',
  participants: [],
};

/* ---------- أسماء الغرف ---------- */
eq('اسم الغرفة من المعرّف', meetingRoomName(MID), `meeting-${MID}`);
eq('تحليل اسم الغرفة', parseMeetingRoom(`meeting-${MID}`), MID);
eq('رفض غرفة مكتب صوتي', parseMeetingRoom('office-abc'), null);
eq('رفض معرّف غير UUID', parseMeetingRoom('meeting-not-a-uuid'), null);
eq('رفض فارغ', parseMeetingRoom(''), null);

/* ---------- حالة الاجتماع المحسوبة ---------- */
eq('جارٍ الآن', meetingState(base, NOW), 'live');
eq('قادم', meetingState({ ...base, starts_at: new Date(NOW + H).toISOString(), ends_at: new Date(NOW + 2 * H).toISOString() }, NOW), 'upcoming');
eq('منتهٍ ضمنياً بعد فترة السماح', meetingState({ ...base, starts_at: new Date(NOW - 5 * H).toISOString(), ends_at: new Date(NOW - 4 * H).toISOString() }, NOW), 'ended');
eq('ما زال حياً ضمن السماح', meetingState({ ...base, starts_at: new Date(NOW - 3 * H).toISOString(), ends_at: new Date(NOW - 90 * 60_000).toISOString() }, NOW), 'live');
eq('ملغى يتقدّم على كل حالة', meetingState({ ...base, cancelled_at: new Date(NOW).toISOString() }, NOW), 'cancelled');
eq('منتهٍ صريح', meetingState({ ...base, ended_at: new Date(NOW).toISOString() }, NOW), 'ended');

/* ---------- رمز الضيف ---------- */
const SECRET = 'vo2-test-secret';
const token = guestTokenFor(SECRET, MID);
eq('الرمز حتمي', guestTokenFor(SECRET, MID), token);
check('التجزئة لا تساوي الرمز', guestTokenHash(token) !== token);
check('التحقق يقبل الرمز الصحيح', verifyGuestToken(SECRET, MID, token, guestTokenHash(token)));
check('التحقق يرفض رمز اجتماع آخر', !verifyGuestToken(SECRET, '123e4567-e89b-42d3-a456-426614174001', token, guestTokenHash(token)));
check('التحقق يرفض سرّاً آخر', !verifyGuestToken('other-secret', MID, token, guestTokenHash(token)));
check('التحقق يرفض تجزئة خاطئة', !verifyGuestToken(SECRET, MID, token, guestTokenHash('other')));
check('التحقق يرفض غياب الرمز', !verifyGuestToken(SECRET, MID, null, guestTokenHash(token)));
check('التحقق يرفض غياب التجزئة', !verifyGuestToken(SECRET, MID, token, null));

/* ---------- بطاقة رابط العميل ---------- */
const cardVideo = buildClientCardText({ mode: 'video', joinUrl: 'https://hub.example/join/x?t=y' });
check('بطاقة الفيديو تذكر الرابط', cardVideo.includes('https://hub.example/join/x?t=y'));
check('بطاقة الفيديو تذكر اجتماع فيديو', cardVideo.includes('اجتماع فيديو'));
const cardAudio = buildClientCardText({ mode: 'audio', joinUrl: 'https://hub.example/join/x?t=y' });
check('بطاقة الصوت تذكر اجتماعاً صوتياً', cardAudio.includes('اجتماع صوتي'));
check('بطاقة الصوت توضح غياب الكاميرا', cardAudio.includes('دون كاميرا'));
check('بطاقة الصوت لا تذكر فيديو', !cardAudio.includes('فيديو'));

/* ---------- التقويم ---------- */
const grid = monthGrid(2026, 10); // نوفمبر 2026
eq('شبكة الشهر 42 خلية', grid.length, 42);
eq('الشبكة تبدأ الاثنين', grid[0].getDay(), 1);
check('الشبكة تضم اليوم الأول', grid.some((d) => d.getDate() === 1 && d.getMonth() === 10));
const dayMeetings = meetingsOnDay([base, { ...base, id: 'x', starts_at: new Date(NOW + 3 * 24 * H).toISOString() }], new Date(NOW));
eq('اجتماعات اليوم تُرشَّح باليوم', dayMeetings.length, 1);
check('sameDay', sameDay(new Date(NOW), new Date(NOW + H)));
const sorted = sortMeetings([
  { ...base, id: 'b', starts_at: new Date(NOW + 2 * H).toISOString() },
  { ...base, id: 'a', starts_at: new Date(NOW + H).toISOString() },
]);
eq('الترتيب حسب البدء', sorted[0].id, 'a');

/* ---------- هجرة 0017 ---------- */
const mig = read('db/migrations/0017_vo2_meetings.sql');
check('الهجرة تضيف جدول المشاركين', mig.includes('create table if not exists hub.meeting_participants'));
check('الهجرة تضيف نوع الاجتماع', mig.includes("kind text not null default 'internal'"));
check('الهجرة تضيف الوضع', mig.includes("mode text not null default 'video'"));
check('الهجرة تضيف تجزئة رمز الضيف', mig.includes('guest_token_hash text'));
check('الهجرة تفعّل RLS على المشاركين', mig.includes('alter table hub.meeting_participants enable row level security'));
check('الهجرة لا تمسّ hub.messages', !/hub\.messages/.test(mig.replace(/--.*$/gm, '')));

/* ---------- حظر التسجيل هيكلياً ---------- */
const vo2Files = [
  'apps/hub-web/src/lib/meetings/store.ts',
  'apps/hub-web/src/lib/meetings/guestToken.ts',
  'apps/hub-web/src/components/meetings/MeetingRoom.tsx',
  'apps/hub-web/src/app/api/meetings/route.ts',
  'apps/hub-web/src/app/api/meetings/[id]/token/route.ts',
  'apps/hub-web/src/app/api/meetings/public/[id]/token/route.ts',
].map(read).join('\n');
check('لا Egress ولا بدء تسجيل في أي ملف VO-2', !/EgressClient|startRecording|RoomCompositeEgress|LiveKitEgress/.test(vo2Files));

/* ---------- معيار نافذة WP10 ---------- */
const sched = read('apps/hub-web/src/components/meetings/ScheduleMeetingDialog.tsx');
const instant = read('apps/hub-web/src/components/meetings/InstantMeetingDialog.tsx');
check('نافذة الجدولة تستخدم Dialog + WindowHeader', sched.includes('<Dialog') && sched.includes('WindowHeader'));
check('نافذة اللحظي تستخدم Dialog + WindowHeader', instant.includes('<Dialog') && instant.includes('WindowHeader'));
const meetingsComponents = ['MeetingsSection.tsx', 'MeetingRoom.tsx', 'StaffPicker.tsx', 'ScheduleMeetingDialog.tsx', 'InstantMeetingDialog.tsx']
  .map((f) => read(`apps/hub-web/src/components/meetings/${f}`))
  .join('\n');
check('لا تراكب يدوي (fixed inset) في مكوّنات الاجتماعات', !meetingsComponents.includes('fixed inset-0'));

/* ---------- صفحة القسم ---------- */
const page = read('apps/hub-web/src/app/module/meetings/page.tsx');
check('الصفحة ترسم MeetingsSection', page.includes('<MeetingsSection'));
check('زال إعلان «قريباً VO-2» من الصفحة', !page.includes('قريباً (VO-2)'));
check('الصفحة تبقي المكتب الصوتي', page.includes('<VoiceOfficePanel />'));

/* ---------- زرّ شريط أدوات المحادثة ---------- */
const header = read('apps/hub-web/src/components/desktop/inbox/ConversationHeader.tsx');
check('الترويسة تقبل onClientMeeting', header.includes('onClientMeeting'));
check('الترويسة تستخدم Menu الموحدة للاختيار', header.includes('AR.meetings.toolbarMeeting') && header.includes('<Menu'));
const inbox = read('apps/hub-web/src/components/desktop/inbox/NativeChatInbox.tsx');
check('الإنشاء عبر /api/meetings/client', inbox.includes("apiFetch('/api/meetings/client'"));
check('الإرسال عبر API المؤلّف نفسه', inbox.includes('/api/evolution/instances/') && inbox.includes('/messages'));
check('ختم التسليم عبر client/report', inbox.includes('/api/meetings/client/report'));
check('بطاقة الرابط من الباني المشترك', inbox.includes('buildClientCardText'));
check('الزرّ مقيّد بصلاحية meetings.create', inbox.includes("can('meetings.create')"));
check('الزرّ مخفي عن المجموعات', inbox.includes('!activeConversation.is_group'));

/* ---------- المسارات والصلاحيات ---------- */
const listRoute = read('apps/hub-web/src/app/api/meetings/route.ts');
check('القائمة/الإنشاء يفرضان الصلاحيات', listRoute.includes("requirePermission(req, 'meetings.view')") && listRoute.includes("requirePermission(req, 'meetings.create')"));
const staffToken = read('apps/hub-web/src/app/api/meetings/[id]/token/route.ts');
check('رمز الموظف يفرض المشاركة (getForStaff)', staffToken.includes('getForStaff'));
const guestInfo = read('apps/hub-web/src/app/api/meetings/public/[id]/route.ts');
check('معلومات الضيف تتحقق من الرمز', guestInfo.includes('verifyGuestToken'));
check('معلومات الضيف لا تسرّب حقولاً داخلية', !guestInfo.includes('...meeting') && guestInfo.includes('organizer_name'));
const room = read('apps/hub-web/src/components/meetings/MeetingRoom.tsx');
check('وضع الصوت لا يشغّل الكاميرا عند الانضمام', room.includes("if (mode === 'video')") && room.includes('setCameraEnabled(true)'));
check('زرّ الترقية للكاميرا موجود', room.includes('toggleCam'));
const joinPage = read('apps/hub-web/src/app/join/[id]/page.tsx');
check('صفحة الضيف تستخدم مسار الرمز العام', joinPage.includes('/api/meetings/public/'));

console.log(`\nVO2 TESTS: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
