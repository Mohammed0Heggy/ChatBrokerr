// Smoke test 2: the assistant still answers a whole conversation.
//
// The assistant is the part of Chat Broker with the most ways to go quiet, and
// it has gone quiet for real: a valid answer was thrown away and the shopper
// was told «مش فاهم قصدك» instead of getting listings, and a question was asked
// twice in a row because the conversation forgot it had already asked it. Both
// bugs live in the rules, not in the network, so this test drives the engine
// itself — no model, no fetch, no Supabase — through the path a shopper takes:
// say what you want, say where, say your budget.
//
// The engine does no I/O (src/utils/assistant-engine.js), which is what makes
// this a cheap test: it takes a catalogue and returns the replies.

import {
  createSession,
  greeting,
  handleMessage,
  normalizeCatalog,
} from "../utils/assistant-engine";

const catalog = normalizeCatalog({
  categories: [
    { id: 1, title: "إلكترونيات" },
    { id: 2, title: "سيارات" },
  ],
  products: [
    { id: 1, title: "ايفون 13 برو مستعمل", price: 18000, category_id: 1, city: "الدقهلية/المنصورة", deal: "buy" },
    { id: 2, title: "سامسونج جالاكسي A54", price: 12000, category_id: 1, city: "الدقهلية/المنصورة", deal: "buy" },
    { id: 3, title: "شاومي ريدمي نوت 12", price: 6500, category_id: 1, city: "الدقهلية/المنصورة", deal: "buy" },
    { id: 4, title: "لابتوب لينوفو ايدياباد", price: 15000, category_id: 1, city: "القاهرة/مدينة نصر", deal: "buy" },
    { id: 5, title: "تويوتا كورولا 2019", price: 450000, category_id: 2, city: "الدقهلية/المنصورة", deal: "buy" },
  ],
});

// The turns a shopper really types, in the order the assistant asks for them.
const TURNS = ["عايز موبايل", "المنصورة", "في حدود 10000"];

const runConversation = async () => {
  let session = createSession("ar");
  const replies = [];
  for (const text of TURNS) {
    // No io: the rules answer on their own, exactly as they do when the model
    // is off, slow or unreachable.
    const out = await handleMessage(session, text, catalog, {});
    session = out.session;
    replies.push(...out.replies);
  }
  return replies;
};

test("the greeting offers the sections the catalogue really has", () => {
  const first = greeting(catalog, "ar");
  expect(first.text).toBeTruthy();
  expect(first.chips).toEqual(expect.arrayContaining(["إلكترونيات", "سيارات"]));
});

test("a canned conversation ends in cards that match what was asked", async () => {
  const replies = await runConversation();

  // Every turn was answered with words: a turn that produced nothing is the
  // silent box the shopper used to get.
  replies.forEach((reply) => expect(reply.text.trim()).not.toBe(""));

  // The last answer is the one that matters: a real card, inside the budget
  // and in the city that was given.
  const cards = replies.flatMap((reply) => reply.results || []);
  expect(cards.length).toBeGreaterThan(0);
  cards.forEach(({ product }) => {
    expect(Number(product.price)).toBeLessThanOrEqual(10000);
    expect(String(product.city)).toContain("المنصورة");
  });
});

test("it never asks the same question twice and never shows a card twice", async () => {
  const replies = await runConversation();

  const sentences = replies.map((reply) => reply.text.trim());
  expect(new Set(sentences).size).toBe(sentences.length);

  const shown = replies.flatMap((reply) =>
    (reply.results || []).map(({ product }) => product.id)
  );
  expect(new Set(shown).size).toBe(shown.length);
});
