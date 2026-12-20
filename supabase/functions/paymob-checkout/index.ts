// Chat Broker — opening a payment for the cart, through Paymob.
//
// Deploy:
//   supabase functions deploy paymob-checkout
//   (leave JWT verification ON: only a signed-in visitor may open a payment)
//
// Secrets (Dashboard → Edge Functions → Secrets, or `supabase secrets set`):
//   PAYMOB_SECRET_KEY        sk_test_...   — server only, never in the bundle
//   PAYMOB_PUBLIC_KEY        pk_test_...   — safe in a browser, used to build
//                                            the hosted checkout link
//   PAYMOB_INTEGRATION_ID    123456        — the card integration, Test mode
//   APP_URL                  https://chat-brokerr.vercel.app
//   PAYMOB_BASE_URL          https://accept.paymob.com   (optional)
//
// What it does, and why it is here rather than in the browser:
//
//   1. It checks the visitor's own access token with Supabase Auth, so nobody
//      can open a payment in somebody else's name.
//   2. It refuses the cart outright while any listing in it is out on rent
//      («متأجر لحد <date>»), before an order or a payment exists. The app
//      already takes those out of the cart; this is the same rule on the
//      server, so a request written by hand cannot pay for one either.
//   3. It calls public.checkout_start() with that token: the database reads
//      every price itself, creates one order per listing and records the
//      attempt. The browser never sends an amount.
//   4. It creates a Paymob intention with the secret key and answers with the
//      hosted checkout link. The secret key never leaves this function.
//
// The payment is NOT confirmed here, and not by the browser coming back: only
// paymob-callback (HMAC-verified) may mark an order paid.

const DEFAULT_ORIGINS = [
  "https://chat-brokerr.vercel.app",
  "https://www.chat-brokerr.vercel.app",
  "http://localhost:3000",
];

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? DEFAULT_ORIGINS.join(","))
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const PAYMOB_BASE = (Deno.env.get("PAYMOB_BASE_URL") ?? "https://accept.paymob.com")
  .replace(/\/+$/, "");
const PAYMOB_SECRET_KEY = Deno.env.get("PAYMOB_SECRET_KEY") ?? "";
const PAYMOB_PUBLIC_KEY = Deno.env.get("PAYMOB_PUBLIC_KEY") ?? "";
const PAYMOB_INTEGRATION_ID = (Deno.env.get("PAYMOB_INTEGRATION_ID") ?? "").trim();
const APP_URL = (Deno.env.get("APP_URL") ?? "https://chat-brokerr.vercel.app")
  .replace(/\/+$/, "");

const MAX_ITEMS = 20;

const corsFor = (origin: string | null) => {
  const clean = (origin ?? "").replace(/\/+$/, "");
  const allowed = ALLOWED_ORIGINS.includes(clean) ? clean : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
};

const json = (body: unknown, status = 200, origin: string | null = null) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsFor(origin) },
  });

// PostgREST, with a token that decides who we are: the visitor's own token for
// the buyer's calls, the service key for the two calls only the server may make.
const rpc = async (name: string, args: unknown, token: string) => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: token === SERVICE_KEY ? SERVICE_KEY : ANON_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args ?? {}),
  });
  const raw = await res.text().catch(() => "");
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      (data && typeof data === "object" && "message" in data
        ? String((data as Record<string, unknown>).message)
        : "") || raw.slice(0, 300) || `Supabase answered ${res.status}`;
    throw new Error(message);
  }
  return data;
};

// ------------------------------------------------------- rented listings ----
// A listing can be marked rented after it went into somebody's cart. The rule
// is the database's (public.listing_rented_out, from
// supabase/rental-availability-20261220.sql): rented, and its date is today or
// later. Read here with the service key so the answer does not depend on who
// is asking, and repeated in the same words the app uses on the listing.

type RentedListing = { id: number; title: string; until: string | null };

// The database compares against current_date, which is UTC on Supabase, so the
// same day is used here rather than the browser's.
const utcToday = () => new Date().toISOString().slice(0, 10);

// «٢٤ ديسمبر», and the year when it is not this one — the same wording as the
// badge in the app.
const arabicDate = (iso: string | null) => {
  if (!iso) return "";
  const day = String(iso).slice(0, 10);
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  };
  if (date.getUTCFullYear() !== new Date().getUTCFullYear()) {
    options.year = "numeric";
  }
  return new Intl.DateTimeFormat("ar-EG", options).format(date);
};

const rentedIn = async (productIds: number[]): Promise<RentedListing[]> => {
  if (!SERVICE_KEY || !SUPABASE_URL || !productIds.length) return [];
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/products?select=id,title,listing_state,rent_until&id=in.(${
      productIds.join(",")
    })`,
    { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } },
  );
  if (!res.ok) throw new Error(`products answered ${res.status}`);
  const rows = (await res.json()) as {
    id: number;
    title?: string;
    listing_state?: string | null;
    rent_until?: string | null;
  }[];
  const today = utcToday();
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => String(row.listing_state || "active").toLowerCase() === "rented")
    .filter((row) => {
      const until = row.rent_until ? String(row.rent_until).slice(0, 10) : "";
      return !until || until >= today;
    })
    .map((row) => ({
      id: Number(row.id),
      title: String(row.title || `#${row.id}`),
      until: row.rent_until ? String(row.rent_until).slice(0, 10) : null,
    }));
};

const rentedMessage = (rows: RentedListing[]) => {
  const one = (row: RentedListing) => {
    const when = arabicDate(row.until);
    return when ? `متأجر لحد ${when}` : "متأجر";
  };
  if (rows.length === 1) return `الإعلان ده ${one(rows[0])}`;
  return `الإعلانات دي متأجرة: ${rows
    .map((row) => `${row.title} — ${one(row)}`)
    .join(" · ")}`;
};

// The name the seller will recognise on the card statement is the site's, so
// the billing name is only used for the receipt.
const splitName = (raw: string) => {
  const parts = String(raw || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first_name: "Chat", last_name: "Broker" };
  if (parts.length === 1) return { first_name: parts[0], last_name: parts[0] };
  return { first_name: parts[0], last_name: parts.slice(1).join(" ") };
};

type StartedOrder = {
  id: number;
  product_title?: string;
  amount?: number | string;
  deal?: string;
};

type Started = {
  checkout_id: number;
  reference: string;
  amount: number | string;
  currency: string;
  buyer?: { name?: string; email?: string; phone?: string };
  orders?: StartedOrder[];
};

const start = async (
  productIds: number[],
  token: string,
  origin: string | null,
) => {
  if (!PAYMOB_SECRET_KEY || !PAYMOB_PUBLIC_KEY || !PAYMOB_INTEGRATION_ID) {
    return json(
      {
        message:
          "مفاتيح باي موب مش متظبطة على السيرفر. زوّد PAYMOB_SECRET_KEY و PAYMOB_PUBLIC_KEY و PAYMOB_INTEGRATION_ID في أسرار الـEdge Function.",
      },
      503,
      origin,
    );
  }

  // Nothing is charged for a listing that is out on rent. This runs before
  // checkout_start, so no order and no payment row is created for it either.
  try {
    const rented = await rentedIn(productIds);
    if (rented.length) {
      return json({ message: rentedMessage(rented), rented }, 409, origin);
    }
  } catch (err) {
    // Reading the listings failed (a network blip, not a rental): the payment
    // goes on, because a broken check must not stop every checkout.
    console.error("paymob-checkout: could not read listing states", err);
  }

  // A listing held by an abandoned cart is released first. This is the one
  // call that needs the service key: a buyer may not move another buyer's
  // order. Best effort — a failure here must not stop a real payment.
  try {
    await rpc("expire_unpaid_orders", { p_minutes: 30 }, SERVICE_KEY);
  } catch (_err) {
    // The SQL file may not have been run yet; checkout_start will say so.
  }

  let started: Started;
  try {
    started = (await rpc(
      "checkout_start",
      { p_product_ids: productIds },
      token,
    )) as Started;
  } catch (err) {
    return json({ message: (err as Error).message }, 400, origin);
  }

  const amount = Math.round(Number(started.amount) * 100);
  if (!Number.isFinite(amount) || amount <= 0) {
    await rpc("checkout_fail", {
      p_checkout_id: started.checkout_id,
      p_reason: "المبلغ غير صالح",
    }, SERVICE_KEY).catch(() => null);
    return json({ message: "المبلغ غير صالح" }, 400, origin);
  }

  const orders = Array.isArray(started.orders) ? started.orders : [];
  let items = orders.map((order) => ({
    name: String(order.product_title || `#${order.id}`).slice(0, 60),
    amount: Math.round(Number(order.amount || 0) * 100),
    description: "Chat Broker",
    quantity: 1,
  }));
  // Paymob wants the item lines to add up to the amount it is asked for. A
  // price with a fraction of a piaster could round the two apart, and then the
  // only thing that matters is the total: send no item lines at all.
  const itemsTotal = items.reduce((sum, item) => sum + item.amount, 0);
  if (itemsTotal !== amount) items = [];

  const buyer = started.buyer || {};
  const name = splitName(String(buyer.name || ""));
  const phone = String(buyer.phone || "").trim();

  const intention = {
    amount,
    currency: "EGP",
    payment_methods: [Number(PAYMOB_INTEGRATION_ID)],
    items,
    billing_data: {
      ...name,
      phone_number: phone || "+201000000000",
      email: String(buyer.email || "buyer@chat-brokerr.vercel.app"),
      street: "NA",
      building: "NA",
      floor: "NA",
      apartment: "NA",
      city: "NA",
      state: "NA",
      country: "EGY",
    },
    customer: {
      ...name,
      email: String(buyer.email || "buyer@chat-brokerr.vercel.app"),
      phone_number: phone || "+201000000000",
    },
    special_reference: started.reference,
    notification_url: `${SUPABASE_URL}/functions/v1/paymob-callback`,
    redirection_url: `${APP_URL}/?checkout=${started.checkout_id}`,
    extras: { checkout_id: String(started.checkout_id) },
  };

  const res = await fetch(`${PAYMOB_BASE}/v1/intention/`, {
    method: "POST",
    headers: {
      Authorization: `Token ${PAYMOB_SECRET_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(intention),
  });

  const raw = await res.text().catch(() => "");
  let answer: Record<string, unknown> = {};
  try {
    answer = raw ? JSON.parse(raw) : {};
  } catch {
    answer = {};
  }

  if (!res.ok) {
    const detail = raw.slice(0, 400) || `Paymob answered ${res.status}`;
    await rpc("checkout_fail", {
      p_checkout_id: started.checkout_id,
      p_reason: detail,
    }, SERVICE_KEY).catch(() => null);
    return json(
      {
        message:
          "بوابة الدفع رفضت تفتح العملية. راجع مفاتيح باي موب (Test) ورقم الـIntegration ID.",
        detail,
      },
      502,
      origin,
    );
  }

  const clientSecret = String(answer.client_secret || "");
  if (!clientSecret) {
    await rpc("checkout_fail", {
      p_checkout_id: started.checkout_id,
      p_reason: "Paymob did not return a client_secret",
    }, SERVICE_KEY).catch(() => null);
    return json({ message: "بوابة الدفع مارجعتش رابط الدفع" }, 502, origin);
  }

  await rpc("checkout_attach", {
    p_checkout_id: started.checkout_id,
    p_intention_id: String(answer.id || ""),
    p_provider_order_id: String(answer.intention_order_id || ""),
  }, SERVICE_KEY).catch(() => null);

  return json(
    {
      checkout_id: started.checkout_id,
      reference: started.reference,
      amount: Number(started.amount),
      currency: "EGP",
      url: `${PAYMOB_BASE}/unifiedcheckout/?publicKey=${encodeURIComponent(
        PAYMOB_PUBLIC_KEY,
      )}&clientSecret=${encodeURIComponent(clientSecret)}`,
    },
    200,
    origin,
  );
};

const status = async (checkoutId: number, token: string, origin: string | null) => {
  try {
    const data = await rpc("checkout_get", { p_checkout_id: checkoutId }, token);
    return json(data, 200, origin);
  } catch (err) {
    return json({ message: (err as Error).message }, 400, origin);
  }
};

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsFor(origin) });
  }
  if (req.method !== "POST") {
    return json({ message: "POST only" }, 405, origin);
  }

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) {
    return json({ message: "لازم تسجل الدخول الأول" }, 401, origin);
  }

  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` },
  });
  if (!who.ok) {
    return json({ message: "لازم تسجل الدخول الأول" }, 401, origin);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const action = String(body.action ?? "start");
  try {
    if (action === "status") {
      const id = Number(body.checkout_id);
      if (!Number.isFinite(id) || id <= 0) {
        return json({ message: "رقم الدفعة مش معروف" }, 400, origin);
      }
      return await status(id, token, origin);
    }

    const ids = Array.isArray(body.product_ids)
      ? (body.product_ids as unknown[])
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0)
      : [];
    if (!ids.length) {
      return json({ message: "العربة فاضية" }, 400, origin);
    }
    if (ids.length > MAX_ITEMS) {
      return json({ message: "أقصى عدد إعلانات في الدفعة الواحدة ٢٠" }, 400, origin);
    }

    return await start(ids, token, origin);
  } catch (err) {
    console.error("paymob-checkout failed", err);
    return json(
      { message: "حصل خطأ في سيرفر الدفع، جرّب تاني" },
      500,
      origin,
    );
  }
});

// A module, not a global script: this keeps the helpers file-scoped.
export {};
