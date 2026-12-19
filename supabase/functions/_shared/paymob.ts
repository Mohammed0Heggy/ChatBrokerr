// Paymob's callback signature, in one place.
//
// Paymob signs a fixed list of twenty fields of the transaction, joined in
// their order with nothing between them, with HMAC-SHA512 and the account's
// HMAC secret. The result is hex-encoded and sent as ?hmac= on the callback
// URL. Everything here is pure so it can be tested outside the function.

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
