// Smoke test 1: the app still mounts and the home page still renders.
//
// "/" is where every visitor and every shared WhatsApp link lands, and it is
// assembled from the router, the Redux store, the language provider, the
// header, the footer and the assistant launcher. When one of those moved or
// stopped matching, nothing failed to build: the site came up blank or threw in
// the browser, which is the hardest kind of breakage to catch by hand on a
// phone. This renders the real App at "/" and asks for the home page's own
// sentence.
//
// The network is stubbed, so no Supabase key and no backend are needed: the
// data widgets get an empty list and render their empty state.

import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import store from "../store";
import { LanguageProvider } from "../i18n";

beforeEach(() => {
  // Empty answers for every request the shell makes on mount, in the shape the
  // API uses: a data array and a last page.
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({ data: [], products: [], meta: { last_page: 1 } }),
    })
  );
  // No welcome card over the page, and the site in the language the copy below
  // is written in.
  window.localStorage.setItem("chatBrokerDemoSeen", "1");
  window.localStorage.setItem("chatBrokerLang", "ar");
  window.scrollTo = jest.fn();
});

afterEach(() => {
  delete global.fetch;
  window.localStorage.clear();
});

test("the home page renders for a signed-out visitor", async () => {
  render(
    <Provider store={store}>
      <LanguageProvider>
        <MemoryRouter initialEntries={["/"]}>
          <App />
        </MemoryRouter>
      </LanguageProvider>
    </Provider>
  );

  expect(
    await screen.findByText("بيع واشتري مستعمل في مصر، من غير وسيط.")
  ).toBeInTheDocument();
});
