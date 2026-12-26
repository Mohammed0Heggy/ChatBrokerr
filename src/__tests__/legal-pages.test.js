// Smoke test 3: the three legal pages still render.
//
// /terms, /privacy and /disputes are the pages a visitor is sent to from the
// footer and from the sign-up card, and they are a single component fed by
// three documents. A typo in one document's shape, or a section that loses its
// blocks, leaves a page that loads but says nothing — and the site's whole
// claim that deals happen outside it rests on those pages being readable.
// This renders each of the three as a signed-out visitor sees them.
//
// Note: the routes for these pages sit inside the signed-in block in
// src/App.js, so a signed-out visitor currently gets the not-found page. The
// test below renders the page component itself, which is the part that breaks
// on a content change; the route is reported separately rather than changed
// here.

import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Legal from "../pages/Legal";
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
  // jsdom has no scrolling; the page jumps to its #section on mount.
  window.scrollTo = jest.fn();
});

afterEach(() => window.localStorage.clear());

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
