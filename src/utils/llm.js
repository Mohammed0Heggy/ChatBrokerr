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

const transcript = (conversation) =>
  conversation
    .map((turn) => `${turn.role === "user" ? "shopper" : "helper"}: ${turn.text}`)
    .join("\n");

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

Section lock, absolute:
- When nothing matches, the answer stays inside the section the shopper asked about. State plainly that there is nothing in that section for that way of dealing in that area, then offer only moves that keep the section: change the way of dealing, widen the area, or drop the area.
- Never name, list or suggest another section (cars, sports, electronics, furniture) as an alternative to what they asked for, and never build a suggestion line out of other categories' items. "قسم تاني" may only be a chip that returns to the list of sections — never a list of another section's listings.`;

export const askAssistant = async ({
  conversation = [],
  products = "",
  total = 0,
  sections = "",
  deal = "",
  location = "",
  overBudget = null,
  budget = null,
  conversion = null,
  lang = "ar",
}) => {
  if (!provider()) return null;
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

  const content = await chat([
    { role: "system", content: assistantSystem(lang) },
    {
      role: "user",
      content: `Sections in the marketplace: ${String(sections || "").trim() || "unknown"}
Catalog size: ${total} listings loaded.
${intentBlock}
${budgetBlock}
${areaBlock}
${priceBlock}

${productBlock}

Conversation:
${transcript(conversation)}

Return the JSON now.`,
    },
  ]);
  return readJson(content);
};
