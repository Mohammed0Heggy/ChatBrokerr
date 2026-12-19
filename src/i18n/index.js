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
  // ---- legal pages: terms of use, privacy policy, complaints and refunds ----
  "آخر تحديث: 19 ديسمبر 2026": "Last updated: 19 December 2026",
  "محتويات الصفحة": "On this page",
  "مين بيشغّل الموقع": "Who runs this site",
  "الموقع بيديره فرد واحد في مصر، ومفيش شركة وراه.": "This site is run by one person in Egypt, with no company behind it.",
  "اقرأ كمان": "Read also",
  "سياسة الخصوصية": "Privacy policy",
  "الشكاوى والاسترجاع": "Complaints and refunds",
  "الشروط دي بتنظّم استخدامك لموقع Chat Broker. لما تعمل حساب أو تستخدم الموقع، إنت موافق عليها، ولو مش موافق متستخدمش الموقع.": "These terms govern your use of Chat Broker. By creating an account or using the site, you agree to them. If you don't agree, please don't use the site.",
  "الموقع بيعمل إيه": "What the site does",
  "Chat Broker منصة إعلانات مبنية في مصر: أي حد يعرض حاجة للبيع أو للإيجار أو للاستبدال، وأي حد تاني يلاقيها ويتكلم مع صاحبها من خلال الشات اللي جوه الموقع.": "Chat Broker is a listings platform built in Egypt: anyone can list something for sale, for rent or for swap, and anyone else can find it and talk to the owner through the chat inside the site.",
  "إحنا مش متجر، ومش بنبيع ولا بنأجّر حاجة بنفسنا. الموقع مكان للعرض والتواصل بس، وكل اتفاق بين البائع والمشتري بيحصل بينهم وبره الموقع.": "We're not a shop, and we don't sell or rent anything ourselves. The site is a place to list things and get in touch, and every deal between a seller and a buyer happens between them, outside the site.",
  "مفيش دفع جوه الموقع: مفيش فلوس بتتحول من خلاله، ولا محفظة، ولا ضمان (escrow)، ولا عمولة. العربة في الموقع مجرد قائمة بتحتفظ بيها لنفسك، مش طلب ولا حجز.": "There's no payment inside the site: no money moves through it, no wallet, no escrow, no commission. The cart is just a list you keep for yourself, not an order or a booking.",
  "حسابك": "Your account",
  "لازم يكون عندك 18 سنة على الأقل، وتقدر قانونًا تعمل اتفاقيات في مصر.": "You must be at least 18 and legally able to make agreements in Egypt.",
  "البيانات اللي بتسجلها (الاسم، البريد الإلكتروني، رقم الموبايل) لازم تكون صح وبتاعتك.": "The details you register (name, email, phone number) must be correct and your own.",
  "إنت المسؤول عن كلمة السر وعن أي حاجة بتحصل من حسابك. لو حسّيت إن حد عرفها، غيّرها.": "You're responsible for your password and for anything that happens from your account. If you think someone knows it, change it.",
  "ممنوع تعمل حسابات كتير لنفس الشخص عشان تلف حول الحدود أو البلوك.": "You can't create several accounts for the same person to get around the limits or a block.",
  "لو عايز تقفل حسابك، كلّمنا من بيانات التواصل اللي تحت.": "If you want to close your account, contact us using the details below.",
  "إعلاناتك": "Your listings",
  "لما تنشر إعلان، إنت بتأكد إنه حقيقي، وإن الصور بتاعة الحاجة نفسها، وإن السعر والمدة اللي كتبتهم صح.": "When you post a listing, you're confirming it's real, that the photos are of the actual item, and that the price and period you wrote are correct.",
  "ممنوع تنشر:": "You may not post:",
  "حاجات ممنوعة قانونًا في مصر، زي السلاح والمخدرات والأدوية اللي محتاجة تصريفة، أو حاجات مسروقة.": "Anything illegal in Egypt, such as weapons, drugs, prescription-only medicines, or stolen goods.",
  "حاجات مغشوشة أو تقليد لعلامة تجارية بيوهم إنها أصلية.": "Fake goods, or counterfeits that pretend to be genuine branded items.",
  "محتوى غير لائق أو مسيء، أو صور مش بتاعة الحاجة.": "Inappropriate or offensive content, or photos that aren't of the item.",
  "إعلانات مكررة، أو إعلانات بغرض السبام أو الترويج لموقع تاني.": "Duplicate listings, or listings used for spam or to promote another site.",
  "بيانات حد تاني من غير إذنه.": "Someone else's details without their permission.",
  "إحنا ممكن نشيل أي إعلان مخالف، أو نقفل الحساب، من غير إشعار مسبق.": "We may remove any listing that breaks these terms, or close the account, without prior notice.",
  "حدود الاستخدام": "Usage limits",
  "عشان الموقع يفضل شغال للناس كلها، فيه حدود على كل حساب:": "So the site keeps working for everyone, each account has limits:",
  "10 إعلانات في الساعة، و30 إعلان في اليوم.": "10 listings an hour, and 30 a day.",
  "20 رسالة في الدقيقة في الشات.": "20 chat messages a minute.",
  "5 بلاغات في الساعة.": "5 reports an hour.",
  "لو عديت الحد، الموقع هيقولك تستنى شوية. المحاولة المتكررة عشان تلف حول الحدود ممكن تقفل حسابك.": "If you go over a limit, the site will ask you to wait a while. Repeated attempts to get around the limits can get your account closed.",
  "البيع والإيجار والاستبدال": "Selling, renting and swapping",
  "الإعلان ممكن يكون للبيع أو للإيجار أو للاستبدال، أو أكتر من واحدة مع بعض. التفاصيل المهمة (السعر، المدة، التأمين، الحالة، التسليم) لازم تكون واضحة في الإعلان أو في الشات قبل ما تتفقوا.": "A listing can be for sale, for rent or for swap, or more than one of these together. The important details (price, period, deposit, condition, handover) must be clear in the listing or in the chat before you agree.",
  "الإيجار: المدة والسعر والتأمين اللي بيطلبه صاحب الحاجة، كل ده اتفاق بينكم. الموقع مش طرف فيه ومش بيحتفظ بالتأمين.": "Rent: the period, the price and any deposit the owner asks for are all an agreement between you. The site isn't a party to it and never holds the deposit.",
  "الاستبدال: تبديل حاجة بحاجة. الرقم اللي مكتوب في إعلان الاستبدال هو قيمة تقريبية للحاجة، مش مبلغ بيتدفع للموقع.": "Swap: one item for another. The number shown on a swap listing is roughly what the item is worth, not an amount paid to the site.",
  "البائع مسؤول إن الحاجة مطابقة للوصف، والمشتري مسؤول إنه يسأل ويشوف قبل ما يتفقوا.": "The seller is responsible for the item matching its description, and the buyer is responsible for asking and checking before agreeing.",
  "المحتوى اللي بترفعه": "Content you upload",
  "الصور والنصوص اللي بترفعها فضل ملكك. إنت بس بتدينا ترخيص إننا نخزنها ونعرضها على الموقع، ونستخدمها في حدود تشغيله، زي عرض الإعلان في نتايج البحث أو في الفئات.": "The photos and text you upload stay yours. You just give us permission to store them and show them on the site, and to use them as far as running the site needs, for example showing a listing in search results or in a category.",
  "لما تمسح إعلان، بيتشال من الموقع، بس ممكن تفضل نسخة في نسخة احتياطية لفترة.": "When you delete a listing it comes off the site, though a copy may stay in a backup for a while.",
  "التقييمات والبلاغات": "Reviews and reports",
  "تقدر تقيّم منتج مرة واحدة، من 1 لـ 5 نجوم، ولو كتبت رأيك بيتعرض للناس. التقييم لازم يكون عن تجربة حقيقية.": "You can rate a product once, from 1 to 5 stars, and if you write a review it's shown to other people. A review has to be about a real experience.",
  "زر «أبلغ عن الإعلان» موجود عشان تبلّغ عن إعلان مخالف أو مشبوه. البلاغات بتوصل للإدارة وبتتراجع. البلاغ الكاذب أو المتكرر عشان تضر حد ممكن يقفل حسابك.": "The Report listing button is there for a listing that breaks the rules or looks suspicious. Reports reach the admin and get reviewed. A false or repeated report meant to harm someone can get your account closed.",
  "إيه اللي إحنا مش بنضمنه": "What we don't guarantee",
  "إن الإعلان لسه متاح، أو إن السعر والوصف صح، لأن صاحب الإعلان هو اللي بيكتبهم.": "That a listing is still available, or that its price and description are right, because the person who posted it writes those.",
  "سلوك الطرف التاني، أو إنه يرد عليك، أو إنه يسلّم الحاجة زي ما وصفت.": "How the other side behaves, whether they reply, or whether the item is handed over as described.",
  "إن الموقع مش بيتوقف: ممكن نعمل صيانة أو نحتاج نوقف الخدمة شوية.": "That the site never goes down: we may do maintenance, or need to stop the service for a while.",
  "إن الرسايل والصور مش بتضيع في حالة عطل تقني.": "That messages and photos are never lost if something breaks.",
  "الموقع بيقدّم الخدمة زي ما هي، ومسؤوليتنا في حدود القانون المصري.": "The site is provided as it is, and our responsibility is limited to what Egyptian law requires.",
  "وقف الحساب": "Suspending an account",
  "ممكن نقفل أو نوقف حسابك لو خالفت الشروط دي، أو لو وصلتنا بلاغات جدية عنه، أو لو القانون طلب كده. وإنت تقدر توقف استخدامك في أي وقت.": "We may close or suspend your account if you break these terms, if serious reports come in about it, or if the law requires it. You can stop using it at any time.",
  "تغييرات في الشروط والقانون الواجب تطبيقه": "Changes to these terms and the law that applies",
  "ممكن نحدّث الشروط دي من وقت للتاني، والتاريخ اللي فوق بيتغير مع كل تحديث. لو التغيير مهم، هنحاول نوضحه على الموقع.": "We may update these terms from time to time, and the date above changes with each update. If a change matters, we'll try to make it clear on the site.",
  "الشروط دي بيحكمها القانون المصري، وأي خلاف بيتحل في محاكم مصر.": "These terms are governed by Egyptian law, and any dispute is settled in the courts of Egypt.",
  "الصفحة دي بتقولك إيه البيانات اللي الموقع بيجمعها، وليه، ومين بيشوفها، وإيه اللي تقدر تعمله فيها. مكتوبة بلغة واضحة من غير لف.": "This page tells you what data the site collects, why, who sees it, and what you can do about it. It's written plainly.",
  "مين المسؤول عن بياناتك": "Who is responsible for your data",
  "الموقع بيديره فرد واحد في مصر، وبياناته في آخر الصفحة. هو المسؤول عن البيانات اللي بتتخزن في الموقع، وبيستخدم خدمات استضافة وقاعدة بيانات (Supabase وVercel) عشان الموقع يشتغل.": "The site is run by one person in Egypt, whose details are at the end of this page. They are responsible for the data stored on the site, and they use hosting and database services (Supabase and Vercel) to run it.",
  "إيه اللي بنجمعه": "What we collect",
  "اللي إنت بتديهولنا:": "What you give us:",
  "عند إنشاء الحساب: الاسم، البريد الإلكتروني، رقم الموبايل، وكلمة السر. كلمة السر مش بتتخزن زي ما هي، بتتخزن مشفّرة عند مزود الخدمة ومحدش يقدر يقراها.": "When you create an account: name, email, phone number and password. Your password isn't stored as you typed it; it's stored hashed by our provider and no one can read it.",
  "الصورة الشخصية، لو رفعتها.": "Your profile photo, if you upload one.",
  "الإعلانات: العنوان، الوصف، السعر، المدينة، التصنيف، الصور، وشروط المنتج.": "Listings: title, description, price, city, category, photos and the product terms.",
  "المحادثات: نص الرسايل، والصور والرسايل الصوتية اللي بتبعتها، وعلامات التوصيل والقراءة والتعديل والحذف.": "Chats: the text of your messages, the photos and voice notes you send, and the delivered, read, edited and deleted markers.",
  "التقييمات اللي بتكتبها، والبلاغات اللي بتقدمها (السبب والتفاصيل).": "Reviews you write, and reports you file (the reason and details).",
  "المفضلة والعربة.": "Favorites and cart.",
  "اللي بيتخزن في المتصفح بتاعك: الجلسة عشان متسجّلش دخول كل مرة، واللغة اللي اخترتها، ومحتوى العربة. ده على جهازك ومش بيتقرا من حد تاني.": "What's stored in your browser: your session so you don't sign in every time, the language you picked, and your cart. That stays on your device and isn't read by anyone else.",
  "مين بيشوف إيه": "Who sees what",
  "الإعلانات عامة: أي حد يفتح الموقع يشوفها، ومعاها اسم صاحب الإعلان وصورته.": "Listings are public: anyone who opens the site can see them, along with the poster's name and photo.",
  "بيانات التواصل بتاعتك (البريد الإلكتروني ورقم الموبايل) مش بتظهر على إعلاناتك ولا لأي حد تاني: اللي بيظهر للناس هو اسمك وصورتك بس. إنت لوحدك اللي بتشوف بياناتك في صفحة حسابك، والناس بتتواصل معاك من خلال الشات اللي جوه الموقع.": "Your contact details (email and phone number) are never shown on your listings or to anyone else: what people see is your name and profile photo. Only you see your own details, on your profile page, and people reach you through the chat inside the site.",
  "المحادثات بين طرفين بس: إنت والطرف التاني. مفيش حد تالت بيقراها في الاستخدام العادي.": "A chat is between two people only: you and the other side. No third person reads it in normal use.",
  "الإدارة، يعني صاحب الموقع، بتقدر تشوف المحادثات والإعلانات والبلاغات للمراجعة، لما فيه بلاغ أو شكوى أو مراجعة أمان.": "The admin, meaning the site owner, can see chats, listings and reports for review, when there's a report, a complaint or a security check.",
  "التقييمات بتتعرض للناس بالاسم اللي في حسابك.": "Reviews are shown to others under the name on your account.",
  "مساعد الموقع": "The site assistant",
  "لو استخدمت المساعد اللي في الرئيسية، نص رسالتك وملخص الإعلانات اللي ليها علاقة بالسؤال بيتبعتوا لموديل ذكاء اصطناعي عشان يرد عليك. مش بنبعت اسمك ولا إيميلك ولا رقمك للموديل، ومحادثة المساعد مش بتتخزن في حسابك.": "If you use the assistant on the home page, your message text and a summary of the listings that fit the question are sent to an AI model so it can answer you. We don't send your name, email or phone to the model, and the assistant conversation isn't saved in your account.",
  "متكتبش في المساعد حاجة سرية زي كلمة سر أو رقم كارت.": "Don't type anything secret into the assistant, like a password or a card number.",
  "البيانات بتتخزن فين": "Where the data is stored",
  "البيانات بتتخزن عند مزودي الخدمة اللي بنستخدمهم: Supabase لقاعدة البيانات وتسجيل الدخول وتخزين الصور، وVercel لاستضافة الموقع. يعني بياناتك ممكن تكون على سيرفرات برّه مصر. إحنا مش بنبيع بياناتك ولا بنشاركها مع شبكات إعلانات. استخدامك للموقع معناه إنك موافق على تخزين البيانات برّه مصر، لأن الخدمات اللي بنستخدمها سيرفراتها برّه.": "Data is stored with the services we use: Supabase for the database, sign-in and image storage, and Vercel for hosting. So your data may sit on servers outside Egypt. We don't sell your data or share it with ad networks. By using the site you agree to your data being stored outside Egypt, because the services we use keep their servers there.",
  "الصور بتتخزن في مساحة قراءتها عامة، يعني أي حد معاه رابط الصورة يقدر يفتحها. علشان كده متحطش في الصور حاجة حساسة زي بطاقة أو ورقة رسمية.": "Photos are stored in a space anyone can read, so anyone with an image's link can open it. That's why you shouldn't put anything sensitive in a photo, like a card or an official document.",
  "بنستخدم البيانات ليه": "Why we use the data",
  "عشان الحساب يشتغل: تسجيل الدخول، وعرض إعلاناتك، والشات، والمفضلة.": "To make your account work: signing in, showing your listings, the chat, and favorites.",
  "عشان الناس تلاقي إعلاناتك وتتواصل معاك.": "So people can find your listings and reach you.",
  "عشان نمنع الغش والسبام ونراجع البلاغات.": "To stop fraud and spam, and to review reports.",
  "عشان نحسّن الموقع ونعرف إيه اللي بيتستخدم وإيه اللي محتاج يتصلح.": "To improve the site, and to see what's used and what needs fixing.",
  "حقوقك": "Your rights",
  "تقدر من «حسابي» تعدّل اسمك ورقمك وصورتك، وتمسح إعلاناتك. ولو عايز تعرف إيه البيانات المخزنة عنك، أو تطلب تصحيحها أو مسحها، أو تطلب مسح حسابك بالكامل، كلّمنا على بيانات التواصل اللي تحت وهنرد عليك.": "From My account you can change your name, number and photo, and delete your listings. If you want to know what data is stored about you, ask for it to be corrected or deleted, or ask for your whole account to be deleted, contact us using the details below and we'll reply.",
  "الحقوق دي مكفولة في قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020.": "These rights are provided under Egypt's Personal Data Protection Law No. 151 of 2020.",
  "لو مسحت حسابك، بياناتك ورسايلك بتتشال من الموقع، وممكن تفضل نسخ في نسخة احتياطية لفترة محدودة.": "If you delete your account, your data and messages come off the site, though copies may stay in a backup for a limited time.",
  "بنسيب البيانات قد إيه": "How long we keep data",
  "بنحتفظ ببياناتك طول ما حسابك شغال. لو مسحت إعلان أو رسالة، بيتشال من الموقع فورًا، بس ممكن يفضل في نسخة احتياطية لفترة معقولة. البلاغات بنحتفظ بيها أطول شوية عشان نراجعها ونمنع التكرار.": "We keep your data while your account is open. If you delete a listing or a message it comes off the site right away, though it may stay in a backup for a reasonable period. We keep reports a bit longer, to review them and stop repeat problems.",
  "الأمان": "Security",
  "الوصول للبيانات متقفل بقواعد على مستوى كل صف في قاعدة البيانات: محدش يقدر يكتب في إعلان مش بتاعه، والمحادثة بين طرفين بس. وكل اللي بيتم في الموقع عبر اتصال مشفّر (HTTPS).": "Access to the data is locked down by per-row rules in the database: no one can write in a listing that isn't theirs, and a chat is between two people only. Everything on the site goes over an encrypted connection (HTTPS).",
  "مع كده، مفيش نظام آمن 100%. لو لقيت ثغرة، كلّمنا على بيانات التواصل اللي تحت.": "Even so, no system is 100% secure. If you find a hole, contact us using the details below.",
  "الأطفال": "Children",
  "الموقع للي عندهم 18 سنة أو أكتر. لو عرفنا إن فيه حساب لطفل، بنقفله ونمسح بياناته.": "The site is for people aged 18 or over. If we learn an account belongs to a child, we close it and delete the data.",
  "تغييرات في السياسة": "Changes to this policy",
  "لو غيّرنا حاجة في السياسة دي، تاريخ التحديث اللي فوق بيتغير. التغييرات المهمة هنحاول نوضحها على الموقع.": "If we change anything in this policy, the update date above changes. We'll try to make important changes clear on the site.",
  "الصفحة دي بتوضح إيه اللي بيحصل لو حصلت مشكلة بين بائع ومشتري، وإيه دور الموقع، وإيه اللي مش من دوره.": "This page explains what happens if something goes wrong between a seller and a buyer, what the site's role is, and what isn't.",
  "أهم حاجة: مفيش فلوس جوه الموقع": "The main point: no money inside the site",
  "الموقع مش بيستقبل ولا بيحوّل فلوس. مفيش دفع إلكتروني، ولا محفظة، ولا عربون بيتحصّل، ولا ضمان (escrow)، ولا عمولة. العربة اللي في الموقع مجرد قائمة بتجمع فيها اللي عاجبك، مش طلب ولا حجز.": "The site doesn't take or move money. No online payment, no wallet, no deposit collected, no escrow, no commission. The cart is just a list of what you like, not an order or a booking.",
  "يعني مفيش استرجاع فلوس من الموقع، لأن الموقع أصلاً مبياخدش فلوس. أي فلوس بتتدفع بين الطرفين، بتتدفع بره الموقع وباتفاقهم.": "So there's no refund from the site, because the site never takes money. Anything paid between the two sides is paid outside the site, by their own agreement.",
  "الاسترجاع والاسترداد": "Returns and refunds",
  "الاسترجاع اتفاق بينك وبين الطرف التاني، وبيمشي حسب اللي اتفقتوا عليه قبل ما تدفع: الحالة، والمدة، والتأمين، وطريقة التسليم. اتفق على التفاصيل دي كتابةً في الشات قبل أي فلوس.": "A return is an agreement between you and the other side, and it follows what you agreed before paying: condition, period, deposit and how the item is handed over. Agree those details in writing in the chat before any money.",
  "لو دفعت عربون أو تأمين، ده اتفاق بينك وبين الطرف التاني، والموقع مش طرف فيه ومش بيقدر يرجّعه.": "If you paid a deposit, that's an agreement between you and the other side; the site isn't a party to it and can't return it.",
  "الإيجار: التأمين اللي بيتطلب بيرجع حسب الاتفاق بين صاحب الحاجة والمستأجر، والموقع مش بيمسكه.": "Rent: any deposit asked for is returned according to the agreement between the owner and the renter, and the site never holds it.",
  "الاستبدال: تبديل حاجة بحاجة، ومفيش مبلغ بيتدفع للموقع.": "Swap: one item for another, and no amount is paid to the site.",
  "لو حصلت مشكلة، اعمل إيه": "If something goes wrong, what to do",
  "كلّم الطرف التاني في الشات، واكتب التفاصيل: إيه اللي اتفقتوا عليه، وإيه اللي حصل. سيب المحادثة مكانها، هي دليلك.": "Talk to the other side in the chat and write the details: what you agreed and what happened. Keep the conversation in place; it's your evidence.",
  "بلّغ عن الإعلان من صفحته (زر «أبلغ عن الإعلان»)، واختار السبب واكتب التفاصيل.": "Report the listing from its page (the Report listing button), choose the reason and write the details.",
  "في حالات النصب أو التهديد أو الفلوس الكبيرة، روح للجهات المختصة في مصر (الشرطة أو مباحث الإنترنت) ومعاك المحادثة والصور وإيصال التحويل لو فيه.": "With fraud, threats or large sums, go to the authorities in Egypt (the police or the cybercrime unit) with the chat, the photos and the transfer receipt if there is one.",
  "الموقع بيعمل إيه لما يوصله بلاغ": "What the site does with a report",
  "بيراجع البلاغ والرسايل والإعلان.": "It reviews the report, the messages and the listing.",
  "ممكن يشيل الإعلان، أو يوقف الحساب، أو يمنع النشر.": "It may remove the listing, suspend the account, or stop someone from posting.",
  "مش بيحكم في خلاف مدني، ومش بيقدر يجبر حد يرجّع فلوس أو يسلّم حاجة.": "It doesn't decide a civil dispute, and it can't force anyone to return money or hand over an item.",
  "بنتعامل مع البلاغات على قد ما نقدر، والرد ممكن يتأخر لو البلاغات كتير.": "We deal with reports as well as we can, and replies may take longer when there are many.",
  "التقييمات": "Reviews",
  "لو حصلت مشكلة مع بائع، اكتب تقييمك بصراحة على المنتج، ده بيساعد الناس التانية. متكتبش في التقييم بيانات شخصية زي أرقام أو عناوين.": "If you had a problem with a seller, write your honest review on the product; it helps other people. Don't put personal details like numbers or addresses in a review.",
  "الضمان": "Warranty",
  "الموقع مش بيقدّم ضمان على أي حاجة بتتعرض فيه. الضمان، لو موجود، بيبقى من البائع أو من الشركة المصنعة، وبتتفق عليه مع البائع قبل ما تدفع.": "The site doesn't offer a warranty on anything listed on it. A warranty, if there is one, comes from the seller or the manufacturer, and you agree it with the seller before paying.",
  "حاجات تحميك": "Things that protect you",
  "شوف الحاجة بنفسك قبل ما تدفع، أو اتفق على طريقة معاينة.": "See the item yourself before paying, or agree how you'll inspect it.",
  "متبعتش فلوس لحد لسه مشفتش منه حاجة.": "Don't send money to someone you haven't seen anything from yet.",
  "متشاركش كلمة السر أو كود التحقق مع أي حد، حتى لو قال إنه من الموقع.": "Never share your password or a verification code with anyone, even if they say they're from the site.",
  "احتفظ بالمحادثة.": "Keep the conversation.",
  "لسه محتاج مساعدة": "Still need help",
  "استخدم بيانات التواصل اللي تحت، وابعت رقم الإعلان والمحادثة اللي فيها المشكلة.": "Use the contact details below, and send the listing number and the chat where the problem happened.",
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
