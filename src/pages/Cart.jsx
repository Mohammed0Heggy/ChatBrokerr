import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faTrashCan,
  faCartShopping,
  faCreditCard,
} from "@fortawesome/free-solid-svg-icons";
import { Link } from "react-router-dom";
import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  clearCart,
  removeFromCart,
} from "../store/cartSlice";
import { useCartLive } from "../store/cart-sync";
import { useI18n } from "../i18n";
import prefersReducedMotion from "../hooks/prefersReducedMotion";

// One line of the cart. Removing it fades and shrinks the row and closes its
// space first; the cart itself is only told once the row is gone, so the total
// settles after the movement instead of snapping in the middle of it.
const CartRow = ({ item, onRemove }) => {
  const { t } = useI18n();
  const [leaving, setLeaving] = useState(false);

  const remove = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(onRemove, prefersReducedMotion() ? 0 : 240);
  };

  return (
    <div className="cb-collapse" data-leaving={leaving ? "true" : "false"}>
      <div
        className={`d-flex gap-3 align-items-center p-3 rounded-3${
          leaving ? " cb-leaving" : ""
        }`}
        style={{ border: "1px solid var(--line-soft)", backgroundColor: "var(--surface-2)" }}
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
          <Link to={`/product/${item.id}`} className="text-decoration-none">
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
            onClick={remove}
            className="border-0 bg-transparent text-danger ms-2"
            title={t("احذف من العربة")}
          >
            <FontAwesomeIcon icon={faTrashCan} />
          </button>
        </div>
      </div>
    </div>
  );
};

// One line, in Arabic, that says which mode the cart is in and what the last
// sync did. It has to be readable on the page itself, without a console: a cart
// that silently stayed on this device is exactly the problem it exists to end.
const SYNC_ROWS = {
  mock: ["var(--danger)", "بيانات ديمو: مفيش REACT_APP_SUPABASE_URL في المشروع — العربة مش بتتزامن"],
  "signed-out": ["#8a6d3b", "مش مسجل دخول — العربة على الجهاز بس"],
  syncing: ["var(--ink-muted)", "بيتم التزامن مع حسابك..."],
  ok: ["#1f8a5b", "متزامنة مع حسابك"],
  "missing-sql": ["var(--danger)", "جدول cart_items مش موجود في سوبابيز — شغّل سكربت cart-shared"],
  error: ["var(--danger)", "المزامنة فشلت"],
  idle: ["var(--ink-muted)", "المزامنة لسه ما اشتغلتش"],
};

const CartSyncLine = () => {
  const sync = useSelector((state) => state.cart.sync);
  const [color, label] = SYNC_ROWS[sync.state] || SYNC_ROWS.idle;
  return (
    <div
      dir="rtl"
      className="rounded-3 px-3 py-2 mb-3"
      style={{ backgroundColor: "var(--surface-2)", border: `1px solid ${color}`, fontSize: "0.85rem" }}
    >
      <span className="fw-bold" style={{ color }}>
        حالة المزامنة: {label}
      </span>
      {sync.message ? (
        <span className="text-sec"> — {sync.message}</span>
      ) : null}
      {sync.at ? (
        <span className="text-sec">
          {" "}
          — آخر محاولة {new Date(sync.at).toLocaleTimeString("ar-EG")}
        </span>
      ) : null}
    </div>
  );
};

const Cart = () => {
  // The cart stays current while this page is open: a change made on the phone
  // shows up within ten seconds, without a reload and without the person having
  // to think about refreshing.
  useCartLive();
  const { t } = useI18n();
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cart.items);
  const total = items.reduce((sum, item) => sum + Number(item.price || 0), 0);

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

      <CartSyncLine />

      {items.length === 0 ? (
        <div className="text-center my-5 py-5">
          <FontAwesomeIcon
            icon={faCartShopping}
            style={{ fontSize: "3rem", color: "var(--gold-ink)" }}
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
              <CartRow
                key={item.id}
                item={item}
                onRemove={() => dispatch(removeFromCart(item.id))}
              />
            ))}
          </div>

          <div
            className="d-flex align-items-center justify-content-between mt-4 p-3 rounded-3"
            style={{ backgroundColor: "var(--gold-wash)" }}
          >
            <span className="fw-semibold">{t("الإجمالي")}</span>
            <span className="fw-bold text-main" style={{ fontSize: "1.1rem" }}>
              {total.toLocaleString("en-US")} {t("جنيه")}
            </span>
          </div>

          <Link
            to="/checkout"
            className="d-flex align-items-center justify-content-center gap-2 mt-3 text-white text-decoration-none rounded-2 py-2 px-4 fw-bold"
            style={{ backgroundColor: "var(--main-color)" }}
          >
            <FontAwesomeIcon icon={faCreditCard} />
            {t("إتمام الشراء")}
          </Link>
          <p
            className="text-sec fw-semibold text-center mt-2 mb-0"
            style={{ fontSize: "0.8rem" }}
          >
            {t("الدفع على صفحة باي موب. الكارت مش بيوصل للموقع.")}
          </p>
        </>
      )}
    </main>
  );
};

export default Cart;
