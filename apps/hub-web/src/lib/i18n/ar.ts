/**
 * ملف النصوص العربية الواحد (WP3 — G10، خطة التنفيذ V2 §5-WP3).
 *
 * كل نص واجهة جديد يُعرَّف هنا ويُستهلك بالاستيراد، ولا يُكتب كنص
 * حرفي داخل المكوّنات. نُقلت نصوص التراكبات من lib/overlay/texts.ts
 * إلى هنا (قسم overlay) ويبقى المسار القديم قائماً كطبقة إعادة
 * تصدير موثّقة حتى لا ينكسر أي استيراد قائم.
 *
 * البنية: أقسام بحسب المجال (overlay / common / ui)، وكل قيمة نص
 * عربي كامل — لا اختصارات إنجليزية في الواجهة (قاعدة §0).
 */
export const AR = {
  /** نصوص نظام التراكبات (منقولة من lib/overlay/texts.ts في WP3) */
  overlay: {
    confirm: 'تأكيد',
    cancel: 'إلغاء',
    close: 'إغلاق',
    back: 'رجوع',
  },
  /** أفعال عامة مشتركة بين الشاشات */
  common: {
    save: 'حفظ',
    cancel: 'إلغاء',
    delete: 'حذف',
    edit: 'تعديل',
    add: 'إضافة',
    remove: 'إزالة',
    close: 'إغلاق',
    back: 'رجوع',
    search: 'بحث',
    retry: 'إعادة المحاولة',
    loading: 'جارٍ التحميل',
  },
  /** نصوص مكوّنات components/ui الموحّدة */
  ui: {
    /** نجمة المفضلة (FavoriteStar) */
    favoriteAdd: 'إضافة إلى المفضلة',
    favoriteRemove: 'إزالة من المفضلة',
    favoriteOn: 'في المفضلة',
    favoriteOff: 'ليست في المفضلة',
    /** شارة التثبيت/القفل (PinLockBadge) */
    pinned: 'مثبتة',
    locked: 'مقفلة',
    /** رقاقة الوسم (TagChip) */
    tagRemove: 'إزالة الوسم',
  },
  /**
   * أسماء الأدوار العربية احتياطياً بحسب مفتاح الدور (SIG-FIX).
   * المصدر الأول للاسم هو عمود hub.roles.name_ar (يضيفه DB-FIX حياً
   * معبّأً بالأسماء الرسمية) ثم title_ar الحيّ؛ هذه الخريطة سقوط
   * دفاعي أخير عندما يغيبان عن الصف، حتى لا يظهر مفتاح الدور
   * الإنجليزي في الواجهة أبداً. القيم مطابقة لأسماء الأدوار الحية
   * وقت كتابتها (2026-11-24).
   */
  roles: {
    super_admin: 'مدير النظام الأعلى',
    sales_lead: 'مدير المبيعات',
    support_agent: 'موظف دعم',
    trainee: 'متدرب',
    observer: 'مراقب جودة',
  },
  /** نصوص تفاعلات المحادثة (WP6 — G19–G23) */
  chat: {
    react: 'إضافة تفاعل',
    reactionBy: 'تفاعل',
    deleteForMe: 'حذف عندي',
    deleteForEveryone: 'حذف للجميع',
    deletedMessage: 'تم حذف هذه الرسالة',
    deletedForMeDone: 'حُذفت الرسالة عندك وسُجّلت في سلة المحذوفات',
    deletedForEveryoneDone: 'حُذفت الرسالة للجميع',
    deleteForEveryoneFailed: 'تعذّر الحذف للجميع — قد تكون المهلة انتهت أو الرسالة ليست لك',
    deleteConfirmEveryone: 'سيتم حذف هذه الرسالة لدى جميع المشاركين في واتساب. لا يمكن التراجع.',
    deleteConfirmMe: 'ستختفي هذه الرسالة من الصندوق هنا فقط (تبقى في واتساب)، وتُسجَّل في سلة المحذوفات لدى المدير الأعلى.',
    forwarded: 'محوّلة',
    forwardTitle: 'تحويل الرسالة إلى محادثة',
    forwardSearchPlaceholder: 'ابحث عن محادثة للتحويل إليها…',
    forwardDone: 'تم التحويل',
    forwardFailed: 'فشل التحويل',
    searchInConversation: 'بحث داخل المحادثة',
    searchPlaceholder: 'اكتب كلمة للبحث في هذه المحادثة…',
    searchNoResults: 'لا نتائج',
    searchPrev: 'النتيجة السابقة',
    searchNext: 'النتيجة التالية',
    typingCustomer: 'العميل يكتب الآن…',
    typingStaff: 'يكتب الآن…',
    draftRestored: 'مسودة محفوظة',
    reactionSendFailed: 'تعذّر إرسال التفاعل',
    hideFailed: 'تعذّر إخفاء الرسالة',
    you: 'أنت',
    deleteForEveryoneTitle: 'حذف الرسالة للجميع؟',
    searchCounter: (current: number, total: number) => `${current} من ${total}`,
    bulkDeleteDone: (count: number) => `حُذفت ${count} رسالة للجميع`,
    bulkDeletePartial: (ok: number, total: number) => `حُذفت ${ok} من ${total} رسالة فقط — الباقي فشل (مهلة واتساب أو خطأ خط)`,
    bulkDeleteSkipped: (count: number) => `تُخطّيت ${count} رسالة واردة — الحذف للجميع يخص رسائلنا الصادرة فقط`,
    forwardAsTextNote: 'أُرسلت كنص جديد (الرسالة الأصلية بلا مفتاح واتساب — الوسائط لا تُحوَّل بهذا المسار)',
    /** حالات إيصال الرسالة الست (G16) */
    statusQueued: 'قيد الإرسال',
    statusSending: 'قيد الإرسال',
    statusSent: 'أُرسلت',
    statusDelivered: 'سُلّمت',
    statusRead: 'قُرئت',
    statusPlayed: 'شُغّلت',
    statusFailed: 'فشلت',
    statusRetry: 'إعادة محاولة الإرسال',
    retryRestored: 'أُعيد نص الرسالة إلى حقل الكتابة — اضغط إرسال لإعادة المحاولة',
    retryMediaRemoved: 'حُذفت الرسالة الفاشلة — أعد إرفاق الملف ثم أرسل',
    /** شريط حالة الملحن (G24 — موطنه النهائي بعد الشريط الجانبي) */
    systemOnline: 'النظام متصل ونشط',
    warmupChip: 'حارس المخاطر: تسخين آمن (50 رسالة/يوم)',
    quietHoursChip: 'حارس المخاطر: ساعات الهدوء نشطة',
    /** بطاقة جهة الاتصال العائمة (G15) */
    cardTitle: 'بطاقة جهة الاتصال',
    cardQuickRead: 'قراءة سريعة',
    cardEditDirect: 'تعديل مباشر',
    cardFullOpen: 'بطاقة جهة الاتصال الكاملة',
    cardNotSaved: 'غير محفوظة كجهة اتصال بعد',
    cardSaveContact: 'حفظ كجهة اتصال',
    cardSaved: 'جهة اتصال محفوظة',
    cardPhone: 'رقم الهاتف',
    cardCompany: 'الشركة',
    cardEmail: 'البريد الإلكتروني',
    cardCity: 'المدينة',
    cardSource: 'المصدر',
    cardNotes: 'ملاحظات',
    cardName: 'الاسم',
    cardFavorite: 'في المفضلة',
    cardSavedOk: 'حُفظت بيانات جهة الاتصال',
    cardSaveFailed: 'تعذّر حفظ بيانات جهة الاتصال',
    cardLoadFailed: 'تعذّرت قراءة بيانات جهة الاتصال',
  },
  /** نصوص قائمة المحادثات (WP4) */
  list: {
    pinned: 'المثبتة',
    empty: 'لا توجد محادثات',
    emptySearch: 'لا توجد محادثات مطابقة للبحث',
    loadError: 'تعذّر تحميل المحادثات',
    loadErrorHint: 'تحقق من الاتصال ثم أعد المحاولة',
  },
} as const;

/**
 * نصوص التراكبات بالاسم التاريخي — تُعرَّف قيمها الآن هنا،
 * ويعيد lib/overlay/texts.ts تصديرها للحفاظ على الاستيرادات القائمة.
 */
export const OVERLAY_TEXTS = AR.overlay;
