-- 0020 — حوكمة سياسة التوقيع للمدير (P14، قرار المالك 2026-12-01)
--
-- ثلاثة أعمدة على public.signature_policy (سياسة النظام الواحدة، scope='system'):
--   in_groups          — شمول المجموعات: خيار المدير. الافتراضي false
--                        فيبقى حظر P1 («لا توقيع في المجموعات أبداً»)
--                        هو السلوك القائم حتى يفعّله المدير صراحة.
--   allow_staff_edit   — سماح الموظف بتعديل توقيعه بنفسه («ملفي»).
--                        الافتراضي true كما هو السلوك القائم.
--   allow_staff_optout — سماح الموظف بإيقاف/إخفاء توقيعه بنفسه.
--                        الافتراضي true كما هو السلوك القائم.
-- الافتراضات الثلاثة تحفظ السلوك الحي حرفياً: لا يتغير أي إرسال ولا
-- أي حفظ حتى يقلب المدير قيمة بنفسه من الإعدادات ← سياسة التواقيع.
--
-- لماذا signature_policy لا company_settings ولا app_settings؟
-- سياسة التوقيع لها مخزن مخصّص حيّ منذ HUB-102 (هذا الجدول، بطبقة
-- خدمة loadPolicy/savePolicy ولوحة إعدادات وتدقيق) — فهو مصدر الحقيقة
-- الوحيد. company_settings تحمل هوية الشركة ومفتاح الإطلاق
-- signature_auto_compose، وapp_settings JSON (سابقة ساعات الهدوء)
-- للسياسات التي لا مخزن مخصّصاً لها — وكلاهما لا يناسب تقسيم الحقيقة.
--
-- علاقة المفتاح القديم signature_auto_compose بوضع التفعيل:
-- المفتاح لا يُرحَّل إلى أي وضع؛ هو مفتاح إطلاق محرك التركيب الخادمي:
-- مُطفأ (الحالة الحية = false) يعادل أثرُه عند مسار الإرسال وضعَ
-- «off» أياً كانت السياسة المخزّنة (يبقى الإلحاق اليدوي وحده)،
-- ومُفعَّلاً يحكم وضع السياسة (enabled + enforcement) كاملاً.
-- الترحيل إذن لا يمسّه، والسلوك الحي محفوظ بلا قيد.
--
-- الإنفاذ خادمي: بوابة المجموعات وقرار الإيقاف في composeSignature
-- (عبر resolveSignature ومسار POST /api/signatures/compose)، ورفض
-- التعديل/الإيقاف (403) في POST /api/signatures/me ومسار التواقيع
-- القديم — بقرارات lib/signatures/policyDecision.ts النقية.
-- قبل تطبيق هذا الترحيل تعمل الشيفرة بالافتراضات أعلاه (قراءةً) وتُبلّغ
-- الأعمدة في pending عند الحفظ — لا فشل ولا نجاح وهمي.
--
-- الحالة: جاهزة — بانتظار نافذة النشر (لا تُطبَّق من بيئة البناء المحلي).
-- التحقق بعد التطبيق:
--   select column_name, data_type, column_default from information_schema.columns
--    where table_schema = 'hub' and table_name = 'signature_policy'
--      and column_name in ('in_groups','allow_staff_edit','allow_staff_optout');
--   -- 3 صفوف boolean، الافتراضات false/true/true
--   select in_groups, allow_staff_edit, allow_staff_optout
--     from public.signature_policy where scope = 'system';  -- false/true/true عند التطبيق

alter table public.signature_policy
  add column if not exists in_groups boolean not null default false,
  add column if not exists allow_staff_edit boolean not null default true,
  add column if not exists allow_staff_optout boolean not null default true;

comment on column public.signature_policy.in_groups is
  'P14: شمول محادثات المجموعات بالتوقيع — خيار المدير، افتراضياً مُطفأ (حظر P1 قائم)';
comment on column public.signature_policy.allow_staff_edit is
  'P14: سماح الموظف بتعديل توقيعه بنفسه — يُرفض الحفظ خادمياً عند المنع';
comment on column public.signature_policy.allow_staff_optout is
  'P14: سماح الموظف بإيقاف توقيعه بنفسه في الوضع الاختياري — يُتجاهل/يُرفض الإيقاف عند المنع';
