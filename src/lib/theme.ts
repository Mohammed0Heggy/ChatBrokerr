// The same palette the website uses (src/App.css :root in the web repo), so the
// app reads as the same product rather than a lookalike.
export const colors = {
  navy: "var(--surface-inverse)",
  navyDeep: "#052435",
  gold: "#cb955b",
  goldSoft: "#e8c9a3",
  pink: "#efdfce",
  cream: "var(--gold-wash)",
  card: "#ffffff",
  text: "#0d2b3e",
  muted: "var(--ink-muted)",
  line: "#e3d3c0",
  green: "#1f8a5b",
  danger: "var(--danger)",
};

export const radius = { sm: 10, md: 16, lg: 22 };

export const shadow = {
  shadowColor: "var(--surface-inverse)",
  shadowOpacity: 0.08,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
};
