// Chat Broker — deleting an account.
//
// Deploy:
//   Supabase dashboard → Edge Functions → New function → name it
//   "delete-account" → paste this file → Deploy.
//   Leave JWT verification ON: only a signed-in visitor may delete an account,
//   and only their own.
//
// Secrets: none to add. SUPABASE_URL, SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY are given to every edge function.
//
// Why this runs on the server: removing a user from auth.users needs the
// service role key, which must never reach the browser. The browser sends the
// password it just typed; this function checks it against Supabase Auth, so a
// stolen session token alone cannot delete an account.
//
// What happens to the data (the decision, in one place):
//
//   listings  — removed from the site. A listing nobody ever ordered is
//               deleted with its pictures and reviews; one that appears in an
//               order stays as a row (the order needs it) but is marked sold,
//               so it is off the market.
//   orders    — never deleted: they are the other side's record and, once
//               money moved, the books. They keep pointing at the profile row.
//               While an order is still open (or in dispute, or holding money)
//               the account is NOT deleted: the request is refused and he is
//               told to close them first.
//   profile   — personal columns (name, email, phone, picture) are wiped and
//               it is renamed «حساب محذوف», so an old order shows that instead
//               of a person. auth_id is cleared first so the profile survives
//               the auth user's deletion.
//   chats     — conversations and their messages are deleted; they are private
//               to him and to the person he was talking to.
//   the rest  — notifications, favourites and payout accounts are deleted.
//   auth user — deleted last. The address is free again, every session dies,
//               and signing in with it is impossible.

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

const svcHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

type RestAnswer = { ok: boolean; status: number; data: any; raw: string };

// PostgREST, as the service role: it reads and writes past row level security,
// which is exactly why this file never leaves the server.
const rest = async (
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {}
): Promise<RestAnswer> => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: init.method ?? "GET",
    headers: init.prefer ? { ...svcHeaders, Prefer: init.prefer } : svcHeaders,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const raw = await res.text().catch(() => "");
  let data: any = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data, raw };
};

const idList = (ids: (string | number)[]) => ids.join(",");

// A stolen session token is not enough to delete an account: the password is
// checked below. This keeps that check from becoming a guessing loop — five
// wrong answers per quarter of an hour per account. It lives in this instance's
// memory, so a cold start clears it; it is a speed bump, not a lock.
const WRONG_LIMIT = 5;
const WRONG_WINDOW_MS = 15 * 60 * 1000;
const wrongPassword = new Map<string, number[]>();

const recentWrong = (authId: string) => {
  const now = Date.now();
  const seen = (wrongPassword.get(authId) ?? []).filter(
    (at) => now - at < WRONG_WINDOW_MS
  );
  wrongPassword.set(authId, seen);
  return seen;
};

const rememberWrong = (authId: string) => {
  const seen = recentWrong(authId);
  seen.push(Date.now());
  wrongPassword.set(authId, seen);
};

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsFor(origin) });
  }
  if (req.method !== "POST") {
    return json({ message: "POST only" }, 405, origin);
  }
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_KEY) {
    return json({ message: "إعدادات الدالة ناقصة على السيرفر" }, 500, origin);
  }

  // ---- 1. who is asking ----
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) {
    return json({ message: "لازم تسجل الدخول الأول" }, 401, origin);
  }
  const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` },
  });
  if (!who.ok) {
    return json({ message: "لازم تسجل الدخول الأول" }, 401, origin);
  }
  const authUser = (await who.json()) as { id?: string; email?: string };
  const authId = String(authUser.id ?? "");
  const email = String(authUser.email ?? "");
  if (!authId) {
    return json({ message: "لازم تسجل الدخول الأول" }, 401, origin);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  const password = String(body.password ?? "");
  if (!password) {
    return json({ message: "اكتب كلمة السر عشان نتأكد إنه انت." }, 400, origin);
  }

  // ---- 2. the password, checked against Supabase Auth itself ----
  if (recentWrong(authId).length >= WRONG_LIMIT) {
    return json(
      { message: "محاولات كتير بكلمة سر غلط. استنى ربع ساعة وجرّب تاني." },
      429,
      origin
    );
  }

  const signIn = await fetch(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }
  );
  if (!signIn.ok) {
    rememberWrong(authId);
    return json({ message: "كلمة السر غلط." }, 401, origin);
  }

  // ---- 3. the profile this account writes under ----
  const profileAnswer = await rest(
    `profiles?auth_id=eq.${authId}&select=id&limit=1`
  );
  const profileRow = Array.isArray(profileAnswer.data)
    ? profileAnswer.data[0]
    : null;
  const profileId = profileRow ? profileRow.id : null;
  // Listings that had to stay because an order points at them.
  let keptProducts: (string | number)[] = [];

  if (profileId !== null) {
    // ---- 4. nothing open may be left behind ----
    const openOrders = await rest(
      `orders?or=(buyer_id.eq.${profileId},seller_id.eq.${profileId})` +
        "&status=in.(created,agreed,disputed,paid,held,released)&select=id&limit=1"
    );
    if (!openOrders.ok) {
      return json({ message: "مش قادر أقرا صفقاتك، جرّب تاني." }, 500, origin);
    }
    if (Array.isArray(openOrders.data) && openOrders.data.length) {
      return json(
        {
          message:
            "عندك صفقات لسه مفتوحة. اقفلها الأول وبعدين احذف حسابك، عشان محدش يعلق في صفقة مع حساب مش موجود.",
        },
        409,
        origin
      );
    }

    const openPayments = await rest(
      `checkouts?buyer_id=eq.${profileId}&status=eq.pending&select=id&limit=1`
    );
    // If the question cannot be answered, the answer is no: an account is not
    // deleted while a payment of its might still be open. Same rule as the
    // open-orders check above.
    if (!openPayments.ok) {
      return json(
        { message: "مش قادر أتأكد من عمليات الدفع، جرّب تاني بعد شوية." },
        500,
        origin
      );
    }
    if (Array.isArray(openPayments.data) && openPayments.data.length) {
      return json(
        { message: "فيه عملية دفع لسه مفتوحة. استنى لحد ما تخلص أو تتلغي، وبعدين جرّب تاني." },
        409,
        origin
      );
    }

    // ---- 5. listings ----
    const mine = await rest(`products?user_id=eq.${profileId}&select=id`);
    if (!mine.ok) {
      return json({ message: "مش قادر أقرا إعلاناتك، جرّب تاني." }, 500, origin);
    }
    const myProducts = (Array.isArray(mine.data) ? mine.data : []).map(
      (row: any) => row.id
    );

    if (myProducts.length) {
      const ordered = await rest(
        `orders?or=(buyer_id.eq.${profileId},seller_id.eq.${profileId})&select=product_id`
      );
      // Which listings an order points at decides which ones have to stay. If
      // that question cannot be answered, stop here: guessing "none" would try
      // to delete a listing an order still needs.
      if (!ordered.ok) {
        return json(
          { message: "مش قادر أقرا صفقاتك، جرّب تاني." },
          500,
          origin
        );
      }
      const orderedIds = new Set(
        (Array.isArray(ordered.data) ? ordered.data : []).map((row: any) =>
          String(row.product_id)
        )
      );
      keptProducts = myProducts.filter((id: any) => orderedIds.has(String(id)));
      const removed = myProducts.filter((id: any) => !orderedIds.has(String(id)));

      if (keptProducts.length) {
        // An order points at this listing, so the row has to stay; «sold» takes
        // it off the market without pretending it never existed.
        const closed = await rest(
          `products?id=in.(${idList(keptProducts)})`,
          { method: "PATCH", body: { listing_state: "sold" }, prefer: "return=minimal" }
        );
        if (!closed.ok) {
          return json({ message: "مش قادر أقفل إعلاناتك، جرّب تاني." }, 500, origin);
        }
      }
      if (removed.length) {
        const gone = await rest(`products?id=in.(${idList(removed)})`, {
          method: "DELETE",
          prefer: "return=minimal",
        });
        if (!gone.ok) {
          return json({ message: "مش قادر أشيل إعلاناتك، جرّب تاني." }, 500, origin);
        }
      }
    }

    // ---- 6. his own rows ----
    const cleanups = [
      `conversations?or=(buyer_id.eq.${profileId},seller_id.eq.${profileId})`,
      `notifications?or=(user_id.eq.${profileId},actor_id.eq.${profileId})`,
      `favorites?user_id=eq.${profileId}`,
      `seller_payout_accounts?seller_id=eq.${profileId}`,
    ];
    for (const path of cleanups) {
      const done = await rest(path, { method: "DELETE", prefer: "return=minimal" });
      // A table that was never created in this project is fine to skip; a real
      // failure stops the deletion before anything is lost for good.
      if (!done.ok && done.status !== 404) {
        console.error(`delete-account: ${path} → ${done.status} ${done.raw}`);
        return json({ message: "مش قادر أمسح بياناتك، جرّب تاني." }, 500, origin);
      }
    }

    // ---- 7. the profile, wiped but kept for the other side's records ----
    const wiped = await rest(`profiles?id=eq.${profileId}`, {
      method: "PATCH",
      body: {
        name: "حساب محذوف",
        email: null,
        phone_number: null,
        image: null,
        image_key: null,
        // Detached first: auth.users → profiles is ON DELETE CASCADE, and the
        // row has to outlive the login it belonged to.
        auth_id: null,
      },
      prefer: "return=minimal",
    });
    if (!wiped.ok) {
      console.error(`delete-account: profile wipe → ${wiped.status} ${wiped.raw}`);
      return json({ message: "مش قادر أمسح بياناتك، جرّب تاني." }, 500, origin);
    }
  }

  // ---- 8. the login itself, last ----
  const removedUser = await fetch(
    `${SUPABASE_URL}/auth/v1/admin/users/${authId}`,
    { method: "DELETE", headers: svcHeaders }
  );
  // 404: it is already gone (a second tap, or a retry after a half-finished run).
  if (!removedUser.ok && removedUser.status !== 404) {
    const detail = await removedUser.text().catch(() => "");
    console.error(`delete-account: auth delete → ${removedUser.status} ${detail}`);
    return json(
      {
        message:
          "الحساب اتمسح من الموقع، بس الدخول لسه موجود. جرّب تاني بعد شوية.",
      },
      500,
      origin
    );
  }

  return json(
    {
      deleted: true,
      message: "تم حذف الحساب",
      listings: { kept: keptProducts.length },
    },
    200,
    origin
  );
});
