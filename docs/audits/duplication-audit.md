# تدقيق الازدواج ومصادر الحقيقة — TripYou_ChatHUB

- **الأمر:** مالك المشروع، 2026-11-24 («اخشى ان يكون هناك تعدد في المصادر للبيانات و تعدد للجداول و تداخل لنفس المسارات… اجري فحصا شاملا و تأكدا و ربطا صحيحا كي لا نعودو نعلق في التعديلات»).
- **النطاق:** قراءة فقط بالكامل — لا تعديل كود، لا كتابة على القاعدة الحية، لا دفع للمستودع. الكتابة الوحيدة هي هذا التقرير.
- **مصدر الكود:** `main` عند الرأس `23e4a7434301c2fc59274b54f6756e8972e7352b` عبر موصّل GitHub (قراءة `search_code`/`get_file_contents` عند هذا الـSHA تحديداً).
- **مصدر القاعدة:** فحص حي عبر Supabase Management API (المشروع `aypnxljvudjtasofiuhp`) — كل الأعداد `count(*)` فعلية بتاريخ التدقيق، وكل تعريفات الـviews مقروءة من `information_schema.views`.
- **حدّ موثّق:** موصّل GitHub أعاد HTTP 429 (حدّ معدل) في منتصف التدقيق؛ أُوقفت كل طلبات GitHub فوراً ولم تُستأنف. البنود التي لم تُستكمل بسبب ذلك موسومة صراحة «غير مُتحقق — حدّ GitHub» ولا يُبنى عليها حكم.
- **قاعدة الحكم:** تشابه الأسماء ليس دليلاً؛ كل نتيجة مبنية على مقارنة أعمدة + أعداد حية + مسارات كود مقروءة.

---

## §1 — خريطة المصدر القانوني (Canonical Source Map)

> هذه الخريطة هي المرجع الإلزامي: قبل أن تنشئ أي حزمة مستقبلية جدولاً أو عموداً أو مساراً أو مخزناً، تتحقق منها أولاً. «السطح» يعني طبقة قراءة/كتابة فوق المصدر نفسه، لا مصدراً ثانياً.

| المجال | الكيان / الإعداد | المصدر القانوني الوحيد | الأسطح والمستهلكون | ملاحظة |
|---|---|---|---|---|
| المحادثات | المحادثة | `hub.conversations` (172 صفاً) | view‏ `public.conversations`؛ كتّاب: webhook ‏(`lib/webhookHandlers/storeMessage.ts`) + ‏`api/conversations` + hubDb من المتصفح — انظر D-05 | لا جدول ثانٍ |
| الرسائل | الرسالة | `hub.messages` (2,198 صفاً) — **لا يُمسّ بنيوياً** | view‏ `public.messages`؛ الإرسال/التخزين عبر مسارات التخزين القائمة فقط | مصدر واحد نظيف |
| جهات الاتصال | جهة الاتصال | `hub.contacts` (4,756) | view‏ `public.contacts`؛ مسارات `api/contacts/*` | أعمدة مكررة داخله — D-11 |
| جهات الاتصال | أرقام الهواتف | `hub.contact_phones` (270) + حقول هاتف على صف الجهة | view‏ `public.contact_phones` | الحقول على الصف هي المستعملة فعلياً (1,984) — D-11 |
| الوسوم | كتالوج الوسوم | `hub.hub_tags` (35) | view‏ `public.hub_tags`؛ كاتبان — D-04 | الاسم مضلّل: الجدول اسمه hub_tags |
| الوسوم | إسناد الوسوم | `hub.contact_tags` ‏(4,773) + `hub.conversation_tags` ‏(11) | views عامة فوقهما | أعمدة المصفوفات على الصفوف ميتة — D-12 |
| الحالات | تعريفات حالات المحادثة | `hub.status_definitions` (11) | view‏ `public.status_definitions`؛ `hubDb.fetchStatuses/saveStatus` | عمودا ترتيب — D-08 |
| الموظفون | الموظف | `hub.staff` (6) | view‏ `public.staff`؛ `serverAuth` (pg) + `authDb` (PostgREST) | سطحا قراءة، مخزن واحد |
| الأدوار/الصلاحيات | الكتالوج والمنح | `hub.roles` ‏(5) + `hub.permissions` ‏(62) + `hub.role_permissions` ‏(119) | views عامة؛ `packages/contracts/*.json` مرايا ساكنة | الاسم العربي بعمودين — D-07 |
| الخطوط | الخط | `hub.lines` (3) | view‏ `public.lines`؛ كاتب واحد `api/lines` | أنظف مجال |
| الخطوط | من يستطيع الإرسال/الرد | `hub.line_access` ‏(11) + `hub.inbox_access` ‏(5) + `hub.line_send_grants` ‏(3) | `lib/access.ts` + NativeChatInbox | ثلاث طبقات لنفس القرار — D-10 |
| الطلبات | طلبات صلاحية/إسناد | `hub.line_send_requests` (13، قابلة للبتّ) | `/api/permission-requests` | النظام القديم بلا سجل — D-16 |
| الطلبات | طلبات اعتماد الحلّ | `hub.resolution_requests` (0) | `/api/resolution-requests` + ResolutionQueue | نظام منفصل لغرض مختلف — موثّق لا مكرر |
| الإشعارات | الإشعار | **`public.notifications` (655) — جدول أساسي في public** | كتّاب كثيرون كلهم إليه (webhook notify، permission-requests، access-requests، line-grants، conversations، campaignRunner) | توأم فارغ في hub — D-01 |
| الإعدادات | هوية الشركة + علم التوقيع | `hub.company_settings` (صف واحد id=1) | view‏ `public.company_settings`؛ `hubDb.fetchCompany/saveCompany` | مخزن محلي منافس — D-19 |
| الإعدادات | مفتاح/قيمة عام | **جدولان فيزيائيان**: `hub.app_settings` ‏(0 صفوف) للجديد، `public.app_settings` ‏(مفتاحان) للقديم | مفاتيح hub: ‏gamification، ‏trash_retention، رموز ‏trash_purge:*، ‏csat_templates؛ مفاتيح public: ‏after_hours، ‏auto_assignment | انظر D-02 — يجب توحيده |
| الإعدادات | التكاملات | `hub.integrations` (0 صفوف) | لا واجهة ولا API — خامل | D-17 |
| الإعدادات | مفاتيح API | `hub.api_keys` (0 صفوف) | لا سطح إدارة مُتحقق | D-17 |
| الوحدات | كتالوج الوحدات | **`RAW_MODULES` في `lib/mock-data.ts` (26) هو الفعّال وقت التشغيل** | `hub.feature_modules` ‏(22) لا يقرأه أي كود؛ `packages/contracts/modules.json` مرآة ثالثة | انحراف صامت — D-06 |
| المهام | المهمة وملحقاتها | `hub.tasks` ‏(1) + ‏task_events/comments/checklist/watchers/attachments | `/api/tasks/*` فقط؛ لا view عام | **مصدر واحد نظيف** |
| التواقيع | سياسة التوقيع | `public.signature_policy` (1) — المسار الجديد | `lib/signatures/server.ts` + ‏`/api/signatures/policy` | نموذج قديم موازٍ — D-03 |
| التواقيع | إعدادات التوقيع (قديم) | `public.signature_settings` (1) | `/api/signatures` القديم + تركيب التوقيع في الصندوق | D-03 |
| التواقيع | تواقيع/تفضيلات/أذونات الموظف | `public.staff_signatures` ‏(6) + `staff_signature_prefs` ‏(6) + `staff_signature_perms` ‏(6) | `lib/signatures/server.ts` | أعلام مكررة بين جدولين — D-03 |
| الحملات | الحملة والمستلمون | `public.campaigns` ‏(2) + `public.campaign_recipients` ‏(18) | `/api/campaigns/*` + `lib/campaignRunner.ts` | لا وجود لـ hub.campaigns حياً — D-17 |
| الحملات | قوالب الرسائل | `public.message_templates` (0) | C-1 يصله | مقابل الردود الجاهزة — D-26 |
| الردود الجاهزة | الرد الجاهز | `public.canned_responses` (6) | `/module/canned` + ‏`/api/canned-responses` | D-26 |
| الاجتماعات | الاجتماع | `hub.meetings` ‏(0) + `hub.meeting_deliveries` ‏(0) | **لا مسار كود إطلاقاً عند هذا الرأس** | يُبنى في مسار VO لاحقاً — D-17 |
| رضا العملاء | الإرسال/الرد | `hub.csat_sends` ‏(0) + `hub.csat_responses` ‏(0) | `lib/csat/*` | نظيف بنيوياً؛ القوالب: افتراضيات كود تُجاوَز من `hub.app_settings/csat_templates` عند أول حفظ |
| التدقيق | سجل التدقيق | `hub.audit_log` (10) | `/api/audit` + قسم الإعدادات | توأم ميت — D-09 |
| المجموعات | بيانات مجموعة واتساب | `hub.whatsapp_groups` ‏(386) + `whatsapp_group_members` ‏(25,346) | `lib/groupsSync.ts`؛ الربط بـ `chat_jid` نصياً | `hub.groups` ميت + `conversations.group_id` جسر ميت — D-13 |
| القوائم | قوائم جهات (جمهور) | `public.contact_lists` ‏(2) + `contact_list_members` ‏(368) | `api/contacts/lists` + جمهور الحملات | غرض مستقل موثّق |
| القراءة | مؤشر قراءة المستخدم | `public.inbox_read_receipts` (257) | `api/inboxes/read` | مقابل عدّاد المحادثة — D-24 |
| المفضلة | مفضلة الموظف | `hub.favorites` (17) | `/api/favorites` + FavoriteStar | تصادم اسم فقط — D-23 |
| المظهر | ثيم/مظهر المستخدم | localStorage عبر `lib/appearance.ts` + `lib/themes.ts` + AppContext (مفتاح الخط المختار `tripyou_hub_line_id` أيضاً محلي) | تفضيل جهاز/مستخدم — مشروع كتفضيل لا كبيانات عمل | مفاتيح دقيقة جزئياً غير مُتحققة — حدّ GitHub |
| الجدولة | ساعات العمل/خارج الدوام | `public.app_settings/after_hours` (weekly، معطّل، TZ آسيا/الرياض) | `lib/webhookHandlers/afterHours.ts` | أماكن جدولة أخرى فارغة — D-20 |


---

## §2 — سجل النتائج (Findings Register)

تصنيفات الخطورة: **[حية]** بيانات حية مزدوجة · **[كتابة]** مسار كتابة مزدوج · **[مرآة]** مرآة ساكنة منحرفة · **[ميتة]** بقايا ميتة/وهمية.

### D-01 — الإشعارات: جدولان أساسيان، الحيّ في public والفارغ في hub [حية]
- **الدليل:** `public.notifications` جدول أساسي، **655 صفاً** (أنواع: new_message ‏604، assignment ‏26، permission_request ‏12، line_permission_result ‏7، access_request ‏3، permission_result ‏3؛ ‏335 مقروءة). `hub.notifications` جدول أساسي آخر بنفس الأعمدة الجوهرية (ناقصاً `chat_jid`/`instance_name` الموجودين في public) و**0 صفوف**، ولا أي مسار كود إليه (بحث `hub.notifications` في src = صفر).
- **كل الكتّاب الفعليين يكتبون public**: `lib/webhookHandlers/notify.ts` (إدراجان)، `api/permission-requests`، `api/access-requests`، `api/line-grants`، `api/conversations` (تصعيد)، `lib/campaignRunner.ts`.
- **الحكم:** public هو القانوني بحكم الواقع؛ hub.notifications قشرة فارغة ستنحرف بصمت عند أي عمل مستقبلي يفترض أن hub هو المصدر.
- **التوحيد المقترح:** إعلان public.notifications قانونياً الآن، وحذف/أرشفة hub.notifications في حزمة قاعدة (أو تحويله view) حتى لا يُكتب فيه بالخطأ.
- **الوسيلة:** حزمة FIX-DUP قاعدة بيانات (قرار مالك للحذف).

### D-02 — app_settings: مخزن مفتاح/قيمة واحد منطقياً، جدولان فيزيائياً [حية]
- **الدليل:** `hub.app_settings` ‏(0 صفوف حية) و`public.app_settings` ‏(صفّان: `after_hours`، `auto_assignment`) — نفس البنية (key/value jsonb/updated_at). الكود يقسّم المفاتيح بالسكيمة المكتوبة يدوياً في كل مستدعٍ: hub لـ `gamification` ‏(`api/settings/gamification`)، `trash_retention` ‏(`api/trash/retention`)، رموز `trash_purge:<id>` ‏(`api/trash/[id]/purge`)، `csat_templates` ‏(`api/settings/csat-templates` + `lib/csat/server.ts`)؛ وpublic لـ `after_hours` ‏(`webhookHandlers/afterHours`) و`auto_assignment` ‏(`webhookHandlers/autoAssign`).
- **الأثر الحي:** كل مستهلكي hub يقرأون اليوم جدولاً فارغاً ويعملون بالافتراضيات المبرمجة — أي حفظ أول لأيٍّ منها سيبدأ التفرّع فعلياً.
- **التوحيد:** جدول واحد (الأرجح hub.app_settings لأنه وجهة كل الجديد) + ترحيل المفتاحين القديمين + مسح كود يستبدل كل الاستدعاءات بدالة مخزن واحدة.
- **الوسيلة:** حزمة FIX-DUP (كود + SQL بموافقة).

### D-03 — التواقيع: نموذجان للتخزين ومسارا قراءة/كتابة من جيلين [كتابة]
- **الدليل:** المسار الجديد `lib/signatures/server.ts` يقرأ/يكتب `public.signature_policy` مع **سقوط رجعي مبرمج** إلى `public.signature_settings` (`storage: 'signature_policy' | 'legacy'`)؛ والمسار القديم `/api/signatures` يقرأ `signature_settings` + `staff_signatures` مباشرة، وتركيب التوقيع في الصندوق ما زال على النموذج القديم (موثّق أصلاً في تسليم SIG-FIX عند بوابته). جداول public الخمسة حية: policy ‏1، settings ‏1، staff_signatures ‏6، prefs ‏6، perms ‏6.
- **ازدواج أعلام داخل النموذج:** `staff_signatures.allow_custom_edit/can_disable_signature` مقابل `staff_signature_perms.allow_custom_edit/can_disable` — القيم متطابقة اليوم (6/6 موظفين، 0 اختلافات، و`prefs.enabled` ≡ `signatures.is_active`) لكنها تُحفظ في جدولين.
- **شذوذ موضع:** كل جداول التواقيع في public بينما بقية النظام في hub، وعلم التفعيل `signature_auto_compose` في `hub.company_settings`.
- **التوحيد:** تسلسل تقاعد النموذج القديم المعرّف أصلاً في مقترح SIG-FIX ‏(Q-015 §2): مصدر سياسة واحد، والأعلام الفردية في جدول واحد.
- **الوسيلة:** قرار المالك المنتظر في بوابة SIG-FIX (Q-015) — لا حزمة جديدة.

### D-04 — الوسوم: كاتبان مستقلان لكتالوج واحد + مصدر قراءة ثالث قديم [كتابة]
- **الدليل:** مسارات الخادم تكتب `hub.hub_tags` بـ pg ‏(`api/tags` إدراج، `api/tags/[id]` تحديث)، و`hubDb` في المتصفح يكتب الكتالوج نفسه عبر PostgREST ‏(`.from('hub_tags').insert/update/delete` في `createTag/updateTag/deleteTag`) أي عبر view العام. وإسناد الوسوم يُكتب من الطرفين أيضاً (مسارات contacts tags/bulk-tag خادمياً، وhubDb عميلاً). وفوق ذلك: `api/contacts/tags` ما زال يقرأ العمود القديم `hub.contacts.tags` (مصفوفة نصية) كمصدر توافق رجعي ثالث.
- **الأثر:** كاتبان بتقنيتين وصلاحيتين مختلفتين (pg خادمي مقابل PostgREST بصلاحيات RLS) لنفس الصفوف — أي تغيير قاعدة في أحدهما لا يراه الآخر.
- **التوحيد:** كاتب واحد (الخادم) للكتالوج والإسناد؛ hubDb يتحول لقراءة فقط أو يستدعي الـAPI.
- **الوسيلة:** حزمة FIX-TAGS الجارية جزئياً (التصنيف والمنتقي) + بند متابعة للكاتب الواحد.

### D-05 — المحادثات: 3+ مسارات كتابة مستقلة لنفس الصفوف [كتابة]
- **الدليل:** (1) webhook: ‏`storeMessage.ts` upsert على `(chat_jid, line_id)` بـ pg على hub؛ (2) ‏`api/conversations` إدراج بـ pg؛ (3) hubDb/العميل upsert عبر view العام (موثّق في `db/public_features_setup.sql` أن تزامن الحالة/الإسناد من العميل احتاج عمود `updated_at`)؛ (4) ‏`api/contacts/[id]` يحدّث `title/contact_id` على المحادثة.
- **الحكم:** لا جدول مكرر، لكن تعدد الكتّاب بتقنيتين هو أخطر نمط انحراف مستقبلي (قواعد تعارض مختلفة: ON CONFLICT عند الـwebhook مقابل update عادي عند العميل).
- **التوحيد:** توثيق-واعتماد الآن + توحيد تدريجي: كل كتابات الحالة/الإسناد عبر خدمة خادم واحدة؛ يبقى الـwebhook كاتب الإنشاء/الرسائل.
- **الوسيلة:** WP5/WP10 (إعادة هيكلة الصندوق) — يُسجَّل كقيد ملزم لهما.

### D-06 — كتالوج الوحدات: ثلاث مرايا، والفعّالة هي الساكنة [مرآة]
- **الدليل:** `hub.feature_modules` = **22 صفاً**؛ `RAW_MODULES` في `lib/mock-data.ts` = **26** (دراسة التوحيد 2026-11-23، والملف يصرّح أنه «مرآة» لـ contracts)؛ `packages/contracts/modules.json` مرآة ثالثة (عددها الدقيق: **غير مُتحقق — حدّ GitHub**؛ وQ-014 مفتوح أصلاً لانحرافها). الانحراف المُتحقق: 4 مفاتيح في RAW بلا صف قاعدة (`favorites`، `canned`، `appearance`، `labels`)، و**10 وحدات** حالتها `live` في RAW و`coming_soon` في القاعدة (contacts، campaigns، notifications، lines، inboxes، groups_admin، staff، roles، signature، settings)؛ القاعدة: live ‏3 فقط (inbox، tasks، profile). **لا كود يقرأ `hub.feature_modules` وقت التشغيل** — AppContext و`module/[key]` يستهلكان RAW_MODULES حصراً.
- **الحكم:** الانحراف صامت بالكامل؛ أي تعديل حالة وحدة في القاعدة لا أثر له، وأي تعديل في RAW لا ينعكس.
- **التوحيد:** مصدر واحد مولّد: إما توليد RAW من القاعدة بسكربت + اختبار تزامن، أو إعلان RAW قانونياً وحذف طموح القاعدة. واختبار تزامن للعقود في CI.
- **الوسيلة:** Q-014 القائم + WP-IA-1 (يحذف 3 إدخالات سكك ويزامن العقود لها) + قرار منسّق للاتجاه.

### D-07 — اسم الدور العربي: عمودان متطابقان، قارئان منقسمان [مرآة]
- **الدليل:** `hub.roles.title_ar` و`hub.roles.name_ar` — القيم متطابقة على الأدوار الخمسة كلها (name_ar رُحّل من title_ar في DB-FIX). القارئون منقسمون: `hubDb.fetchRoles` و`api/staff` يقرآن `title_ar` (مع `coalesce(r.title_ar, r.key)`)، ومسارات التواقيع تقرأ `name_ar` (وهو أصل عطل SIG-FIX قبل إضافة العمود).
- **التوحيد:** `name_ar` قانوني (الأحدث والأصرح)، و`title_ar` يُجمَّد ثم يُحذف بعد مسح القرّاء؛ قارئ واحد `loadRoles` (أنجزه SIG-FIX على فرعه، لم يُدمج بعد).
- **الوسيلة:** SIG-FIX عند دمجه + DB-FIX-2 لحذف العمود لاحقاً.

### D-08 — ترتيب الحالات: عمودا ترتيب، أحدهما يُكتب والآخر يُقرأ [مرآة]
- **الدليل:** `hub.status_definitions` فيه `sort_order` و`ordinal` (أضافه DB-FIX مُعبّأً بترتيب الرؤية). في كود main الحالي: `fetchStatuses` يرتّب بـ `sort_order, ordinal, created_at` لكنه يعرض `StatusRow.ordinal = sort_order ?? ordinal` (أي الحقل المعروض هو sort_order فعلياً)، و`reorderStatuses` و`saveStatus` يكتبان **`sort_order` فقط** — فأي إعادة ترتيب تُحدّث عموداً وتترك الثاني قديماً، والترتيب الفعلي عند تساوي sort_order (توجد قيم مكررة: sort_order=1 لثلاث حالات) يعتمد على ordinal المتجمّد.
- **قذارة بيانات مرافقة:** الجدول الحي يحوي صفوف اختبار (codes مثل `______` و`STATUS_MW…` و`PROMOTION` وعناوين «تان/بلاب/مثال»)، ومفردات الحالات في `conversations.status` أحرف صغيرة (open/in_progress/resolved) مقابل `code` أحرف كبيرة في التعريفات — ربطهما ترجمة في الكود (`lower(sd.code)=c.status`).
- **التوحيد:** عمود ترتيب واحد يُكتب ويُقرأ (الأرجح ordinal يُكتب من إعادة الترتيب ويُهجَر sort_order، أو العكس) + تنظيف صفوف الاختبار.
- **الوسيلة:** FIX-TAGS الجارية (الحالات ضمن نطاقها) + بند قاعدة صغير.

### D-09 — التدقيق: توأم ميت ونشاط بلا كاتب [ميتة]
- **الدليل:** `hub.audit_log` حيّ (10 صفوف: role_permission.grant/revoke، group.participants.*، task.create). `hub.audit_logs` (0 صفوف) نفس المفهوم بأعمدة معاد تسميتها (`target_entity`/`meta`/`created_at`) ولا يظهر إلا في وثيقة قديمة و`db/supabase_master_setup.sql` — **صفر كود تطبيق**. `hub.staff_activity_log` (0) من هجرة 0012 ولا كاتب له بعد (كاتبه الطبيعي ATT-1 الجاري).
- **التوحيد:** حذف `audit_logs`؛ إبقاء `staff_activity_log` موسوماً «بانتظار ATT-1».
- **الوسيلة:** DB-FIX-2 (حذف) + ATT-1 (تفعيل).

### D-10 — قرار «من يستطيع الإرسال»: ثلاث طبقات، إحداها زائدة 100% اليوم [حية]
- **الدليل:** `hub.line_access.can_send` ‏(11 صفاً، الكل true)، `hub.line_send_grants` ‏(3 صفوف) — **أزواجها الثلاثة (موظف، خط) موجودة كلها أصلاً في line_access بـ can_send=true (3/3)** فلا تضيف معلومة؛ و`hub.inbox_access.can_reply` ‏(5) طبقة ثالثة على مستوى الصندوق. مكوّن الصندوق يستشير الجدولين معاً عند قرار الإرسال.
- **التوحيد:** `line_access` هو مصدر القدرة؛ `line_send_grants` يُعاد تعريفه صراحة كسجل تاريخي لفعل المنح (audit) لا كمصدر قرار، أو يُلغى من القرار.
- **الوسيلة:** متابعة FIX-OPS (نظام الطلبات/المنح نفسه) — قرار منسّق موثّق.

### D-11 — أعمدة جهات الاتصال المكررة والميتة [ميتة/حية]
- **الدليل (أعداد حية على 4,756 جهة):** `primary_phone` ≡ `primary_phone_e164` (1,984 ممتلئة في كليهما، **0 اختلاف**)؛ `normalized_phone` فارغ (NULL) على **الكل** — تمثيل ثالث للهاتف لم يُعبّأ قط؛ `organization` و`company` كلاهما فارغ على كل الصفوف (0 ممتلئة)؛ `full_name` و`display_name` يختلفان على **11 فقط** من 4,756. وفوق ذلك: 2,771 جهة بلا هاتف في أي مكان، و270 فقط لها صفوف في `contact_phones` بينما 1,984 تحمل الهاتف على صف الجهة نفسه — أي «الهاتف الأساسي» يعيش عملياً على صف الجهة لا في جدول الأرقام.
- **التوحيد:** إبقاء `primary_phone_e164` + `display_name` (كاسم عرض اختياري صريح) وحذف/تجميد الباقي؛ وقرار صريح: هل `contact_phones` هو مصدر الأرقام المتعددة فقط؟
- **الوسيلة:** DB-FIX-2 + أعمال جهات الاتصال القادمة.

### D-12 — مصفوفات الوسوم على الصفوف: أعمدة ميتة بجانب جداول العلاقة [ميتة]
- **الدليل:** `contacts.tags` غير فارغة على **0/4,756** و`conversations.tags` على **0/172**، بينما الحقيقة في `contact_tags` ‏(4,773) و`conversation_tags` ‏(11). (قراءة التوافق الرجعي للعمود في `api/contacts/tags` موثقة في D-04.)
- **التوحيد:** حذف العمودين بعد إزالة قارئ التوافق، أو توثيقهما «محجوز/مهجور» لمنع أي كاتب مستقبلي.
- **الوسيلة:** DB-FIX-2.

### D-13 — المجموعات: جدول ميت وجسر مكسور وعنوانان لنفس المجموعة [ميتة]
- **الدليل:** `hub.groups` ‏(0 صفوف) مهجور لصالح `hub.whatsapp_groups` ‏(386). `hub.conversations.group_id` = NULL على **كل** الصفوف الـ172 — لا رابط FK؛ الربط الوحيد `chat_jid` نصّي (116 صف محادثة جماعية / 112 JID، كلها موجودة في whatsapp_groups). وعلى الصفوف المرتبطة: `conversations.title` يختلف عن `whatsapp_groups.subject` في **116/116**، و`contact_id` يختلف في 103/116 (و`whatsapp_groups.contact_id` فارغ على كل الـ386) — عنوانان ورابطا جهة مختلفان لنفس المجموعة يُعرضان في أسطح مختلفة.
- **التوحيد:** حذف `hub.groups` و`conversations.group_id` (أو تفعيله فعلياً)، وإعلان subject مصدر اسم المجموعة وtitle اسماً خاصاً بالمحادثة/الخط.
- **الوسيلة:** DB-FIX-2 + WP7 (لوحة المعلومات تعرض بيانات المجموعة).

### D-14 — المسار الجذري مكرر حرفياً مع /inbox [كتابة-مسار]
- **الدليل:** `app/page.tsx` ‏(285B) و`app/inbox/page.tsx` ‏(291B) قُرئا كاملين عند الرأس: جسم متطابق (AppShell + NativeChatInbox) بفارق عمق الاستيراد واسم المكوّن فقط.
- **التوحيد:** تحويل `/` إلى redirect لـ `/inbox` (أو العكس) — سطح واحد بعنوانين مقبول فقط إن كان مقصوداً وموثّقاً.
- **الوسيلة:** إصلاح صغير مستقل أو WP12.

### D-15 — ‏/design-kit: سطح يتيم حي في الإنتاج [ميتة]
- **الدليل:** صفحة قائمة في فهرس المسارات عند الرأس، ليست في كتالوج الوحدات، وبلا حارس صلاحية (دراسة التوحيد F11)، وتصلها الجلسة المسجّلة داخل AppShell.
- **التوحيد:** حذفها من الإنتاج أو حجبها بعلم تطوير مثل حزام المعاينة (`PREVIEW_FIXTURES`).
- **الوسيلة:** WP11.

### D-16 — نظاما طلبات: أحدهما ينشئ إشعارات بلا سجل قابل للبتّ [كتابة]
- **الدليل:** `/api/permission-requests` فوق `hub.line_send_requests` (13 صفاً: assignment ‏8، line_reply ‏2، read ‏2، group_join ‏1 — نظام قابل للبتّ باعتماد `inbox.approve_access`). و`/api/access-requests` القديم (POST فقط) ينشئ إشعارات نوع `access_request` (3 حية في public.notifications) **بلا أي سجل طلب خلفها** — لا يمكن البتّ فيها بنيوياً (أصل إصلاح FIX-OPS). وتتعايش في الإشعارات مفردات متقاربة: `permission_request` ‏(12) و`permission_result` ‏(3) و`line_permission_result` ‏(7) و`assignment` ‏(26).
- **التوحيد:** تقاعد `/api/access-requests` (تحويله إلى إنشاء line_send_requests أو إغلاقه) وتوحيد مفردات الأنواع.
- **الوسيلة:** قرار منسّق مسجّل أصلاً في سجل البنود (متابعة FIX-OPS).

### D-17 — مخطط وهمي وبقايا خاملة [ميتة]
- **الدليل (pg_class على السكيمتين):** لا وجود حيّ إطلاقاً لـ: جداول تقارير 0006 ‏(`report_definitions/report_schedules/report_runs/metrics_daily/conversation_facts`)، `hub.line_events` ‏(0002)، `hub.campaigns` ‏(مكان محجوز في 0007)، `saved_audiences` (غير موجود حتى في كود المستودع — يأتي مع Q-012 لحزمة C-1). وحاضر لكن ميت: `hub.events_outbox` ‏(0، لا قارئ/كاتب في الكود)، `hub.tag_rules` ‏(0، لا كود)، `hub.integrations` ‏(0، لا واجهة)، `hub.api_keys` ‏(0)، `hub.notification_preferences` ‏(0)، `hub.push_subscriptions` ‏(0)، `hub.meetings/meeting_deliveries` ‏(0، لا مسار كود — مسار VO سيبنيه)، `hub.staff_sessions/staff_presence` ‏(0/0 — ATT-1 الجاري كاتبها).
- **الحكم:** ليست ازدواجاً، لكنها سطح وهمي يدعو أي مطوّر لبناء على الفراغ (وهو ما كاد يحدث مع الحملات على hub.campaigns).
- **التوحيد:** وسم كلٍّ منها في §1 أعلاه بحالته، وحذف ما لا خطة له (events_outbox، tag_rules) عند DB-FIX-2.
- **الوسيلة:** سجل البنود + الحزم المعنية (R-تقارير، C-1، VO، ATT-1).

### D-18 — صلاحيات: بذور بلا منح، وبوابات عميل فقط، ومرايا عقود [مرآة]
- **الدليل:** الكتالوج 62 مفتاحاً و119 منحة (super_admin ‏61، sales_lead ‏35، support_agent ‏15، observer ‏5، trainee ‏3). **`inbox.revoke` هو المفتاح الوحيد بصفر منح — ولا حتى للمدير الأعلى** (61/62)، فأي فرض له يرفض الجميع. صفحة `module/[key]` تفرض الصلاحية **في العميل فقط** (`user.permissions.includes(...)` على RAW_MODULES الساكن، بلا فحص خادم في الصفحة). مفاتيح أسطح «قيد التطوير» ممنوحة وتعمل كبوابات لشاشات ComingSoon ‏(meetings.*، reports.*، channels.manage، notifications.send، system.health) — مرجعيتها في مسارات الخادم: **غير مُتحقق — حدّ GitHub**. `chat.start` مخطط (WP8) وغير مبذور. مرآتا `packages/contracts/permissions.json`/`roles.json` مقابل الحي (62/5): **غير مُتحقق — حدّ GitHub**.
- **التوحيد:** منح inbox.revoke أو حذف المفتاح؛ نقل بوابة [key] لفحص خادم؛ مسح «مبذور↔مُشار إليه» كامل في WP13.
- **الوسيلة:** WP8 (chat.start) + WP13 (تدقيق ختامي) + إصلاح صغير للمنح.

### D-19 — هوية الشركة: مخزن قاعدة مقابل مخزن محلي في المتصفح [حية] — **إصلاحه جارٍ**
- **الدليل:** الهوية القانونية في `hub.company_settings` (صف واحد) عبر قسم «عام»، وبجانبها تبويب «الهوية» في `/admin_appearance` يحفظ **محلياً** ويبثّ للشريط (شكوى المالك باللقطتين 2026-11-24). مفتاح localStorage الدقيق: **غير مُتحقق — حدّ GitHub**.
- **الحالة:** قرار المنسّق مُدخَل أصلاً في خط WP-IA-1 قبل دمجه: «عام» هو المحرر الوحيد، حذف تبويب الهوية، قتل المخزن المحلي، إعادة توجيه المستهلكين للقاعدة. تُغلق هذه النتيجة بدليل دمج WP-IA-1.
- **الوسيلة:** WP-IA-1 (قيد التنفيذ).

### D-20 — الجدولة وساعات الهدوء: إعداد واحد حي وثلاثة أماكن فارغة ومنطقة زمنية خاطئة [حية-إعداد]
- **الدليل:** الجدول الأسبوعي الوحيد الحي في `public.app_settings/after_hours` (معطّل حالياً، المنطقة الزمنية المخزنة `Asia/Riyadh` بينما منطقة المالك Asia/Damascus؛ و`hub.company_settings.timezone` مخزّن أيضاً `Asia/Riyadh`). بالمقابل: `hub.work_schedules` ‏(0) و`hub.staff.schedule_id` فارغ على كل الموظفين (FK إلى لا شيء). ومفهوم «ساعات الهدوء» يعيش في حارس مخاطر الصندوق (NativeChatInbox) بينما وُعد به في سطح الخطوط (وثّقه تسليم WP-IA-1: الهدوء لم يوجد قط في صفحة الخطوط).
- **التوحيد:** ATT-1 يجعل الورديات/الجداول في `work_schedules` فعلياً أو يُلغي الـFK؛ تصحيح المنطقة الزمنية المخزنة لقرار مالك؛ ومكان واحد موثّق لساعات الهدوء.
- **الوسيلة:** ATT-1 (جارٍ) + قرار منطقة زمنية.

### D-21 — سطحا الوصول لقاعدة واحدة: pg مباشر على hub مقابل PostgREST عبر views ‏public [مرآة — مُعتمد وموثّق]
- **الدليل:** 27 view في public كلها `SELECT` أعمدة كاملة من جداول hub المقابلة (تحقق حي: تطابق الأعمدة 27/27 بعد DB-FIX). الكود منقسم تقنياً: خادم pg ‏(`q()`) يكتب/يقرأ `hub.*` صراحة، وPostgREST ‏(`.from()` بلا سكيمة = public) يقرأ/يكتب عبر الـviews (hubDb، authDb، signatures/server، ومسارات pins/polls/favorites). الكتابة عبر view ممكنة لأنها views بسيطة قابلة للتحديث.
- **الحكم:** مخزن فيزيائي واحد (لا ازدواج بيانات)، لكن السطح المزدوج هو ما أنتج انحراف الأعمدة التاريخي (قبل DB-FIX) وسيعيد إنتاجه إن أُضيف عمود لجدول hub دون تحديث viewه.
- **التوحيد:** اعتماد وتوثيق: «hub هي الحقيقة؛ views ‏public سطح PostgREST فقط» + **اختبار تكافؤ آلي** (parity) في CI يفشل عند أي عمود ناقص — وهو الفحص اليدوي الذي أجراه DB-FIX ويجب أتمتته.
- **الوسيلة:** WP13 + قاعدة عمل دائمة في §1.

### D-22 — مصادر إعداد الاتصال: قيم احتياطية مضمّنة في الكود بجانب env [حية-إعداد/أمني]
- **الدليل (دون أي قيمة):** `lib/pg.ts` يحمل سلسلة اتصال احتياطية كاملة مضمّنة في الكود (بما فيها اعتماد) تُستخدم عند غياب `DATABASE_URL` من البيئة، و`lib/supabase.ts` يحمل مفتاحاً احتياطياً مضمّناً بجانب env. أي الإعداد له مصدران: البيئة والكود.
- **الحكم:** خارج الازدواج البنيوي لكنه نفس المرض (مصدران لحقيقة واحدة) وبخطر أمني أعلى — الكود في مستودع عام.
- **التوحيد:** حذف الاحتياطيات المضمّنة (env فقط) + تدوير الاعتماد المضمّن (يرتبط ببند تدوير المفاتيح المنشورة المفتوح عند المالك).
- **الوسيلة:** إصلاح فوري صغير + قرار المالك القائم بشأن التدوير. **(لا قيمة سرية منقولة في هذا التقرير.)**

### D-23 — «المفضلة»: تصادم اسم لا ازدواج بيانات [توثيق]
- `hub.favorites` ‏(17) مفضلة موظف (مجموعات/رسائل/محادثات) مقابل `contacts.is_favorite` ‏(3 جهات) علم على الجهة — غرضان مختلفان باسم واحد. يُوثَّق في §1 لمنع الخلط مستقبلاً. لا إجراء.

### D-24 — مفاهيم «القراءة» الثلاثة [توثيق]
- `public.inbox_read_receipts` ‏(257 — مؤشر قراءة لكل مستخدم/محادثة، معرّفاته TEXT وهي ملاحظة DB-FIX المعروفة)، `hub.conversations.unread_count` ‏(42 محادثة > 0 — عدّاد المحادثة)، `notifications.read_at` ‏(335/655 — علم الإشعار). دلالات مختلفة مشروعة؛ توفيق الإيصالات مع العدّاد في الكود: **غير مُتحقق — حدّ GitHub**. لا إجراء قبل WP4/WP5.

### D-25 — نظاما «طلب ثم اعتماد» [توثيق]
- `line_send_requests` (صلاحيات/إسناد) و`resolution_requests` (اعتماد حلّ + CSAT) — نفس النمط، مجالان مختلفان، جدولان منفصلان بقرار تصميم CSAT-1. ليسا ازدواجاً؛ يُمنع دمج أيٍّ منهما في الآخر أو إنشاء ثالث بلا الرجوع لـ§1.

### D-26 — مخزنا نصوص قابلة لإعادة الاستخدام [مراقبة]
- `public.canned_responses` ‏(6 — ردود سريعة للصندوق) و`public.message_templates` ‏(0 — قوالب حملات، يصله C-1). مفهوم واحد («نص جاهز بمتغيرات») بمخزنين ومستهلكين مختلفين اليوم. لا توحيد الآن؛ يُراقب عند C-2 (التسلسلات) كي لا يتفرّع ثالث.

---

## §3 — شهادة النظافة (Clean Bill)

مجالات فُحصت وثبت أنها أحادية المصدر فعلياً (بالدليل الحي):

1. **المهام** — `hub.tasks` وملحقاتها، مسار API واحد (`/api/tasks/*`)، لا view عام ولا مرآة. أنظف مجال في النظام.
2. **تخزين الرسائل** — جدول أساسي واحد `hub.messages` ‏(2,198) وview قراءة فوقه؛ لا جدول رسائل ثانٍ في أي سكيمة.
3. **صف إعدادات الشركة** — صف واحد (`id=1`) في `hub.company_settings`، والـview العام مرآة حرفية له (الاستثناء الوحيد هو المخزن المحلي في D-19، وإصلاحه جارٍ).
4. **كتالوج الصلاحيات كبيانات** — `hub.permissions/roles/role_permissions` ‏(62/5/119) مصدر وحيد، وviews عامة فوقه؛ المشاكل في الفرض والمنح (D-18) لا في تعدد الكتالوج.
5. **بيانات الحملات فيزيائياً** — `public.campaigns/campaign_recipients` فقط؛ لا توأم hub حيّ (الخطر كان وهمياً وانتهى بالتثبت: hub.campaigns غير موجود أصلاً).
6. **سلة المحذوفات** — مجموعة واحدة `hub.trash_registry/trash_chat_hidden/trash_message_hidden` بلا منافس.
7. **جداول CSAT** — `hub.csat_sends/csat_responses/resolution_requests` مجموعة واحدة حديثة بلا إرث موازٍ.
8. **سلامة بيانات جهات الاتصال من التكرار** — 0 أرقام هاتف مشتركة بين أكثر من جهة؛ وقيم `title_ar` ≡ `name_ar` على الأدوار الخمسة (الازدواج بنيوي في D-07 لا بياناتي)؛ وأعلام التواقيع الفردية متطابقة بين جدوليها اليوم (D-03 بنيوي لا بياناتي).
9. **مسارات متقاعدة نظيفة** — `/module/settings` تحويل خالص إلى `/settings` (قُرئ كاملاً)؛ لا صفحة إعدادات ثانية كامنة خلفه.
10. **تكافؤ الـviews الحالي** — 27/27 view تعرض كل أعمدة جدول hub المقابل (فحص حي بعد DB-FIX)؛ الانحراف التاريخي مُصلَح، والمطلوب أتمتة الفحص فقط (D-21).

## ملحق — غير مُتحقق بسبب حدّ GitHub (429)، يحتاج مروراً واحداً لاحقاً
1. عدد `packages/contracts/modules.json` الدقيق ومقارنته بنداً ببند؛ ومرآتا `permissions.json`/`roles.json` مقابل الحي (62/5).
2. جرد دوال hubDb الكامل وكتّاب الرسائل الدقيقون (مواضع INSERT) — أثره على D-05 توثيقي لا حكمي.
3. مفاتيح localStorage الدقيقة لمخزن الهوية المحلي ومخزن المظهر، واستخدام `user_metadata`.
4. مرجعية مفاتيح الأسطح الخاملة (meetings/reports/channels/notifications.send/system.health) في مسارات الخادم.
5. نصّا مسارَي `/api/access-requests` و`/api/permission-requests` عند هذا الرأس (الأدلة الثانوية قوية ومتسقة مع الأعداد الحية).
6. توفيق `inbox_read_receipts` مع `unread_count` في الكود (D-24).
