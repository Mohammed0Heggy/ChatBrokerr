import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classes from "./ProductItem.module.css";
import {
  faLocationDot,
  faStar,
  faTag,
} from "@fortawesome/free-solid-svg-icons";
import { memo, useState } from "react";
import { faHeart } from "@fortawesome/free-regular-svg-icons";
import { faHeart as heart } from "@fortawesome/free-solid-svg-icons";
import { useNavigate } from "react-router-dom";
import Badge, { dealsOf, showsDuration, unitLabel, arabicDigits, money } from "./Badge";
import { ListingStateBadge } from "../Product/ListingState";
import AddToCartButton from "../Cart/AddToCartButton";
import { useDispatch, useSelector } from "react-redux";
import {
  addFavorite,
  deleteFavorite,
  removeFromFavorites,
} from "../../store/favoritesSlice";
import { useI18n } from "../../i18n";
import VerifiedBadge from "../VerifiedBadge";
import useReveal from "../../hooks/useReveal";

// fixedWidth is for a card in a row that scrolls sideways: min-width alone
// does not stop the card growing, because the photo inside sets its width
// and the flex row then stretches it. Rows that lay the cards out as a grid
// (منتجات قد تعجبك) still fill their column, so this stays opt-in.
// A card holds two kinds of text: ours, which follows the page, and the
// seller's, which is whatever they typed. The seller's lines carry dir="auto"
// so an Arabic title reads right-to-left inside a left-to-right English page,
// and an English title in the Arabic page does the same in reverse.
// onOpen is for a card that lives inside something which has to get out of the
// way when the listing opens: the assistant's panel closes itself there.
const ProductItem = ({ minWidth, product, fixedWidth = false, onOpen }) => {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const favoritesList = useSelector((state) => state.favorites.list);
  const authToken = useSelector((state) => state.auth.token);
  const authedUser = useSelector((state) => state.auth.user);
  const [favoriteError, setFavoriteError] = useState("");
  // The card fades in when it scrolls into view, and the heart gives one short
  // pulse when it is tapped, so the tap is visibly answered even before the
  // request comes back.
  const [revealRef, revealClass] = useReveal();
  const [pulsing, setPulsing] = useState(false);
  // The card can be rendered before a product arrives, so this runs before the
  // default below and must survive an undefined product or a bad list entry.
  const isFavorite = favoritesList.some(
    (singleProduct) =>
      singleProduct &&
      String(singleProduct.productId ?? singleProduct.id) ===
        String(product?.productId ?? product?.id)
  );

  if (!product)
    product = {
      total_rate: 4.7,
      image: require("../../assets/prod3.png"),
      title: "طقم حلل جرانيت 10 قطع",
      desc: "طقم حلل جرانيت ألوان مميزة، توزيع حرارة ممتاز وسهل التنظيف.",
      city: "الدقهلية/طلخا",
      amount: 2200,
      duration: 0,
      enum_durations: "",
    };

  const pulseHeart = () => {
    setPulsing(false);
    window.requestAnimationFrame(() => setPulsing(true));
    window.setTimeout(() => setPulsing(false), 460);
  };

  const handleToggleFavorites = () => {
    // Favourites live in the database, so they need an account. The user in
    // the store is what decides it: a token can be stale after a session ends.
    if (!authedUser) {
      navigate("?auth=login");
      return;
    }
    // A failed save is shown on the card instead of failing silently.
    setFavoriteError("");
    if (isFavorite) {
      dispatch(removeFromFavorites(product));
      dispatch(deleteFavorite({ authToken, favoriteId: product.id }))
        .unwrap()
        .catch((err) =>
          setFavoriteError(err.message || t("المفضلة مش شغالة"))
        );
    } else {
      dispatch(addFavorite({ authToken, product }))
        .unwrap()
        .catch((err) =>
          setFavoriteError(err.message || t("المفضلة مش شغالة"))
        );
    }
  };

  return (
    <div
      ref={revealRef}
      style={
        fixedWidth
          ? { minWidth, maxWidth: minWidth, flex: "0 0 auto" }
          : { minWidth }
      }
      onClick={() => {
        if (onOpen) onOpen();
        navigate(`/product/${product.productId || product.id}`);
      }}
      className={`${classes.product} ${revealClass} d-flex flex-column rounded-3`}
    >
      <div className={`position-relative overflow-hidden ${classes.head}`}>
        <div className="position-absolute p-2 z-1 w-100 d-flex justify-content-between align-items-center">
          <div className={`${classes.rate} text-white rounded-pill ps-2 pe-1`}>
            {Number(product.total_rate) > 0 && Number(product.reviewsCount) > 0 ? (
              <>
                <span className={`${classes["average-rate"]} align-text-bottom`}>
                  <FontAwesomeIcon icon={faStar} /> {product.total_rate}
                </span>{" "}
                <span className=" align-text-bottom">({product.reviewsCount})</span>
              </>
            ) : (
              <span className="align-text-bottom">{t("لسه مفيش تقييم")}</span>
            )}
          </div>
          <div className="d-flex align-items-center gap-1">
            <AddToCartButton product={product} compact />
            <button
              onClick={(e) => {
                e.stopPropagation();
                pulseHeart();
                handleToggleFavorites();
              }}
              className={`border-0 rounded-circle ${classes["add-to-fav"]} ${
                pulsing ? classes["fav-pulse"] : ""
              }`}
              title={t("أضف إلى المفضلة")}
              style={{ color: "var(--ink-muted)", backgroundColor: "var(--card-color)" }}
            >
              {isFavorite ? (
                <FontAwesomeIcon icon={heart} style={{ color: "var(--danger)" }} />
              ) : (
                <FontAwesomeIcon icon={faHeart} />
              )}
            </button>
          </div>
        </div>
        <img
          className={`w-100 h-100 object-fit-cover ${classes.image}`}
          src={product.image}
          alt={product.title}
        />
        <ListingStateBadge
          product={product}
          compact
          className="position-absolute bottom-0 start-0 m-2 z-1"
        />
      </div>
      <div className={`${classes.body} flex-grow-1 d-flex flex-column p-2`}>
        <div className="d-flex align-items-center gap-1 flex-wrap">
          <h5 className="mb-0" dir="auto">
            {product.title}
          </h5>
          {product.sellerVerified && <VerifiedBadge iconOnly />}
        </div>
        <p
          className="fw-semibold overflow-hidden text-ellipsis mt-2 mb-1"
          dir="auto"
        >
          {product.desc}
        </p>
        <div className={classes.location}>
          <FontAwesomeIcon className="ms-1" icon={faLocationDot} />
          <span dir="auto">{product.city}</span>{" "}
        </div>
        <div className={`d-flex gap-2 my-1 align-items-center ${classes.deal}`}>
          <FontAwesomeIcon icon={faTag} />
          <span className="fw-semibold">
            {money(product.amount)} {t("جنيه")}
          </span>
          {showsDuration(product) && (
            <span className={classes.duration}>
              {t("لمدة {duration} {unit}", {
                // Arabic-Indic digits belong to the Arabic page; in English
                // «لمدة ١ أسبوع» read as "for ١ week".
                duration:
                  lang === "ar"
                    ? arabicDigits(product.duration)
                    : product.duration,
                unit: t(unitLabel(product.enum_durations)),
              })}
            </span>
          )}
        </div>
        <div className="flex-grow-1 d-flex align-items-end flex-wrap gap-1">
          {dealsOf(product).map((deal) => (
            <Badge key={deal} className="" deal={deal} />
          ))}
        </div>
        {favoriteError && (
          <p
            style={{ fontSize: "0.75rem" }}
            className="text-danger fw-semibold mb-0 mt-1"
          >
            {favoriteError}
          </p>
        )}
      </div>
    </div>
  );
};

export default memo(ProductItem);
