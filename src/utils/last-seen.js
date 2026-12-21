// «متصل الآن» / «آخر ظهور قبل ٥ دقايق» / «آخر ظهور امبارح» / a plain date.
//
// Only the admin sees these strings, and only about other people: the table
// behind them is admin-only in the database too
// (supabase/last-seen-20261221.sql).
//
// The wording follows the rest of the site: Egyptian Arabic with the numbers
// in the reader's locale, so ٥ reads as ٥ in Arabic and 5 in English.

// Someone counts as online for this long after their last beat. The heartbeat
// is once a minute, so one missed beat still shows them as around.
export const ONLINE_MS = 2.5 * 60 * 1000;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const startOfDay = (date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const isOnline = (value) => {
  const time = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(time)) return false;
  return Date.now() - time < ONLINE_MS;
};

// A relative sentence for one timestamp. `t` is the i18n translator, `locale`
// the one the page is showing (ar-EG or en-US).
export const lastSeenLabel = (value, t, locale = "ar-EG") => {
  const time = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(time)) return t("لسه مفيش آخر ظهور");

  const gap = Math.max(0, Date.now() - time);
  if (gap < ONLINE_MS) return t("متصل الآن");

  const n = (count) => Number(count).toLocaleString(locale);

  if (gap < HOUR) {
    const minutes = Math.max(1, Math.round(gap / MINUTE));
    if (minutes === 1) return t("آخر ظهور قبل دقيقة");
    if (minutes === 2) return t("آخر ظهور قبل دقيقتين");
    if (minutes <= 10) return t("آخر ظهور قبل {n} دقايق", { n: n(minutes) });
    return t("آخر ظهور قبل {n} دقيقة", { n: n(minutes) });
  }

  // «امبارح» is the calendar day, not "24 hours ago": at 1 am, 11 pm last
  // night is yesterday.
  const when = new Date(time);
  const days = Math.round((startOfDay(new Date()) - startOfDay(when)) / DAY);

  if (days <= 0) {
    const hours = Math.max(1, Math.round(gap / HOUR));
    if (hours === 1) return t("آخر ظهور قبل ساعة");
    if (hours === 2) return t("آخر ظهور قبل ساعتين");
    if (hours <= 10) return t("آخر ظهور قبل {n} ساعات", { n: n(hours) });
    return t("آخر ظهور قبل {n} ساعة", { n: n(hours) });
  }
  if (days === 1) return t("آخر ظهور امبارح");
  if (days <= 6) return t("آخر ظهور قبل {n} أيام", { n: n(days) });
  return t("آخر ظهور {date}", {
    date: when.toLocaleDateString(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }),
  });
};
