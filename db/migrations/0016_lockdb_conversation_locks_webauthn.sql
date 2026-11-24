-- 0016 — LOCK-DB: قفل المحادثات الخادمي (لكل موظف) + فتح بالبصمة (WebAuthn)
-- بأمر المالك 2026-11-24: «اصلح ادخل القفل وربطه بالdatabase وعمل له جدول
-- خاص وهو البصمة اضف خاصية البصمة كمان. لكل موظف» + تأكيده الصريح عند بوابة
-- التنفيذ «تمام — أكّد، ابدأ شغل القفل والبصمة». مقترح Q-029.
-- إضافي خالص: أربعة جداول جديدة. لا تعديل على hub.messages ولا على منطق
-- الإرسال ولا على أي جدول قائم. يحلّ محلّ خريطة PIN المحلية لكل جهاز
-- (hub_locked_chats_pins في localStorage) التي كانت قفلاً شكلياً بلا فرض
-- خادمي — الأقفال المحلية القديمة لا تُرحَّل (كانت خاصة بكل جهاز أصلاً).
-- يُنفَّذ عبر موصّل Supabase الآمن بعد نسخة احتياطية
-- (goals hidden_files/db-backup-2026-11-24-lockdb).

-- ── ١) أقفال المحادثات: خاص بكل موظف (نمط WP8: القفل ملك لمن وضعه) ──
create table if not exists hub.conversation_locks (
  staff_id        uuid not null references hub.staff(id) on delete cascade,
  conversation_id uuid not null references hub.conversations(id) on delete cascade,
  locked_at       timestamptz not null default now(),
  primary key (staff_id, conversation_id)
);

create index if not exists idx_conversation_locks_conversation
  on hub.conversation_locks (conversation_id);

alter table hub.conversation_locks enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.conversation_locks;
create policy "Allow all for authenticated and service_role"
  on hub.conversation_locks
  for all to authenticated, service_role
  using (true) with check (true);

-- ── ٢) منح فكّ القفل المؤقتة: فكّ ناجح (PIN أو بصمة) يمنح نافذة 30 دقيقة ──
-- لهذه المحادثة عند هذا الموظف فقط؛ إعادة القفل تحذف المنحة فوراً، وحذف
-- القفل يحذفها معه. الفرض: محتوى المحادثة يُحجب ما دام القفل موجوداً ولا
-- منحة سارية — يُفحص خادمياً في كل طلب محتوى (لا حالة جلسة في المتصفح).
create table if not exists hub.conversation_unlock_grants (
  staff_id        uuid not null references hub.staff(id) on delete cascade,
  conversation_id uuid not null references hub.conversations(id) on delete cascade,
  method          text not null check (method in ('pin', 'webauthn')),
  granted_at      timestamptz not null default now(),
  expires_at      timestamptz not null,
  primary key (staff_id, conversation_id)
);

alter table hub.conversation_unlock_grants enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.conversation_unlock_grants;
create policy "Allow all for authenticated and service_role"
  on hub.conversation_unlock_grants
  for all to authenticated, service_role
  using (true) with check (true);

-- ── ٣) رمز PIN لقفل كل موظف: تجزئة scrypt مملّحة فقط — لا نص صريح أبداً ──
-- failed_attempts/locked_until: حدّ المحاولات (5 فاشلة ← إيقاف 15 دقيقة)
-- يُفرض خادمياً في طبقة التطبيق ويُخزَّن هنا ليصمد عبر إعادة التشغيل.
create table if not exists hub.staff_lock_pins (
  staff_id        uuid primary key references hub.staff(id) on delete cascade,
  pin_hash        text not null,
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table hub.staff_lock_pins enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.staff_lock_pins;
create policy "Allow all for authenticated and service_role"
  on hub.staff_lock_pins
  for all to authenticated, service_role
  using (true) with check (true);

-- ── ٤) بيانات اعتماد WebAuthn (البصمة): مفاتيح عمومية فقط ──
-- البصمة نفسها لا تغادر جهاز الموظف أبداً بتصميم WebAuthn؛ الخادم يخزّن
-- المفتاح العمومي وعدّاد التوقيع ووسم الجهاز الذي يختاره الموظف.
create table if not exists hub.staff_webauthn_credentials (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references hub.staff(id) on delete cascade,
  credential_id text not null unique,
  public_key    text not null,
  counter       bigint not null default 0,
  device_label  text not null default '',
  transports    text[] not null default '{}',
  device_type   text,
  backed_up     boolean not null default false,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);

create index if not exists idx_staff_webauthn_credentials_staff
  on hub.staff_webauthn_credentials (staff_id);

alter table hub.staff_webauthn_credentials enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.staff_webauthn_credentials;
create policy "Allow all for authenticated and service_role"
  on hub.staff_webauthn_credentials
  for all to authenticated, service_role
  using (true) with check (true);
