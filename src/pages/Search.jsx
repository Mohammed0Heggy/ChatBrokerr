import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faFilter,
  faMagnifyingGlass,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import ProductItem from "../components/Home/ProductItem";
import CardSkeleton from "../components/Skeleton/CardSkeleton";
import SCategory from "./SingleCategory.module.css";
import { backend } from "../App";
import { useI18n } from "../i18n";
import { GOVS } from "../utils/govs";
import { track } from "../lib/analytics";

// Results for the header search, plus the filters a classifieds site lives on.
// Every choice lives in the address bar (?q=&city=&min=&max=&condition=&deal=
// &sort=), so a filtered search survives a refresh and its link can be sent to
// someone else. The filtering itself happens inside public.search_products(),
// not in the browser, so paging and the typo-tolerant text search keep working.
const CONDITIONS = [
  { value: "", label: "الحالة" },
  { value: "new", label: "جديد" },
  { value: "used", label: "مستعمل" },
];

const DEALS = [
  { value: "", label: "نوع العرض" },
  { value: "buy", label: "بيع" },
  { value: "rent", label: "إيجار" },
  { value: "swap", label: "استبدال" },
];

const SORTS = [
  { value: "", label: "الترتيب: الأحدث" },
  { value: "cheap", label: "الأرخص الأول" },
  { value: "expensive", label: "الأغلى الأول" },
];

const FILTER_KEYS = ["city", "min", "max", "condition", "deal", "sort"];

const Search = () => {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const term = (params.get("q") || "").trim();

  const filters = useMemo(
    () => ({
      city: params.get("city") || "",
      min: params.get("min") || "",
      max: params.get("max") || "",
      condition: params.get("condition") || "",
      deal: params.get("deal") || "",
      sort: params.get("sort") || "",
    }),
    [params]
  );

  const activeCount = FILTER_KEYS.filter((key) => filters[key]).length;
  const [showFilters, setShowFilters] = useState(false);
  // The two price fields are typed into, so they only reach the URL when the
  // person is done with them.
  const [min, setMin] = useState(filters.min);
  const [max, setMax] = useState(filters.max);

  const [products, setProducts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);

  useEffect(() => {
    setMin(filters.min);
    setMax(filters.max);
  }, [filters.min, filters.max]);

  const query = params.toString();

  // كلمة البحث اللي الناس بتكتبها: كلمة واحدة، من غير أي حاجة عن اللي كتبها.
  useEffect(() => {
    if (term.length > 1) track("search", { path: "/search", term });
  }, [term]);

  useEffect(() => {
    setPage(1);
  }, [query]);

  const setFilter = (key, value) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });
  };

  const clearFilters = () => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      FILTER_KEYS.forEach((key) => next.delete(key));
      return next;
    });
  };

  useEffect(() => {
    if (!term && !activeCount) {
      setProducts([]);
      setLastPage(1);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    const search = new URLSearchParams();
    if (term) search.set("search", term);
    if (filters.city) search.set("city", filters.city);
    if (filters.min) search.set("min", filters.min);
    if (filters.max) search.set("max", filters.max);
    if (filters.condition) search.set("condition", filters.condition);
    if (filters.deal) search.set("deal", filters.deal);
    if (filters.sort) search.set("sort", filters.sort);
    search.set("page", String(page));

    fetch(`${backend}/products?${search.toString()}`)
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
  }, [term, query, page, activeCount, filters]);

  const selectClass =
    "form-select form-select-sm w-auto rounded-3 border-0 shadow-none";
  const selectStyle = {
    backgroundColor: "var(--gold-wash)",
    color: "var(--brand-ink)",
    fontWeight: 600,
    minWidth: 118,
  };

  const filterControls = (
    <div className="d-flex flex-wrap gap-2 align-items-center">
      <select
        aria-label={t("المحافظة")}
        className={selectClass}
        style={selectStyle}
        value={filters.city}
        onChange={(event) => setFilter("city", event.target.value)}
      >
        <option value="">{t("كل المحافظات")}</option>
        {GOVS.map((gov) => (
          <option key={gov} value={gov}>
            {gov}
          </option>
        ))}
      </select>

      <select
        aria-label={t("الحالة")}
        className={selectClass}
        style={selectStyle}
        value={filters.condition}
        onChange={(event) => setFilter("condition", event.target.value)}
      >
        {CONDITIONS.map((item) => (
          <option key={item.value} value={item.value}>
            {t(item.label)}
          </option>
        ))}
      </select>

      <select
        aria-label={t("نوع العرض")}
        className={selectClass}
        style={selectStyle}
        value={filters.deal}
        onChange={(event) => setFilter("deal", event.target.value)}
      >
        {DEALS.map((item) => (
          <option key={item.value} value={item.value}>
            {t(item.label)}
          </option>
        ))}
      </select>

      <select
        aria-label={t("الترتيب")}
        className={selectClass}
        style={selectStyle}
        value={filters.sort}
        onChange={(event) => setFilter("sort", event.target.value)}
      >
        {SORTS.map((item) => (
          <option key={item.value} value={item.value}>
            {t(item.label)}
          </option>
        ))}
      </select>

      <div
        className="d-flex align-items-center gap-1 rounded-3 px-2"
        style={{ backgroundColor: "var(--gold-wash)", height: 32 }}
      >
        <input
          type="number"
          inputMode="numeric"
          min="0"
          aria-label={t("من سعر")}
          placeholder={t("من")}
          value={min}
          onChange={(event) => setMin(event.target.value)}
          onBlur={() => setFilter("min", min)}
          onKeyDown={(event) => {
            if (event.key === "Enter") setFilter("min", min);
          }}
          className="border-0 bg-transparent shadow-none"
          style={{ width: 58, color: "var(--brand-ink)", fontWeight: 600 }}
        />
        <span style={{ color: "var(--ink-faint)" }}>—</span>
        <input
          type="number"
          inputMode="numeric"
          min="0"
          aria-label={t("إلى سعر")}
          placeholder={t("إلى")}
          value={max}
          onChange={(event) => setMax(event.target.value)}
          onBlur={() => setFilter("max", max)}
          onKeyDown={(event) => {
            if (event.key === "Enter") setFilter("max", max);
          }}
          className="border-0 bg-transparent shadow-none"
          style={{ width: 58, color: "var(--brand-ink)", fontWeight: 600 }}
        />
        <span style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>{t("جنيه")}</span>
      </div>

      {activeCount > 0 && (
        <button
          type="button"
          onClick={clearFilters}
          className="btn btn-sm border-0 d-flex align-items-center gap-1 rounded-pill"
          style={{ backgroundColor: "transparent", color: "var(--danger)", fontWeight: 600 }}
        >
          <FontAwesomeIcon icon={faXmark} />
          {t("امسح الفلاتر")}
        </button>
      )}
    </div>
  );

  const heading = term
    ? t("نتائج البحث عن: {term}", { term })
    : activeCount > 0
    ? t("إعلانات حسب الفلاتر")
    : t("البحث");

  const cards = (
    <>
      {/* Cards in the shape of the real ones, so the results do not appear
          out of an empty page. */}
      {loading &&
        [...Array(8).keys()].map((key) => (
          <div className={SCategory.card} key={`loading-${key}`}>
            <CardSkeleton delay={key % 4} style={{ width: "100%" }} />
          </div>
        ))}
      {!loading && !term && activeCount === 0 && (
        <p>{t("اكتب اسم المنتج اللي بتدور عليه فوق، أو اختار من الفلاتر.")}</p>
      )}
      {!loading &&
        (term || activeCount > 0) &&
        products &&
        products.length === 0 && (
          <div
            className="w-100 text-center py-4"
            style={{ maxWidth: 430, margin: "0 auto" }}
          >
            <div
              className="d-inline-flex align-items-center justify-content-center rounded-circle mb-2"
              style={{
                width: 58,
                height: 58,
                backgroundColor: "var(--gold-wash)",
                color: "var(--gold-ink)",
                fontSize: "1.3rem",
              }}
            >
              <FontAwesomeIcon icon={faMagnifyingGlass} />
            </div>
            <p className="fw-bold mb-2" style={{ color: "var(--brand-ink)" }}>
              {term
                ? t("مفيش حاجة اسمها «{term}» دلوقتي", { term })
                : t("مفيش نتايج بالفلاتر دي")}
            </p>
            <p className="mb-3" style={{ color: "var(--ink-muted)", fontSize: "0.9rem" }}>
              {t(
                "جرّب كلمة أوسع أو اكتب اسم الحاجة بطريقة تانية. ولو كنت حاطط فلاتر، شيل واحد أو اتنين، أو ابدأ من الأقسام."
              )}
            </p>
            <div className="d-flex flex-wrap gap-2 justify-content-center">
              {activeCount > 0 && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="btn border-0 rounded-pill text-white px-4 py-2 fw-semibold"
                  style={{ backgroundColor: "var(--secondary-color)" }}
                >
                  {t("امسح الفلاتر")}
                </button>
              )}
              <Link
                to="/"
                className="btn rounded-pill px-4 py-2 fw-semibold text-decoration-none"
                style={{
                  backgroundColor: "var(--gold-wash)",
                  color: "var(--brand-ink)",
                  border: "1px solid var(--line-soft)",
                }}
              >
                {t("تصفح الأقسام")}
              </Link>
            </div>
          </div>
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
          style={{ color: "var(--brand-ink)" }}
        >
          {t("عرض المزيد")}
        </button>
      )}
    </>
  );

  return (
    <main className="container my-3">
      <h1
        className="fw-bold mb-3"
        style={{ fontSize: "1.2rem", color: "var(--brand-ink)" }}
      >
        {heading}
      </h1>

      {/* On a phone the filters fold away behind one button, so the results are
          what the screen is for; from md up they are always in view. */}
      <div className="d-md-none mb-2">
        <button
          type="button"
          onClick={() => setShowFilters((prev) => !prev)}
          className="btn w-100 d-flex align-items-center justify-content-center gap-2 rounded-3 fw-semibold"
          style={{ backgroundColor: "var(--gold-wash)", color: "var(--brand-ink)" }}
        >
          <FontAwesomeIcon icon={faFilter} />
          {t("الفلاتر")}
          {activeCount > 0 && (
            <span
              className="rounded-circle text-white d-inline-flex align-items-center justify-content-center"
              style={{
                minWidth: 18,
                height: 18,
                fontSize: "0.7rem",
                backgroundColor: "var(--secondary-color)",
              }}
            >
              {activeCount}
            </span>
          )}
        </button>
        {showFilters && <div className="mt-2">{filterControls}</div>}
      </div>
      <div className="d-none d-md-block mb-3">{filterControls}</div>

      <div className="d-flex flex-wrap gap-3 justify-content-center">
        {cards}
      </div>
    </main>
  );
};

export default Search;
