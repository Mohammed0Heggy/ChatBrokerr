# Chat Broker — real accounts and real writes

Apply order is section 1. Nothing here adds a dependency, rewrites a page or
touches a style; the endpoints, request bodies and response shapes are the ones
your pages already read.

---

## 1. Apply it, in this order

1. **Run the SQL** — Supabase → SQL Editor → New query → paste all of
   `supabase/migration-auth-and-writes.sql` → Run.
   Goes after the `schema.sql` you already ran. Re-runnable. It does not touch
   the seeded products: it only adds `profiles.auth_id`, a `favorites` table,
   two id sequences that start after your highest id, the sign-up trigger, the
   RLS policies and two Storage buckets (`avatars`, `products`).

2. **Set the two environment variables** — `.env` locally, and on Vercel in
   Project → Settings → Environment Variables:

   ```
   REACT_APP_SUPABASE_URL=https://<project>.supabase.co
   REACT_APP_SUPABASE_ANON_KEY=<anon public key>
   ```

   Vercel bakes them in at build time: **redeploy** after adding them.

3. **Turn off email confirmation** (recommended) — Supabase → Authentication →
   Providers → Email → *Confirm email* off. With it on, sign-up creates the
   account but the first login fails until the link is clicked; the form shows
   that message, it is not a trap, but it is an extra step for every user.

4. **Copy the files in `src/`** over your project (same paths), then
   `npm start`.

---

## 2. Which mode am I in?

- **Supabase mode** (variables set): no badge; the console's first line is
  `Chat Broker · SUPABASE MODE` with your project URL.
- **Offline demo mode** (variables missing): a navy pill at the **bottom-left**
  of every page reads «وضع تجريبي · بيانات وهمية», and the console says
  `Chat Broker · OFFLINE DEMO MODE`. Nothing is saved in this mode.
- `window.__chatBrokerMode` is `"supabase"` or `"demo"`.

The mock checks those two variables itself and does not install at all when
they are set. There is no runtime fallback: with Supabase configured, a failed
call is a failure the page shows, never demo data pretending to be yours.

---

## 3. Files

| File | What it does now |
| --- | --- |
| `src/supabase/client.js` | **The backend.** Sign-up, sign-in, session refresh, product reads (same shapes as before), plus real writes: favourites, profile edits, avatar upload, posting a product with its pictures, deleting your own product. |
| `src/mock/server.js` | Offline fallback only, plus the demo badge and console line. |
| `src/store/favoritesSlice.js` | `fetch` instead of `axios` (axios used XHR, so the mock never caught it — favourites were dead), and gained `addFavorite`. Same exported names. |
| `src/components/Home/ProductItem.jsx` | The heart saves for real; a logged-out click opens the login modal. **Also contains the `/product/1` → `/product/${product.productId}` fix you already have: use this file, not the earlier one.** |
| `src/components/Auth/Auth.jsx`, `Login.js`, `Register.js` | A failed login or sign-up now says why. |
| `src/store/auth-slice.js` | `logout` also clears the Supabase session key. One line. |
| `src/pages/NewProduct.jsx` | One line: sends the chosen governorate as `city`. |
| `src/App.js` | The welcome modal hides `demo@chatbroker.com` / `Demo1234` when Supabase is configured (they do not exist there) and offers sign-up instead. Unchanged in demo mode, where they still work. |
| `src/components/Profile/PersonalData.jsx` | Shows the saved avatar when there is one, the old placeholder when there is not. |
| `supabase/migration-auth-and-writes.sql` | **New.** Paste into the SQL Editor. |

`src/utils/product-finder.js` and `src/utils/llm.js` were only read, never
edited.

---

## 4. How it fits together

- **Accounts.** Supabase Auth (email + password). A trigger on `auth.users`
  creates the `public.profiles` row, so the app keeps using the bigint
  `profiles.id` it always used — `user.id`, `products.user_id` and favourites
  stay numeric and nothing else had to change.
- **Session.** Tokens in `localStorage` under `chatBrokerSession`, next to the
  existing `chatBrokerAuth` (the user the UI reads). Refresh keeps you logged
  in; the access token renews itself and a 401 is retried once.
- **Isolation.** Everybody reads listings. A signed-in user can insert, update
  or delete only rows whose `user_id` is their own profile; can add picture rows
  only to their own products; and can read or write only their own favourites
  and their own profile. Seeded profiles (ids 1, 2) have `auth_id = null`, so
  nobody can write to the demo products.
- **Pictures.** Avatars and product photos go to two public Storage buckets,
  writable only inside a folder named after the user's auth id.
- **Favourites.** One row per (user, product), unique — pressing the heart
  twice cannot duplicate.

---

## 5. First login

1. Sign up: name, phone, email, password. The profile row appears automatically.
2. Log in → you land back in the app with your name in the header.
3. The heart survives a refresh, and `المفضلة` lists it.
4. `منتجاتي` shows only your products; posting a product really inserts it with
   its pictures.
5. Editing your name/phone in `البيانات الشخصية` really updates the row, and an
   uploaded photo is saved and shown.

---

## 6. Verified, and not verified

**Verified.** The app builds with `react-scripts` (lint on, no warnings) from
the exact files sent, applied over your original `src`. The SQL was run on a
real PostgreSQL 14 with a Supabase-shaped `auth.users` / `storage` schema:
first run, second run, trigger, id sequences, and 30 allow/deny isolation
cases. The client layer is covered by endpoint-by-endpoint tests with a stubbed
network, including "a failing write is a failure, not a mock answer".

**Not verified** (no Supabase credentials): a real sign-up/login against your
project, real Storage uploads, and your email-confirmation setting. Section 7
is the five-minute check.

---

## 7. Click-through checklist

1. Sign up with a fresh email, then log in.
2. Refresh — still logged in.
3. Heart two products, open `المفضلة`, refresh, remove one.
4. `إضافة منتج` with two pictures → it appears in `منتجاتي` and opens on its own
   page with both pictures.
5. Delete it from `منتجاتي`.
6. Change your name, then your photo, in `البيانات الشخصية`; refresh — both stay.
7. Log in with a wrong password — «البريد الإلكتروني أو كلمة السر غير صحيحة».

---

## 8. Still as it was

- **Chat, notifications and the cart are static demo UI.** Untouched.
- **Profiles are publicly readable** (name, email, phone), as before: the
  product page shows the seller's contact details. Say the word if you want
  that narrowed.
- **Lists still show 6 items per page** because that is what the UI asks for.
