// Light or dark, chosen the same way the phone or laptop chose it.
//
// The page opens in the device's setting. The toggle in the header sets a
// preference of its own, which this browser remembers and which wins over the
// device from then on. "system" means no preference: the device decides, and
// follows it live when the device switches at sunset.
const STORAGE_KEY = "chatBrokerTheme";

export const MODES = ["system", "light", "dark"];

export function storedMode() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return MODES.indexOf(value) !== -1 ? value : "system";
  } catch (err) {
    return "system";
  }
}

const media = () =>
  typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

export function resolvedTheme(mode = storedMode()) {
  if (mode === "light" || mode === "dark") return mode;
  const query = media();
  return query && query.matches ? "dark" : "light";
}

// Two attributes, because two systems read them: data-theme is ours (the CSS
// in theme.css), data-bs-theme is Bootstrap's own switch for its components.
export function applyTheme(mode = storedMode()) {
  const theme = resolvedTheme(mode);
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-bs-theme", theme);
  // Tells the browser to paint form controls, scrollbars and the address bar
  // to match, so a dark page does not get a white scrollbar.
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#071c29" : "var(--surface-inverse)");
  return theme;
}

const listeners = new Set();

export function subscribeMode(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const announce = (mode) => listeners.forEach((listener) => listener(mode));

export function setMode(mode) {
  const next = MODES.indexOf(mode) !== -1 ? mode : "system";
  try {
    if (next === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, next);
  } catch (err) {
    /* a browser with storage off still gets the colour for this visit */
  }
  applyTheme(next);
  announce(next);
}

// The button on its own: whatever is on screen now, show the other one.
export function toggleMode() {
  setMode(resolvedTheme() === "dark" ? "light" : "dark");
}

// While the choice is "system", a device that switches at sunset switches the
// page with it.
export function watchSystem() {
  const query = media();
  if (!query) return () => {};
  const onChange = () => {
    if (storedMode() !== "system") return;
    applyTheme("system");
    announce("system");
  };
  if (query.addEventListener) query.addEventListener("change", onChange);
  else query.addListener(onChange);
  return () => {
    if (query.removeEventListener) query.removeEventListener("change", onChange);
    else query.removeListener(onChange);
  };
}
