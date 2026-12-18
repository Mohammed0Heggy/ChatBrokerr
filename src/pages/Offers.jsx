import { useEffect, useRef, useState } from "react";
import ProductItem from "../components/Home/ProductItem";
import Spinner from "../UI/Spinner";
import offers from "./Offers.module.css";
import { backend } from "../App";
import { useI18n } from "../i18n";

const Offers = () => {
  const { t } = useI18n();
  // Read through a ref so a language switch does not refetch and append the
  // page that is already shown.
  const tRef = useRef(t);
  tRef.current = t;
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch(`${backend}/products?discount=1&page=${page}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((data) => {
        if (cancelled) return;
        const items = data.data || [];
        setProducts((prev) => (page === 1 ? items : [...prev, ...items]));
        setLastPage((data.meta && data.meta.last_page) || 1);
      })
      .catch(() => {
        if (!cancelled) setError(tRef.current("مش قادر أجيب العروض دلوقتي."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page]);

  return (
    <>
      <p className={offers.title}>{t("العروض")}</p>
      {error && (
        <p className="text-danger fw-semibold text-center">{error}</p>
      )}
      <div className={offers.offersContainer}>
        {products.map((product) => (
          <div className={offers.card} key={product.productId ?? product.id}>
            <ProductItem product={product} />
          </div>
        ))}
      </div>
      {loading && (
        <Spinner
          side={40}
          color="var(--secondary-color)"
          className="mx-auto d-block my-4"
        />
      )}
      {!loading && page < lastPage && (
        <button
          onClick={() => setPage((current) => current + 1)}
          className="d-block mx-auto my-4 px-4 py-2 border-0 rounded-3 fw-semibold text-white"
          style={{ backgroundColor: "var(--main-color)" }}
        >
          {t("عرض المزيد")}
        </button>
      )}
    </>
  );
};

export default Offers;
