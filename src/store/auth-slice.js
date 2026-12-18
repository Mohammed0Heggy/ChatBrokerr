import { createSlice } from "@reduxjs/toolkit";

// Keep the signed-in user in localStorage so a page refresh does not log
// them out. The Supabase session itself (tokens) lives next to it, under
// "chatBrokerSession", in src/supabase/client.js.
const savedAuth = (() => {
  try {
    return JSON.parse(localStorage.getItem("chatBrokerAuth")) || {};
  } catch {
    return {};
  }
})();

const persist = (state) => {
  localStorage.setItem(
    "chatBrokerAuth",
    JSON.stringify({ user: state.user, token: state.token })
  );
};

const initialState = {
  user: savedAuth.user || null,
  token: savedAuth.token || null,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    authenticateUser(state, action) {
      state.user = action.payload.user;
      state.token = action.payload.token;
      persist(state);
    },
    updateUserData(state, action) {
      state.user = { ...state.user, ...action.payload };
      persist(state);
    },
    logout(state) {
      state.user = null;
      state.token = null;
      localStorage.removeItem("chatBrokerAuth");
      localStorage.removeItem("chatBrokerSession");
    },
  },
});

export const { authenticateUser, updateUserData, logout } = authSlice.actions;
export default authSlice.reducer;
