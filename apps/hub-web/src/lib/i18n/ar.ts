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
  /** نصوص لوحة المعلومات وبطاقة جهة الاتصال (WP7 — مزروعة حرفياً من فرع WP7) */
  infoPanel: {
    panelTitle: 'تفاصيل المحادثة',
    /** FIX-INBOX-2: وضعا العمود الأيسر — التفاصيل (panelTitle) أو مهام المحادثة المفتوحة */
    modeTasks: 'مهام المحادثة',
    tasksPreparing: 'جارٍ تجهيز مهام المحادثة…',
    close: 'إغلاق التفاصيل',
    pickConversation: 'اختر محادثة لعرض تفاصيلها',
    tabConversation: 'المحادثة',
    tabContact: 'جهة الاتصال',
    tabMembers: 'الأعضاء',
    slaTitle: 'مهلة الرد (SLA)',
    slaRule: 'يتصعّد التنبيه بعد 5 دقائق ويصبح حرجاً بعد 10 — ويتوقف العدّاد حين يرد الموظف',
    slaIdle: 'لا انتظار حالياً — آخر رسالة ليست من العميل أو حُسمت المهلة',
    controlsTitle: 'التحكم بالمحادثة',
    lineAndAssign: 'الخط والإسناد',
    line: 'الخط',
    assignedTo: 'المسندة إلى',
    unassigned: 'غير مسندة',
    replyRight: 'صلاحية ردّك',
    replySuggestOnly: 'اقتراح فقط — المحادثة لزميلك',
    replyFull: 'رد وإدارة كاملة',
    sharedLines: 'خطوط مشتركة',
    convTags: 'وسوم المحادثة',
    noConvTags: 'لا وسوم — أضفها من «التحكم بالمحادثة»',
    mediaTitle: 'الوسائط والملفات',
    mediaFromLoaded: 'من الرسائل المحمّلة في هذه المحادثة',
    showAll: 'عرض الكل',
    showLess: 'عرض أقل',
    mediaImage: 'صورة',
    mediaVideo: 'فيديو',
    mediaDocument: 'مستند',
    mediaAudio: 'صوت',
    // تبويب جهة الاتصال
    groupChat: 'مجموعة واتساب',
    directChat: 'محادثة فردية',
    memberCount: 'عضو',
    savedYes: 'محفوظة',
    savedNo: 'غير محفوظة',
    unsavedBanner: 'جهة غير محفوظة. احفظها لتظهر باسمها في كل الخطوط.',
    saveContact: 'حفظ الاتصال',
    fullCard: 'بطاقة جهة الاتصال الكاملة',
    openCardHint: 'فتح بطاقة جهة الاتصال',
    name: 'الاسم',
    phone: 'الرقم',
    company: 'الشركة',
    city: 'المدينة',
    district: 'الحي',
    email: 'البريد',
    notes: 'ملاحظة',
    notAdded: 'لم تُضف',
    copyNumber: 'نسخ الرقم',
    numberCopied: 'نُسخ الرقم',
    copyFailed: 'تعذّر النسخ',
    lidAccount: 'حساب مشفّر (LID)',
    lidUnresolved: 'حساب مشفّر — لم يُحلّ رقمه بعد',
    resolvedViaMembers: 'حُلّ الرقم من بيانات أعضاء المجموعات',
    contactLines: 'محادثاته على الخطوط',
    currentLine: 'الحالية',
    contactTags: 'وسوم الجهة',
    favorite: 'المفضلة',
    isFavorite: 'في المفضلة',
    notFavorite: 'ليست في المفضلة',
    saveDetailsHint: 'احفظ الجهة لإضافة الشركة والمدينة والملاحظات ووسومها الخاصة',
    // تبويب الأعضاء
    membersLoading: 'جارٍ جلب الأعضاء…',
    membersError: 'تعذّر جلب أعضاء المجموعة',
    membersEmpty: 'لا أعضاء معروفون لهذه المجموعة بعد',
    memberAdmin: 'مشرف',
    memberSuperAdmin: 'مشرف عام',
    ourLine: 'خطّنا',
    // بطاقة جهة الاتصال العائمة
    cardTitle: 'بطاقة جهة الاتصال',
    quickRead: 'قراءة سريعة',
    editDirect: 'تعديل مباشر',
    loading: 'جارٍ التحميل…',
    savedBadge: 'جهة محفوظة',
    unsavedBadge: 'جهة غير محفوظة',
    unsavedHint: 'هذه الجهة غير محفوظة في الدليل بعد — احفظها لتظهر باسمها في كل الخطوط ولتضيف بياناتها.',
    contactFallbackName: 'جهة اتصال',
    save: 'حفظ',
    cancel: 'إلغاء',
    saveDone: 'حُفظت بيانات الجهة',
    saveMerged: 'جهة مسجلة مسبقاً — تم تحديث بياناتها',
    saveFailed: 'تعذّر الحفظ — أعد المحاولة',
  },
  /** نصوص المحادثة: WP5 (الفقاعات والحالات والملحن) + WP6 (التفاعلات G19–G23) */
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
    /** FIX-INBOX-2: فشل دمج حالات/إسناد القاعدة في القائمة يُعلَن ولا يمرّ بصمت */
    mergeSyncFailed: 'تعذّرت مزامنة حالات المحادثات من قاعدة البيانات — ستُعاد المحاولة تلقائياً',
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
    /** بطاقة جهة الاتصال العائمة (G15) — نصوص البطاقة نفسها في قسم
        infoPanel (نصوص WP7 صاحبة المكوّن المشترك)؛ يبقى هنا عنوان
        فتحها من الترويسة فقط */
    cardFullOpen: 'بطاقة جهة الاتصال الكاملة',
  },
  /** نصوص قائمة المحادثات (WP4) */
  list: {
    pinned: 'المثبتة',
    empty: 'لا توجد محادثات',
    emptySearch: 'لا توجد محادثات مطابقة للبحث',
    loadError: 'تعذّر تحميل المحادثات',
    loadErrorHint: 'تحقق من الاتصال ثم أعد المحاولة',
  },
  /** نصوص المكتب الصوتي — نداء اللاسلكي (VO-1) */
  voice: {
    title: 'المكتب الصوتي — نداء اللاسلكي',
    subtitle: 'صوت عند الطلب فقط: اضغط، تكلّم، اترك — لا قناة مفتوحة ولا اتصال دائم',
    enterOffice: 'دخول المكتب الصوتي',
    leaveOffice: 'مغادرة المكتب',
    connecting: 'جارٍ الاتصال…',
    inOffice: 'أنت في المكتب — تسمع نداءات البثّ',
    outOffice: 'أنت خارج المكتب — ادخل لتسمع نداءات البثّ ولتنادي',
    modeAll: 'نداء للكل',
    modeOne: 'نداء لشخص',
    choosePerson: 'اختر الشخص',
    pttHold: 'اضغط وتكلّم',
    pttHoldHint: 'اضغط مطوّلاً',
    ready: 'جاهز للنداء',
    transmittingAll: 'تُرسل الآن إلى كل الفريق…',
    transmittingOne: 'تُرسل الآن…',
    targetAll: 'النداء سيصل إلى كل من في المكتب الصوتي',
    targetOnePrefix: 'النداء سيصل إلى',
    targetNone: 'اختر شخصاً من القائمة أولاً',
    mustEnter: 'ادخل المكتب الصوتي أولاً لتتمكن من النداء',
    onlineNow: 'في التطبيق الآن',
    inOfficeBadge: 'في المكتب',
    speakingNow: 'يتحدث الآن',
    recentPages: 'آخر النداءات',
    recentEmpty: 'لا نداءات بعد',
    pageBroadcast: 'نداء للكل',
    pageDirectPrefix: 'نداء إلى',
    incomingTitle: 'نداء لاسلكي وارد',
    incomingFrom: 'يناديك الآن',
    joinPage: 'انضمام للنداء',
    dismissPage: 'تجاهل',
    enableAudio: 'اضغط لسماع النداء',
    micDenied: 'تعذّر الوصول إلى الميكروفون — تحقق من إذن المتصفح ثم حاول مجدداً',
    serverNotReady: 'خدمة الصوت غير مهيّأة على الخادم بعد',
    connectFailed: 'تعذّر الاتصال بخدمة الصوت — أعد المحاولة',
    mobileNote:
      'اللاسلكي يعمل بكامل كفاءته على الحاسوب. على الجوال قد يقطع المتصفح الصوت عند إطفاء الشاشة أو التنقّل بين التطبيقات، فلا يصلح قناة دائمة هناك.',
    noRecordingNote:
      'النداء يُسجَّل كحدث (من نادى، ولمن، ومتى) دون تسجيل الصوت نفسه — والاتصال الصوتي يولد لحظة النداء وينتهي بتركه.',
    meetingsLater: 'اجتماعات الفيديو والجدولة والتقويم تأتي في المرحلة التالية (VO-2) — هذه المرحلة هي اللاسلكي الصوتي فقط.',
  },
} as const;

/**
 * نصوص التراكبات بالاسم التاريخي — تُعرَّف قيمها الآن هنا،
 * ويعيد lib/overlay/texts.ts تصديرها للحفاظ على الاستيرادات القائمة.
 */
export const OVERLAY_TEXTS = AR.overlay;
