// Smoke test 3: the three legal pages still render.
//
// /terms, /privacy and /disputes are the pages a visitor is sent to from the
// footer and from the sign-up card, and they are a single component fed by
// three documents. A typo in one document's shape, or a section that loses its
// blocks, leaves a page that loads but says nothing — and the site's whole
// claim that deals happen outside it rests on those pages being readable.
// This renders each of the three as a signed-out visitor sees them.
//
// The three routes sit outside the signed-in block in src/App.js, next to
// /offers and /search, so a visitor who is not signed in gets them. This
// renders the page component itself, which is the part that breaks when a
// document loses a section.

import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import Legal from "../pages/Legal";
import store from "../store";
import { LanguageProvider } from "../i18n";

const renderDoc = (doc) =>
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[`/${doc}`]}>
        <Legal doc={doc} />
      </MemoryRouter>
    </LanguageProvider>
  );

beforeEach(() => {
  window.localStorage.setItem("chatBrokerLang", "ar");
  window.localStorage.setItem("chatBrokerDemoSeen", "1");
  // jsdom has no scrolling; the page jumps to its #section on mount.
  window.scrollTo = jest.fn();
  // The shell asks for data on mount; empty answers keep this offline.
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({ data: [], products: [], meta: { last_page: 1 } }),
    })
  );
});

afterEach(() => {
  delete global.fetch;
  window.localStorage.clear();
});

const DOCS = [
  ["terms", "شروط الاستخدام"],
  ["privacy", "سياسة الخصوصية"],
  ["disputes", "الشكاوى والاسترجاع"],
];

test.each(DOCS)("the %s page renders with its title and sections", (doc, title) => {
  renderDoc(doc);

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
  // Every document ends with who runs the site; a page that loses its sections
  // loses this too.
  expect(
    screen.getByRole("heading", { name: "مين بيشغّل الموقع" })
  ).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThan(1);
});

// The routes, not only the component. A visitor who is not signed in taps
// "شروط الاستخدام" in the footer, and on 26 Dec 2026 that landed on the site's
// own 404 because the three routes sat inside the signed-in block: the pages
// were right, the address was not. This renders the real App at each address,
// signed out, and asks for the document's own title.
const renderAt = (path) =>
  render(
    <Provider store={store}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </LanguageProvider>
    </Provider>
  );

test.each(DOCS)(
  "a signed-out visitor gets the %s page at its own address",
  async (doc, title) => {
    renderAt(`/${doc}`);

    expect(
      await screen.findByRole("heading", { level: 1, name: title })
    ).toBeInTheDocument();
    // The 404 page carries this word; a visitor must never see it here.
    expect(screen.queryByText("404")).not.toBeInTheDocument();
  }
);
