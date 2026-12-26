// Chat Broker: the real backend.
//
// With the two environment variables below set, this file answers every call
// the app makes to `backend` (src/App.js) — reads, writes and sign-in — from
// Supabase, and src/mock/server.js switches itself off. With them missing
// (a deploy with no .env) this file does nothing at all and the bundled mock
// keeps serving the demo.
//
//   REACT_APP_SUPABASE_URL=https://<project>.supabase.co
//   REACT_APP_SUPABASE_ANON_KEY=<anon public key>
//
// Nothing here is a new API for the app: the endpoints, the bodies and the
// shapes of the answers are the ones the mock and the pages already use.
// Auth is Supabase Auth (email + password); the session is kept in
// localStorage under "chatBrokerSession" so a refresh does not log anyone out.

import { backend } from "../App";
import { compressImage } from "../utils/image";
import {
  MAX_AVATAR_BYTES,
  MAX_CHAT_MEDIA_BYTES,
  MAX_IMAGES,
  MAX_IMAGE_BYTES,
} from "../utils/general";

const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || "").replace(
  /\/+$/,
  ""
);
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "";
const PAGE_SIZE = 5; // the same page size the mock uses
const SESSION_KEY = "chatBrokerSession";
const AVATARS_BUCKET = "avatars";
const PRODUCTS_BUCKET = "products";

export const isSupabaseConfigured = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

// Images that live inside the bundle cannot be stored in a database as files.
// Those rows keep a short key (image_key) and the app resolves it here; every
// other row stores a normal URL in `image`.
const LOCAL_IMAGES = {
  villa: require("../assets/villa.png"),
  villa_pool: require("../assets/villa3.png"),
  phones: require("../assets/slider4.png"),
  cookware: require("../assets/prod3.png"),
  haircare: require("../assets/slider1.png"),
};

const imageFor = (row) => {
  if (!row) return LOCAL_IMAGES.cookware;
  if (row.image) return row.image;
  if (row.image_key && LOCAL_IMAGES[row.image_key]) {
    return LOCAL_IMAGES[row.image_key];
  }
  return LOCAL_IMAGES.cookware;
};

// A person without a photo has none: nothing stands in for it, and the page
// shows their first letter in a plain circle instead. A product picture is
// never used as a person's face either.
const profileImage = (row) =>
  row && row.image
    ? row.image
    : (row && row.image_key && LOCAL_IMAGES[row.image_key]) || null;

const PRODUCT_COLUMNS = [
  "id",
  "title",
  "description",
  "price",
  "city",
  "category_id",
  "user_id",
  "image",
  "image_key",
  "duration",
  "enum_durations",
  "rate",
  "available",
  "conditions",
  "rooms",
  "size_m2",
  "deal",
  "discount",
  "listing_state",
  "rent_until",
  "condition",
  "is_hidden",
  "created_at",
].join(",");

// A list card also carries whether the seller is verified, so the badge shows
// on the card without a second request (supabase/admin-verification-notifications-20261220.sql).
const LIST_COLUMNS = `${PRODUCT_COLUMNS},seller:profiles(is_verified),reviews(count)`;

const DETAIL_COLUMNS = `${PRODUCT_COLUMNS},category:categories(id,title),product_images(id,image,image_key,position),reviews(author_name,rate,title,description),seller:profiles(id,name,image,image_key,is_verified)`;

// ---------------------------------------------------------------- errors ----

// A failed call the pages can show: `message` is what the form prints.
class BackendError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status || 400;
    this.code = code || null;
  }
}

const AUTH_MESSAGES = [
  [/invalid login credentials/i, "البريد الإلكتروني أو كلمة السر غير صحيحة"],
  [/email not confirmed/i, "لازم تأكد بريدك الإلكتروني الأول من الرسالة اللي وصلك"],
  [/user already registered|already been registered/i, "البريد ده مسجل عندنا بالفعل، جرّب تسجيل الدخول"],
  [/password should be at least/i, "كلمة السر قصيرة، لازم 6 رموز على الأقل"],
  [/signups? not allowed|signup is disabled/i, "التسجيل مقفول حاليًا في إعدادات المشروع"],
  [/unable to validate email|invalid email/i, "البريد الإلكتروني غير صحيح"],
  [/for security purposes|only request this after/i, "الإيميل ده اتبعت له رسالة حالًا. استنى شوية وبص على بريدك قبل ما تجرب تاني."],
  [/email rate limit|over_email_send_rate_limit/i, "بعتنالك رسايل كتير في وقت قصير. استنى ساعة وجرّب تاني."],
  [/rate limit|too many requests/i, "محاولات كتير في وقت قصير، استنى شوية وجرّب تاني"],
];

// Supabase puts the wait inside the sentence: "For security purposes, you can
// only request this after 40 seconds." Reading the number out of it means the
// form can say «استنى ٤٠ ثانية» instead of the same generic line every time.
const arabicDigits = (value) =>
  String(value).replace(/[0-9]/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);

const waitMessage = (text) => {
  const raw = String(text || "");
  const seconds = raw.match(/after\s+(\d+)\s+seconds?/i);
  if (seconds) {
    const count = Number(seconds[1]);
    if (!Number.isFinite(count) || count <= 0) return "";
    if (count >= 3600) return "حاول تاني بعد ساعة.";
    if (count >= 60) {
      const minutes = Math.ceil(count / 60);
      return `استنى ${arabicDigits(minutes)} ${minutes === 1 ? "دقيقة" : "دقايق"} وجرّب تاني.`;
    }
    return `استنى ${arabicDigits(count)} ثانية وجرّب تاني.`;
  }
  if (/after\s+(an?|\d+)\s+hours?/i.test(raw)) return "حاول تاني بعد ساعة.";
  return "";
};

const friendlyAuthMessage = (raw) => {
  const text = String(raw || "");
  const wait = waitMessage(text);
  if (wait) return wait;
  const hit = AUTH_MESSAGES.find(([pattern]) => pattern.test(text));
  return hit ? hit[1] : text;
};

// --------------------------------------------------------------- session ----

const readSession = () => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
};

let session = readSession();

// The address a sign-up was made for, kept until the mail is opened. It is the
// only way to fill the login form on a confirmation link, because the link
// itself comes back with tokens (or an error) and never with the address.
const PENDING_EMAIL_KEY = "chatBrokerPendingEmail";

export const pendingEmail = () => {
  try {
    return window.localStorage.getItem(PENDING_EMAIL_KEY) || "";
  } catch (err) {
    return "";
  }
};

const setPendingEmail = (email) => {
  try {
    if (email) window.localStorage.setItem(PENDING_EMAIL_KEY, email);
    else window.localStorage.removeItem(PENDING_EMAIL_KEY);
  } catch (err) {
    // Private mode: nothing to remember, and nothing breaks.
  }
};

const writeSession = (next) => {
  session = next;
  try {
    if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else localStorage.removeItem(SESSION_KEY);
  } catch (err) {
    // Private mode or a full quota: the session still works in memory.
  }
};

const sessionFromAuthAnswer = (data) => ({
  access_token: data.access_token,
  refresh_token: data.refresh_token,
  expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  user: data.user || null,
});

const refreshSession = async () => {
  if (!session || !session.refresh_token) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      }
    );
    if (!res.ok) {
      writeSession(null);
      return null;
    }
    writeSession(sessionFromAuthAnswer(await res.json()));
    return session.access_token;
  } catch (err) {
    // The caller gets null, and the app treats the visitor as signed out.
    return null;
  }
};

// The token a request would use right now, or null when nobody is signed in:
// no session at all, or one that expired and could not be refreshed. The app
// checks this on load, so a page never shows a signed-in header while every
// request answers "سجّل الدخول الأول".
export const sessionToken = () => accessToken();

// A fresh access token, or null when nobody is signed in.
const accessToken = async () => {
  if (!session) return null;
  if (session.expires_at && session.expires_at - 30000 > Date.now()) {
    return session.access_token;
  }
  return refreshSession();
};

// ------------------------------------------------------------ PostgREST ----

const parseBody = (body) => {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    const out = {};
    body.forEach((value, key) => {
      // images[] is posted more than once; keep them all in an array.
      if (out[key] === undefined) out[key] = value;
      else if (Array.isArray(out[key])) out[key].push(value);
      else out[key] = [out[key], value];
    });
    return out;
  }
  return {};
};

const rest = async (path, { method = "GET", body, prefer } = {}) => {
  const send = async () => {
    const token = await accessToken();
    return fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token || SUPABASE_KEY}`,
        "Content-Type": "application/json",
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  let res = await send();
  if (res.status === 401 && session) {
    await refreshSession();
    res = await send();
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // The two database answers that mean "the SQL was not run yet" get a
    // message that says so instead of a raw PostgREST body.
    let hint = "";
    try {
      const parsed = JSON.parse(detail);
      if (parsed && parsed.code === "42P01") {
        hint =
          "الجدول ده مش موجود في قاعدة البيانات. شغّل ملف supabase/migration-auth-and-writes.sql في الـSQL Editor.";
      } else if (parsed && parsed.code === "42501") {
        hint = "مفيش صلاحية للعملية دي في قاعدة البيانات. راجع الـRLS policies.";
      } else if (parsed && parsed.code === "PGRST202") {
        // A function the app calls is not in the database yet.
        hint =
          "فيه دالة مش موجودة في قاعدة البيانات. شغّل ملف supabase/orders-stage1-20261219.sql في الـSQL Editor.";
      } else if (parsed && parsed.code === "PGRST205") {
        hint =
          "فيه جدول مش موجود في الداتابيز. شغّل ملفات supabase: chat.sql للشات، و migration-auth-and-writes.sql للمفضلة.";
      } else if (parsed && parsed.code === "42703") {
        hint =
          "فيه عمود مش موجود في قاعدة البيانات. شغّل ملف supabase/listing-state-20261219.sql في الـSQL Editor الأول.";
      } else if (parsed && parsed.code === "23514") {
        hint =
          "القيمة دي مش مسموحة في قاعدة البيانات. شغّل ملف supabase/deal-multi.sql في الـSQL Editor.";
      } else if (parsed && parsed.code === "P0001" && parsed.message) {
        // A rule from guard_message_change(): show its sentence as it is.
        hint = parsed.message;
      }
    } catch (err) {
      // Not JSON: the raw text below is the best description we have.
    }
    throw new BackendError(
      hint ||
      `Supabase answered ${res.status} for ${path}${detail ? `: ${detail.slice(0, 200)}` : ""
      }`,
      res.status
    );
  }
  const range = res.headers.get("content-range") || "";
  const total = Number(range.split("/")[1]);
  // Read the body as text first: an empty body must not blow up as a JSON
  // parse error, because that hides the real answer from the page.
  const raw = res.status === 204 ? "" : await res.text().catch(() => "");
  let data = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch (err) {
      // A body that is not JSON leaves data null, and the page's own error
      // state is what the visitor sees.
    }
  }
  return { data, total: Number.isFinite(total) ? total : null };
};

// ------------------------------------------------------------- profiles ----

let cachedProfile = null;
let cachedAuthId = null;

// The signed-in person's row in public.profiles. The app's own ids (user.id,
// products.user_id) are the bigint ids of that table, so this is what every
// write is keyed on.
const currentProfile = async ({ create = false, authUser } = {}) => {
  const token = await accessToken();
  if (!token) throw new BackendError("لازم تسجل الدخول الأول", 401);

  // Fast path: this session's profile is already resolved.
  if (
    cachedProfile &&
    session &&
    session.user &&
    cachedProfile.authId === session.user.id
  ) {
    return cachedProfile.profile;
  }

  let user = authUser;
  if (!user) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new BackendError("انتهت الجلسة، سجّل الدخول تاني", 401);
    user = await res.json();
  }

  if (cachedProfile && cachedProfile.authId === user.id) {
    return cachedProfile.profile;
  }

  // The contact columns are not readable through public.profiles any more
  // (supabase/privacy-limits-and-llm.sql). public.my_profile is the one place
  // that returns them, and only for the caller's own row.
  const found = await rest(
    "my_profile?select=id,name,email,phone_number,city,image,image_key,is_admin,is_blocked,can_view_dashboard"
  );
  let row = (found.data || [])[0];

  if (!row && create) {
    const name =
      (user.user_metadata && user.user_metadata.name) ||
      (user.email ? String(user.email).split("@")[0] : "مستخدم");
    const phone =
      (user.user_metadata && user.user_metadata.phone_number) || null;
    const inserted = await rest(
      "profiles?select=id,name,image,image_key,is_admin,is_blocked,can_view_dashboard,city",
      {
        method: "POST",
        body: [
          {
            auth_id: user.id,
            name,
            email: user.email || null,
            phone_number: phone,
          },
        ],
        prefer: "return=representation",
      }
    );
    row = (inserted.data || [])[0];
    if (row) {
      row.email = user.email || null;
      row.phone_number = phone || null;
    }
  }

  if (!row) throw new BackendError("مفيش ملف شخصي للحساب ده", 404);

  const profile = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone_number: row.phone_number,
    // The real picture, or null: the profile page falls back to its own
    // placeholder, and an upload replaces this.
    image: row.image || null,
    isAdmin: Boolean(row.is_admin),
    isBlocked: Boolean(row.is_blocked),
    canViewDashboard: Boolean(row.can_view_dashboard),
  };
  cachedAuthId = user.id;
  cachedProfile = { authId: user.id, profile };
  return profile;
};

// The auth user id (uuid). Storage paths are built from it, and it is what
// profiles.auth_id holds.
const authUserId = async () => {
  if (cachedAuthId) return cachedAuthId;
  const token = await accessToken();
  if (!token) throw new BackendError("لازم تسجل الدخول الأول", 401);
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new BackendError("انتهت الجلسة، سجّل الدخول تاني", 401);
  const user = await res.json();
  cachedAuthId = user.id;
  return cachedAuthId;
};

// --------------------------------------------------------------- shapes ----

// A list card reads these names, and also their aliases, so the old pages and
// the mock's shapes keep working.
// products.deal holds one or more of buy, rent, swap, comma separated.
const dealList = (value) => {
  const parts = (
    Array.isArray(value) ? value : String(value || "").split(",")
  ).map((part) => String(part).trim().toLowerCase());
  return ["buy", "rent", "swap"].filter((deal) => parts.includes(deal));
};

// ------------------------------------------------------- listing states ----
// What happened to a listing, once the owner says so:
//   active  offered, as it always was
//   sold    gone from the site, kept in منتجاتي
//   swapped same, for a swap
//   rented  still on the site, marked «متأجر لحد <date>» until rent_until
// listing_state is the column of record. products.available is kept in step
// with it by a trigger (supabase/listing-state-20261219.sql), so the older
// parts of the app that read `available` stay right.
const LISTING_STATES = ["active", "sold", "swapped", "rented"];

const today = () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

// A rental ends by itself: once rent_until is behind us the listing counts as
// offered again, with nothing having to run in the database.
const listingStateOf = (row) => {
  const state = String((row && row.listing_state) || "active").toLowerCase();
  if (!LISTING_STATES.includes(state)) return "active";
  if (
    state === "rented" &&
    row.rent_until &&
    String(row.rent_until).slice(0, 10) < today()
  ) {
    return "active";
  }
  return state;
};

const isGone = (row) => {
  const state = listingStateOf(row);
  return state === "sold" || state === "swapped";
};

// The PostgREST filter every public list carries, so a sold or swapped listing
// stops appearing on the home page, in search, in a category, in offers and in
// favourites. A rented one stays, because the item still exists.
// Sold, swapped and admin-hidden listings are not offered anywhere public.
const NOT_GONE = "listing_state=not.in.(sold,swapped)&is_hidden=not.is.true";

const toListItem = (row) => ({
  productId: row.id,
  id: row.id,
  category_id: row.category_id,
  title: row.title,
  name: row.title,
  desc: row.description,
  description: row.description,
  image: imageFor(row),
  city: row.city,
  location: row.city,
  amount: row.price,
  price: row.price,
  duration: row.duration || 0,
  enum_durations: row.enum_durations || "",
  total_rate: row.rate,
  rate: row.rate,
  available: !isGone(row),
  state: listingStateOf(row),
  listingState: listingStateOf(row),
  rentUntil: row.rent_until || null,
  user_id: row.user_id,
  rooms: row.rooms,
  size_m2: row.size_m2,
  deal: row.deal,
  deals: dealList(row.deal),
  condition: row.condition || null,
  postedAt: row.created_at || null,
  // How many reviews the listing really has: the card used to print a fixed
  // (495) for every listing on the site.
  reviewsCount: Number(
    (row.reviews && row.reviews[0] && row.reviews[0].count) || 0
  ),
  discount: row.discount,
  sellerVerified: Boolean(
    row.seller_verified ?? (row.seller && row.seller.is_verified)
  ),
});

const toSeller = (row) =>
  row
    ? {
      id: row.id,
      name: row.name,
      email: row.email,
      phone_number: row.phone_number,
      image: profileImage(row),
      verified: Boolean(row.is_verified),
    }
    : null;

const toDetail = (row) => {
  const base = toListItem(row);
  const images = (row.product_images || [])
    .slice()
    .sort((a, b) => (a.position || 0) - (b.position || 0))
    .map((image) => {
      const src = imageFor(image);
      return { id: image.id, src, image: src, url: src };
    });
  const seller = toSeller(row.seller);
  const product = {
    ...base,
    images: images.length
      ? images
      : [{ id: 0, src: base.image, image: base.image, url: base.image }],
    photos: images,
    reviews: (row.reviews || []).map((review) => ({
      authorName: review.author_name,
      rate: review.rate,
      title: review.title,
      description: review.description,
    })),
    conditions: row.conditions || "",
    category: row.category
      ? { id: row.category.id, title: row.category.title }
      : null,
    seller,
    user: seller,
    owner: seller,
  };
  // The product page reads data.data; other pages read the object directly.
  return { ...product, data: product, payload: product, product };
};

const listAnswer = (items, lastPage = 1) => ({
  data: items,
  payload: items,
  products: items,
  items,
  results: items,
  meta: { last_page: lastPage },
});

// -------------------------------------------------------------- storage ----

const extensionOf = (file) => {
  const fromName = (file.name || "").split(".").pop();
  const fromType = (file.type || "").split("/").pop();
  const ext = (fromName || fromType || "jpg").toLowerCase();
  return /^[a-z0-9]{2,5}$/.test(ext) ? ext : "jpg";
};

// The longest side and the JPEG quality used for each bucket's pictures
// (src/utils/image.js does the work). Avatars are shown small, so they are
// shrunk hardest.
const IMAGE_RULES = {
  avatars: { maxSide: 512, quality: 0.86 },
  products: { maxSide: 1600, quality: 0.82 },
  chat: { maxSide: 1600, quality: 0.8 },
};

// Uploads one file to a public bucket and returns its public URL.
const upload = async (bucket, file, path, maxBytes) => {
  // A phone camera writes 4–8 MB for one photo and the site serves it back to
  // every visitor, so the picture is resized and re-encoded in the browser
  // first (src/utils/image.js). Audio is not touched.
  const rule = IMAGE_RULES[bucket];
  const prepared = rule ? await compressImage(file, rule) : file;

  // The bucket refuses this too (supabase/privacy-limits-and-llm.sql); saying
  // it here means the person reads a sentence instead of a storage error.
  if (maxBytes && Number(prepared.size) > maxBytes) {
    throw new BackendError(
      `الملف كبير أوي (${Math.max(
        1,
        Math.round(Number(prepared.size) / 1024)
      )} كيلوبايت). أقصى حجم ${Math.round(maxBytes / (1024 * 1024))} ميجابايت.`,
      413
    );
  }

  // A re-encoded PNG is a JPEG now, so the name says so too.
  const ext = extensionOf(prepared);
  const finalPath = /\.[^./]+$/.test(path)
    ? path.replace(/\.[^./]+$/, `.${ext}`)
    : `${path}.${ext}`;

  const token = (await accessToken()) || SUPABASE_KEY;
  // The buckets only accept the types they are for (the list is set in
  // supabase/security-fixes-20261220.sql), and a browser reports a voice note
  // as `audio/webm;codecs=opus`. The parameters are stripped so the stored
  // type is the plain one the bucket knows.
  const contentType =
    String(prepared.type || "application/octet-stream").split(";")[0].trim() ||
    "application/octet-stream";
  const res = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${bucket}/${finalPath}`,
    {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": contentType,
        "x-upsert": "true",
        "cache-control": "3600",
      },
      body: prepared,
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new BackendError(
      `رفع الصورة فشل (${res.status})${detail ? `: ${detail.slice(0, 160)}` : ""
      }`,
      res.status
    );
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${finalPath}`;
};

// ----------------------------------------------------------- chat media ----
// The chat bucket is private (supabase/security-fixes-20261220.sql): a chat
// picture or voice note may only be read by the two people in that
// conversation, through a link that expires. A message still stores the stable
// public-form URL it always did, and these turn it into a signed one on the
// way to the screen. Nothing else in the app has to know the bucket changed.
const CHAT_BUCKET = "chat";
const SIGNED_FOR_MS = 60 * 60 * 1000;
const SIGNED_MARGIN_MS = 60 * 1000;
const signedCache = new Map();

const chatPathOf = (value) => {
  const raw = String(value || "");
  if (!raw) return "";
  const marker = `/storage/v1/object/public/${CHAT_BUCKET}/`;
  const at = raw.indexOf(marker);
  if (at !== -1) {
    const tail = raw.slice(at + marker.length);
    try {
      return decodeURIComponent(tail);
    } catch (err) {
      return tail;
    }
  }
  if (/^https?:/i.test(raw)) return ""; // not one of ours: leave it alone
  return raw.replace(/^\/+/, "");
};

const rememberSigned = (path, url) => {
  if (path && url) {
    signedCache.set(path, { url, until: Date.now() + SIGNED_FOR_MS - SIGNED_MARGIN_MS });
  }
  return url || "";
};

const signedUrlFrom = (answer) => {
  const signed = answer && answer.signedURL ? String(answer.signedURL) : "";
  if (!signed) return "";
  if (/^https?:/i.test(signed)) return signed;
  return `${SUPABASE_URL}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
};

// One call for a whole screen of messages.
const signMedia = async (paths) => {
  const wanted = [...new Set(paths.filter(Boolean))].filter((path) => {
    const held = signedCache.get(path);
    return !(held && held.until > Date.now());
  });
  if (!wanted.length) return;
  const token = (await accessToken()) || SUPABASE_KEY;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/sign/${CHAT_BUCKET}`,
      {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: 3600, paths: wanted }),
      }
    );
    if (!res.ok) return;
    const list = await res.json().catch(() => null);
    if (!Array.isArray(list)) return;
    list.forEach((item) => {
      if (item && item.signedURL) rememberSigned(item.path, signedUrlFrom(item));
    });
  } catch (err) {
    // A missing signature is a picture that does not load, never a page that
    // breaks: the message text is still there.
  }
};

// One file, for a message that just arrived on the socket.
export const mediaFor = async (storedUrl) => {
  const path = chatPathOf(storedUrl);
  if (!path) return storedUrl || null;
  const held = signedCache.get(path);
  if (held && held.until > Date.now()) return held.url;
  const token = (await accessToken()) || SUPABASE_KEY;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/sign/${CHAT_BUCKET}/${path}`,
      {
        method: "POST",
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: 3600 }),
      }
    );
    if (!res.ok) return null;
    const answer = await res.json().catch(() => null);
    return rememberSigned(path, signedUrlFrom(answer)) || null;
  } catch (err) {
    return null;
  }
};

// A list of mapped messages: every mediaUrl becomes a signed one.
const withSignedMedia = async (items) => {
  const paths = items.map((item) => chatPathOf(item.mediaUrl)).filter(Boolean);
  if (!paths.length) return items;
  await signMedia(paths);
  return items.map((item) => {
    const path = chatPathOf(item.mediaUrl);
    if (!path) return item;
    const held = signedCache.get(path);
    return { ...item, mediaUrl: held ? held.url : null };
  });
};

// ---------------------------------------------------------------- auth -----

const signIn = async (body) => {
  const email = String(body.email || "").trim();
  const password = String(body.password || "");
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new BackendError(
      friendlyAuthMessage(
        data.error_description || data.msg || data.message || data.error
      ) || "تسجيل الدخول فشل",
      res.status
    );
  }
  writeSession(sessionFromAuthAnswer(data));
  cachedProfile = null;
  cachedAuthId = null;
  setPendingEmail("");
  const profile = await currentProfile({ create: true, authUser: data.user });
  if (profile.isBlocked) {
    // A blocked account is not signed in at all: the tokens are dropped so
    // nothing can be done with them.
    writeSession(null);
    cachedProfile = null;
    cachedAuthId = null;
    throw new BackendError(
      "الحساب ده محظور. كلّم الإدارة لو فيه حاجة محتاج توضّحها.",
      403,
      "blocked"
    );
  }
  return {
    token: data.access_token,
    user: {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      phone_number: profile.phone_number,
      image: profile.image,
      isAdmin: Boolean(profile.isAdmin),
      isBlocked: Boolean(profile.isBlocked),
      canViewDashboard: Boolean(profile.canViewDashboard),
    },
  };
};

// A session that is already stored, turned back into the user the store keeps.
// Used when the confirmation link brings the tokens back in the address bar:
// nobody typed a password on this page, but Supabase already signed them in.
// The state of the session on load: a person whose account was blocked while
// they were signed in stops here instead of using the site with an old token.
export const sessionState = async () => {
  if (!session) return { user: null, blocked: false };
  const restored = await sessionUser();
  if (!restored) return { user: null, blocked: false };
  if (restored.user && restored.user.isBlocked) {
    writeSession(null);
    cachedProfile = null;
    cachedAuthId = null;
    return { user: null, blocked: true };
  }
  return { user: restored.user, blocked: false };
};

export const sessionUser = async () => {
  if (!session) return null;
  try {
    const token = await accessToken();
    if (!token) return null;
    // A mail link signs this browser in without anybody typing a password. If
    // this browser remembers which address asked for the mail, the session has
    // to belong to that address: otherwise a link somebody else built would
    // put the visitor inside the sender's account (session fixation).
    const wanted = pendingEmail();
    if (wanted) {
      const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      }).catch(() => null);
      const me = who && who.ok ? await who.json().catch(() => null) : null;
      const address = String((me && me.email) || "").toLowerCase();
      if (!address || address !== wanted.toLowerCase()) {
        writeSession(null);
        return null;
      }
    }
    const profile = await currentProfile({ create: true });
    return {
      token,
      user: {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        phone_number: profile.phone_number,
        image: profile.image,
        isAdmin: Boolean(profile.isAdmin),
        isBlocked: Boolean(profile.isBlocked),
        canViewDashboard: Boolean(profile.canViewDashboard),
      },
    };
  } catch (err) {
    writeSession(null);
    return null;
  }
};

// Supabase sends the browser back from the confirmation mail with the session
// in the hash: #access_token=…&refresh_token=…&type=signup. Nothing in the app
// used to read it, so the visitor landed on the register form, signed out, with
// no message. This reads it once, stores the session, and takes the tokens out
// of the address bar so a refresh cannot replay them.
//
// Returns null when the address carries nothing of ours (a normal page load, or
// a plain #anchor), otherwise { status: "confirmed" } or { status: "failed" }.

// The kinds of link this app sends out. A hash carrying anything else is not
// ours to act on.
const EXPECTED_LINK_TYPES = [
  "signup",
  "recovery",
  "invite",
  "magiclink",
  "email_change",
  "email",
];

export const consumeAuthRedirect = () => {
  if (typeof window === "undefined") return null;
  const hash = String(window.location.hash || "").replace(/^#/, "");
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const access = params.get("access_token");
  const refresh = params.get("refresh_token");
  const failure = params.get("error_description") || params.get("error");
  const code = params.get("code");
  const type = params.get("type") || "";
  if (!access && !failure && !code) return null;

  const email = pendingEmail();
  const clean = new URL(window.location.href);
  clean.hash = "";
  clean.searchParams.delete("auth");
  clean.searchParams.delete("confirm");
  clean.searchParams.delete("email");
  try {
    window.history.replaceState({}, "", clean.pathname + clean.search);
  } catch (err) {
    // The address bar is cosmetic here; the session below is what counts.
  }

  if (access && refresh) {
    // Only a link we asked for may sign this browser in. Supabase marks the
    // kind of link with `type`; anything else is a URL somebody built by hand.
    if (type && !EXPECTED_LINK_TYPES.includes(type)) {
      setPendingEmail("");
      return { status: "failed", email, message: "" };
    }
    writeSession({
      access_token: access,
      refresh_token: refresh,
      expires_at: Date.now() + (Number(params.get("expires_in")) || 3600) * 1000,
      user: null,
    });
    cachedProfile = null;
    cachedAuthId = null;
    setPendingEmail("");
    return { status: "confirmed", type, email };
  }

  setPendingEmail("");
  return { status: "failed", email, message: failure || "" };
};

// Where the mail links come back to. Supabase appends the session (or the
// recovery token) to whatever address we send with the request, and it honours
// that address only while it is in Authentication → URL Configuration →
// Redirect URLs; anything else silently falls back to the project's Site URL.
//
// The address is the one the request was made from, which is the live site in
// production and localhost:3000 on the dev server. That is right for both —
// except when the page is not the address the mail should return to (a Vercel
// preview build, or a local build that has to mail the live site). There
// REACT_APP_SITE_URL pins it: set it in Vercel to the live address, leave it
// out of a local .env so the dev server keeps mailing localhost.
const authRedirectUrl = () => {
  if (typeof window === "undefined") return "";
  const pinned = String(process.env.REACT_APP_SITE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  return `${pinned || window.location.origin}/`;
};

const signUp = async (body) => {
  const email = String(body.email || "").trim();
  const password = String(body.password || "");
  const redirect = authRedirectUrl();
  const signupUrl = redirect
    ? `${SUPABASE_URL}/auth/v1/signup?redirect_to=${encodeURIComponent(redirect)}`
    : `${SUPABASE_URL}/auth/v1/signup`;
  const res = await fetch(signupUrl, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      data: {
        name: body.name || "",
        phone_number: body.phone_number || "",
        city: body.city || "",
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new BackendError(
      friendlyAuthMessage(
        data.error_description || data.msg || data.message || data.error
      ) || "إنشاء الحساب فشل",
      res.status
    );
  }
  // An address that already has an account comes back as a success with an
  // empty identities list: Supabase deliberately hides whether an address is
  // registered, and this is the one hint it gives.
  if (
    !data.access_token &&
    Array.isArray(data.identities) &&
    data.identities.length === 0
  ) {
    return {
      token: null,
      user: null,
      exists: true,
      message: "الإيميل ده عليه حساب بالفعل",
    };
  }
  // With "Confirm email" on, Supabase returns a user and no session: the
  // account exists but cannot sign in until the link in the mail is clicked.
  if (data.access_token) {
    writeSession(sessionFromAuthAnswer(data));
    cachedProfile = null;
    cachedAuthId = null;
    const profile = await currentProfile({ create: true, authUser: data.user });
    return {
      token: data.access_token,
      user: {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        phone_number: profile.phone_number,
        image: profile.image,
      },
    };
  }
  // Remember the address: the confirmation link comes back without it, and the
  // login form is prefilled with it.
  setPendingEmail(email);
  return {
    token: null,
    user: data.user || null,
    message: "تم إنشاء الحساب. افتح رسالة التأكيد اللي وصلك على البريد الأول.",
  };
};

// A forgotten password: Supabase mails the link, and the link comes back with
// a session in the hash exactly like the confirmation one (type=recovery). The
// app reads that session the same way, then asks for the new password instead
// of signing anybody in.
const forgotPassword = async (body) => {
  const email = String(body.email || "").trim();
  if (!email) throw new BackendError("اكتب إيميلك الأول", 400);
  const redirect = authRedirectUrl();
  const recoverUrl = redirect
    ? `${SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirect)}`
    : `${SUPABASE_URL}/auth/v1/recover`;
  const res = await fetch(recoverUrl, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new BackendError(
      friendlyAuthMessage(
        data.error_description || data.msg || data.message || data.error
      ) || "مش قادر أبعت اللينك، جرّب تاني",
      res.status
    );
  }
  // Remembered for the same reason as the sign-up address: the link comes
  // back without it.
  setPendingEmail(email);
  return { message: "بعتنالك لينك تغيير كلمة السر على إيميلك." };
};

// The recovery link's own session is what allows this: no password yet, so the
// visitor is only as signed in as the mail made them.
const updatePassword = async (body) => {
  const token = await accessToken();
  if (!token) throw new BackendError("اللينك ده انتهى، اطلب لينك جديد", 401);
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "PUT",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: String(body.password || "") }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new BackendError(
      friendlyAuthMessage(
        data.error_description || data.msg || data.message || data.error
      ) || "مش قادر أغير كلمة السر، جرّب تاني",
      res.status
    );
  }
  return { message: "اتغيرت كلمة السر" };
};

// Deleting the account itself is server work: only the service role may remove
// a user from auth.users. supabase/functions/delete-account does that, after it
// has checked the password and taken care of the listings, the chats and the
// orders. Here we only carry the password over and the session token with it.
const deleteAccount = async (body) => {
  const token = await accessToken();
  if (!token) throw new BackendError("لازم تسجل الدخول الأول", 401);

  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/delete-account`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: String(body.password || "") }),
    });
  } catch (err) {
    throw new BackendError("مش قادر أوصل للسيرفر. اتأكد من النت وجرّب تاني.", 0);
  }

  if (res.status === 404) {
    throw new BackendError(
      "دالة حذف الحساب مش منشورة على Supabase لسه.",
      404
    );
  }

  const raw = await res.text().catch(() => "");
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch (err) {
    data = null;
  }
  if (!res.ok) {
    throw new BackendError(
      (data && (data.message || data.detail)) || "حذف الحساب فشل",
      res.status
    );
  }

  // The account is gone; so is everything this tab was holding on to.
  writeSession(null);
  cachedProfile = null;
  cachedAuthId = null;
  setPendingEmail("");
  return { deleted: true, message: "تم حذف الحساب" };
};

// --------------------------------------------------------------- writes ----

const updateDetails = async (body) => {
  const profile = await currentProfile({ create: true });
  const patch = {};
  if (body.name !== undefined) patch.name = String(body.name);
  if (body.phone_number !== undefined)
    patch.phone_number = String(body.phone_number);
  if (body.city !== undefined) patch.city = String(body.city || "").trim() || null;

  const updated = await rest(
    `profiles?id=eq.${encodeURIComponent(
      profile.id
    )}&select=id,name,image,image_key`,
    { method: "PATCH", body: patch, prefer: "return=representation" }
  );
  const row = (updated.data || [])[0] || { ...profile, ...patch };
  const user = {
    id: row.id,
    name: row.name,
    // The patch's answer cannot carry these any more; the cached profile can.
    email: profile.email,
    phone_number:
      patch.phone_number !== undefined ? patch.phone_number : profile.phone_number,
    city: patch.city !== undefined ? patch.city : profile.city,
    image: row.image || null,
  };
  cachedProfile = { authId: cachedAuthId, profile: user };
  return { payload: user, data: user, user, message: "تم التحديث بنجاح" };
};

const updateImage = async (body) => {
  const profile = await currentProfile({ create: true });
  const file = body.image;
  if (!file || typeof file === "string") {
    throw new BackendError("مفيش صورة في الطلب", 400);
  }
  const url = await upload(
    AVATARS_BUCKET,
    file,
    `${await authUserId()}/avatar-${Date.now()}.${extensionOf(file)}`,
    MAX_AVATAR_BYTES
  );
  const updated = await rest(
    `profiles?id=eq.${encodeURIComponent(profile.id)}&select=id,name,image,image_key`,
    { method: "PATCH", body: { image: url }, prefer: "return=representation" }
  );
  const row = (updated.data || [])[0] || { ...profile, image: url };
  const user = {
    id: row.id,
    name: row.name,
    email: profile.email,
    phone_number: profile.phone_number,
    image: row.image || null,
  };
  cachedProfile = { authId: cachedAuthId, profile: user };
  return { payload: user, data: user, user, message: "تم تحديث الصورة" };
};

const createProduct = async (body) => {
  const profile = await currentProfile({ create: true });
  const files = []
    .concat(body["images[]"] || body.images || [])
    .filter((file) => file && typeof file !== "string");

  // The same cap the form checks and the database enforces
  // (supabase/privacy-limits-and-llm.sql): 6 pictures to a listing.
  if (files.length > MAX_IMAGES) {
    throw new BackendError(`أقصى عدد صور للإعلان ${MAX_IMAGES} صور.`, 400);
  }

  const city =
    (body.city && String(body.city)) ||
    (body.gov && String(body.gov)) ||
    (body.location && !/^\d+$/.test(String(body.location))
      ? String(body.location)
      : null);

  const price = Number(body.amount || body.price || 0);

  const insertRow = {
    method: "POST",
    body: [
      {
        title: String(body.title || "").trim(),
        description: body.desc || body.description || null,
        price: Number.isFinite(price) ? price : 0,
        city,
        category_id: body.category_id ? Number(body.category_id) : null,
        user_id: profile.id,
        duration: body.duration ? Number(body.duration) : 0,
        enum_durations: body.enum_durations || "",
        deal: dealList(body.deal).join(",") || null,
        discount: body.discount ? Number(body.discount) : null,
        conditions: body.conditions || null,
        condition: body.condition || null,
        available: true,
      },
    ],
    prefer: "return=representation",
  };

  // The 3-listing cap for an unverified account is a rule in the database
  // (public.limit_new_account_products). Its sentence is shown as it is, and
  // the code lets the form offer the verification request next to it.
  let inserted;
  try {
    inserted = await rest("products", insertRow);
  } catch (err) {
    if (err && /توثّق|verified/i.test(err.message || "")) {
      throw new BackendError(err.message, 403, "verification_required");
    }
    throw err;
  }

  const row = (inserted.data || [])[0];
  if (!row) throw new BackendError("المنتج ماتسجلش، جرّب تاني", 500);

  if (files.length) {
    const owner = await authUserId();

    const rows = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const url = await upload(
        PRODUCTS_BUCKET,
        file,
        `${owner}/${row.id}-${index}-${Date.now()}.${extensionOf(file)}`,
        MAX_IMAGE_BYTES
      );
      rows.push({ product_id: row.id, image: url, position: index });
    }
    await rest("product_images", {
      method: "POST",
      body: rows,
      prefer: "return=minimal",
    });
    await rest(`products?id=eq.${encodeURIComponent(row.id)}`, {
      method: "PATCH",
      body: { image: rows[0].image },
      prefer: "return=minimal",
    });
    row.image = rows[0].image;
  }

  const created = toListItem(row);
  return {
    data: created,
    payload: created,
    product: created,
    // What the database actually kept, so the form can show it back instead of
    // letting a missing category or city go unnoticed.
    saved: {
      id: row.id,
      category_id: row.category_id,
      city: row.city,
      deal: row.deal,
    },
    message: "تمت الإضافة بنجاح",
  };
};

// Editing a listing: the same fields the create form posts, written over the
// row the person already owns. New photos replace the old gallery; picking no
// photos leaves the pictures exactly as they were.
const updateProduct = async (id, body) => {
  const profile = await currentProfile({ create: true });
  const files = []
    .concat(body["images[]"] || body.images || [])
    .filter((file) => file && typeof file !== "string");

  // The same cap the form checks and the database enforces.
  if (files.length > MAX_IMAGES) {
    throw new BackendError(`أقصى عدد صور للإعلان ${MAX_IMAGES} صور.`, 400);
  }

  const patch = {};
  if (body.title !== undefined) patch.title = String(body.title || "").trim();
  if (body.desc !== undefined || body.description !== undefined)
    patch.description = body.desc || body.description || null;
  if (body.conditions !== undefined)
    patch.conditions = body.conditions || null;
  if (body.condition !== undefined)
    patch.condition = body.condition || null;
  if (body.category_id) patch.category_id = Number(body.category_id);
  if (body.amount !== undefined || body.price !== undefined) {
    const price = Number(body.amount || body.price || 0);
    patch.price = Number.isFinite(price) ? price : 0;
  }
  if (body.duration !== undefined) patch.duration = Number(body.duration) || 0;
  if (body.enum_durations !== undefined)
    patch.enum_durations = body.enum_durations || "";
  if (body.deal !== undefined)
    patch.deal = dealList(body.deal).join(",") || null;
  if (body.discount !== undefined)
    patch.discount = body.discount === "" ? null : Number(body.discount);
  if (body.city) patch.city = String(body.city);

  // The user_id filter is the same rule the RLS policy enforces, so an answer
  // with no row means this listing is not the caller's.
  const updated = await rest(
    `products?id=eq.${encodeURIComponent(
      id
    )}&user_id=eq.${encodeURIComponent(profile.id)}`,
    { method: "PATCH", body: patch, prefer: "return=representation" }
  );
  const row = (updated.data || [])[0];
  if (!row) throw new BackendError("الإعلان ده مش بتاعك أو اتحذف", 403);

  if (files.length) {
    const owner = await authUserId();
    const rows = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const url = await upload(
        PRODUCTS_BUCKET,
        file,
        `${owner}/${row.id}-${index}-${Date.now()}.${extensionOf(file)}`,
        MAX_IMAGE_BYTES
      );
      rows.push({ product_id: row.id, image: url, position: index });
    }
    // The old pictures go first: the database refuses a seventh one.
    await rest(`product_images?product_id=eq.${encodeURIComponent(row.id)}`, {
      method: "DELETE",
      prefer: "return=minimal",
    });
    await rest("product_images", {
      method: "POST",
      body: rows,
      prefer: "return=minimal",
    });
    await rest(`products?id=eq.${encodeURIComponent(row.id)}`, {
      method: "PATCH",
      body: { image: rows[0].image },
      prefer: "return=minimal",
    });
    row.image = rows[0].image;
  }

  const saved = toListItem(row);
  return {
    data: saved,
    payload: saved,
    product: saved,
    saved: {
      id: row.id,
      category_id: row.category_id,
      city: row.city,
      deal: row.deal,
    },
    message: "تم حفظ التعديل",
  };
};

const deleteProduct = async (id) => {
  const profile = await currentProfile({ create: true });
  const deleted = await rest(
    `products?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(
      profile.id
    )}`,
    { method: "DELETE", prefer: "return=representation" }
  );
  // RLS quietly deletes nothing when the row is not yours: say so instead of
  // letting the page think it worked.
  if (!deleted.data || !deleted.data.length) {
    throw new BackendError("المنتج ده مش بتاعك أو اتحذف بالفعل", 403);
  }
  return { success: true, message: "تم حذف المنتج" };
};

// Marking what happened to a listing: sold, swapped, or rented until a date.
// Only the owner can do it, twice over: the user_id filter here, and the
// "own products update" policy in the database.
// -------------------------------------------------- waiting for a rental ----
// «بلّغني لما يرجع متاح»: a row in public.rental_notices, written and read by
// three functions that check who is calling
// (supabase/rental-availability-20261220.sql). The notification itself is
// written by the database on the day the rental ends.

const watchListing = async (productId) => {
  const { data } = await rest("rpc/watch_rented_listing", {
    method: "POST",
    body: { p_product_id: Number(productId) || null },
  });
  const state = data || {};
  return { ...state, data: state, payload: state };
};

const unwatchListing = async (productId) => {
  const { data } = await rest("rpc/unwatch_rented_listing", {
    method: "POST",
    body: { p_product_id: Number(productId) || null },
  });
  const state = data || {};
  return { ...state, data: state, payload: state };
};

const rentalWatch = async (productId) => {
  const { data } = await rest("rpc/my_rental_watch", {
    method: "POST",
    body: { p_product_id: Number(productId) || null },
  });
  const state = data || {};
  return {
    ...state,
    data: state,
    payload: state,
    watching: Boolean(state.watching),
  };
};

const setListingState = async (id, body) => {
  const profile = await currentProfile({ create: true });
  const state = String(body.state || body.listing_state || "").toLowerCase();
  if (!LISTING_STATES.includes(state)) {
    throw new BackendError("حالة الإعلان غير معروفة", 400);
  }

  const patch = {
    listing_state: state,
    // A rental keeps the listing offered; the other two take it off the site.
    available: state === "active" || state === "rented",
    rent_until: null,
  };

  if (state === "rented") {
    // The owner picks the day it comes back. `days` is still accepted, for a
    // caller that counts days instead of naming the date.
    const named = String(body.until || body.rent_until || "").slice(0, 10);
    let end;
    if (/^\d{4}-\d{2}-\d{2}$/.test(named)) {
      end = named;
    } else {
      const days = Math.min(
        365,
        Math.max(1, Math.round(Number(body.days || body.duration || 0) || 0))
      );
      if (!Number.isFinite(days) || days < 1) {
        throw new BackendError("اختار تاريخ رجوع الإعلان", 400);
      }
      const date = new Date();
      date.setDate(date.getDate() + days);
      const pad = (value) => String(value).padStart(2, "0");
      end = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
        date.getDate()
      )}`;
    }
    if (end <= today()) {
      throw new BackendError("اختار تاريخ بعد النهارده", 400);
    }
    patch.rent_until = end;
  }

  const updated = await rest(
    `products?id=eq.${encodeURIComponent(
      id
    )}&user_id=eq.${encodeURIComponent(profile.id)}`,
    { method: "PATCH", body: patch, prefer: "return=representation" }
  );
  const row = (updated.data || [])[0];
  // RLS quietly updates nothing when the row is not yours.
  if (!row) throw new BackendError("الإعلان ده مش بتاعك أو اتحذف", 403);

  const saved = toListItem(row);
  return {
    data: saved,
    payload: saved,
    product: saved,
    message:
      state === "sold"
        ? "تم تسجيل إن الإعلان اتباع"
        : state === "swapped"
          ? "تم تسجيل إن الإعلان اتبدّل"
          : state === "rented"
            ? "تم تسجيل الإيجار"
            : "الإعلان رجع متاح",
  };
};

// ------------------------------------------------------------------ orders ----
// Stage 1 of payments: two people closing a deal on a listing, with no money
// moving yet. Every rule lives in the database
// (supabase/orders-stage1-20261219.sql): who may move an order, that a deal
// needs both sides, and what a finished deal does to the listing. This file
// only calls its functions.

const createOrder = async (body) => {
  const productId = Number((body && (body.product_id ?? body.productId)) || 0);
  if (!productId) throw new BackendError("الإعلان مش معروف", 400);
  const { data } = await rest("rpc/create_order", {
    method: "POST",
    body: {
      p_product_id: productId,
      p_deal: (body && body.deal) || null,
    },
  });
  return {
    data,
    payload: data,
    order: data,
    message: "الصفقة اتبعتت للبايع يأكدها",
  };
};

const myOrders = async () => {
  const { data } = await rest("rpc/my_orders", { method: "POST", body: {} });
  const buying = (data && data.buying) || [];
  const selling = (data && data.selling) || [];
  return {
    data: { buying, selling },
    payload: { buying, selling },
    buying,
    selling,
  };
};

// What the listing page needs about this person and this listing: the order
// they already have on it, and whether the review form should be open.
const productOrderState = async (productId) => {
  const { data } = await rest("rpc/product_order_state", {
    method: "POST",
    body: { p_product_id: Number(productId) || null },
  });
  const state = data || {};
  // The page reads the names the database function answers with
  // (can_review, already_reviewed). They are repeated at the top level here,
  // next to the camelCase copies, so this endpoint and the demo mock answer
  // the same shape. Without them the page read undefined and kept the review
  // form shut on a deal that was already completed.
  return {
    ...state,
    data: state,
    payload: state,
    order: state.order || null,
    can_review: Boolean(state.can_review),
    already_reviewed: Boolean(state.already_reviewed),
    canReview: Boolean(state.can_review),
    alreadyReviewed: Boolean(state.already_reviewed),
  };
};

const transitionOrder = async (orderId, body) => {
  const status = String(
    (body && (body.status || body.new_status)) || ""
  ).toLowerCase();
  if (!status) throw new BackendError("الحالة الجديدة مش معروفة", 400);
  const { data } = await rest("rpc/transition_order", {
    method: "POST",
    body: {
      p_order_id: Number(orderId),
      p_new_status: status,
      p_reason: (body && body.reason) || null,
    },
  });
  return { data, payload: data, order: data };
};

const openDispute = async (orderId, body) => {
  const reason = String((body && body.reason) || "").trim();
  if (!reason) throw new BackendError("اكتب سبب النزاع", 400);
  const { data } = await rest("rpc/open_dispute", {
    method: "POST",
    body: {
      p_order_id: Number(orderId),
      p_reason: reason,
      p_details: (body && body.details) || null,
    },
  });
  return { data, payload: data, order: data };
};

// The admin's open disputes, with the reason and both people
// (supabase/admin-disputes-20261219.sql). Refused to anyone else by the
// function itself.
const adminDisputes = async () => {
  const { data } = await rest("rpc/admin_disputes", { method: "POST", body: {} });
  const list = Array.isArray(data) ? data : [];
  return { data: list, payload: list, disputes: list };
};

const adminOrders = async () => {
  const { data } = await rest("rpc/admin_orders", {
    method: "POST",
    body: { p_limit: 200 },
  });
  const list = Array.isArray(data) ? data : [];
  return { data: list, payload: list, orders: list };
};

// -------------------------------------------------------------- payments ----
// Paying for the cart. Both calls go to the Paymob Edge Function
// (supabase/functions/paymob-checkout), which holds the secret key, reads
// every price from the database itself and answers with the hosted checkout
// link. Nothing here decides what anything costs, and nothing here can mark an
// order paid: only the provider's signed callback does that
// (supabase/functions/paymob-callback).

const paymentFunction = async (body) => {
  const token = await accessToken();
  if (!token) throw new BackendError("لازم تسجل الدخول الأول", 401);

  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/paymob-checkout`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body || {}),
    });
  } catch (err) {
    throw new BackendError("مش قادر أوصل لسيرفر الدفع. اتأكد من النت وجرّب تاني.", 0);
  }

  if (res.status === 404) {
    throw new BackendError(
      "دالة الدفع مش منشورة على Supabase لسه. اتبع خطوات النشر في README-PAYMENTS.md.",
      404
    );
  }

  const raw = await res.text().catch(() => "");
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch (err) {
    data = null;
  }
  if (!res.ok) {
    const detail =
      (data && (data.detail || data.message)) || raw.slice(0, 200) || "";
    throw new BackendError(
      detail || `سيرفر الدفع رد بـ ${res.status}`,
      res.status
    );
  }
  return data || {};
};

// One payment for the whole cart: the database turns every listing in it into
// its own order, and the provider is asked for the total once.
const startCheckout = async (body) => {
  const ids = (Array.isArray(body && body.product_ids) ? body.product_ids : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (!ids.length) throw new BackendError("العربة فاضية", 400);

  const data = await paymentFunction({ action: "start", product_ids: ids });
  return { data, payload: data, checkout: data };
};

// What the page is allowed to know while it waits: the attempt and its orders.
const checkoutStatus = async (checkoutId) => {
  const id = Number(checkoutId);
  if (!Number.isFinite(id) || id <= 0) {
    throw new BackendError("رقم الدفعة مش معروف", 400);
  }
  const data = await paymentFunction({ action: "status", checkout_id: id });
  return { data, payload: data, checkout: data };
};

// ------------------------------------------------------------ favourites ----

const FAVORITE_COLUMNS = `created_at,product:products(${PRODUCT_COLUMNS})`;

const listFavorites = async () => {
  const token = await accessToken();
  if (!token) return { data: [], payload: [] };
  const profile = await currentProfile({ create: true });
  const { data } = await rest(
    `favorites?user_id=eq.${encodeURIComponent(
      profile.id
    )}&select=${FAVORITE_COLUMNS}&order=created_at.desc`
  );
  const items = (data || [])
    .map((row) => row.product)
    .filter(Boolean)
    // A favourite whose listing has been sold or swapped is not offered any
    // more, so it leaves the favourites list with the rest of the site.
    .filter((row) => !isGone(row))
    .map(toListItem);
  return { data: items, payload: items };
};

const addFavorite = async (body) => {
  const profile = await currentProfile({ create: true });
  const productId = Number(body.product_id || body.id || body.productId);
  if (!productId) throw new BackendError("مفيش منتج في الطلب", 400);
  const inserted = await rest(
    "favorites?on_conflict=user_id,product_id",
    {
      method: "POST",
      body: [{ user_id: profile.id, product_id: productId }],
      prefer: "return=representation,resolution=merge-duplicates",
    }
  );
  const row = (inserted.data || [])[0] || {};
  return {
    data: { id: productId, product_id: productId, ...row },
    payload: { id: productId, product_id: productId, ...row },
    message: "تمت الإضافة للمفضلة",
  };
};

// The app deletes by the product id it holds in the favourites list.
const removeFavorite = async (productId) => {
  const profile = await currentProfile({ create: true });
  await rest(
    `favorites?user_id=eq.${encodeURIComponent(
      profile.id
    )}&product_id=eq.${encodeURIComponent(productId)}`,
    { method: "DELETE", prefer: "return=minimal" }
  );
  return { success: true, message: "تم الحذف من المفضلة" };
};

// ------------------------------------------------------------------ cart ----
// The cart used to live only in the browser, so it was per device. It is one
// row per person per listing now (supabase/cart-shared-20261221.sql), which is
// what makes the phone and the website show the same cart.

const CART_COLUMNS = `created_at,product:products(${PRODUCT_COLUMNS})`;

const toCartItem = (product) => ({
  id: String(product.id),
  title: product.title || "",
  image: imageFor(product),
  price: Number(product.price) || 0,
  city: product.city || "",
  duration: product.duration || 0,
  enum_durations: product.enum_durations || "",
  quantity: 1,
});

const listCart = async () => {
  const token = await accessToken();
  if (!token) return { data: [], payload: [] };
  const profile = await currentProfile({ create: true });
  const { data } = await rest(
    `cart_items?user_id=eq.${encodeURIComponent(
      profile.id
    )}&select=${CART_COLUMNS}&order=created_at.asc`
  );
  const items = (data || [])
    .map((row) => row.product)
    .filter(Boolean)
    // A listing that was sold or hidden leaves the cart with the rest of the site.
    .filter((row) => !isGone(row))
    .map(toCartItem);
  return { data: items, payload: items };
};

const addCartItem = async (body) => {
  const profile = await currentProfile({ create: true });
  const productId = Number(body.product_id || body.id || body.productId);
  if (!productId) throw new BackendError("مفيش منتج في الطلب", 400);
  // ignore-duplicates, not merge-duplicates: a second add of the same listing
  // is a no-op, and ON CONFLICT DO NOTHING needs only the insert policy. The
  // merge form (DO UPDATE) would also need an update policy on the table.
  await rest("cart_items?on_conflict=user_id,product_id", {
    method: "POST",
    body: [{ user_id: profile.id, product_id: productId }],
    prefer: "return=minimal,resolution=ignore-duplicates",
  });
  return { data: { id: String(productId) }, payload: { id: String(productId) } };
};

const removeCartItem = async (productId) => {
  const profile = await currentProfile({ create: true });
  await rest(
    `cart_items?user_id=eq.${encodeURIComponent(
      profile.id
    )}&product_id=eq.${encodeURIComponent(productId)}`,
    { method: "DELETE", prefer: "return=minimal" }
  );
  return { success: true };
};

const clearCartItems = async () => {
  const profile = await currentProfile({ create: true });
  await rest(`cart_items?user_id=eq.${encodeURIComponent(profile.id)}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
  return { success: true };
};

// ---------------------------------------------------------------- chat ----

// التعديل والحذف وعلامة التوصيل محتاجين ٣ أعمدة جديدة في public.messages
// (supabase/chat-message-tools.sql). لو الملف ده لسه ما اتشغّلش، الشات بيفتح
// عادي من غير الأدوات دي بدل ما يقف.
const MESSAGE_COLUMNS =
  "id,body,kind,media_url,sender_id,created_at,read_at,delivered_at,edited_at,deleted_at";
const LEGACY_MESSAGE_COLUMNS =
  "id,body,kind,media_url,sender_id,created_at,read_at";

let messageTools = null;
const hasMessageTools = async () => {
  if (messageTools !== null) return messageTools;
  try {
    await rest("messages?select=delivered_at&limit=1");
    messageTools = true;
  } catch (err) {
    messageTools = false;
  }
  return messageTools;
};

const CONVERSATION_SELECT = [
  "id",
  "product_id",
  "last_message_at",
  "buyer:profiles!conversations_buyer_fk(id,name,image,image_key)",
  "seller:profiles!conversations_seller_fk(id,name,image,image_key)",
  "product:products(id,title,image,image_key)",
].join(",");

const personOf = (row) =>
  row
    ? { id: row.id, name: row.name, image: profileImage(row) }
    : { id: 0, name: "مستخدم", image: profileImage(null) };

const toConversation = (row, meId, last, unread) => {
  const iAmBuyer = String(row.buyer && row.buyer.id) === String(meId);
  return {
    id: row.id,
    productId: row.product_id,
    product: row.product
      ? {
        id: row.product.id,
        title: row.product.title,
        image: imageFor(row.product),
      }
      : null,
    other: personOf(iAmBuyer ? row.seller : row.buyer),
    lastMessage: last
      ? {
        text: last.deleted_at ? "اتحذفت الرسالة" : last.body,
        at: last.created_at,
        mine: String(last.sender_id) === String(meId),
      }
      : null,
    unread: unread || 0,
    lastMessageAt: row.last_message_at,
  };
};

const listConversations = async () => {
  const profile = await currentProfile({ create: true });
  const tools = await hasMessageTools();
  const { data } = await rest(
    `conversations?or=(buyer_id.eq.${profile.id},seller_id.eq.${profile.id})&select=${CONVERSATION_SELECT}&order=last_message_at.desc`
  );
  const rows = data || [];
  const last = {};
  const unread = {};
  if (rows.length) {
    const ids = rows.map((row) => row.id).join(",");
    const { data: messages } = await rest(
      `messages?conversation_id=in.(${ids})&select=conversation_id,body,created_at,sender_id${tools ? ",deleted_at" : ""
      }&order=created_at.desc`
    );
    (messages || []).forEach((message) => {
      if (!last[message.conversation_id]) last[message.conversation_id] = message;
    });
    const { data: unseen } = await rest(
      `messages?conversation_id=in.(${ids})&read_at=is.null&sender_id=neq.${profile.id
      }${tools ? "&deleted_at=is.null" : ""}&select=conversation_id`
    );
    (unseen || []).forEach((message) => {
      unread[message.conversation_id] = (unread[message.conversation_id] || 0) + 1;
    });
  }
  return {
    data: rows.map((row) =>
      toConversation(row, profile.id, last[row.id], unread[row.id] || 0)
    ),
    me: profile.id,
    features: { messageTools: tools },
  };
};

// Opens the conversation about a product with its seller, or returns the one
// that already exists.
const openConversation = async (body) => {
  const profile = await currentProfile({ create: true });
  const productId = body.product_id ? Number(body.product_id) : null;
  let sellerId = body.seller_id ? Number(body.seller_id) : null;

  if (!sellerId && productId) {
    const { data } = await rest(
      `products?id=eq.${encodeURIComponent(productId)}&select=user_id`
    );
    const row = (data || [])[0];
    sellerId = row && row.user_id ? Number(row.user_id) : null;
  }
  if (!sellerId) throw new BackendError("مش لاقي صاحب المنتج", 404);
  if (String(sellerId) === String(profile.id)) {
    throw new BackendError("المنتج ده بتاعك، مش هتقدر تكلّم نفسك", 400);
  }

  const productFilter = productId
    ? `product_id=eq.${productId}`
    : "product_id=is.null";
  const { data: found } = await rest(
    `conversations?buyer_id=eq.${profile.id}&seller_id=eq.${sellerId}&${productFilter}&select=id`
  );
  const existing = (found || [])[0];
  if (existing) return { data: { id: existing.id }, me: profile.id };

  const inserted = await rest("conversations", {
    method: "POST",
    body: [{ product_id: productId, buyer_id: profile.id, seller_id: sellerId }],
    prefer: "return=representation",
  });
  const row = (inserted.data || [])[0];
  if (!row) throw new BackendError("المحادثة ماتعملتش، جرّب تاني", 500);
  return { data: { id: row.id }, me: profile.id };
};

const toMessage = (row, meId) => ({
  id: row.id,
  text: row.body || "",
  kind: row.kind || "text",
  mediaUrl: row.media_url || null,
  at: row.created_at,
  readAt: row.read_at,
  deliveredAt: row.delivered_at || null,
  editedAt: row.edited_at || null,
  deletedAt: row.deleted_at || null,
  senderId: row.sender_id,
  me: String(row.sender_id) === String(meId),
});

const listMessages = async (conversationId) => {
  const profile = await currentProfile({ create: true });
  const tools = await hasMessageTools();
  const { data } = await rest(
    `messages?conversation_id=eq.${encodeURIComponent(conversationId)}&select=${tools ? MESSAGE_COLUMNS : LEGACY_MESSAGE_COLUMNS
    }&order=created_at`
  );
  return {
    data: await withSignedMedia((data || []).map((row) => toMessage(row, profile.id))),
    me: profile.id,
    features: { messageTools: tools },
  };
};

// A message is text, a picture or a voice note. The file goes to the chat
// bucket first, then the message row carries its public URL.
const sendMessage = async (conversationId, payload) => {
  const profile = await currentProfile({ create: true });
  const text = String((payload && payload.body) || "").trim();
  const file = payload && payload.media;
  const kind = file
    ? payload.kind === "audio"
      ? "audio"
      : "image"
    : "text";
  if (!text && (!file || typeof file === "string")) {
    throw new BackendError("اكتب رسالة الأول", 400);
  }

  let mediaUrl = null;
  if (file && typeof file !== "string") {
    mediaUrl = await upload(
      CHAT_BUCKET,
      file,
      `${await authUserId()}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${extensionOf(file)}`,
      MAX_CHAT_MEDIA_BYTES
    );
  }

  const inserted = await rest("messages", {
    method: "POST",
    body: [
      {
        conversation_id: Number(conversationId),
        sender_id: profile.id,
        body: text || "",
        kind,
        media_url: mediaUrl,
      },
    ],
    prefer: "return=representation",
  });
  const row = (inserted.data || [])[0];
  if (!row) throw new BackendError("الرسالة مابعتتش، جرّب تاني", 500);
  return {
    data: (await withSignedMedia([toMessage(row, profile.id)]))[0],
    me: profile.id,
  };
};

// Marks the other side's messages in this conversation as read.
const markConversationRead = async (conversationId) => {
  const profile = await currentProfile({ create: true });
  await rest(
    `messages?conversation_id=eq.${encodeURIComponent(
      conversationId
    )}&sender_id=neq.${profile.id}&read_at=is.null`,
    { method: "PATCH", body: { read_at: new Date().toISOString() }, prefer: "return=minimal" }
  );
  return { success: true };
};

// وصلت لتطبيق الطرف التاني (علامة الصح التانية).
const markConversationDelivered = async (conversationId) => {
  const profile = await currentProfile({ create: true });
  if (!(await hasMessageTools())) return { success: false };
  await rest(
    `messages?conversation_id=eq.${encodeURIComponent(
      conversationId
    )}&sender_id=neq.${profile.id}&delivered_at=is.null`,
    {
      method: "PATCH",
      body: { delivered_at: new Date().toISOString() },
      prefer: "return=minimal",
    }
  );
  return { success: true };
};

// تعديل رسالة بعتها: النص بس، وفي أول ٥ دقايق. القاعدة نفسها مفروضة في
// الداتابيز (supabase/chat-message-tools.sql)، فالرسالة اللي عدّت المدة
// بترجع بخطأ من السيرفر مش من الواجهة.
const editMessage = async (messageId, payload) => {
  const profile = await currentProfile({ create: true });
  const text = String((payload && payload.body) || "").trim();
  if (!text) throw new BackendError("اكتب الرسالة الأول", 400);
  if (!(await hasMessageTools())) {
    throw new BackendError(
      "التعديل محتاج تشغيل ملف supabase/chat-message-tools.sql في الـSQL Editor الأول",
      400
    );
  }
  const updated = await rest(
    `messages?id=eq.${encodeURIComponent(messageId)}&select=${MESSAGE_COLUMNS}`,
    { method: "PATCH", body: { body: text }, prefer: "return=representation" }
  );
  const row = (updated.data || [])[0];
  if (!row) throw new BackendError("الرسالة ماتعدلتش، جرّب تاني", 500);
  return { data: toMessage(row, profile.id), me: profile.id };
};

// حذف الرسالة للطرفين: الصف بيفضل، النص والملف بيتمسحوا، والطرف التاني بيشوف
// «اتحذفت الرسالة» في نفس مكانها.
const deleteMessage = async (messageId) => {
  const profile = await currentProfile({ create: true });
  if (!(await hasMessageTools())) {
    throw new BackendError(
      "الحذف محتاج تشغيل ملف supabase/chat-message-tools.sql في الـSQL Editor الأول",
      400
    );
  }
  const updated = await rest(
    `messages?id=eq.${encodeURIComponent(messageId)}&select=${MESSAGE_COLUMNS}`,
    {
      method: "PATCH",
      body: {
        body: "",
        kind: "text",
        media_url: null,
        deleted_at: new Date().toISOString(),
      },
      prefer: "return=representation",
    }
  );
  const row = (updated.data || [])[0];
  if (!row) throw new BackendError("الرسالة ماتحذفتش، جرّب تاني", 500);
  return { data: toMessage(row, profile.id), me: profile.id };
};

// --------------------------------------------------------- notifications ----

const toNotification = (row) => ({
  id: row.id,
  kind: row.kind,
  title: row.title,
  body: row.body || "",
  link: row.link || null,
  read: Boolean(row.read_at),
  at: row.created_at,
  actor: row.actor
    ? { id: row.actor.id, name: row.actor.name, image: profileImage(row.actor) }
    : null,
});

const listNotifications = async () => {
  const profile = await currentProfile({ create: true });
  // A rental that ended while nobody was looking turns into a notification
  // here, on the way to reading the list. A database without the rental file
  // yet simply answers nothing and the list still loads.
  await rest("rpc/flush_rental_notices", { method: "POST", body: {} }).catch(
    () => { }
  );
  const { data } = await rest(
    `notifications?user_id=eq.${profile.id}&select=id,kind,title,body,link,read_at,created_at,actor:profiles!notifications_actor_id_fkey(id,name,image,image_key)&order=created_at.desc&limit=30`
  );
  const { data: unreadRows } = await rest(
    `notifications?user_id=eq.${profile.id}&read_at=is.null&select=id`
  );
  return {
    data: (data || []).map(toNotification),
    unread: (unreadRows || []).length,
  };
};

const readAllNotifications = async () => {
  const profile = await currentProfile({ create: true });
  await rest(
    `notifications?user_id=eq.${profile.id}&read_at=is.null`,
    {
      method: "PATCH",
      body: { read_at: new Date().toISOString() },
      prefer: "return=minimal",
    }
  );
  return { success: true };
};

const readNotification = async (id) => {
  const profile = await currentProfile({ create: true });
  await rest(
    `notifications?id=eq.${encodeURIComponent(id)}&user_id=eq.${profile.id}`,
    {
      method: "PATCH",
      body: { read_at: new Date().toISOString() },
      prefer: "return=minimal",
    }
  );
  return { success: true };
};

// Signing out: drop the Supabase session and the cached profile, so the next
// call is anonymous again.
const signOut = async () => {
  try {
    const token = await accessToken();
    if (token) {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      });
    }
  } catch (err) {
    // Offline or already expired: the local session still has to go.
  }
  writeSession(null);
  cachedProfile = null;
  cachedAuthId = null;
  return { success: true, message: "تم تسجيل الخروج" };
};

// ------------------------------------------------- reviews and reports ----

const REVIEW_REASONS = [
  "إعلان مكرر",
  "محتوى غير لائق",
  "سعر مضلل",
  "منتج مش موجود",
  "نصب أو احتيال",
  "حاجة تانية",
];

// One review per person per product: a second one edits the first.
const saveReview = async (productId, body) => {
  const profile = await currentProfile({ create: true });
  const rate = Math.round(Number(body.rate) || 0);
  if (rate < 1 || rate > 5) throw new BackendError("اختار من نجمة لخمس نجوم", 400);

  const payload = {
    product_id: Number(productId),
    author_id: profile.id,
    author_name: profile.name,
    rate,
    title: String(body.title || "").slice(0, 120),
    description: String(body.description || "").slice(0, 1000),
  };

  const { data: found } = await rest(
    `reviews?product_id=eq.${encodeURIComponent(
      productId
    )}&author_id=eq.${profile.id}&select=id`
  );
  const existing = (found || [])[0];

  if (existing) {
    await rest(`reviews?id=eq.${existing.id}`, {
      method: "PATCH",
      body: { rate, title: payload.title, description: payload.description },
      prefer: "return=minimal",
    });
  } else {
    await rest("reviews", {
      method: "POST",
      body: [payload],
      prefer: "return=minimal",
    });
  }
  return { success: true, message: "تم حفظ تقييمك" };
};

const fileReport = async (body) => {
  const productId = Number(body.product_id);
  const reason = String(body.reason || "").trim();
  if (!productId) throw new BackendError("مفيش إعلان في الطلب", 400);
  if (!REVIEW_REASONS.includes(reason)) {
    throw new BackendError("اختار سبب البلاغ", 400);
  }
  // One report per person per listing: the function answers "already" with the
  // date instead of failing on the unique rule.
  const { data } = await rest("rpc/file_report", {
    method: "POST",
    body: {
      p_product_id: productId,
      p_reason: reason,
      p_details: String(body.details || "").slice(0, 1000) || null,
    },
  });
  const answer = data || {};
  if (answer.already) {
    return {
      success: true,
      already: true,
      at: answer.at || null,
      status: answer.status || "open",
      message: "انت بلّغت عن الإعلان ده قبل كده.",
    };
  }
  return { success: true, already: false, id: answer.id, message: "وصلنا البلاغ، شكراً" };
};

// ---------------------------------------------------------------- admin ----

const requireAdmin = async () => {
  const profile = await currentProfile({ create: true });
  if (!profile.isAdmin) throw new BackendError("الصفحة دي للمشرف بس", 403);
  return profile;
};

const listReports = async () => {
  await requireAdmin();
  const { data } = await rest(
    `reports?select=id,reason,details,status,created_at,product:products!reports_product_id_fkey(id,title,image,image_key,user_id,owner:profiles!products_user_id_fkey(id,name,is_blocked)),reporter:profiles!reports_reporter_id_fkey(id,name,image,image_key)&order=created_at.desc&limit=100`
  );
  return {
    data: (data || []).map((row) => ({
      id: row.id,
      reason: row.reason,
      details: row.details || "",
      status: row.status,
      at: row.created_at,
      product: row.product
        ? {
          id: row.product.id,
          title: row.product.title,
          image: imageFor(row.product),
          owner: row.product.owner
            ? {
              id: row.product.owner.id,
              name: row.product.owner.name,
              isBlocked: Boolean(row.product.owner.is_blocked),
            }
            : null,
        }
        : null,
      reporter: row.reporter ? personOf(row.reporter) : null,
    })),
    reasons: REVIEW_REASONS,
  };
};

// What the admin decided, in one call: close the report, do the thing, and
// tell the person who filed it what happened (public.admin_resolve_report).
const adminResolveReport = async (id, action, reason) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_resolve_report", {
    method: "POST",
    body: {
      p_report_id: Number(id),
      p_action: action || "reviewed",
      p_reason: String(reason || "").trim() || null,
    },
  });
  return { ...(data || {}), data };
};

const closeReport = async (id) => {
  await requireAdmin();
  await rest(`reports?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: { status: "closed", closed_at: new Date().toISOString() },
    prefer: "return=minimal",
  });
  return { success: true };
};

const adminDeleteProduct = async (id) => {
  await requireAdmin();
  await rest(`products?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    prefer: "return=minimal",
  });
  return { success: true, message: "الإعلان اتشال" };
};

const setBlocked = async (profileId, blocked) => {
  await requireAdmin();
  const id = Number(profileId);
  if (!id) throw new BackendError("مفيش مستخدم في الطلب", 400);
  await rest(`profiles?id=eq.${id}`, {
    method: "PATCH",
    body: { is_blocked: Boolean(blocked) },
    prefer: "return=minimal",
  });
  return {
    success: true,
    message: blocked ? "المستخدم اتحظر" : "الحظر اتشال",
  };
};

// ------------------------------------------------- admin: the people ------

// Search by name or by email. The email column is not readable through the API
// any more (supabase/privacy-limits-and-llm.sql), so the search runs inside
// admin_search_users(), which answers only an admin.
const adminSearchUsers = async (searchTerm) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_search_users", {
    method: "POST",
    body: { p_query: String(searchTerm || ""), p_limit: 20 },
  });
  const rows = Array.isArray(data) ? data : [];
  return {
    data: rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email || null,
      phone: row.phone_number || null,
      city: row.city || null,
      image: profileImage(row),
      isAdmin: Boolean(row.is_admin),
      isBlocked: Boolean(row.is_blocked),
      isVerified: Boolean(row.is_verified) || Boolean(row.phone_verified),
      joinedAt: row.created_at,
      listings: Number(row.listings_count) || 0,
      reports: Number(row.reports_count) || 0,
    })),
  };
};

// One person: their row, their listings and the reports filed on those
// listings, in a single call.
const adminUserDetail = async (profileId) => {
  await requireAdmin();
  const id = Number(profileId);
  if (!id) throw new BackendError("مفيش مستخدم في الطلب", 400);
  const { data } = await rest("rpc/admin_user_detail", {
    method: "POST",
    body: { p_id: id },
  });
  const user = (data && data.user) || null;
  if (!user) return { data: null };
  return {
    data: {
      id: user.id,
      name: user.name,
      email: user.email || null,
      image: profileImage(user),
      isAdmin: Boolean(user.is_admin),
      isBlocked: Boolean(user.is_blocked),
      isVerified: Boolean(user.is_verified) || Boolean(user.phone_verified),
      joinedAt: user.created_at,
      listings: Number(user.listings_count) || 0,
      reports: Number(user.reports_count) || 0,
      items: (data.listings || []).map((row) => ({
        id: row.id,
        title: row.title,
        price: row.price,
        image: imageFor(row),
        city: row.city,
        available: row.available !== false,
        at: row.created_at,
        reports: Number(row.reports) || 0,
      })),
      reportList: (data.reports || []).map((row) => ({
        id: row.id,
        reason: row.reason,
        details: row.details || "",
        status: row.status,
        at: row.created_at,
        productId: row.product_id,
        productTitle: row.product_title || null,
        reporter: row.reporter_name || null,
      })),
    },
  };
};

// The admin's half of the new-account cap: verify somebody, or take it back.
const setVerified = async (profileId, verified) => {
  await requireAdmin();
  const id = Number(profileId);
  if (!id) throw new BackendError("مفيش مستخدم في الطلب", 400);
  // One write, one truth: public.admin_set_verified sets verification_status
  // and is_verified together and logs it. Patching is_verified on its own used
  // to leave the status behind, which is why a removed verification still
  // showed as verified.
  await rest("rpc/admin_set_verified", {
    method: "POST",
    body: {
      p_profile_id: id,
      p_verified: Boolean(verified),
      p_reason: null,
    },
  });
  cachedProfile = null;
  return {
    success: true,
    message: verified ? "الحساب اتوثّق" : "التوثيق اتشال",
  };
};

// ------------------------------------------------- admin: one product ------

const adminProductStats = async (productId) => {
  await requireAdmin();
  const id = Number(productId);
  if (!id) throw new BackendError("مفيش منتج في الطلب", 400);
  const { data } = await rest("rpc/product_stats", {
    method: "POST",
    body: { p_id: id },
  });
  return { data: data || null };
};

const adminProductChats = async (productId) => {
  await requireAdmin();
  const id = Number(productId);
  if (!id) throw new BackendError("مفيش منتج في الطلب", 400);
  const { data } = await rest(
    `conversations?product_id=eq.${id}&select=id,created_at,last_message_at,` +
    "buyer:profiles!conversations_buyer_fk(id,name,image,image_key)," +
    "seller:profiles!conversations_seller_fk(id,name,image,image_key)," +
    "messages(count)&order=last_message_at.desc&limit=100"
  );
  return {
    data: (data || []).map((row) => ({
      id: row.id,
      at: row.created_at,
      lastAt: row.last_message_at,
      buyer: row.buyer ? personOf(row.buyer) : null,
      seller: row.seller ? personOf(row.seller) : null,
      count: Array.isArray(row.messages) && row.messages[0]
        ? Number(row.messages[0].count) || 0
        : 0,
    })),
  };
};

const adminChatMessages = async (conversationId) => {
  await requireAdmin();
  const id = Number(conversationId);
  if (!id) throw new BackendError("مفيش محادثة في الطلب", 400);
  const { data } = await rest(
    `messages?conversation_id=eq.${id}&select=id,body,kind,media_url,created_at,` +
    "sender:profiles!messages_sender_id_fkey(id,name,image,image_key)" +
    "&order=created_at.asc&limit=500"
  );
  return {
    data: await withSignedMedia(
      (data || []).map((row) => ({
        id: row.id,
        body: row.body || "",
        kind: row.kind || "text",
        mediaUrl: row.media_url || null,
        at: row.created_at,
        sender: row.sender ? personOf(row.sender) : null,
      }))
    ),
  };
};

// ------------------------------------------------- verification & admin ----
// Seller verification (supabase/admin-verification-notifications-20261220.sql).
// The state lives on profiles; these four calls are the only way in or out of
// it, and the database refuses a browser that writes the columns directly.

const myVerification = async () => {
  const { data } = await rest("rpc/my_verification", {
    method: "POST",
    body: {},
  });
  const state = data || {};
  return { ...state, data: state, verification: state };
};

const requestVerification = async (note) => {
  const { data } = await rest("rpc/request_verification", {
    method: "POST",
    body: { p_note: String(note || "").trim() || null },
  });
  return { ...(data || {}), data };
};

const adminVerificationQueue = async (status) => {
  const { data } = await rest("rpc/admin_verification_queue", {
    method: "POST",
    body: { p_status: status || "pending" },
  });
  const list = Array.isArray(data) ? data : [];
  return { data: list, payload: list, requests: list };
};

const adminReviewVerification = async (profileId, approve, reason) => {
  const { data } = await rest("rpc/admin_review_verification", {
    method: "POST",
    body: {
      p_profile_id: Number(profileId),
      p_approve: Boolean(approve),
      p_reason: String(reason || "").trim() || null,
    },
  });
  return { ...(data || {}), data };
};

// The counters on the admin tabs, so the queue sizes are visible on arrival.
const adminOverview = async () => {
  const { data } = await rest("rpc/admin_overview", {
    method: "POST",
    body: {},
  });
  const counts = data || {};
  return { ...counts, data: counts, counts };
};

// The numbers behind the analytics tab: visits, sessions, time on site, the
// listings people open, the searches and the assistant questions. One call,
// one round trip — public.admin_analytics() (supabase/analytics.sql) builds the
// whole answer and refuses anyone without is_admin or can_view_dashboard.
const adminAnalytics = async (days) => {
  const profile = await currentProfile({ create: true });
  if (!profile.isAdmin && !profile.canViewDashboard) {
    throw new BackendError("لوحة الإحصائيات دي للإدارة بس", 403);
  }
  const { data } = await rest("rpc/admin_analytics", {
    method: "POST",
    body: { p_days: days },
  });
  return data || {};
};

// The errors tab: what broke in the browser, grouped by message with how many
// times it happened and when it was last seen. public.admin_errors()
// (supabase/error-monitoring.sql) does the grouping and refuses anyone
// without is_admin or can_view_dashboard.
const adminErrors = async (days) => {
  const profile = await currentProfile({ create: true });
  if (!profile.isAdmin && !profile.canViewDashboard) {
    throw new BackendError("سجل الأخطاء ده للإدارة بس", 403);
  }
  const { data } = await rest("rpc/admin_errors", {
    method: "POST",
    body: { p_days: days },
  });
  return data || {};
};

// -------------------------------------------------- complaints and ideas ----
// A message to the admin that is not about one listing: a complaint, a
// suggestion or a question. Listing reports keep their own table and queue.

const sendAdminMessage = async (body) => {
  const text = String((body && (body.body || body.message)) || "").trim();
  if (!text) throw new BackendError("اكتب رسالتك الأول", 400);
  const { data } = await rest("rpc/send_admin_message", {
    method: "POST",
    body: {
      p_kind: String((body && body.kind) || "complaint"),
      p_subject: String((body && body.subject) || "").trim() || null,
      p_body: text,
      p_product_id: body && body.product_id ? Number(body.product_id) : null,
    },
  });
  return { ...(data || {}), data, message: "وصلت للإدارة، وهنرد عليك هنا." };
};

const myAdminMessages = async () => {
  const { data } = await rest("rpc/my_admin_messages", {
    method: "POST",
    body: {},
  });
  const list = Array.isArray(data) ? data : [];
  return { data: list, payload: list, messages: list };
};

const adminInbox = async (filter) => {
  const { data } = await rest("rpc/admin_messages_list", {
    method: "POST",
    body: { p_filter: filter || "waiting" },
  });
  const list = Array.isArray(data) ? data : [];
  return { data: list, payload: list, tickets: list, messages: list };
};

// A ticket is a conversation, not a message and a reply: the admin answers
// ('reply', the ticket goes back to the person) or closes it ('close', which
// only an explicit action does).
const adminReplyMessage = async (id, reply, action) => {
  const { data } = await rest("rpc/admin_reply_message", {
    method: "POST",
    body: {
      p_id: Number(id),
      p_reply: String(reply || "").trim() || null,
      p_action: action === "close" ? "close" : "reply",
    },
  });
  return { ...(data || {}), data };
};

// The person's side of the same ticket: a reply puts it back in the admin's
// queue even when it was closed, and they can close it themselves.
const userReplyMessage = async (id, body) => {
  const text = String(body || "").trim();
  if (!text) throw new BackendError("اكتب ردك الأول", 400);
  const { data } = await rest("rpc/user_reply_message", {
    method: "POST",
    body: { p_id: Number(id), p_body: text },
  });
  return { ...(data || {}), data, message: "وصل ردك للإدارة." };
};

const userCloseMessage = async (id) => {
  const { data } = await rest("rpc/user_close_message", {
    method: "POST",
    body: { p_id: Number(id) },
  });
  return { ...(data || {}), data, message: "التذكرة اتقفلت." };
};

// ------------------------------------------------- one person, for admin ----
// Everything about one account in one call (public.admin_user_page): the row,
// the numbers, every listing with the deals on it, the reports against them,
// their tickets, and the log of what admins did to them.

const adminUserPage = async (profileId) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_user_page", {
    method: "POST",
    body: { p_profile_id: Number(profileId) },
  });
  const page = data || {};
  const user = page.user || null;
  return {
    ...page,
    data: page,
    user: user
      ? {
        ...user,
        image: profileImage(user),
      }
      : null,
  };
};

const adminActionsList = async (profileId) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_actions_list", {
    method: "POST",
    body: {
      p_profile_id: profileId ? Number(profileId) : null,
      p_limit: 100,
    },
  });
  const list = Array.isArray(data) ? data : [];
  return { data: list, payload: list, actions: list };
};

// Every one of these writes a row in public.admin_actions: who, on whom, why.
const adminSetBlocked = async (id, blocked, reason) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_set_blocked", {
    method: "POST",
    body: {
      p_profile_id: Number(id),
      p_blocked: Boolean(blocked),
      p_reason: String(reason || "").trim() || null,
    },
  });
  return { ...(data || {}), data };
};

const adminSetVerified = async (id, verified, reason) => {
  await requireAdmin();
  cachedProfile = null;
  const { data } = await rest("rpc/admin_set_verified", {
    method: "POST",
    body: {
      p_profile_id: Number(id),
      p_verified: Boolean(verified),
      p_reason: String(reason || "").trim() || null,
    },
  });
  return { ...(data || {}), data };
};

const adminSetHidden = async (id, hidden, reason) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_set_hidden", {
    method: "POST",
    body: {
      p_product_id: Number(id),
      p_hidden: Boolean(hidden),
      p_reason: String(reason || "").trim() || null,
    },
  });
  return { ...(data || {}), data };
};

const adminDeleteListing = async (id, reason) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_delete_listing", {
    method: "POST",
    body: { p_product_id: Number(id), p_reason: String(reason || "").trim() || null },
  });
  return { ...(data || {}), data };
};

const adminCloseOrder = async (id, reason) => {
  await requireAdmin();
  const { data } = await rest("rpc/admin_close_order", {
    method: "POST",
    body: { p_order_id: Number(id), p_reason: String(reason || "").trim() || null },
  });
  return { ...(data || {}), data };
};

// A message from the admin about one listing, on the same ticket system the
// person already uses (public.admin_send_message).
const adminSendMessage = async (userId, body) => {
  await requireAdmin();
  const text = String((body && body.body) || "").trim();
  if (!text) throw new BackendError("اكتب الرسالة الأول", 400);
  const { data } = await rest("rpc/admin_send_message", {
    method: "POST",
    body: {
      p_user_id: Number(userId),
      p_product_id: body.product_id ? Number(body.product_id) : null,
      p_subject: String((body && body.subject) || "").trim() || null,
      p_body: text,
    },
  });
  return { ...(data || {}), data, message: "الرسالة وصلت لصاحب الحساب." };
};

// ------------------------------------------------------- views + seller ----
// Who is looking at a listing. A signed-in person is identified by their
// account on the server side; a visitor who is not signed in gets a random id
// this browser keeps for this one purpose. Nothing else is collected, and the
// server stores only a hash of it, next to the day and the listing, so the same
// visitor counts once a day and a refresh counts for nothing.
const VISITOR_KEY = "chatBrokerVisitor";

const visitorId = () => {
  try {
    let value = window.localStorage.getItem(VISITOR_KEY);
    if (!value) {
      value =
        (window.crypto && window.crypto.randomUUID && window.crypto.randomUUID()) ||
        `v-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(VISITOR_KEY, value);
    }
    return value;
  } catch (err) {
    // Private mode: the visit still counts once, it just cannot be remembered.
    return "";
  }
};

// Opening a listing. Fire and forget: a failed count must never spoil the page.
const recordProductView = async (productId) => {
  const id = Number(productId);
  if (!id) return null;
  const { data } = await rest("rpc/product_view", {
    method: "POST",
    body: { p_id: id, p_visitor: visitorId() },
  });
  return data || null;
};

// The signed-in seller's own numbers. Owner-scoped on the server: the function
// reads the caller's profile and returns nothing else.
const sellerDashboard = async () => {
  const { data } = await rest("rpc/seller_dashboard", { method: "POST" });
  return { data: data || null, ...(data || {}) };
};

// --------------------------------------------------------------- reads -----

const answer = async (endpoint, init = {}) => {
  const [path, queryString] = endpoint.split("?");
  const query = new URLSearchParams(queryString || "");
  const method = String(init.method || "GET").toUpperCase();

  // ---- sign-in / account ----
  if (path === "users/login" && method === "POST") {
    return signIn(parseBody(init.body));
  }
  if (path === "users/register" && method === "POST") {
    return signUp(parseBody(init.body));
  }
  if (path === "users/delete_account" && method === "POST") {
    return deleteAccount(parseBody(init.body));
  }
  if (path === "users/forgot_password" && method === "POST") {
    return forgotPassword(parseBody(init.body));
  }
  if (path === "users/update_password" && method === "POST") {
    return updatePassword(parseBody(init.body));
  }
  if (path === "users/update_details" && method !== "GET") {
    return updateDetails(parseBody(init.body));
  }
  if (path === "users/update_img" && method !== "GET") {
    return updateImage(parseBody(init.body));
  }
  if (path.startsWith("users/get_user_profile")) {
    const id = path.split("/").pop();
    // public.profiles is closed to anon (it holds contact details), so the
    // public page reads public.seller_public() instead: name, picture, the
    // verified flag, the join date, the rating and the listings that are on
    // offer. No email, no phone, nothing about a suspended account.
    const { data } = await rest("rpc/seller_public", {
      method: "POST",
      body: { p_id: Number(id) },
    });
    const seller = data || null;
    if (!seller || !seller.id) return { data: null, payload: null, user: null };

    // The owner's own page also carries their contact details, and those only
    // exist in my_profile - which is why that call runs for the owner alone.
    if (seller.is_owner) {
      const { data: own } = await rest(
        "my_profile?select=id,email,phone_number"
      ).catch(() => ({ data: null }));
      const ownRow = (own || [])[0];
      if (ownRow) {
        seller.email = ownRow.email;
        seller.phone_number = ownRow.phone_number;
      }
    }

    const items = (seller.products || []).map(toListItem);
    const profile = {
      id: seller.id,
      name: seller.name,
      city: seller.city || null,
      email: seller.email || null,
      phone_number: seller.phone_number || null,
      image: seller.image || null,
      image_key: seller.image_key || null,
      verified: Boolean(seller.verified),
      blocked: Boolean(seller.blocked),
      isOwner: Boolean(seller.is_owner),
      memberSince: seller.member_since || null,
      rating: Number(seller.rating) || 0,
      reviewsCount: Number(seller.reviews_count) || 0,
      listingsCount: Number(seller.listings_count) || 0,
      products: items,
      items,
    };
    return { ...profile, data: profile, payload: profile, user: profile };
  }

  // ---- favourites ----
  if (path === "favorites") {
    if (method === "POST") return addFavorite(parseBody(init.body));
    return listFavorites();
  }
  const favoriteMatch = path.match(/^favorites\/(\d+)/);
  if (favoriteMatch && method !== "GET") {
    return removeFavorite(favoriteMatch[1]);
  }

  // ---- cart: shared with the phone ----
  if (path === "cart") {
    if (method === "POST") return addCartItem(parseBody(init.body));
    if (method === "DELETE") return clearCartItems();
    return listCart();
  }
  const cartMatch = path.match(/^cart\/(\d+)/);
  if (cartMatch && method !== "GET") {
    return removeCartItem(cartMatch[1]);
  }

  if (path === "users/logout" && method === "POST") {
    return signOut();
  }

  // ---- notifications ----
  if (path === "notifications") return listNotifications();
  if (path === "notifications/read-all" && method === "POST") {
    return readAllNotifications();
  }
  const notificationMatch = path.match(/^notifications\/(\d+)\/read$/);
  if (notificationMatch && method === "POST") {
    return readNotification(notificationMatch[1]);
  }

  // ---- verification: my own state, and the admin's queue ----
  if (path === "verification") {
    if (method === "POST") return requestVerification(parseBody(init.body).note);
    return myVerification();
  }
  if (path === "admin/overview" && method === "GET") {
    return adminOverview();
  }
  if (path === "admin/analytics" && method === "GET") {
    return adminAnalytics(Number(query.get("days")) || 30);
  }
  if (path === "admin/errors" && method === "GET") {
    return adminErrors(Number(query.get("days")) || 7);
  }
  if (path === "admin/verification" && method === "GET") {
    return adminVerificationQueue(query.get("status") || "pending");
  }
  const verifyReview = path.match(/^admin\/verification\/(\d+)$/);
  if (verifyReview && method === "POST") {
    const body = parseBody(init.body);
    return adminReviewVerification(verifyReview[1], body.approve, body.reason);
  }

  // ---- complaints, suggestions and questions ----
  if (path === "messages/admin") {
    if (method === "POST") return sendAdminMessage(parseBody(init.body));
    return myAdminMessages();
  }
  if (path === "admin/inbox" && method === "GET") {
    return adminInbox(query.get("filter") || "waiting");
  }
  const inboxReply = path.match(/^admin\/inbox\/(\d+)$/);
  if (inboxReply && method === "POST") {
    const body = parseBody(init.body);
    return adminReplyMessage(inboxReply[1], body.reply, body.action);
  }
  // The person's side of the same ticket.
  const myTicket = path.match(/^messages\/admin\/(\d+)$/);
  if (myTicket && method === "POST") {
    return userReplyMessage(myTicket[1], parseBody(init.body).body);
  }
  const myTicketClose = path.match(/^messages\/admin\/(\d+)\/close$/);
  if (myTicketClose && method === "POST") {
    return userCloseMessage(myTicketClose[1]);
  }

  // ---- reports and the admin ----
  if (path === "reports" && method === "POST") {
    return fileReport(parseBody(init.body));
  }
  if (path === "admin/reports" && method === "GET") {
    return listReports();
  }
  const closeMatch = path.match(/^admin\/reports\/(\d+)\/close$/);
  if (closeMatch && method === "POST") {
    return closeReport(closeMatch[1]);
  }
  const resolveMatch = path.match(/^admin\/reports\/(\d+)$/);
  if (resolveMatch && method === "POST") {
    const body = parseBody(init.body);
    return adminResolveReport(resolveMatch[1], body.action, body.reason);
  }
  const statsMatch = path.match(/^admin\/products\/(\d+)\/stats$/);
  if (statsMatch && method === "GET") {
    return adminProductStats(statsMatch[1]);
  }
  const chatsMatch = path.match(/^admin\/products\/(\d+)\/chats$/);
  if (chatsMatch && method === "GET") {
    return adminProductChats(chatsMatch[1]);
  }
  const adminChatMatch = path.match(/^admin\/chats\/(\d+)\/messages$/);
  if (adminChatMatch && method === "GET") {
    return adminChatMessages(adminChatMatch[1]);
  }
  // ---- one person's whole page ----
  if (path === "admin/actions" && method === "GET") {
    return adminActionsList(query.get("profile") || null);
  }
  const adminUserPageMatch = path.match(/^admin\/user\/(\d+)$/);
  if (adminUserPageMatch && method === "GET") {
    return adminUserPage(adminUserPageMatch[1]);
  }
  const adminUserAction = path.match(
    /^admin\/user\/(\d+)\/(block|unblock|verify|unverify)$/
  );
  if (adminUserAction && method === "POST") {
    const body = parseBody(init.body);
    const id = adminUserAction[1];
    if (adminUserAction[2] === "block" || adminUserAction[2] === "unblock") {
      return adminSetBlocked(id, adminUserAction[2] === "block", body.reason);
    }
    return adminSetVerified(id, adminUserAction[2] === "verify", body.reason);
  }
  const adminUserMessage = path.match(/^admin\/user\/(\d+)\/message$/);
  if (adminUserMessage && method === "POST") {
    return adminSendMessage(adminUserMessage[1], parseBody(init.body));
  }
  const adminListing = path.match(/^admin\/listing\/(\d+)\/(hide|unhide|delete)$/);
  if (adminListing && method === "POST") {
    const body = parseBody(init.body);
    const id = adminListing[1];
    if (adminListing[2] === "delete") {
      return adminDeleteListing(id, body.reason);
    }
    return adminSetHidden(id, adminListing[2] === "hide", body.reason);
  }
  const adminOrderClose = path.match(/^admin\/order\/(\d+)\/close$/);
  if (adminOrderClose && method === "POST") {
    return adminCloseOrder(adminOrderClose[1], parseBody(init.body).reason);
  }

  if (path === "admin/users" && method === "GET") {
    return adminSearchUsers(query.get("search") || query.get("q") || "");
  }
  const adminUserMatch = path.match(/^admin\/users\/(\d+)$/);
  if (adminUserMatch && method === "GET") {
    return adminUserDetail(adminUserMatch[1]);
  }
  const verifyMatch = path.match(/^admin\/users\/(\d+)\/(verify|unverify)$/);
  if (verifyMatch && method === "POST") {
    return setVerified(verifyMatch[1], verifyMatch[2] === "verify");
  }
  const blockMatch = path.match(/^admin\/users\/(\d+)\/(block|unblock)$/);
  if (blockMatch && method === "POST") {
    return setBlocked(blockMatch[1], blockMatch[2] === "block");
  }
  const adminProductMatch = path.match(/^admin\/products\/(\d+)$/);
  if (adminProductMatch && method === "DELETE") {
    return adminDeleteProduct(adminProductMatch[1]);
  }

  // ---- orders: stage 1 of payments ----
  if (path === "orders") {
    if (method === "POST") return createOrder(parseBody(init.body));
    return myOrders();
  }
  const orderFor = path.match(/^orders\/for\/(\d+)$/);
  if (orderFor && method === "GET") {
    return productOrderState(orderFor[1]);
  }
  const orderMove = path.match(/^orders\/(\d+)\/transition$/);
  if (orderMove && method === "POST") {
    return transitionOrder(orderMove[1], parseBody(init.body));
  }
  const orderDispute = path.match(/^orders\/(\d+)\/dispute$/);
  if (orderDispute && method === "POST") {
    return openDispute(orderDispute[1], parseBody(init.body));
  }
  if (path === "admin/orders" && method === "GET") {
    return adminOrders();
  }
  if (path === "admin/disputes" && method === "GET") {
    return adminDisputes();
  }

  // ---- payments: paying for the cart through Paymob ----
  if (path === "checkout" && method === "POST") {
    return startCheckout(parseBody(init.body));
  }
  const checkoutGet = path.match(/^checkout\/(\d+)$/);
  if (checkoutGet && method === "GET") {
    return checkoutStatus(checkoutGet[1]);
  }

  // ---- chat ----
  if (path === "conversations") {
    if (method === "POST") return openConversation(parseBody(init.body));
    return listConversations();
  }
  const chatMessages = path.match(/^conversations\/(\d+)\/messages$/);
  if (chatMessages) {
    if (method === "POST") {
      return sendMessage(chatMessages[1], parseBody(init.body));
    }
    return listMessages(chatMessages[1]);
  }
  const chatRead = path.match(/^conversations\/(\d+)\/read$/);
  if (chatRead && method === "POST") return markConversationRead(chatRead[1]);
  const chatDelivered = path.match(/^conversations\/(\d+)\/delivered$/);
  if (chatDelivered && method === "POST") {
    return markConversationDelivered(chatDelivered[1]);
  }
  const oneMessage = path.match(/^messages\/(\d+)$/);
  if (oneMessage) {
    if (method === "PATCH") return editMessage(oneMessage[1], parseBody(init.body));
    if (method === "DELETE") return deleteMessage(oneMessage[1]);
  }

  // ---- posting a product ----
  if ((path === "products/store" || path === "products") && method === "POST") {
    return createProduct(parseBody(init.body));
  }

  // ---- editing a product ----
  const productUpdate = path.match(/^products\/(\d+)\/(update|edit)$/);
  if (productUpdate && method !== "GET") {
    return updateProduct(productUpdate[1], parseBody(init.body));
  }

  // ---- waiting for a rented listing to come back ----
  const watchMatch = path.match(/^products\/(\d+)\/watch$/);
  if (watchMatch) {
    if (method === "POST") return watchListing(watchMatch[1]);
    if (method === "DELETE") return unwatchListing(watchMatch[1]);
    return rentalWatch(watchMatch[1]);
  }

  const reviewMatch = path.match(/^products\/(\d+)\/reviews$/);
  if (reviewMatch && method === "POST") {
    return saveReview(reviewMatch[1], parseBody(init.body));
  }

  // ---- a single product ----
  const stateMatch = path.match(/^products\/(\d+)\/state$/);
  if (stateMatch && method === "POST") {
    return setListingState(stateMatch[1], parseBody(init.body));
  }

  // Opening a listing: the server counts one view per visitor per day.
  const viewMatch = path.match(/^products\/(\d+)\/view$/);
  if (viewMatch) return recordProductView(viewMatch[1]);

  if (path === "seller/dashboard") return sellerDashboard();

  const single = path.match(/^products\/(\d+)/);
  if (single) {
    if (method === "DELETE") return deleteProduct(single[1]);
    if (method === "PATCH" || method === "PUT") {
      return updateProduct(single[1], parseBody(init.body));
    }
    const { data } = await rest(
      `products?id=eq.${encodeURIComponent(single[1])}&select=${DETAIL_COLUMNS}`
    );
    const row = Array.isArray(data) ? data[0] : data;
    return row ? toDetail(row) : { data: null };
  }

  // ---- product lists ----
  if (path.includes("products")) {
    if (path !== "products") {
      // products/my-products and friends: the signed-in person's own.
      const profile = await currentProfile({ create: true });
      const { data } = await rest(
        `products?user_id=eq.${encodeURIComponent(
          profile.id
        )}&select=${LIST_COLUMNS}&order=id`
      );
      return listAnswer((data || []).map(toListItem));
    }

    const page = Math.max(1, Number(query.get("page") || 1));
    const categoryId = query.get("category") || query.get("category_id");
    const search = (
      query.get("search") ||
      query.get("q") ||
      query.get("title") ||
      ""
    ).trim();

    // The search screen's filters. Every one of them is applied inside the
    // function, so paging stays right and the text search keeps its tolerance
    // for typos.
    const city = (query.get("city") || query.get("gov") || "").trim();
    const minPrice = Number(query.get("min") || query.get("min_price") || 0);
    const maxPrice = Number(query.get("max") || query.get("max_price") || 0);
    const condition = (query.get("condition") || "").trim();
    const deal = (query.get("deal") || "").trim();
    const sort = (query.get("sort") || "").trim();
    const hasFilter = Boolean(
      city || minPrice > 0 || maxPrice > 0 || condition || deal || sort
    );

    // A search goes through the ranked full-text function: it also catches
    // typos through trigram similarity, which a plain ILIKE never did. A
    // filter alone (no word typed) goes the same way.
    if ((search || hasFilter) && !categoryId) {
      const size = Math.min(Math.max(1, Number(query.get("limit") || 0) || 12), 50);
      const { data } = await rest("rpc/search_products", {
        method: "POST",
        body: {
          q: search,
          page_size: size,
          page,
          city: city || null,
          min_price: minPrice > 0 ? minPrice : null,
          max_price: maxPrice > 0 ? maxPrice : null,
          p_condition: condition || null,
          deal: deal || null,
          sort: sort || null,
        },
      });
      const items = ((data && data.items) || []).map(toListItem);
      const total = (data && data.total) || 0;
      return listAnswer(items, Math.max(1, Math.ceil(total / size)));
    }

    const filters = [];
    if (categoryId) {
      filters.push(`category_id=eq.${encodeURIComponent(categoryId)}`);
    }
    if (search) {
      const term = encodeURIComponent(search);
      filters.push(`or=(title.ilike.*${term}*,description.ilike.*${term}*)`);
    }
    // The offers page asks for listings that carry a discount.
    if (query.get("discount") === "1" || query.get("offers") === "1") {
      filters.push("discount=gt.0");
    }
    // Sold and swapped listings are not offered anywhere public.
    filters.push(NOT_GONE);

    // The search suggestions ask for a handful, not a whole page.
    const wanted = Number(query.get("limit") || 0);
    const size = wanted > 0 ? Math.min(wanted, 50) : PAGE_SIZE;
    const from = (page - 1) * size;
    const { data, total } = await rest(
      `products?select=${LIST_COLUMNS}&order=created_at.desc,id.desc${filters
        .map((filter) => `&${filter}`)
        .join("")}&limit=${size}&offset=${from}`,
      { prefer: "count=exact" }
    );
    const items = (data || []).map(toListItem);
    const lastPage = Math.max(
      1,
      Math.ceil((total == null ? items.length : total) / size)
    );
    return listAnswer(items, lastPage);
  }

  if (path === "categories") {
    const { data } = await rest(
      "categories?select=id,title,image,image_key&order=id"
    );
    return {
      data: (data || []).map((row) => ({
        id: row.id,
        title: row.title,
        image: imageFor(row),
      })),
    };
  }

  if (path === "offers") {
    const { data } = await rest(
      "offers?select=id,title,image,image_key,discount&order=id"
    );
    return {
      most_offers: (data || []).map((row) => ({
        id: row.id,
        title: row.title,
        image: imageFor(row),
        discount: row.discount,
      })),
    };
  }

  // Not one of ours. In Supabase mode the mock is off, so say so instead of
  // leaving the page waiting on a host that is not there any more.
  return { __unknown: true, message: `لا يوجد endpoint بالاسم ده: ${path}` };
};

const jsonResponse = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const installSupabaseBackend = () => {
  if (!isSupabaseConfigured()) return false;
  const previous = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input && input.url;
    if (!url || !url.startsWith(backend)) return previous(input, init);
    const endpoint = url.slice(backend.length).replace(/^\//, "");
    const method = String(init.method || "GET").toUpperCase();
    try {
      const payload = await answer(endpoint, { ...init, method });
      if (payload && payload.__unknown) {
        return jsonResponse({ message: payload.message }, 404);
      }
      return jsonResponse(payload);
    } catch (err) {
      // A real product shows a real error. The pages already have error
      // states for a failed request; nothing is faked over the top of it.
      return jsonResponse(
        { message: err.message || "حصل خطأ", code: err.code || null },
        err.status || 500
      );
    }
  };
  return true;
};

if (isSupabaseConfigured()) {
  window.__chatBrokerMode = "supabase";
  installSupabaseBackend();
}
