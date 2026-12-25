// The look of the admin area and the contact form, in one place.
//
// Same palette as the rest of the site (src/App.css :root): navy for anything
// that acts, gold for accents, var(--gold-wash) for the warm panel, var(--line) for the
// hairline. Nothing here invents a new colour.

export const C = {
  navy: "var(--brand-ink)",
  gold: "var(--secondary-color)",
  cream: "var(--gold-wash)",
  line: "var(--line)",
  ink: "var(--ink)",
  soft: "var(--ink-muted)",
  red: "var(--danger)",
  green: "var(--success)",
};

export const card = {
  border: `1px solid ${C.line}`,
  borderRadius: 16,
  background: "var(--surface-2)",
  padding: "1rem",
};

export const panel = {
  border: `1px solid ${C.line}`,
  borderRadius: 18,
  background: "var(--surface-2)",
  overflow: "hidden",
};

export const head = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "0.75rem",
  flexWrap: "wrap",
  padding: "0.9rem 1rem",
  borderBottom: `1px solid ${C.line}`,
  background: "var(--surface-2)",
};

export const title = {
  margin: 0,
  fontWeight: 800,
  color: C.navy,
  fontSize: "1rem",
};

export const sub = {
  margin: 0,
  color: C.soft,
  fontSize: "0.82rem",
  lineHeight: 1.7,
};

export const row = {
  display: "flex",
  gap: "0.75rem",
  alignItems: "flex-start",
  flexWrap: "wrap",
};

export const btn = (kind = "primary", disabled = false) => {
  const base = {
    border: 0,
    borderRadius: 12,
    padding: "0.55rem 0.95rem",
    fontWeight: 700,
    fontSize: "0.85rem",
    display: "inline-flex",
    alignItems: "center",
    gap: "0.4rem",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.55 : 1,
    transition: "transform .12s ease, box-shadow .12s ease",
  };
  if (kind === "primary") {
    return { ...base, background: "var(--surface-inverse)", color: "var(--ink-on-inverse)" };
  }
  if (kind === "gold") {
    return { ...base, background: C.gold, color: "var(--ink-on-inverse)" };
  }
  if (kind === "danger") {
    return { ...base, background: "var(--surface-2)", color: C.red, border: "1px solid var(--danger-line)" };
  }
  if (kind === "ghost") {
    return { ...base, background: "var(--surface-2)", color: C.navy, border: `1px solid ${C.line}` };
  }
  return { ...base, background: C.cream, color: C.navy };
};

export const chip = (tone = "soft") => {
  const tones = {
    soft: { background: "var(--surface-2)", color: C.soft },
    navy: { background: "var(--surface-3)", color: C.navy },
    gold: { background: C.cream, color: "var(--gold-ink)" },
    green: { background: "var(--success-bg)", color: C.green },
    red: { background: "var(--danger-bg)", color: C.red },
  };
  return {
    ...(tones[tone] || tones.soft),
    borderRadius: 999,
    padding: "0.2rem 0.6rem",
    fontSize: "0.72rem",
    fontWeight: 700,
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    whiteSpace: "nowrap",
  };
};

export const field = {
  width: "100%",
  border: `1px solid ${C.line}`,
  borderRadius: 12,
  padding: "0.65rem 0.8rem",
  fontSize: "0.9rem",
  color: C.ink,
  background: "var(--surface-2)",
  outline: "none",
};

export const label = {
  display: "block",
  fontWeight: 700,
  fontSize: "0.8rem",
  color: C.navy,
  marginBottom: "0.35rem",
};

export const empty = {
  textAlign: "center",
  padding: "2.5rem 1rem",
  color: C.soft,
  fontWeight: 600,
};

export const avatar = (size = 40) => ({
  width: size,
  height: size,
  borderRadius: "50%",
  objectFit: "cover",
  background: C.cream,
  flex: "0 0 auto",
});

export const when = (value) => {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString("ar-EG", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (err) {
    return "";
  }
};

// A phone number as wa.me wants it: digits only, no plus, no spaces.
export const waNumber = (phone) => String(phone || "").replace(/[^\d]/g, "");
