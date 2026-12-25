import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { faSearch } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import searchStyles from "./SearchBox.module.css";

// The header search: as you type, products that match come down under the box.
// Enter still goes to the full results page.
const SearchBox = ({ className }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const box = useRef(null);

  useEffect(() => {
    const text = term.trim();
    if (text.length < 2) {
      setItems([]);
      setOpen(false);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    // One request per pause, not one per letter.
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${backend}/products?search=${encodeURIComponent(text)}&limit=6`
        );
        const data = await res.json();
        if (!alive) return;
        setItems(data.data || []);
        setHighlight(-1);
        setOpen(true);
      } catch (err) {
        if (alive) setItems([]);
      }
      if (alive) setLoading(false);
    }, 220);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [term]);

  useEffect(() => {
    // Leaving the search clears it: the box always starts empty next time.
    const onDocumentClick = (event) => {
      if (box.current && !box.current.contains(event.target)) {
        setOpen(false);
        setTerm("");
        setItems([]);
        setHighlight(-1);
      }
    };
    document.addEventListener("mousedown", onDocumentClick);
    return () => document.removeEventListener("mousedown", onDocumentClick);
  }, []);

  const goToResults = () => {
    const text = term.trim();
    if (!text) return;
    setOpen(false);
    setTerm("");
    setItems([]);
    navigate(`/search?q=${encodeURIComponent(text)}`);
  };

  const goToProduct = (product) => {
    setOpen(false);
    setTerm("");
    navigate(`/product/${product.productId || product.id}`);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open || items.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((prev) => (prev + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((prev) => (prev <= 0 ? items.length - 1 : prev - 1));
    } else if (event.key === "Enter" && highlight >= 0) {
      event.preventDefault();
      goToProduct(items[highlight]);
    }
  };

  const showDropdown = open && term.trim().length >= 2;

  return (
    <div className="position-relative flex-grow-1" ref={box}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          goToResults();
        }}
        className={`d-flex border rounded-2 overflow-hidden ${className}`}
      >
        <button
          type="submit"
          className="px-2 py-1 border-0 bg-transparent text-black-50"
        >
          <FontAwesomeIcon icon={faSearch} />
        </button>
        <input
          type="text"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (items.length) setOpen(true);
          }}
          className="flex-grow-1 border-0 p-2"
          placeholder={t("إنت بتدور على إيه؟")}
        />
      </form>

      {showDropdown && (
        <div
          className={`position-absolute start-0 end-0 bg-white shadow rounded-2 mt-1 overflow-hidden ${searchStyles.dropdown}`}
          style={{ top: "100%", zIndex: 1050 }}
        >
          {loading && items.length === 0 ? (
            <div className="py-3">
              <Spinner
                side={26}
                color="var(--secondary-color)"
                className="mx-auto"
              />
            </div>
          ) : items.length === 0 ? (
            <p
              className="text-sec fw-semibold text-center mb-0 py-3"
              style={{ fontSize: "0.85rem" }}
            >
              {t("مفيش منتجات بالاسم ده.")}
            </p>
          ) : (
            <>
              {items.map((product, index) => (
                <div
                  key={product.productId || product.id}
                  onMouseDown={() => goToProduct(product)}
                  onMouseEnter={() => setHighlight(index)}
                  className={`d-flex gap-2 align-items-center px-2 py-2 cursor-pointer transition-main ${
                    highlight === index ? "bg-light" : ""
                  }`}
                >
                  <img
                    src={product.image}
                    alt=""
                    style={{
                      width: "40px",
                      height: "40px",
                      objectFit: "cover",
                      borderRadius: "8px",
                    }}
                  />
                  <div className="flex-grow-1 overflow-hidden">
                    <p
                      className="mb-0 text-truncate fw-semibold"
                      style={{ fontSize: "0.9rem" }}
                    >
                      {product.title}
                    </p>
                    <p
                      className="mb-0 text-sec fw-semibold"
                      style={{ fontSize: "0.75rem" }}
                    >
                      {Number(product.amount || 0).toLocaleString("en-US")}{" "}
                      {t("جنيه")}
                      {product.city ? ` — ${product.city}` : ""}
                    </p>
                  </div>
                </div>
              ))}
              <div
                onMouseDown={goToResults}
                className="text-center text-main fw-semibold py-2 cursor-pointer border-top"
                style={{ fontSize: "0.85rem" }}
              >
                {t("كل النتايج")}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchBox;
