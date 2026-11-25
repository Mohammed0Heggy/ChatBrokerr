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

const img1 = require("../assets/prod3.png");
const img2 = require("../assets/prod4.png");
const img3 = require("../assets/villa.png");
const img4 = require("../assets/villa2.png");
const img5 = require("../assets/villa3.png");
const img6 = require("../assets/slider1.png");
const img7 = require("../assets/slider4.png");

const IMAGES = [img1, img2, img3, img4, img5, img6, img7];

const CATEGORIES = [
  { id: 1, title: "سيارات", image: img1 },
  { id: 2, title: "عقارات", image: img3 },
  { id: 3, title: "أجهزة إلكترونية", image: img2 },
  { id: 4, title: "أثاث", image: img4 },
  { id: 5, title: "ملابس", image: img5 },
  { id: 6, title: "رياضة", image: img6 },
  { id: 7, title: "كتب", image: img7 },
  { id: 8, title: "أدوات منزلية", image: img3 },
];

const PRODUCTS = [
  {
    productId: 1,
    title: "سيارة BMW للإيجار",
    desc: "أكثر السيارات رفاهية وفخامة وجودة، حالة ممتازة وتكييف شغال.",
    image: img1,
    city: "الدقهلية/المنصورة/أجا",
    amount: 500,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.5,
  },
  {
    productId: 2,
    title: "شقة مفروشة للإيجار",
    desc: "شقة 3 غرف في موقع ممتاز، مفروشة بالكامل وقريبة من الخدمات.",
    image: img3,
    city: "الدقهلية/المنصورة",
    amount: 3500,
    duration: 1,
    enum_durations: "شهر",
    total_rate: 4.8,
  },
  {
    productId: 3,
    title: "لابتوب HP للبيع",
    desc: "لابتوب استعمال خفيف، بطارية ممتازة ومواصفات عالية.",
    image: img2,
    city: "القاهرة/مدينة نصر",
    amount: 12000,
    duration: 0,
    enum_durations: "",
    total_rate: 4.2,
  },
  {
    productId: 4,
    title: "فيلا للإيجار اليومي",
    desc: "فيلا واسعة بحديقة، مناسبة للمناسبات والرحلات العائلية.",
    image: img4,
    city: "الإسكندرية",
    amount: 2000,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.9,
  },
  {
    productId: 5,
    title: "غرفة نوم كاملة",
    desc: "غرفة نوم خشب زان، حالة كالجديدة، السعر قابل للتفاوض.",
    image: img5,
    city: "الدقهلية/طلخا",
    amount: 8500,
    duration: 0,
    enum_durations: "",
    total_rate: 4.1,
  },
  {
    productId: 6,
    title: "دراجة هوائية",
    desc: "دراجة رياضية بحالة ممتازة، مناسبة للمشاوير اليومية.",
    image: img6,
    city: "الدقهلية/المنصورة",
    amount: 150,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.4,
  },
  {
    productId: 7,
    title: "كاميرا كانون للإيجار",
    desc: "كاميرا احترافية مع عدسات، مناسبة للتصوير والمناسبات.",
    image: img7,
    city: "القاهرة/التجمع",
    amount: 300,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.7,
  },
  {
    productId: 8,
    title: "شاليه بالساحل",
    desc: "شاليه يطل على البحر مباشرة، متاح للإيجار الصيفي.",
    image: img3,
    city: "الساحل الشمالي",
    amount: 1500,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.6,
  },
  {
    productId: 9,
    title: "مكتبة كتب مستعملة",
    desc: "مجموعة كتب متنوعة في حالة جيدة، بيع بالقطعة أو بالجملة.",
    image: img7,
    city: "الدقهلية/المنصورة",
    amount: 50,
    duration: 0,
    enum_durations: "",
    total_rate: 4.0,
  },
  {
    productId: 10,
    title: "بلايستيشن 5 للإيجار",
    desc: "بلايستيشن 5 مع يدين وأحدث الألعاب، إيجار يومي.",
    image: img2,
    city: "القاهرة/المعادي",
    amount: 250,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.9,
  },
  {
    productId: 11,
    title: "مولد كهرباء",
    desc: "مولد كهرباء قدرة 10 كيلو، مناسب للمحلات والورش.",
    image: img6,
    city: "الدقهلية/دكرنس",
    amount: 700,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.3,
  },
  {
    productId: 12,
    title: "فستان زفاف",
    desc: "فستان زفاف استعمال مرة واحدة، مقاس متوسط، تصميم راقي.",
    image: img5,
    city: "الإسكندرية/سموحة",
    amount: 4000,
    duration: 1,
    enum_durations: "يوم",
    total_rate: 4.8,
  },
];

const OFFERS = {
  most_offers: [
    { id: 1, title: "خصم على السيارات", discount: 20, image: img1 },
    { id: 2, title: "عروض العقارات", discount: 15, image: img3 },
    { id: 3, title: "تخفيضات الإلكترونيات", discount: 30, image: img2 },
    { id: 4, title: "عروض الصيف", discount: 25, image: img4 },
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
