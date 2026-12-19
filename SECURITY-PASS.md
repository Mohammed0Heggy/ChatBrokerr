# Security pass: the seller's contact details, the picture limits, and the model function

Three changes, nothing else touched. Every path below is the same path in your
project.

## 1. Do it in this order

**Run the SQL first, then publish the new build straight after.** The new front
end reads its own profile from a view the SQL creates, and the old front end
asks for columns the SQL takes away, so the two go together. Between the two
steps the old deployed build cannot open a product page (it gets a permission
error instead of the seller); the window is as long as it takes you to publish.

1. **SQL**: Supabase → SQL Editor → New query → paste all of
   `supabase/privacy-limits-and-llm.sql` → Run. It goes last, after `schema.sql`,
   `migration-auth-and-writes.sql`, `chat.sql`, `notifications.sql` and
   `security.sql`. It is re-runnable: run it twice and the second run changes
   nothing.
2. **The function**: from the project folder:

   ```
   supabase functions deploy chat
   ```

   Leave JWT verification on (the default). The `LLM_API_KEY` secret is
   unchanged. If your site address is ever different from
   `https://chat-brokerr.vercel.app` and `http://localhost:3000`, set the list
   once: `supabase secrets set ALLOWED_ORIGINS=https://your-domain,http://localhost:3000`.
3. **The front end**: copy the `src/` files in this zip over your project, then
   `npm install` (nothing new was added) and `npm run build`, and publish. The
   build was verified clean here: `react-scripts build`, "Compiled successfully",
   no lint warnings.

## 2. The files in this zip

| File | What it does now |
| --- | --- |
| `supabase/privacy-limits-and-llm.sql` | **New.** Everything below that touches the database, in one re-runnable file. |
| `supabase/functions/chat/index.ts` | CORS limited to your site, the caller identified, and a per-person meter before the model is called. |
| `src/supabase/client.js` | Asks for the seller's name and picture instead of their contact; reads your own contact from `public.my_profile`; enforces the picture size and count before uploading. |
| `src/utils/general.js` | `validateImages` now checks size and count, and the four limits live here as constants. |
| `src/components/Product/ProductPreview.jsx` | Picking more photos than a listing allows adds the ones that fit and says why. |
| `src/utils/llm.js` | Sends the signed-in visitor's own token so the function can count them as a person instead of an address. |
| `src/i18n/index.js` | The two new form messages, in English too. |

## 3. The privacy leak, closed

`public.profiles` was readable by anyone, email and phone number included. Row
level security can only allow or refuse a whole row, and everybody needs to read
somebody else's row (the seller of a listing, the other side of a chat, the
author of a notification), so the row stays readable and the two contact columns
are taken away with **column privileges**, which Postgres checks on top of the
policy:

- `anon` and `authenticated` may read `id, name, image, image_key, created_at`
  (and a signed-in person also `is_admin, is_blocked, can_view_dashboard`, which
  their own pages branch on). Listing cards, product pages, chat, notifications
  and the admin screens read exactly these and keep working.
- `email` and `phone_number` are readable through **`public.my_profile`**, a view
  that returns the caller's own row and nothing else. That is where the profile
  page gets them.
- `select *` on `profiles` through the API now fails instead of handing the
  contact details over.
- A seller's contact details for a signed-in person exist in one place,
  `public.seller_contact(product_id)`, and nowhere else. **Nothing in the site
  calls it today**: the product page shows the seller's name and picture and
  opens a chat, which is all it ever did. It is there so a "contact this seller"
  button has one sanctioned route instead of the column going public again.

Checked in a real PostgreSQL 14 with a Supabase-shaped `auth`/`storage` schema:
anonymous reads of `email` or `*` are refused, `id, name` still read, `my_profile`
returns one row for its owner and none for anybody else, `seller_contact` is
refused to anonymous callers, and the file runs twice without an error.

## 4. The pictures

- **One photo may be 5 MB** (a profile picture 2 MB, a chat photo or voice note
  10 MB). The bucket's `file_size_limit` enforces it server side, and a
  restrictive policy on `storage.objects` refuses a row whose recorded size is
  over its bucket's cap, so a request that skips the form is still stopped.
- **A listing holds 6 photos.** There are no plans in the app yet (free 3 / Plus
  10 / Pro 20 was the plan), so one cap covers every listing today. The number
  is in two places and they must match: `MAX_IMAGES` in `src/utils/general.js`
  and the `6` in `check_product_image_count()`. When the tiers arrive, read the
  person's plan in the trigger and lower `MAX_IMAGES` for everyone else.
- The count is checked **after the rows are in, once per statement**, because a
  row trigger cannot see the other rows of the same multi-row insert: a listing
  that arrives with 20 photos in one call is refused as a whole, not accepted
  because each row was checked alone. Verified: 6 accepted, the 7th refused, a
  10-photo insert refused, nothing left behind.
- The form checks the same numbers before it uploads, so the person reads a
  sentence instead of a storage error.

## 5. The model function

`functions/chat`, deployed as `hyper-worker`:

- **CORS** answers only the site's own addresses. A request from another page is
  refused with 403, so nobody can use a visitor's browser as a relay.
- **Who is asking.** A signed-in visitor sends their own access token, which the
  function checks with Supabase Auth before trusting; a visitor who is not
  signed in is counted by address. A request with neither the site key nor a
  valid token gets 401.
- **A meter.** `public.llm_check_quota()` records the request and answers
  whether this caller is still inside their allowance: 40 requests an hour and
  400 a day for a signed-in person, 20 and 100 for an address. Over the line the
  function answers **429**, and the site falls back to its rule-based answers
  the way it already does when the model is unreachable. Nothing breaks, the
  helper just stops costing money. The meter function is executable by the
  service role only; the browser cannot call it.
- If the SQL has not been run yet, the function falls back to a counter in its
  own instance instead of failing, so deploying it before the SQL does not break
  the helper.
- A request is also capped at 40 messages, 24,000 characters and 1,500 output
  tokens, far above what the app sends.
- Checked: the meter returns `allowed: false` on the request past the cap, and
  an `authenticated` caller is refused permission to call it.

## 6. Two things to know

- `NOTES.md` still says "Profiles are publicly readable (name, email, phone), as
  before". That sentence is now out of date; it was left alone because this pass
  only touches what was asked.
- The site address for CORS comes from `ALLOWED_ORIGINS`, and its default is
  `https://chat-brokerr.vercel.app`, `https://www.chat-brokerr.vercel.app` and
  `http://localhost:3000`. A new custom domain needs that secret updated, or the
  helper stops answering in the browser.
