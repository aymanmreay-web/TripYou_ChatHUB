-- @task بلاغات المحادثات: زر الإبلاغ بجانب التصدير (الجولتان 8 و9)
-- جدول بلاغات مربوط بالمحادثة والموظف المبلّغ وبمستأجر الشركة،
-- بلا حذف فيزيائي لأي صف رسالة وبلا مساس بمحادثة واتساب نفسها.
-- التطبيق على الحي عند بوابة النشر بعد نسخة احتياطية، لا قبلها.

create table if not exists hub.conversation_reports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references hub.tenants(id),
  conversation_id uuid references hub.conversations(id),
  chat_jid text not null,
  instance text,
  reporter_staff_id uuid,
  reason text not null check (reason in ('spam','abuse','fraud','other')),
  note text,
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz
);

create index if not exists idx_conversation_reports_tenant_status
  on hub.conversation_reports (tenant_id, status, created_at desc);
create index if not exists idx_conversation_reports_chat
  on hub.conversation_reports (chat_jid, created_at desc);

alter table hub.conversation_reports enable row level security;
drop policy if exists tenant_isolation on hub.conversation_reports;
create policy tenant_isolation on hub.conversation_reports
  using (tenant_id is null
    or nullif(current_setting('app.tenant_id', true), '') is null
    or tenant_id::text = current_setting('app.tenant_id', true));
