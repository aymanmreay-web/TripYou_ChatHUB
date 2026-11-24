# CAMPAIGNS-ADMIN — بناء قسم «إدارة الحملات» الحقيقي (2026-11-24)

الفرع: `agent/fix/CAMPAIGNS-ADMIN` — الأساس: main `f0cb3ac`. **لا دمج ولا نشر — بوابة المالك.**

## 1) الجرد (أدلة قبل البناء)

**آلية الصفحة المؤقتة:** `app/module/[key]/page.tsx` يعرض `components/common/ComingSoonView.tsx` لأي مفتاح في `RAW_MODULES` بلا مسار مخصص. `campaigns_admin` (status `coming_soon`، الصلاحية `campaigns.manage`) لم يكن له مسار مخصص فسقط على الصفحة المعلبة. الوصف والميزات في `MODULE_ROADMAP_DETAILS.campaigns_admin` (lib/mock-data.ts): «إدارة متقدمة لسياسات الحملات وقواعد منع الحظر والحدود القصوى» + ميزتان: سقوف يومية لكل خط + إدارة القوائم السوداء واستثناءات العملاء.

**أين كانت تعيش كل وظيفة موعودة قبل هذا البناء:**

| الوظيفة | موضعها الحقيقي |
|---|---|
| السقف اليومي لكل خط | `hub.lines.daily_cap`؛ يُحرَّر من مودال تعديل الخط في Settings→الخطوط (LinesPanel) عبر `PATCH /api/lines` (صلاحية `lines.manage`؛ تحديث السقف وحده مدعوم) |
| سياسات الحماية العامة | مكوّن `CampaignProtectionSettings` داخل Settings→الخطوط (settings/page.tsx:292)، مخزّن في `hub.app_settings['campaign_protection']` عبر `/api/settings/campaign-protection` (قراءة campaigns.view / كتابة campaigns.manage، مُدقَّق) |
| صحة الخطوط والتشخيص | `LineDiagnosticsPanel` داخل LinesPanel فوق `GET /api/lines/diagnostics` (campaigns.view): درجة الصحة، السقف الفعّال بعد التسخين، المُرسل اليوم/الباقي، القاطع + إعادة ضبطه (POST campaigns.manage، مُدقَّق) |
| مخزن الاستثناءات | **`hub.contacts.opt_out` (boolean)** — يقرأه منشئ الجمهور استبعاداً قسرياً (`buildMandatoryExclusions`) ويتخطّاه `campaignRunner` (skip_reason='opt_out'). **لا كاتب له في الكود**: لا مستمع كلمة انسحاب، لا واجهة تضبطه؛ الدمج بين جهات الاتصال فقط ينقله (merge route). **لا أعمدة opt_out_at/reason/source في المخطط** — والعدّادات في التشخيص تُشتق من campaign_recipients |
| موافقات الإطلاق | حالة حقيقية: `public.campaigns.throttle.approval` ‏{status: pending/approved/rejected/not_required, reasons, by, at, note} — تُضبط عند الإنشاء عند تجاوز العتبة (افتراضي 500) أو الجمهور البارد، أو بطلب `submit`؛ وتُحسم بـ `PATCH /api/campaigns` ‏(action approve/reject، بوابة `campaigns.approve`، مُدقَّقة + إشعار المنشئ). الطابور كان ظاهراً فقط داخل قائمة صفحة الحملات التشغيلية |

## 2) ما بُني

**`app/module/campaigns_admin/page.tsx`** (مسار مخصص يظلّل `[key]` — الصفحة المعلبة لم تعد تصل لهذا القسم):

1. **طابور موافقات الإطلاق المعلّقة** — من `GET /api/campaigns` عبر الدالة النقية `pendingApprovals` (الأقدم أولاً، مع أسباب الطلب وعدد المستلمين). الاعتماد/الرفض عبر `PATCH /api/campaigns` القائم بحوار ask()، والأزرار تُعطَّل لمن لا يحمل `campaigns.approve` مع ملاحظة صريحة (الخادم يفرضها على أي حال). حالة فارغة صريحة عند غياب المعلّقات.
2. **جدول سقوف الخطوط وصحتها** — القائمة من `GET /api/lines` والبيانات الحية من `GET /api/lines/diagnostics` (نفس مصدر لوحة التشخيص): السقف اليدوي (حقل تحرير)، السقف الفعّال، المُرسل اليوم/الباقي، شارة الصحة والدرجة، مرحلة التسخين، حالة القاطع + إعادة ضبطه بنفس مسار التشخيص القائم، ومعدلات الفشل/الانسحاب/الردود ٧ أيام. الحفظ عبر `PATCH /api/lines` القائم (buildCapPatch) — لا مسار جديد.
3. **سياسات الحماية العامة** — `<CampaignProtectionSettings />` مستورَد كما هو: **مصدر واحد** يخدم Settings→الخطوط وهذه الصفحة معاً (لا نسخ ولا تفرّع).
4. **إدارة الاستثناءات** — فوق مسار جديد (أدناه): قائمة المنسحبين الحقيقية قابلة للتصفية بالاسم/الرقم، وإضافة استثناء بالبحث عن جهة اتصال، ورفع الاستثناء. **قرار موثّق من نموذج البيانات:** الانسحاب سجلّ رضا — الرفع لا يكون صامتاً أبداً: تأكيد ask() بصياغة تحذيرية + كتابة سجل تدقيق خادمية (`campaign.suppression.release`)؛ والضبط يُدقَّق أيضاً (`campaign.suppression.add`). لا تاريخ/سبب يُعرض لأنه غير مخزّن — الصفحة تقول ذلك صراحة بدل اختراعه.

**`app/api/campaigns/suppressions/route.ts`** (جديد): GET (قائمة المنسحبين / بحث جهات اتصال) + POST (ضبط/رفع opt_out) — كلاهما بصلاحية `campaigns.manage` خادمياً، وكل كتابة مُدقَّقة.

**`lib/campaigns/admin.ts`** (جديد): دوال نقية قابلة للاختبار — pendingApprovals، validateDailyCap (يطابق حدود PATCH /api/lines حرفياً)، buildCapPatch/applyCapPatchToRow، filterSuppressions.

**الكتالوج:** `campaigns_admin` صار `live` في `RAW_MODULES` (lib/mock-data.ts) وفي مرآة العقود `packages/contracts/modules.json` معاً (نمط Q-014/WP-IA-1).

**البوابات:** الصفحة تعرض بطاقة الرفض لمن لا يحمل campaigns.manage (نفس نمط صفحة [key])، وكل API يفرض صلاحيته خادمياً: suppressions ‏= campaigns.manage، السقوف = lines.manage (مسار قائم)، التشخيص/القاطع = campaigns.view/campaigns.manage، القرارات = campaigns.approve، الحماية = campaigns.view/campaigns.manage.

## 3) جرد بقية الأقسام المعلبة (تقرير فقط — لم تُبنَ)

أقسام ما زالت تسقط على ComingSoonView عبر `[key]` (status في RAW_MODULES = coming_soon، بلا مسار مخصص):

| القسم | النطاق/الصلاحية | الميزات الموعودة في خارطة الطريق |
|---|---|---|
| `meetings` الاجتماعات | user / meetings.view | روابط Google Meet عبر Calendar API وإرسالها واتساب، تذكير قبل ساعة و15د، سجل اجتماعات وحضور |
| `my_reports` تقاريري | user / reports.view_own | سرعة الاستجابة الأولى، أحجام الرسائل/المحادثات، معدل الإغلاق ورضا العملاء، مقارنة بمتوسط الفريق |
| `channels` قنوات التواصل | admin / channels.manage | ربط Messenger وInstagram DM وTelegram، صندوق موحد متعدد القنوات |
| `reports` التقارير | admin / reports.view_all | تحليلات الذروة والانتظار والاستجابة، تصدير PDF/Excel/CSV |
| `audit` سجل التدقيق | admin / audit.view | سجل غير قابل للتعديل لكل العمليات مع IP والجهاز والطابع الزمني (توجد AuditTable داخل الإعدادات؛ القسم المستقل ما زال معلباً) |
| `health` صحة النظام | admin / system.health | مراقبة VPS وحاويات Docker (Evolution/Redis/Postgres/Hub)، حالة قواطع الدوائر |

`admin_dashboard` حالته `beta` وله مسار مخصص حقيقي (/admin_dashboard) — ليس معلباً. بقية مفاتيح RAW_MODULES لها مسارات مخصصة حية.

## 4) التحقق (محلي، على شجرة الفرع)

- `next build` ناجح — المساران الجديدان في مخرجات البناء: `/module/campaigns_admin` (صفحة مخصصة، وكتلة العميل تحمل عناوين الأقسام الحقيقية ولا أثر لـ«قيد التطوير») و`/api/campaigns/suppressions`.
- `tsc --noEmit` نظيف.
- كل المجموعات خضراء: الحملات **60/60** (52 أساس C-1 + 8 جديدة: طابور الموافقات، حدود السقف، رحلة السقف عبر المسار القائم بمحاكاة، تصفية الاستثناءات، وعقود مصدرية للصفحة والمصدر الواحد والمسار والكتالوج)، الصلاحيات 168، التواقيع 69، fix-ops ‏48، البريد 43+63، الحضور 29، csat ‏24، overlay ‏22، space-settings ‏21، المهام 20، responsive ‏19، fixtags ‏19، trash ‏18، nav ‏15، dialogs ‏13، inbox-appearance ‏13، fix-conversation ‏10 — وحراس WP3 (lint-guards) خضراء.

## 5) حدود صريحة

- لا SQL حي ولا تغيير مخطط: تاريخ/سبب/مصدر الانسحاب غير موجودين في `hub.contacts` — إن أراد المالك تتبّعهم فذلك مقترح أعمدة إضافية (opt_out_at/opt_out_source) يُقرَّر منفصلاً.
- تعديل السقف من هذه الصفحة يمر بمسار الخطوط القائم الذي يشترط `lines.manage` خادمياً (حامل campaigns.manage وحده يرى الصفحة لكن حفظ سقفه يُرفض من الخادم برسالة واضحة تصل عبر notify) — توحيد الصلاحيتين قرار مالك إن أراده.
- لا دمج ولا نشر في هذه الحزمة — بانتظار بوابة المالك.

## 6) ملحق الدمج والنشر (2026-11-24)

- **التوفيق على main المتحرك:** أثناء الخط هبط TAGPICKER ‏(#50، 3aeb4f4) ثم ASSIGN-FIX ‏(#51، 5558300) وWP4 ‏(#53، b45c82b) ووثائقهما (#52/#54، حتى 3bbf0e1). التعارضات كانت اتحادية فقط: coordination/STATUS.md وcoordination/QUESTIONS.md (Q-016 لـWP4 وQ-020 لهذه الحزمة معاً) وtests/campaigns/test.ts (52 أساس + 6 TAGPICKER + 8 إدارة الحملات = 66). لا تعارضات في كود التطبيق إطلاقاً.
- **بوابة الشجرة المدموجة (VPS):** build ناجح — /module/campaigns_admin في مخرجات البناء (7.12 kB)، tsc نظيف، **786 فحصاً، 0 فشل**: assign ‏85/85، الحملات 66/66، الصلاحيات 168/168، البريد 63+63، التواقيع 69/69، الحضور 29، csat ‏24، fix-ops ‏48، fixtags ‏20، space-settings ‏21، nav ‏15، overlay ‏22، responsive ‏19، المهام 20، trash ‏18، dialogs ‏13، inbox-appearance ‏13، fix-conversation ‏10، وحراس lint-guards خضراء؛ tests/visual مستثنى بيئياً كما هو موثق منذ WP0. والتحقق اللاحق بالفرق أثبت أن شجرة التطبيق/الاختبارات/العقود في فرع الدمج مطابقة بايتاً للشجرة المُبوَّبة (الفروق الوحيدة وثائق coordination).
- **الدمج:** PR #56 (mergeable_state: clean)، **merge commit e2421e1e842231e2fe36060da4a2d0b63ee21182**. PR #55 عُلّق عليه وأُغلق كمُستبدَل (اتّسخ بـSTATUS فقط بعد #54).
- **النشر:** من كلون خادم طازج عند e2421e1 (‎.env.local من ملفات الخادم نفسه) — صورة **tripyou-chathub-web:e2421e1**، BUILD_ID ‏**v3q6H9vLCRVUoVPPILwuS**، وسم التراجع **rollback-pre-e2421e1** (= صورة 5558300)، نسخة compose احتياطية **docker-compose.hub.yml.bak-20261124-002121**، سطر image: وحده تغيّر، بقية الحاويات لم تُمسّ.
- **الدخان:** / و/inbox و/settings و/module/campaigns و/module/campaigns_admin كلها **200**؛ GET /api/campaigns/suppressions ‏**401** (لا 404/500)؛ BUILD_ID المخدوم في HTML يساوي BUILD_ID الصورة؛ سجلات الحاوية نظيفة (campaignRunner يعمل بتكتكة 10 ثوانٍ).
