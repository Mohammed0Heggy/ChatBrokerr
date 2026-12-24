// The cart is shared with the website: it is a row per person per listing in
// public.cart_items. The phone keeps a copy on the device as well, so the cart
// still works before signing in and while offline.
//
// Freshness: the account cart is pulled again whenever the cart screen comes
// into view and whenever the app returns to the foreground, so something added
// on the website shows up without restarting the app. A pull is not allowed to
// wipe what is on screen: if it fails, the list stays as it was.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import { addCartItem, clearCartItems, listCart, removeCartItem } from "./api";
import { useAuth } from "./auth";
import { CART_KEY, readCart, writeCart } from "./storage";

export type CartItem = {
  id: string;
  title: string;
  image: string;
  price: number;
  city: string;
  quantity: number;
};

export type CartSyncState = "signed-out" | "syncing" | "synced" | "missing-sql" | "error";

type CartValue = {
  items: CartItem[];
  count: number;
  total: number;
  ready: boolean;
  syncState: CartSyncState;
  syncError: string | null;
  lastSyncAt: number | null;
  retrySync: () => void;
  refresh: () => void;
  add: (item: Omit<CartItem, "quantity">) => void;
  remove: (id: string) => void;
  clear: () => void;
  has: (id: string | number) => boolean;
};

const CartContext = createContext<CartValue | null>(null);

const normalize = (rows: unknown[]): CartItem[] => {
  const seen = new Set<string>();
  const items: CartItem[] = [];
  rows.forEach((row) => {
    if (!row || typeof row !== "object") return;
    const record = row as Record<string, unknown>;
    const id = String(record.id ?? "");
    if (!id || seen.has(id)) return;
    seen.add(id);
    items.push({
      id,
      title: String(record.title ?? ""),
      image: String(record.image ?? ""),
      price: Number(record.price ?? 0) || 0,
      city: String(record.city ?? ""),
      quantity: 1,
    });
  });
  return items;
};

const classify = (message: string): CartSyncState =>
  /PGRST205|schema cache|does not exist|cart_items/i.test(message) ? "missing-sql" : "error";

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [ready, setReady] = useState(false);
  const [syncState, setSyncState] = useState<CartSyncState>("signed-out");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const itemsRef = useRef<CartItem[]>([]);
  // Items added on this phone whose insert has not been confirmed yet. A pull
  // from the server must not throw them away while they are still on their way.
  const pending = useRef<Set<string>>(new Set());
  const inFlight = useRef(false);
  const profileId = profile?.id ?? null;

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    if (ready) writeCart(items);
  }, [items, ready]);

  // Whatever this phone already had, shown first so the cart is never empty
  // while the request is on its way.
  useEffect(() => {
    let alive = true;
    readCart().then((rows) => {
      if (!alive) return;
      setItems(normalize(rows));
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // mode "merge"  - signing in: keep what this phone has and send up anything
  //                 the account does not have yet.
  // mode "adopt"  - a later pull: the account is the truth, so the list becomes
  //                 what the server has (plus anything still on its way up).
  const syncNow = useCallback(
    async (mode: "merge" | "adopt", quiet: boolean) => {
      if (!profileId) {
        setSyncState("signed-out");
        return;
      }
      if (inFlight.current) return;
      inFlight.current = true;
      if (!quiet) {
        setSyncState("syncing");
        setSyncError(null);
      }

      try {
        const remote = await listCart(profileId);
        const remoteIds = new Set(remote.map((product) => String(product.id)));
        const local = itemsRef.current;
        const keepLocal = local.filter(
          (item) =>
            !remoteIds.has(item.id) &&
            (mode === "merge" || pending.current.has(item.id))
        );

        if (mode === "merge") {
          for (const item of keepLocal) {
            await addCartItem(profileId, Number(item.id)).catch(() => undefined);
          }
        }

        setItems([
          ...remote.map((product) => ({
            id: String(product.id),
            title: product.title,
            image: product.image || "",
            price: Number(product.price) || 0,
            city: product.city || "",
            quantity: 1,
          })),
          ...keepLocal,
        ]);
        setSyncState("synced");
        setSyncError(null);
        setLastSyncAt(Date.now());
      } catch (e) {
        const message = e instanceof Error ? e.message : "مش قادر أزامن العربة";
        // A background refresh that fails leaves the screen exactly as it was:
        // no banner, no emptied list.
        if (!quiet) {
          setSyncState(classify(message));
          setSyncError(message);
        }
      } finally {
        inFlight.current = false;
      }
    },
    [profileId]
  );

  useEffect(() => {
    if (!ready) return;
    void syncNow("merge", false);
  }, [ready, profileId, retryKey, syncNow]);

  // Coming back from the background: pull what changed elsewhere.
  useEffect(() => {
    if (!profileId) return undefined;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncNow("adopt", true);
    });
    return () => subscription.remove();
  }, [profileId, syncNow]);

  const add = useCallback(
    (item: Omit<CartItem, "quantity">) => {
      setItems((current) => {
        if (current.some((row) => row.id === item.id)) return current;
        return [...current, { ...item, quantity: 1 }];
      });
      if (!profileId) return;
      pending.current.add(item.id);
      void addCartItem(profileId, Number(item.id))
        .then(() => {
          pending.current.delete(item.id);
        })
        .catch((e) => {
          setSyncState(classify(e instanceof Error ? e.message : ""));
          setSyncError(e instanceof Error ? e.message : "مش قادر أزامن العربة");
        });
    },
    [profileId]
  );

  const remove = useCallback(
    (id: string) => {
      setItems((current) => current.filter((row) => row.id !== id));
      pending.current.delete(id);
      if (!profileId) return;
      void removeCartItem(profileId, Number(id)).catch((e) => {
        setSyncState(classify(e instanceof Error ? e.message : ""));
        setSyncError(e instanceof Error ? e.message : "مش قادر أزامن العربة");
      });
    },
    [profileId]
  );

  const clear = useCallback(() => {
    setItems([]);
    pending.current.clear();
    if (!profileId) return;
    void clearCartItems(profileId).catch((e) => {
      setSyncState(classify(e instanceof Error ? e.message : ""));
      setSyncError(e instanceof Error ? e.message : "مش قادر أزامن العربة");
    });
  }, [profileId]);

  const refresh = useCallback(() => {
    void syncNow("adopt", true);
  }, [syncNow]);

  const value = useMemo<CartValue>(
    () => ({
      items,
      count: items.length,
      total: items.reduce((sum, item) => sum + item.price, 0),
      ready,
      syncState,
      syncError,
      lastSyncAt,
      retrySync: () => setRetryKey((key) => key + 1),
      refresh,
      add,
      remove,
      clear,
      has: (id) => items.some((row) => row.id === String(id)),
    }),
    [items, ready, syncState, syncError, lastSyncAt, refresh, add, remove, clear]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}

export { CART_KEY };
