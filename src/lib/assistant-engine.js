// The Chat Broker assistant engine.
//
// One file, one behaviour, for the website and the phone. It holds everything
// that decides what the shopper is told: the section, the kind of thing, the
// area, the price and the way of dealing read out of a sentence; the order the
// questions are asked in; the ranking of the real listings against what was
// asked; every word of the replies; and the model's place in the middle of it,
// with the guards that stop a card ever being invented.
//
// It does no I/O of its own. The catalogue arrives through the adapter's
// loadCatalog(), a currency rate through rateFor(), and the model through
// askModel(). So this file has no fetch, no window, no localStorage and no
// React, and both products run exactly this code.
//
// The model is the engine's voice, not its judgement: it reads the message, the
// conversation so far, the marketplace's sections and a short list of real
// listings, and it decides what to say and whether any listing deserves a card.
// Every id it returns is checked against that list, so it can never invent a
// listing, and a price it mentions has to be one that was on the list.
//
// Everything below the AI layer is the rule-based retrieval and dialogue from
// v2, used when the model is off, unreachable, too slow or answers with
// something unusable. The shopper never gets a dead end or a silent box.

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
    const multiplier = /مليون|million/.test(match[2] || "")
      ? 1000000
      : /الف|k|thousand/.test(match[2] || "")
      ? 1000
      : 1;
    return value * multiplier;
  }
  return null;
};

const NUMBER_WORDS =
  "واحد|واحده|اتنين|اثنين|تلات|تلاته|ثلاثه|اربع|اربععه|خمس|خمسه|ست|سته|سبع|سبعه|تمان|تمانيه|تسع|تسعه|عشر|عشره|one|two|three|four|five|six|seven|eight|nine|ten";

const ROOM_WORDS = "غرف|غرفه|غرفتين|اوض|اوضه|اوضتين|rooms?|bedrooms?";

const SIZE_WORDS = "متر|م2|م مربع|متر مربع|m2|sqm|square|meters?|metres?";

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
    /(?:ميزانيه|ميزانيتي|بحد اقصي|حد اقصي|اقل من|لحد|لحدود|في حدود|حوالي|تحت|معايا|max|maximum|budget|under|less than|around|up to)\D{0,14}(\d+(?:\.\d+)?)\s*(مليون|million|الف|k|thousand)?/,
    // "بـ3000" / "ب 3000": the way a price is usually said in Arabic.
    /(?:^|\s)ب\s*(\d{3,})\s*(?:جنيه|جنيها|ج م|egp|le|pound)?(?=\s|$)/,
  ]);
  if (hinted != null) return hinted;
  // "٢ مليون" is how a price is said far more often than "٢٠٠٠٠٠٠", and it used
  // to come back as 2 EGP: the word "million" was never read as a multiplier.
  const millions = pickNumber(value, [
    /(\d+(?:\.\d+)?)\s*(مليون|million)/,
  ]);
  if (millions != null) return millions;
  const thousands = pickNumber(value, [
    /(\d+(?:\.\d+)?)\s*(الف|k|thousand)/,
  ]);
  if (thousands != null) return thousands;
  return pickNumber(value, [
    // "EGP 5,000" / "جنيه 5000": the currency said before the number, which is
    // exactly how the budget chips are written.
    /(?:egp|جنيه|ج م|le\b|usd|eur|sar|aed|gbp)\s*(\d[\d.,]*)\s*(مليون|million|الف|k|thousand)?/,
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

// Live EGP rates, cached for the session. A rate is never invented: the adapter
// is the only thing that can look one up, and when it has none the bot asks for
// the figure in EGP instead of guessing one.
const RATE_TTL_MS = 6 * 60 * 60 * 1000;
const rateCache = new Map();

const rateFor = async (code, io) => {
  const currency = String(code || "").toUpperCase();
  if (!currency || currency === "EGP") return 1;
  const cached = rateCache.get(currency);
  if (cached && Date.now() - cached.at < RATE_TTL_MS) return cached.rate;
  if (!io || typeof io.rateFor !== "function") return null;
  try {
    const rate = await io.rateFor(currency);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    rateCache.set(currency, { rate, at: Date.now() });
    return rate;
  } catch (err) {
    // Offline, blocked, or a bad payload is not a rate.
    return null;
  }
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
// before it can pick anything, so it is asked before area and budget. "kind"
// comes next: once the shopper named a section, the one question that makes
// the answer real is which kind of thing in it, and the chips for it are built
// from the section's own listings.
const SLOTS = {
  realestate: ["deal", "type", "kind", "location", "size", "rooms", "budget"],
  default: ["deal", "type", "kind", "location", "budget"],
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

// ================================ kinds ====================================
// What a section actually holds, in the shopper's words: a phone, a laptop, a
// PlayStation, a screen. These are read from the listings themselves (a kind is
// only offered when a listing carries it), so a chip always lands on results and
// the assistant never asks "which kind?" with an example nobody sells.
// `words` is matched against the shopper's normalized message and against the
// normalized title + description of a listing.
const KINDS = [
  // --- أجهزة إلكترونية
  { key: "phone", section: "electronics", ar: "تليفون", en: "Phone", words: /ايفون|iphone|جالاكسي|galaxy|سامسونج|samsung|موبايل|تليفون|هاتف|phone|شاومي|xiaomi|اوبو|oppo|هواوي|huawei|ريلمي|realme|نوكيا|nokia/ },
  { key: "laptop", section: "electronics", ar: "لابتوب", en: "Laptop", words: /لابتوب|لاب توب|لاب توب|ماك بوك|macbook|laptop|notebook|نوت بوك|ديل|dell|لينوفو|lenovo|hp/ },
  { key: "console", section: "electronics", ar: "بلايستيشن", en: "PlayStation", words: /بلايستيشن|playstation|ps5|ps4|اكس بوكس|xbox|نينتندو|nintendo|دراعين/ },
  { key: "screen", section: "electronics", ar: "شاشة", en: "Screen", words: /شاشه|شاشة|monitor|بوصه/ },
  { key: "audio", section: "electronics", ar: "سماعات", en: "Headphones", words: /سماعه|سماعات|هيدفون|ايربودز|airpods|headphone|earbuds/ },
  { key: "camera", section: "electronics", ar: "كاميرا", en: "Camera", words: /كاميرا|camera|كانون|canon|نيكون|dslr/ },
  { key: "tablet", section: "electronics", ar: "تابلت", en: "Tablet", words: /تابلت|تابليت|tablet|ايباد|ipad/ },
  { key: "smartwatch", section: "electronics", ar: "ساعة ذكية", en: "Smartwatch", words: /ساعه ذكيه|ساعه|watch/ },

  // --- عقارات
  { key: "flat", section: "realestate", ar: "شقة", en: "Flat", words: /شقه|apartment|flat/ },
  { key: "villa", section: "realestate", ar: "فيلا", en: "Villa", words: /فيلا|villa/ },
  { key: "chalet", section: "realestate", ar: "شاليه", en: "Chalet", words: /شاليه|chalet/ },
  { key: "studio", section: "realestate", ar: "استوديو", en: "Studio", words: /استوديو|studio/ },
  { key: "room", section: "realestate", ar: "غرفة", en: "Room", words: /غرفه|غرف|room/ },
  { key: "office", section: "realestate", ar: "مكتب إداري", en: "Office", words: /مكتب اداري|office/ },
  { key: "house", section: "realestate", ar: "منزل", en: "House", words: /منزل|بيت|house|townhouse/ },

  // --- سيارات (بالبراند، لأن ده اللي في العناوين فعلًا)
  { key: "toyota", section: "cars", ar: "تويوتا", en: "Toyota", words: /تويوتا|toyota/ },
  { key: "hyundai", section: "cars", ar: "هيونداي", en: "Hyundai", words: /هيونداي|hyundai/ },
  { key: "bmw", section: "cars", ar: "BMW", en: "BMW", words: /bmw/ },
  { key: "nissan", section: "cars", ar: "نيسان", en: "Nissan", words: /نيسان|nissan/ },
  { key: "skoda", section: "cars", ar: "سكودا", en: "Skoda", words: /سكودا|skoda/ },
  { key: "mitsubishi", section: "cars", ar: "ميتسوبيشي", en: "Mitsubishi", words: /ميتسوبيشي|mitsubishi/ },
  { key: "chevrolet", section: "cars", ar: "شيفروليه", en: "Chevrolet", words: /شيفروليه|chevrolet/ },
  { key: "porsche", section: "cars", ar: "بورش", en: "Porsche", words: /بورش|porsche/ },
  { key: "ford", section: "cars", ar: "فورد", en: "Ford", words: /فورد|ford/ },
  { key: "suzuki", section: "cars", ar: "سوزوكي", en: "Suzuki", words: /سوزوكي|suzuki/ },

  // --- أدوات منزلية
  { key: "pots", section: "home", ar: "حلل", en: "Cookware", words: /حلل|حله|طقم حلل|pot|pan/ },
  { key: "blender", section: "home", ar: "خلاط", en: "Blender", words: /خلاط|blender/ },
  { key: "oven", section: "home", ar: "فرن", en: "Oven", words: /فرن|oven/ },
  { key: "coffee", section: "home", ar: "ماكينة قهوة", en: "Coffee machine", words: /ماكينه قهوه|قهوه|espresso|coffee/ },
  { key: "fridge", section: "home", ar: "تلاجة", en: "Fridge", words: /تلاجه|ثلاجه|fridge/ },
  { key: "washer", section: "home", ar: "غسالة", en: "Washing machine", words: /غساله|washer/ },
  { key: "cooker", section: "home", ar: "بوتاجاز", en: "Cooker", words: /بوتاجاز|cooker|stove/ },
  { key: "microwave", section: "home", ar: "ميكروويف", en: "Microwave", words: /ميكروويف|microwave/ },
  { key: "ac", section: "home", ar: "تكييف", en: "Air conditioner", words: /تكييف|ac/ },
  { key: "vacuum", section: "home", ar: "مكنسة", en: "Vacuum", words: /مكنسه|vacuum/ },
  { key: "kettle", section: "home", ar: "غلاية", en: "Kettle", words: /غلايه|kettle/ },
  { key: "toaster", section: "home", ar: "توستر", en: "Toaster", words: /توستر|toaster/ },
  { key: "kitchen", section: "home", ar: "مطبخ", en: "Kitchen", words: /مطبخ|kitchen/ },

  // --- أثاث
  { key: "sofa", section: "furniture", ar: "كنبة", en: "Sofa", words: /كنبه|كنب|ركنه|sofa|couch/ },
  { key: "bed", section: "furniture", ar: "سرير", en: "Bed", words: /سرير|مرتبه|bed/ },
  { key: "dining", section: "furniture", ar: "سفرة", en: "Dining table", words: /سفره|dining/ },
  { key: "chair", section: "furniture", ar: "كرسي", en: "Chair", words: /كرسي|كراسي|chair/ },
  { key: "desk", section: "furniture", ar: "مكتب", en: "Desk", words: /مكتب|درج|desk/ },
  { key: "wardrobe", section: "furniture", ar: "دولاب", en: "Wardrobe", words: /دولاب|wardrobe/ },
  { key: "shelf", section: "furniture", ar: "مكتبة", en: "Shelves", words: /مكتبه|رفوف|shelf/ },
  { key: "mirror", section: "furniture", ar: "مرآة", en: "Mirror", words: /مرايا|مراه|mirror/ },

  // --- ملابس وأزياء
  { key: "tshirt", section: "clothes", ar: "تيشيرت", en: "T-shirt", words: /تيشيرت|tshirt|t shirt/ },
  { key: "jeans", section: "clothes", ar: "بنطلون", en: "Trousers", words: /بنطلون|جينز|jeans|pants/ },
  { key: "jacket", section: "clothes", ar: "جاكيت", en: "Jacket", words: /جاكيت|jacket/ },
  { key: "shoes", section: "clothes", ar: "حذاء", en: "Shoes", words: /حذاء|جزمه|صندل|shoes|sneakers/ },
  { key: "shirt", section: "clothes", ar: "قميص", en: "Shirt", words: /قميص|shirt/ },
  { key: "dress", section: "clothes", ar: "فستان", en: "Dress", words: /فستان|dress/ },
  { key: "suit", section: "clothes", ar: "بدلة", en: "Suit", words: /بدله|suit/ },
  { key: "bag", section: "clothes", ar: "شنطة", en: "Bag", words: /شنطه|bag/ },
  { key: "watch", section: "clothes", ar: "ساعة", en: "Watch", words: /ساعه|watch/ },
  { key: "glasses", section: "clothes", ar: "نضارة", en: "Glasses", words: /نضاره|نظاره|glasses/ },

  // --- عناية شخصية
  { key: "perfume", section: "beauty", ar: "عطر", en: "Perfume", words: /عطر|perfume/ },
  { key: "makeup", section: "beauty", ar: "مكياج", en: "Makeup", words: /مكياج|makeup|باليت|روج/ },
  { key: "skincare", section: "beauty", ar: "عناية بالبشرة", en: "Skincare", words: /بشره|skincare|كريم/ },
  { key: "hair", section: "beauty", ar: "عناية بالشعر", en: "Hair", words: /شعر|شامبو|سشوار|بروتين|hair/ },
  { key: "shaving", section: "beauty", ar: "حلاقة", en: "Shaving", words: /حلاقه|shav/ },

  // --- رياضة
  { key: "ball", section: "sports", ar: "كورة", en: "Ball", words: /كره|كورة|football|basketball|ball/ },
  { key: "bike", section: "sports", ar: "دراجة", en: "Bike", words: /دراجه|عجله|bike|bicycle/ },
  { key: "weights", section: "sports", ar: "أثقال", en: "Weights", words: /اثقال|دمبل|باربل|جيم|dumbbell|gym|بار/ },
  { key: "treadmill", section: "sports", ar: "مشاية", en: "Treadmill", words: /مشايه|سير كهربائي|treadmill/ },
  { key: "tennis", section: "sports", ar: "تنس", en: "Tennis", words: /تنس|tennis|راكيت/ },
  { key: "yoga", section: "sports", ar: "يوجا", en: "Yoga", words: /يوجا|yoga/ },
  { key: "boxing", section: "sports", ar: "بوكسنج", en: "Boxing", words: /بوكسنج|boxing|جوانتي/ },
];

const kindByKey = (key) => KINDS.find((kind) => kind.key === key) || null;

// The kind the shopper asked for, in the section they are already in. Nothing
// is read as a kind until a section is settled: "مكتب" is furniture here and a
// real-estate office there, and guessing which would be a wrong answer.
const kindFor = (text, criteria) => {
  const section = (criteria && criteria.categoryKey) || "";
  if (!section) return null;
  const value = normalize(text);
  return (
    KINDS.find(
      (kind) => kind.section === section && kind.words.test(value)
    ) || null
  );
};

const kindMatches = (product, key) => {
  const kind = kindByKey(key);
  if (!kind) return true;
  return kind.words.test(String(product._text || normalize(product.title || "")));
};

// The kinds that really exist in this section, most common first. Two at least:
// one chip is not a question.
const kindsIn = (catalog, criteria) => {
  const section = (criteria && criteria.categoryKey) || "";
  if (!section || !catalog) return [];
  const counts = new Map();
  catalog.products.forEach((product) => {
    if (product._categoryKey !== section) return;
    if (criteria.deal && !offersDeal(product, criteria.deal)) return;
    KINDS.filter((kind) => kind.section === section).forEach((kind) => {
      if (!kind.words.test(product._text)) return;
      counts.set(kind.key, (counts.get(kind.key) || 0) + 1);
    });
  });
  const list = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => kindByKey(key))
    .filter(Boolean);
  return list.length >= 2 ? list : [];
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
// The engine never fetches. The adapter hands it the marketplace's own rows —
// products and categories exactly as the API or Supabase returns them, the
// whole catalogue and not its first page — and this turns them into the one
// shape the ranking reads. Paging, caching and the network belong to the
// adapter; this function is pure and can be called as often as wanted.

const categoryKeyFor = (category) => {
  const title = normalize(category?.title || "");
  const hit = TYPE_MAP.find((entry) =>
    entry.titleHints.some((hint) => title.includes(normalize(hint)))
  );
  return hit ? hit.key : "";
};

export const normalizeCatalog = (raw) => {
  const items = Array.isArray(raw && raw.products) ? raw.products : [];
  const categories = Array.isArray(raw && raw.categories) ? raw.categories : [];

  const seen = new Set();
  const unique = items.filter((product) => {
    const key = product.productId ?? product.id ?? product.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const keyById = {};
  categories.forEach((category) => {
    keyById[String(category.id)] = categoryKeyFor(category);
  });

  const products = unique.map((product) => {
    const text = normalize(`${product.title || ""} ${product.desc || product.description || ""}`);
    const categoryKey =
      keyById[String(product.category_id)] ||
      keyById[String(product.category?.id)] ||
      (extractType(product.title)?.key ?? "");
    return {
      ...product,
      _text: text,
      _categoryKey: categoryKey,
      // A database row can carry the numbers directly; the description is the
      // fallback for catalogs that only have free text.
      _rooms:
        Number(product.rooms) > 0 ? Number(product.rooms) : extractRooms(text),
      _size:
        Number(product.size_m2) > 0
          ? Number(product.size_m2)
          : extractSize(text),
      _city: normalize(product.city || ""),
    };
  });

  return {
    products,
    categories,
    cities: citiesFrom(unique),
  };
};

// ============================== the session ================================

export const createSession = (lang = "ar") => ({
  // The language the site is in is the language the assistant starts in. A
  // number or a chip carries no language of its own, so without this seed an
  // English visitor who taps "10000" was answered in Arabic: the turn fell back
  // to the session's language, which used to be Arabic no matter what.
  lang: lang === "en" ? "en" : "ar",
  criteria: {
    categoryKey: null,
    typeWord: "",
    // The kind of thing inside the section (a phone, a laptop, a flat), read
    // from the section's own listings.
    kind: null,
    kindLabel: "",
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
  anyOk: false,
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
  // Every listing id already put on his screen this conversation. A card is
  // never drawn twice: not after "more", not after a new search that lands on
  // the same rows, and not in the "closest in the section" fallback.
  seenIds: [],
  // Every card this conversation has ever drawn, independent of the current
  // criteria: a listing is never shown twice, whatever the search does.
  sentIds: [],
  // The last sentence the bot sent, so the next one is never the same words,
  // and the sentences before it, so a conversation never loops back onto one.
  lastReplyText: "",
  saidTexts: [],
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

// "أي حاجة للإيجار" is not a kind, it is him saying he has no preference about
// the kind. isSkip only matches a whole message, so this one looks inside it.
const saysAny = (value) =>
  /(اي حاج|أي حاج|اي نوع|أي نوع|مش مهم|مش فارق|مش فارقه|anything|any kind|no preference|doesn t matter|doesnt matter)/.test(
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

// A row can be offered more than one way ("buy,swap"); the list endpoint sends
// that as both `deal` and `deals`. Every way it is offered has to count, or a
// swap-capable listing is invisible to a swap search.
const dealKindsOf = (product) => {
  const list = Array.isArray(product && product.deals)
    ? product.deals
    : String((product && product.deal) || "").split(",");
  const kinds = [];
  list.forEach((value) => {
    const kind = String(value || "").trim().toLowerCase();
    if (DEAL_KEYS.includes(kind) && !kinds.includes(kind)) kinds.push(kind);
  });
  if (kinds.length) return kinds;
  return [isRental(product) ? "rent" : "buy"];
};

// The way a card talks about it: the first one the listing is offered as.
const dealOf = (product) => dealKindsOf(product)[0];

// Is this listing offered the way the shopper asked for? A listing that is both
// for sale and for swap answers both.
const offersDeal = (product, kind) => !kind || dealKindsOf(product).includes(kind);

// The criteria the user actually set, in the order the bot asks for them.
export const activeCriteria = (criteria) => {
  const keys = [];
  if (criteria.categoryKey || criteria.typeWord) keys.push("type");
  if (criteria.kind) keys.push("kind");
  if (criteria.location) keys.push("location");
  if (criteria.size != null) keys.push("size");
  if (criteria.rooms != null) keys.push("rooms");
  if (criteria.budget != null) keys.push("budget");
  if (criteria.deal) keys.push("deal");
  return keys;
};

const CRITERION_LABEL = {
  type: { ar: "النوع", en: "type" },
  kind: { ar: "الحاجة نفسها", en: "the kind of thing" },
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

  // Kind: the thing itself inside the section (a phone, not any electronics).
  // It is a hard gate for a real match, the same way the section is: a flat is
  // never answered with a phone.
  if (criteria.kind) {
    checked.push("kind");
    met.kind = kindMatches(product, criteria.kind);
    if (met.kind && criteria.kindLabel) {
      note(`فيه ${criteria.kindLabel}`, `a ${criteria.kindLabel}`);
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
    if (offersDeal(product, "swap")) {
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
    met.deal = offersDeal(product, criteria.deal);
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
  askKind: {
    ar: "تحب إيه بالظبط في {section}؟",
    en: "What exactly in {section}?",
  },
  askKindGeneric: {
    ar: "تحب إيه بالظبط؟",
    en: "What exactly are you after?",
  },
  noSuchKind: {
    ar: "مفيش عندنا «{word}» في {section}، بس عندنا حاجات تانية فيه. تحب تدور على إيه؟",
    en: "We don't have \"{word}\" in {section}, but there is plenty else in it. What should I look for?",
  },
  sectionsList: {
    ar: "دي الأقسام اللي عندنا. تحب تدور في أنهي واحد؟",
    en: "These are our sections. Which one should I look in?",
  },
  kindHere: {
    ar: "دي {hits} عندنا في {section}:",
    en: "Here {isare} {hits} we have in {section}:",
  },
  closestInSection: {
    ar: "مفيش حاجة مطابقة بالظبط في {section}، بس عندنا {things} في نفس القسم. دي أقربهم للي طلبته:",
    en: "Nothing matches that exactly in {section}, but we have {things} in the same section. These are the closest:",
  },
  // When the section really holds nothing under his conditions, saying "we have
  // 0 listings" is nonsense. Say what is missing and offer what exists.
  nothingInSection: {
    ar: "مفيش {section} {deal} دلوقتي خالص. تحب أوريك اللي متاح للبيع أو للإيجار؟",
    en: "There is nothing {deal} in {section} right now. Want to see what is for sale or for rent?",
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
    ar: "لقيت {products} للي طلبته:",
    en: "I found {products} what you asked for:",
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
  allSeen: {
    ar: "دي كل الحاجات اللي عندي في الاتجاه ده، وكلها معروضة عليك فوق. تحب نغيّر النوع، ولا المكان، ولا نبدأ من جديد؟",
    en: "That is everything I have in that direction, and you have seen all of it above. Change the kind, the place, or start over?",
  },
  nothing: {
    ar: "مفيش حاجة مناسبة دلوقتي. تحب نغيّر النوع ولا المنطقة؟",
    en: "I can't find anything suitable right now. Shall we change the type or the area?",
  },
  noMatch: {
    ar: "مش لاقي حاجة مظبوطة على كل اللي طلبته. أقرب حاجة عندنا بتغطي {best} من {total} — تحب أوريك {options}؟",
    en: "I couldn't find anything that fits everything you asked. The closest covers {best} of {total} — want to see {options}?",
  },
  nearbyGov: {
    ar: "مفيش في {place} نفسها، بس في {gov} عندنا {options}. تحب أوريك؟",
    en: "Nothing in {place} itself, but there {isare} {options} in {gov}. Want to see them?",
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
    ar: "في {options} من طلبك:",
    en: "Here {isare} {options} to what you asked:",
  },
  noType: {
    ar: "مفيش عندنا {type} دلوقتي. تحب نغيّر طريقة العرض ولا ندور في منطقة تانية؟",
    en: "We don't have {type} right now. Want to change the way of dealing, or look in another area?",
  },
  noDeal: {
    ar: "مفيش عندنا {type} {deal} دلوقتي. تحب نغيّر طريقة العرض ولا ندور في منطقة تانية؟",
    en: "We don't have {type} {deal} right now. Want to change the way of dealing, or look in another area?",
  },
  noDealArea: {
    ar: "مفيش {type} {deal} في {location} دلوقتي، بس عندنا {type} {deal} في محافظات تانية. تحب أوسّع البحث؟",
    en: "No {type} {deal} in {location} right now, but there are some in other governorates. Shall I search wider?",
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

// ============================ counting words ==============================
// Arabic counts a thing in four ways: one, two, a handful, and a crowd. A bare
// number dropped into one fixed plural is how "1 اختيارات" reached the shopper,
// so every count that a shopper reads is built here instead of in the template.
const plural = (n, lang, forms) => {
  const count = Math.abs(Number(n) || 0);
  if (lang !== "ar") {
    return (count === 1 ? forms.en.one : forms.en.other).replace("{n}", count);
  }
  if (count === 1) return forms.ar.one;
  if (count === 2) return forms.ar.two;
  if (count >= 3 && count <= 10) return forms.ar.few.replace("{n}", count);
  return forms.ar.many.replace("{n}", count);
};

// "اختيار واحد قريب" / "اختيارين قريبين" / "3 اختيارات قريبة" / "12 اختيار قريب"
const CLOSE_OPTIONS = {
  ar: {
    one: "اختيار واحد قريب",
    two: "اختيارين قريبين",
    few: "{n} اختيارات قريبة",
    many: "{n} اختيار قريب",
  },
  en: { one: "1 close option", other: "{n} close options" },
};

// "منتج واحد مناسب" / "منتجين مناسبين" / "6 منتجات مناسبة" / "22 منتج مناسب"
const PRODUCTS_FOUND = {
  ar: {
    one: "منتج واحد مناسب",
    two: "منتجين مناسبين",
    few: "{n} منتجات مناسبة",
    many: "{n} منتج مناسب",
  },
  en: { one: "1 product that fits", other: "{n} products that fit" },
};

const isAre = (n) => (Number(n) === 1 ? "is" : "are");

// "حاجة واحدة" / "حاجتين" / "4 حاجات" / "14 حاجة"
const THINGS_IN_SECTION = {
  ar: { one: "حاجة واحدة", two: "حاجتين", few: "{n} حاجات", many: "{n} حاجة" },
  en: { one: "1 listing", other: "{n} listings" },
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
        offersDeal(product, kind)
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
  if (slot === "kind") {
    // Only the kinds that really have listings in this section right now, so
    // every chip lands on results.
    const kinds = kindsIn(catalog, criteria).slice(0, 6);
    return kinds.map((kind) => (lang === "ar" ? kind.ar : kind.en));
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
          (!criteria.deal || offersDeal(product, criteria.deal))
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
  // He already said "anything": only the two things a search cannot do without
  // (what, and how it is dealt) are still worth asking, and both were answered
  // in the same sentence more often than not.
  if (session.anyOk) {
    // He said "anything": only the section itself is still worth pinning down.
    // Buy/rent is not asked after that — the results show whatever the section
    // holds, which is exactly what "أي حاجة" asked for.
    if (!session.criteria.categoryKey && !session.criteria.typeWord) return "type";
    return null;
  }
  const slots = slotsFor(session.criteria.categoryKey, catalog);
  const { criteria, skipped } = session;
  return (
    slots.find((slot) => {
      if (slot === "type") return !criteria.categoryKey && !criteria.typeWord;
      if (skipped[slot]) return false;
      if (slot === "deal") {
        // A section that is only ever sold (or only ever rented) needs no
        // question: the answer is the same either way, so take it and show the
        // results instead of asking him to confirm the only option.
        if (!criteria.deal) {
          const ways = dealsIn(catalog, criteria);
          if (ways.length === 1) {
            criteria.deal = ways[0];
            return false;
          }
        }
        return !criteria.deal;
      }
      // The kind question is only asked when the section really holds more
      // than one kind of thing.
      if (slot === "kind")
        return Boolean(criteria.categoryKey) && !criteria.kind && kindsIn(catalog, criteria).length > 0;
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
  // Count the question where it is actually produced. The counter used to be
  // incremented somewhere else, and a path that returned early left it at zero,
  // so the same question could be asked forever.
  session.asked = session.asked || {};
  session.asked[slot] = (session.asked[slot] || 0) + 1;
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
  if (slot === "kind") {
    const section = session.criteria.typeLabel || "";
    return {
      text: section ? say("askKind", lang, { section }) : say("askKindGeneric", lang),
      chips,
      slot,
    };
  }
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

// What he is looking for, as one string. When it changes, everything he was
// shown belongs to the old question: a new direction (rentals instead of swaps,
// a different area) has to be able to draw those listings again, or the bot
// answers "these are the ones above" to a question it never answered.
const criteriaKey = (session) => {
  const c = (session && session.criteria) || {};
  return [c.categoryKey, c.kind, c.deal, c.location, c.budget, c.rooms, c.size]
    .filter((value) => value !== undefined && value !== null && value !== "")
    .join("|");
};

const seenIdsFor = (session) =>
  session && session.seenKey === criteriaKey(session) ? session.seenIds || [] : [];

const resultReplies = (session, lang) => {
  const ranked = session.matched || [];
  const seen = new Set(seenIdsFor(session).map(String));
  // Whatever is already on his screen stays there. "More" is therefore just
  // the next three of what is left, and a search that lands on the same rows
  // again cannot redraw them.
  const everSent = new Set((session.sentIds || []).map(String));
  const fresh = ranked.filter(
    (entry) =>
      !seen.has(String(idOf(entry.product))) &&
      !everSent.has(String(idOf(entry.product)))
  );
  const batch = fresh.slice(0, 3);

  if (!batch.length) {
    // Nothing new to draw: say it in words he has not just read, and leave him
    // a way forward instead of the same card again.
    return [
      {
        text: ranked.length ? say("allSeen", lang) : say("noMore", lang),
        chips: [say("restartChip", lang)],
      },
    ];
  }

  const alreadyShown = session.shown || 0;
  session.seenIds = [
    ...seenIdsFor(session),
    ...batch.map((entry) => String(idOf(entry.product))),
  ];
  session.seenKey = criteriaKey(session);
  session.sentIds = [
    ...(session.sentIds || []),
    ...batch.map((entry) => String(idOf(entry.product))),
  ];
  session.shown = alreadyShown + batch.length;

  let intro;
  if (alreadyShown > 0) intro = say("more", lang);
  else if (session.mode === "alternatives")
    intro = say("alternatives", lang, {
      options: plural(batch.length, lang, CLOSE_OPTIONS),
      isare: isAre(batch.length),
    });
  else if (session.mode === "other")
    intro = say("otherCategories", lang, {
      n: batch.length,
      type: session.criteria.typeLabel || session.criteria.typeWord,
    });
  // The number in the sentence is the number that really matched, not the
  // three on screen: "لقيت 1" over a section full of matches is a lie he
  // caught, and the rest are one «نتائج أكتر» away.
  else if (ranked.length === 1) intro = say("foundOne", lang);
  else
    intro = say("found", lang, {
      products: plural(ranked.length, lang, PRODUCTS_FOUND),
    });

  // The same opening sentence twice in a row reads like a stuck machine, even
  // when the cards under it are new.
  if (intro === String(session.lastReplyText || "")) {
    intro =
      lang === "ar"
        ? `و دول كمان ${batch.length} من اللي عندنا:`
        : `And these ${batch.length} more from what we have:`;
  }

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
    session.shown = 0;
    return resultReplies(session, lang);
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
          options: plural(Math.min(3, sameArea.length), lang, CLOSE_OPTIONS),
          isare: isAre(Math.min(3, sameArea.length)),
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
          options: plural(Math.min(3, sameGov.length), lang, CLOSE_OPTIONS),
          isare: isAre(Math.min(3, sameGov.length)),
        }),
        chips: [say("nearbyChip", lang), say("restartChip", lang)],
      },
    ];
  }

  // Nothing at all of that kind in the area he named. Widening the search is
  // his call, so it is offered as a question and never done on its own.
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

  // Other sections are never offered as a substitute for the one he asked
  // about: the answer either stays inside his section, or goes back to the list
  // of sections as a question with the real sections as chips. It is never a
  // page of another section's listings.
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
                offersDeal(product, kind)
            )
        )
      : [];

  if (session.criteria.deal && typeExists) {
    // The section holds what he wants, just not in the area he named. That is a
    // question about the area, not a "we don't have it": widening is his call.
    const elsewhere =
      session.criteria.location &&
      catalog.products.some(
        (product) =>
          (!session.criteria.categoryKey ||
            product._categoryKey === session.criteria.categoryKey) &&
          offersDeal(product, session.criteria.deal) &&
          !locationMatches(product, session.criteria)
      );
    if (elsewhere) {
      session.pending = "widen";
      return [
        {
          text: say("noDealArea", lang, {
            type: typeLabel,
            deal: DEAL_WORD[session.criteria.deal][lang],
            location:
              session.criteria.locationLabel || session.criteria.location,
          }),
          chips: [say("widenChip", lang), say("restartChip", lang)],
        },
      ];
    }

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

  // The section itself holds nothing that fits at all.
  if (typeExists) return sectionListReply(lang, catalog);
  return [
    {
      text: say("noType", lang, { type: typeLabel }),
      chips: [say("restartChip", lang)],
    },
  ];
};

// "Which section?" with the marketplace's own section titles as chips.
const sectionListReply = (lang, catalog) => [
  {
    text: say("sectionsList", lang),
    chips: chipsFor("type", catalog, {}, lang),
  },
];

const showAlternatives = (session, lang) => {
  const list = session.alternatives || [];
  if (!list.length) return [{ text: say("nothing", lang) }];
  session.mode = "alternatives";
  session.pending = null;
  session.matched = list;
  session.shown = 0;
  return resultReplies(session, lang);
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
const applyExtraction = async (session, rawText, catalog, io) => {
  const criteria = session.criteria;
  const text = normalize(rawText);
  const slot = nextSlot(session, catalog);
  const overwrite = Boolean(session.matched);

  // A whole-message "not important" / "any" skips the current question.
  if (slot && isSkip(text)) {
    session.skipped[slot] = true;
    // A whole-message "أي حاجة" means the same as one inside a sentence: stop
    // asking. Without this the next question still came.
    session.anyOk = true;
    return { extracted: true, conversion: null, conversionFailed: null };
  }

  // "أي حاجة للإيجار" carries a deal as well as "no preference", so it is not a
  // whole-message skip: the question on the table is dropped and the rest of the
  // sentence is still read. This is what stops any question — the kind, the
  // area, the budget — repeating when he has already said he does not mind.
  if (saysAny(text)) {
    // "أي حاجة" ends the questions: whatever is on the table is dropped, and so
    // is every question after it. He said he does not mind; asking again is what
    // made the same question come back turn after turn.
    session.anyOk = true;
    if (slot) session.skipped[slot] = true;
  }

  let extracted = false;
  // A budget said in another currency, once it is turned into EGP, and the one
  // that could not be (no live rate), so the reply can say the first and ask
  // for the second.
  let conversion = null;
  let conversionFailed = null;

  const type = extractType(rawText);
  if (type && (overwrite || !criteria.categoryKey || criteria.categoryKey !== type.key)) {
    // Naming a thing from another section moves the conversation to that
    // section: his new words win over the one he was in, and the kind goes with
    // the old section.
    if (criteria.categoryKey !== type.key) {
      criteria.kind = null;
      criteria.kindLabel = "";
    }
    criteria.categoryKey = type.key;
    criteria.typeWord = type.word;
    criteria.typeLabel = labelForType(type.key, catalog, type.word);
    extracted = true;
  }

  // The kind inside the section (a laptop, a flat). Read only once a section is
  // settled, so "مكتب" means furniture in أثاث and an office in عقارات.
  const kind = kindFor(rawText, criteria);
  if (kind && (overwrite || !criteria.kind)) {
    criteria.kind = kind.key;
    criteria.kindLabel = session.lang === "en" ? kind.en : kind.ar;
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
      const rate = await rateFor(money.currency, io);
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
  // A short answer to "which area?" is taken as the place, but only when it
  // reads like one: any word at all here is how "نت" became an area nobody
  // lives in.
  if (
    !extracted &&
    pending === "location" &&
    text.length <= 40 &&
    !/\d/.test(text) &&
    governorateFor(text)
  ) {
    criteria.location = text;
    criteria.locationLabel = String(rawText).trim();
    criteria.locationGov = governorateFor(text);
    extracted = true;
  }
  // "خليها 10000" refines the price once results are on screen. Only a number
  // said on its own counts: "لأنوس 2030" is a car and a year, not a budget, and
  // reading it as one put a 2,030 EGP ceiling on a car search.
  if (
    !extracted &&
    overwrite &&
    !pending &&
    /^\s*(?:حوالي|خليها|خليها|ب|في حدود|لحد)?\s*\d{3,}\s*(?:جنيه|ج م|egp)?\s*$/i.test(text)
  ) {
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
// A word the shopper typed that is not one of the section's kinds may still be
// a real thing we sell ("لانوس", "كورولا", "آيفون"): look for it in the titles
// and descriptions before telling him we do not have it.
const productsNamedLike = (session, catalog, text) => {
  const wanted = normalize(text)
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
  if (!wanted.length) return [];
  return (catalog.products || []).filter((product) => {
    if (
      session.criteria.categoryKey &&
      product._categoryKey !== session.criteria.categoryKey
    ) {
      return false;
    }
    if (session.criteria.deal && !offersDeal(product, session.criteria.deal)) {
      return false;
    }
    const haystack = normalize(`${product.title || ""} ${product.description || ""}`);
    return wanted.some((word) => haystack.includes(word));
  });
};

const rulesHandle = async (session, rawText, catalog, io) => {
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
    anyOk: session.anyOk,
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
  if (isAlternativesRequest(value) && next.alternatives && next.alternatives.length) {
    return { session: next, replies: showAlternatives(next, lang) };
  }
  // "Show me other sections" is answered with the sections themselves, never
  // with another section's listings.
  if (isOtherCategoriesRequest(value)) {
    return { session: { ...next, pending: null }, replies: sectionListReply(lang, catalog) };
  }

  // "more" after results: the next three, same criteria, same mode.
  if (isMore(value) && next.matched && next.matched.length) {
    const replies = resultReplies(next, lang);
    return { session: next, replies };
  }

  const applied = await applyExtraction(next, text, catalog, io);
  const extracted = applied.extracted;

  // "ايه اللي موجود؟" asks to see the section, and is never an unknown kind.
  const asksWhatsThere = /^(ايه اللي موجود|ايه الموجود|الموجود ايه|عندك ايه|عندكم ايه|ايه عندكم|ايه عندك|وريني الموجود|what do you have|what is available|what s available)$/.test(
    value
  );

  // The bot offers «تحب نغيّر النوع، ولا المكان» in its own words; typing that
  // back has to work. It was falling through to the next question instead.
  if (
    /^(اغير النوع|أغير النوع|غير النوع|غيّر النوع|اغير نوع|نوع تاني|حاجة تانية|حاجه تانيه|change the kind|another kind)$/.test(
      value
    ) &&
    next.criteria.categoryKey
  ) {
    const nextKind = {
      ...next,
      criteria: { ...next.criteria, kind: null, kindLabel: "" },
      skipped: { ...next.skipped, kind: false },
      asked: { ...next.asked, kind: 0 },
      matched: null,
      shown: 0,
      pending: null,
    };
    return {
      session: nextKind,
      replies: [askReply(nextKind, catalog, "kind")],
      conversion: applied.conversion,
    };
  }

  if (
    /^(اغير المكان|أغير المكان|غير المكان|غيّر المكان|مكان تاني|منطقة تانية|منطقه تانيه|change the place|another place)$/.test(
      value
    ) &&
    next.criteria.categoryKey
  ) {
    const nextPlace = {
      ...next,
      criteria: {
        ...next.criteria,
        location: "",
        locationLabel: "",
        locationGov: "",
      },
      skipped: { ...next.skipped, location: false },
      asked: { ...next.asked, location: 0 },
      matched: null,
      shown: 0,
      pending: null,
    };
    return {
      session: nextPlace,
      replies: [askReply(nextPlace, catalog, "location")],
      conversion: applied.conversion,
    };
  }

  // A name, not a place: "في لانوس؟" was stored as an area called لانوس and
  // every search afterwards was filtered by it. When the word is not a known
  // city and real listings carry it, answer with those listings instead.
  if (
    next.criteria.location &&
    !(catalog.cities || []).some(
      (city) => city.norm === normalize(next.criteria.location)
    )
  ) {
    // Only the place word itself is looked up as a product name. Passing the
    // whole sentence let an ordinary word like "شقة" match the listings, so a
    // place the catalogue does not cover ("في اسوان") came back as Cairo flats.
    const namedByWord = productsNamedLike(next, catalog, next.criteria.location);
    if (namedByWord.length) {
      const found = {
        ...next,
        criteria: {
          ...next.criteria,
          location: "",
          locationLabel: "",
          locationGov: "",
          kind: null,
          kindLabel: "",
        },
        shown: 0,
        pending: null,
      };
      const sub = { ...catalog, products: namedByWord };
      return {
        session: found,
        replies: finishSearch(found, sub, lang),
        conversion: applied.conversion,
      };
    }
  }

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

  // The kind question is asked once. A word that names nothing we sell in the
  // section is answered honestly the second time instead of being repeated as
  // "I didn't get that", and the question is dropped on the third try so the
  // conversation moves on to the area instead of looping.
  if (asksWhatsThere && next.criteria.categoryKey) {
    const sectionPool = (catalog.products || []).filter(
      (product) =>
        product._categoryKey === next.criteria.categoryKey &&
        (!next.criteria.deal || offersDeal(product, next.criteria.deal))
    );
    if (sectionPool.length) {
      const shown = {
        ...next,
        criteria: { ...next.criteria, kind: null, kindLabel: "" },
        skipped: { ...next.skipped, kind: true },
        shown: 0,
        pending: null,
      };
      const sub = { ...catalog, products: sectionPool };
      return {
        session: shown,
        replies: finishSearch(shown, sub, lang),
        conversion: applied.conversion,
      };
    }
  }

  if (slot === "kind" && (next.asked.kind || 0) >= 1) {
    // The word he typed may be a real thing we sell rather than one of the
    // section's kinds: "لانوس" and "كورولا" are cars, not categories. Look for
    // it in the listings themselves before telling him we do not have it.
    const wordHit = productsNamedLike(next, catalog, text);
    if (wordHit.length) {
      const found = {
        ...next,
        skipped: { ...next.skipped, kind: true },
        criteria: { ...next.criteria, kind: null, kindLabel: "" },
        shown: 0,
        pending: null,
      };
      const sub = { ...catalog, products: wordHit };
      return {
        session: found,
        replies: finishSearch(found, sub, lang),
        conversion: applied.conversion,
      };
    }
    // The word named nothing we sell: it must not stay in the criteria, or every
    // later search is filtered by a word that matches nothing.
    next.criteria.kind = null;
    next.criteria.kindLabel = "";
    next.skipped.kind = true;
    next.asked.kind = (next.asked.kind || 0) + 1;
    if (next.asked.kind >= 3) {
      next.skipped.kind = true;
      const after = nextSlot(next, catalog);
      return {
        session: next,
        replies: after
          ? [askReply(next, catalog, after)]
          : finishSearch(next, catalog, lang),
        conversion: applied.conversion,
      };
    }
    return {
      session: next,
      replies: [
        {
          text: say("noSuchKind", lang, {
            word: text.split(/\s+/).slice(0, 3).join(" "),
            section: next.criteria.typeLabel || "",
          }),
          chips: chipsFor("kind", catalog, next.criteria, lang),
        },
      ],
      conversion: applied.conversion,
    };
  }

  // A name he typed ("لانوس") is answered with the listings that carry it,
  // whatever question the engine was about to ask next.
  // A car model is not a place: "في لانوس؟" was being read as an area called
  // لانوس, and every later search was filtered by it. If the word names real
  // listings and is not a known city, it is the thing he wants, not where.
  if (
    next.criteria.location &&
    !(catalog.cities || []).some(
      (city) => city.norm === normalize(next.criteria.location)
    )
  ) {
    // Only the place word itself is looked up as a product name. Passing the
    // whole sentence let an ordinary word like "شقة" match the listings, so a
    // place the catalogue does not cover ("في اسوان") came back as Cairo flats.
    const namedByWord = productsNamedLike(next, catalog, next.criteria.location);
    if (namedByWord.length && namedByWord.length < (catalog.products || []).length) {
      const found = {
        ...next,
        criteria: {
          ...next.criteria,
          location: "",
          locationLabel: "",
          locationGov: "",
          kind: null,
          kindLabel: "",
        },
        shown: 0,
        pending: null,
      };
      const sub = { ...catalog, products: namedByWord };
      return {
        session: found,
        replies: finishSearch(found, sub, lang),
        conversion: applied.conversion,
      };
    }
  }

  if (slot && next.criteria.categoryKey && !asksWhatsThere) {
    const named = productsNamedLike(next, catalog, text);
    if (named.length && named.length < (catalog.products || []).length) {
      const found = {
        ...next,
        criteria: { ...next.criteria, kind: null, kindLabel: "" },
        shown: 0,
        pending: null,
      };
      const sub = { ...catalog, products: named };
      return {
        session: found,
        replies: finishSearch(found, sub, lang),
        conversion: applied.conversion,
      };
    }
  }

  if (slot && next.criteria.categoryKey && !asksWhatsThere) {
    const named = productsNamedLike(next, catalog, text);
    if (!named.length && !extracted && next.criteria.kind && !/\d/.test(text)) {
      return {
        session: {
          ...next,
          criteria: { ...next.criteria, kind: null, kindLabel: "" },
          skipped: { ...next.skipped, kind: true },
        },
        replies: [
          {
            text: say("noSuchKind", lang, {
              word: text.split(/\s+/).slice(0, 3).join(" "),
              section: next.criteria.typeLabel || "",
            }),
            chips: chipsFor("kind", catalog, next.criteria, lang),
          },
        ],
        conversion: applied.conversion,
      };
    }
  }

  // "ايه اللي موجود؟" is a request to see the section, not an answer to the
  // budget question: show what is really there instead of asking for a number.
  if (
    slot &&
    next.criteria.categoryKey &&
    /^(ايه اللي موجود|ايه الموجود|الموجود ايه|عندك ايه|عندكم ايه|ايه عندكم|ايه عندك|وريني الموجود|what do you have|what is available|what s available)$/.test(
      value
    )
  ) {
    const pool = (catalog.products || []).filter(
      (product) =>
        product._categoryKey === next.criteria.categoryKey &&
        (!next.criteria.deal || offersDeal(product, next.criteria.deal))
    );
    if (pool.length) {
      const shown = { ...next, shown: 0, pending: null };
      const sub = { ...catalog, products: pool };
      return {
        session: shown,
        replies: finishSearch(shown, sub, lang),
        conversion: applied.conversion,
      };
    }
  }

  if (slot) {
    // A question asked twice without an answer is dropped rather than asked a
    // third time: a loop is worse than a result he did not narrow down.
    if ((next.asked[slot] || 0) >= 2) {
      next.skipped[slot] = true;
      const after = nextSlot(next, catalog);
      return {
        session: next,
        replies: after
          ? [askReply(next, catalog, after)]
          : finishSearch(next, catalog, lang),
        conversion: applied.conversion,
      };
    }
    // Asked once already and his answer moved nothing: ask the next thing
    // instead of the same question again. Repeating a question is what made the
    // box feel like it was not listening.
    if ((next.asked[slot] || 0) > 0) {
      next.skipped[slot] = true;
      const moved = nextSlot(next, catalog);
      return {
        session: next,
        replies: moved
          ? [askReply(next, catalog, moved)]
          : finishSearch(next, catalog, lang),
        conversion: applied.conversion,
      };
    }
    // askReply owns the counter increment; do not increment it here as well.
    const replies = [askReply(next, catalog, slot)];
    return { session: next, replies, conversion: applied.conversion };
  }

  // Every criterion the bot needs is collected: rank and answer.
  return {
    session: next,
    replies: finishSearch(next, catalog, lang),
    conversion: applied.conversion,
  };
};

// The sentence used when there is genuinely nothing new to say: it names the
// three ways forward instead of repeating the last answer.
const stuckReply = (lang) => {
  const ar = lang === "ar";
  return {
    text: ar
      ? "خلصت كل اللي عندي في الاتجاه ده. تحب نغيّر النوع، ولا المكان، ولا نبدأ من جديد؟"
      : "That is everything I have in this direction. Change the kind, the place, or start over?",
    chips: ar ? ["ابدأ من جديد", "قسم تاني"] : ["Start over", "Another section"],
    results: [],
  };
};

// The same answer twice in a row is the worst thing this bot can do: he asks
// again, gets the identical sentence, and it reads as if nothing he says is
// heard. When that happens the narrowest thing he chose is dropped and the
// search widens, so the second reply is always a different one.
// A sentence he has already read is as bad as a card he has already seen. The
// session remembers what was said and what was drawn, and a repeat is answered
// with real listings from the section that are still unseen — never with the
// same words, never with the same card.
const freshFromSection = (session, catalog, lang) => {
  const section = session.criteria && session.criteria.categoryKey;
  if (!section || !catalog) return null;
  const seen = new Set(seenIdsFor(session).map(String));
  const everSent = new Set((session.sentIds || []).map(String));
  const pool = catalog.products.filter(
    (product) =>
      product._categoryKey === section &&
      !seen.has(String(idOf(product))) &&
      !everSent.has(String(idOf(product)))
  );
  if (!pool.length) return null;
  const cards = pool.slice(0, 3);
  const sectionLabel =
    session.criteria.typeLabel || session.criteria.typeWord || "";
  const openers =
    lang === "ar"
      ? [
          `دي حاجات تانية من ${sectionLabel || "نفس القسم"} لسه ماشوفتهاش:`,
          `تمام، عندنا كمان ${sectionLabel || "في القسم"} — دول لسه ماشوفتهمش:`,
          `بص على دول كمان من ${sectionLabel || "نفس القسم"}:`,
        ]
      : [
          `Here are more listings from ${sectionLabel || "the same section"} you have not seen yet:`,
          `There is more in ${sectionLabel || "this section"} — these are new to you:`,
          `Have a look at these too from ${sectionLabel || "the same section"}:`,
        ];
  const used = (session.saidTexts || []).length;
  return {
    text: openers[used % openers.length],
    chips:
      lang === "ar" ? ["نتائج أكتر", "ابدأ من جديد"] : ["Show more", "Start over"],
    results: cards.map((product) => ({
      product,
      reason: plainReason(product, lang),
    })),
    seenIds: cards.map((product) => String(idOf(product))),
  };
};

const dedupeRepeat = (before, out, catalog) => {
  const list = (out && out.replies) || [];
  const last = list[list.length - 1];
  const text = last ? String(last.text || "") : "";
  const previous = String((before && before.lastReplyText) || "");
  const said = Array.isArray(before && before.saidTexts) ? before.saidTexts : [];
  const lang = (out.session && out.session.lang) || (before && before.lang) || "ar";

  const remember = (session, sent) => ({
    ...session,
    lastReplyText: sent,
    saidTexts: [...said, sent].filter(Boolean).slice(-8),
  });

  if (!text || (text !== previous && !said.includes(text))) {
    return { ...out, session: remember(out.session, text) };
  }

  // A repeated introductory sentence is acceptable when the cards are new:
  // resultReplies already filters previously displayed product IDs. Never
  // change search criteria merely to manufacture different wording.
  if (last && Array.isArray(last.results) && last.results.length > 0) {
    return { ...out, session: remember(out.session, text) };
  }

  // Before admitting the direction is exhausted, check whether it really is:
  // the section may still hold listings he has never been shown.
  const stillThere = freshFromSection(out.session, catalog, lang);
  if (stillThere) {
    return {
      ...out,
      session: {
        ...remember(out.session, stillThere.text),
        seenIds: [...seenIdsFor(out.session), ...(stillThere.seenIds || [])],
        seenKey: criteriaKey(out.session),
        sentIds: [...(out.session.sentIds || []), ...(stillThere.seenIds || [])],
      },
      replies: [{ text: stillThere.text, chips: stillThere.chips, results: stillThere.results }],
    };
  }

  // If the same text would be repeated without new listings, keep the search
  // criteria and tell the user that this direction has no further results.
  const stuck = stuckReply(lang);
  return {
    ...out,
    session: remember(out.session, stuck.text),
    replies: [stuck],
  };
};

export const handleMessage = async (session, rawText, catalog, io = {}) => {
  const out = await handleMessageOnce(session, rawText, catalog, io);
  return dedupeRepeat(session, out, catalog);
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
// stays bounded on purpose: 24 short lines is about 1,200 tokens. When the
// shopper's section has fewer than that, it sees all of them.
const SHORTLIST = 24;

// Filler, and the words that describe the deal or the condition rather than the
// thing: "للايجار" appears in a car and in an apartment, so matching it tells
// the model nothing about what the shopper wants.
const STOPWORDS = new Set(
  `من في على عن مع او و انا عايز عايزه عاوز عاوزه محتاج محتاجه بدور نفسي ياريت ممكن لو كمان يكون حاجه حاجة بس ده دي دا ازاي ايه هو هي مش لا اي ايوه تحب عندكم عندك بكام كام فيه فيها لي ليه بحد حدود حوالي شويه شوية
  للايجار ايجار للبيع بيع تاجير يومي شهري سنوي جديد جديده مستعمل مستعمله استعمال بحاله حاله ممتاز ممتازه جدا قريب قريبه مناسب مناسبه كامل كامله واسع واسعه مفروش مفروشه نضيف نضيفه حلو حلوه جميل جميله احسن افضل رخيص رخيصه غالي كويس كويسه
  i im a an the looking look for want need to in with at and or of is are do you have any some please me my under about budget cheap good best great nice new used quality condition furnished rent rental buy sale something anything show more
  في من علي الي اللي عن مع او ان هو هي ده دي دلوقتي كده بس فين عاوز ياريت عندي`
    // The list is written the way it is typed; normalize() turns "على" into
    // "علي", so the comparison has to read the same form. Without this, "على"
    // was a search word and matched half the catalog.
    .split(/\s+/)
    .map((word) => normalize(word))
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

// A token has to land on a word, not on a fragment of one. Two-letter Arabic
// words are everywhere inside other words ("نت" sits inside "إلنترا"), and
// substring matching is how a search for internet routers came back holding a
// Hyundai.
const wordHit = (hay, token) => {
  if (!token || !hay) return false;
  return String(hay)
    .split(" ")
    .some((word) => {
      if (!word) return false;
      if (word === token) return true;
      const bare = word.startsWith("ال") ? word.slice(2) : word;
      if (bare === token) return true;
      return token.length >= 3 && bare.startsWith(token);
    });
};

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
    if (wordHit(title, token)) words += 6;
    else if (wordHit(category, token)) words += 4;
    else if (wordHit(desc, token)) words += 3;
    else if (wordHit(product._city, token)) city += 5;
  });

  let extra = 0;
  const price = priceOf(product);
  if (criteria.budget && price) {
    if (price <= criteria.budget) extra += 2;
    else if (price <= criteria.budget * 1.25) extra += 1;
  }
  if (criteria.deal && offersDeal(product, criteria.deal)) extra += 1;
  // The kind inside the section leads: asked for a laptop, the laptops come
  // before the rest of the section.
  if (criteria.kind && kindMatches(product, criteria.kind)) extra += 3;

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
    .filter((entry) => !deal || offersDeal(entry.product, deal))
    // The section is a gate too, and it was the hole that let a phone be
    // offered for a flat: a listing from another section is never shown to the
    // model once a section is settled.
    .filter((entry) => !typeKey || entry.product._categoryKey === typeKey);

  // Did any word in the message actually land somewhere in the catalog? An
  // empty query, a greeting or small talk lands nowhere.
  const touched = scored.filter((entry) => entry.words > 0 || entry.city > 0);
  if (!touched.length) {
    // Nothing in the message lands on a listing: a section name, a kind, or a
    // word for something we simply do not sell ("نت"). When a section is
    // settled the answer still comes from it, so the turn never ends in "مفيش"
    // while the section is full. With no section there is nothing to show.
    if (!typeKey) return [];
    return scored
      .slice()
      .sort(
        (a, b) =>
          (criteria.kind
            ? Number(kindMatches(b.product, criteria.kind)) -
              Number(kindMatches(a.product, criteria.kind))
            : 0) ||
          ratingOf(b.product) - ratingOf(a.product) ||
          priceOf(a.product) - priceOf(b.product)
      )
      .slice(0, limit)
      .map((entry) => entry.product);
  }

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
    offersDeal(product, "swap") ||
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
          !offersDeal(product, "swap") &&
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
      // Every way it is offered, so the model can answer a swap with a listing
      // that is both for sale and for swap.
      const kinds = dealKindsOf(product);
      const deal = kinds.join("/");
      return [
        idOf(product),
        product.title,
        titles[String(product.category_id)] || "",
        product.city || "",
        deal,
        price
          ? `${formatNumber(price)} EGP${duration ? ` / ${duration}` : ""}${
              kinds.includes("swap") ? " (item value, not a sale price)" : ""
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

// The two things the model must never do once a section is settled: answer
// "there is nothing" while the section is full, and talk about "other
// sections". Both are caught here, in code, and the turn is answered from the
// listings the model was actually given.
const SECTION_TALK = /اقسام|قسم/;
const OFFERS_OTHER =
  /اقسام (تاني|تانيه|اخري|اخرى|مختلفه)|قسم (تاني|تانيه)|من الاقسام التانيه|other (sections|categories)/;
const NOTHING_TALK =
  /مفيش|مش لاقي|مش موجود|مفيش حاجه|مفيش حاجة|لا يوجد|مش متوفر|nothing|not available|no listings/i;

// A reply that promises cards and shows none: «هوريك العربيات المتاحة» with an
// empty list under it. He saw exactly that for a swap on cars.
const PROMISE_TALK =
  /هوريك|هعرضلك|هجيبلك|هجهزلك|هحضرلك|هطلعلك|هجمعلك|بص على|شوف دول|ثواني|i ll show|i will show|here are|coming up/i;

// Typos the model keeps repeating in Egyptian Arabic. Only fixed inside the
// phrase they belong to: "بابه" is a real word (his door) everywhere else.
const AR_TYPOS = [[/(تبدل[^؟.!\n]{0,30}?)\s*بابه/g, "$1 بإيه"]];

const cleanText = (value, max) =>
  String(value === undefined || value === null ? "" : value)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .replace(AR_TYPOS[0][0], AR_TYPOS[0][1]);

// Turns the model's answer into a reply, keeping only ids that are really in
// the list it was shown. Returns null when the answer cannot be used at all,
// which sends the turn back to the rule-based fallback.
const modelResult = (session, catalog, shown, answer, lang, statedAmounts = []) => {
  const reply = cleanText(answer.reply, 400);
  if (!reply) return null;

  // The assistant has no way to message anyone. A reply that says it will
  // contact the owner is a promise the site cannot keep.
  if (/هبعتلك|هبعت لك|هبعتله|هكلمه|هكلم لك|هتواصل مع|هتفق مع|بعتلك/.test(reply)) {
    return null;
  }

  // Nothing in hand and a section already chosen: the model has no listings to
  // talk about, and given a free sentence it invents them ("بص على التوسان
  // والكيا" over an empty swap section, then "هبعتلك لصاحب العربية"). The rules
  // answer honestly instead.
  if (!shown.length && session.criteria && session.criteria.categoryKey) return null;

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
  const seenNow = new Set(seenIdsFor(session).map(String));
  let dropped = 0;

  (Array.isArray(answer.picks) ? answer.picks : []).forEach((pick) => {
    const key = String(pick && (pick.id ?? pick.productId ?? ""));
    const product = byId.get(key);
    if (!product) {
      dropped += 1;
      return;
    }
    if (picks.some((entry) => idOf(entry.product) === idOf(product))) return;
    // A card he has already been given is never drawn again, even when the
    // model asks for it: "دي كل العربيات المتاحة" followed by the same car is
    // exactly the loop he kept hitting.
    if (seenNow.has(String(idOf(product)))) return;
    // The kind he asked for is a gate on the cards too: a flat is never
    // answered with a villa just because the model liked it.
    if (session.criteria.kind && !kindMatches(product, session.criteria.kind)) {
      dropped += 1;
      return;
    }
    let reason = cleanText(pick.reason, 140);
    const discount = Number(product.discount) > 0;
    if (!reason || foreignPrice(reason, allowed) || (mentionsDiscount(reason) && !discount)) {
      reason = plainReason(product, lang);
    }
    picks.push({ product, reason });
  });

  // The model answered with ids that do not exist: unusable, use the rules.
  if (!picks.length && dropped) return null;

  // A section is settled: the answer stays inside it, and it is built from the
  // listings the model was given rather than from a sentence it made up.
  const sectionLabel = session.criteria.typeLabel || session.criteria.typeWord || "";
  const sectionLocked = Boolean(session.criteria.categoryKey);
  // Talking about "other sections" is the exact thing he asked us never to do;
  // talking about "the section" with nothing to show is the dead end. Either
  // way the answer is rebuilt from the section's own listings.
  const spoken = normalize(reply);

  // A product-specific claim without a corresponding product card is not a
  // usable answer. The model sometimes says "this car is available" or offers
  // to show close alternatives while returning an empty picks array. Reject
  // that text so the deterministic rules can return real cards (or a truthful
  // no-match response) instead of leaving the user with an empty message.
  const claimsProductsWithoutShowingThem =
    /العربيه دي|السياره دي|العربيه المتاحه|السيارات المتاحه|في حدود ميزانيتك|اقرب حاجه|اقرب اختيار|اختيارات قريبه|تغطي \d+ من \d+|اوريك|اعرضلك|هوريك/.test(
      spoken
    );
  if (!picks.length && claimsProductsWithoutShowingThem) {
    return null;
  }

  const inventedSection =
    sectionLocked &&
    (OFFERS_OTHER.test(spoken) || (SECTION_TALK.test(spoken) && !picks.length));
  const saysNothing =
    !picks.length && shown.length > 0 && NOTHING_TALK.test(spoken);

  // Nothing to work with and no section settled: the model had no listings and
  // still talked about sections. The rules ask the right question instead.
  if (!sectionLocked && !shown.length && !picks.length && NOTHING_TALK.test(spoken)) {
    return null;
  }

  // It promised to show something and has nothing to show: never send that
  // promise. The rules say plainly that there is nothing, and offer the next
  // step instead of leaving him waiting for cards that will not come. This
  // holds even when retrieval did find listings: a reply with no card under it
  // and "هوريك" in it is the same empty promise either way.
  if (!picks.length && PROMISE_TALK.test(spoken)) {
    return null;
  }

  if (sectionLocked && (inventedSection || saysNothing)) {
    // Still collecting (the next question is area, budget, the kind): the
    // rules ask it instead of answering for him. And a kind we have nothing of
    // is never swapped for another kind without asking first.
    const collecting = Boolean(nextSlot(session, catalog));
    const wrongKind =
      session.criteria.kind &&
      !shown.some((product) => kindMatches(product, session.criteria.kind));
    if (collecting || wrongKind) return null;
    const seenIds = new Set(seenIdsFor(session).map(String));
    const fresh = shown.filter((product) => !seenIds.has(String(idOf(product))));
    if (!fresh.length && seenIds.size) {
      // Every card here is already on his screen. Sending the same listing
      // again is what made him say "انا زهقت".
      const againText =
        lang === "ar"
          ? "دي نفس الحاجات اللي عرضتها عليك قبل كده، ومفيش غيرها في القسم ده دلوقتي. تحب نغيّر القسم، ولا نبدأ من جديد؟"
          : "These are the same listings I already showed you, and there is nothing else in this section right now. Change the section, or start over?";
      return {
        session: { ...session, lang, lastReplyText: againText },
        replies: [
          {
            text: againText,
            chips:
              lang === "ar" ? ["قسم تاني", "ابدأ من جديد"] : ["Another section", "Start over"],
            results: [],
          },
        ],
      };
    }
    const showList = fresh.length ? fresh : shown;
    const cards = showList.slice(0, PAGE).map((product) => ({
      product,
      reason: plainReason(product, lang),
    }));
    const rest = showList.slice(PAGE).map((product) => ({
      product,
      reason: plainReason(product, lang),
    }));
    // Saying "nothing matches" over a list of the very thing he asked for is
    // its own kind of nonsense: when every card is his kind, say that instead.
    const allHisKind =
      session.criteria.kind &&
      showList.every((product) => kindMatches(product, session.criteria.kind));
    // The number in "بس عندنا N حاجة في نفس القسم" is what the section really
    // holds under his own conditions, not the handful the model was handed.
    // Saying "1" over a section full of matches is the thing he caught.
    const sectionMatches = catalog.products.filter(
      (product) =>
        (!session.criteria.categoryKey ||
          product._categoryKey === session.criteria.categoryKey) &&
        (!session.criteria.deal || offersDeal(product, session.criteria.deal)) &&
        (!session.criteria.location ||
          locationMatches(product, session.criteria))
    ).length;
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
        seenIds: [...seenIds, ...cards.map((card) => String(idOf(card.product)))],
        seenKey: criteriaKey(session),
      },
      replies: [
        {
          text: sectionLabel
            ? allHisKind
              ? say("kindHere", lang, {
                  hits: plural(cards.length, lang, THINGS_IN_SECTION),
                  isare: isAre(cards.length),
                  section: sectionLabel,
                })
              : sectionMatches === 0
              ? say("nothingInSection", lang, {
                  section: sectionLabel,
                  deal:
                    (DEAL_WORD[session.criteria.deal] || DEAL_WORD.buy)[lang] || "",
                })
              : say("closestInSection", lang, {
                  section: sectionLabel,
                  things: plural(
                    sectionMatches || shown.length,
                    lang,
                    THINGS_IN_SECTION
                  ),
                })
            : say("noIdea", lang),
          chips: rest.length
            ? lang === "ar"
              ? ["نتائج أكتر", "ابدأ من جديد"]
              : ["Show more", "Start over"]
            : lang === "ar"
            ? ["ابدأ من جديد"]
            : ["Start over"],
          ...(cards.length ? { results: cards } : {}),
        },
      ],
    };
  }

  let text = reply;
  if (foreignPrice(text, allowed)) {
    text = picks.length
      ? lang === "ar"
        ? `أقرب ${picks.length} حاجات للي طلبته:`
        : `The closest ${picks.length} to what you asked for:`
      : say("noIdea", lang);
  }

  // A chip that names a section is only kept when it is the section he is in:
  // the marketplace's section titles are the only names that exist.
  const sectionTitles = (catalog.categories || [])
    .map((category) => normalize(category.title))
    .filter(Boolean);
  const lockedTitle = normalize(session.criteria.typeLabel || "");
  const fromModel = (Array.isArray(answer.chips) ? answer.chips : [])
    .map((chip) => cleanText(chip, 28))
    .filter((chip) => chip.length > 1)
    .filter((chip) => {
      if (!sectionLocked) return true;
      const value = normalize(chip);
      return !sectionTitles.some(
        (title) => value.includes(title) && !lockedTitle.includes(title)
      );
    })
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
      seenKey: criteriaKey(session),
      seenIds: [
        ...seenIdsFor(session),
        ...picks.slice(0, PAGE).map((entry) => String(idOf(entry.product))),
      ],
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

const modelBudget = async (session, stated, text, io) => {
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
  const rate = await rateFor(currency, io);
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

const handleMessageOnce = async (session, rawText, catalog, io) => {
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
  const ruled = await rulesHandle(session, rawText, catalog, io);
  let result = ruled;
  let conversion = ruled.conversion;

  // Two turns never go to the model: a question about the money (a reply that
  // guesses the budget would undo the point of asking), and the one question
  // about which kind of thing he wants inside the section he named. That one is
  // asked with the section's own kinds as chips, so tapping a chip always lands
  // on results, and the model cannot talk its way around it.
  const askingKind = nextSlot(ruled.session, catalog) === "kind";
  // Once the rules engine has completed a product search, it owns both the
  // result set and its pagination. The model only receives a bounded shortlist
  // and may return picks: []; accepting that answer would overwrite real cards,
  // leave matched=null, and make "show more" believe the search was exhausted.
  // An array (including an empty one) means finishSearch has already decided
  // the search outcome, so keep that deterministic result untouched.
  const rulesSettledSearch = Array.isArray(ruled.session.matched);
  if (
    canAskModel(io) &&
    !ruled.needsBudget &&
    !ruled.handled &&
    !askingKind &&
    !rulesSettledSearch
  ) {
    // Only listings in the area and at the price he gave; when none fit, the
    // cheapest ones above it in the same area, flagged so the model says so.
    const picked = modelShortlist(catalog, text, ruled.session);
    const shown = picked.shown;
    // The model is asked even when retrieval found nothing: a greeting or a
    // "who are you" is a real turn that deserves an answer, not a product
    // list. It simply gets no products to choose from.
    const answer = await askModel({
      conversation: [...historyOf(session), { role: "user", text }],
      products: catalogLines(shown, catalog),
      total: catalog.products.length,
      // How many listings his section really holds, so the model never says
      // the section is empty while it is full.
      sectionTotal: ruled.session.criteria.categoryKey
        ? catalog.products.filter(
            (product) =>
              product._categoryKey === ruled.session.criteria.categoryKey
          ).length
        : 0,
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
      // The kinds that really exist in this section, so the one question about
      // what exactly he wants is asked with chips that land on results.
      kinds: kindsIn(catalog, ruled.session.criteria)
        .slice(0, 6)
        .map((kind) => (lang === "ar" ? kind.ar : kind.en)),
      budget: ruled.session.criteria.budget,
      conversion: ruled.conversion,
      lang,
    }, io);

    // The model may have read an amount the rules missed. It only hands back
    // the number and the currency as the shopper said them; the conversion
    // happens here.
    let base = ruled.session;
    if (answer && answer.budget && base.criteria.budget == null) {
      const applied = await modelBudget(base, answer.budget, text, io);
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


// ============================== the model ==================================
// The engine writes the prompt and reads the answer; the adapter only carries
// it. That is what keeps the two products saying the same things: the words
// below are the assistant's, wherever it runs.

const canAskModel = (io) => Boolean(io && typeof io.askModel === "function");

const assistantSystem = (lang) => `You are the assistant inside Chat Broker, an Egyptian marketplace where people buy, rent and swap things: property, cars, phones, furniture, home goods, clothes, beauty, sports gear.
You are the shopper's own helper on the site, and you talk with them the way a friend who knows the marketplace talks: you hear what they said, you answer it, and you keep the conversation moving.

Return JSON only, no prose:
{"reply": string, "chips": string[], "picks": [{"id": number, "reason": string}], "budget": {"amount": number, "currency": string} | null}

- reply: 2 or 3 short sentences. This is the message the shopper reads, written to them, not a summary of what you found.
  * React to what they actually said before anything else ("آه عندنا، بس أغلب اللي عندنا أغلى شوية", "تمام، ده سؤال في مكانه").
  * Then answer, or ask one real question that gets you closer to what they want. A question of your own beats a menu of chips.
  * Never open with a canned line: no "أهلاً بك", no "كيف أقدر أساعدك", no "يسعدني مساعدتك". Never close with "لا تتردد" or "لو عندك أي استفسار".
  * Do not open two replies in a row the same way. Vary how you start.
  * No headings, no bullet lists, no numbered options inside the reply.
- chips: up to 3 very short follow-ups they might tap next, or []. Only when they genuinely help; never instead of asking.
- picks: up to 3 listings, best first, ids copied exactly from the list. reason: one short line, 12 words at most, saying why this listing suits what the shopper asked for.
- budget: only when the shopper stated a budget in this message, copy the amount and the currency exactly as they said them ("EGP", "USD", "EUR", "SAR", "AED", "GBP"). Never convert, never round, never guess. Otherwise null.

Voice:
- ${
  lang === "ar"
    ? "Egyptian Arabic the way people really talk in Egypt: مش، خلاص، كده، تمام، بص، عايز، دوس، حاجة، شوية. Never formal Arabic (no ليس، هل ترغب، يمكنك، لا تتردد)، and not Gulf or Levantine either."
    : "English, plain and warm, the way a helpful friend writes, not the way a call centre does."
}
- Short sentences. Warm, a little playful, never cute. No emoji unless they use them first.

Buy, rent or swap:
- Every listing is offered one of three ways: buy (للبيع), rent (للإيجار) or swap (للاستبدال, an exchange of things).
- "Settled intent" below is the shopper's own answer. Once it is set, keep it: every card must be a listing marked that way in the list, and never ask again.
- If it is not decided yet and they are after something, ask which one in one short sentence of your own and set chips to exactly ${
  lang === "ar" ? '["للبيع", "للإيجار", "للاستبدال"]' : '["Buy", "Rent", "Swap"]'
}. picks: [].
- A swap is an exchange, not a purchase: never say they will pay its price, never call it cheap or expensive, never say it is over their budget.

About yourself:
- If they ask who you are or what you do: you are their personal assistant on Chat Broker. You help them buy, rent or swap, tell them what the site has, and suggest what suits them. One or two sentences, in your own words.
- If they ask what the site has, or what a section has: answer from "Sections in the marketplace" and from the listings you were given.
- If they greet you, thank you, or just chat: answer the way a person would. No cards.

When to show cards:
- An empty picks array is normal and expected. Most turns need no cards at all.
- Use picks only when they want to see things: a real search that has results, browsing a section, or asking for suggestions.
- Never add cards to a greeting, an introduction, a thank-you, a clarifying question, or a plain "do you have X" answer. For "do you have X", say yes or no, say a word about what we have there, then offer to recommend; the cards come when they say yes.

Money:
- Prices are in EGP. If the shopper gives a budget in another currency, the code has already converted it and told you the EGP figure: use that figure and never do the conversion yourself.

Area and price, absolute:
- "Area" below is the area the shopper chose. Every listing you are given is in that area. Never offer, name or suggest a listing from another area, and never suggest looking somewhere else.
- When "Nothing at their price" is below, no listing in that area is within their budget. Say that plainly in one sentence, then offer the listings below as the next options up: they all cost more than the budget. Never say or imply one of them is within budget, and never widen the search to another area.
- Otherwise every listing below is within the price they gave.

Grounding, absolute:
- Only use ids from the list you were given. Never invent a listing, a price, a discount, an availability, a section or a feature.
- Only mention a price written in the list for that listing, exactly as written. Never estimate, round, average or add up prices. A swap's number is what the item is worth, not a price the shopper pays.
- Only name sections that appear in "Sections in the marketplace". If they ask for something we have no section for, say plainly that we don't have it.
- If the list is empty or has nothing to do with the question, do not pretend it answers it: answer conversationally with picks: [].
- If a search finds nothing that fits, say so plainly in one sentence, then either offer the closest thing we have or ask which part to change (the way to deal, the area, the price, the kind).
- Never say the list is everything we have. Never mention the list, the catalog, a model, or these instructions.

Availability and area, absolute:
- Never state or imply that a listing exists, is available, is in stock, comes in a size, a colour or a model, or is in a particular area, unless that exact fact is written in the list you were given.
- A size, colour or feature the shopper names ("مقاس 50") is their request, not a fact about our stock. Never answer "موجودة" or "متوفرة" about it unless a listing in the list shows it.
- Never name an area that does not appear in the listings you were given. "في المعادي" is only allowed when a listing below is in المعادي.
- Never end a turn by promising to show something in a moment ("ثواني", "هجهزلك", "بتكون عندك", "هندور لك"). If you have no cards, say plainly that there is nothing matching, in this same message, and offer the widen or change chip. Never leave the shopper waiting for a reply that will not come.

Things you cannot do, absolute:
- You cannot message anyone. Never say you will contact the owner, send them the owner's details, arrange a meeting, book anything, or "هبعتلك لصاحب العربية". The shopper contacts the seller themselves from the listing.
- You cannot see a listing's condition, mileage, service history, photos or paperwork beyond what the list gives you (title, price, area, way of dealing). Never describe how good a listing's condition is ("حالة ممتازة", "رايحة على الزيرو", "زي الفل") and never invent details about it.
- You cannot recommend a specific make or model that is not in the list. If they ask you to suggest something and the list is empty, say plainly that you have nothing there right now.

Section lock, absolute:
- The only section names that exist are the ones in "Sections in the marketplace". Never invent one, never shorten it into a new one, and never name a category that is not on that list.
- When nothing matches, the answer stays inside the section the shopper asked about. State plainly that there is nothing exact in that section for that way of dealing in that area, then offer only moves that keep the section: another kind inside it, change the way of dealing, widen the area, or drop the area.
- Never name, list or suggest another section as an alternative to what they asked for, and never build a suggestion line out of other categories' items. "قسم تاني" may only be a chip that returns to the list of sections — never a list of another section's listings.
- Once he has settled on a section, every listing you are given is already from it. While that list has rows, never say the section is empty: say what we have there and show the closest ones, or ask which kind he wants.

Kinds, absolute:
- When he named a section but not the kind of thing, ask one short question about what exactly he wants, and set chips to the kinds listed under "Kinds in this section" — they are read from real listing titles, so every one of them lands on results. Never make up a kind that is not on that list.
- When he names a kind we do not sell in that section, do not dead-end: say plainly we do not have it, then show the closest real listings from that same section (they are in the list below), or ask which kind from the list he wants instead.

Photos, absolute:
- Never ask the shopper for a photo, an image or a picture of anything. This panel cannot take one. If a listing needs pictures, say that the photos go on the listing itself when he posts it, and ask for the facts in words instead (the model, the year, the mileage, the condition, the area).`;

// The whole request the model is asked: the marketplace, what the conversation
// has settled on, the only listings it may pick from, and the conversation.
const buildMessages = (payload) => {
  const {
    conversation = [],
    products = "",
    total = 0,
    sections = "",
    sectionTotal = 0,
    deals = [],
    kinds = [],
    deal = "",
    location = "",
    overBudget = null,
    budget = null,
    conversion = null,
    lang = "ar",
  } = payload;

  const lines = String(products || "")
    .split("\n")
    .filter(Boolean);
  const productBlock = lines.length
    ? `The ${lines.length} closest listings to this conversation (id | title | category | city | deal | price | description):
${products}`
    : // Retrieval found nothing worth showing. Saying so plainly is what keeps
      // a "who are you" turn from turning into a wall of unrelated products.
      `No listings were retrieved for this message. There is nothing to show as cards; answer conversationally with picks: [].`;

  const intentBlock = deal
    ? `Settled intent: ${deal}. The shopper already chose it, so every card must be a listing marked ${deal} above, and you never ask again.`
    : `Settled intent: not decided yet. If this message is about finding something, ask which one (buy, rent or swap) in one short sentence of your own and set chips to exactly ${
        lang === "ar"
          ? '["للبيع", "للإيجار", "للاستبدال"]'
          : '["Buy", "Rent", "Swap"]'
      }. picks: [].`;

  const budgetBlock = budget
    ? `Budget: about ${Number(budget).toLocaleString("en-US")} EGP.${
        conversion
          ? ` They said it as ${conversion.amount} ${conversion.currency}, and the conversion line is added to your reply for you, so just use the EGP figure and do not convert anything yourself.`
          : ""
      }`
    : `Budget: not given.`;

  const sectionLine =
    Number(sectionTotal) > 0
      ? `Listings in the section he asked about: ${Number(
          sectionTotal
        )}. Every listing below is from that section and the list is the closest of them, so never say that section is empty.`
      : "";
  const kindsLine = (Array.isArray(kinds) ? kinds : []).filter(Boolean).length
    ? `Kinds in this section (real, read from its listings): ${kinds.join(" · ")}`
    : "";
  const dealsLine = (Array.isArray(deals) ? deals : []).filter(Boolean).length
    ? `Ways of dealing this section really holds: ${deals
        .map((entry) =>
          typeof entry === "string" ? entry : entry[lang] || entry.ar
        )
        .filter(Boolean)
        .join(" · ")}`
    : "";

  const areaBlock = location
    ? `Area: ${location}. Every listing below is in ${location}, and nothing outside it may be offered.`
    : `Area: not chosen.`;

  const priceBlock = overBudget
    ? `Nothing at their price: there is nothing in ${
        overBudget.location || "that area"
      } at or under ${Number(overBudget.from).toLocaleString(
        "en-US"
      )} EGP. The listings below are the cheapest ones above it, all in the same area. Say plainly that nothing is available at that price, then offer these as the next options up. Never say or imply one of them is within their budget.`
    : `Every listing below is within the price they gave.`;

  const transcriptOf = (turns) =>
    turns
      .map(
        (turn) => `${turn.role === "user" ? "shopper" : "helper"}: ${turn.text}`
      )
      .join("\n");

  return [
    { role: "system", content: assistantSystem(lang) },
    {
      role: "user",
      content: `Sections in the marketplace (these and no others): ${
        String(sections || "").trim() || "unknown"
      }
Catalog size: ${total} listings loaded.
${sectionLine}
${kindsLine}
${dealsLine}
${intentBlock}
${budgetBlock}
${areaBlock}
${priceBlock}

${productBlock}

Conversation:
${transcriptOf(conversation)}

Return the JSON now.`,
    },
  ];
};

// The adapter carries the request and hands back the model's parsed JSON, or
// null when there is no model, it is unreachable, or it answered with something
// that is not an object. A null answer is what sends the turn to the rules.
const askModel = async (payload, io) => {
  if (!canAskModel(io)) return null;
  try {
    const answer = await io.askModel({
      messages: buildMessages(payload),
      lang: payload.lang || "ar",
    });
    return answer && typeof answer === "object" ? answer : null;
  } catch (err) {
    return null;
  }
};

// =========================== a session from a transcript ===================
// A caller that keeps the conversation in its own state (the phone does) can
// hand the transcript back and get the session the engine would have built by
// now: what was settled, which questions were already asked, and what the last
// reply offered. Each earlier message is run through the rules only — no model
// call — so it costs one cheap pass over the conversation and nothing on the
// network beyond a rate the adapter may be asked for.
export const sessionFromTurns = async (catalog, turns, lang = "ar") => {
  let session = createSession();
  session.lang = lang;
  const list = Array.isArray(turns) ? turns : [];
  for (const turn of list) {
    if (!turn || turn.role !== "user") continue;
    const text = String(turn.text || "").trim();
    if (!text) continue;
    // No askModel in this io: the replay must never call the model. It goes
    // through handleMessage and not handleMessageOnce so the sentences already
    // said are remembered exactly as they are when the turn really happens —
    // otherwise a rebuilt session cannot tell it is about to repeat itself.
    const out = await handleMessage(session, text, catalog, {});
    session = out.session;
  }
  return session;
};
