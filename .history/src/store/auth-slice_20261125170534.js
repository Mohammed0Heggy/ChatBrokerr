import { createSlice } from "@reduxjs/toolkit";

// Demo mode: keep the logged-in user in localStorage so a page refresh
// does not log them out. The real backend used to hold the session.
const savedAuth = (() => {
  try {
    return JSON.parse(localStorage.getItem("chatBrokerAuth")) || {};
  } catch {
    return {};
  }
})();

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
      localStorage.setItem(
        "chatBrokerAuth",
        JSON.stringify({ user: state.user, token: state.token })
      );
    },
    logout(state) {
      state.user = null;
      state.token = null;
      localStorage.removeItem("chatBrokerAuth");
    },
  },
});

export const { authenticateUser } = authSlice.actions;
export default authSlice.reducer;
