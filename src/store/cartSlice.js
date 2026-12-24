import { createSlice } from "@reduxjs/toolkit";

// The cart lives in the browser, not the database: it is per device, it
// survives a refresh, and it works before signing in.
const STORAGE_KEY = "chatbroker-cart";

const persist = (items) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    // Private mode or a full quota: the cart still works for this session.
  }
};

const normalizeItems = (items) => {
  if (!Array.isArray(items)) return [];

  const seen = new Set();
  return items.reduce((normalized, item) => {
    if (!item || typeof item !== "object") return normalized;
    const id = String(item.id ?? item.productId ?? "");
    if (!id || seen.has(id)) return normalized;
    seen.add(id);
    normalized.push({ ...item, id, quantity: 1 });
    return normalized;
  }, []);
};

const load = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const list = JSON.parse(raw || "[]");
    const normalized = normalizeItems(list);
    if (Array.isArray(list) && JSON.stringify(list) !== JSON.stringify(normalized)) {
      persist(normalized);
    }
    return normalized;
  } catch (err) {
    return [];
  }
};

const idOf = (product) => String(product.productId ?? product.id ?? "");

const cartSlice = createSlice({
  name: "cart",
  initialState: {
    items: load(),
    // What the cart page prints: which mode the cart is in and what the last
    // sync did. Kept here so the page reads it without touching the network.
    sync: { state: "idle", message: "", at: null },
  },
  reducers: {
    addToCart: (state, action) => {
      const product = action.payload;
      const id = idOf(product || {});
      if (!id) return;
      const found = state.items.find((item) => String(item.id) === id);
      if (!found) {
        state.items.push({
          id,
          title: product.title || product.name || "",
          image: product.image || "",
          price: Number(product.amount ?? product.price ?? 0) || 0,
          city: product.city || "",
          duration: product.duration || 0,
          enum_durations: product.enum_durations || "",
          quantity: 1,
        });
      }
      persist(state.items);
    },
    removeFromCart: (state, action) => {
      const id = String(action.payload);
      state.items = state.items.filter((item) => String(item.id) !== id);
      persist(state.items);
    },
    clearCart: (state) => {
      state.items = [];
      persist(state.items);
    },
    // The cart is in the database now, so signing in on a second device brings
    // its items down. This replaces the list with what came back without
    // touching the server again.
    mergeCart: (state, action) => {
      state.items = normalizeItems(action.payload);
      persist(state.items);
    },
    setCartSync: (state, action) => {
      const { state: mode = "idle", message = "" } = action.payload || {};
      state.sync = { state: mode, message, at: Date.now() };
    },
  },
});

export const { addToCart, removeFromCart, clearCart, mergeCart, setCartSync } =
  cartSlice.actions;

export const selectCartItems = (state) => state.cart.items;
export const selectCartCount = (state) => state.cart.items.length;

export default cartSlice.reducer;
