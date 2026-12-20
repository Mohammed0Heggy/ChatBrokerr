// The look of the admin area and the contact form, in one place.
//
// Same palette as the rest of the site (src/App.css :root): navy for anything
// that acts, gold for accents, #FFF1E1 for the warm panel, #EADFD2 for the
// hairline. Nothing here invents a new colour.

export const C = {
  navy: "var(--main-color)",
  gold: "var(--secondary-color)",
  cream: "#FFF1E1",
  line: "#EADFD2",
  ink: "#424750",
  soft: "#7a6a55",
  red: "#c62828",
  green: "#1b7f4b",
};

export const card = {
  border: `1px solid ${C.line}`,
  borderRadius: 16,
  background: "#fff",
  padding: "1rem",
};

export const panel = {
  border: `1px solid ${C.line}`,
  borderRadius: 18,
  background: "#fff",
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
  background: "#fffdfa",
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
    return { ...base, background: C.navy, color: "#fff" };
  }
  if (kind === "gold") {
    return { ...base, background: C.gold, color: "#fff" };
  }
  if (kind === "danger") {
    return { ...base, background: "#fff", color: C.red, border: "1px solid #f3c9c9" };
  }
  if (kind === "ghost") {
    return { ...base, background: "#fff", color: C.navy, border: `1px solid ${C.line}` };
  }
  return { ...base, background: C.cream, color: C.navy };
};

export const chip = (tone = "soft") => {
  const tones = {
    soft: { background: "#f5f0ea", color: C.soft },
    navy: { background: "#e7eef3", color: C.navy },
    gold: { background: C.cream, color: "#8a5b16" },
    green: { background: "#e6f4ec", color: C.green },
    red: { background: "#fdeaea", color: C.red },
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
  background: "#fff",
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
