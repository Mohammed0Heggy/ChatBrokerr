import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCartPlus, faCheck } from "@fortawesome/free-solid-svg-icons";
import { useDispatch, useSelector } from "react-redux";
import { addToCart } from "../../store/cartSlice";
import { useI18n } from "../../i18n";

// One button for the product card and the product page. Clicking it again
// adds one more of the same product; the label says what will happen.
const AddToCartButton = ({ product, className = "", label, compact }) => {
  const { t } = useI18n();
  const dispatch = useDispatch();
  const id = String(product?.productId ?? product?.id ?? "");
  const quantity = useSelector(
    (state) =>
      state.cart.items.find((item) => String(item.id) === id)?.quantity || 0
  );

  const handleClick = (event) => {
    event.stopPropagation();
    event.preventDefault();
    if (!id) return;
    dispatch(addToCart(product));
  };

  const text =
    label ||
    (quantity
      ? t("في العربة ({count})", { count: quantity })
      : t("أضف إلى العربة"));

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        title={text}
        aria-label={text}
        className={`border-0 rounded-circle d-flex align-items-center justify-content-center ${className}`}
        style={{
          color: quantity ? "white" : "var(--main-color)",
          backgroundColor: quantity ? "var(--main-color)" : "#FFF1E1",
          width: "32px",
          height: "32px",
        }}
      >
        <FontAwesomeIcon icon={quantity ? faCheck : faCartPlus} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`border-0 rounded-2 py-2 px-4 fw-semibold d-flex align-items-center justify-content-center gap-2 ${className}`}
      style={{
        backgroundColor: quantity ? "#FFF1E1" : "var(--main-color)",
        color: quantity ? "var(--main-color)" : "white",
      }}
    >
      <FontAwesomeIcon icon={quantity ? faCheck : faCartPlus} />
      {text}
    </button>
  );
};

export default AddToCartButton;
