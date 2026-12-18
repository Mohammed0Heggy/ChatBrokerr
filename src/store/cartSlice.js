import { createSlice } from "@reduxjs/toolkit";

// The cart lives in the browser, not the database: it is per device, it
// survives a refresh, and it works before signing in.
const STORAGE_KEY = "chatbroker-cart";

const load = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const list = JSON.parse(raw || "[]");
    return Array.isArray(list) ? list.filter(Boolean) : [];
  } catch (err) {
    return [];
  }
};

const persist = (items) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    // Private mode or a full quota: the cart still works for this session.
  }
};

const idOf = (product) => String(product.productId ?? product.id ?? "");

const cartSlice = createSlice({
  name: "cart",
  initialState: { items: load() },
  reducers: {
    addToCart: (state, action) => {
      const product = action.payload;
      const id = idOf(product || {});
      if (!id) return;
      const found = state.items.find((item) => String(item.id) === id);
      if (found) {
        found.quantity += 1;
      } else {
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
    setQuantity: (state, action) => {
      const { id, quantity } = action.payload || {};
      const found = state.items.find((item) => String(item.id) === String(id));
      if (!found) return;
      const next = Math.max(1, Math.min(99, Number(quantity) || 1));
      found.quantity = next;
      persist(state.items);
    },
    clearCart: (state) => {
      state.items = [];
      persist(state.items);
    },
  },
});

export const { addToCart, removeFromCart, setQuantity, clearCart } =
  cartSlice.actions;

export const selectCartItems = (state) => state.cart.items;
export const selectCartCount = (state) =>
  state.cart.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

export default cartSlice.reducer;
