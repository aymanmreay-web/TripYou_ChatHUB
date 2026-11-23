Format: `Q-###  from  question  status`. Agents append here; only Main answers and updates docs/00-PLAN.md.
Q-001  main  Server and domain: Hosting manager must approve wiping the new server; DNS for resvbar.com was refused, solve later  open
Q-002  main  Staff names, their inboxes and departments; who may edit permissions: the user alone or also the company manager?  open
Q-003  main  Authorization/idle durations: defaults in docs/00-PLAN.md §11 and §13 stand unless the user changes them  open
Q-004  main  Assumption: "add number to group" requests go straight to the manager (no supervisor stage). Confirm?  open
Q-005  main  Assumption: when department and role both set the same setting, the role wins. Confirm?  open
Q-006  main  Chatwoot iframe cannot enforce "assigned only" visibility or per-conversation exceptions → verify in HUB-005/HUB-012; may require a native Hub conversation view  open
Q-007  main  Pending proposals not yet approved (docs/00-PLAN.md §14.6): manual status (available/busy/break), per-inbox SLA targets, employee sees own counter, task↔conversation link, unified audit log, tracking-policy notice to the team  open
Q-008  agent1 (HUB-101)  مقترح SQL إضافي فقط للمهام في coordination/proposals/HUB-101.md: عمودا completed_at/completed_by وفهرس (assignee_id, due_at) — hub.tasks موجود أصلاً في 0005 فلا إنشاء جديد؛ للمنسق للتنفيذ على السيرفر بعد نسخ احتياطي  open
Q-009  agent3 (HUB-103)  مقترح SQL إضافي فقط للإعدادات والسلة في coordination/proposals/HUB-103.md: جداول جديدة trash_registry/trash_chat_hidden/trash_message_hidden + RLS + صلاحيات trash.view/restore/purge (super_only للمدير الأعلى فقط) + فهرس إضافي على hub.audit_log الموجود أصلاً (لا إنشاء له)؛ إعدادات التحفيز والاحتفاظ تستخدم hub.app_settings الموجود في 0008 بلا SQL؛ للمنسق للتنفيذ على السيرفر بعد نسخ احتياطي  open
