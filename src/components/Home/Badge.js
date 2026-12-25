import classes from "./Badge.module.css";
import { faKey, faRepeat, faTag } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo } from "react";
import { useI18n } from "../../i18n";

// The three ways a listing is offered. `swap` and `rent` use the light badge,
// `buy` keeps the filled one it always had.
const LABELS = {
  buy: { text: "متاح للبيع", icon: faTag },
  rent: { text: "متاح للإيجار", icon: faKey },
  swap: { text: "متاح للاستبدال", icon: faRepeat },
};

export const DEALS = ["buy", "rent", "swap"];

// A rental's unit is stored as hour/day/week/month/year and used to be printed
// as it is: «لمدة 1 week» in the middle of an Arabic sentence. This turns it
// into the Arabic word, and the number into Arabic digits.
const UNITS = {
  hour: "ساعة",
  day: "يوم",
  week: "أسبوع",
  month: "شهر",
  year: "سنة",
};

export const unitLabel = (unit) => {
  const key = String(unit || "").trim().toLowerCase();
  return UNITS[key] || String(unit || "");
};

// 8500000 reads as 8,500,000. Prices are the one number a buyer scans first.
export const money = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value ?? "");
  return number.toLocaleString("en-US", { maximumFractionDigits: 2 });
};

export const arabicDigits = (value) =>
  String(value ?? "").replace(/[0-9]/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]);

// A product can be offered more than one way at once, so the column holds a
// comma separated list ("buy,rent"). Old rows hold a single value, and an
// empty one still counts as for sale, exactly as before.
export const dealsOf = (product) => {
  const raw = (product && (product.deals || product.deal)) || "";
  const parts = (Array.isArray(raw) ? raw : String(raw).split(",")).map((part) =>
    String(part).trim().toLowerCase()
  );
  const chosen = DEALS.filter((deal) => parts.includes(deal));
  return chosen.length ? chosen : ["buy"];
};

// A duration belongs to a rental only. It shows when the listing is offered
// for rent and carries a real number of days, so a sale or a swap never shows
// «لمدة 0», and a rental never shows a zero either.
export const showsDuration = (product) =>
  dealsOf(product).includes("rent") && Number(product && product.duration) > 0;

const Badge = (props) => {
  const { t } = useI18n();
  const deal =
    props.deal || (props.rent ? "rent" : props.swap ? "swap" : "buy");
  const light = deal !== "buy";
  const label = LABELS[deal] || LABELS.buy;

  return (
    <div
      style={{
        color: light ? "var(--brand-ink)" : "var(--ink-on-inverse)",
        backgroundColor: light ? "var(--gold-wash)" : "var(--main-color)",
        paddingRight: light ? "6px" : "18px",
      }}
      className={`${classes.badge} ${light ? "z-1" : ""} ${
        props.className
      } position-relative text-nowrap pb-1 ps-1 mt-2 d-flex align-items-center gap-1`}
    >
      <span
        style={{
          borderRightColor: light ? "var(--gold-wash)" : "var(--main-color)",
        }}
        className={`position-absolute end-100 w-0 h-0 ${classes.arrow}`}
      ></span>
      <FontAwesomeIcon icon={label.icon} />
      <span className="fw-semibold">{t(label.text)}</span>
    </div>
  );
};

export default memo(Badge);
