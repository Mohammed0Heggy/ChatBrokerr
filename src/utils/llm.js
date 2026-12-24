// The model layer for the Chat Broker helper.
//
// The model is the engine: it reads the shopper's message, the conversation so
// far, the marketplace's sections and a short list of real products, then it
// talks back in its own words and decides whether any products deserve a card.
// This file only talks to the model and hands back its raw JSON;
// product-finder.js checks every id against the list it sent and falls back to
// the rule-based answers when the model is off, unreachable, too slow or
// answers with something it cannot use.
//
// Providers, chosen by environment only (nothing to change in the UI):
//   local   Ollama on http://localhost:11434, model from REACT_APP_OLLAMA_MODEL
//   hosted  any OpenAI-compatible /chat/completions endpoint, configured with
//           REACT_APP_LLM_BASE_URL, REACT_APP_LLM_API_KEY and REACT_APP_LLM_MODEL
//   off     REACT_APP_LLM_PROVIDER=off
// The hosted provider wins when both are configured, because it is the one that
// was deliberately set up. The key is read from the environment and is never
// written in the code.

// Create React App replaces process.env.REACT_APP_X only where the name is
// written out in full, at build time. A dynamic process.env[name] lookup stays
// in the bundle as undefined and silently falls back to the default, so every
// variable below is read with its literal name.
const readEnv = (get) => {
  try {
    const value = get();
    return value === undefined || value === null ? "" : String(value).trim();
  } catch (err) {
    return "";
  }
};

const env = (get, fallback = "") => readEnv(get) || fallback;

const PROVIDER = env(() => process.env.REACT_APP_LLM_PROVIDER).toLowerCase();
const OLLAMA_URL = env(
  () => process.env.REACT_APP_OLLAMA_URL,
  "http://localhost:11434"
).replace(/\/+$/, "");
const OLLAMA_MODEL = env(
  () => process.env.REACT_APP_OLLAMA_MODEL,
  "qwen2.5:7b"
);
const API_URL = env(() => process.env.REACT_APP_LLM_BASE_URL).replace(/\/+$/, "");
const API_KEY = env(() => process.env.REACT_APP_LLM_API_KEY);
const API_MODEL = env(
  () => process.env.REACT_APP_LLM_MODEL,
  "gemini-3.5-flash-lite"
);

// A local 7B on a CPU needs tens of seconds, so the timeout is generous by
// default; the rule-based answer is used the moment it runs out.
const TIMEOUT_MS =
  Number(env(() => process.env.REACT_APP_LLM_TIMEOUT_MS, "60000")) || 60000;
// A conversational reply plus a few cards is longer than a one-line answer, but
// still short: this is a ceiling, not a target. It has to fit two or three
// sentences, a couple of chips and three card reasons, which is why it is not
// 220 any more.
const MAX_TOKENS =
  Number(env(() => process.env.REACT_APP_LLM_MAX_TOKENS, "800")) || 800;
// A small context window keeps the model load and the KV cache small, which is
// most of the speed on a CPU-only laptop.
const NUM_CTX = Number(env(() => process.env.REACT_APP_LLM_NUM_CTX, "2048")) || 2048;
// A helper that answers in the same flat tone every time does not feel like a
// person, and a reply that sounds like a form is the thing the shopper
// complained about. The JSON shape is asked for explicitly below, so this stays
// far from creative writing.
const TEMPERATURE =
  Number(env(() => process.env.REACT_APP_LLM_TEMPERATURE, "0.75")) || 0.75;

// The proxy is a Supabase Edge Function that holds the real key server side.
// When it is set it always wins: no secret of ours ever reaches the bundle.
const PROXY_URL = env(() => process.env.REACT_APP_LLM_PROXY_URL).replace(/\/+$/, "");
const SUPABASE_ANON = env(() => process.env.REACT_APP_SUPABASE_ANON_KEY);

// The function meters each caller: a signed-in visitor is identified by their
// own access token, a visitor who is not signed in is counted by address. The
// token is the one src/supabase/client.js keeps in localStorage, and the
// function checks it with Supabase Auth before trusting it. An expired token is
// not sent at all: the anon key is the honest "not signed in" answer, and it
// still works.
const SESSION_KEY = "chatBrokerSession";
const callerToken = () => {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    const token = session && session.access_token;
    const expiresAt = Number(session && session.expires_at) || 0;
    if (!token) return "";
    if (expiresAt && expiresAt - 60000 < Date.now()) return "";
    return String(token);
  } catch (err) {
    return "";
  }
};

const provider = () => {
  if (PROVIDER === "off") return null;
  if (PROXY_URL) return "proxy";
  if (PROVIDER === "api") return API_URL && API_KEY ? "api" : null;
  if (PROVIDER === "ollama") return "ollama";
  if (API_URL && API_KEY) return "api";
  return "ollama";
};

export const llmEnabled = () => Boolean(provider());

const request = async (url, init, timeoutMs = TIMEOUT_MS) => {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    // Not running, blocked, too slow: the caller falls back to the rules.
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

// A dead Ollama would otherwise be hit on every single message. One probe, then
// a minute of quiet before asking again.
let ollamaProbe = { ok: false, at: 0 };

const ollamaIsUp = async () => {
  const now = Date.now();
  if (now - ollamaProbe.at < 60000) return ollamaProbe.ok;
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 1500) : null;
  let ok = false;
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: controller ? controller.signal : undefined,
    });
    ok = res.ok;
  } catch (err) {
    ok = false;
  } finally {
    if (timer) clearTimeout(timer);
  }
  ollamaProbe = { ok, at: Date.now() };
  return ok;
};

const chat = async (messages) => {
  const kind = provider();
  if (!kind) return null;

  if (kind === "proxy") {
    const token = callerToken() || SUPABASE_ANON;
    const data = await request(PROXY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model: API_MODEL,
        messages,
        temperature: TEMPERATURE,
        max_tokens: MAX_TOKENS,
      }),
    });
    const choice = data && data.choices && data.choices[0];
    return choice && choice.message ? choice.message.content : null;
  }

  if (kind === "api") {
    const data = await request(`${API_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: API_MODEL,
        messages,
        temperature: TEMPERATURE,
        max_tokens: MAX_TOKENS,
        stream: false,
      }),
    });
    const choice = data && data.choices && data.choices[0];
    return choice && choice.message ? choice.message.content : null;
  }

  if (!(await ollamaIsUp())) return null;
  const data = await request(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      messages,
      stream: false,
      format: "json",
      // Keep the weights resident between messages instead of unloading them.
      keep_alive: "30m",
      options: {
        // A small model wanders sooner than a hosted one, and format:"json"
        // already keeps the shape, so it runs a little cooler.
        temperature: Math.min(TEMPERATURE, 0.45),
        top_p: 0.9,
        num_predict: MAX_TOKENS,
        num_ctx: NUM_CTX,
      },
    }),
  });
  return data && data.message ? data.message.content : null;
};

// Loads the weights into RAM while the shopper is still reading the greeting,
// so the first real question does not pay for the model load. Fire and forget:
// a failure here costs nothing, the first message just waits instead.
let warmed = false;

export const warmUp = () => {
  if (warmed || provider() !== "ollama") return;
  warmed = true;
  ollamaIsUp().then((ok) => {
    if (!ok) return null;
    return request(
      `${OLLAMA_URL}/api/generate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          prompt: "ok",
          stream: false,
          keep_alive: "30m",
          options: { num_predict: 1, num_ctx: NUM_CTX },
        }),
      },
      Math.min(TIMEOUT_MS, 60000)
    );
  });
};

// Models like to wrap JSON in prose or fences even when asked not to.
const readJson = (text) => {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (err) {
    return null;
  }
};

// The engine (assistant-engine.js) writes the prompt, checks every id the model
// returns against the listings it was given, and falls back to its own rules
// when the answer is unusable. This file only carries the request to whichever
// provider is configured and hands back the parsed JSON, or null.
export const askModel = async ({ messages = [] }) => {
  if (!provider()) return null;
  const content = await chat(messages);
  return readJson(content);
};
