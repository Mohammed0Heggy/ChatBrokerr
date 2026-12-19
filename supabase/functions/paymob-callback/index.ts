// Chat Broker — the only place a payment becomes real.
//
// Deploy: Supabase → Edge Functions → Deploy a new function → Via Editor.
//   name: paymob-callback
//   paste this whole file (it is self-contained: no other file needed)
//   after it deploys, open the function's settings and turn **Verify JWT off**
//   (Paymob has no Supabase token to send; the HMAC below is what proves the
//    call is Paymob's and not somebody's)
//
// Secrets: PAYMOB_HMAC_SECRET (Paymob Dashboard → Settings → API Keys → HMAC Secret).
//
// Paymob POSTs the processed transaction here and puts the signature in the
// URL: ?hmac=<hex>. It is an HMAC-SHA512 of twenty specific fields of the
// transaction, joined in the order Paymob documents and with no separator.
// Nothing is written to the database until that signature matches, so a forged
// "payment succeeded" cannot mark an order paid.
//
// The browser coming back from the checkout page proves nothing either: the
// redirect is unsigned, and the site only shows what this function has already
// written.

const SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/+$/, "");
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const HMAC_SECRET = Deno.env.get("PAYMOB_HMAC_SECRET") ?? "";

// The twenty fields, in Paymob's order. `order.id` and `source_data.*` are
// nested paths into the transaction object.
export const HMAC_FIELDS = [
  "amount_cents",
  "created_at",
  "currency",
  "error_occured",
  "has_parent_transaction",
  "id",
  "integration_id",
  "is_3d_secure",
  "is_auth",
  "is_capture",
  "is_refunded",
  "is_standalone_payment",
  "is_voided",
  "order.id",
  "owner",
  "pending",
  "source_data.pan",
  "source_data.sub_type",
  "source_data.type",
  "success",
];

export const pick = (obj: Record<string, unknown>, path: string): unknown =>
  path.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object") {
      return (value as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);

// Booleans as "true"/"false", numbers as their digits, nothing between values.
export const signedString = (obj: Record<string, unknown>): string =>
  HMAC_FIELDS.map((field) => {
    const value = pick(obj, field);
    if (value === null || value === undefined) return "";
    if (typeof value === "boolean") return value ? "true" : "false";
    return String(value);
  }).join("");

export const hex = (buffer: ArrayBuffer): string =>
  Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

export const hmacHex = async (
  secret: string,
  obj: Record<string, unknown>,
): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signedString(obj)),
  );
  return hex(signature);
};

// Length-safe comparison: a wrong length is a mismatch, never a crash.
export const sameHex = (a: string, b: string): boolean => {
  const left = String(a || "").toLowerCase();
  const right = String(b || "").toLowerCase();
  if (!left || !right || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const rpc = async (name: string, args: unknown) => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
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

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // The customer's own browser is also sent to a callback address with GET
  // (Paymob's "transaction response"). It is unsigned, so it changes nothing:
  // the redirect is for the page's UX only.
  if (req.method !== "POST") {
    return json({ ok: true, note: "only POST callbacks are processed" });
  }

  if (!HMAC_SECRET) {
    console.error("paymob-callback: PAYMOB_HMAC_SECRET is not set");
    return json({ message: "not configured" }, 503);
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ message: "bad json" }, 400);
  }

  const type = String(body.type ?? "");
  const obj = (body.obj ?? null) as Record<string, unknown> | null;
  if (!obj || typeof obj !== "object") {
    return json({ message: "no transaction in the body" }, 400);
  }
  if (type && type !== "TRANSACTION") {
    // A card-token callback is signed over a different field list; this
    // integration does not save cards, so there is nothing to do with it.
    return json({ ok: true, ignored: type });
  }

  const sent = url.searchParams.get("hmac") ?? "";
  const expected = await hmacHex(HMAC_SECRET, obj);
  if (!sameHex(expected, sent)) {
    console.error("paymob-callback: HMAC mismatch", {
      reference: pick(obj, "order.merchant_order_id"),
      transaction: obj.id,
    });
    return json({ message: "bad signature" }, 401);
  }

  const reference = String(pick(obj, "order.merchant_order_id") ?? "");
  if (!reference) {
    console.error("paymob-callback: transaction with no merchant reference", obj.id);
    return json({ ok: true, ignored: "no merchant reference" });
  }

  const pending = obj.pending === true;
  if (pending) {
    return json({ ok: true, pending: true });
  }

  const success =
    obj.success === true &&
    obj.error_occured !== true &&
    obj.is_voided !== true &&
    obj.is_refunded !== true;

  try {
    const result = await rpc("checkout_confirm", {
      p_reference: reference,
      p_transaction_id: String(obj.id ?? ""),
      p_amount_cents: Number(obj.amount_cents ?? 0),
      p_success: success,
      p_details: {
        data_message: String(obj.data_message ?? ""),
        type: String(pick(obj, "source_data.type") ?? ""),
        sub_type: String(pick(obj, "source_data.sub_type") ?? ""),
      },
    });
    return json({ ok: true, result });
  } catch (err) {
    // A 500 makes Paymob try again, which is what we want for a database that
    // blinked: the transaction is already real on their side.
    console.error("paymob-callback: could not record the payment", (err as Error).message);
    return json({ message: (err as Error).message }, 500);
  }
});
