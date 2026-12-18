import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faTrashCan,
  faMinus,
  faPlus,
  faCartShopping,
} from "@fortawesome/free-solid-svg-icons";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  clearCart,
  removeFromCart,
  setQuantity,
} from "../store/cartSlice";
import { useI18n } from "../i18n";

const Cart = () => {
  const { t } = useI18n();
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cart.items);
  const total = items.reduce(
    (sum, item) => sum + Number(item.price || 0) * (item.quantity || 1),
    0
  );

  return (
    <main className="container my-4">
      <div className="d-flex align-items-center justify-content-between mb-4">
        <h4 className="text-main mb-0">{t("عربة التسوق")}</h4>
        {items.length > 0 && (
          <button
            type="button"
            onClick={() => dispatch(clearCart())}
            className="border-0 bg-transparent text-danger fw-semibold"
          >
            <FontAwesomeIcon icon={faTrashCan} className="ms-1" />
            {t("امسح العربة")}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="text-center my-5 py-5">
          <FontAwesomeIcon
            icon={faCartShopping}
            style={{ fontSize: "3rem", color: "var(--secondary-color)" }}
          />
          <p className="fw-semibold mt-3 mb-1">{t("العربة فاضية.")}</p>
          <p className="text-sec fw-semibold" style={{ fontSize: "0.9rem" }}>
            {t("ضيف منتج من الرئيسية أو من صفحة المنتج.")}
          </p>
          <Link
            to="/"
            className="d-inline-block mt-2 text-white text-decoration-none rounded-2 py-2 px-4 fw-semibold"
            style={{ backgroundColor: "var(--main-color)" }}
          >
            {t("تصفح المنتجات")}
          </Link>
        </div>
      ) : (
        <>
          <div className="d-flex flex-column gap-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="d-flex gap-3 align-items-center p-3 rounded-3"
                style={{ border: "1px solid #EADFD2", backgroundColor: "white" }}
              >
                <Link to={`/product/${item.id}`} className="flex-shrink-0">
                  <img
                    src={item.image}
                    alt={item.title}
                    style={{
                      width: "80px",
                      height: "80px",
                      objectFit: "cover",
                      borderRadius: "12px",
                    }}
                  />
                </Link>
                <div className="flex-grow-1">
                  <Link
                    to={`/product/${item.id}`}
                    className="text-decoration-none"
                  >
                    <h6 className="text-main mb-1">{item.title}</h6>
                  </Link>
                  {item.city && (
                    <p
                      className="text-sec fw-semibold mb-1"
                      style={{ fontSize: "0.8rem" }}
                    >
                      {item.city}
                    </p>
                  )}
                  <p className="fw-semibold mb-0" style={{ fontSize: "0.95rem" }}>
                    {Number(item.price).toLocaleString("en-US")} {t("جنيه")}
                  </p>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      dispatch(
                        setQuantity({ id: item.id, quantity: item.quantity - 1 })
                      )
                    }
                    disabled={item.quantity <= 1}
                    className="border-0 rounded-circle d-flex align-items-center justify-content-center"
                    style={{
                      width: "30px",
                      height: "30px",
                      backgroundColor: "#FFF1E1",
                      color: "var(--main-color)",
                    }}
                  >
                    <FontAwesomeIcon icon={faMinus} style={{ fontSize: "0.7rem" }} />
                  </button>
                  <span className="fw-semibold" style={{ minWidth: "24px" }}>
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      dispatch(
                        setQuantity({ id: item.id, quantity: item.quantity + 1 })
                      )
                    }
                    className="border-0 rounded-circle d-flex align-items-center justify-content-center"
                    style={{
                      width: "30px",
                      height: "30px",
                      backgroundColor: "#FFF1E1",
                      color: "var(--main-color)",
                    }}
                  >
                    <FontAwesomeIcon icon={faPlus} style={{ fontSize: "0.7rem" }} />
                  </button>
                  <button
                    type="button"
                    onClick={() => dispatch(removeFromCart(item.id))}
                    className="border-0 bg-transparent text-danger ms-2"
                    title={t("احذف من العربة")}
                  >
                    <FontAwesomeIcon icon={faTrashCan} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div
            className="d-flex align-items-center justify-content-between mt-4 p-3 rounded-3"
            style={{ backgroundColor: "#FFF1E1" }}
          >
            <span className="fw-semibold">{t("الإجمالي")}</span>
            <span className="fw-bold text-main" style={{ fontSize: "1.1rem" }}>
              {total.toLocaleString("en-US")} {t("جنيه")}
            </span>
          </div>
        </>
      )}
    </main>
  );
};

export default Cart;
