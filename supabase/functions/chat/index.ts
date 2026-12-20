// Chat Broker — the only place the language-model key lives.
//
// Deploy:   supabase functions deploy chat
//           (leave JWT verification on: the anon key and a visitor's token are
//           both valid JWTs, and the gateway rejects a forged one before this
//           code runs)
// Secrets:  supabase secrets set LLM_API_KEY=...
//           (and optionally LLM_BASE_URL, LLM_MODEL, ALLOWED_ORIGINS)
//
// The browser calls this function with the public anon key. The real key never
// leaves the server, so nobody can pull it out of the bundle and spend your
// quota.
//
// Three things keep the quota yours:
//   1. CORS. Only the site's own addresses may call it from a browser, so a
//      random page cannot use a visitor's browser as a relay.
//   2. Identity. A signed-in visitor is identified by their own access token,
//      which is checked with Supabase Auth before it is trusted; a visitor who
//      is not signed in is counted by address.
//   3. A meter. public.llm_check_quota() (supabase/privacy-limits-and-llm.sql)
//      records the request and says whether this caller is still inside their
//      hourly and daily allowance. If that table has not been created yet, a
//      per-instance counter keeps the same ceiling.
//
// The answer is still the provider's own JSON, untouched, so src/utils/llm.js
// keeps reading choices[0].message.content.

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

const BASE =
  Deno.env.get("LLM_BASE_URL") ??
  "https://generativelanguage.googleapis.com/v1beta/openai";
const KEY = Deno.env.get("LLM_API_KEY") ?? "";
const MODEL = Deno.env.get("LLM_MODEL") ?? "gemini-3.5-flash-lite";

// What one caller may spend. A signed-in person gets more than an anonymous
// address, because an address can be shared by a whole household or an office.
const LIMITS = {
  user: { hour: 40, day: 400 },
  address: { hour: 20, day: 100 },
};

// A conversation the helper sends is a handful of short turns. These ceilings
// are far above what the app sends and far below a prompt that costs real
// money.
const MAX_MESSAGES = 40;
const MAX_TOTAL_CHARS = 24000;
const MAX_TOKENS_CAP = 1500;

const originOf = (req: Request) =>
  (req.headers.get("origin") ?? "").replace(/\/+$/, "");

const corsHeaders = (req: Request) => {
  const origin = originOf(req);
  // No Origin at all means a server or a command line, not a page: nothing to
  // hand a browser, and the meter is what protects the quota there.
  const allow = !origin || ALLOWED_ORIGINS.includes(origin);
  return {
    allow,
    headers: {
      "Access-Control-Allow-Origin": allow
        ? origin || ALLOWED_ORIGINS[0] || "*"
        : "null",
      "Access-Control-Allow-Headers":
        "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    } as Record<string, string>,
  };
};

const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req).headers, "Content-Type": "application/json" },
  });

const bearer = (req: Request) => {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
};

// Reads a JWT payload without trusting it. Only used to decide whether the
// token claims to be a user's; a claim is never the identity, the check below
// is.
const jwtPayload = (token: string): Record<string, unknown> | null => {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const padded = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
    return JSON.parse(json);
  } catch (_err) {
    return null;
  }
};

type Caller = { key: string; kind: "user" | "address" };

const identify = async (req: Request): Promise<Caller | null> => {
  const token = bearer(req);
  const apikey = req.headers.get("apikey") ?? "";
  const claims = token ? jwtPayload(token) : null;

  // A user token: ask Supabase Auth who it belongs to. An unverifiable token
  // is not a caller at all.
  if (token && claims && claims.sub && claims.role === "authenticated") {
    if (!SUPABASE_URL || !ANON_KEY) return null;
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: ANON_KEY, Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return null;
      const user = await res.json().catch(() => null);
      if (user && user.id) return { key: `user:${user.id}`, kind: "user" };
    } catch (_err) {
      return null;
    }
    return null;
  }

  // The public anon key is what a logged-out visitor's browser holds. It is
  // allowed, and counted by address.
  const presented = token || apikey;
  if (!presented || presented !== ANON_KEY) return null;
  // The address has to come from a header the caller cannot write. The edge
  // platform sets cf-connecting-ip; x-forwarded-for is a chain, and the value a
  // caller can put in front of it is the leftmost one, so only the last hop is
  // used, and only when the platform header is missing.
  const forwardedChain = (req.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const address =
    (req.headers.get("cf-connecting-ip") ?? "").trim() ||
    forwardedChain[forwardedChain.length - 1] ||
    (req.headers.get("x-real-ip") ?? "").trim() ||
    "unknown";
  return { key: `address:${address}`, kind: "address" };
};

// The durable meter. Returns null when the table or the function is not there
// yet, so a deploy before the SQL still answers instead of failing shut.
const consumeFromDatabase = async (
  caller: Caller,
): Promise<{ allowed: boolean; retry_after_seconds?: number } | null> => {
  if (!SUPABASE_URL || !SERVICE_KEY) return null;
  const limits = LIMITS[caller.kind];
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/llm_check_quota`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_bucket: caller.key,
        p_hour_limit: limits.hour,
        p_day_limit: limits.day,
      }),
    });
    if (!res.ok) {
      console.warn(`llm_check_quota answered ${res.status}`);
      return null;
    }
    const answer = await res.json().catch(() => null);
    if (!answer || typeof answer.allowed !== "boolean") return null;
    return answer;
  } catch (err) {
    console.warn("llm_check_quota could not be reached", err);
    return null;
  }
};

// The fallback: this instance's own memory. Weaker than the table (a cold
// instance starts at zero, and two instances do not share it), which is why it
// only carries the request when the table is missing.
const memory = new Map<string, number[]>();

const consumeFromMemory = (caller: Caller) => {
  const limits = LIMITS[caller.kind];
  const now = Date.now();
  const seen = (memory.get(caller.key) ?? []).filter(
    (at) => now - at < 24 * 60 * 60 * 1000,
  );
  const lastHour = seen.filter((at) => now - at < 60 * 60 * 1000).length;
  if (lastHour >= limits.hour || seen.length >= limits.day) {
    memory.set(caller.key, seen);
    return { allowed: false, retry_after_seconds: 3600 };
  }
  seen.push(now);
  memory.set(caller.key, seen);
  return { allowed: true };
};

const countChars = (messages: { content: unknown }[]) =>
  messages.reduce((total, message) => {
    const content = message?.content;
    if (typeof content === "string") return total + content.length;
    if (Array.isArray(content)) {
      return (
        total +
        content.reduce(
          (sum: number, part: { text?: unknown }) =>
            sum + (typeof part?.text === "string" ? part.text.length : 0),
          0,
        )
      );
    }
    return total;
  }, 0);

const modelName = (asked: unknown) => {
  if (typeof asked !== "string") return MODEL;
  const clean = asked.trim();
  // The client sends its configured model; anything that is not a plain model
  // name is ignored rather than forwarded.
  return /^[A-Za-z0-9._:-]{1,64}$/.test(clean) ? clean : MODEL;
};

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(cors.allow ? "ok" : "origin not allowed", {
      status: cors.allow ? 200 : 403,
      headers: cors.headers,
    });
  }
  if (!cors.allow) {
    return json(req, { error: "origin not allowed" }, 403);
  }
  if (req.method !== "POST") return json(req, { error: "method not allowed" }, 405);
  if (!KEY) return json(req, { error: "LLM_API_KEY is not set on the function" }, 500);

  const caller = await identify(req);
  if (!caller) {
    return json(req, { error: "not signed in and not calling with the site key" }, 401);
  }

  const body = await req.json().catch(() => null);
  const messages = body && body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return json(req, { error: "messages is required" }, 400);
  }
  if (messages.length > MAX_MESSAGES) {
    return json(req, { error: `at most ${MAX_MESSAGES} messages per request` }, 413);
  }
  if (countChars(messages) > MAX_TOTAL_CHARS) {
    return json(req, { error: "the conversation is too long" }, 413);
  }

  const quota = (await consumeFromDatabase(caller)) ?? consumeFromMemory(caller);
  if (!quota.allowed) {
    return new Response(
      JSON.stringify({
        error: "rate_limited",
        message: "الاستخدام وصل للحد المسموح. جرّب تاني بعد شوية.",
        retry_after_seconds: quota.retry_after_seconds ?? 3600,
      }),
      {
        status: 429,
        headers: {
          ...cors.headers,
          "Content-Type": "application/json",
          "Retry-After": String(quota.retry_after_seconds ?? 3600),
        },
      },
    );
  }

  const askedTokens = Number(body.max_tokens);
  const maxTokens = Number.isFinite(askedTokens)
    ? Math.min(Math.max(Math.trunc(askedTokens), 1), MAX_TOKENS_CAP)
    : 800;

  const upstream = await fetch(`${BASE.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify({
      model: modelName(body.model),
      messages,
      temperature: body.temperature ?? 0.75,
      max_tokens: maxTokens,
      stream: false,
    }),
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { ...cors.headers, "Content-Type": "application/json" },
  });
});
