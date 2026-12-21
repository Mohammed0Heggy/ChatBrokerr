// «آخر ظهور» — who is actually using the site, and when they were last here.
//
// It is admin-only, in the database as well as on the page: the table behind it
// (public.user_presence) has row level security on with no policy and no
// privilege for anon or authenticated, so nothing can read it through the API.
// There are exactly two doors, both functions in
// supabase/last-seen-20261221.sql:
//
//   public.touch_presence()        writes the caller's own row, at most once
//                                  every 30 seconds (the guard is in the
//                                  database, so extra tabs cannot spam it).
//   public.admin_last_seen(ids)    reads a few rows, and answers only the admin.
//
// The calls go straight to Supabase, like realtime.js does, so nothing in the
// app's own API layer has to change. No session, no Supabase, or a database
// that has not run the SQL yet all end the same way: nothing is recorded and
// the admin page shows no time instead of a wrong one.

const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || "").replace(
  /\/+$/,
  ""
);
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "";
const SESSION_KEY = "chatBrokerSession";

// The token the rest of the app is using right now. A signed-out browser has
// none, and then there is nothing to record.
const token = () => {
  try {
    const session = JSON.parse(
      window.localStorage.getItem(SESSION_KEY) || "null"
    );
    return (session && session.access_token) || null;
  } catch (err) {
    return null;
  }
};

// One RPC call. Anything that goes wrong answers null: presence is a side
// note, and it must never break a page or write anything to the browser log.
const rpc = async (name, body, { keepalive = false } = {}) => {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  const access = token();
  if (!access) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      // keepalive lets the last beat of a closing tab still leave the browser.
      keepalive,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body || {}),
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch (err) {
    return null;
  }
};

// "I am here." Called by the heartbeat while the app is open.
export const touchPresence = (options) =>
  rpc("touch_presence", {}, options);

// The admin's read: { profileId: isoString } for the ids it was given.
// null means "could not ask" — no session, not the admin, or the SQL has not
// been run — and the page then shows no last seen at all.
export const lastSeenFor = async (ids) => {
  const list = (ids || [])
    .map((id) => Number(id))
    .filter((id) => Number.isFinite(id));
  if (!list.length) return {};
  const rows = await rpc("admin_last_seen", { p_ids: list });
  if (!Array.isArray(rows)) return null;
  const map = {};
  rows.forEach((row) => {
    if (row && row.profile_id !== undefined) {
      map[row.profile_id] = row.last_seen_at || null;
    }
  });
  return map;
};
