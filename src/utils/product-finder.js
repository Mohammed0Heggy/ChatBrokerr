// The website's adapter around the shared assistant engine.
//
// The engine (src/utils/assistant-engine.js) decides everything the shopper is
// told: the questions, the ranking and every word of the replies. It does no
// I/O, so this file is the only part of the site's assistant that touches the
// network. It pages through the app's own product list and hands the whole
// catalogue to the engine, and it gives the engine the two things it cannot get
// from the catalogue: the model, and a currency rate.
//
// The API base, the page size and the model configuration stay here, where they
// always were, so the site behaves exactly as it did before the split.

import { backend } from "../App";
import { askModel, warmUp } from "./llm";
import {
  createSession,
  greeting,
  handleMessage as runTurn,
  loadErrorMessage,
  normalizeCatalog,
} from "./assistant-engine";

// ================================ catalog ==================================

const listFrom = (payload) =>
  payload?.data || payload?.payload || payload?.products || payload?.items || [];

const fetchJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
};

// The assistant answers from the whole live catalog, not from its first page.
// The list endpoint pages five at a time, so the catalog is read page by page
// until the last page the API reports. The ceiling below only exists to stop a
// broken `last_page` from turning into an endless loop; it is far above the
// real catalog (152 live listings at the time of writing), so a section is
// never half-loaded when the shopper asks about it.
const CATALOG_LIMIT = 4000;
const CATALOG_MAX_PAGES = 800;

let catalogPromise = null;

// The list endpoint pages five at a time by default and takes a `limit` up to
// 50. Asking for the biggest page it allows is what turns a 150-listing catalog
// from thirty requests into four, and the assistant reads the whole catalog.
const PAGE_SIZE = 50;

// One page of the product list, for a caller that needs a later page on demand.
export const loadCatalogPage = async (page = 1) => {
  const payload = await fetchJson(
    `${backend}/products?page=${page}&limit=${PAGE_SIZE}`
  );
  return {
    items: listFrom(payload),
    lastPage: Number(payload?.meta?.last_page || 1),
  };
};

// Fetches every page the API reports once, then keeps the catalog in memory for
// the rest of the session. Every page counts: a section with 21 listings must
// not be answered from a slice that happened to hold 6 of them.
export const loadCatalog = () => {
  if (catalogPromise) return catalogPromise;

  catalogPromise = (async () => {
    const first = await loadCatalogPage(1);
    const items = [...first.items];
    const lastPage = Math.min(Number(first.lastPage) || 1, CATALOG_MAX_PAGES);

    // Pages are fetched in small parallel batches: one request per page, but
    // not a thousand sockets at once when the catalog grows.
    const BATCH = 8;
    for (let start = 2; start <= lastPage; start += BATCH) {
      const pages = [];
      for (let page = start; page < start + BATCH && page <= lastPage; page += 1) {
        pages.push(page);
      }
      // Every page asks for the same size as the first one. Without the limit
      // here the endpoint answers with its default five per page while
      // `last_page` was counted at fifty, so pages 2..n came back as rows
      // already on page 1 and the assistant answered from the first fifty
      // listings of a catalogue of 153.
      const batch = await Promise.all(
        pages.map((page) =>
          fetchJson(`${backend}/products?page=${page}&limit=${PAGE_SIZE}`)
            .then(listFrom)
            .catch(() => [])
        )
      );
      batch.forEach((rows) => items.push(...rows));
      if (items.length >= CATALOG_LIMIT) break;
    }

    let categories = [];
    try {
      const payload = await fetchJson(`${backend}/categories`);
      categories = listFrom(payload);
    } catch (err) {
      categories = [];
    }

    // Load the model while the shopper is still reading the greeting.
    warmUp();

    return normalizeCatalog({
      products: items.slice(0, CATALOG_LIMIT),
      categories,
    });
  })().catch((err) => {
    catalogPromise = null;
    throw err;
  });

  return catalogPromise;
};

// ================================= rates ===================================
// A rate is never invented: when every lookup fails the bot asks for the figure
// in EGP instead of guessing one. The engine caches what comes back from here.

const RATE_SOURCES = [
  {
    url: (code) => `https://open.er-api.com/v6/latest/${code}`,
    read: (payload) => Number(((payload && payload.rates) || {}).EGP),
  },
  {
    // Free, no key, browser-friendly, and it carries EGP (frankfurter, which
    // only tracks the currencies the ECB publishes, does not).
    url: (code) =>
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${code.toLowerCase()}.json`,
    read: (payload, code) =>
      Number(((payload && payload[code.toLowerCase()]) || {}).egp),
  },
];

const rateFor = async (code) => {
  const currency = String(code || "").toUpperCase();
  for (const source of RATE_SOURCES) {
    try {
      const res = await fetch(source.url(currency));
      if (!res.ok) continue;
      const rate = source.read(await res.json(), currency);
      if (!Number.isFinite(rate) || rate <= 0) continue;
      return rate;
    } catch (err) {
      // Offline, blocked, or a bad payload is not a rate: try the next source.
    }
  }
  return null;
};

// ============================== the assistant ==============================
// Everything the engine needs from this project, and nothing else.

const io = { askModel, rateFor };

export { createSession, greeting, loadErrorMessage };

export const handleMessage = (session, rawText, catalog) =>
  runTurn(session, rawText, catalog, io);
