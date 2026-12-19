# Legal pages for Chat Broker

## Files in this zip and where they go

| File | Status | Target path |
| --- | --- | --- |
| `Legal.jsx` | new | `src/pages/Legal.jsx` |
| `Legal.module.css` | new | `src/pages/Legal.module.css` |
| `App.js` | changed | `src/App.js` |
| `Footer.js` | changed | `src/components/Footer.js` |
| `index.js` | changed | `src/i18n/index.js` (this is the i18n file, not the app entry point) |

Nothing else in the repo was touched. `CI=true npm run build` passes with no warnings.

## Fill this in before publishing

`src/pages/Legal.jsx`, the `OWNER` constant at the top of the file:

```js
const OWNER = {
  name: { ar: "[اسم صاحب الموقع]", en: "[Site owner's name]" },
  email: { ar: "[بريد التواصل]", en: "[Contact email]" },
  phone: { ar: "[رقم الموبايل]", en: "[Phone number]" },
};
```

Those three values show in the "who runs this site" box at the end of all three pages.
The footer already prints `info@chat-broker.com` and `+20123456789`; if those are the real
details, use them here too, otherwise the two places will disagree.

## Routes and the footer links

| Footer link | Route |
| --- | --- |
| سياسة الضمان | `/disputes#warranty` |
| شروط الاسترجاع | `/disputes` |
| شروط الاستخدام | `/terms` |
| شروط الإيجار | `/terms#deals` |
| شروط الخصوصية | `/privacy` |

Each page opens at the top, or at the section in the hash when the link has one.
Every page also links to the other two at the bottom.

## What the pages say, and where it comes from

- No payment inside the platform: no online payment, no wallet, no deposit collected, no
  escrow, no commission, no orders table. The cart is a local list. (There is no payment
  code in the app; `src/pages/Cart.jsx` only keeps a list in localStorage.)
- Limits quoted in the terms are the ones the database actually enforces:
  10 listings an hour, 30 a day, 20 messages a minute, 5 reports an hour
  (`supabase/security.sql`, `limit_products`, `limit_messages`, `limit_reports`).
- Reviews: one per person per product, 1 to 5 stars (`reviews_one_per_person`).
- The privacy page says the admin can read chats, listings and reports
  (`supabase/security.sql`, "admin reads conversations").
- The privacy page says photos sit in a public-read space, so anyone with an image link can
  open it (`supabase/security.sql`, the storage policies: anyone reads, signed-in uploads).
- The privacy page says the home page assistant sends your message text and a summary of the
  matching listings to an AI model, and no name, email or phone (`src/utils/llm.js`,
  `askAssistant`).
- 18+, Egyptian law, and Egypt's Personal Data Protection Law No. 151 of 2020.
- No money-back guarantee anywhere, because the platform cannot enforce one.

## Contact details on listings

The privacy page states that a seller's email and phone are never shown on a listing or to
anyone else: the public sees only the name and profile photo, and you see your own details on
your profile page. That matches the profiles fix (contact columns out of the readable set, a
`my_profile` view for your own row, and the product page no longer asking for the seller's
contact). If that changes, this sentence has to change with it.
