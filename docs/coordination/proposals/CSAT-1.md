# مقترح SQL — CSAT-1 (إضافي فقط، للمنسق Main — لا يُنفَّذ من فرع الوكيل)

> تحقّق قبل كتابة هذا المقترح من الهجرات 0001/0005/0006/0008 و`post_fix` وكود المسارات القائمة:
> - **قوالب الرضا لا تحتاج أي SQL**: تُخزَّن في `hub.app_settings` (موجود منذ 0008) بالمفتاح
>   `csat_templates` — نفس نمط إعدادات التحفيز في HUB-103. قسم «رضا العملاء» في الإعدادات يعمل فوراً.
> - **`hub.conversations.resolved_at` موجود أصلاً** ويُحدِّثه مسار PATCH القائم — اعتماد الحلّ يستخدمه كما هو.
> - **الجداول الثلاثة أدناه غير موجودة في أي مكان** — هي الإنشاء الجديد الوحيد هنا.
> - **صلاحيات `inbox.approve_resolution` و`csat.*` غير موجودة**؛ الموجود `inbox.change_status`
>   و`settings.manage`. قبل تطبيق هذا المقترح يمرّ عبر `can()` المديرُ الأعلى فقط (تجاوز isSuper)،
>   وبقية المسارات تردّ بالتدهور الرشيق (503 عربي) — لا كسر ولا أرقام مخترعة.
> - **علم السبام/الحظر**: لا عمود مخصصاً له في المخطط الحالي؛ الكود يقرأه من وسوم المحادثة
>   (`hub.conversation_tags` + `hub.hub_tags`) بالمفاتيح/الأسماء: spam/blocked/سبام/محظور/حظر.
>   إن أراد المالك علماً مستقلاً لاحقاً فهو مقترح منفصل — لا يُخترع هنا.

## 1) طلبات اعتماد الحلّ (جديد — سير عمل «محلولة» بقرار المالك)

```sql
create table if not exists hub.resolution_requests (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references hub.conversations(id),
  chat_jid text not null,
  line_id uuid references hub.lines(id),
  requested_by uuid not null references hub.staff(id),
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  decided_by uuid references hub.staff(id),
  decided_at timestamptz,
  decision_note text,
  created_at timestamptz not null default now()
);
-- طلب معلّق واحد كحد أقصى لكل محادثة (يفرضه الكود أيضاً عبر فحص + هذا الفهرس)
create unique index if not exists resolution_requests_one_pending_idx
  on hub.resolution_requests (conversation_id) where status = 'pending';
create index if not exists resolution_requests_queue_idx
  on hub.resolution_requests (status, created_at);
create index if not exists resolution_requests_requester_idx
  on hub.resolution_requests (requested_by, created_at desc);
```

## 2) إرسالات الرضا — كل إرسال وكل تخطٍّ بسببٍ مسجّل (لا صمت)

```sql
create table if not exists hub.csat_sends (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references hub.conversations(id),
  contact_id uuid references hub.contacts(id),
  chat_jid text not null,
  line_id uuid references hub.lines(id),
  template_key text not null,
  status text not null check (status in ('sent','skipped','failed','responded')),
  skip_reason text check (skip_reason is null or skip_reason in
    ('group','too_short','spam_flagged','cooldown')),
  detail text,
  wa_message_id text,
  staff_id uuid references hub.staff(id),
  snapshot jsonb not null,
  awaiting_reason boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists csat_sends_conv_idx
  on hub.csat_sends (conversation_id, created_at desc);
create index if not exists csat_sends_contact_sent_idx
  on hub.csat_sends (contact_id, created_at desc) where status = 'sent';
create index if not exists csat_sends_day_idx
  on hub.csat_sends (created_at desc);
```

قواعد منع الإزعاج (قرار المالك، مطبّقة في الكود وقابلة للتدقيق من هذا الجدول):
حد أقصى إرسال واحد لكل عميل كل 7 أيام (`cooldown` — يُفحص من آخر صف `sent` لنفس `contact_id`)؛
تخطّي المحادثات القصيرة جداً — **أقل من رسالتين واردتين من العميل** (`too_short`، الثابت
`CSAT_MIN_CLIENT_MESSAGES = 2` في `lib/csat/eligibility.ts`)؛ تخطّي المجموعات دائماً (`group`)؛
تخطّي الموسومة سبام/محظور (`spam_flagged`). `snapshot` = نسخة القالب كما أُرسل حرفياً
(النص والتسميات وقت الإرسال) — للعرض والتدقيق فقط، ولا تُشتقّ منه الدرجات أبداً.

## 3) ردود الرضا — الخام محفوظ، والدرجة المُطبَّعة مربوطة بالحالة لا بالتسمية

```sql
create table if not exists hub.csat_responses (
  id uuid primary key default gen_random_uuid(),
  send_id uuid not null unique references hub.csat_sends(id),
  conversation_id uuid not null references hub.conversations(id),
  contact_id uuid references hub.contacts(id),
  staff_id uuid references hub.staff(id),
  template_key text not null,
  raw_reply_id text,
  raw_label text,
  state_key text not null,
  score smallint,
  nps_category text check (nps_category is null or nps_category in
    ('promoter','passive','detractor')),
  reason_key text check (reason_key is null or reason_key in
    ('slow','insufficient','attitude','other')),
  created_at timestamptz not null default now()
);
create index if not exists csat_responses_day_idx
  on hub.csat_responses (created_at desc);
create index if not exists csat_responses_staff_idx
  on hub.csat_responses (staff_id, created_at desc);
```

التطبيع (في `lib/csat/templates.ts` — `normalizedScoreFor`): معرّفات الأزرار/القوائم تحمل
**الحالة** لا التسمية (`csat|<template>|<state>` و`csatr|<reason>`)، والدرجة تُشتق من تعريف
الحالة في الكود: الثلاثي والختام الدافئ 5/3/1، النجوم 5..1، وNPS بلا درجة (`score` فارغ)
ويُقرأ منفصلاً عبر `nps_category`. تحرير المدير لتسميات الأزرار لا يغيّر أي درجة بأثر رجعي.
`unique(send_id)` + `on conflict do nothing` في الكود = إعادة توصيل الويب هوك لا تكرّر الردّ.

## 4) RLS — بنمط مقترح HUB-103 نفسه (`hub.has_permission`)

```sql
alter table hub.resolution_requests enable row level security;
alter table hub.csat_sends enable row level security;
alter table hub.csat_responses enable row level security;

create policy resolution_requests_read on hub.resolution_requests
  for select using (hub.has_permission('inbox.approve_resolution'));
create policy resolution_requests_write on hub.resolution_requests
  for all using (hub.has_permission('inbox.approve_resolution'))
  with check (hub.has_permission('inbox.approve_resolution'));
create policy csat_sends_read on hub.csat_sends
  for select using (hub.has_permission('csat.view'));
create policy csat_responses_read on hub.csat_responses
  for select using (hub.has_permission('csat.view'));
-- الكتابة التشغيلية (إنشاء الطلبات/الإرسالات/الردود) تتم عبر اتصال الخادم (pg) كما في بقية
-- المسارات القائمة؛ سياسات القراءة أعلاه تحكم أي وصول PostgREST مستقبلي.
```

## 5) الصلاحيات الجديدة + المنح

```sql
insert into hub.permissions (key, grp, label_ar, super_only) values
  ('inbox.approve_resolution', 'inbox',    'اعتماد حلّ المحادثات',            false),
  ('csat.manage_templates',    'csat',     'إدارة قوالب رضا العملاء',         false),
  ('csat.view',                'csat',     'عرض مؤشرات رضا العملاء',          false)
on conflict (key) do update
  set grp = excluded.grp, label_ar = excluded.label_ar, super_only = false;

-- الاعتماد للمشرفين: المدير الأعلى + المدير + مدير القسم + قائد المبيعات (حيث توجد الأدوار)
insert into hub.role_permissions (role_id, permission_key)
  select id, 'inbox.approve_resolution' from hub.roles
  where key in ('super_admin','admin','manager','sales_lead') on conflict do nothing;
insert into hub.role_permissions (role_id, permission_key)
  select id, 'csat.view' from hub.roles
  where key in ('super_admin','admin','manager','sales_lead') on conflict do nothing;
-- إدارة القوالب للمدير الأعلى والمدير (تُمنح لغيرهما فردياً من شاشة الصلاحيات عند الحاجة)
insert into hub.role_permissions (role_id, permission_key)
  select id, 'csat.manage_templates' from hub.roles
  where key in ('super_admin','admin') on conflict do nothing;
```

ملاحظة أدوار: الكود الحالي يخاطب المشرفين بمفتاحي الدور `super_admin` و`sales_lead`
(موجودان في الاستخدام القائم) إضافة إلى حاملي صلاحية `inbox.approve_resolution` عبر
`role_permissions` و`staff_permission_overrides` — فالمنح أعلاه توسّع الجمهور دون كسر.

## 6) ما لا يحتاجه هذا المقترح

- لا تعديل على `hub.messages` (التخزين أو منطق الإرسال القائم) — إرسالات الرضا رسائل صادرة
  جديدة عبر مسار Evolution الموحّد وتُخزَّن بالدالة القائمة `storeOutboundStaffMessage`.
- لا جدول للقوالب (app_settings يكفي — انظر التمهيد).
- لا تغيير على `hub.audit_log` — قرارات الاعتماد/الرفض وتعديل القوالب تُكتب فيه أصلاً
  عبر `writeAudit` القائم.
