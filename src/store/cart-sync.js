// Keeps the cart in the browser and the cart in the database in step, in both
// directions: an item added on the phone shows here, and the other way round.
//
// Signed out there is nothing to sync to: the cart stays in the browser exactly
// as it always did. Signed in, every change is mirrored to public.cart_items
// (supabase/cart-shared-20261221.sql), signing in pulls the cart down and
// merges it, and coming back to the tab (or opening the cart page) pulls again
// so a change made on the phone is here without a reload.
import { useEffect, useRef } from "react";
import { useStore } from "react-redux";
import { backend } from "../App";
import { isSupabaseConfigured } from "../supabase/client";
import { mergeCart, setCartSync } from "./cartSlice";

const request = async (url, authToken, options = {}) => {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "حصل خطأ في العربة");
  return data;
};

const pullCart = async (token) => {
  const data = await request(`${backend}/cart`, token);
  return data.data || [];
};

const pushItem = (token, id) =>
  request(`${backend}/cart`, token, {
    method: "POST",
    body: JSON.stringify({ product_id: id }),
  });

const dropItem = (token, id) =>
  request(`${backend}/cart/${id}`, token, { method: "DELETE" });

const snapshotOf = (items) =>
  new Map(items.map((item) => [String(item.id), item]));

// The one place that decides what the cart page prints.
const report = (store, state, message = "") =>
  store.dispatch(setCartSync({ state, message }));

const classify = (err) => {
  const text = String((err && err.message) || err || "");
  if (/PGRST205|schema cache|does not exist|42P01|cart_items/i.test(text)) {
    return "missing-sql";
  }
  return "error";
};

// A page that wants the cart to stay current while it is open calls this: it
// pulls once on mount and then every ten seconds, but only while the tab is
// actually visible. Nothing to think about, nothing to refresh by hand, and the
// timer stops the moment the tab goes to the background.
// The cart page can mount before the sync hook has set its puller up (a child's
// effects run before its parent's), so a pull asked for too early is remembered
// and run the moment the puller exists instead of being dropped.
let pullNow = null;
let pullWanted = false;

const requestPull = () => {
  if (pullNow) pullNow();
  else pullWanted = true;
};

export const useCartLive = (intervalMs = 10000) => {
  useEffect(() => {
    requestPull();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") requestPull();
    }, intervalMs);

    const onVisible = () => {
      if (document.visibilityState === "visible") requestPull();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
};

export function useCartSync(user, token) {
  const store = useStore();
  const seen = useRef(snapshotOf(store.getState().cart.items));
  // Items added here whose insert has not been confirmed yet: a pull from the
  // server must not throw them away while they are still on their way up.
  const pending = useRef(new Set());
  const inFlight = useRef(false);
  const userId = user && user.id ? String(user.id) : "";

  useEffect(() => {
    // mode "merge" - signing in: keep what this browser has and send up what
    //               the account does not have yet.
    // mode "adopt" - a later pull: the account is the truth, plus anything
    //               still on its way up from here.
    const sync = async (mode, quiet) => {
      if (!isSupabaseConfigured()) {
        if (!quiet) report(store, "mock");
        return;
      }
      if (!userId || !token) {
        if (!quiet) report(store, "signed-out");
        return;
      }
      if (inFlight.current) return;
      inFlight.current = true;
      if (!quiet) report(store, "syncing");

      try {
        const remote = await pullCart(token);
        const remoteIds = new Set(remote.map((item) => String(item.id)));
        const local = store.getState().cart.items;
        const keepLocal = local.filter(
          (item) =>
            !remoteIds.has(String(item.id)) &&
            (mode === "merge" || pending.current.has(String(item.id)))
        );

        if (mode === "merge") {
          keepLocal.forEach((item) => {
            pushItem(token, item.id).catch(() => undefined);
          });
        }

        const merged = [
          ...remote.map((item) => ({ ...item, quantity: 1 })),
          ...keepLocal,
        ];
        // Recorded before the dispatch: the subscriber below must not read this
        // as "everything was just added" and send it all back up.
        seen.current = snapshotOf(merged);
        store.dispatch(mergeCart(merged));
        report(store, "ok", `${merged.length} في العربة`);
      } catch (err) {
        // A background pull that fails leaves the page exactly as it was: no
        // banner, no emptied cart.
        if (!quiet) report(store, classify(err), String((err && err.message) || err));
      } finally {
        inFlight.current = false;
      }
    };

    pullNow = () => {
      void sync("adopt", true);
    };
    if (pullWanted) {
      pullWanted = false;
      pullNow();
    }

    sync("merge", false);

    const onWake = () => {
      if (document.visibilityState === "visible") void sync("adopt", true);
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    return () => {
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [userId, token, store]);

  // Every later change on this device is mirrored to the database.
  useEffect(() => {
    if (!userId || !token) return undefined;

    return store.subscribe(() => {
      const items = store.getState().cart.items;
      const before = seen.current;
      const now = snapshotOf(items);

      const added = items.filter((item) => !before.has(String(item.id)));
      const removed = [...before.keys()].filter((id) => !now.has(id));
      if (!added.length && !removed.length) {
        seen.current = now;
        return;
      }
      seen.current = now;

      added.forEach((item) => {
        pending.current.add(String(item.id));
        pushItem(token, item.id)
          .then(() => pending.current.delete(String(item.id)))
          .catch((err) => {
            report(store, classify(err), String((err && err.message) || err));
          });
      });
      removed.forEach((id) => {
        pending.current.delete(String(id));
        dropItem(token, id).catch((err) => {
          report(store, classify(err), String((err && err.message) || err));
        });
      });
    });
  }, [userId, token, store]);
}
