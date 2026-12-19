// The one place the app names an order's status and its kind of deal.
//
// The statuses themselves are the database's (supabase/orders-stage1-20261219.sql).
// The four money ones are listed so a later stage has words for them, even
// though nothing can reach them yet.
export const STATUS_TEXT = {
  created: "مفتوحة",
  agreed: "مستنية تأكيد",
  completed: "خلصت",
  cancelled: "ملغية",
  disputed: "نزاع مفتوح",
  paid: "مدفوعة",
  held: "الفلوس محتجزة",
  released: "اتصرف للبايع",
  refunded: "اترجعت",
};

export const DEAL_TEXT = {
  buy: "بيع",
  rent: "إيجار",
  swap: "استبدال",
};

export const statusLabel = (t, status) =>
  t(STATUS_TEXT[status] || "مفتوحة");

export const dealLabel = (t, deal) => t(DEAL_TEXT[deal] || "بيع");
