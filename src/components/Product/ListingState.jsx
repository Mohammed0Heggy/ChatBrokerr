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

// The listing's state as it reads right now. A rental whose date has passed is
// simply offered again.
export const stateOf = (product) => {
  if (!product) return "active";
  const raw = String(
    product.state || product.listingState || product.listing_state || "active"
  ).toLowerCase();
  if (!STATES.includes(raw)) return "active";
  if (raw !== "rented") return raw;
  const until = product.rentUntil || product.rent_until;
  const end = until ? dayStart(`${String(until).slice(0, 10)}T12:00:00`) : null;
  if (end && end < todayStart()) return "active";
  return "rented";
};

export const isOwnerOf = (product, user) =>
  Boolean(product && user) &&
  product.user_id != null &&
  String(product.user_id) === String(user.id);

// «يرجع بعد ٣ أيام» for the last week, «متاح من ٢٥ ديسمبر» further out.
export const returnLabel = (product, t, locale) => {
  const until = product && (product.rentUntil || product.rent_until);
  if (!until) return "";
  const end = dayStart(`${String(until).slice(0, 10)}T12:00:00`);
  if (!end) return "";
  const days = Math.round((end - todayStart()) / 86400000);
  if (days <= 0) return "";
  if (days === 1) return t("يرجع بكره");
  if (days <= 7) return t("يرجع بعد {count} أيام", { count: days });
  const text = new Intl.DateTimeFormat(locale || "ar-EG", {
    day: "numeric",
    month: "long",
  }).format(end);
  return t("متاح من {date}", { date: text });
};

// The badge. Nothing at all while the listing is simply offered, so a card
// looks exactly as it did.
export const ListingStateBadge = ({ product, className = "", compact }) => {
  const { t, locale } = useI18n();
  const state = stateOf(product);
  if (state === "active") return null;

  const label =
    state === "sold" ? t("اتبيع") : state === "swapped" ? t("اتبدّل") : t("متأجر الآن");
  const icon = state === "rented" ? faKey : state === "swapped" ? faRepeat : faCheck;
  const back = state === "rented" ? returnLabel(product, t, locale) : "";

  return (
    <span
      className={`${classes.badge} ${
        state === "sold"
          ? classes.badgeSold
          : state === "swapped"
          ? classes.badgeSwapped
          : classes.badgeRented
      } ${compact ? classes.compact : ""} ${className}`}
      title={back || label}
    >
      <FontAwesomeIcon icon={icon} />
      <span className="fw-semibold">{label}</span>
      {back && <span className={classes.back}>{back}</span>}
    </span>
  );
};

// The owner's three outcomes, plus the way back. `onChanged` gets the updated
// listing so the page that owns it can redraw without a refetch.
export const ListingStateActions = ({ product, onChanged, compact }) => {
  const { t } = useI18n();
  const token = useSelector((state) => state.auth.token);
  const [dialog, setDialog] = useState(null); // 'sold' | 'swapped' | 'rented' | null
  const [days, setDays] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const state = stateOf(product);

  // A rental runs for the listing's own duration when it has one, so the field
  // is already filled with the answer he would give.
  const suggestedDays = useMemo(() => {
    const duration = Number(product && product.duration);
    if (Number.isFinite(duration) && duration > 0 && duration <= 365) {
      return String(duration);
    }
    return "7";
  }, [product]);

  const open = (which) => {
    setError("");
    setDays(suggestedDays);
    setDialog(which);
  };

  const send = useCallback(
    async (nextState, rentalDays) => {
      setSaving(true);
      setError("");
      try {
        const res = await fetch(`${backend}/products/${product.id}/state`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ state: nextState, days: rentalDays }),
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
          button(
            t("خلّيه متاح تاني"),
            faRotateLeft,
            () => send("active"),
            classes.btnNeutral
          )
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
          <h5 className="text-main mb-2">{t("كام يوم الإيجار؟")}</h5>
          <p className="text-secondary mb-3" style={{ fontSize: "0.85rem" }}>
            {t("الإعلان هيفضل ظاهر ومكتوب عليه «متأجر الآن» مع تاريخ رجوعه.")}
          </p>
          <label className="fw-semibold text-main mb-1" htmlFor="rent-days">
            {t("الأيام")}
          </label>
          <input
            id="rent-days"
            type="number"
            min="1"
            max="365"
            inputMode="numeric"
            className="d-block w-100 p-2 rounded-2 border mb-3"
            value={days}
            onChange={(event) => setDays(event.target.value)}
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
              onClick={() => send("rented", Math.max(1, Number(days) || 0))}
            >
              {saving ? t("بيتحفظ...") : t("ابدأ الإيجار")}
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
