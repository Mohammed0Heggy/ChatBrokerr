// Formatting helpers. Prices are shown the way the website shows them
// (en-US grouping: 8,500,000) because that is the number a buyer scans first.
export const money = (value: unknown) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value ?? "");
  return number.toLocaleString("en-US", { maximumFractionDigits: 2 });
};

export type Deal = "buy" | "rent" | "swap";

export const DEAL_LABELS: Record<Deal, string> = {
  buy: "متاح للبيع",
  rent: "متاح للإيجار",
  swap: "متاح للاستبدال",
};

// A listing can be offered more than one way at once, stored as "buy,rent".
// Old rows hold a single value and an empty one still counts as for sale.
export const dealsOf = (deal: string | null | undefined): Deal[] => {
  const parts = String(deal || "")
    .split(",")
    .map((part) => part.trim().toLowerCase());
  const chosen = (["buy", "rent", "swap"] as Deal[]).filter((key) =>
    parts.includes(key)
  );
  return chosen.length ? chosen : ["buy"];
};

export const conditionLabel = (value: string | null | undefined) => {
  const key = String(value || "").toLowerCase();
  if (key === "new") return "جديد";
  if (key === "used") return "مستعمل";
  return "";
};

// Wording taken from the website's product page.
export const publishedLabel = (iso: string | null | undefined) => {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const days = Math.floor((Date.now() - then) / 86400000);
  if (days <= 0) return "نُشر النهاردة";
  if (days === 1) return "نُشر إمبارح";
  if (days < 30) return `نُشر قبل ${days} يوم`;
  const months = Math.round(days / 30);
  if (months === 1) return "نُشر قبل شهر";
  if (months < 12) return `نُشر قبل ${months} شهر`;
  const years = Math.floor(months / 12);
  return years === 1 ? "نُشر قبل سنة" : `نُشر قبل ${years} سنة`;
};

export const rateLabel = (rate: unknown) => {
  const number = Number(rate);
  return Number.isFinite(number) && number > 0 ? number.toFixed(1) : "";
};
