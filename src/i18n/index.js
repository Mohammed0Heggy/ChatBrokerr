// Arabic/English for the whole app.
//
// Arabic is the language the site was written in, so the Arabic string is the
// dictionary key: a component reads t("عربي") and gets the Arabic text back, or
// its English value when English is on. A key with no entry falls back to the
// key itself, so a missed string still shows something readable instead of
// breaking the screen.
//
// Values can carry {name} placeholders: t("منذ {count} دقيقة", { count: 5 }).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export const LANGUAGES = ["ar", "en"];
export const DEFAULT_LANGUAGE = "ar";

// The choice outlives a refresh; the page never reloads when it changes.
const STORAGE_KEY = "chatBrokerLang";

export const EN = {
  "الإشعارات": "Notifications",
  "إضافة منتج للحجز": "List a product",
  "حسابي": "My account",
  "الإدارة": "Admin",
  "تسجيل الخروج": "Sign out",
  "تسجيل الخروج؟": "Sign out?",
  "هتخرج من حسابك وهتحتاج تدخل تاني.": "You'll be signed out and will need to sign in again.",
  "اخرج": "Sign out",
  "الدردشة": "Chat",
  "المفضلة": "Favorites",
  "عربة التسوق": "Cart",
  "الفئات": "Categories",
  "الأكثر زيارة": "Most visited",
  "الخصوصية": "Privacy",
  "سياسة الضمان": "Warranty policy",
  "شروط الاسترجاع": "Return policy",
  "شروط الاستخدام": "Terms of use",
  "شروط الإيجار": "Rental terms",
  "شروط الخصوصية": "Privacy terms",
  "حمل تطبيقك من خلال": "Get our app",
  "من خلال متجر أبل": "On the App Store",
  "من خلال متجر جوجل": "On Google Play",
  "تواصل معنا": "Contact us",
  "أو من خلال البريد الإلكتروني": "Or by email",
  "أو عبر الهاتف": "Or by phone",
  "إنت بتدور على إيه؟": "What are you looking for?",
  "مفيش منتجات بالاسم ده.": "No products with that name.",
  "كل النتايج": "All results",
  "جنيه": "EGP",
  "لمدة {duration} {unit}": "for {duration} {unit}",
  "مش قادر أجيب الإشعارات": "Couldn't load the notifications",
  "حصل خطأ": "Something went wrong",
  "علم الكل كمقروء": "Mark all as read",
  "مفيش إشعارات لسه.": "No notifications yet.",
  "الآن": "Just now",
  "منذ {count} دقيقة": "{count} min ago",
  "منذ {count} ساعة": "{count} hr ago",
  "منذ {count} يوم": "{count} days ago",
  "هناك خصم كبير": "Big discounts",
  "خصم يصل ٥٠٪ عند شرائك": "Up to 50% off when you buy",
  "منتجات قد تعجبك": "You may also like",
  "مشاهدة المزيد": "See more",
  "العروض المتاحة": "Current offers",
  "جميع العروض": "All offers",
  "الأكثر إيجارًا": "Most rented",
  "خصم {percent}%": "{percent}% off",
  "متاح للبيع": "For sale",
  "متاح للإيجار": "For rent",
  "متاح للاستبدال": "For swap",
  "أضف إلى المفضلة": "Add to favorites",
  "إزالة من المفضلة": "Remove from favorites",
  "المفضلة مش شغالة": "Favorites isn't working",
  "في العربة ({count})": "In cart ({count})",
  "أضف إلى العربة": "Add to cart",
  "مساعد Chat Broker": "Chat Broker assistant",
  "بيدور على المنتجات...": "Looking through the products...",
  "بيفكر...": "Thinking...",
  "اكتب اللي بتدور عليه": "Type what you're looking for",
  "حصلت مشكلة مؤقتة، جرّب تاني.": "Something went wrong, try again.",
  "أفلت هنا": "Drop here",
  "اضغط أو قم بالسحب والإفلات هنا": "Click or drag and drop here",
  "برجاء أرفق صور المنتج.": "Please attach product photos.",
  "يجب أن تكون الصورة بإحدى الصيغ ({formats}).": "Each image must be one of these formats ({formats}).",
  "الصورة كبيرة أوي. أقصى حجم للصورة ٥ ميجابايت.": "That photo is too large. The limit is 5 MB per photo.",
  "أقصى عدد صور للإعلان {count} صور.": "A listing can have {count} photos at most.",
  "عملية شراء معتمدة": "Verified purchase",
  "أبلغ عن إساءة": "Report abuse",
  "الحذف مش شغال": "Couldn't remove it",
  "امسح العربة": "Clear cart",
  "العربة فاضية.": "Your cart is empty.",
  "ضيف منتج من الرئيسية أو من صفحة المنتج.": "Add a product from the home page or from a product page.",
  "تصفح المنتجات": "Browse products",
  "احذف من العربة": "Remove from cart",
  "الإجمالي": "Total",
  "المفضلة ({count} منتجات)": "Favorites ({count} products)",
  "مفيش حاجة في المفضلة لسه.": "Nothing in your favorites yet.",
  "عرض المزيد": "Show more",
  "حصل خطأ في المفضلة": "Something went wrong with your favorites",
  "نتائج البحث عن: {term}": "Search results for: {term}",
  "البحث": "Search",
  "اكتب اسم المنتج اللي بتدور عليه فوق.": "Type the product name you're looking for above.",
  "مفيش نتايج للبحث ده، جرّب كلمة تانية.": "No results for that search. Try another word.",
  "العروض": "Offers",
  "مش قادر أجيب العروض دلوقتي.": "Couldn't load the offers right now.",
  "المنتجات": "Products",
  "جاري التحميل...": "Loading...",
  "لا توجد منتجات في هذه الفئة حالياً": "No products in this category right now.",
  "خطأ في تحميل الفئات": "Couldn't load the categories",
  "للمزيد من البيانات": "More details",
  "تواصل مع البائع": "Contact the seller",
  "تواصل معي": "Message me",
  "الصفحة دي مش موجودة": "This page doesn't exist",
  "يمكن اللينك قديم أو الإعلان اتشال.": "The link may be old, or the listing was removed.",
  "رجوع للرئيسية": "Back to home",
  "التقييم ماحصلش": "Your review wasn't saved",
  "أنت": "You",
  "اختار سبب البلاغ": "Choose a reason for the report",
  "البلاغ مابعتش": "The report wasn't sent",
  "التفاصيل": "Details",
  "محادثات وإحصائيات": "Chats & stats",
  "بلّغ عن الإعلان": "Report listing",
  "متاح": "Available",
  "غير متاح": "Unavailable",
  "إيه المشكلة في الإعلان ده؟": "What's wrong with this listing?",
  "اختار السبب": "Choose a reason",
  "إعلان مكرر": "Duplicate listing",
  "محتوى غير لائق": "Inappropriate content",
  "سعر مضلل": "Misleading price",
  "منتج مش موجود": "Product not available",
  "نصب أو احتيال": "Scam or fraud",
  "حاجة تانية": "Something else",
  "تفاصيل إضافية (اختياري)": "Additional details (optional)",
  "ابعت البلاغ": "Send report",
  "إلغاء": "Cancel",
  "وصلنا البلاغ، شكراً — هنراجعه.": "We received the report, thank you. We'll review it.",
  "المكان": "Location",
  "غير محدد": "Not specified",
  "التصنيف": "Category",
  "السعر": "Price",
  "شروط الحجز": "Booking terms",
  "مراجعة المستخدمين": "User reviews",
  "من 5": "out of 5",
  "لا توجد مراجعات!": "No reviews yet!",
  "قيّم المنتج": "Rate the product",
  "{count} نجوم": "{count} stars",
  "اكتب رأيك (اختياري)": "Write your review (optional)",
  "تم حفظ تقييمك، شكراً.": "Your review was saved, thank you.",
  "بيتحفظ...": "Saving...",
  "احفظ التقييم": "Save review",
  "سجّل الدخول علشان تقيّم المنتج.": "Sign in to rate this product.",
  "مرحبًا بك": "Welcome",
  "قم بتسجيل الدخول للمتابعة": "Sign in to continue",
  "يرجى تعبئة المعلومات التالية": "Please fill in the details below",
  "ليس لديك حساب؟": "No account?",
  "لديك حساب؟": "Already have an account?",
  "اشترك دلوقتي": "Sign up now",
  "تسجيل دخول": "Sign in",
  "تسجيل الدخول": "Sign in",
  "البريد الإلكتروني غير صحيح": "That email isn't valid",
  "لابد أن تكون كلمة السر مكونة من 8 رموز فأكثر وتتضمن حروف كبيرة وصغير وأرقام": "The password must be at least 8 characters and include upper case, lower case and numbers",
  "البريد الإلكتروني": "Email",
  "كلمة السر": "Password",
  "هل نسيت كلمة السر؟": "Forgot your password?",
  "الاسم غير صحيح": "That name isn't valid",
  "رقم الهاتف غير صحيح": "That phone number isn't valid",
  "الاسم": "Name",
  "رقم الهاتف": "Phone number",
  "تم إنشاء الحساب. افتح رسالة التأكيد اللي وصلك على البريد الأول.": "Your account was created. Open the confirmation email we sent first.",
  "إنشاء حساب": "Create account",
  "إخفاء كلمة السر": "Hide password",
  "إظهار كلمة السر": "Show password",
  "أيوه": "Yes",
  "تأكيد": "Confirm",
  "حصل خطأ في الصفحة دي": "Something went wrong on this page",
  "جرّب تحديث الصفحة، ولو المشكلة فضلت ارجع للرئيسية.": "Try reloading the page. If it keeps happening, go back home.",
  "تحديث": "Reload",
  "الرئيسية": "Home",
  "اختار نوع المنتج الأول.": "Choose the product type first.",
  "المنتج ماتسجلش، جرّب تاني.": "The product wasn't saved, try again.",
  "إضافة منتج": "Add a product",
  "حاول مرة أخرى": "Try again",
  "نوع المنتج": "Product type",
  "اسم المنتج": "Product name",
  "اكتب هنا..": "Type here..",
  "برجاء أدخل اسم المنتج.": "Please enter the product name.",
  "نوع العرض": "Offer type",
  "بيع": "Sell",
  "إيجار": "Rent",
  "استبدال": "Swap",
  "تقدر تختار أكتر من نوع، مثلاً بيع وإيجار مع بعض.": "You can pick more than one, for example sell and rent together.",
  "مدة الحجز": "Booking period",
  "برجاء أدخل مدة الحجز.": "Please enter the booking period.",
  "سعر الحجز": "Booking price",
  "(بالجنيه المصري)": "(in Egyptian pounds)",
  "خصم": "Discount",
  "(اختياري)": "(optional)",
  "برجاء أدخل قيمة الحجز.": "Please enter the booking price.",
  "المحافظة": "Governorate",
  "وصف المنتج": "Product description",
  "برجاء أدخل وصف المنتج.": "Please enter the product description.",
  "شروط المنتج": "Product terms",
  "برجاء أدخل شروط المنتج.": "Please enter the product terms.",
  "تم إضافة المنتج رقم {id}": "Product added, number {id}",
  "التصنيف: {category}": "Category: {category}",
  "المكان: {city}": "Location: {city}",
  "نوع العرض: {deal}": "Offer type: {deal}",
  "أضف الآن": "Add now",
  "البيانات الشخصية": "Personal details",
  "منتجاتي": "My products",
  "تعديل": "Edit",
  "خطأ في تحميل البيانات!": "Error loading your details!",
  "خطأ في تحميل المنتجات!": "Error loading your products!",
  "تغيير الصورة": "Change photo",
  "الاسم الأول": "First name",
  "الاسم الأخير": "Last name",
  "حفظ التعديلات": "Save changes",
  "حذف": "Delete",
  "هل تريد حقًا حذف هذا المنتج": "Do you really want to delete this product",
  "؟": "?",
  "مش قادر أجيب المحادثات": "Couldn't load your chats",
  "مش قادر أفتح المحادثة": "Couldn't open the chat",
  "حصل خطأ في تحميل المحادثات": "Something went wrong loading your chats",
  "الرسالة مابعتتش": "The message wasn't sent",
  "سجّل الدخول الأول علشان تكلّم البائع.": "Sign in first to message the seller.",
  "مفيش محادثات لسه. افتح منتج ودوس «تواصل معي».": "No chats yet. Open a product and tap \"Message me\".",
  "اضغط لبدء المحادثة": "Tap to start the chat",
  "مش قادر أفتح الميكروفون": "Couldn't open the microphone",
  "بيكتب...": "typing...",
  "بخصوص: {title}": "About: {title}",
  "ابدأ الكلام — أول رسالة بتفتح المحادثة.": "Say hello — your first message opens the chat.",
  "اقفل التسجيل": "Stop recording",
  "ابعت": "Send",
  "بيسجل صوت...": "Recording...",
  "مراسلة": "Message",
  "ابعت صورة": "Send a photo",
  "ابعت فويس": "Send a voice note",
  "ابدأ الكلام": "Say hello",
  "أهلًا بيك في Chat Broker": "Welcome to Chat Broker",
  "سجّل حساب جديد أو ادخل بحسابك": "Create a new account or sign in",
  "جرّب التطبيق بحساب الديمو ده": "Try the app with this demo account",
  "· اتنسخ ✓": "· copied ✓",
  "· دوس عشان تنسخ": "· tap to copy",
  "يلا بينا": "Let's go",
};

const fill = (text, params) => {
  if (!params) return text;
  return String(text).replace(/\{(\w+)\}/g, (match, name) =>
    params[name] === undefined ? match : String(params[name])
  );
};

export const translate = (lang, key, params) => {
  if (typeof key !== "string") return key;
  const text = lang === "ar" ? key : EN[key] || key;
  return fill(text, params);
};

export const dirOf = (lang) => (lang === "ar" ? "rtl" : "ltr");
export const localeOf = (lang) => (lang === "ar" ? "ar-EG" : "en-US");

// Same shape as the provider's value, so a component outside it (or a test)
// still renders Arabic instead of crashing.
const I18nContext = createContext({
  lang: DEFAULT_LANGUAGE,
  dir: "rtl",
  locale: "ar-EG",
  t: (key, params) => translate(DEFAULT_LANGUAGE, key, params),
  setLang: () => {},
  toggleLang: () => {},
});

const readStored = () => {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.includes(value) ? value : DEFAULT_LANGUAGE;
  } catch (err) {
    // Private mode: the default is used and nothing is remembered.
    return DEFAULT_LANGUAGE;
  }
};

export const LanguageProvider = ({ children }) => {
  const [lang, setLanguage] = useState(readStored);

  const dir = dirOf(lang);
  const locale = localeOf(lang);

  // lang and dir go on <html>, which is what flips the layout: every Bootstrap
  // start/end utility and every logical margin follows them.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = dir;
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch (err) {
      // Private mode: the choice lasts for this page only.
    }
  }, [lang, dir]);

  const setLang = useCallback((next) => {
    setLanguage(LANGUAGES.includes(next) ? next : DEFAULT_LANGUAGE);
  }, []);

  const toggleLang = useCallback(() => {
    setLanguage((prev) => (prev === "ar" ? "en" : "ar"));
  }, []);

  const t = useCallback((key, params) => translate(lang, key, params), [lang]);

  const value = useMemo(
    () => ({ lang, dir, locale, t, setLang, toggleLang }),
    [lang, dir, locale, t, setLang, toggleLang]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export const useI18n = () => useContext(I18nContext);

// For class components, which cannot use a hook: `static contextType = I18nContext`.
export default I18nContext;
