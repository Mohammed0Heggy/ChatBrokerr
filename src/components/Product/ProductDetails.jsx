import { faHeart, faRectangleList } from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classes from "./ProductDetails.module.css";
import {
  faStar,
  faLocationDot,
  faStarHalf,
} from "@fortawesome/free-solid-svg-icons";
import { memo, useMemo, useState } from "react";
import SingleReview from "./SingleReview";
import Spinner from "../../UI/Spinner";
import AddToCartButton from "../Cart/AddToCartButton";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { faHeart as faHeartSolid } from "@fortawesome/free-solid-svg-icons";
import {
  addFavorite,
  deleteFavorite,
  removeFromFavorites,
} from "../../store/favoritesSlice";

const getStar = (index, rate) =>
  rate < index + 1 && index < rate ? (
    <div
      key={index}
      className="position-relative d-flex align-items-center justify-content-center"
    >
      <FontAwesomeIcon className="invisible" icon={faStar} />
      <FontAwesomeIcon
        icon={faStarHalf}
        className="position-absolute top-0 end-0 text-warning"
        style={{
          transform: "rotateY(180deg)",
        }}
      />
      <FontAwesomeIcon
        icon={faStarHalf}
        className="position-absolute top-0 start-0 text-secondary"
      />
    </div>
  ) : (
    <FontAwesomeIcon
      key={index}
      icon={faStar}
      className={`${index < rate ? "text-warning" : "text-secondary"}`}
    />
  );

const itemsPerPage = 2;
// const reviews = [
//   {
//     authorName: "دينا أحمد",
//     rate: 3,
//     title: "عنوان للتعليق",
//     description: "جيد وسعره مناسب ولكن ليس كما هو في الصورة.",
//   },
//   {
//     authorName: "محمد حجي",
//     rate: 4,
//     title: "عنوان للتعليق",
//     description: "جيد وسعره مناسب ولكن ليس كما هو في الصورة.",
//   },
//   {
//     authorName: "كريم إسماعيل",
//     rate: 1,
//     title: "عنوان للتعليق",
//     description: "سيء للغاية ولن أشتريه مرة أخرى",
//   },
//   {
//     authorName: "دينا أحمد",
//     rate: 3,
//     title: "عنوان للتعليق",
//     description: "جيد وسعره مناسب ولكن ليس كما هو في الصورة.",
//   },
//   {
//     authorName: "محمد حجي",
//     rate: 4,
//     title: "عنوان للتعليق",
//     description: "جيد وسعره مناسب ولكن ليس كما هو في الصورة.",
//   },
//   {
//     authorName: "كريم إسماعيل",
//     rate: 1,
//     title: "عنوان للتعليق",
//     description: "سيء للغاية ولن أشتريه مرة أخرى",
//   },
// ];

const ProductDetails = ({ className, details, error, loading }) => {
  const [page, setPage] = useState(1);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const authToken = useSelector((state) => state.auth.token);
  const authedUser = useSelector((state) => state.auth.user);
  const favoritesList = useSelector((state) => state.favorites.list);
  const [favoriteError, setFavoriteError] = useState("");
  const productId = details?.productId ?? details?.id;
  const isFavorite =
    Boolean(productId) &&
    favoritesList.some(
      (item) =>
        item && String(item.productId ?? item.id) === String(productId)
    );

  // Same behaviour as the heart on the product cards: favourites live in the
  // database, so a signed-out click sends you to sign in, and a failed save
  // says why instead of doing nothing.
  const handleToggleFavorites = () => {
    if (!authedUser) {
      navigate("?auth=login");
      return;
    }
    setFavoriteError("");
    if (isFavorite) {
      dispatch(removeFromFavorites(details));
      dispatch(deleteFavorite({ authToken, favoriteId: productId }))
        .unwrap()
        .catch((err) => setFavoriteError(err.message || "المفضلة مش شغالة"));
    } else {
      dispatch(addFavorite({ authToken, product: details }))
        .unwrap()
        .catch((err) => setFavoriteError(err.message || "المفضلة مش شغالة"));
    }
  };
  const averageRate =
    useMemo(
      () =>
        details?.reviews.reduce((prev, cur) => prev + cur.rate, 0) /
        details?.reviews.length,
      [details]
    ) || 0;
  return (
    <div className={className}>
      {loading ? (
        <Spinner side={50} color="var(--secondary-color)" className="mx-auto" />
      ) : (
        details && (
          <>
            <div
              className={`d-flex gap-3 my-3 align-items-center justify-content-between`}
            >
              <div className="d-flex gap-2 align-items-center">
                <span className="border-0 d-block text-white bg-sec rounded-pill py-1 px-4">
                  <FontAwesomeIcon className="ms-2" icon={faRectangleList} />
                  التفاصيل
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleFavorites();
                  }}
                  className={`border-0 rounded-circle ${classes["add-to-fav"]}`}
                  title={isFavorite ? "إزالة من المفضلة" : "أضف إلى المفضلة"}
                  aria-pressed={isFavorite}
                  style={isFavorite ? { color: "#E0245E" } : undefined}
                >
                  <FontAwesomeIcon icon={isFavorite ? faHeartSolid : faHeart} />
                </button>
              </div>
              <button className="border-0 bg-sec text-white rounded-pill py-1 px-4">
                {details.available ? "متاح" : "غير متاح"}
              </button>
            </div>
            {favoriteError && (
              <p
                style={{ fontSize: "0.8rem" }}
                className="text-danger fw-semibold mb-0"
              >
                {favoriteError}
              </p>
            )}
            <h6 className="my-2" style={{ color: "var(--product-text-color)" }}>
              {details.title}
            </h6>
            <h5 className="text-main mb-4">{details.desc}</h5>
            <div className="d-flex gap-2 my-3 w-75 align-items-center justify-content-between">
              <h6 style={{ color: "#424750" }} className="fw-semibold">
                المكان
              </h6>
              <div className="d-flex gap-2 align-items-center">
                <FontAwesomeIcon className="text-main" icon={faLocationDot} />
                <span
                  className="d-block"
                  style={{ color: "var(--product-text-color" }}
                >
                  {details.city || "غير محدد"}
                </span>
              </div>
            </div>
            {details.category?.title && (
              <div className="d-flex gap-2 my-3 w-75 align-items-center justify-content-between">
                <h6 style={{ color: "#424750" }} className="fw-semibold">
                  التصنيف
                </h6>
                <span
                  className="d-block"
                  style={{ color: "var(--product-text-color)" }}
                >
                  {details.category.title}
                </span>
              </div>
            )}
            <div className="d-flex gap-2 my-3 w-75 align-items-center justify-content-between">
              <h6 style={{ color: "#424750" }} className="fw-semibold">
                السعر
              </h6>
              <div className="d-flex gap-2 align-items-center">
                <h6 className="text-main mb-0">{details.price} جنيه</h6>
                <p className="text-sec mb-0">
                  لمدة {details.duration} {details.enum_durations}
                </p>
              </div>
            </div>
            <AddToCartButton product={details} className="w-100 my-3" />
            <div className="my-3">
              <h6 className="text-main">شروط الحجز</h6>
              <div
                style={{ maxHeight: "350px" }}
                className=" overflow-auto scrollbar-none p-2 border my-3 rounded-3"
              >
                {details.conditions.split("\n").map((text, i) => (
                  <p
                    key={i}
                    className="my-3"
                    style={{
                      color: "var(--product-text-color)",
                      fontSize: "0.95rem",
                    }}
                  >
                    {text}
                  </p>
                ))}
              </div>
            </div>
            <div className="my-5">
              <h5 className="text-center">مراجعة المستخدمين</h5>
              <div className="d-flex gap-2 align-items-center justify-content-center">
                <div
                  className="d-flex align-items-center"
                  style={{ gap: "2px", fontSize: "0.8rem" }}
                >
                  {[...Array(5).keys()].map((i) => getStar(i, averageRate))}
                </div>
                <span
                  style={{ fontSize: "0.95rem" }}
                  className="fw-semibold d-block"
                >
                  {parseInt(averageRate) === averageRate
                    ? averageRate
                    : averageRate.toFixed(1)}{" "}
                  من 5
                </span>
              </div>
              <div>
                {details.reviews
                  .slice(0, page * itemsPerPage)
                  .map((review, i) => (
                    <SingleReview key={i} review={review} />
                  ))}
                {!details?.reviews.length && (
                  <p className="text-center text-danger my-3 fw-semibold">
                    لا توجد مراجعات!
                  </p>
                )}
              </div>
              {page < Math.ceil(details.reviews.length / itemsPerPage) && (
                <button
                  onClick={() => setPage((prev) => prev + 1)}
                  className={`btn text-main d-block border-0 mx-auto my-5 fw-semibold`}
                  style={{
                    backgroundColor: "#D9D9D9",
                  }}
                >
                  مشاهدة المزيد
                </button>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
};

export default memo(ProductDetails);
