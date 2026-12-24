// The connection to the same Supabase project the website already runs on.
//
// The two values below are the project's public URL and publishable key, the
// same ones in the website's .env and in Vercel: they are meant to be public,
// and what a person may read or write is decided by Supabase's row level
// security, not by hiding the key.
//
// The signed-in session is kept in the phone's secure store (src/lib/storage),
// so closing the app does not sign anyone out.
import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { secureStorage } from "./storage";

const FALLBACK_URL = "https://catsaronwjanjgfibdti.supabase.co";
const FALLBACK_KEY = "sb_publishable_6hd6LFGQNHLGqhO718CKJA_y3Zllo01";

export const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || FALLBACK_URL;
export const supabaseKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || FALLBACK_KEY;

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: secureStorage,
    storageKey: "chatbroker-mobile-session",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// A token is refreshed while the app is open and paused while it is in the
// background, which is what Supabase recommends for React Native.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
