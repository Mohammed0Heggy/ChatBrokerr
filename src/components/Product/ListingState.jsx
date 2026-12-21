// What happened to a listing: sold, swapped, or rented until a date.
//
// `listing_state` is the column of record (supabase/listing-state-20261219.sql)
// and `rent_until` is the day the rental ends. A rental ends by itself: once
// that date is behind us the listing counts as offered again, with nothing
// having to run anywhere.
//
// The badge is what anybody opening the listing sees; the three buttons are
// the owner's, and they only render for the owner.
import { useCallback, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCalendarDay,
  faCheck,
  faKey,
  faRepeat,
  faRotateLeft,
} from "@fortawesome/free-solid-svg-icons";
import { useSelector } from "react-redux";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import Confirm from "../../UI/Confirm";
import Modal from "../../UI/Modal";
import classes from "./ListingState.module.css";

export const STATES = ["active", "sold", "swapped", "rented"];

const dayStart = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

const todayStart = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

// The day the rental ends, as a date (or null when the listing has none).
export const rentUntilDate = (product) => {
  const until = product && (product.rentUntil || product.rent_until);
  if (!until) return null;
  return dayStart(`${String(until).slice(0, 10)}T12:00:00`);
};

// «٢٥ ديسمبر», and the year too when it is not this one.
export const formatUntil = (product, locale) => {
  const end = rentUntilDate(product);
  if (!end) return "";
  const options = { day: "numeric", month: "long" };
  if (end.getFullYear() !== new Date().getFullYear()) options.year = "numeric";
  return new Intl.DateTimeFormat(locale || "ar-EG", options).format(end);
};

// The listing's state as it reads right now. A rental whose date has passed is
// simply offered again.
export const stateOf = (product) => {
  if (!product) return "active";
  const raw = String(
    product.state || product.listingState || product.listing_state || "active"
  ).toLowerCase();
  if (!STATES.includes(raw)) return "active";
  if (raw !== "rented") return raw;
  const end = rentUntilDate(product);
  if (end && end < todayStart()) return "active";
  return "rented";
};

// Out on rent today: the listing stays on the site, but there is nothing to
// deal on until its date passes.
export const isRentedOut = (product) => stateOf(product) === "rented";

// Sold or swapped: gone from the site, and there is nothing left to deal on.
export const isGone = (product) => {
  const state = stateOf(product);
  return state === "sold" || state === "swapped";
};

// <input type="date"> speaks YYYY-MM-DD and nothing else.
export const inputDate = (date) => {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}`;
};

export const isOwnerOf = (product, user) =>
  Boolean(product && user) &&
  product.user_id != null &&
  String(product.user_id) === String(user.id);

// The badge. Nothing at all while the listing is simply offered, so a card
// looks exactly as it did.
export const ListingStateBadge = ({ product, className = "", compact }) => {
  const { t, locale } = useI18n();
  const state = stateOf(product);
  if (state === "active") return null;

  const until = state === "rented" ? formatUntil(product, locale) : "";
  const label =
    state === "sold"
      ? t("اتبيع")
      : state === "swapped"
      ? t("اتبدّل")
      : until
      ? t("متأجر لحد {date}", { date: until })
      : t("متأجر");
  const icon = state === "rented" ? faKey : state === "swapped" ? faRepeat : faCheck;

  return (
    <span
      className={`${classes.badge} ${
        state === "sold"
          ? classes.badgeSold
          : state === "swapped"
          ? classes.badgeSwapped
          : classes.badgeRented
      } ${compact ? classes.compact : ""} ${className}`}
      title={label}
    >
      <FontAwesomeIcon icon={icon} />
      <span className="fw-semibold">{label}</span>
    </span>
  );
};

// The owner's three outcomes, plus the way back. `onChanged` gets the updated
// listing so the page that owns it can redraw without a refetch.
export const ListingStateActions = ({ product, onChanged, compact }) => {
  const { t } = useI18n();
  const token = useSelector((state) => state.auth.token);
  const [dialog, setDialog] = useState(null); // 'sold' | 'swapped' | 'rented' | null
  const [until, setUntil] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const state = stateOf(product);

  // The day the rental is suggested to end: the listing's own duration when it
  // has one, a week when it has none — or the date it already ends on, when
  // the owner is changing it.
  const suggestedUntil = useMemo(() => {
    const current = rentUntilDate(product);
    if (state === "rented" && current) return inputDate(current);
    const duration = Number(product && product.duration);
    const days =
      Number.isFinite(duration) && duration > 0 && duration <= 365
        ? Math.round(duration)
        : 7;
    const end = new Date();
    end.setDate(end.getDate() + days);
    return inputDate(end);
  }, [product, state]);

  const open = (which) => {
    setError("");
    setUntil(suggestedUntil);
    setDialog(which);
  };

  const send = useCallback(
    async (nextState, rentalUntil) => {
      if (nextState === "rented" && !(rentalUntil && rentalUntil > inputDate(new Date()))) {
        setError(t("اختار تاريخ بعد النهارده"));
        return;
      }
      setSaving(true);
      setError("");
      try {
        const res = await fetch(`${backend}/products/${product.id}/state`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ state: nextState, until: rentalUntil }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || t("حصل خطأ، جرّب تاني"));
        const saved = data.data || data.product || {};
        setDialog(null);
        if (onChanged) onChanged({ ...product, ...saved });
      } catch (err) {
        setError(err.message || t("حصل خطأ، جرّب تاني"));
      }
      setSaving(false);
    },
    [onChanged, product, t, token]
  );

  const close = () => {
    if (saving) return;
    setDialog(null);
    setError("");
  };

  const button = (label, icon, onClick, extra = "") => (
    <button
      type="button"
      className={`${classes.action} ${extra}`}
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onClick();
      }}
    >
      <FontAwesomeIcon icon={icon} className={classes.actionIcon} />
      <span>{label}</span>
    </button>
  );

  const finished = state === "sold" || state === "swapped";

  return (
    <>
      <div
        className={`${classes.actions} ${compact ? classes.actionsCompact : ""}`}
        onClick={(event) => event.stopPropagation()}
      >
        {finished || state === "rented" ? (
          <>
            {state === "rented" &&
              button(
                t("غيّر تاريخ الرجوع"),
                faCalendarDay,
                () => open("rented"),
                classes.btnRented
              )}
            {button(
              t("خلّيه متاح تاني"),
              faRotateLeft,
              () => send("active"),
              classes.btnNeutral
            )}
          </>
        ) : (
          <>
            {button(
              t("تم البيع"),
              faCheck,
              () => open("sold"),
              classes.btnSold
            )}
            {button(
              t("تم الاستبدال"),
              faRepeat,
              () => open("swapped"),
              classes.btnSwapped
            )}
            {button(
              t("تم الإيجار"),
              faKey,
              () => open("rented"),
              classes.btnRented
            )}
          </>
        )}
      </div>

      {dialog === "sold" && (
        <Confirm
          actionHandler={() => send("sold")}
          closureHandler={close}
          closing={false}
          loading={saving}
          title={t("أكّد إن الإعلان اتباع")}
          confirmLabel={t("تم البيع")}
        >
          {t("الإعلان ده خلص؟")}{" "}
          <span className="fw-semibold">({product.title})</span>
          <br />
          {t(
            "هيتشال من الموقع (الرئيسية والبحث والأقسام والعروض والمفضلة) لكن هيفضل هنا في منتجاتي وحالته معاه. مش هيتحذف حاجة."
          )}
          {error && <span className="d-block text-danger fw-semibold mt-2">{error}</span>}
        </Confirm>
      )}

      {dialog === "swapped" && (
        <Confirm
          actionHandler={() => send("swapped")}
          closureHandler={close}
          closing={false}
          loading={saving}
          title={t("أكّد إن الإعلان اتبدّل")}
          confirmLabel={t("تم الاستبدال")}
        >
          {t("الإعلان ده خلص؟")}{" "}
          <span className="fw-semibold">({product.title})</span>
          <br />
          {t(
            "هيتشال من الموقع (الرئيسية والبحث والأقسام والعروض والمفضلة) لكن هيفضل هنا في منتجاتي وحالته معاه. مش هيتحذف حاجة."
          )}
          {error && <span className="d-block text-danger fw-semibold mt-2">{error}</span>}
        </Confirm>
      )}

      {dialog === "rented" && (
        <Modal
          onClick={close}
          className={`${classes.rentBox} position-fixed top-50 start-50 bg-white p-3 rounded-2 shadow`}
          style={{ width: "380px", maxWidth: "calc(100% - 2rem)", transform: "translate(-50%, -50%)" }}
        >
          <h5 className="text-main mb-2">{t("لحد إمتى الإيجار؟")}</h5>
          <p className="text-secondary mb-3" style={{ fontSize: "0.85rem" }}>
            {t(
              "الإعلان هيفضل ظاهر ومكتوب عليه «متأجر لحد التاريخ» ده، ومايتعملش عليه صفقة لحد ما يعدّي."
            )}
          </p>
          <label className="fw-semibold text-main mb-1" htmlFor="rent-until">
            {t("تاريخ رجوع الإعلان")}
          </label>
          <input
            id="rent-until"
            type="date"
            className="d-block w-100 p-2 rounded-2 border mb-3"
            value={until}
            min={inputDate(new Date())}
            onChange={(event) => setUntil(event.target.value)}
          />
          {error && (
            <p className="text-danger fw-semibold mb-2">{error}</p>
          )}
          <div className="d-flex gap-2">
            <button
              type="button"
              className="border-0 rounded-2 py-2 px-4 fw-semibold text-white"
              style={{ backgroundColor: "var(--main-color)" }}
              disabled={saving}
              onClick={() => send("rented", until)}
            >
              {saving ? t("بيتحفظ...") : t("احفظ التاريخ")}
            </button>
            <button
              type="button"
              className="border-0 rounded-2 py-2 px-4 fw-semibold bg-white"
              onClick={close}
            >
              {t("إلغاء")}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
};
