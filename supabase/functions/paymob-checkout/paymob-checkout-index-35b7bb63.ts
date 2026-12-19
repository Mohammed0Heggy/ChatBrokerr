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
//   2. It calls public.checkout_start() with that token: the database reads
//      every price itself, creates one order per listing and records the
//      attempt. The browser never sends an amount.
//   3. It creates a Paymob intention with the secret key and answers with the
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

// What the server has, without ever printing a secret: enough to tell a typo
// from a missing value from a live key where a test one belongs.
const configState = () => {
  const kind = (value: string, testMark: string) => {
    if (!value) return "missing";
    if (value.toLowerCase().includes("live")) return "LIVE key";
    if (value.toLowerCase().includes(testMark)) return "test key";
    return "set, but not a " + testMark + " key";
  };
  return {
    PAYMOB_SECRET_KEY: kind(PAYMOB_SECRET_KEY, "sk_test"),
    PAYMOB_PUBLIC_KEY: kind(PAYMOB_PUBLIC_KEY, "pk_test"),
    PAYMOB_INTEGRATION_ID: PAYMOB_INTEGRATION_ID
      ? (/^\d+$/.test(PAYMOB_INTEGRATION_ID)
        ? "set, digits only (…" + PAYMOB_INTEGRATION_ID.slice(-3) + ")"
        : "set, but NOT a plain number")
      : "missing",
    PAYMOB_HMAC_SECRET: Deno.env.get("PAYMOB_HMAC_SECRET") ? "set" : "missing",
    APP_URL,
    PAYMOB_BASE_URL: PAYMOB_BASE,
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY ? "set" : "missing",
    SUPABASE_URL: SUPABASE_URL ? "set" : "missing",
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
    console.error("paymob-checkout: keys missing", configState());
    return json(
      {
        message:
          "مفاتيح باي موب مش متظبطة على السيرفر. زوّد PAYMOB_SECRET_KEY و PAYMOB_PUBLIC_KEY و PAYMOB_INTEGRATION_ID في أسرار الـEdge Function.",
        config: configState(),
      },
      503,
      origin,
    );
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
    console.error("paymob-checkout: intention refused", {
      status: res.status,
      body: detail,
      config: configState(),
    });
    return json(
      {
        message:
          "بوابة الدفع رفضت تفتح العملية (Paymob " + res.status + ").",
        detail,
        config: configState(),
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
    const detail =
      "Paymob answered " + res.status + " with no client_secret. keys: " +
      Object.keys(answer).join(", ");
    console.error("paymob-checkout: no client_secret", { detail, raw: raw.slice(0, 400) });
    return json(
      {
        message: "بوابة الدفع مارجعتش رابط الدفع.",
        detail,
        config: configState(),
      },
      502,
      origin,
    );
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

  // A read-only answer to "why did the payment not open": what the server has
  // configured, never a secret value. It needs a valid JWT but not a buyer.
  let peek: Record<string, unknown> = {};
  try {
    peek = (await req.clone().json()) as Record<string, unknown>;
  } catch {
    peek = {};
  }
  if (String(peek.action ?? "") === "diag") {
    return json({ ok: true, config: configState() }, 200, origin);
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
