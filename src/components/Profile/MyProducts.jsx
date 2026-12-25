import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBoxOpen, faShieldHalved } from "@fortawesome/free-solid-svg-icons";
import { useSelector } from "react-redux";
import Spinner from "../../UI/Spinner";
import MyProductCard from "./MyProductCard";
import ProfileHeader from "./ProfileHeader";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import styles from "./MyProducts.module.css";

const MyProducts = ({ products, loading, error, setProfile }) => {
  const { t } = useI18n();
  const token = useSelector((state) => state.auth.token);
  // Where the seller stands against the listing cap. The numbers come from
  // public.my_verification(), the same rule that actually blocks the next
  // listing, so this line can never disagree with the verification page.
  // No answer (demo mode, or the call failed) simply means no line is shown.
  const [limit, setLimit] = useState(null);

  useEffect(() => {
    if (!token) return undefined;
    let alive = true;
    fetch(`${backend}/verification`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((state) => {
        if (alive && state && typeof state.cap === "number") setLimit(state);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [token]);

  const range = useMemo(() => Math.ceil(products?.length / 2) || 0, [products]);
  // The profile carries every listing its owner has, so this count is live:
  // deleting one here drops it straight away.
  const count = products?.length || 0;
  const cap = limit && typeof limit.cap === "number" ? limit.cap : null;
  const atCap = cap !== null && count >= cap;
  const pending = limit && limit.status === "pending";

  return (
    <div className="bg-light rounded-3 my-3 overflow-hidden">
      <ProfileHeader title={t("منتجاتي")} />
      {!loading && !error && cap !== null && (
        atCap ? (
          // At the cap the seller is one listing away from being blocked, so
          // this says why and offers the one thing that lifts it.
          <div
            className="mx-3 mx-lg-4 mt-3 p-3 rounded-3"
            style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
          >
            <p
              className="fw-semibold mb-2"
              style={{ color: "var(--brand-ink)", fontSize: "0.9rem" }}
            >
              {pending
                ? t("طلب التوثيق بتاعك تحت المراجعة، وأول ما يتوافق الحد يترفع.")
                : t("وصلت للحد: {cap} إعلانات. التوثيق بيرفع الحد وتقدر تنشر من غير عدد.", {
                    cap,
                  })}
            </p>
            <Link
              to="/profile/verification"
              className="d-inline-flex align-items-center gap-2 text-white text-decoration-none rounded-2 py-1 px-3 fw-semibold"
              style={{ backgroundColor: "var(--main-color)", fontSize: "0.85rem" }}
            >
              <FontAwesomeIcon icon={faShieldHalved} />
              {pending ? t("شوف حالة التوثيق") : t("اطلب توثيق حسابك")}
            </Link>
          </div>
        ) : count > 0 ? (
          // Below the cap one quiet line is enough; nothing to act on yet.
          <p
            className="text-sec fw-semibold text-end mx-4 mt-3 mb-0"
            style={{ fontSize: "0.85rem" }}
          >
            {t("عندك {count} من {cap} إعلانات.", { count, cap })}
          </p>
        ) : null
      )}
      {error ? (
        <p className="text-center text-danger">
          {t("خطأ في تحميل المنتجات!")}
        </p>
      ) : loading ? (
        <Spinner
          side={50}
          stroke={4}
          color="var(--secondary-color)"
          className="mx-auto my-3"
        />
      ) : !products?.length ? (
        // A new account lands here with nothing yet, so say it plainly and
        // offer the one thing left to do, the way favourites and the cart do.
        <div className="text-center my-5 py-5 px-3">
          <FontAwesomeIcon
            icon={faBoxOpen}
            style={{ fontSize: "2.5rem", color: "var(--gold-ink)" }}
          />
          <p className="fw-semibold mt-3 mb-1">
            {t("لسه مفيش إعلانات ليك.")}
          </p>
          <p className="text-sec fw-semibold" style={{ fontSize: "0.9rem" }}>
            {t("انشر أول إعلان وهيبان للناس في البحث.")}
          </p>
          <Link
            to="/new-product"
            className="d-inline-block mt-2 text-white text-decoration-none rounded-2 py-2 px-4 fw-semibold"
            style={{ backgroundColor: "var(--main-color)" }}
          >
            {t("أضف أول إعلان")}
          </Link>
        </div>
      ) : (
        <div className="d-flex gap-lg-5 mx-4 flex-lg-row flex-column my-2">
          {!!products.slice(0, range).length && (
            <div className={`flex-grow-1 ${styles.column}`}>
              {products.slice(0, range).map((prod) => (
                <MyProductCard
                  setProfile={setProfile}
                  key={prod.id}
                  product={prod}
                />
              ))}
            </div>
          )}
          {products.length > 1 && (
            <div
              className="d-none d-lg-block"
              style={{
                width: "1.5px",
                backgroundColor: "var(--surface-3)",
              }}
            ></div>
          )}
          {!!products.slice(range).length && (
            <div className={`flex-grow-1 ${styles.column}`}>
              {products.slice(range).map((prod) => (
                <MyProductCard
                  setProfile={setProfile}
                  key={prod.id}
                  product={prod}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MyProducts;
