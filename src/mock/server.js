// Mock backend for Chat Broker (LEPGO).
// Intercepts every fetch() call to the real API base URL and answers with
// dummy data, so the app runs fully without a backend.
// It is wired up in src/index.js with a single import: import "./mock/server";
//
// Login and register accept any valid input and log you straight in.
// Ready demo account: demo@chatbroker.com / Demo1234
//
// To go back to the real API later, just remove that import.

import { backend } from "../App";

// Products and categories use the images bundled in src/assets, plus a few
// free-to-use Unsplash photos (https://unsplash.com/license) for the
// categories the bundled images cannot cover. Every product name,
// description and category matches its image.
const IMG_COOKWARE = require("../assets/prod3.png");
const IMG_HAIRCARE = require("../assets/slider1.png");
const IMG_PHONES = require("../assets/slider4.png");
const IMG_VILLA = require("../assets/villa.png");
const IMG_VILLA_POOL = require("../assets/villa3.png");
const IMG_AVATAR = require("../assets/avatar.png");

const unsplash = (id) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=60`;
const IMG_CAR = unsplash("photo-1494976388531-d1058494cdd8");
const IMG_CAR2 = unsplash("photo-1502877338535-766e1452684a");
const IMG_SOFA = unsplash("photo-1555041469-a586c61ea9bc");
const IMG_SOFA2 = unsplash("photo-1493663284031-b7e3aefcae8e");
const IMG_DRESS = unsplash("photo-1595777457583-95e059d581b8");
const IMG_TSHIRT = unsplash("photo-1521572163474-6864f9cf17ab");
const IMG_BIKE = unsplash("photo-1485965120184-e220f721d03e");
const IMG_GYM = unsplash("photo-1517836357463-d25dfeac3438");
const IMG_HEADPHONES = unsplash("photo-1505740420928-5e560c06d30e");
const IMG_LAPTOP = unsplash("photo-1496181133206-80ce9b88a853");
const IMG_APARTMENT = unsplash("photo-1522708323590-d24dbb6b0267");
const IMG_BEACH = unsplash("photo-1507525428034-b723cf961d3e");
const IMG_KITCHEN = unsplash("photo-1556911220-bff31c812dba");
const IMG_MAKEUP = unsplash("photo-1596462502278-27bfdc403348");
const IMG_PERFUME = unsplash("photo-1585386959984-a4155224a1ad");
const IMG_HOUSE_SUBURBAN = unsplash("photo-1568605114967-8130f3a36994");
const IMG_HOUSE_MODERN = unsplash("photo-1600596542815-ffad4c1539a9");
const IMG_HOUSE_LUXURY = unsplash("photo-1512917774080-9991f1c4c750");
const IMG_CAR_SEDAN = unsplash("photo-1555215695-3004980ad54e");
const IMG_CAR_PORSCHE = unsplash("photo-1503376780353-7e6692767b70");
const IMG_CAR_LAMBO = unsplash("photo-1525609004556-c46c7d6cf023");
const IMG_CAR_CAMARO = unsplash("photo-1492144534655-ae79c964c9d7");
const IMG_CAMERA = unsplash("photo-1526170375885-4d8ecf77b99f");
const IMG_HEADPHONES2 = unsplash("photo-1583394838336-acd977736f90");
const IMG_MONITOR = unsplash("photo-1585792180666-f7347c490ee2");
const IMG_POT = unsplash("photo-1590794056226-79ef3a8147e1");
const IMG_BLENDER = unsplash("photo-1585515320310-259814833e62");
const IMG_OVEN = unsplash("photo-1574269909862-7e1d70bb8078");
const IMG_COFFEEMAKER = unsplash("photo-1565452344518-47faca79dc69");
const IMG_DESK_CHAIR = unsplash("photo-1524758631624-e2822e304c36");
const IMG_ARMCHAIR = unsplash("photo-1586023492125-27b2c045efd7");
const IMG_SOFA_ORANGE = unsplash("photo-1567016432779-094069958ea5");
const IMG_DINING = unsplash("photo-1538688525198-9b88f6f53126");
const IMG_JEANS = unsplash("photo-1542272604-787c3835535d");
const IMG_JACKET = unsplash("photo-1591047139829-d91aecb6caea");
const IMG_SNEAKER = unsplash("photo-1549298916-b41d501d3772");
const IMG_SHIRTS = unsplash("photo-1523381210434-271e8be1f52b");
const IMG_SKINCARE = unsplash("photo-1571781926291-c477ebfd024b");
const IMG_CREAM = unsplash("photo-1556228720-195a672e8a03");
const IMG_PALETTE = unsplash("photo-1512496015851-a90fb38ba796");
const IMG_BASKETBALL = unsplash("photo-1546519638-68e109498ffc");
const IMG_FOOTBALL = unsplash("photo-1579952363873-27f3bade9f55");
const IMG_BARBELL = unsplash("photo-1541534741688-6078c6bfb5c5");
const IMG_ROPES = unsplash("photo-1599058917212-d750089bc07e");

const CATEGORIES = [
  { id: 1, title: "عقارات", image: IMG_VILLA },
  { id: 2, title: "سيارات", image: IMG_CAR },
  { id: 3, title: "أجهزة إلكترونية", image: IMG_PHONES },
  { id: 4, title: "أدوات منزلية", image: IMG_COOKWARE },
  { id: 5, title: "أثاث", image: IMG_SOFA },
  { id: 6, title: "ملابس وأزياء", image: IMG_DRESS },
  { id: 7, title: "عناية شخصية", image: IMG_HAIRCARE },
  { id: 8, title: "رياضة", image: IMG_BIKE },
];

// Every product has a category_id matching CATEGORIES, so the category
// filter and the category page show only matching items.
const PRODUCTS = [
  {
    productId: 1,
    category_id: 2,
    title: "فورد موستانج للإيجار اليومي",
    desc: "عربية سبورت بحالة ممتازة، متاحة للإيجار اليومي بسائق أو بدون.",
    image: IMG_CAR,
    city: "الدقهلية/المنصورة",
    amount: 1500,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.7,
  },
  {
    productId: 2,
    category_id: 1,
    title: "فيلا مودرن بحمام سباحة",
    desc: "فيلا واسعة بحديقة وحمام سباحة خاص، مناسبة للمناسبات والرحلات.",
    image: IMG_VILLA,
    city: "الساحل الشمالي",
    amount: 2500,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.9,
  },
  {
    productId: 3,
    category_id: 1,
    title: "شقة مفروشة للإيجار الشهري",
    desc: "شقة 3 غرف مفروشة بالكامل في موقع ممتاز قريب من كل الخدمات.",
    image: IMG_APARTMENT,
    city: "القاهرة/مدينة نصر",
    amount: 4500,
    duration: 1,
    enum_durations: "شهر",
    total_rate: 4.5,
  },
  {
    productId: 4,
    category_id: 1,
    title: "شاليه على البحر مباشرة",
    desc: "شاليه بإطلالة بانورامية على البحر، متاح للإيجار الصيفي.",
    image: IMG_BEACH,
    city: "الساحل الشمالي",
    amount: 1800,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.8,
  },
  {
    productId: 5,
    category_id: 3,
    title: "سامسونج جالاكسي S9 بحالة الزيرو",
    desc: "موبايل استعمال خفيف جدا، بالعلبة وكل ملحقاتها الأصلية.",
    image: IMG_PHONES,
    city: "الدقهلية/المنصورة",
    amount: 6500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.3,
  },
  {
    productId: 6,
    category_id: 3,
    title: "سماعات بلوتوث لاسلكية",
    desc: "سماعات صوت نقي وعزل ضوضاء، بطارية تدوم حتى 30 ساعة.",
    image: IMG_HEADPHONES,
    city: "القاهرة/المعادي",
    amount: 850,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 7,
    category_id: 3,
    title: "لابتوب للشغل والدراسة",
    desc: "لابتوب خفيف وسريع، مناسب للبرمجة والتصميم والاستعمال اليومي.",
    image: IMG_LAPTOP,
    city: "الإسكندرية/سموحة",
    amount: 9500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.4,
  },
  {
    productId: 8,
    category_id: 4,
    title: "طقم حلل جرانيت 10 قطع",
    desc: "طقم حلل جرانيت ألوان مميزة، توزيع حرارة ممتاز وسهل التنظيف.",
    image: IMG_COOKWARE,
    city: "الدقهلية/طلخا",
    amount: 2200,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 9,
    category_id: 7,
    title: "طقم عناية بالشعر كامل",
    desc: "مجموعة عناية متكاملة بالشعر: شامبو وبلسم وزيت وفيتامينات.",
    image: IMG_HAIRCARE,
    city: "القاهرة/التجمع",
    amount: 1400,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 10,
    category_id: 5,
    title: "كنبة مودرن 3 مقاعد",
    desc: "كنبة قماش قطيفة بلون أخضر أنيق، خشب زان، حالة كالجديدة.",
    image: IMG_SOFA,
    city: "الدقهلية/المنصورة",
    amount: 7800,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 11,
    category_id: 8,
    title: "دراجة هوائية رياضية",
    desc: "دراجة رياضية بحالة ممتازة، مناسبة للمشاوير اليومية والرياضة.",
    image: IMG_BIKE,
    city: "الدقهلية/المنصورة",
    amount: 120,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.2,
  },
  {
    productId: 12,
    category_id: 6,
    title: "فستان سهرة للإيجار",
    desc: "فستان سهرة أحمر تصميم راقي، مقاس متوسط، استعمال مرة واحدة.",
    image: IMG_DRESS,
    city: "القاهرة/الزمالك",
    amount: 900,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.8,
  },
  {
    productId: 13,
    category_id: 2,
    title: "BMW كوبيه للإيجار",
    desc: "عربية كوبيه فخمة، متاحة للإيجار للمناسبات والتصوير.",
    image: IMG_CAR2,
    city: "القاهرة/التجمع",
    amount: 2000,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.8,
  },
  {
    productId: 14,
    category_id: 4,
    title: "مطبخ مودرن كامل",
    desc: "مطبخ مودرن بالأجهزة، تفصيل حسب المساحة، سعر المتر المعروض.",
    image: IMG_KITCHEN,
    city: "الدقهلية/المنصورة",
    amount: 6500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 15,
    category_id: 5,
    title: "ركنة معيشة كاملة",
    desc: "ركنة معيشة مع ترابيزة، قماش عالي الجودة، حالة ممتازة.",
    image: IMG_SOFA2,
    city: "الإسكندرية/سموحة",
    amount: 9500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 16,
    category_id: 6,
    title: "تيشيرت قطن أبيض",
    desc: "تيشيرت قطن 100%، خامة مريحة، متاح بكل المقاسات.",
    image: IMG_TSHIRT,
    city: "القاهرة/وسط البلد",
    amount: 250,
    duration: 0,
    enum_durations: "",
    total_rate: 4.3,
  },
  {
    productId: 17,
    category_id: 7,
    title: "طقم مكياج كامل",
    desc: "مجموعة مكياج متكاملة: فرش وأحمر شفاه ومساحيق، أصلية.",
    image: IMG_MAKEUP,
    city: "القاهرة/التجمع",
    amount: 1800,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 18,
    category_id: 7,
    title: "عطر فرنسي أصلي",
    desc: "عطر نسائي فرنسي أصلي 100 مل، ثبات وفواحة عالية.",
    image: IMG_PERFUME,
    city: "الدقهلية/المنصورة",
    amount: 2400,
    duration: 0,
    enum_durations: "",
    total_rate: 4.9,
  },
  {
    productId: 19,
    category_id: 8,
    title: "مجموعة أثقال وجيم",
    desc: "باربل وأوزان للتدريب المنزلي، حالة ممتازة، بيع أو إيجار.",
    image: IMG_GYM,
    city: "القاهرة/مدينة نصر",
    amount: 3000,
    duration: 0,
    enum_durations: "",
    total_rate: 4.4,
  },
  {
    productId: 20,
    category_id: 1,
    title: "منزل ريفي بحديقة",
    desc: "منزل ريفي هادئ بحديقة، تشطيب سوبر لوكس، متاح للبيع.",
    image: IMG_HOUSE_SUBURBAN,
    city: "الجيزة/6 أكتوبر",
    amount: 3200000,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 21,
    category_id: 1,
    title: "فيلا مودرن بمساحة كبيرة",
    desc: "فيلا مودرن بحمام سباحة وحديقة، في كمبوند راقي.",
    image: IMG_HOUSE_MODERN,
    city: "القاهرة/الشيخ زايد",
    amount: 8500000,
    duration: 0,
    enum_durations: "",
    total_rate: 4.9,
  },
  {
    productId: 22,
    category_id: 1,
    title: "فيلا فاخرة للإيجار",
    desc: "فيلا فاخرة بحمام سباحة للإيجار الشهري، مفروشة بالكامل.",
    image: IMG_HOUSE_LUXURY,
    city: "الساحل الشمالي",
    amount: 45000,
    duration: 30,
    enum_durations: "يوم",
    total_rate: 4.8,
  },
  {
    productId: 23,
    category_id: 2,
    title: "BMW سيدان موديل حديث",
    desc: "BMW سيدان بحالة الزيرو، متاحة للإيجار بسائق أو بدون.",
    image: IMG_CAR_SEDAN,
    city: "القاهرة/مدينة نصر",
    amount: 1800,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.7,
  },
  {
    productId: 24,
    category_id: 2,
    title: "بورش للإيجار",
    desc: "بورش سوداء فخمة للإيجار اليومي، مناسبة للمناسبات.",
    image: IMG_CAR_PORSCHE,
    city: "القاهرة/التجمع",
    amount: 4000,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.9,
  },
  {
    productId: 25,
    category_id: 2,
    title: "سيارة رياضية برتقالية",
    desc: "سيارة رياضية برتقالية مميزة، للإيجار والتصوير.",
    image: IMG_CAR_LAMBO,
    city: "الإسكندرية/سموحة",
    amount: 5500,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.8,
  },
  {
    productId: 26,
    category_id: 2,
    title: "شيفروليه كمارو للبيع",
    desc: "كمارو بحالة ممتازة، فابريكا بالكامل، سعر قابل للتفاوض.",
    image: IMG_CAR_CAMARO,
    city: "القاهرة/مصر الجديدة",
    amount: 1500000,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 27,
    category_id: 3,
    title: "كاميرا فوتوغرافية كلاسيكية",
    desc: "كاميرا فيلم كلاسيكية بحالة ممتازة، لهواة التصوير.",
    image: IMG_CAMERA,
    city: "القاهرة/وسط البلد",
    amount: 7500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 28,
    category_id: 3,
    title: "سماعات رأس احترافية",
    desc: "سماعات رأس بعزل ضوضاء، صوت نقي، شبه جديدة.",
    image: IMG_HEADPHONES2,
    city: "الدقهلية/المنصورة",
    amount: 2800,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 29,
    category_id: 3,
    title: "شاشة كمبيوتر 27 بوصة",
    desc: "شاشة كمبيوتر بدقة عالية، مناسبة للشغل والتصميم.",
    image: IMG_MONITOR,
    city: "القاهرة/مدينة نصر",
    amount: 6500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 30,
    category_id: 4,
    title: "حلة ستانلس كبيرة",
    desc: "حلة ستانلس ستيل مقاس كبير، توزيع حرارة ممتاز.",
    image: IMG_POT,
    city: "الدقهلية/طلخا",
    amount: 950,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 31,
    category_id: 4,
    title: "خلاط كهربائي",
    desc: "خلاط كهربائي قوي للعصاير والسموذي، استعمال بسيط.",
    image: IMG_BLENDER,
    city: "القاهرة/مدينة نصر",
    amount: 1400,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 32,
    category_id: 4,
    title: "فرن كهربائي صغير",
    desc: "فرن كهربائي صغير للمطبخ، توست وخبز وتسخين.",
    image: IMG_OVEN,
    city: "الجيزة/فيصل",
    amount: 2200,
    duration: 0,
    enum_durations: "",
    total_rate: 4.4,
  },
  {
    productId: 33,
    category_id: 4,
    title: "ماكينة قهوة",
    desc: "ماكينة قهوة فلتر أمريكية، تعمل بكفاءة عالية.",
    image: IMG_COFFEEMAKER,
    city: "الإسكندرية/سيدي جابر",
    amount: 3100,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 34,
    category_id: 5,
    title: "كرسي مكتب مودرن",
    desc: "كرسي مكتب مريح للشغل الطويل، خامة ممتازة.",
    image: IMG_DESK_CHAIR,
    city: "القاهرة/المعادي",
    amount: 4500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 35,
    category_id: 5,
    title: "كرسي بذراعين أصفر",
    desc: "كرسي بذراعين بلون مميز، إضافة شيك لأي أوضة.",
    image: IMG_ARMCHAIR,
    city: "القاهرة/التجمع",
    amount: 3800,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 36,
    category_id: 5,
    title: "كنبة صالون مودرن",
    desc: "كنبة صالون بلون دافئ، قماش عالي الجودة، حالة ممتازة.",
    image: IMG_SOFA_ORANGE,
    city: "الدقهلية/المنصورة",
    amount: 7200,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 37,
    category_id: 5,
    title: "سفرة طعام كاملة",
    desc: "سفرة طعام خشب مع كراسي، تكفي 6 أفراد، حالة ممتازة.",
    image: IMG_DINING,
    city: "القاهرة/مدينة نصر",
    amount: 11000,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 38,
    category_id: 6,
    title: "بنطلون جينز رجالي",
    desc: "بنطلون جينز خامة أصلية، متاح بكل المقاسات.",
    image: IMG_JEANS,
    city: "القاهرة/وسط البلد",
    amount: 750,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 39,
    category_id: 6,
    title: "جاكيت جلد",
    desc: "جاكيت جلد شتوي أنيق، خامة ممتازة، مقاسات متنوعة.",
    image: IMG_JACKET,
    city: "الإسكندرية/محطة الرمل",
    amount: 1900,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 40,
    category_id: 6,
    title: "حذاء كاجوال جلد",
    desc: "حذاء كاجوال جلد مريح، مناسب للخروج اليومي.",
    image: IMG_SNEAKER,
    city: "القاهرة/مصر الجديدة",
    amount: 1250,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 41,
    category_id: 6,
    title: "تيشيرتات قطن متنوعة",
    desc: "مجموعة تيشيرتات قطن بألوان أساسية، خامة مريحة.",
    image: IMG_SHIRTS,
    city: "الدقهلية/المنصورة",
    amount: 350,
    duration: 0,
    enum_durations: "",
    total_rate: 4.4,
  },
  {
    productId: 42,
    category_id: 7,
    title: "مجموعة عناية بالبشرة",
    desc: "مجموعة عناية متكاملة بالبشرة: غسول وتونر ومرطب.",
    image: IMG_SKINCARE,
    city: "القاهرة/التجمع",
    amount: 1600,
    duration: 0,
    enum_durations: "",
    total_rate: 4.8,
  },
  {
    productId: 43,
    category_id: 7,
    title: "كريم مرطب طبيعي",
    desc: "كريم مرطب بمكونات طبيعية، مناسب لكل أنواع البشرة.",
    image: IMG_CREAM,
    city: "الدقهلية/المنصورة",
    amount: 450,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 44,
    category_id: 7,
    title: "باليت مكياج احترافية",
    desc: "باليت ألوان مكياج احترافية مع فرش، أصلية.",
    image: IMG_PALETTE,
    city: "القاهرة/وسط البلد",
    amount: 1300,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 45,
    category_id: 8,
    title: "كرة سلة أصلية",
    desc: "كرة سلة مقاس رسمي، خامة ممتازة للملاعب.",
    image: IMG_BASKETBALL,
    city: "القاهرة/مدينة نصر",
    amount: 650,
    duration: 0,
    enum_durations: "",
    total_rate: 4.6,
  },
  {
    productId: 46,
    category_id: 8,
    title: "كرة قدم مقاس 5",
    desc: "كرة قدم رسمية مقاس 5، خياطة قوية ومتانة عالية.",
    image: IMG_FOOTBALL,
    city: "الدقهلية/المنصورة",
    amount: 550,
    duration: 0,
    enum_durations: "",
    total_rate: 4.5,
  },
  {
    productId: 47,
    category_id: 8,
    title: "باربل وحامل أثقال",
    desc: "باربل أوليمبي مع حامل، مناسب للجيم المنزلي.",
    image: IMG_BARBELL,
    city: "القاهرة/مصر الجديدة",
    amount: 5200,
    duration: 0,
    enum_durations: "",
    total_rate: 4.7,
  },
  {
    productId: 48,
    category_id: 8,
    title: "حبال تمارين رياضية",
    desc: "حبال مقاومة للتمارين المنزلية، جودة عالية.",
    image: IMG_ROPES,
    city: "الإسكندرية/سموحة",
    amount: 800,
    duration: 0,
    enum_durations: "",
    total_rate: 4.4,
  },
];

const OFFERS = {
  most_offers: [
    { id: 1, title: "خصم 30% على الإلكترونيات", image: IMG_PHONES, discount: 30 },
    { id: 2, title: "خصم 25% على عقارات الساحل", image: IMG_VILLA_POOL, discount: 25 },
    { id: 3, title: "خصم 40% على أدوات المطبخ", image: IMG_COOKWARE, discount: 40 },
    { id: 4, title: "خصم 20% على العناية الشخصية", image: IMG_HAIRCARE, discount: 20 },
  ],
};

const PAGE_SIZE = 6;

const jsonResponse = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const parseBody = (body) => {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  if (body instanceof FormData) {
    const out = {};
    body.forEach((value, key) => {
      out[key] = value;
    });
    return out;
  }
  return {};
};

// The demo user's own products, returned by the "my products" endpoints.
const MY_PRODUCT_IDS = [8, 10, 11];

// The demo user (id 1) owns a few products; the rest belong to other sellers.
// Every product also carries id/name/description aliases, since some pages
// read prod.id or product.name instead of productId/title/desc.
PRODUCTS.forEach((p) => {
  p.user_id = MY_PRODUCT_IDS.includes(p.productId) ? 1 : 2;
  p.id = p.productId;
  p.name = p.title;
  p.description = p.desc;
  p.price = p.amount;
  p.rate = p.total_rate;
  p.location = p.city;
  p.available = true;
  // What happened to the listing: active, sold, swapped, or rented until a day.
  p.listing_state = "active";
  p.rent_until = null;
  // What the listing is offered for. The demo rentals are the ones carrying a
  // duration; a sale-only listing has none, and its card hides the duration.
  p.deal = p.duration > 0 ? "rent" : "buy";
  // One listing offered both ways, to see the combined case.
  if (p.productId === 22) p.deal = "buy,rent";
});

// Booking conditions shown on the product page (rendered line by line).
const CONDITIONS =
  "-- الهوية الشخصية: يُطلب من المستأجرين تقديم صورة من البطاقة الشخصية أو جواز السفر للتحقق من هويتهم.\n -- دفعة تأمين: يُطلب من المستأجر دفع مبلغ تأمين يعادل شهر أو شهرين من قيمة الإيجار، ويعود هذا المبلغ إليه بعد انتهاء فترة العقد شريطة عدم وجود أضرار.\n -- مدة الإيجار: تحدد في العقد مدة الإيجار المتفق عليها بين المالك والمستأجر.\n -- الأضرار والتلفيات: يتحمل المستأجر مسؤولية إعادة العين بحالتها الأصلية عند انتهاء فترة الإيجار، باستثناء التلفيات الناتجة عن الاستخدام العادي.";

// Reviews shown on the product page: authorName, rate, title, description.
const REVIEWS = [
  {
    authorName: "دينا أحمد",
    rate: 4,
    title: "تجربة جيدة",
    description: "جيد وسعره مناسب والتعامل كان راقي جدا.",
  },
  {
    authorName: "محمد حجي",
    rate: 5,
    title: "ممتاز",
    description: "نفس الصور بالظبط وأنصح بالتعامل معاه.",
  },
  {
    authorName: "كريم إسماعيل",
    rate: 3,
    title: "جيد",
    description: "جيد وسعره مناسب ولكن ليس كما هو في الصورة.",
  },
];

// A single product by id, in every shape the product page might read:
// the product itself, and under data/payload/product keys.
const singleProductResponse = (id) => {
  const base =
    PRODUCTS.find((p) => String(p.productId) === String(id)) || PRODUCTS[0];
  const seller = {
    id: base.user_id,
    name: base.user_id === 1 ? "مستخدم تجريبي" : "عمرو نسيم عبد القادر",
    phone_number: "01000000000",
    email: "demo@chatbroker.com",
    image: IMG_AVATAR,
  };
  const images = [1, 2, 3].map((n) => ({
    id: n,
    src: base.image,
    image: base.image,
    url: base.image,
  }));
  const product = {
    ...base,
    id: base.productId,
    name: base.title,
    description: base.desc,
    price: base.amount,
    rate: base.total_rate,
    location: base.city,
    available: true,
    conditions: CONDITIONS,
    reviews: REVIEWS,
    images,
    photos: images,
    seller,
    user: seller,
    owner: seller,
  };
  return jsonResponse({ ...product, data: product, payload: product, product });
};

// ------------------------------------------------------------------ orders --
// Stage 1 of payments, in demo mode: deals between two people, kept in memory
// so the screens work without a backend. The real rules live in the database
// (supabase/orders-stage1-20261219.sql); this is only enough to look at them.

// Listings this browser asked to be told about, for the demo only.
const WATCHED = new Set();
const todayIso = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}`;
};

const DEMO_ME = 1;
const DEMO_OTHER = 2;
const OTHER_NAME = "عمرو نسيم عبد القادر";
const OPEN_STATUSES = ["created", "agreed", "disputed"];

const nowIso = () => new Date().toISOString();
let ORDER_SEQ = 4;

// An order with the bits of the listing the card shows, the way the database's
// order_json() answers it.
const orderWithListing = (order) => {
  const listing =
    PRODUCTS.find((p) => String(p.productId) === String(order.product_id)) || {};
  return {
    ...order,
    product_title: listing.title || "",
    product_image: listing.image || "",
    product_state: listing.listing_state || "active",
    buyer_name: order.buyer_id === DEMO_ME ? "مستخدم تجريبي" : OTHER_NAME,
    seller_name: order.seller_id === DEMO_ME ? "مستخدم تجريبي" : OTHER_NAME,
  };
};

// One deal the demo user is buying and one they are selling, so both tabs have
// something in them on the first visit.
const ORDERS = [
  {
    id: 1,
    product_id: 3,
    buyer_id: DEMO_ME,
    seller_id: DEMO_OTHER,
    deal: "buy",
    amount: 1200,
    currency: "EGP",
    status: "agreed",
    buyer_confirmed_at: nowIso(),
    seller_confirmed_at: null,
    created_at: nowIso(),
  },
  {
    id: 2,
    product_id: 8,
    buyer_id: DEMO_OTHER,
    seller_id: DEMO_ME,
    deal: "rent",
    amount: 300,
    currency: "EGP",
    status: "agreed",
    buyer_confirmed_at: nowIso(),
    seller_confirmed_at: null,
    created_at: nowIso(),
  },
  {
    id: 3,
    product_id: 5,
    buyer_id: DEMO_ME,
    seller_id: DEMO_OTHER,
    deal: "buy",
    amount: 850,
    currency: "EGP",
    status: "completed",
    buyer_confirmed_at: nowIso(),
    seller_confirmed_at: nowIso(),
    created_at: nowIso(),
    closed_at: nowIso(),
  },
];

const handle = (endpoint, options) => {
  const [path, queryString] = endpoint.split("?");
  const query = new URLSearchParams(queryString || "");

  // ---- orders: stage 1 of payments ----
  if (path === "orders") {
    if (options.method && options.method !== "GET") {
      const body = parseBody(options.body);
      const productId = Number(body.product_id ?? body.productId);
      const listing = PRODUCTS.find(
        (p) => String(p.productId) === String(productId)
      );
      if (!listing) return jsonResponse({ message: "الإعلان مش موجود" }, 404);
      if (MY_PRODUCT_IDS.includes(listing.productId)) {
        return jsonResponse(
          { message: "ده إعلانك انت، مش صفقة مع نفسك" },
          400
        );
      }
      const already = ORDERS.find(
        (o) =>
          String(o.product_id) === String(productId) &&
          OPEN_STATUSES.includes(o.status)
      );
      if (already) {
        return jsonResponse(
          { message: "فيه صفقة مفتوحة على الإعلان ده بالفعل" },
          400
        );
      }
      const deal = String(
        body.deal || String(listing.deal || "buy").split(",")[0]
      ).trim();
      const order = {
        id: ORDER_SEQ++,
        product_id: listing.productId,
        buyer_id: DEMO_ME,
        seller_id: listing.user_id,
        deal,
        amount: deal === "swap" ? 0 : listing.amount,
        currency: "EGP",
        status: "agreed",
        buyer_confirmed_at: nowIso(),
        seller_confirmed_at: null,
        created_at: nowIso(),
      };
      ORDERS.unshift(order);
      const saved = orderWithListing(order);
      return jsonResponse({
        data: saved,
        payload: saved,
        order: saved,
        message: "الصفقة اتبعتت للبايع يأكدها",
      });
    }
    const buying = ORDERS.filter((o) => o.buyer_id === DEMO_ME).map(
      orderWithListing
    );
    const selling = ORDERS.filter((o) => o.seller_id === DEMO_ME).map(
      orderWithListing
    );
    return jsonResponse({
      data: { buying, selling },
      payload: { buying, selling },
      buying,
      selling,
    });
  }

  const orderFor = path.match(/^orders\/for\/(\d+)$/);
  if (orderFor) {
    const order = ORDERS.find(
      (o) =>
        String(o.product_id) === String(orderFor[1]) &&
        (o.buyer_id === DEMO_ME || o.seller_id === DEMO_ME)
    );
    const canReview = ORDERS.some(
      (o) =>
        String(o.product_id) === String(orderFor[1]) &&
        o.buyer_id === DEMO_ME &&
        o.status === "completed"
    );
    const state = {
      order: order ? orderWithListing(order) : null,
      can_review: canReview,
      already_reviewed: false,
    };
    return jsonResponse({ ...state, data: state, payload: state });
  }

  const orderMove = path.match(/^orders\/(\d+)\/transition$/);
  if (orderMove && options.method && options.method !== "GET") {
    const body = parseBody(options.body);
    const target = String(body.status || body.new_status || "");
    const order = ORDERS.find((o) => String(o.id) === String(orderMove[1]));
    if (!order) return jsonResponse({ message: "الأوردر مش موجود" }, 404);
    if (target === "completed") {
      if (order.buyer_id === DEMO_ME) order.buyer_confirmed_at = nowIso();
      if (order.seller_id === DEMO_ME) order.seller_confirmed_at = nowIso();
      if (!order.buyer_confirmed_at || !order.seller_confirmed_at) {
        return jsonResponse(
          { message: "لسه مستني تأكيد الطرف التاني" },
          400
        );
      }
      order.status = "completed";
      const listing = PRODUCTS.find(
        (p) => String(p.productId) === String(order.product_id)
      );
      if (listing) {
        listing.listing_state =
          order.deal === "buy"
            ? "sold"
            : order.deal === "swap"
            ? "swapped"
            : "rented";
        // A finished rental comes back by itself when its days run out, the
        // same way the database does it (orders-stage1, transition_order).
        if (order.deal === "rent") {
          const days = Math.max(1, Number(listing.duration) || 7);
          const end = new Date();
          end.setDate(end.getDate() + days);
          const pad = (value) => String(value).padStart(2, "0");
          listing.rent_until = `${end.getFullYear()}-${pad(
            end.getMonth() + 1
          )}-${pad(end.getDate())}`;
        } else {
          listing.rent_until = null;
        }
        listing.available = listing.listing_state === "rented";
      }
    } else if (["agreed", "cancelled", "disputed"].includes(target)) {
      order.status = target;
    } else {
      return jsonResponse({ message: "الحالة دي مش مسموحة" }, 400);
    }
    const saved = orderWithListing(order);
    return jsonResponse({ data: saved, payload: saved, order: saved });
  }

  const orderDispute = path.match(/^orders\/(\d+)\/dispute$/);
  if (orderDispute && options.method && options.method !== "GET") {
    const body = parseBody(options.body);
    const order = ORDERS.find((o) => String(o.id) === String(orderDispute[1]));
    if (!order) return jsonResponse({ message: "الأوردر مش موجود" }, 404);
    if (!String(body.reason || "").trim()) {
      return jsonResponse({ message: "اكتب سبب النزاع" }, 400);
    }
    order.status = "disputed";
    // Kept so the admin's dispute queue has something to show in the demo.
    order.dispute = {
      id: order.id,
      reason: String(body.reason || "").trim(),
      details: String(body.details || "").trim() || null,
      opened_by: DEMO_ME,
      created_at: nowIso(),
    };
    const saved = orderWithListing(order);
    return jsonResponse({ data: saved, payload: saved, order: saved });
  }

  // The admin's open disputes (supabase/admin-disputes-20261219.sql).
  if (path === "admin/disputes") {
    const open = ORDERS.filter((o) => o.status === "disputed" && o.dispute).map(
      (o) => {
        const listing =
          PRODUCTS.find((p) => String(p.productId) === String(o.product_id)) ||
          {};
        return {
          id: o.dispute.id,
          order_id: o.id,
          reason: o.dispute.reason,
          details: o.dispute.details,
          status: "open",
          created_at: o.dispute.created_at,
          opened_by_name:
            o.dispute.opened_by === DEMO_ME ? "مستخدم تجريبي" : OTHER_NAME,
          order_status: o.status,
          order_deal: o.deal,
          order_amount: o.amount,
          order_currency: o.currency,
          product_id: o.product_id,
          product_title: listing.title || "",
          product_image: listing.image || "",
          buyer_name: o.buyer_id === DEMO_ME ? "مستخدم تجريبي" : OTHER_NAME,
          seller_name: o.seller_id === DEMO_ME ? "مستخدم تجريبي" : OTHER_NAME,
        };
      }
    );
    return jsonResponse({ data: open, payload: open, disputes: open });
  }

  if (path === "admin/orders") {
    const all = ORDERS.map(orderWithListing);
    return jsonResponse({ data: all, payload: all, orders: all });
  }

  // ---- payments: paying for the cart ----
  // The demo has no payment gateway behind it, so it says so instead of
  // pretending a payment went through. The real thing goes through
  // supabase/functions/paymob-checkout.
  if (path === "checkout" && options.method && options.method !== "GET") {
    return jsonResponse(
      {
        message:
          "الدفع بيشتغل على النسخة المتصلة بـSupabase بس. الديمو مش متوصل ببوابة دفع.",
      },
      503
    );
  }
  if (/^checkout\/\d+$/.test(path)) {
    return jsonResponse(
      { message: "الدفع بيشتغل على النسخة المتصلة بـSupabase بس." },
      503
    );
  }

  // Waiting for a rented listing to come back: kept in memory, so the button
  // answers in demo mode. The notification is the database's job
  // (supabase/rental-availability-20261220.sql).
  const watchMatch = path.match(/^products\/(\d+)\/watch$/);
  if (watchMatch) {
    const id = String(watchMatch[1]);
    const listing = PRODUCTS.find((p) => String(p.productId) === id);
    if (options.method === "POST" || options.method === "DELETE") {
      if (options.method === "POST") {
        const rented =
          listing &&
          listing.listing_state === "rented" &&
          (!listing.rent_until || listing.rent_until >= todayIso());
        if (!rented) {
          return jsonResponse(
            { message: "الإعلان ده رجع متاح خلاص، تقدر تتعامل عليه عادي" },
            400
          );
        }
        WATCHED.add(id);
      } else {
        WATCHED.delete(id);
      }
      const state = { watching: options.method === "POST" };
      return jsonResponse({ ...state, data: state, payload: state });
    }
    const state = { watching: WATCHED.has(id) };
    return jsonResponse({ ...state, data: state, payload: state });
  }

  // The owner saying what happened to a listing: sold, swapped, or rented.
  // The demo keeps it in memory, so the buttons show their result in demo mode.
  const stateMatch = path.match(/^products\/(\d+)\/state$/);
  if (stateMatch && options.method && options.method !== "GET") {
    const body = parseBody(options.body);
    const state = String(body.state || "active");
    let until = null;
    if (state === "rented") {
      const pad = (value) => String(value).padStart(2, "0");
      const named = String(body.until || body.rent_until || "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(named)) {
        until = named;
      } else {
        const end = new Date();
        end.setDate(end.getDate() + Math.max(1, Number(body.days) || 7));
        until = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(
          end.getDate()
        )}`;
      }
    }
    const target = PRODUCTS.find(
      (p) => String(p.productId) === String(stateMatch[1])
    );
    if (target) {
      target.listing_state = state;
      target.rent_until = until;
      target.available = state === "active" || state === "rented";
    }
    const saved = target || {
      id: Number(stateMatch[1]),
      listing_state: state,
      rent_until: until,
    };
    return jsonResponse({
      data: saved,
      payload: saved,
      product: saved,
      message: "تم",
    });
  }

  // A single product page: products/<id> returns one full product.
  const singleMatch = path.match(/^products\/(\d+)/);
  if (singleMatch) return singleProductResponse(singleMatch[1]);

  // Any other products endpoint: the main list is paginated, and endpoints
  // like products/my-products or users/products return the demo user's own.
  // Every list answer carries the array under data/payload/products/items,
  // so whichever key a page reads, it is there.
  if (path.includes("products")) {
    if (path !== "products") {
      const mine = PRODUCTS.filter((p) => MY_PRODUCT_IDS.includes(p.productId));
      return jsonResponse({
        data: mine,
        payload: mine,
        products: mine,
        items: mine,
        results: mine,
        meta: { last_page: 1 },
      });
    }
    if (options.method && options.method !== "GET") {
      const body = parseBody(options.body);
      const created = { productId: Date.now(), ...body };
      return jsonResponse({
        data: created,
        payload: created,
        product: created,
        message: "تمت الإضافة بنجاح",
      });
    }
    const page = Number(query.get("page") || 1);
    const categoryId = query.get("category") || query.get("category_id");
    const search = (query.get("search") || query.get("q") || query.get("title") || "").trim();
    let list = PRODUCTS;
    if (categoryId) list = list.filter((p) => String(p.category_id) === String(categoryId));
    if (query.get("user") || query.get("user_id") || query.get("owner"))
      list = list.filter((p) => MY_PRODUCT_IDS.includes(p.productId));
    if (search) list = list.filter((p) => (p.title + " " + p.desc).includes(search));
    // Sold and swapped listings are not offered anywhere public.
    list = list.filter(
      (p) => p.listing_state !== "sold" && p.listing_state !== "swapped"
    );
    const lastPage = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const start = (page - 1) * PAGE_SIZE;
    const pageItems = list.slice(start, start + PAGE_SIZE);
    return jsonResponse({
      data: pageItems,
      payload: pageItems,
      products: pageItems,
      items: pageItems,
      meta: { last_page: lastPage },
    });
  }

  if (path === "categories") return jsonResponse({ data: CATEGORIES });

  if (path === "offers") return jsonResponse(OFFERS);

  if (path === "users/login" || path === "users/register") {
    const body = parseBody(options.body);
    const name =
      body.name || (body.email ? String(body.email).split("@")[0] : "مستخدم");
    return jsonResponse({
      token: "dummy-token-" + Date.now(),
      user: {
        id: 1,
        name,
        email: body.email || "user@example.com",
        phone_number: body.phone_number || "01000000000",
      },
    });
  }

  // Profile updates and any other user endpoint: accept and echo the data
  // back as the payload, so profile editing works in the demo. The demo
  // user's products ride along too, so a profile page that reads its
  // products from the user object (data.products, data.data.products, ...)
  // finds them.
  if (path.startsWith("users/") || path === "users") {
    const body = parseBody(options.body);
    const mine = PRODUCTS.filter((p) => MY_PRODUCT_IDS.includes(p.productId));
    const user = {
      id: 1,
      name: "مستخدم تجريبي",
      email: "demo@chatbroker.com",
      phone_number: "01000000000",
      image: IMG_AVATAR,
      products: mine,
      items: mine,
      ...body,
    };
    return jsonResponse({
      payload: user,
      data: user,
      user,
      products: mine,
      items: mine,
      message: "تم التحديث بنجاح",
    });
  }

  // Unknown endpoint: pretend it worked with empty lists instead of
  // failing, so every page renders its empty state in the demo.
  return jsonResponse({
    success: true,
    message: "ok",
    data: [],
    payload: [],
    products: [],
    items: [],
    results: [],
  });
};

// The mock is the OFFLINE FALLBACK, not the backend. It only switches on when
// the Supabase environment variables are missing (a deploy with no .env), so
// the site still shows something. With them set, src/supabase/client.js is the
// backend and this file stays out of the way entirely.
const SUPABASE_URL = process.env.REACT_APP_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "";
const USING_MOCK = !(SUPABASE_URL && SUPABASE_KEY);

// A small badge, bottom-left, so the mode is obvious at a glance: if you can
// see it, every request is being answered by this file and nothing is saved.
const showDemoBadge = () => {
  const mount = () => {
    if (document.getElementById("chatbroker-demo-badge")) return;
    const badge = document.createElement("div");
    badge.id = "chatbroker-demo-badge";
    badge.textContent = "وضع تجريبي · بيانات وهمية";
    badge.title =
      "Offline demo mode: REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY are not set, so src/mock/server.js answers every API call and nothing is saved.";
    badge.style.cssText = [
      "position:fixed",
      "bottom:10px",
      "left:10px",
      "z-index:9999",
      "padding:4px 10px",
      "border-radius:999px",
      "background:rgba(8,50,75,0.85)",
      "color:#fff",
      "font-size:11px",
      "font-weight:600",
      "pointer-events:none",
      "direction:rtl",
      "box-shadow:0 2px 8px rgba(0,0,0,0.2)",
    ].join(";");
    document.body.appendChild(badge);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
};

if (USING_MOCK) {
  window.__chatBrokerMode = "demo";
  console.info(
    "%cChat Broker · OFFLINE DEMO MODE%c\nno Supabase env vars, so every API call is answered by src/mock/server.js and nothing is saved",
    "background:#cb955b;color:#08324b;padding:2px 6px;border-radius:4px;font-weight:bold",
    "color:#08324b"
  );

  const originalFetch = window.fetch.bind(window);

  window.fetch = (input, init = {}) => {
    const url = typeof input === "string" ? input : input.url;
    if (url && url.startsWith(backend)) {
      const endpoint = url.slice(backend.length).replace(/^\//, "");
      // Small delay so loading states behave like a real network call.
      return new Promise((resolve) =>
        setTimeout(() => resolve(handle(endpoint, init)), 300)
      );
    }
    return originalFetch(input, init);
  };

  showDemoBadge();
}
