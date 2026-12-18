import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ProductItem from "../components/Home/ProductItem";
import Spinner from "../UI/Spinner";
import SCategory from "./SingleCategory.module.css";
import { backend } from "../App";
import { useI18n } from "../i18n";

// Results for the header search. The term lives in the URL (?q=...), so the
// page survives a refresh and its link can be shared.
const Search = () => {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const term = (params.get("q") || "").trim();

  const [products, setProducts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [term]);

  useEffect(() => {
    if (!term) {
      setProducts([]);
      setLastPage(1);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    fetch(`${backend}/products?search=${encodeURIComponent(term)}&page=${page}`)
      .then((res) => {
        if (!res.ok) throw new Error("Network error");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const items = data.data || [];
        setProducts((prev) =>
          page === 1 || !prev ? items : [...prev, ...items]
        );
        setLastPage((data.meta && data.meta.last_page) || 1);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setProducts((prev) => (page === 1 || !prev ? [] : prev));
        setLastPage(1);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [term, page]);

  return (
    <>
      <p className={SCategory.title}>
        {term ? t("نتائج البحث عن: {term}", { term }) : t("البحث")}
      </p>
      <div className={SCategory.offersContainer}>
        {loading && (
          <Spinner color="var(--secondary-color)" className="mx-auto" />
        )}
        {!loading && !term && (
          <p>{t("اكتب اسم المنتج اللي بتدور عليه فوق.")}</p>
        )}
        {!loading && term && products && products.length === 0 && (
          <p>{t("مفيش نتايج للبحث ده، جرّب كلمة تانية.")}</p>
        )}
        {!loading &&
          products &&
          products.map((product) => (
            <div className={SCategory.card} key={product.productId}>
              <ProductItem product={product} />
            </div>
          ))}
        {!loading && page < lastPage && (
          <button
            onClick={() => setPage((prev) => prev + 1)}
            className="d-block mx-auto border bg-transparent rounded-2 px-3 py-2 fw-semibold"
            style={{ color: "var(--main-color)" }}
          >
            {t("عرض المزيد")}
          </button>
        )}
      </div>
    </>
  );
};

export default Search;
