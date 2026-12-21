import { useMemo } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBoxOpen } from "@fortawesome/free-solid-svg-icons";
import Spinner from "../../UI/Spinner";
import MyProductCard from "./MyProductCard";
import ProfileHeader from "./ProfileHeader";
import { useI18n } from "../../i18n";
import styles from "./MyProducts.module.css";

const MyProducts = ({ products, loading, error, setProfile }) => {
  const { t } = useI18n();
  console.log(products);
  console.log(loading);
  console.log(error);
  const range = useMemo(() => Math.ceil(products?.length / 2) || 0, [products]);

  return (
    <div className="bg-light rounded-3 my-3 overflow-hidden">
      <ProfileHeader title={t("منتجاتي")} />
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
            style={{ fontSize: "2.5rem", color: "var(--secondary-color)" }}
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
                backgroundColor: "#ddd",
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
