-- 0017 — VO-2: قسم الاجتماعات الكامل + اجتماع العميل من المحادثة
-- قرارات المالك (دراسة الاجتماعات والمكتب الصوتي، الجولات 1–3، 2026-11-23):
-- الاجتماعات فيديو وللجهتين — داخلياً من قسم الاجتماعات بنموذج Microsoft
-- Teams (تقويم/لحظي/جدولة/قائمة)، ومع العملاء بزرّ في شريط أدوات المحادثة
-- يرسل رابط الانضمام داخل محادثة الواتساب نفسها (فيديو أو صوتي — نفس
-- الغرفة والرابط، والصوتي يفتح دون طلب كاميرا وقابل للترقية أثناء
-- المكالمة). البنية LiveKit المستضافة ذاتياً من VO-1. مقترح Q-030.
-- إضافي خالص: عمودان/أعمدة حالة على hub.meetings القائم وجدول مشاركين
-- جديد. لا تعديل على hub.messages ولا على منطق الإرسال ولا على أي جدول
-- آخر، ولا صلاحية كتالوج جديدة (meetings.view/meetings.create مزروعتان
-- منذ 0005 وتفرضهما المسارات خادمياً). لا تسجيل من أي نوع: لا أعمدة
-- تسجيل ولا منح إخراج (Egress) في أي رمز انضمام.
-- يُنفَّذ عبر موصّل Supabase الآمن بعد نسخة احتياطية عند بوابة الدمج.

-- ── ١) أعمدة VO-2 على hub.meetings ──
-- kind: داخلي (فريق) أم عميل (رابط واتساب). mode: وضع الفتح (فيديو/صوتي).
-- cancelled_at/ended_at: نهاية فعلية بقرار المنظّم، منفصلة عن ends_at
-- المجدولة. guest_token_hash: تجزئة SHA-256 لرمز رابط الضيف — الرمز
-- نفسه لا يُخزَّن أبداً، والتحقق بإعادة الاشتقاق والمقارنة بالتجزئة.
alter table hub.meetings
  add column if not exists kind text not null default 'internal'
    check (kind in ('internal','client')),
  add column if not exists mode text not null default 'video'
    check (mode in ('video','audio')),
  add column if not exists cancelled_at timestamptz,
  add column if not exists ended_at timestamptz,
  add column if not exists guest_token_hash text;

create index if not exists idx_meetings_starts_at on hub.meetings (starts_at);
create index if not exists idx_meetings_conversation on hub.meetings (conversation_id);

-- ── ٢) مشاركو الاجتماعات الداخلية ──
-- المنظّم صفّ role='organizer' والمدعوون 'invitee'. joined_at يُختم عند
-- أول سكّ رمز انضمام ناجح للموظف (حضور فعلي من حدث الغرفة، لا تقدير
-- يدوي — بنمط حضور VO-1 من أحداث الصفحة). اجتماعات العملاء لا صفوف
-- مشاركين لها: الضيف يدخل برمز الرابط الموقّع وحده.
create table if not exists hub.meeting_participants (
  meeting_id uuid not null references hub.meetings(id) on delete cascade,
  staff_id   uuid not null references hub.staff(id) on delete cascade,
  role       text not null default 'invitee' check (role in ('organizer','invitee')),
  joined_at  timestamptz,
  created_at timestamptz not null default now(),
  primary key (meeting_id, staff_id)
);

create index if not exists idx_meeting_participants_staff
  on hub.meeting_participants (staff_id, meeting_id);

alter table hub.meeting_participants enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.meeting_participants;
create policy "Allow all for authenticated and service_role"
  on hub.meeting_participants
  for all to authenticated, service_role
  using (true) with check (true);
