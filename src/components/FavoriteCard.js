import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLocationDot } from "@fortawesome/free-solid-svg-icons";
import { faHeart } from "@fortawesome/free-solid-svg-icons";
import { memo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { dealsOf, showsDuration, unitLabel, arabicDigits } from "./Home/Badge";
import {
  addToFavorites,
  deleteFavorite,
  removeFromFavorites,
} from "../store/favoritesSlice";
import prefersReducedMotion from "../hooks/prefersReducedMotion";
import { useI18n } from "../i18n";
import useReveal from "../hooks/useReveal";

const DEAL_LABELS = {
  buy: "متاح للبيع",
  rent: "متاح للإيجار",
  swap: "متاح للاستبدال",
};

// Every style is inline on purpose: this card must look the same whatever else
// is in the project's CSS, and it has to survive a file that was not replaced.
const clamp = (lines) => ({
  display: "-webkit-box",
  WebkitLineClamp: lines,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
  overflowWrap: "anywhere",
  wordBreak: "break-word",
});

const FavoriteCard = ({ product }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const authToken = useSelector((state) => state.auth.token);
  const [removing, setRemoving] = useState(false);
  const [revealRef, revealClass] = useReveal();
  const [error, setError] = useState("");

  const deals = dealsOf(product);
  const isRent = showsDuration(product);
  const price = Number(product.amount ?? product.price ?? 0);

  // The card fades and shrinks and its space closes first, and only then does
  // the list lose it, so the rows under it slide up instead of jumping. With
  // reduced motion set, it goes straight away.
  const leaveThenRemove = () => {
    setRemoving(true);
    setError("");
    const wait = prefersReducedMotion() ? 0 : 240;
    window.setTimeout(() => {
      dispatch(removeFromFavorites(product));
      dispatch(deleteFavorite({ authToken, favoriteId: product.id }))
        .unwrap()
        .catch((err) => {
          // The save failed, so the card comes back rather than staying gone.
          dispatch(addToFavorites(product));
          setError(err.message || t("الحذف مش شغال"));
          setRemoving(false);
        });
    }, wait);
  };

  const handleRemove = (event) => {
    event.stopPropagation();
    if (removing) return;
    leaveThenRemove();
  };

  return (
    <div className="cb-collapse" data-leaving={removing ? "true" : "false"}>
    <article
      ref={revealRef}
      onClick={() => navigate(`/product/${product.productId ?? product.id}`)}
      className={`${revealClass}${removing ? " cb-leaving" : ""}`}
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: "12px",
        padding: "12px",
        border: "1px solid var(--line-soft)",
        borderRadius: "16px",
        backgroundColor: "var(--surface-2)",
        cursor: "pointer",
        boxSizing: "border-box",
        width: "100%",
        maxWidth: "100%",
      }}
    >
      <img
        src={product.image}
        alt={product.title}
        style={{
          width: "clamp(96px, 26vw, 150px)",
          height: "clamp(96px, 26vw, 150px)",
          borderRadius: "12px",
          objectFit: "cover",
          flexShrink: 0,
        }}
      />

      <div
        style={{
          flex: "1 1 220px",
          minWidth: 0,
          maxWidth: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: "8px",
          }}
        >
          <h6
            style={{
              ...clamp(2),
              margin: 0,
              fontSize: "1rem",
              fontWeight: 600,
              color: "var(--brand-ink)",
              minWidth: 0,
            }}
            dir="auto"
          >
            {product.title}
          </h6>
          <button
            type="button"
            onClick={handleRemove}
            title={t("إزالة من المفضلة")}
            style={{
              width: "32px",
              height: "32px",
              minWidth: "32px",
              border: 0,
              borderRadius: "50%",
              backgroundColor: "var(--gold-wash)",
              color: "#E0245E",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <FontAwesomeIcon icon={faHeart} />
          </button>
        </div>

        {product.desc && (
          <p
            style={{
              ...clamp(2),
              margin: "4px 0 6px",
              fontSize: "0.85rem",
              fontWeight: 600,
              color: "var(--address-color)",
            }}
            dir="auto"
          >
            {product.desc}
          </p>
        )}

        {product.city && (
          <p
            style={{
              margin: "0 0 6px",
              fontSize: "0.8rem",
              fontWeight: 600,
              color: "var(--address-color)",
            }}
          >
            <FontAwesomeIcon style={{ marginLeft: "4px" }} icon={faLocationDot} />
            <span dir="auto">{product.city}</span>
          </p>
        )}

        <div
          style={{
            marginTop: "auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <span
              style={{
                fontSize: "1rem",
                fontWeight: 700,
                color: "var(--brand-ink)",
              }}
            >
              {price.toLocaleString("en-US")} {t("جنيه")}
            </span>
            {isRent && (
              <span
                style={{
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: "var(--address-color)",
                }}
              >
                {t("لمدة {duration} {unit}", {
                  duration: arabicDigits(product.duration),
                  unit: t(unitLabel(product.enum_durations)),
                })}
              </span>
            )}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              flexWrap: "wrap",
            }}
          >
            {deals.map((deal) => (
              <span
                key={deal}
                style={{
                  display: "inline-block",
                  padding: "2px 10px",
                  borderRadius: "999px",
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  lineHeight: 1.6,
                  whiteSpace: "nowrap",
                  backgroundColor:
                    deal === "buy" ? "var(--main-color)" : "var(--gold-wash)",
                  color: deal === "buy" ? "var(--ink-on-inverse)" : "var(--brand-ink)",
                }}
              >
                {t(DEAL_LABELS[deal])}
              </span>
            ))}
          </div>
        </div>

        {error && (
          <p
            style={{
              margin: "6px 0 0",
              fontSize: "0.75rem",
              fontWeight: 600,
              color: "var(--danger)",
            }}
          >
            {error}
          </p>
        )}
      </div>
    </article>
    </div>
  );
};

export default memo(FavoriteCard);
