# هجرة الحوارات الأصلية إلى نظام التراكبات الموحد (2026-11-23)

فرع: `coordinator/native-dialog-migration` — من main ‏`19f0137` (اكتمال الخطة 1–13).
قرار المالك الصريح في المحادثة الرئيسية: «لا أريد رسائل من المتصفح» — فهُجّرت
آخر 18 نافذة أصلية (`window.confirm`/`alert`/`confirm()`) التي وثّقها تدقيق
المرحلتين 12+13 كمتبقية في صفحات الإدارة القديمة، إلى نظام المرحلة 2:
`ask()` للتأكيدات و`notify()` للتنبيهات. لا تغيير سلوكي آخر: نفس النصوص
العربية حرفياً، نفس الشروط، نفس النداءات، ونفس مسارات النجاح.

## جدول الهجرة (18 موقعاً)

| الملف | الموقع | الأصلي | البديل |
|---|---|---|---|
| module/contacts | BulkTagModal: لا وسم مختار | `alert('يرجى اختيار وسم أولاً')` | `notify({…'info'})` |
| module/contacts | BulkTagModal: خطأ الخادم | `alert(data.error \|\| 'حدث خطأ أثناء تعيين الوسوم')` | `notify({…'error'})` |
| module/contacts | BulkTagModal: استثناء | `alert(err.message)` | `notify({…'error'})` |
| module/contacts | CreateCampaignListModal: لا اسم | `alert('يرجى إدخال اسم للقائمة')` | `notify({…'info'})` |
| module/contacts | CreateCampaignListModal: خطأ الخادم | `alert(data.error \|\| 'فشل إنشاء القائمة')` | `notify({…'error'})` |
| module/contacts | CreateCampaignListModal: استثناء | `alert(err.message)` | `notify({…'error'})` |
| module/contacts | حفظ جهة: لا اسم ولا هاتف | `alert('يرجى إدخال الاسم أو رقم الهاتف')` | `notify({…'info'})` |
| module/contacts | حفظ جهة: فشل التعديل | `` alert(`فشل التعديل: ${err.error}`) `` | `notify({…'error'})` |
| module/contacts | حفظ جهة: فشل الإنشاء | `` alert(`فشل الإنشاء: ${err.error}`) `` | `notify({…'error'})` |
| module/contacts | حفظ جهة: استثناء | `` alert(`خطأ: ${err.message}`) `` | `notify({…'error'})` |
| module/contacts | حذف جهة اتصال | `` confirm(`هل أنت متأكد من حذف جهة الاتصال "${name}"؟`) `` | `await ask({title: نفس السؤال, danger: true})` + عودة مبكرة عند `!confirmed` |
| module/contacts | حذف جهة: فشل | `alert('فشل الحذف')` | `notify({…'error'})` |
| components/contacts/MergePreviewModal | فشل الدمج | `alert(resData.error \|\| 'فشلت عملية الدمج')` | `notify({…'error'})` |
| components/contacts/MergePreviewModal | استثناء الدمج | `` alert(`خطأ: ${e.message}`) `` | `notify({…'error'})` |
| module/canned | حذف رد جاهز | `` confirm(`حذف "${row.title}" نهائياً؟`) `` | `await ask({title: نفس السؤال, danger: true})` + عودة مبكرة |
| module/lines | حفظ خط: استثناء | `` alert(`خطأ: ${e.message}`) `` | `notify({…'error'})` |
| module/roles | تفعيل صلاحية حساسة | `window.confirm(…\nهل أنت متأكد؟)` | `await ask({title: الجملة الأولى, body: 'هل أنت متأكد؟'})` + عودة مبكرة |
| module/staff | حذف قسم (onClick مضمّن) | `` confirm(`حذف قسم «…»؟ سيتم فك ارتباط N موظف به.`) `` | `onClick` صار `async` + `await ask({title: نفس السؤال كاملاً, danger: true})` و`deptCall` عند التأكيد فقط |

قواعد النبرة: رسائل الخطأ والفشل ← `error`؛ مطالبات التحقق («يرجى…») ← `info`
(لا نوع «warning» في مفردات notify). التأكيدات الحذفية ← `danger: true`؛
تأكيد الأدوار تحذيري غير حذفي فبقي بلا `danger`، وسطرُه الثاني كان بعد `\n`
حرفي في النص الأصلي فنُقل إلى `body` وبقي مجموع النص مطابقاً.

## مواقع احتاجت عناية

1. **contacts وstaff — نمط المحتوى (الأهم):** صفحتا جهات الاتصال والموظفين
   كانتا ترسمان `<AppShell>` من مكوّن الصفحة نفسه، و`useOverlay()` لا يعمل
   هناك (سياق React يسري للأسفل فقط؛ فشل البناء أولاً بـ«useOverlay must be
   used within an OverlayProvider» أثناء التوليد الساكن). طُبّق النمط المعتمد
   أصلاً في canned/roles: فُصل المحتوى إلى `ContactsPageContent` /
   `StaffManagementPageContent` (نفس الجسم حرفياً، و`<AppShell>` في العوائد
   صارت شظية `<>`)، والتصدير الافتراضي صار غلافاً رقيقاً
   `<AppShell><…Content /></AppShell>` كما في الصفحتين المرجعيتين. الـDOM
   الناتج مطابق، وحالة AppShell (طيّ القائمة) محفوظة عبر تبويبات staff لأن
   الغلاف واحد دائماً.
2. **staff — onClick مضمّن متزامن:** حُوّل إلى `async () => { … }` مع إبقاء
   `deptCall({action:'dept_delete'})` مشروطاً بالتأكيد وحده.
3. **roles — نص بسطرين:** قُسّم عند `\n` الأصلي إلى title/body (انظر أعلاه).
4. باقي المواقع كانت داخل معالجات `async` قائمة (حذف canned/contacts،
   تبديل roles) فلم تتغير بنيتها، و`notify` دالة حرة لا تحتاج خطافاً —
   ولهذا لم تحتج نوافذ contacts الجماعية (BulkTagModal وCreateCampaignListModal)
   ولا MergePreviewModal أي إعادة هيكلة.

توفرّ السياق: كل الصفحات الست داخل AppShell الذي يركّب `OverlayProvider`
حول الأطفال، و`notify` تنقل عبر Toaster المركّب فيه أيضاً.

## التحقق

- **مسح الصفر:** `grep -rnE 'window\.(confirm|alert|prompt)|[^.]confirm\(|[^.]alert\(' apps/hub-web/src`
  لا يعيد أي موقع استدعاء حقيقي — الباقي سطران توثيقيان فقط داخل
  `lib/overlay/ask.ts` و`components/overlay/OverlayProvider.tsx` يصفان البديل.
  و`prompt(` غائب أصلاً من كل src.
- **اختبارات جديدة tests/dialogs: ‏13/13** — ماسح مصدري (يجرّد التعليقات بوعي
  بالسلاسل، ويثبت كشفه بعيّنات مزروعة) يفرض صفر مواقع أصلية في كل src،
  وتثبيتات لكل موقع مهجّر بنصه العربي الحرفي وبديله، وتثبيت لنمط المحتوى
  في contacts/staff. أي رجوع لنافذة أصلية يُفشل المجموعة.
- **الكل أخضر:** بناء ناجح (28 صفحة)، tsc نظيف، والمجموعات القائمة كما هي:
  صلاحيات 134، مهام 20، تواقيع 38، سلة 18، تراكبات 22، صندوق 43+63،
  مساحتي/إعدادات 16، تجاوب 16 (= 370) + 13 جديدة = **383**.

## مخاطر/ملاحظات

- تنبيهات `notify` توستات تختفي تلقائياً (أخطاء: 6 ثوانٍ) بدل نافذة حاجبة —
  هذا هو سلوك النظام الموحد المعتمد في بقية التطبيق (قرار §6/§15)، ولم
  يُخترع سلوك خاص لهذه الصفحات.
- لا SQL ولا تغيير قاعدة ولا أعلام في هذا الفرع.
