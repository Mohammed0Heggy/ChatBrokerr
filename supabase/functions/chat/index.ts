// Chat Broker — the only place the language-model key lives.
//
// Deploy:   supabase functions deploy chat
// Secret:   supabase secrets set LLM_API_KEY=...   (and optionally LLM_BASE_URL, LLM_MODEL)
//
// The browser calls this function with the public anon key. The real key never
// leaves the server, so nobody can pull it out of the bundle and spend your
// quota.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BASE =
  Deno.env.get("LLM_BASE_URL") ??
  "https://generativelanguage.googleapis.com/v1beta/openai";
const KEY = Deno.env.get("LLM_API_KEY") ?? "";
const MODEL = Deno.env.get("LLM_MODEL") ?? "gemini-2.0-flash";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!KEY) return json({ error: "LLM_API_KEY is not set on the function" }, 500);

  const body = await req.json().catch(() => null);
  const messages = body && body.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return json({ error: "messages is required" }, 400);
  }

  const upstream = await fetch(`${BASE.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify({
      model: body.model || MODEL,
      messages,
      temperature: body.temperature ?? 0.75,
      max_tokens: body.max_tokens ?? 800,
      stream: false,
    }),
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
