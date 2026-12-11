// Arabic (default) / English for the admin pages.
// The choice is kept in this browser under the same key the storefront uses ("hw_lang"),
// so one switch serves the storefront and the panel. Arabic is the default and RTL.
(function () {
  const D = {
    ar: {
      "lang.switch": "English",
      "lang.btn": "EN",
      "common.save": "حفظ",
      "common.add": "إضافة",
      "common.done": "تم",
      "common.email": "الإيميل",
      "common.name": "الاسم",
      "common.level": "الدرجة",
      "common.status": "الحالة",
      "common.active": "مفعّل",
      "common.inactive": "معطّل",
      "common.disable": "تعطيل",
      "common.enable": "تفعيل",
      "common.logout": "خروج",
      "role.owner": "مالك",
      "role.manager": "مدير",
      "role.viewer": "مشاهد",

      "login.title": "تسجيل الدخول | Sarah New Fashion",
      "login.h": "تسجيل الدخول",
      "login.email": "الإيميل",
      "login.password": "كلمة المرور",
      "login.submit": "دخول",
      "login.bad": "الإيميل أو كلمة المرور غير صحيحة",
      "login.toomany": "محاولات كتير. جرّب بعد شوية.",
      "login.net": "تعذّر الاتصال بالسيرفر",

      "set.title": "إعدادات المتجر | Sarah New Fashion",
      "set.h": "إعدادات المتجر",
      "nav.settings": "إعدادات المتجر",
      "nav.accounts": "الحساب",
      "set.store": "المتجر",
      "set.storeNameAr": "اسم المتجر (عربي)",
      "set.storeNameEn": "اسم المتجر (English)",
      "set.annAr": "نص شريط الإعلان (عربي)",
      "set.annEn": "نص شريط الإعلان (English)",
      "set.defaultLang": "اللغة الافتراضية",
      "opt.ar": "العربية",
      "opt.en": "English",
      "set.contact": "التواصل والدفع",
      "set.whatsapp": "رقم واتساب",
      "set.whatsappHint": "بصيغة دولية بدون +، مثال 201011491837",
      "set.instapay": "رقم إنستاباي",
      "set.social": "السوشيال ميديا",
      "set.instagram": "رابط إنستجرام",
      "set.facebook": "رابط فيسبوك",
      "set.tiktok": "رابط تيك توك",
      "set.shipping": "الشحن",
      "set.annOn": "إظهار شريط الإعلان",
      "set.offer": "العرض والعداد",
      "set.cdOn": "تشغيل العداد",
      "set.cdEnd": "ينتهي في (تاريخ ووقت)",
      "set.cdAr": "نص العداد (عربي)",
      "set.cdEn": "نص العداد (English)",
      "set.freeLine": "إظهار سطر «باقي كذا للشحن المجاني» في السلة",
      "set.texts": "نصوص الموقع",
      "set.textsHint": "أي خانة تسيبها فاضية ترجع للنص الافتراضي. {n} و{p} و{x} و{ip} و{wa} بتتحول تلقائي.",
      "set.textsSearch": "بحث في النصوص",
      "set.textsEmpty": "مفيش نص مطابق",
      "set.flatFee": "سعر الشحن الثابت (ج.م)",
      "set.freeFrom": "الشحن مجاني عند طلب بقيمة (ج.م) أو أكثر",
      "msg.saved": "تم الحفظ",
      "msg.readonly": "عرض فقط: درجتك لا تسمح بالتعديل",
      "err.session": "الجلسة انتهت",
      "err.forbidden": "مفيش صلاحية",
      "err.generic": "خطأ",

      "acc.title": "حسابات الأدمن | Sarah New Fashion",
      "acc.h": "الحساب والأدمن",
      "acc.mine": "حسابي",
      "acc.curPw": "كلمة المرور الحالية (مطلوبة لأي تغيير)",
      "acc.saveEmail": "حفظ الإيميل",
      "acc.newPw": "كلمة مرور جديدة (10 حروف على الأقل)",
      "acc.changePw": "تغيير كلمة المرور",
      "acc.addAdmin": "إضافة أدمن",
      "acc.adminPw": "كلمة المرور (10 حروف على الأقل)",
      "acc.lvlViewer": "viewer: عرض فقط",
      "acc.lvlManager": "manager: إدارة المتجر",
      "acc.lvlOwner": "owner: كل الصلاحيات",
      "acc.admins": "الأدمن",
      "acc.note": "تعطيل الحساب أو تغيير درجته يخرجه من أي جلسة مفتوحة فوراً.",
      "msg.emailSaved": "تم تغيير الإيميل",
      "msg.pwSaved": "تم تغيير كلمة المرور",
      "msg.added": "تمت الإضافة",
      "err.bad_credentials": "كلمة المرور غير صحيحة",
      "err.email_taken": "الإيميل مستخدم",
      "err.bad_email": "إيميل غير صالح",
      "err.password_too_short": "كلمة المرور قصيرة",
      "err.last_owner": "لازم يفضل owner واحد مفعّل",
      "err.cannot_demote_or_deactivate_self": "مينفعش تعطّل أو تنزّل حسابك"
    },
    en: {
      "lang.switch": "العربية",
      "lang.btn": "عربي",
      "common.save": "Save",
      "common.add": "Add",
      "common.done": "Done",
      "common.email": "Email",
      "common.name": "Name",
      "common.level": "Level",
      "common.status": "Status",
      "common.active": "Active",
      "common.inactive": "Inactive",
      "common.disable": "Disable",
      "common.enable": "Enable",
      "common.logout": "Sign out",
      "role.owner": "owner",
      "role.manager": "manager",
      "role.viewer": "viewer",

      "login.title": "Sign in | Sarah New Fashion",
      "login.h": "Sign in",
      "login.email": "Email",
      "login.password": "Password",
      "login.submit": "Sign in",
      "login.bad": "Wrong email or password",
      "login.toomany": "Too many attempts. Try again in a while.",
      "login.net": "Could not reach the server",

      "set.title": "Store settings | Sarah New Fashion",
      "set.h": "Store settings",
      "nav.settings": "Store settings",
      "nav.accounts": "Account",
      "set.store": "Store",
      "set.storeNameAr": "Store name (Arabic)",
      "set.storeNameEn": "Store name (English)",
      "set.annAr": "Announcement bar text (Arabic)",
      "set.annEn": "Announcement bar text (English)",
      "set.defaultLang": "Default language",
      "opt.ar": "Arabic",
      "opt.en": "English",
      "set.contact": "Contact and payment",
      "set.whatsapp": "WhatsApp number",
      "set.whatsappHint": "International format, no +, e.g. 201011491837",
      "set.instapay": "InstaPay number",
      "set.social": "Social media",
      "set.instagram": "Instagram link",
      "set.facebook": "Facebook link",
      "set.tiktok": "TikTok link",
      "set.shipping": "Shipping",
      "set.annOn": "Show the announcement bar",
      "set.offer": "Offer and countdown",
      "set.cdOn": "Run the countdown",
      "set.cdEnd": "Ends at (date and time)",
      "set.cdAr": "Countdown label (Arabic)",
      "set.cdEn": "Countdown label (English)",
      "set.freeLine": "Show the free-shipping hint line in the cart",
      "set.texts": "Site texts",
      "set.textsHint": "Leave a field empty to fall back to the default text. {n}, {p}, {x}, {ip} and {wa} are filled in automatically.",
      "set.textsSearch": "Search the texts",
      "set.textsEmpty": "No matching text",
      "set.flatFee": "Flat shipping fee (EGP)",
      "set.freeFrom": "Free shipping on orders of at least (EGP)",
      "msg.saved": "Saved",
      "msg.readonly": "Read-only: your level cannot edit",
      "err.session": "Session ended",
      "err.forbidden": "No permission",
      "err.generic": "Error",

      "acc.title": "Admin accounts | Sarah New Fashion",
      "acc.h": "Account and admins",
      "acc.mine": "My account",
      "acc.curPw": "Current password (required for any change)",
      "acc.saveEmail": "Save email",
      "acc.newPw": "New password (10+ characters)",
      "acc.changePw": "Change password",
      "acc.addAdmin": "Add admin",
      "acc.adminPw": "Password (10+ characters)",
      "acc.lvlViewer": "viewer: read-only",
      "acc.lvlManager": "manager: manage the store",
      "acc.lvlOwner": "owner: full access",
      "acc.admins": "Admins",
      "acc.note": "Deactivating an account or changing its level signs it out of any open session immediately.",
      "msg.emailSaved": "Email changed",
      "msg.pwSaved": "Password changed",
      "msg.added": "Added",
      "err.bad_credentials": "Wrong password",
      "err.email_taken": "Email already in use",
      "err.bad_email": "Invalid email",
      "err.password_too_short": "Password too short",
      "err.last_owner": "One active owner must remain",
      "err.cannot_demote_or_deactivate_self": "You cannot deactivate or demote your own account"
    }
  };

  let LANG = "ar";
  try { if (localStorage.getItem("hw_lang") === "en") LANG = "en"; } catch (e) {}

  const t = (k) => (D[LANG] && D[LANG][k]) || D.ar[k] || k;

  function apply() {
    const h = document.documentElement;
    h.lang = LANG;
    h.dir = LANG === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-i]").forEach((e) => { e.textContent = t(e.dataset.i); });
    document.querySelectorAll("[data-ip]").forEach((e) => { e.placeholder = t(e.dataset.ip); });
    const tk = document.body && document.body.dataset.title;
    if (tk) document.title = t(tk);
    const b = document.getElementById("langBtn");
    if (b) { b.textContent = t("lang.btn"); b.setAttribute("aria-label", t("lang.switch")); b.title = t("lang.switch"); }
    if (typeof window.adminLangChange === "function") window.adminLangChange();
  }

  window.adminT = t;
  window.adminLang = () => LANG;
  window.adminSetLang = () => {
    LANG = LANG === "ar" ? "en" : "ar";
    try { localStorage.setItem("hw_lang", LANG); } catch (e) {}
    apply();
  };
  window.adminI18nApply = apply;
  document.addEventListener("DOMContentLoaded", apply);
})();
