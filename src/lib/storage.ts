// Where the signed-in session and the cart live on the phone.
//
// The session is a secret (a refresh token that keeps someone signed in), so it
// goes in the phone's secure store, never in plain storage. Android's secure
// store refuses a value over about 2 KB and a Supabase session is bigger than
// that, so it is written in numbered parts and stitched back together.
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const CHUNK = 1600;
const isWeb = Platform.OS === "web";

const partKey = (key: string, index: number) => `${key}.part${index}`;
const countKey = (key: string) => `${key}.parts`;

// Only my own rendering checks run on web; a phone always takes the secure path.
const webStore = {
  get(key: string) {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Private mode: the session simply does not survive a reload.
    }
  },
  remove(key: string) {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Nothing to do.
    }
  },
};

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (isWeb) return webStore.get(key);
    try {
      const parts = Number(await SecureStore.getItemAsync(countKey(key)));
      if (!parts || !Number.isFinite(parts)) return null;
      const pieces: string[] = [];
      for (let index = 0; index < parts; index += 1) {
        const piece = await SecureStore.getItemAsync(partKey(key, index));
        if (piece === null) return null;
        pieces.push(piece);
      }
      return pieces.join("");
    } catch {
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    if (isWeb) {
      webStore.set(key, value);
      return;
    }
    const pieces: string[] = [];
    for (let index = 0; index < value.length; index += CHUNK) {
      pieces.push(value.slice(index, index + CHUNK));
    }
    for (let index = 0; index < pieces.length; index += 1) {
      await SecureStore.setItemAsync(partKey(key, index), pieces[index]);
    }
    await SecureStore.setItemAsync(countKey(key), String(pieces.length));
  },

  async removeItem(key: string): Promise<void> {
    if (isWeb) {
      webStore.remove(key);
      return;
    }
    try {
      const parts = Number(await SecureStore.getItemAsync(countKey(key)));
      if (Number.isFinite(parts) && parts > 0) {
        for (let index = 0; index < parts; index += 1) {
          await SecureStore.deleteItemAsync(partKey(key, index));
        }
      }
      await SecureStore.deleteItemAsync(countKey(key));
    } catch {
      // Already gone.
    }
  },
};

// The cart is not a secret: it is the same per-device cart the website keeps in
// the browser, so plain device storage is enough.
export const CART_KEY = "chatbroker-cart";

export const readCart = async (): Promise<unknown[]> => {
  try {
    const raw = await AsyncStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const writeCart = async (items: unknown[]) => {
  try {
    await AsyncStorage.setItem(CART_KEY, JSON.stringify(items));
  } catch {
    // Storage full or unavailable: the cart still works for this session.
  }
};
