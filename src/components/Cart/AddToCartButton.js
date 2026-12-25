import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCartPlus, faCheck, faKey } from "@fortawesome/free-solid-svg-icons";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { addToCart } from "../../store/cartSlice";
import { useI18n } from "../../i18n";
import { formatUntil, isGone, isRentedOut } from "../Product/ListingState";

// One listing represents one unique item. Once it is in the cart, this button
// takes the user to the cart instead of adding a duplicate.
const AddToCartButton = ({ product, className = "", label, compact }) => {
  const { t, locale } = useI18n();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const authedUser = useSelector((state) => state.auth.user);
  const id = String(product?.productId ?? product?.id ?? "");
  const inCart = useSelector((state) =>
    state.cart.items.some((item) => String(item.id) === id)
  );

  const handleClick = (event) => {
    event.stopPropagation();
    event.preventDefault();
    if (!id) return;
    if (inCart) {
      navigate(authedUser ? "/cart" : "?auth=login");
      return;
    }
    dispatch(addToCart(product));
    // The cart is a page away, so the tap is confirmed on the spot. The line is
    // shown by the app's own small toast; nothing here draws anything.
    if (typeof window !== "undefined" && window.dispatchEvent) {
      window.dispatchEvent(
        new CustomEvent("chatbroker:toast", {
          detail: t("تمت الإضافة للعربة"),
        })
      );
    }
  };

  const text = label || (inCart ? t("موجود في العربة") : t("أضف إلى العربة"));

  // Sold or swapped: it is gone, so there is nothing to add. This is what
  // stopped a listing showing «متاح» and «أضف إلى العربة» together with a
  // «تمت الصفقة» button.
  const gone = isGone(product);
  if (gone) {
    const goneText = t("الحاجة دي اتباعت");
    return (
      <span
        title={goneText}
        className={
          compact
            ? `rounded-circle d-flex align-items-center justify-content-center ${className}`
            : `d-block text-center rounded-2 py-2 fw-semibold ${className}`
        }
        style={{
          color: "var(--ink-muted)",
          backgroundColor: "var(--surface-3)",
          width: compact ? "32px" : undefined,
          height: compact ? "32px" : undefined,
          cursor: "default",
        }}
      >
        {compact ? <FontAwesomeIcon icon={faCheck} /> : goneText}
      </span>
    );
  }

  // Out on rent: nothing goes in the cart until its date passes.
  const rented = isRentedOut(product);
  const until = rented ? formatUntil(product, locale) : "";
  const rentedText = until
    ? t("متأجر لحد {date}", { date: until })
    : t("متأجر");

  if (rented && compact) {
    return (
      <span
        title={rentedText}
        aria-label={rentedText}
        className={`rounded-circle d-flex align-items-center justify-content-center ${className}`}
        style={{
          color: "var(--ink-muted)",
          backgroundColor: "var(--surface-3)",
          width: "32px",
          height: "32px",
          cursor: "default",
        }}
      >
        <FontAwesomeIcon icon={faKey} />
      </span>
    );
  }

  if (rented) {
    return (
      <button
        type="button"
        disabled
        title={rentedText}
        className={`border-0 rounded-2 py-2 px-4 fw-semibold d-flex align-items-center justify-content-center gap-2 ${className}`}
        style={{ backgroundColor: "var(--surface-3)", color: "var(--ink-muted)", cursor: "default" }}
      >
        <FontAwesomeIcon icon={faKey} />
        {rentedText}
      </button>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        title={text}
        aria-label={text}
        className={`border-0 rounded-circle d-flex align-items-center justify-content-center ${className}`}
        style={{
          color: inCart ? "var(--ink-on-inverse)" : "var(--brand-ink)",
          backgroundColor: inCart ? "var(--main-color)" : "var(--gold-wash)",
          width: "32px",
          height: "32px",
        }}
      >
        <FontAwesomeIcon icon={inCart ? faCheck : faCartPlus} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`border-0 rounded-2 py-2 px-4 fw-semibold d-flex align-items-center justify-content-center gap-2 ${className}`}
      style={{
        backgroundColor: inCart ? "var(--gold-wash)" : "var(--main-color)",
        color: inCart ? "var(--brand-ink)" : "var(--ink-on-inverse)",
      }}
    >
      <FontAwesomeIcon icon={inCart ? faCheck : faCartPlus} />
      {text}
    </button>
  );
};

export default AddToCartButton;
