import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { backend } from '../App';

// Favourites are rows in the database now, so every call goes through fetch
// (the same transport the rest of the app uses) and the signed-in token rides
// along. The shapes stay what they were: a list of products, an id to delete.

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
  if (!res.ok) throw new Error(data.message || "حصل خطأ في المفضلة");
  return data;
};

export const fetchFavorites = createAsyncThunk(
  "favorites/fetchFavorites",
  async (_, { getState }) => {
    const authToken = getState().auth.token;
    try {
      const data = await request(`${backend}/favorites`, authToken);
      return data.data || [];
    } catch (error) {
      console.error("Error fetching favorites:", error.message);
      throw error;
    }
  }
);

export const addFavorite = createAsyncThunk(
  "favorites/addFavorite",
  async ({ authToken, product }) => {
    try {
      await request(`${backend}/favorites`, authToken, {
        method: "POST",
        body: JSON.stringify({ product_id: product.productId || product.id }),
      });
      return product;
    } catch (error) {
      console.error("Error adding favorite:", error.message);
      throw error;
    }
  }
);

export const deleteFavorite = createAsyncThunk(
  "favorites/deleteFavorite",
  async ({ authToken, favoriteId }) => {
    try {
      await request(`${backend}/favorites/${favoriteId}`, authToken, {
        method: "DELETE",
      });
      return favoriteId;
    } catch (error) {
      console.error("Error deleting favorite:", error.message);
      throw error;
    }
  }
);

const sameProduct = (a, b) =>
  String(a.productId ?? a.id) === String(b.productId ?? b.id);

const favoritesSlice = createSlice({
  name: 'favorites',
  initialState: {
    list: [],
    status: 'idle',
    error: null
  },
  reducers: {
    addToFavorites: (state, action) => {
      if (action.payload) state.list.push(action.payload);
    },
    removeFromFavorites: (state, action) => {
      state.list = state.list.filter((product) => product.id !== action.payload.id);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchFavorites.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchFavorites.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.list = (action.payload || []).filter(Boolean);
      })
      .addCase(fetchFavorites.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message;
      })
      .addCase(addFavorite.fulfilled, (state, action) => {
        state.status = 'succeeded';
        if (!state.list.find((product) => sameProduct(product, action.payload))) {
          state.list.push(action.payload);
        }
      })
      .addCase(addFavorite.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message;
      })
      .addCase(deleteFavorite.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(deleteFavorite.fulfilled, (state, action) => {
        state.status = 'succeeded';
        // The thunk returns the favourite id itself, not an object.
        state.list = state.list.filter(
          (product) => String(product.id) !== String(action.payload)
        );
      })
      .addCase(deleteFavorite.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message;
      });
  },
});

export const { addToFavorites, removeFromFavorites } = favoritesSlice.actions;
export default favoritesSlice.reducer;
