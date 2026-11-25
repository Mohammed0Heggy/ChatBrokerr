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
const IMG_SHOPPING = require("../assets/prod4.png");
const IMG_HAIRCARE = require("../assets/slider1.png");
const IMG_PHONES = require("../assets/slider4.png");
const IMG_VILLA = require("../assets/villa.png");
const IMG_CAFE = require("../assets/villa2.png");
const IMG_VILLA_POOL = require("../assets/villa3.png");

const unsplash = (id) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=800&q=60`;
const IMG_CAR = unsplash("photo-1494976388531-d1058494cdd8");
const IMG_SOFA = unsplash("photo-1555041469-a586c61ea9bc");
const IMG_DRESS = unsplash("photo-1595777457583-95e059d581b8");
const IMG_BIKE = unsplash("photo-1485965120184-e220f721d03e");
const IMG_HEADPHONES = unsplash("photo-1505740420928-5e560c06d30e");
const IMG_LAPTOP = unsplash("photo-1496181133206-80ce9b88a853");
const IMG_WATCH = unsplash("photo-1523275335684-37898b6baf30");
const IMG_APARTMENT = unsplash("photo-1522708323590-d24dbb6b0267");
const IMG_BEACH = unsplash("photo-1507525428034-b723cf961d3e");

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

const PRODUCTS = [
  {
    productId: 1,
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
    title: "فستان سهرة للإيجار",
    desc: "فستان سهرة أحمر تصميم راقي، مقاس متوسط، استعمال مرة واحدة.",
    image: IMG_DRESS,
    city: "القاهرة/الزمالك",
    amount: 900,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.8,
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

const handle = (endpoint, options) => {
  const [path, queryString] = endpoint.split("?");
  const query = new URLSearchParams(queryString || "");

  if (path === "products") {
    const page = Number(query.get("page") || 1);
    const lastPage = Math.max(1, Math.ceil(PRODUCTS.length / PAGE_SIZE));
    const start = (page - 1) * PAGE_SIZE;
    return jsonResponse({
      data: PRODUCTS.slice(start, start + PAGE_SIZE),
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
  // back as the payload, so profile editing works in the demo.
  if (path.startsWith("users/") || path === "users") {
    const body = parseBody(options.body);
    return jsonResponse({
      payload: { id: 1, ...body },
      data: { id: 1, ...body },
      message: "تم التحديث بنجاح",
    });
  }

  // Unknown endpoint: pretend it worked with empty data instead of failing.
  return jsonResponse({ data: [], payload: null, message: "ok" });
};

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
