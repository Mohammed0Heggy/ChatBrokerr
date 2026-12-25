import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classes from "../Home/ProductItem.module.css";
import styles from "./MyProductCard.module.css";
import {
  faLocationDot,
  faPen,
  faTag,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { memo, useCallback, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Confirm from "../../UI/Confirm";
import { backend } from "../../App";
import { useSelector } from "react-redux";
import { useI18n } from "../../i18n";
import {
  ListingStateActions,
  ListingStateBadge,
} from "../Product/ListingState";
import { showsDuration, unitLabel, arabicDigits, money } from "../Home/Badge";

const ProductItem = ({ minWidth, product, setProfile }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const [closing, setClosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const token = useSelector((state) => state.auth.token);

  if (!product)
    product = {
      id: "1",
      total_rate: 4.5,
      image: require("../../assets/prod3.png"),
      title: "إم دبليو",
      desc: "أكثر السيارات رفاهية وفخامةوجودة حيث أنها تمتلك وجه أمامية",
      city: "الدقهلية/المنصورة/أجا",
      amount: 500,
      duration: 1,
      enum_durations: "يوم",
    };

  const handleClosure = useCallback(() => {
    setClosing(true);
    setTimeout(() => {
      setConfirm(false);
      setClosing(false);
    }, 200);
  }, []);

  const handleDeleteProduct = useCallback(async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`${backend}/products/${product.id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) throw new Error("خطأ في حذف المنتج");
      setProfile((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== product.id),
      }));
      handleClosure();
    } catch (err) {
      // The dialog closes and the card says what happened, so a refused delete
      // is visible instead of looking like a button that did nothing.
      setDeleteError(err.message || t("المنتج ماحصلش حذفه. جرّب تاني."));
      handleClosure();
    }
    setDeleting(false);
  }, [handleClosure, product, setProfile, t, token]);

  // Marking a listing sold, swapped or rented returns the saved row, so the
  // card shows its new state without reloading the whole profile.
  const handleStateChanged = useCallback(
    (saved) => {
      setProfile((prev) => {
        if (!prev || !Array.isArray(prev.products)) return prev;
        return {
          ...prev,
          products: prev.products.map((item) =>
            String(item.id) === String(saved.id) ? { ...item, ...saved } : item
          ),
        };
      });
    },
    [setProfile]
  );

  return (
    <>
      <Link
        style={{ minWidth }}
        to={`/product/${product.id}`}
        className={`${classes.product} text-decoration-none d-flex flex-sm-row flex-column rounded-3 bg-white my-3`}
      >
        <div
          style={{ backgroundColor: "var(--pink-color)" }}
          className={`w-100 position-relative overflow-hidden rounded-top-3 ${styles.head}`}
        >
          <img
            className={`w-100 h-100 object-fit-cover`}
            src={product.image}
            alt={product.title}
          />
        </div>
        <div className={`${classes.body} ${styles.body} flex-grow-1 d-flex flex-column p-2`}>
          <ListingStateBadge product={product} className="align-self-start mb-1" />
          <h5 className={styles.title} dir="auto">
              {product.title}
            </h5>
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
          <div
            className={`d-flex gap-2 my-1 align-items-center ${classes.deal}`}
          >
            <FontAwesomeIcon icon={faTag} />
            <span className="fw-semibold">
              {money(product.amount)} {t("جنيه")}
            </span>
            {showsDuration(product) && (
              <span className={classes.duration}>
                {t("لمدة {duration} {unit}", {
                  duration: arabicDigits(product.duration),
                  unit: t(unitLabel(product.enum_durations)),
                })}
              </span>
            )}
          </div>
          <div className={`d-flex gap-1 align-items-center my-2 flex-wrap ${styles.actions}`}>
            <button
              type="button"
              style={{ color: "var(--address-color)" }}
              className="border bg-transparent border-2 rounded-2 px-1"
              onClick={(e) => {
                // The whole card is a link to the product page, so the button
                // has to stop that link before it can open the form instead.
                e.stopPropagation();
                e.preventDefault();
                navigate(`/product/${product.id}/edit`);
              }}
            >
              <FontAwesomeIcon
                icon={faPen}
                style={{ fontSize: "0.8rem" }}
                className="text-success ms-1"
              />
              <span>{t("تعديل")}</span>
            </button>
            <button
              style={{ color: "var(--address-color)" }}
              className="border bg-transparent border-2 rounded-2 px-1"
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                setConfirm(true);
              }}
            >
              <FontAwesomeIcon
                icon={faTrash}
                style={{ fontSize: "0.8rem" }}
                className="text-danger ms-1"
              />
              <span>{t("حذف")}</span>
            </button>
          </div>
          <ListingStateActions
            product={product}
            onChanged={handleStateChanged}
            compact
          />
        </div>
      </Link>
      {confirm && (
        <Confirm
          actionHandler={handleDeleteProduct}
          closureHandler={handleClosure}
          closing={closing}
          loading={deleting}
        >
          {t("هل تريد حقًا حذف هذا المنتج")}{" "}
          <span className="fw-semibold" dir="auto">
                ({product.title})
              </span>
          {t("؟")}
        </Confirm>
      )}
      {deleteError && (
        <p
          className="text-danger fw-semibold mb-2 mt-0"
          style={{ fontSize: "0.8rem" }}
        >
          {deleteError}
        </p>
      )}
    </>
  );
};

export default memo(ProductItem);
