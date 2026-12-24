// Product finder for the Chat Broker chatbot.
//
// The model is the engine. src/utils/llm.js sends it the shopper's message, the
// conversation so far, the marketplace's sections and a short list of the app's
// real products (id, title, category, city, price, a few words of description).
// The model talks back in its own words, introduces itself when asked, says
// what the site has, asks a useful question, and decides whether any products
// deserve a card. Every id it returns is checked against that list, so it can
// never invent a product, and a price it mentions has to be one that was on the
// list.
//
// Cards are optional. A conversational turn comes back with no picks at all and
// renders as plain text, which is a finished answer, not a reason to fall back
// to the rules. Only a model that is off, unreachable, too slow or unusable
// sends the turn to the rule-based dialogue below.
//
// Everything below the AI layer is the fallback: the rule-based retrieval and
// dialogue from v2, used when the model is off, unreachable, too slow, or
// answers with something unusable. The UI never goes silent.
//
// The catalog still comes from the app's own REST base (src/mock/server.js in
// the deployed demo, Supabase, or the real API later).

import { backend } from "../App";
import { askAssistant, llmEnabled, warmUp } from "./llm";

// ============================== text helpers ===============================

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

const toLatinDigits = (value) =>
  String(value).replace(/[٠-٩۰-۹]/g, (digit) => {
    const index = AR_DIGITS.indexOf(digit);
    return String(index >= 0 ? index : FA_DIGITS.indexOf(digit));
  });

// Lower-case, drop tashkeel, unify alef/ya/ta-marbuta, and keep only letters,
// digits, spaces and the "/" used in city names like "الدقهلية/المنصورة".
export const normalize = (value = "") =>
  toLatinDigits(value)
    .replace(/(\d),(?=\d{3})/g, "$1")
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s/]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

export const detectLanguage = (value = "") =>
  /[\u0600-\u06FF]/.test(String(value)) ? "ar" : "en";

// A chip is a label, not a language. "EGP 5,000" carries Latin letters, but the
// shopper is still talking Arabic, and switching to English there is how a
// budget tap came back as "Sorry, I didn't catch that". Only real words decide.
const NOT_A_WORD = /^(egp|le|usd|eur|sar|aed|gbp|k|m|m2|sqm)$/i;
const languageOf = (text, fallback = "ar") => {
  const raw = String(text || "");
  if (/[\u0600-\u06FF]/.test(raw)) return "ar";
  const spoken = raw
    .replace(/[\d.,\s]+/g, " ")
    .split(" ")
    .filter((word) => /[A-Za-z]/.test(word) && !NOT_A_WORD.test(word));
  return spoken.length ? "en" : fallback || "ar";
};

const WORD_NUMBERS = {
  واحد: 1,
  واحده: 1,
  اتنين: 2,
  اثنين: 2,
  تلات: 3,
  تلاته: 3,
  ثلاثه: 3,
  اربع: 4,
  اربعه: 4,
  خمس: 5,
  خمسه: 5,
  ست: 6,
  سته: 6,
  سبع: 7,
  سبعه: 7,
  تمان: 8,
  تمانيه: 8,
  تمن: 8,
  تمنيه: 8,
  تسع: 9,
  تسعه: 9,
  عشر: 10,
  عشره: 10,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const toNumber = (raw) => {
  if (raw == null) return null;
  if (/^\d/.test(raw)) {
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  }
  return WORD_NUMBERS[raw] ?? null;
};

// First pattern that matches wins; group 1 is the number, group 2 an optional
// multiplier ("ألف" / "k" / "thousand").
const pickNumber = (text, patterns) => {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = toNumber(match[1]);
    if (value == null) continue;
    const multiplier = /الف|k|thousand/.test(match[2] || "") ? 1000 : 1;
    return value * multiplier;
  }
  return null;
};

const NUMBER_WORDS =
  "واحد|واحده|اتنين|اثنين|تلات|تلاته|ثلاثه|اربع|اربععه|خمس|خمسه|ست|سته|سبع|سبعه|تمان|تمانيه|تسع|تسعه|عشر|عشره|one|two|three|four|five|six|seven|eight|nine|ten";

const ROOM_WORDS = "غرف|غرفه|غرفتين|اوض|اوضه|اوضتين|rooms?|bedrooms?";

const SIZE_WORDS = "متر|م2|م مربع|متر مربع|m2|sqm|square";

export const extractRooms = (text = "") => {
  const value = normalize(text);
  const direct = pickNumber(value, [
    new RegExp(`(\\d+)\\s*(?:${ROOM_WORDS})`),
    new RegExp(`(?:${ROOM_WORDS})\\s*(?:عدد)?\\s*(\\d+)`),
    new RegExp(`(${NUMBER_WORDS})\\s*(?:${ROOM_WORDS})`),
  ]);
  if (direct != null) return direct;
  if (/غرفتين|اوضتين|two rooms|2 rooms/.test(value)) return 2;
  return null;
};

export const extractSize = (text = "") => {
  const value = normalize(text);
  return pickNumber(value, [
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:${SIZE_WORDS})`),
    new RegExp(`(${NUMBER_WORDS})\\s*(?:${SIZE_WORDS})`),
  ]);
};

export const extractBudget = (text = "") => {
  const value = normalize(text);
  const hinted = pickNumber(value, [
    /(?:ميزانيه|ميزانيتي|بحد اقصي|حد اقصي|اقل من|لحد|لحدود|في حدود|حوالي|تحت|معايا|max|maximum|budget|under|less than|around|up to)\D{0,14}(\d+(?:\.\d+)?)\s*(الف|k|thousand)?/,
    // "بـ3000" / "ب 3000": the way a price is usually said in Arabic.
    /(?:^|\s)ب\s*(\d{3,})\s*(?:جنيه|جنيها|ج م|egp|le|pound)?(?=\s|$)/,
  ]);
  if (hinted != null) return hinted;
  const thousands = pickNumber(value, [
    /(\d+(?:\.\d+)?)\s*(الف|k|thousand)/,
  ]);
  if (thousands != null) return thousands;
  return pickNumber(value, [
    // "EGP 5,000" / "جنيه 5000": the currency said before the number, which is
    // exactly how the budget chips are written.
    /(?:egp|جنيه|ج م|le\b|usd|eur|sar|aed|gbp)\s*(\d[\d.,]*)\s*(الف|k|thousand)?/,
    // Any currency, not only the pound: "100 دولار" is a budget too, and the
    // caller converts it. The currency word is what says which one it is.
    /(\d[\d.,]*)\s*(?:جنيه|جنيها|ج م|egp|le\b|pound|دولار|usd|dollar|يورو|eur|euro|ريال|sar|riyal|درهم|aed|dirham)/,
  ]);
};

// A bare number is how most people answer "ميزانيتك كام؟": they type 5000, or
// 5 الف, or ٥٠٠٠, with no currency word and no keyword around it. extractBudget
// needs one of those, so the answer used to fall through as "not understood"
// and the bot asked the same question again. This reads the number on its own,
// but only when the bot is the one asking for the budget.
export const bareNumber = (text = "") => {
  const value = normalize(text);
  const match = value.match(/^(\d+(?:\.\d+)?)\s*(الف|k|thousand)?$/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return match[2] ? amount * 1000 : amount;
};

// The currencies his shoppers actually quote. The word in the message decides
// which one it is; a bare number is EGP, which is what everybody here says.
const CURRENCY_PATTERNS = [
  ["GBP", /جنيه استرليني|استرليني|gbp|sterling|£|pound sterling/],
  ["USD", /دولار|usd|dollar|\$/],
  ["EUR", /يورو|euro|eur|€/],
  ["SAR", /ريال|sar|riyal/],
  ["AED", /درهم|aed|dirham/],
  ["EGP", /جنيه|ج م|egp|le\b|egyptian pound/],
];

export const currencyIn = (text = "") => {
  const hay = `${toLatinDigits(String(text || "")).toLowerCase()} ${normalize(
    text
  )}`;
  const hit = CURRENCY_PATTERNS.find(([, pattern]) => pattern.test(hay));
  return hit ? hit[0] : "";
};

// The amount the shopper said and the currency they said it in. Turning that
// into EGP happens in rateFor below, never in the model.
export const extractMoney = (text = "") => {
  const amount = extractBudget(text);
  if (amount == null) return null;
  return { amount, currency: currencyIn(text) || "EGP" };
};

// Live EGP rates, cached for the session. A rate is never invented: when every
// lookup fails the bot asks for the figure in EGP instead of guessing one.
const RATE_TTL_MS = 6 * 60 * 60 * 1000;
const rateCache = new Map();

const RATE_SOURCES = [
  {
    url: (code) => `https://open.er-api.com/v6/latest/${code}`,
    read: (payload) => Number(((payload && payload.rates) || {}).EGP),
  },
  {
    // Free, no key, browser-friendly, and it carries EGP (frankfurter, which
    // only tracks the currencies the ECB publishes, does not).
    url: (code) =>
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${code.toLowerCase()}.json`,
    read: (payload, code) =>
      Number(((payload && payload[code.toLowerCase()]) || {}).egp),
  },
];

const rateFor = async (code) => {
  const currency = String(code || "").toUpperCase();
  if (!currency || currency === "EGP") return 1;
  const cached = rateCache.get(currency);
  if (cached && Date.now() - cached.at < RATE_TTL_MS) return cached.rate;
  for (const source of RATE_SOURCES) {
    try {
      const res = await fetch(source.url(currency));
      if (!res.ok) continue;
      const rate = source.read(await res.json(), currency);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      rateCache.set(currency, { rate, at: Date.now() });
      return rate;
    } catch (err) {
      // Offline, blocked, or a bad payload is not a rate: try the next source.
    }
  }
  return null;
};

// ============================ types and places =============================

// Each entry maps everyday words (Arabic and English) to the category title
// used by the app, so a renamed/reordered category id in the real API does not
// break the mapping. "slots" are the questions worth asking for that type.
const TYPE_MAP = [
  {
    key: "realestate",
    titleHints: ["عقار", "عقارات", "real estate", "property"],
    words: [
      "شقه", "شقق", "فيلا", "فلل", "منزل", "منازل", "بيت", "بيوت", "عقار",
      "عقارات", "شاليه", "شاليهات", "استوديو", "سكن", "سكني", "ايجار سكن",
      "apartment", "apartments", "flat", "villa", "house", "home", "chalet",
      "studio", "real estate", "property",
    ],
  },
  {
    key: "cars",
    titleHints: ["سيار", "cars", "vehicle"],
    words: [
      "عربيه", "عربيات", "سياره", "سيارات", "موتوسيكل", "دراجه بخاريه", "اوتوبيس",
      "car", "cars", "vehicle", "bmw", "sedan", "suv",
    ],
  },
  {
    key: "electronics",
    titleHints: ["الكترون", "electron"],
    words: [
      "موبايل", "تليفون", "هاتف", "لابتوب", "لاب توب", "كمبيوتر", "سماعه", "سماعات",
      "كاميرا", "شاشه", "تابلت", "الكترونيات", "اجهزه", "phone", "mobile", "laptop",
      "computer", "headphone", "headphones", "camera", "monitor", "tablet",
      "electronics",
    ],
  },
  {
    key: "home",
    titleHints: ["منزلي", "home appliance", "kitchen"],
    words: [
      "حله", "حلل", "مطبخ", "خلاط", "فرن", "ماكينه قهوه", "قهوه", "ادوات منزليه",
      "طقم حلل", "pot", "pots", "pan", "kitchen", "blender", "oven", "coffee maker",
    ],
  },
  {
    key: "furniture",
    titleHints: ["اثاث", "furniture"],
    words: [
      "كنبه", "كنب", "ركنه", "كرسي", "كراسي", "سفره", "ترابيزه", "سرير", "اثاث",
      "صالون", "sofa", "couch", "chair", "table", "bed", "furniture",
    ],
  },
  {
    key: "clothes",
    titleHints: ["ملابس", "fashion", "clothing"],
    words: [
      "ملابس", "تيشيرت", "جينز", "جاكيت", "حذاء", "فستان", "قميص", "بنطلون",
      "clothes", "clothing", "t shirt", "tshirt", "shirt", "jeans", "jacket",
      "dress", "shoes",
    ],
  },
  {
    key: "beauty",
    titleHints: ["عنايه", "beauty", "care"],
    words: [
      "عطر", "عطور", "مكياج", "عنايه", "كريم", "شامبو", "باليت", "بشره",
      "perfume", "makeup", "cream", "shampoo", "skincare", "beauty",
    ],
  },
  {
    key: "sports",
    titleHints: ["رياض", "sport"],
    words: [
      "رياضه", "دراجه", "عجله", "اثقال", "باربل", "كره", "جيم", "sport", "sports",
      "bike", "bicycle", "gym", "football", "basketball", "dumbbell",
    ],
  },
];

// Longest words first so "ماكينه قهوه" wins over "قهوه" and "لابتوب" over "توب".
const TYPE_WORDS = TYPE_MAP.flatMap((entry) =>
  entry.words.map((word) => ({ key: entry.key, word }))
).sort((a, b) => b.word.length - a.word.length);

// "deal" comes first: buy, rent or swap is the one thing the bot has to know
// before it can pick anything, so it is asked before area and budget.
const SLOTS = {
  realestate: ["deal", "type", "location", "size", "rooms", "budget"],
  default: ["deal", "type", "location", "budget"],
};

// The bot only asks a question the catalog can answer. If no product of the
// type carries a room count or a size, asking for one would only produce a
// "nothing matches" answer, so that question is skipped until the data exists
// (the Supabase schema has rooms and size_m2 columns for exactly this).
const catalogKnows = (catalog, categoryKey, field) => {
  if (!catalog) return false;
  const ofType = catalog.products.filter(
    (product) => !categoryKey || product._categoryKey === categoryKey
  );
  if (!ofType.length) return false;
  const known = ofType.filter((product) => product[field] != null);
  // One listing with a room count does not make the catalog able to answer
  // "how many rooms?"; filtering on it would just hide the rest.
  return known.length * 2 >= ofType.length;
};

export const slotsFor = (categoryKey, catalog) => {
  const slots = SLOTS[categoryKey] || SLOTS.default;
  if (!catalog) return slots;
  return slots.filter((slot) => {
    if (slot === "size") return catalogKnows(catalog, categoryKey, "_size");
    if (slot === "rooms") return catalogKnows(catalog, categoryKey, "_rooms");
    return true;
  });
};

export const extractType = (text = "") => {
  const value = normalize(text);
  const hit = TYPE_WORDS.find(({ word }) => value.includes(word));
  return hit ? { key: hit.key, word: hit.word } : null;
};

const citiesFrom = (products) => {
  const byNormalized = new Map();
  products.forEach((product) => {
    String(product.city || "")
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => {
        const norm = normalize(part);
        if (norm && !byNormalized.has(norm)) {
          byNormalized.set(norm, { norm, label: part });
        }
      });
  });
  return [...byNormalized.values()].sort((a, b) => b.norm.length - a.norm.length);
};

// English place names the fixtures store in Arabic, so "apartment in Cairo"
// lands on the Cairo products.
const LOCATION_ALIASES = {
  cairo: "القاهرة",
  giza: "الجيزة",
  alexandria: "الإسكندرية",
  alex: "الإسكندرية",
  mansoura: "المنصورة",
  mansura: "المنصورة",
  talkha: "طلخا",
  sahel: "الساحل الشمالي",
  "north coast": "الساحل الشمالي",
  "6 october": "6 أكتوبر",
  "6th october": "6 أكتوبر",
  "6th of october": "6 أكتوبر",
  "sheikh zayed": "الشيخ زايد",
  "nasr city": "مدينة نصر",
  maadi: "المعادي",
  "new cairo": "التجمع",
  tagamoa: "التجمع",
  zamalek: "الزمالك",
  heliopolis: "مصر الجديدة",
  smouha: "سموحة",
  "sidi gaber": "سيدي جابر",
  downtown: "وسط البلد",
  raml: "محطة الرمل",
  faisal: "فيصل",
};

// A listing's city is written "المحافظة/المدينة" ("القاهرة/مدينة نصر"), and a
// shopper often names only the district ("مصر الجديدة"). This map is what keeps
// "the closest ones" inside his governorate: a flat in الغربية is never a near
// miss for مصر الجديدة.
const PLACE_GOVERNORATE = {
  "مدينه نصر": "القاهرة",
  "مصر الجديده": "القاهرة",
  المعادي: "القاهرة",
  التجمع: "القاهرة",
  "القاهره الجديده": "القاهرة",
  "وسط البلد": "القاهرة",
  الزمالك: "القاهرة",
  شبرا: "القاهرة",
  حلوان: "القاهرة",
  المقطم: "القاهرة",
  الرحاب: "القاهرة",
  الشروق: "القاهرة",
  بدر: "القاهرة",
  "عين شمس": "القاهرة",
  "حدايق القبه": "القاهرة",
  "مدينه السلام": "القاهرة",
  "شبرا الخيمه": "القليوبيه",
  الدقي: "الجيزه",
  المهندسين: "الجيزه",
  العجوزه: "الجيزه",
  الهرم: "الجيزه",
  فيصل: "الجيزه",
  امبابه: "الجيزه",
  "الشيخ زايد": "الجيزه",
  "6 اكتوبر": "الجيزه",
  "حدايق الاهرام": "الجيزه",
  سموحه: "الاسكندريه",
  "سيدي جابر": "الاسكندريه",
  العجمي: "الاسكندريه",
  "محطه الرمل": "الاسكندريه",
  الرمل: "الاسكندريه",
  المندره: "الاسكندريه",
  "سيدي بشر": "الاسكندريه",
  كليوباترا: "الاسكندريه",
  المنتزه: "الاسكندريه",
  العصافره: "الاسكندريه",
  المنصوره: "الدقهليه",
  طلخا: "الدقهليه",
  "ميت غمر": "الدقهليه",
  دكرنس: "الدقهليه",
  بلقاس: "الدقهليه",
  شربين: "الدقهليه",
  المنزله: "الدقهليه",
  طنطا: "الغربيه",
  المحله: "الغربيه",
  "المحله الكبري": "الغربيه",
  "كفر الزيات": "الغربيه",
  زفتي: "الغربيه",
  السنطه: "الغربيه",
  بسيون: "الغربيه",
  الزقازيق: "الشرقيه",
  "العاشر من رمضان": "الشرقيه",
  بلبيس: "الشرقيه",
  "ابو حماد": "الشرقيه",
  "منيا القمح": "الشرقيه",
  فاقوس: "الشرقيه",
  بنها: "القليوبيه",
  القناطر: "القليوبيه",
  "القناطر الخيريه": "القليوبيه",
  العبور: "القليوبيه",
  قليوب: "القليوبيه",
  الخانكه: "القليوبيه",
  الفيوم: "الفيوم",
  سنورس: "الفيوم",
  اطلسا: "الفيوم",
  طاميه: "الفيوم",
  "الساحل الشمالي": "مطروح",
  "مرسي مطروح": "مطروح",
  العلمين: "مطروح",
  الضبعه: "مطروح",
  الغردقه: "البحر الاحمر",
  سفاجا: "البحر الاحمر",
  "شرم الشيخ": "جنوب سيناء",
  بورسعيد: "بورسعيد",
  السويس: "السويس",
  الاسماعيليه: "الاسماعيليه",
  دمياط: "دمياط",
  "شبين الكوم": "المنوفيه",
  منوف: "المنوفيه",
  قويسنا: "المنوفيه",
  "كفر الشيخ": "كفر الشيخ",
  "بني سويف": "بني سويف",
  المنيا: "المنيا",
  اسيوط: "اسيوط",
  سوهاج: "سوهاج",
  قنا: "قنا",
  الاقصر: "الاقصر",
  اسوان: "اسوان",
};

// The governorate a place belongs to, or "" when it is not one we know.
const governorateFor = (place) => {
  const norm = normalize(place);
  if (!norm) return "";
  if (PLACE_GOVERNORATE[norm]) return PLACE_GOVERNORATE[norm];
  const key = Object.keys(PLACE_GOVERNORATE)
    .sort((a, b) => b.length - a.length)
    .find((item) => norm.includes(item));
  return key ? PLACE_GOVERNORATE[key] : "";
};

// The governorate written on the listing itself: the part before the "/", read
// through the same map so "الساحل الشمالي" and "مطروح" are one place.
const governorateOf = (product) => {
  const city = String((product && product.city) || "");
  const head = city.split("/")[0];
  return governorateFor(head) || normalize(head);
};

export const extractLocation = (text, cities) => {
  const value = normalize(text);
  const hit = cities.find((city) => value.includes(city.norm));
  if (hit) return hit;

  const alias = Object.keys(LOCATION_ALIASES)
    .sort((a, b) => b.length - a.length)
    .find((key) => value.includes(key));
  if (!alias) return null;

  const target = normalize(LOCATION_ALIASES[alias]);
  const city = cities.find(
    (item) => item.norm.includes(target) || target.includes(item.norm)
  );
  return city || { norm: target, label: LOCATION_ALIASES[alias] };
};

// ================================ catalog ==================================

const listFrom = (payload) =>
  payload?.data || payload?.payload || payload?.products || payload?.items || [];

const fetchJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
};

const categoryKeyFor = (category) => {
  const title = normalize(category?.title || "");
  const hit = TYPE_MAP.find((entry) =>
    entry.titleHints.some((hint) => title.includes(normalize(hint)))
  );
  return hit ? hit.key : "";
};

// The seeded catalog holds thousands of products and the list endpoint pages
// six at a time, so downloading every page would be hundreds of requests for
// data the chatbot never looks at. It only needs a bounded slice to filter
// against, so the first pages are read up to CATALOG_LIMIT products; the rest
// of the catalog stays reachable page by page through the same endpoint (see
// loadCatalogPage).
const CATALOG_LIMIT = 300;
const CATALOG_MAX_PAGES = 50;

let catalogPromise = null;

// One page of the product list, for a caller that needs a later page on demand.
export const loadCatalogPage = async (page = 1) => {
  const payload = await fetchJson(`${backend}/products?page=${page}`);
  return {
    items: listFrom(payload),
    lastPage: Number(payload?.meta?.last_page || 1),
  };
};

// Fetches the first CATALOG_LIMIT products once, then keeps them in memory for
// the rest of the session.
export const loadCatalog = () => {
  if (catalogPromise) return catalogPromise;

  catalogPromise = (async () => {
    const first = await loadCatalogPage(1);
    const items = [...first.items];
    const lastPage = first.lastPage;

    const perPage = Math.max(first.items.length, 1);
    const pagesNeeded = Math.min(
      lastPage,
      CATALOG_MAX_PAGES,
      Math.ceil(CATALOG_LIMIT / perPage)
    );

    if (pagesNeeded > 1) {
      const rest = await Promise.all(
        Array.from({ length: pagesNeeded - 1 }, (_, index) => index + 2).map((page) =>
          fetchJson(`${backend}/products?page=${page}`)
            .then(listFrom)
            .catch(() => [])
        )
      );
      rest.forEach((batch) => items.push(...batch));
    }

    const seen = new Set();
    const unique = items.slice(0, CATALOG_LIMIT).filter((product) => {
      const key = product.productId ?? product.id ?? product.title;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    let categories = [];
    try {
      const payload = await fetchJson(`${backend}/categories`);
      categories = listFrom(payload);
    } catch (err) {
      categories = [];
    }

    const keyById = {};
    categories.forEach((category) => {
      keyById[String(category.id)] = categoryKeyFor(category);
    });

    const products = unique.map((product) => {
      const text = normalize(`${product.title || ""} ${product.desc || ""}`);
      const categoryKey =
        keyById[String(product.category_id)] ||
        (extractType(product.title)?.key ?? "");
      return {
        ...product,
        _text: text,
        _categoryKey: categoryKey,
        // A database row can carry the numbers directly; the description is
        // the fallback for catalogs that only have free text.
        _rooms:
          Number(product.rooms) > 0 ? Number(product.rooms) : extractRooms(text),
        _size:
          Number(product.size_m2) > 0
            ? Number(product.size_m2)
            : extractSize(text),
        _city: normalize(product.city || ""),
      };
    });

    // Load the model while the shopper is still reading the greeting.
    warmUp();

    return {
      products,
      categories,
      cities: citiesFrom(unique),
    };
  })().catch((err) => {
    catalogPromise = null;
    throw err;
  });

  return catalogPromise;
};

// ============================== the session ================================

export const createSession = () => ({
  lang: "ar",
  criteria: {
    categoryKey: null,
    typeWord: "",
    location: "",
    locationLabel: "",
    // The governorate the place belongs to, so "closest" never leaves it.
    locationGov: "",
    size: null,
    rooms: null,
    budget: null,
    deal: null,
  },
  skipped: {},
  asked: {},
  matched: null,
  // "matches" (real matches), "alternatives" (near misses) or "other"
  // (other categories, when nothing of the asked type exists).
  mode: "matches",
  // The offer the last reply made, waiting for a yes.
  pending: null,
  alternatives: [],
  other: [],
  shown: 0,
  // The model's own picks that are not on screen yet: [{ product, reason }].
  // The "more" chip pages through these without asking the model again.
  picks: [],
  // Short transcript for the model: [{ role: "user"|"bot", text }].
  history: [],
});

const isRestart = (value) =>
  /^(ابدا من جديد|ابدا من الاول|من الاول|جديد|restart|start over|reset|start again)$/.test(
    value
  );

const isMore = (value) =>
  /^(كمان|تاني|اكتر|اكثر|شوف كمان|وريني كمان|نتايج اكتر|نتايج اكثر|more|next|show more|more results)$/.test(
    value
  );

const isSkip = (value) =>
  /^(مش مهم|مهمش|مش مهمه|اي حاجه|اي حاجة|مفيش|معرفش|مش عارف|skip|any|anywhere|anything|no preference|dont care|doesn t matter|doesnt matter|whatever)$/.test(
    value
  );

const isThanks = (value) =>
  /^(شكرا|شكرا جدا|شكرا ليك|تسلم|تسلمي|thanks|thank you|thx|ty)$/.test(value);

// Small talk the offline path still has to answer properly: with the model off
// or unreachable, "who are you" must not come back as "what are you looking
// for?". These are only the safety net; the model answers these turns itself
// whenever it is available.
const isIdentity = (value) =>
  /^(انت مين|مين انت|انتي مين|مين حضرتك|انت ايه|بتعمل ايه|انت مين يا|who are you|what are you|what do you do|who is this)$/.test(
    value
  );

const isWhatWeHave = (value) =>
  /^(عندكم ايه|عندكوا ايه|عندكم ايش|ايه عندكم|الموقع فيه ايه|فيه ايه|what do you have|what have you got|what do you sell|what is on the site)$/.test(
    value
  );

// ================================ ranking ==================================
// The matcher stays deterministic. Every product is checked against the
// criteria the user actually gave, one by one, and the list is ordered by how
// many of those criteria a product meets. A product from another category is
// never offered as a match, and a result only claims the criteria it met.

const priceOf = (product) => {
  const value = Number(product.amount ?? product.price);
  return Number.isFinite(value) ? value : 0;
};

const isRental = (product) => Number(product.duration) > 0;

// How a listing is offered: buy, rent or swap. The products.deal column wins
// when the API sends it; a catalog that only knows a rental duration is read
// the old way, so the mock server keeps working.
const DEAL_KEYS = ["buy", "rent", "swap"];

const DEAL_WORD = {
  buy: {
    ar: "للبيع",
    en: "to buy",
    note: { ar: "متاح للبيع", en: "available to buy" },
  },
  rent: {
    ar: "للإيجار",
    en: "to rent",
    note: { ar: "متاح للإيجار", en: "available to rent" },
  },
  swap: {
    ar: "للاستبدال",
    en: "to swap",
    note: { ar: "متاح للاستبدال", en: "available to swap" },
  },
};

// فعل التعامل في السؤال، وصيغته مع الضمير في التعريف بالمساعد.
const DEAL_VERB = {
  buy: { ar: "تشتري", en: "buy" },
  rent: { ar: "تأجر", en: "rent" },
  swap: { ar: "تستبدل", en: "swap" },
};

const DEAL_VERB_IT = {
  buy: { ar: "تشتريها", en: "buy it" },
  rent: { ar: "تأجرها", en: "rent it" },
  swap: { ar: "تستبدلها", en: "swap it" },
};

// "أ و ب و ج" بالعربي، و"a, b and c" أو "a or b" بالإنجليزي.
const listOf = (items, lang, kind = "and") => {
  const list = (items || []).filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  if (lang === "ar") return list.join(kind === "or" ? " أو " : " و");
  const joiner = kind === "or" ? "or" : "and";
  return `${list.slice(0, -1).join(", ")} ${joiner} ${list[list.length - 1]}`;
};

const dealOf = (product) => {
  const value = String((product && product.deal) || "").toLowerCase();
  if (DEAL_KEYS.includes(value)) return value;
  return isRental(product) ? "rent" : "buy";
};

// The criteria the user actually set, in the order the bot asks for them.
export const activeCriteria = (criteria) => {
  const keys = [];
  if (criteria.categoryKey || criteria.typeWord) keys.push("type");
  if (criteria.location) keys.push("location");
  if (criteria.size != null) keys.push("size");
  if (criteria.rooms != null) keys.push("rooms");
  if (criteria.budget != null) keys.push("budget");
  if (criteria.deal) keys.push("deal");
  return keys;
};

const CRITERION_LABEL = {
  type: { ar: "النوع", en: "type" },
  location: { ar: "المنطقة", en: "area" },
  size: { ar: "المساحة", en: "size" },
  rooms: { ar: "عدد الغرف", en: "rooms" },
  budget: { ar: "الميزانية", en: "budget" },
  deal: { ar: "بيع/إيجار/استبدال", en: "buy, rent or swap" },
};

const criterionLabel = (key, lang) => CRITERION_LABEL[key][lang];

const locationMatches = (product, criteria) => {
  if (!criteria.location) return true;
  if (product._city.includes(criteria.location)) return true;
  return criteria.location
    .split(" ")
    .filter((token) => token.length > 2)
    .some((token) => product._city.includes(token));
};

// Same governorate as the place he named, whatever the district. This is the
// outer limit for "the closest ones": a flat in الغربية is never a near miss for
// مصر الجديدة.
const sameGovernorate = (product, criteria) => {
  if (!criteria || !criteria.locationGov) return false;
  const gov = governorateOf(product);
  if (!gov) return false;
  const wanted = normalize(criteria.locationGov);
  return gov === wanted || gov.includes(wanted) || wanted.includes(gov);
};

// met: the criterion is satisfied. close: not satisfied but near enough to be
// worth showing as an alternative (one room off, price a little over budget).
const evaluateProduct = (product, criteria) => {
  const met = {};
  const close = {};
  const checked = [];
  const reasons = { ar: [], en: [] };
  const note = (ar, en) => {
    reasons.ar.push(ar);
    reasons.en.push(en);
  };

  // Type: the hard gate. A different category is never a match.
  if (criteria.categoryKey || criteria.typeWord) {
    checked.push("type");
    met.type = criteria.categoryKey
      ? product._categoryKey === criteria.categoryKey
      : product._text.includes(criteria.typeWord);
    if (met.type) {
      const label = criteria.typeLabel || criteria.typeWord;
      if (label) {
        note(
          criteria.categoryKey ? `من قسم ${label}` : `فيه ${label}`,
          criteria.categoryKey ? `from ${label}` : `matches "${label}"`
        );
      }
    }
  }

  // Location
  if (criteria.location) {
    checked.push("location");
    met.location = locationMatches(product, criteria);
    if (met.location) note(`في ${product.city}`, `in ${product.city}`);
  }

  // Rooms
  if (criteria.rooms != null) {
    checked.push("rooms");
    if (product._rooms == null) {
      met.rooms = false;
    } else if (product._rooms === criteria.rooms) {
      met.rooms = true;
      note(`${product._rooms} غرف زي ما طلبت`, `${product._rooms} rooms as asked`);
    } else {
      met.rooms = false;
      close.rooms = Math.abs(product._rooms - criteria.rooms) === 1;
    }
  }

  // Size
  if (criteria.size != null) {
    checked.push("size");
    if (product._size == null) {
      met.size = false;
    } else {
      const diff = Math.abs(product._size - criteria.size) / criteria.size;
      if (diff <= 0.15) {
        met.size = true;
        note(`${product._size} متر`, `${product._size} m²`);
      } else {
        met.size = false;
        close.size = diff <= 0.4;
      }
    }
  }

  // Budget. A swap is an exchange: the number on the listing is what the item
  // is worth, not what the shopper pays, so a budget neither qualifies it nor
  // rules it out. It counts as met and the card makes no price claim about it.
  if (criteria.budget != null) {
    checked.push("budget");
    const price = priceOf(product);
    if (dealOf(product) === "swap") {
      met.budget = true;
    } else if (price && price <= criteria.budget) {
      met.budget = true;
      const save = criteria.budget - price;
      if (save > 0) {
        note(
          `أقل من ميزانيتك بـ ${formatNumber(save)} جنيه`,
          `${formatNumber(save)} EGP under your budget`
        );
      } else {
        note("على قد ميزانيتك بالظبط", "right at your budget");
      }
    } else {
      met.budget = false;
      close.budget = Boolean(price) && price <= criteria.budget * 1.1;
    }
  }

  // Buy, rent or swap: the shopper's own answer, and a hard gate like the type.
  // A rental is not a swap, and a swap is not a sale.
  if (criteria.deal) {
    checked.push("deal");
    met.deal = dealOf(product) === criteria.deal;
    if (met.deal) {
      note(DEAL_WORD[criteria.deal].note.ar, DEAL_WORD[criteria.deal].note.en);
    }
  }

  const missed = checked.filter((key) => !met[key]);
  return {
    product,
    met,
    missed,
    close,
    // No type asked at all means every product passes the type gate.
    typeOk: checked.includes("type") ? Boolean(met.type) : true,
    // Same for buy/rent/swap: a listing offered a different way is never a
    // near miss, so it is never offered as "the closest thing" either.
    dealOk: checked.includes("deal") ? Boolean(met.deal) : true,
    metCount: checked.filter((key) => met[key]).length,
    closeCount: missed.filter((key) => close[key]).length,
    total: checked.length,
    reasons,
  };
};

// Most criteria met first, then the closest misses, then the better rated
// product, then the cheaper one. Every step is something the user can see.
const byFit = (a, b) =>
  b.metCount - a.metCount ||
  b.closeCount - a.closeCount ||
  (Number(b.product.total_rate) || 0) - (Number(a.product.total_rate) || 0) ||
  priceOf(a.product) - priceOf(b.product);

// exact: meets every criterion the user gave. alternatives: same category,
// ranked by how much of the request they meet. other: everything, for the
// "we have nothing of that type" case.
export const rankProducts = (criteria, catalog) => {
  const evaluated = catalog.products.map((product) =>
    evaluateProduct(product, criteria)
  );
  const sameType = evaluated.filter((entry) => entry.typeOk && entry.dealOk);
  return {
    exact: sameType
      .filter((entry) => entry.metCount === entry.total)
      .sort(byFit),
    alternatives: sameType
      .filter((entry) => entry.metCount < entry.total)
      .sort(byFit),
    other: [...evaluated].sort(byFit),
  };
};

// ================================ messages =================================

const TEXT = {
  greeting: {
    ar: "أهلًا! أنا مساعد Chat Broker الشخصي بتاعك. عندنا حاجات {deals}، وأنا أقولك عندنا إيه وأرشحلك اللي يناسبك. تحب نبدأ بإيه؟",
    en: "Hi! I'm your personal Chat Broker assistant. Here you can {deals} things, and I can tell you what we have and suggest what fits you. Where do we start?",
  },
  whoAmI: {
    ar: "أنا مساعد Chat Broker الشخصي بتاعك. بساعدك تلاقي حاجة {deals}، وأقولك عندنا إيه، وأرشحلك اللي يناسبك. تحب نبدأ بإيه؟",
    en: "I'm your personal Chat Broker assistant. I help you {deals}, tell you what we have, and suggest what fits you. Where do we start?",
  },
  whatWeHave: {
    ar: "عندنا أقسام زي {sections}. تحب تدور على حاجة معينة؟",
    en: "We have sections like {sections}. Is there something specific you're after?",
  },
  askType: {
    ar: "بتدور على إيه؟ (مثلًا شقة، عربية، موبايل، أثاث)",
    en: "What are you looking for? (for example an apartment, a car, a phone, furniture)",
  },
  askDeal: {
    ar: "تحب {deals}؟",
    en: "Do you want to {deals}?",
  },
  askDealOne: {
    ar: "عندنا {deal} بس — تحب أدورلك؟",
    en: "We only have {deal} — shall I look?",
  },
  askLocation: {
    ar: "تحب تدور في أنهي منطقة؟",
    en: "Which area should I look in?",
  },
  askSize: {
    ar: "المساحة تكون حوالي كام متر؟",
    en: "Roughly how many square meters?",
  },
  askRooms: {
    ar: "وعايز كام غرفة؟",
    en: "How many rooms do you need?",
  },
  askBudget: {
    ar: "والميزانية في حدود كام جنيه؟",
    en: "And roughly what budget, in EGP?",
  },
  noIdea: {
    ar: "معلش، مش فاهم قصدك بالظبط. ممكن تقولها بطريقة تانية؟",
    en: "Sorry, I didn't quite get that. Can you say it another way?",
  },
  overChip: {
    ar: "وريني الأعلى",
    en: "Show me the higher ones",
  },
  overAccepted: {
    ar: "تمام، لسه في {location} ورفعت الميزانية لـ {budget} جنيه:",
    en: "Okay, staying in {location} and raising the budget to {budget} EGP:",
  },
  overRejected: {
    ar: "تمام، مش هطلع فوق ميزانية {budget} جنيه. تحب أوسّع البحث على مناطق تانية؟",
    en: "Okay, I'll stay within {budget} EGP. Shall I search other areas?",
  },
  found: {
    ar: "لقيت {n} منتجات مناسبة للي طلبته:",
    en: "I found {n} products that fit what you asked for:",
  },
  foundOne: {
    ar: "لقيت منتج مناسب للي طلبته:",
    en: "I found one product that fits what you asked for:",
  },
  nearest: {
    ar: "مفيش حاجة مظبوطة، دي أقرب {n} اختيارات:",
    en: "Nothing exact, here are the {n} closest:",
  },
  partial: {
    ar: "دي {n} اختيارات قريبة من طلبك، وأول واحد هو الأنسب:",
    en: "Here are {n} options close to what you asked, the first is the best fit:",
  },
  more: {
    ar: "دي اختيارات تانية:",
    en: "Here are some more:",
  },
  noMore: {
    ar: "خلصت كل اللي عندي في الاتجاه ده. تحب نغيّر الميزانية ولا المنطقة؟",
    en: "That's everything I have in that direction. Shall we change the budget or the area?",
  },
  nothing: {
    ar: "مفيش حاجة مناسبة دلوقتي. تحب نغيّر النوع ولا المنطقة؟",
    en: "I can't find anything suitable right now. Shall we change the type or the area?",
  },
  noMatch: {
    ar: "مش لاقي حاجة مظبوطة على كل اللي طلبته. أقرب حاجة عندنا بتغطي {best} من {total} — تحب أوريك {n} اختيارات قريبة؟",
    en: "I couldn't find anything that fits everything you asked. The closest covers {best} of {total} — want to see the {n} nearest?",
  },
  nearbyGov: {
    ar: "مفيش في {place} نفسها، بس في {gov} عندنا {n} اختيارات قريبة. تحب أوريك؟",
    en: "Nothing in {place} itself, but there are {n} close options in {gov}. Want to see them?",
  },
  nearbyChip: {
    ar: "وريني القريب",
    en: "Show the nearby ones",
  },
  noArea: {
    ar: "مفيش {type} في {location} بالشروط دي. تحب أوسّع البحث شوية؟",
    en: "There's no {type} in {location} that fits. Shall I widen the search a little?",
  },
  widenChip: {
    ar: "وسّع البحث",
    en: "Search wider",
  },
  noMatchChip: {
    ar: "وريني أقرب الاختيارات",
    en: "Show the closest ones",
  },
  alternatives: {
    ar: "دي {n} اختيارات قريبة من طلبك:",
    en: "Here are {n} options close to what you asked:",
  },
  noType: {
    ar: "مفيش عندنا {type} دلوقتي. تحب نغيّر طريقة العرض ولا ندور في منطقة تانية؟",
    en: "We don't have {type} right now. Want to change the way of dealing, or look in another area?",
  },
  noDeal: {
    ar: "مفيش عندنا {type} {deal} دلوقتي. تحب نغيّر طريقة العرض ولا ندور في منطقة تانية؟",
    en: "We don't have {type} {deal} right now. Want to change the way of dealing, or look in another area?",
  },
  noDealHere: {
    ar: "مفيش {type} {deal} دلوقتي، بس عندنا {type} {also} — تحب أوريك؟",
    en: "No {type} {deal} right now, but we do have {type} {also} — want to see?",
  },
  otherChip: {
    ar: "وريني من أقسام تانية",
    en: "Show other categories",
  },
  otherCategories: {
    ar: "دي اختيارات من أقسام تانية (مش {type}):",
    en: "Here are some options from other categories (not {type}):",
  },
  restartChip: {
    ar: "ابدأ من جديد",
    en: "Start over",
  },
  loadError: {
    ar: "مش قادر أجيب المنتجات دلوقتي. جرّب تحدّث الصفحة.",
    en: "I can't load the products right now. Try refreshing the page.",
  },
  summaryLabel: {
    ar: "بدور على",
    en: "Looking for",
  },
  converted: {
    ar: "يعني حوالي {egp} جنيه ({amount} {currency} على سعر النهارده).",
    en: "That's about {egp} EGP at today's rate ({amount} {currency}).",
  },
  askEgp: {
    ar: "مش قادر أجيب سعر {currency} دلوقتي. قولي المبلغ بالجنيه المصري وأنا أدور على أساسه.",
    en: "I can't get a {currency} rate right now. Tell me the amount in EGP and I'll search on that.",
  },
};

const fill = (template, values) =>
  Object.keys(values).reduce(
    (text, key) => text.replace(new RegExp(`\\{${key}\\}`, "g"), values[key]),
    template
  );

const say = (key, lang, values = {}) =>
  fill(TEXT[key][lang] || TEXT[key].ar, values);

const formatNumber = (value) => Number(value).toLocaleString("en-US");

const criteriaSummary = (criteria, lang) => {
  const parts = [];
  if (criteria.typeLabel || criteria.typeWord)
    parts.push(
      lang === "ar"
        ? criteria.typeLabel || criteria.typeWord
        : criteria.typeWord || criteria.typeLabel
    );
  if (criteria.deal) parts.push(DEAL_WORD[criteria.deal][lang]);
  if (criteria.locationLabel) parts.push(criteria.locationLabel);
  if (criteria.size) parts.push(lang === "ar" ? `${criteria.size} متر` : `${criteria.size} m²`);
  if (criteria.rooms) parts.push(lang === "ar" ? `${criteria.rooms} غرف` : `${criteria.rooms} rooms`);
  if (criteria.budget)
    parts.push(
      lang === "ar"
        ? `ميزانية ${formatNumber(criteria.budget)} جنيه`
        : `budget ${formatNumber(criteria.budget)} EGP`
    );
  return parts.join(" · ");
};

// اللي القسم بيعرضه فعلًا: بيع/إيجار/استبدال. لو القسم فاضي من التلاتة كلهم
// بنرجّع التلاتة عشان السؤال يبقى ليه معنى.
const dealsIn = (catalog, criteria) => {
  const products = (catalog && catalog.products) || [];
  const kinds = DEAL_KEYS.filter((kind) =>
    products.some(
      (product) =>
        (!criteria ||
          !criteria.categoryKey ||
          product._categoryKey === criteria.categoryKey) &&
        dealOf(product) === kind
    )
  );
  return kinds.length ? kinds : DEAL_KEYS;
};

// نصّ التعامل في جملة: أسماء بالعربي ("للبيع وللاستبدال")، أفعال بالإنجليزي
// ("buy and swap").
const dealWordsFor = (kinds, lang) =>
  listOf(
    kinds.map((kind) =>
      lang === "ar" ? DEAL_WORD[kind][lang] : DEAL_VERB[kind][lang]
    ),
    lang
  );

// صيغة الضمير للتعريف بالمساعد: "تشتريها أو تستبدلها".
const dealVerbsFor = (kinds, lang) =>
  listOf(
    kinds.map((kind) =>
      lang === "ar" ? DEAL_VERB_IT[kind][lang] : DEAL_VERB[kind][lang]
    ),
    lang,
    "or"
  );

const chipsFor = (slot, catalog, criteria, lang) => {
  if (slot === "deal") {
    // Only the ways this section actually deals in: a chip whose only answer
    // would be "we have nothing like that" is a promise we cannot keep.
    return dealsIn(catalog, criteria).map((kind) => DEAL_WORD[kind][lang]);
  }
  if (slot === "type") {
    const chips = catalog.categories.map((category) => category.title).slice(0, 8);
    return chips.length ? chips : [lang === "ar" ? "شقة" : "Apartment"];
  }
  if (slot === "location") {
    const chips = catalog.cities
      .map((city) => city.label)
      .filter((label, index, list) => list.indexOf(label) === index)
      .slice(0, 6);
    return lang === "ar" ? [...chips, "مش مهم"] : [...chips, "Anywhere"];
  }
  if (slot === "size") {
    return lang === "ar"
      ? ["50 متر", "80 متر", "120 متر", "مش مهم"]
      : ["50 m2", "80 m2", "120 m2", "Doesn't matter"];
  }
  if (slot === "rooms") {
    return lang === "ar"
      ? ["1", "2", "3", "4", "مش مهم"]
      : ["1", "2", "3", "4", "Doesn't matter"];
  }
  if (slot === "budget") {
    const inType = catalog.products
      .filter(
        (product) =>
          (!criteria.categoryKey ||
            product._categoryKey === criteria.categoryKey) &&
          (!criteria.deal || dealOf(product) === criteria.deal)
      )
      .map(priceOf)
      .filter(Boolean);
    const prices = (inType.length ? inType : catalog.products.map(priceOf).filter(Boolean))
      .sort((a, b) => a - b);
    if (!prices.length) return lang === "ar" ? ["مش مهم"] : ["Doesn't matter"];
    const nice = (value) => formatNumber(Math.max(500, Number(value.toPrecision(2))));
    const picks = [0.2, 0.4, 0.6].map(
      (share) => prices[Math.min(prices.length - 1, Math.floor(prices.length * share))]
    );
    const chips = [...new Set(picks.map(nice))];
    return lang === "ar" ? [...chips, "مش مهم"] : [...chips, "Doesn't matter"];
  }
  return [];
};

const nextSlot = (session, catalog) => {
  const slots = slotsFor(session.criteria.categoryKey, catalog);
  const { criteria, skipped } = session;
  return (
    slots.find((slot) => {
      if (slot === "type") return !criteria.categoryKey && !criteria.typeWord;
      if (skipped[slot]) return false;
      if (slot === "deal") return !criteria.deal;
      if (slot === "location") return !criteria.location;
      if (slot === "size") return criteria.size == null;
      if (slot === "rooms") return criteria.rooms == null;
      // A swap is not a purchase: no budget question when the way to deal is
      // swap. The area still matters, a swap happens somewhere.
      if (slot === "budget")
        return criteria.deal === "swap" ? false : criteria.budget == null;
      return false;
    }) || null
  );
};

const askReply = (session, catalog, slot) => {
  const lang = session.lang;
  const chips = chipsFor(slot, catalog, session.criteria, lang);
  if (slot === "deal") {
    // The question names the ways this section holds, and nothing else.
    const kinds = dealsIn(catalog, session.criteria);
    const text =
      kinds.length > 1
        ? say("askDeal", lang, {
            deals: listOf(
              kinds.map((kind) => DEAL_VERB[kind][lang]),
              lang,
              "or"
            ),
          })
        : say("askDealOne", lang, { deal: DEAL_WORD[kinds[0]][lang] });
    return { text, chips, slot };
  }
  const key = `ask${slot.charAt(0).toUpperCase()}${slot.slice(1)}`;
  return { text: say(key, lang), chips, slot };
};

const summaryLine = (criteria, lang) => {
  const summary = criteriaSummary(criteria, lang);
  return summary ? `${say("summaryLabel", lang)}: ${summary}` : "";
};

// One line under each card. For a real match it lists the criteria the product
// meets. For an alternative it also says how much of the request it meets and
// what is missing, so the card never claims something it does not have.
const reasonFor = (entry, mode, lang) => {
  const met = entry.reasons[lang].length
    ? entry.reasons[lang]
    : entry.reasons.ar;
  if (mode === "matches") return met.join(" · ");
  const head =
    lang === "ar"
      ? `${entry.metCount} من ${entry.total}`
      : `${entry.metCount} of ${entry.total}`;
  const missing = entry.missed.map((key) => criterionLabel(key, lang));
  const tail = missing.length
    ? lang === "ar"
      ? ` · ناقص: ${missing.join("، ")}`
      : ` · missing: ${missing.join(", ")}`
    : "";
  return `${head}: ${met.join(lang === "ar" ? "، " : ", ")}${tail}`;
};

const resultReplies = (session, lang, fromIndex) => {
  const ranked = session.matched || [];
  const batch = ranked.slice(fromIndex, fromIndex + 3);

  if (!batch.length) {
    return [{ text: say("noMore", lang) }];
  }

  let intro;
  if (fromIndex > 0) intro = say("more", lang);
  else if (session.mode === "alternatives")
    intro = say("alternatives", lang, { n: batch.length });
  else if (session.mode === "other")
    intro = say("otherCategories", lang, {
      n: batch.length,
      type: session.criteria.typeLabel || session.criteria.typeWord,
    });
  else if (batch.length === 1) intro = say("foundOne", lang);
  else intro = say("found", lang, { n: batch.length });

  // The summary only belongs on a real result list: an alternative list is not
  // "what you asked for".
  const summary =
    session.mode === "matches" ? summaryLine(session.criteria, lang) : "";
  const text = summary ? `${intro}\n${summary}` : intro;

  return [
    {
      text,
      chips:
        lang === "ar"
          ? ["نتائج أكتر", "ابدأ من جديد"]
          : ["Show more", "Start over"],
      results: batch.map((entry) => ({
        product: entry.product,
        reason: reasonFor(entry, session.mode, lang),
      })),
    },
  ];
};

// Every criterion is known: rank once, then decide whether there is a real
// match, a set of near misses, or nothing of that type at all. Near misses are
// never mixed into the results: they are offered as a separate, labelled step.
const finishSearch = (session, catalog, lang) => {
  const { exact, alternatives, other } = rankProducts(session.criteria, catalog);
  session.mode = "matches";
  session.pending = null;
  session.alternatives = [];
  session.other = [];
  session.shown = 0;

  if (exact.length) {
    session.matched = exact;
    session.shown = Math.min(3, exact.length);
    return resultReplies(session, lang, 0);
  }

  session.matched = [];

  // Nothing meets everything. Near misses are offered only from the area he
  // named: a flat in Maadi is no answer to "in Nasr City", so the step up stays
  // where he is looking.
  const inArea = (entry) =>
    !session.criteria.location || locationMatches(entry.product, session.criteria);
  const sameArea = alternatives.filter(inArea);

  if (sameArea.length) {
    session.alternatives = sameArea;
    session.pending = "alternatives";
    const best = sameArea[0];
    return [
      {
        text: say("noMatch", lang, {
          best: best.metCount,
          total: best.total,
          n: Math.min(3, sameArea.length),
        }),
        chips: [say("noMatchChip", lang), say("restartChip", lang)],
      },
    ];
  }

  // Nothing in the place he named, but there is something in the same
  // governorate. That is offered, not assumed: he says yes first.
  const atGovernorate =
    session.criteria.locationGov &&
    normalize(session.criteria.location) === normalize(session.criteria.locationGov);
  const sameGov = atGovernorate
    ? []
    : alternatives.filter((entry) =>
        sameGovernorate(entry.product, session.criteria)
      );
  if (sameGov.length) {
    session.alternatives = sameGov;
    session.pending = "nearby";
    return [
      {
        text: say("nearbyGov", lang, {
          place: session.criteria.locationLabel || session.criteria.location,
          gov: session.criteria.locationGov,
          n: Math.min(3, sameGov.length),
        }),
        chips: [say("nearbyChip", lang), say("restartChip", lang)],
      },
    ];
  }

  // Nothing in the area he named. Widening the search is his call, so it is
  // offered as a question and never done on its own.
  if (session.criteria.location && alternatives.length) {
    session.pending = "widen";
    return [
      {
        text: say("noArea", lang, {
          type: session.criteria.typeLabel || session.criteria.typeWord,
          location: session.criteria.locationLabel || session.criteria.location,
        }),
        chips: [say("widenChip", lang), say("restartChip", lang)],
      },
    ];
  }

  // Other sections are only offered when they can be offered the same way: a
  // sale is no substitute for the swap somebody asked for.
  session.other = other
    .filter((entry) => !entry.typeOk && entry.dealOk)
    .slice(0, 9);
  // Deliberately not set: a plain "yes" must never open a list of other
  // sections. Only an explicit request for them (typed) still does.
  const typeLabel = session.criteria.typeLabel || session.criteria.typeWord;
  const typeExists = other.some((entry) => entry.typeOk);

  // The type is here, the way to deal is not (no furniture to swap). Say that
  // plainly, then offer the ways this section does hold, so the answer is a
  // step forward and not a dead end.
  const sectionDeals =
    session.criteria.deal && typeExists && typeLabel
      ? DEAL_KEYS.filter(
          (kind) =>
            kind !== session.criteria.deal &&
            catalog.products.some(
              (product) =>
                (!session.criteria.categoryKey ||
                  product._categoryKey === session.criteria.categoryKey) &&
                dealOf(product) === kind
            )
        )
      : [];

  if (session.criteria.deal && typeExists) {
    // The answer stays inside the section he asked about: the ways this
    // section does deal, or back to the section list. Never a list of cars in
    // answer to a question about suits.
    const chips = [
      ...sectionDeals.map((kind) => DEAL_WORD[kind][lang]),
      say("restartChip", lang),
    ];
    if (sectionDeals.length) {
      return [
        {
          text: say("noDealHere", lang, {
            type: typeLabel,
            deal: DEAL_WORD[session.criteria.deal][lang],
            also: sectionDeals
              .map((kind) => DEAL_WORD[kind][lang])
              .join(lang === "ar" ? " و" : " and "),
          }),
          chips,
        },
      ];
    }
    return [
      {
        text: say("noDeal", lang, {
          type: typeLabel,
          deal: DEAL_WORD[session.criteria.deal][lang],
        }),
        chips,
      },
    ];
  }

  return [
    {
      text: say("noType", lang, { type: typeLabel }),
      chips: [say("restartChip", lang)],
    },
  ];
};

const showAlternatives = (session, lang) => {
  const list = session.alternatives || [];
  if (!list.length) return [{ text: say("nothing", lang) }];
  session.mode = "alternatives";
  session.pending = null;
  session.matched = list;
  session.shown = Math.min(3, list.length);
  return resultReplies(session, lang, 0);
};

// Kept for reference only: nothing routes to it since the assistant stopped
// offering another section as an answer to the section that was asked about.
const showOtherCategories = (session, lang) => {
  const list = session.other || [];
  if (!list.length) return [{ text: say("nothing", lang) }];
  session.mode = "other";
  session.pending = null;
  session.matched = list;
  session.shown = Math.min(3, list.length);
  return resultReplies(session, lang, 0);
};

export const greeting = (catalog, lang = "ar") => ({
  text: say("greeting", lang, {
    deals: dealWordsFor(dealsIn(catalog, {}), lang),
  }),
  chips: chipsFor("type", catalog, {}, lang),
});

export const loadErrorMessage = (lang = "ar") => ({
  text: say("loadError", lang),
  chips: [],
});

// ============================== the dialogue ===============================

// "شقة في أسوان بـ500": the place is not at the end of the sentence and it is
// not in the catalog either, so read the words right after "في" and stop at a
// number or a filler word.
const PLACE_STOP = /^(ب|بحد|حدود|ميزانيه|ميزانيتي|جنيه|جنيها|لحد|حوالي|من|و|او|في|فى|about|under|for|with|budget)$/;

const placeFromText = (value) => {
  const match = value.match(/(?:^|\s)(?:في|فى|in|at)\s+(.+)$/u);
  if (!match) return "";
  const kept = [];
  for (const word of match[1].split(/\s+/).filter(Boolean)) {
    if (/\d/.test(word) || PLACE_STOP.test(word) || kept.length >= 3) break;
    kept.push(word);
  }
  return kept.join(" ").trim();
};

const labelForType = (key, catalog, fallback) => {
  const category = catalog.categories.find(
    (item) => categoryKeyFor(item) === key
  );
  return category?.title || fallback;
};

// Fills every criterion it can find in one message. Once results are on screen
// the new values replace the old ones, so "خليها 10000" refines the search.
const applyExtraction = async (session, rawText, catalog) => {
  const criteria = session.criteria;
  const text = normalize(rawText);
  const slot = nextSlot(session, catalog);
  const overwrite = Boolean(session.matched);

  // A whole-message "not important" / "any" skips the current question.
  if (slot && isSkip(text)) {
    session.skipped[slot] = true;
    return { extracted: true, conversion: null, conversionFailed: null };
  }

  let extracted = false;
  // A budget said in another currency, once it is turned into EGP, and the one
  // that could not be (no live rate), so the reply can say the first and ask
  // for the second.
  let conversion = null;
  let conversionFailed = null;

  const type = extractType(rawText);
  if (type && (overwrite || !criteria.categoryKey)) {
    criteria.categoryKey = type.key;
    criteria.typeWord = type.word;
    criteria.typeLabel = labelForType(type.key, catalog, type.word);
    extracted = true;
  }

  // Buy, rent or swap, read before the rest so "عايز أستبدل موبايل" settles the
  // way to deal and the type in the same message. Swap first: an exchange is
  // the one nobody expects to be offered, and its words appear nowhere else.
  // The deal counts as read, so a bare "للإيجار" is not also taken as the
  // answer to the next question (it used to land in the area field).
  if (
    /استبدال|للاستبدال|استبدل|نستبدل|بستبدل|ابدل|مقايض|مقايضه|تبديل|swap|exchange|trade in/.test(
      text
    )
  ) {
    criteria.deal = "swap";
    extracted = true;
  } else if (
    /(ايجار|للايجار|ااجر|اجر(?![ا-ي])|تاجير|مستاجر|استاجر|rent|rental)/.test(text)
  ) {
    criteria.deal = "rent";
    extracted = true;
  } else if (/للبيع|بيع|اشتري|شراء|buy|purchase/.test(text)) {
    criteria.deal = "buy";
    extracted = true;
  }

  const known = extractLocation(rawText, catalog.cities);
  if (known && (overwrite || !criteria.location)) {
    criteria.location = known.norm;
    criteria.locationLabel = known.label;
    criteria.locationGov = governorateFor(known.label) || governorateOf({ city: known.label });
    extracted = true;
  } else if (!known && (overwrite || !criteria.location)) {
    // "شقة في أسوان": take the place the user typed even when it is not in the
    // catalog, so the bot answers with the nearest alternatives instead of
    // asking the same question again.
    const candidate = placeFromText(text);
    const usable =
      candidate &&
      !/\d/.test(candidate) &&
      !/حدود|ميزانيه|budget|price|سعر/.test(candidate);
    if (usable) {
      criteria.location = candidate;
      criteria.locationLabel = candidate;
      criteria.locationGov = governorateFor(candidate);
      extracted = true;
    }
  }

  const rooms = extractRooms(rawText);
  if (rooms != null && (overwrite || criteria.rooms == null)) {
    criteria.rooms = rooms;
    extracted = true;
  }

  const size = extractSize(rawText);
  if (size != null && (overwrite || criteria.size == null)) {
    criteria.size = size;
    extracted = true;
  }

  const money = extractMoney(rawText);
  if (money && (overwrite || criteria.budget == null)) {
    extracted = true;
    if (money.currency === "EGP") {
      criteria.budget = money.amount;
    } else {
      const rate = await rateFor(money.currency);
      if (rate) {
        // The EGP figure is what the search filters on; the shopper's own
        // amount and currency travel with it so the reply can say both.
        criteria.budget = Math.round(money.amount * rate);
        conversion = { ...money, rate, egp: criteria.budget };
      } else {
        conversionFailed = { ...money };
      }
    }
  }

  // Short answers typed instead of tapping a chip.
  const pending = nextSlot(session, catalog) || slot;
  if (!extracted && pending === "location" && text.length <= 40 && !/\d/.test(text)) {
    criteria.location = text;
    criteria.locationLabel = String(rawText).trim();
    extracted = true;
  }
  if (!extracted && overwrite && !pending && /^\D*\d{3,}\D*$/.test(text)) {
    criteria.budget = Number(text.match(/\d{3,}/)[0]);
    extracted = true;
  }
  if (!extracted && pending === "budget" && /^\d{3,}$/.test(text)) {
    criteria.budget = Number(text);
    extracted = true;
  }
  if (!extracted && pending === "rooms" && /^\d$/.test(text)) {
    criteria.rooms = Number(text);
    extracted = true;
  }
  if (!extracted && pending === "size" && /^\d{1,2}$/.test(text) && criteria.rooms == null) {
    criteria.rooms = Number(text);
    extracted = true;
  }
  if (!extracted && pending === "size" && /^\d{2,4}$/.test(text)) {
    criteria.size = Number(text);
    extracted = true;
  }

  return { extracted, conversion, conversionFailed };
};

const isAlternativesRequest = (value) =>
  /^(وريني اقرب الاختيارات|اقرب الاختيارات|وريني الاقرب|هات الاقرب|وريني اقرب حاجه|show the closest ones|closest ones|closest)$/.test(
    value
  );

const isOtherCategoriesRequest = (value) =>
  /^(وريني من اقسام تانيه|اقسام تانيه|وريني حاجه تانيه|وريني من اقسام تانية|show other categories|other categories)$/.test(
    value
  );

const isYes = (value) =>
  /^(اه|ايوه|ايوة|ايوا|تمام|طيب|ماشي|يلا|اكيد|ok|okay|yes|sure|yep|go ahead)$/.test(
    value
  );

// Saying yes to "nothing at your price, here are the ones above it".
const isOverAccept = (value) =>
  /^(وريني الاعلي|وريني الاغلي|وريني اللي فوق|هات الاعلي|هات الاغلي|ايوه وريني|طيب وريني|اعرضها|عرضها|وريني|show me the higher ones|show me higher|the higher ones|above budget|show them|show it)$/.test(
    value
  );

// Saying yes to widening the search beyond the area he named. Widening is only
// ever his call.
const isWiden = (value) =>
  /^(وسع البحث|وسعلي|وسع|دور في مناطق تانيه|مناطق تانيه|ايوه وسع|widen|search wider|other areas|yes widen)$/.test(
    value
  );

// Saying yes to the closest options inside his own governorate.
const isNearby = (value) =>
  /^(وريني القريب|وريني القريبه|وريني القريبين|القريب|ايوه وريني القريب|وريني في المحافظه|nearby|show the nearby ones|show nearby|the nearby ones)$/.test(
    value
  );

// Saying no to it: the budget stands, nothing goes on screen above it.
const isOverReject = (value) =>
  /^(لا|لاء|مش|no\b)/.test(value) ||
  /غالي|غاليه|غالية|مش هطلع|خليني في الميزانيه|keep my budget|too expensive|expensive/.test(
    value
  );

// The rule-based dialogue: no model, always available. Async only because a
// budget in another currency needs one live rate lookup.
const rulesHandle = async (session, rawText, catalog) => {
  const text = String(rawText || "").trim();
  // Numbers and chips like "6000" carry no language: keep answering in the
  // language the user has been using.
  const lang = languageOf(text, session.lang);
  const value = normalize(text);

  if (isRestart(value)) {
    const fresh = createSession();
    fresh.lang = lang;
    return { session: fresh, replies: [greeting(catalog, lang)] };
  }

  if (isThanks(value)) {
    const next = { ...session, lang };
    return {
      session: next,
      replies: [
        {
          text:
            lang === "ar"
              ? "العفو! لو حابب تدور على حاجة تانية أنا موجود."
              : "You're welcome! Tell me anytime if you want to look for something else.",
          chips: lang === "ar" ? ["ابدأ من جديد"] : ["Start over"],
        },
      ],
    };
  }

  if (isIdentity(value)) {
    return {
      session: { ...session, lang },
      replies: [
        {
          text: say("whoAmI", lang, {
            deals: dealVerbsFor(
              dealsIn(catalog, session.criteria || {}),
              lang
            ),
          }),
          chips: chipsFor("type", catalog, session.criteria || {}, lang),
        },
      ],
    };
  }

  if (isWhatWeHave(value)) {
    const sections = (catalog.categories || [])
      .map((category) => category.title)
      .filter(Boolean)
      .slice(0, 5)
      .join(lang === "ar" ? "، " : ", ");
    return {
      session: { ...session, lang },
      replies: [
        {
          text: say("whatWeHave", lang, { sections }),
          chips: chipsFor("type", catalog, {}, lang),
        },
      ],
    };
  }

  const next = {
    ...session,
    lang,
    criteria: { ...session.criteria },
    skipped: { ...session.skipped },
  };

  // He said yes to widening: go up to his governorate when we know it, and
  // only drop the area completely when we do not.
  if (next.pending === "widen" && (isWiden(value) || isYes(value))) {
    const gov = next.criteria.locationGov || "";
    // Already searching the whole governorate and still nothing: the last step
    // is the whole country, and only then.
    const atGov =
      gov && normalize(next.criteria.location) === normalize(gov);
    const widened = {
      ...next,
      criteria: {
        ...next.criteria,
        location: gov && !atGov ? normalize(gov) : "",
        locationLabel: gov && !atGov ? gov : "",
        locationGov: gov && !atGov ? gov : "",
      },
      pending: null,
    };
    return { session: widened, replies: finishSearch(widened, catalog, lang) };
  }

  // He said yes to the same-governorate options: search the governorate.
  if (next.pending === "nearby" && (isNearby(value) || isYes(value))) {
    const gov = next.criteria.locationGov || "";
    const widened = {
      ...next,
      criteria: {
        ...next.criteria,
        location: gov ? normalize(gov) : "",
        locationLabel: gov || next.criteria.locationLabel,
        locationGov: gov,
      },
      pending: null,
    };
    return { session: widened, replies: finishSearch(widened, catalog, lang) };
  }

  // The two offers the last reply made. A yes, or the chip text itself.
  if (next.pending === "alternatives" && (isAlternativesRequest(value) || isYes(value))) {
    return { session: next, replies: showAlternatives(next, lang) };
  }
  if (next.pending === "other" && (isOtherCategoriesRequest(value) || isYes(value))) {
    return { session: next, replies: showOtherCategories(next, lang) };
  }
  if (isAlternativesRequest(value) && next.alternatives && next.alternatives.length) {
    return { session: next, replies: showAlternatives(next, lang) };
  }
  if (isOtherCategoriesRequest(value) && next.other && next.other.length) {
    return { session: next, replies: showOtherCategories(next, lang) };
  }

  // "more" after results: the next three, same criteria, same mode.
  if (isMore(value) && next.matched && next.matched.length) {
    const replies = resultReplies(next, lang, next.shown);
    next.shown += 3;
    return { session: next, replies };
  }

  const applied = await applyExtraction(next, text, catalog);
  const extracted = applied.extracted;

  // The step up from a price that had nothing: staying in the same area, the
  // ceiling rises to the highest option that was offered. Anything that is not
  // a new search and not a refusal is a yes, so the model's own chip
  // ("أعرضها") works as well as "تمام".
  if (next.pending === "overBudget" && next.overBudget) {
    const offer = next.overBudget;
    if (!extracted && isOverReject(value)) {
      return {
        session: { ...next, pending: "widen", overBudget: null },
        replies: [
          {
            text: say("overRejected", lang, {
              budget: formatNumber(offer.from),
              location: offer.location || next.criteria.locationLabel || "",
            }),
            chips: [say("widenChip", lang), say("restartChip", lang)],
          },
        ],
        handled: true,
      };
    }
    if (!extracted && (isYes(value) || isOverAccept(value))) {
      const raised = {
        ...next,
        criteria: { ...next.criteria, budget: offer.to },
        pending: null,
        overBudget: null,
      };
      const replies = finishSearch(raised, catalog, lang);
      if (replies.length) {
        replies[0] = {
          ...replies[0],
          text: `${say("overAccepted", lang, {
            location: offer.location || next.criteria.locationLabel || "",
            budget: formatNumber(offer.to),
          })}\n${replies[0].text}`,
        };
      }
      return { session: raised, replies, handled: true };
    }
  }

  // A budget in another currency with no live rate: ask for it in EGP instead
  // of converting at a number nobody checked.
  if (applied.conversionFailed) {
    const { amount, currency } = applied.conversionFailed;
    return {
      session: next,
      replies: [
        {
          text: say("askEgp", lang, { amount: formatNumber(amount), currency }),
          chips: chipsFor("budget", catalog, next.criteria, lang),
        },
      ],
      conversion: null,
      needsBudget: true,
    };
  }

  // "5000" as the answer to the budget question. Only when the budget is the
  // slot being asked for, so a bare number elsewhere keeps its old meaning.
  if (!extracted && nextSlot(next, catalog) === "budget") {
    const bare = bareNumber(value);
    if (bare != null) {
      const withBudget = {
        ...next,
        criteria: { ...next.criteria, budget: bare },
        pending: null,
      };
      return {
        session: withBudget,
        replies: finishSearch(withBudget, catalog, lang),
        conversion: null,
      };
    }
  }

  const slot = nextSlot(next, catalog);

  if (slot) {
    const replies = [];
    if (!extracted && (next.asked[slot] || 0) > 0) {
      replies.push({ text: say("noIdea", lang), chips: [] });
    }
    next.asked[slot] = (next.asked[slot] || 0) + 1;
    replies.push(askReply(next, catalog, slot));
    return { session: next, replies, conversion: applied.conversion };
  }

  // Every criterion the bot needs is collected: rank and answer.
  return {
    session: next,
    replies: finishSearch(next, catalog, lang),
    conversion: applied.conversion,
  };
};

// ============================== the AI layer ===============================
// The model is the engine: it reads the message, the conversation so far and a
// short list of the real products, then decides which products to show and
// writes the reply and every reason itself. Everything above stays as the
// fallback, used when the model is off, unreachable, too slow, or answers with
// ids that were not in the list it was given.

const historyOf = (session) => (session.history || []).slice(-8);

const idOf = (product) => product.productId ?? product.id ?? product.title;

// Cards per reply; the rest of the model's picks wait behind the "more" chip,
// which pages through them without asking the model again.
const PAGE = 3;

// How many products the model sees. Every extra line is prompt tokens it has to
// read before it can answer, and on a CPU that is most of the waiting, so this
// stays small on purpose: 16 short lines is about 800 tokens.
const SHORTLIST = 16;

// Filler, and the words that describe the deal or the condition rather than the
// thing: "للايجار" appears in a car and in an apartment, so matching it tells
// the model nothing about what the shopper wants.
const STOPWORDS = new Set(
  `من في على عن مع او و انا عايز عايزه عاوز عاوزه محتاج محتاجه بدور نفسي ياريت ممكن لو كمان يكون حاجه حاجة بس ده دي دا ازاي ايه هو هي مش لا اي ايوه تحب عندكم عندك بكام كام فيه فيها لي ليه بحد حدود حوالي شويه شوية
  للايجار ايجار للبيع بيع تاجير يومي شهري سنوي جديد جديده مستعمل مستعمله استعمال بحاله حاله ممتاز ممتازه جدا قريب قريبه مناسب مناسبه كامل كامله واسع واسعه مفروش مفروشه نضيف نضيفه حلو حلوه جميل جميله احسن افضل رخيص رخيصه غالي كويس كويسه
  i im a an the looking look for want need to in with at and or of is are do you have any some please me my under about budget cheap good best great nice new used quality condition furnished rent rental buy sale something anything show more`
    .split(/\s+/)
    .filter(Boolean)
);

const queryTokens = (value) =>
  Array.from(
    new Set(
      normalize(value)
        .split(/\s+/)
        .filter((token) => token.length > 1 && !STOPWORDS.has(token))
    )
  );

const categoryTitles = (catalog) => {
  const titles = {};
  (catalog.categories || []).forEach((category) => {
    titles[String(category.id)] = category.title || "";
  });
  return titles;
};

const ratingOf = (product) =>
  Number(product.rate ?? product.total_rate) || 0;

// How likely a product is to be worth the model's attention. This is retrieval,
// not selection: it only decides which 18 products the model gets to see, and
// the model decides everything a shopper notices.
const relevance = (product, tokens, criteria, titles, typeKey) => {
  if (product.available === false) return null;
  const title = normalize(product.title || "");
  const desc = normalize(product.desc || product.description || "");
  const category = normalize(titles[String(product.category_id)] || "");
  let words = 0;
  let city = 0;

  // A type word ("عربيات") rarely appears in the listings themselves, which are
  // titled "تويوتا كورولا" under the section "سيارات". Mapping it to the
  // section is what lets "عندكم عربيات؟" actually reach the cars.
  if (typeKey && product._categoryKey === typeKey) words += 5;

  tokens.forEach((token) => {
    if (title.includes(token)) words += 6;
    else if (category.includes(token)) words += 4;
    else if (desc.includes(token)) words += 3;
    else if (product._city.includes(token)) city += 5;
  });

  let extra = 0;
  const price = priceOf(product);
  if (criteria.budget && price) {
    if (price <= criteria.budget) extra += 2;
    else if (price <= criteria.budget * 1.25) extra += 1;
  }
  if (criteria.deal && dealOf(product) === criteria.deal) extra += 1;

  return {
    product,
    words,
    city,
    score: words + city + extra + ratingOf(product) * 0.6,
  };
};

// Small talk: the turns that must never be answered with a product list.
const SMALL_TALK = /^(اهلا|اهلا بيك|هاي|هلا|سلام|السلام عليكم|صباح الخير|مساء الخير|ازيك|اخبارك|hi|hello|hey|good morning|good evening|how are you)$/;

const isSmallTalk = (text) => {
  const value = normalize(text);
  return isIdentity(value) || isThanks(value) || SMALL_TALK.test(value);
};

// A follow-up carries no words of its own: "خليها 10000", "استبدال", a bare
// "اه" after the helper offered to recommend. Those inherit the section the
// conversation already settled on, so the shortlist does not lose it.
const typeKeyFor = (text, criteria) => {
  const own = extractType(text);
  if (own) return own.key;
  return criteria.categoryKey || "";
};

// The products the model is allowed to choose from. Recent user messages are
// part of the query, so a follow-up like "خليها 10000" or a bare "اه" to an
// offer still finds the same kind of thing instead of falling back to a random
// sample.
//
// It returns nothing at all when the message touched no listing. A greeting,
// "انت مين" or a question about the site matches nothing, and handing the model
// sixteen unrelated listings for those turns is exactly how a conversation
// turns into a product dump.
const shortlist = (catalog, text, session, limit = SHORTLIST) => {
  const recent = (session.history || [])
    .filter((turn) => turn.role === "user")
    .slice(-3)
    .map((turn) => turn.text || "")
    .join(" ");
  const tokens = queryTokens(`${recent} ${text}`);
  const titles = categoryTitles(catalog);
  const criteria = session.criteria || {};

  // A greeting, "انت مين" or "شكرًا" is not a search, whatever was discussed
  // before it. Handing the model a list for those turns is how a chat turns
  // into a wall of cards.
  if (isSmallTalk(text)) return [];

  const typeKey = typeKeyFor(text, criteria);
  const deal = criteria.deal;
  const scored = catalog.products
    .map((product) => relevance(product, tokens, criteria, titles, typeKey))
    .filter(Boolean)
    // A settled buy/rent/swap is a gate, not a hint: the model is never shown a
    // rental for a swap search or a sale for a rental one.
    .filter((entry) => !deal || dealOf(entry.product) === deal);

  // Did any word in the message actually land somewhere in the catalog? An
  // empty query, a greeting or small talk lands nowhere.
  const touched = scored.filter((entry) => entry.words > 0 || entry.city > 0);
  if (!touched.length) return [];

  // The city on its own is not a reason to show a product: a car parked in
  // Mansoura is no answer to "شقة في المنصورة". It only leads the list when the
  // message matched nothing else, which is the case for a bare area question.
  if (touched.some((entry) => entry.words > 0)) {
    touched.forEach((entry) => {
      entry.score -= entry.city * 0.5;
    });
  }

  touched.sort(
    (a, b) =>
      b.score - a.score ||
      ratingOf(b.product) - ratingOf(a.product) ||
      priceOf(a.product) - priceOf(b.product)
  );

  // A few per category first, so one big category cannot eat the whole list,
  // then the rest of the listings that matched by score. Only listings that
  // matched something are candidates: padding the list with whatever else was
  // in the catalog is what made every turn look like a search result.
  const picked = [];
  const perCategory = 4;
  const counts = {};
  touched.forEach(({ product }) => {
    if (picked.length >= limit) return;
    const key = product._categoryKey || String(product.category_id || idOf(product));
    if ((counts[key] || 0) >= perCategory) return;
    counts[key] = (counts[key] || 0) + 1;
    picked.push(product);
  });
  if (picked.length < limit) {
    touched.forEach(({ product }) => {
      if (picked.length < limit && !picked.includes(product)) picked.push(product);
    });
  }
  return picked;
};

// How many listings above the budget the model may offer as the next step up.
const OVER_BUDGET_LIMIT = 6;

// The area and the price the shopper gave are not hints: the model may only
// choose from listings that respect them. When nothing in that area fits the
// price, it gets the cheapest listings above it, still in the same area, and is
// told to say so plainly instead of quietly widening the search.
const modelShortlist = (catalog, text, session) => {
  const criteria = session.criteria || {};
  const inArea = (product) =>
    !criteria.location || locationMatches(product, criteria);
  const withinBudget = (product) =>
    criteria.budget == null ||
    dealOf(product) === "swap" ||
    !priceOf(product) ||
    priceOf(product) <= criteria.budget;

  if (!criteria.location && criteria.budget == null) {
    return { shown: shortlist(catalog, text, session), overBudget: null };
  }

  const fitting = shortlist(
    {
      ...catalog,
      products: catalog.products.filter(
        (product) => inArea(product) && withinBudget(product)
      ),
    },
    text,
    session
  );
  if (fitting.length) return { shown: fitting, overBudget: null };

  if (criteria.budget != null) {
    const above = catalog.products
      .filter(
        (product) =>
          inArea(product) &&
          dealOf(product) !== "swap" &&
          priceOf(product) > criteria.budget
      )
      .sort((a, b) => priceOf(a) - priceOf(b));
    const shown = shortlist({ ...catalog, products: above }, text, session)
      .sort((a, b) => priceOf(a) - priceOf(b))
      .slice(0, OVER_BUDGET_LIMIT);
    if (shown.length) {
      return {
        shown,
        overBudget: {
          from: criteria.budget,
          to: Math.max(...shown.map(priceOf)),
          location: criteria.locationLabel || "",
        },
      };
    }
  }

  // Nothing in that area at all: the model is given no listings, so it says so
  // instead of offering something somewhere else.
  return { shown: [], overBudget: null };
};

// The marketplace's own section titles, straight from /categories, so the
// assistant can answer "what do you have" without inventing a section.
const sectionList = (catalog) =>
  (catalog.categories || [])
    .map((category) => String(category.title || "").trim())
    .filter(Boolean)
    .join(" · ");

const snippet = (product) => {
  const text = String(product.desc || product.description || "")
    .replace(/\s+/g, " ")
    .trim();
  return text.split(" ").filter(Boolean).slice(0, 8).join(" ").slice(0, 60);
};

// One line per product: id | title | category | city | price | a few words.
const catalogLines = (products, catalog) => {
  const titles = categoryTitles(catalog);
  return products
    .map((product) => {
      const price = priceOf(product);
      const duration = product.enum_durations || "";
      const deal = dealOf(product);
      return [
        idOf(product),
        product.title,
        titles[String(product.category_id)] || "",
        product.city || "",
        deal,
        price
          ? `${formatNumber(price)} EGP${duration ? ` / ${duration}` : ""}${
              deal === "swap" ? " (item value, not a sale price)" : ""
            }`
          : "",
        snippet(product),
      ]
        .filter(Boolean)
        .join(" | ");
    })
    .join("\n");
};

// A plain line built only from the product's own fields, used when the model's
// reason says something the product does not support.
const plainReason = (product, lang) => {
  const bits = [];
  if (product.city) bits.push(product.city);
  const deal = dealOf(product);
  // A swap's number is what the item is worth, not a price to quote at them.
  if (deal === "swap") bits.push(DEAL_WORD.swap.note[lang]);
  const price = deal === "swap" ? 0 : priceOf(product);
  if (price) {
    const duration = product.enum_durations ? ` / ${product.enum_durations}` : "";
    bits.push(`${formatNumber(price)} ${lang === "ar" ? "جنيه" : "EGP"}${duration}`);
  }
  if (Number(product.rooms)) {
    bits.push(lang === "ar" ? `${product.rooms} غرف` : `${product.rooms} rooms`);
  }
  if (Number(product.size_m2)) {
    bits.push(
      lang === "ar" ? `${product.size_m2} متر` : `${product.size_m2} m²`
    );
  }
  return bits.join(" · ");
};

const MONEY = /(\d[\d.,]*)\s*(جنيه|ج\.?\s?م|egp|le\b)/gi;

// True when the text mentions a price that is not one of the prices in the list
// the model was given. Catches an invented or rounded price.
const foreignPrice = (text, allowed) => {
  const found = String(text || "").match(MONEY) || [];
  return found.some((hit) => {
    const value = Number(String(hit).replace(/[^\d.]/g, ""));
    return Number.isFinite(value) && value > 0 && !allowed.has(value);
  });
};

const mentionsDiscount = (text) => /خصم|تخفيض|discount|%/.test(String(text || ""));

const cleanText = (value, max) =>
  String(value === undefined || value === null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

// Turns the model's answer into a reply, keeping only ids that are really in
// the list it was shown. Returns null when the answer cannot be used at all,
// which sends the turn back to the rule-based fallback.
const modelResult = (session, catalog, shown, answer, lang, statedAmounts = []) => {
  const reply = cleanText(answer.reply, 400);
  if (!reply) return null;

  const byId = new Map(shown.map((product) => [String(idOf(product)), product]));
  const allowed = new Set(shown.map(priceOf).filter(Boolean));
  // The shopper's own budget is not a listing price. A reply that repeats it
  // ("تمام، 5,000 جنيه...") is answering, not inventing a number, and it used
  // to be thrown away as a made-up price.
  statedAmounts.forEach((value) => {
    const amount = Number(value);
    if (Number.isFinite(amount) && amount > 0) allowed.add(amount);
  });
  const picks = [];
  let dropped = 0;

  (Array.isArray(answer.picks) ? answer.picks : []).forEach((pick) => {
    const key = String(pick && (pick.id ?? pick.productId ?? ""));
    const product = byId.get(key);
    if (!product) {
      dropped += 1;
      return;
    }
    if (picks.some((entry) => idOf(entry.product) === idOf(product))) return;
    let reason = cleanText(pick.reason, 140);
    const discount = Number(product.discount) > 0;
    if (!reason || foreignPrice(reason, allowed) || (mentionsDiscount(reason) && !discount)) {
      reason = plainReason(product, lang);
    }
    picks.push({ product, reason });
  });

  // The model answered with ids that do not exist: unusable, use the rules.
  if (!picks.length && dropped) return null;

  let text = reply;
  if (foreignPrice(text, allowed)) {
    text = picks.length
      ? lang === "ar"
        ? `أقرب ${picks.length} حاجات للي طلبته:`
        : `The closest ${picks.length} to what you asked for:`
      : say("noIdea", lang);
  }

  const fromModel = (Array.isArray(answer.chips) ? answer.chips : [])
    .map((chip) => cleanText(chip, 28))
    .filter((chip) => chip.length > 1)
    .slice(0, 3);

  const rest = picks.slice(PAGE);
  let chips = fromModel;
  if (!chips.length && picks.length) {
    // A list of cards always leaves somewhere to go.
    chips = rest.length
      ? lang === "ar"
        ? ["نتائج أكتر", "ابدأ من جديد"]
        : ["Show more", "Start over"]
      : lang === "ar"
      ? ["ابدأ من جديد"]
      : ["Start over"];
  }
  // No cards and no chips from the model: a plain conversational answer, which
  // is exactly right for small talk. Nothing is stapled onto it.

  return {
    session: {
      ...session,
      lang,
      mode: "matches",
      matched: null,
      alternatives: [],
      other: [],
      pending: null,
      shown: 0,
      picks: rest,
    },
    replies: [
      {
        text,
        chips,
        // No results key at all when there is nothing to show, so the bubble
        // renders as an ordinary text reply.
        ...(picks.length ? { results: picks.slice(0, PAGE) } : {}),
      },
    ],
  };
};

// The model's own reading of a budget, used only when the rules found none and
// only when the number it gives really is in the shopper's message. It never
// converts: the rate lookup and the arithmetic stay here, where they can be
// checked.
const KNOWN_CURRENCIES = ["EGP", "USD", "EUR", "SAR", "AED", "GBP"];

const modelBudget = async (session, stated, text) => {
  const amount = Number(stated && stated.amount);
  const currency = String((stated && stated.currency) || "EGP").toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (!KNOWN_CURRENCIES.includes(currency)) return null;
  // Commas are how the chips write a number ("EGP 5,000"), so the check reads
  // the same normalised text the rest of the parser uses.
  if (!normalize(text).includes(String(amount))) return null;
  if (currency === "EGP") {
    return {
      session: { ...session, criteria: { ...session.criteria, budget: amount } },
      conversion: null,
    };
  }
  const rate = await rateFor(currency);
  if (!rate) return null;
  const egp = Math.round(amount * rate);
  return {
    session: { ...session, criteria: { ...session.criteria, budget: egp } },
    conversion: { amount, currency, rate, egp },
  };
};

// The conversion is said out loud, once, on the reply the shopper reads. Code
// owns that sentence, so the number in it is never the model's.
const withConversionNote = (result, conversion, lang) => {
  if (!conversion || !result || !result.replies || !result.replies.length) {
    return result;
  }
  const note = say("converted", lang, {
    amount: formatNumber(conversion.amount),
    currency: conversion.currency,
    egp: formatNumber(conversion.egp),
  });
  const last = result.replies.length - 1;
  const replies = result.replies.map((reply, index) =>
    index === last ? { ...reply, text: `${reply.text}\n${note}` } : reply
  );
  return { ...result, replies };
};

const restartReply = (catalog, lang) => {
  const fresh = createSession();
  fresh.lang = lang;
  return { session: fresh, replies: [greeting(catalog, lang)] };
};

const thanksReply = (session, lang) => ({
  session: { ...session, lang },
  replies: [
    {
      text:
        lang === "ar"
          ? "العفو! لو حابب تدور على حاجة تانية أنا موجود."
          : "You're welcome! Tell me anytime if you want to look for something else.",
      chips: lang === "ar" ? ["ابدأ من جديد"] : ["Start over"],
    },
  ],
});

// The rest of the picks the model already made, three at a time. No model call,
// so "more" is instant.
const morePicksReply = (session, lang) => {
  const remaining = session.picks || [];
  const batch = remaining.slice(0, PAGE);
  const rest = remaining.slice(PAGE);
  const chips = rest.length
    ? lang === "ar"
      ? ["نتائج أكتر", "ابدأ من جديد"]
      : ["Show more", "Start over"]
    : lang === "ar"
    ? ["ابدأ من جديد"]
    : ["Start over"];
  return {
    session: { ...session, lang, picks: rest },
    replies: [
      {
        text:
          lang === "ar"
            ? rest.length
              ? "دول شوية كمان:"
              : "دول آخر اللي عندي في الحتة دي:"
            : rest.length
            ? "A few more:"
            : "That's everything I have in that direction:",
        chips,
        results: batch,
      },
    ],
  };
};

export const handleMessage = async (session, rawText, catalog) => {
  const text = String(rawText || "").trim();
  const value = normalize(text);
  // Numbers and chips like "6000" carry no language: keep the one in use.
  const lang = languageOf(text, session.lang);

  // The controls never need the model: they are instant and must always work.
  if (isRestart(value)) return restartReply(catalog, lang);
  if (isThanks(value)) return thanksReply(session, lang);
  if (isMore(value) && (session.picks || []).length) {
    return morePicksReply({ ...session, lang }, lang);
  }

  // The rule-based answer, computed up front with no network: it is the
  // fallback, and it also keeps the criteria the model path builds on.
  const ruled = await rulesHandle(session, rawText, catalog);
  let result = ruled;
  let conversion = ruled.conversion;

  // Nothing to ask the model when the answer is a question about the money: a
  // reply that guesses the budget would undo the point of asking.
  if (llmEnabled() && !ruled.needsBudget && !ruled.handled) {
    // Only listings in the area and at the price he gave; when none fit, the
    // cheapest ones above it in the same area, flagged so the model says so.
    const picked = modelShortlist(catalog, text, ruled.session);
    const shown = picked.shown;
    // The model is asked even when retrieval found nothing: a greeting or a
    // "who are you" is a real turn that deserves an answer, not a product
    // list. It simply gets no products to choose from.
    const answer = await askAssistant({
      conversation: [...historyOf(session), { role: "user", text }],
      products: catalogLines(shown, catalog),
      total: catalog.products.length,
      sections: sectionList(catalog),
      deal: ruled.session.criteria.deal || "",
      location: ruled.session.criteria.locationLabel || "",
      overBudget: picked.overBudget,
      // اللي القسم بيعرضه فعلًا، عشان الموديل ما يوعدش بحاجة مش موجودة.
      deals: dealsIn(catalog, ruled.session.criteria).map((kind) => ({
        key: kind,
        ar: DEAL_WORD[kind].ar,
        en: DEAL_WORD[kind].en,
      })),
      budget: ruled.session.criteria.budget,
      conversion: ruled.conversion,
      lang,
    });

    // The model may have read an amount the rules missed. It only hands back
    // the number and the currency as the shopper said them; the conversion
    // happens here.
    let base = ruled.session;
    if (answer && answer.budget && base.criteria.budget == null) {
      const applied = await modelBudget(base, answer.budget, text);
      if (applied) {
        base = applied.session;
        conversion = applied.conversion || conversion;
      }
    }

    const stated = [base.criteria.budget, conversion && conversion.egp];
    const modelled = answer && modelResult(base, catalog, shown, answer, lang, stated);
    if (modelled) {
      result = modelled;
      if (picked.overBudget) {
        // He can say yes to the step up: the next turn keeps the area and
        // raises the ceiling to the highest one offered.
        result.session.pending = "overBudget";
        result.session.overBudget = picked.overBudget;
        const reply = result.replies[result.replies.length - 1];
        if (reply) {
          // Always leave a chip that takes the step up, whatever the model
          // offered on its own.
          const accept = say("overChip", lang);
          reply.chips = [
            ...(reply.chips || []).filter((chip) => chip !== accept).slice(0, 2),
            accept,
          ];
        }
      } else if (!shown.length && base.criteria.location) {
        // Nothing at all in the area he named: widening it is his call, so the
        // next yes goes up to his governorate, never past it.
        const gov = base.criteria.locationGov || "";
        result.session.pending = gov ? "nearby" : "widen";
        const reply = result.replies[result.replies.length - 1];
        if (reply) {
          const widen = say(gov ? "nearbyChip" : "widenChip", lang);
          reply.chips = [
            ...(reply.chips || []).filter((chip) => chip !== widen).slice(0, 2),
            widen,
          ];
        }
      }
    }
  }

  // A short transcript: the model uses it as the conversation, and the session
  // already travels with the UI.
  return {
    ...withConversionNote(result, conversion, lang),
    session: {
      ...result.session,
      history: [
        ...(session.history || []),
        { role: "user", text: text.slice(0, 300) },
        ...result.replies.map((reply) => ({
          role: "bot",
          text: String(reply.text || "").slice(0, 300),
        })),
      ].slice(-10),
    },
  };
};
