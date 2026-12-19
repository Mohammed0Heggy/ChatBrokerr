import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCartPlus, faCheck } from "@fortawesome/free-solid-svg-icons";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { addToCart } from "../../store/cartSlice";
import { useI18n } from "../../i18n";

// One listing represents one unique item. Once it is in the cart, this button
// takes the user to the cart instead of adding a duplicate.
const AddToCartButton = ({ product, className = "", label, compact }) => {
  const { t } = useI18n();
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
  };

  const text = label || (inCart ? t("موجود في العربة") : t("أضف إلى العربة"));

  if (compact) {
    return (
      <button
        type="button"
        onClick={handleClick}
        title={text}
        aria-label={text}
        className={`border-0 rounded-circle d-flex align-items-center justify-content-center ${className}`}
        style={{
          color: inCart ? "white" : "var(--main-color)",
          backgroundColor: inCart ? "var(--main-color)" : "#FFF1E1",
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
        backgroundColor: inCart ? "#FFF1E1" : "var(--main-color)",
        color: inCart ? "var(--main-color)" : "white",
      }}
    >
      <FontAwesomeIcon icon={inCart ? faCheck : faCartPlus} />
      {text}
    </button>
  );
};

export default AddToCartButton;
