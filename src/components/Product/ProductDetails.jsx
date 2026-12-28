import { faHeart, faRectangleList } from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classes from "./ProductDetails.module.css";
import {
  faStar,
  faLocationDot,
  faStarHalf,
} from "@fortawesome/free-solid-svg-icons";
import { memo, useEffect, useMemo, useState } from "react";
import SingleReview from "./SingleReview";
import Spinner from "../../UI/Spinner";
import Confirm from "../../UI/Confirm";
import AddToCartButton from "../Cart/AddToCartButton";
import DealButton from "../Order/DealButton";
import { showsDuration, unitLabel, arabicDigits, money } from "../Home/Badge";
import { backend } from "../../App";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  faHeart as faHeartSolid,
  faStar as faStarSolid,
  faFlag,
  faPen,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import {
  addFavorite,
  deleteFavorite,
  removeFromFavorites,
} from "../../store/favoritesSlice";
import { useI18n } from "../../i18n";
import {
  ListingStateActions,
  ListingStateBadge,
  formatUntil,
  isOwnerOf,
  stateOf,
} from "./ListingState";
import RentNotifyButton from "./RentNotifyButton";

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
  const { t, tc, lang, locale } = useI18n();
  const [page, setPage] = useState(1);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const authToken = useSelector((state) => state.auth.token);
  const authedUser = useSelector((state) => state.auth.user);
  const favoritesList = useSelector((state) => state.favorites.list);
  const [favoriteError, setFavoriteError] = useState("");
  const [myReviews, setMyReviews] = useState([]);
  const [reviewRate, setReviewRate] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [reviewSending, setReviewSending] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewSent, setReviewSent] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [reportError, setReportError] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const [reportAlready, setReportAlready] = useState("");
  // Marking the listing sold, swapped or rented answers with the saved row, so
  // the page shows the new state straight away.
  const [stateChange, setStateChange] = useState({});
  // Deleting the listing from its own page, for the owner.
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const productId = details?.productId ?? details?.id;
  const listing = { ...(details || {}), ...stateChange };
  const listingState = stateOf(listing);
  const isOwner = isOwnerOf(details, authedUser);
  // Out on rent: the listing is still here, but nothing is dealt on it until
  // its date passes (supabase/rental-availability-20261220.sql).
  const rented = listingState === "rented";
  const rentUntil = rented ? formatUntil(listing, locale) : "";

  // What this person's own deal on this listing is, and whether the review
  // form is open for them: it opens once both sides confirmed the deal
  // (supabase/orders-stage1-20261219.sql). If the question cannot be answered
  // — the SQL was not run yet, the request failed — the form stays open, so the
  // site never loses its reviews because of a missing answer.
  const [dealState, setDealState] = useState(null);

  useEffect(() => {
    if (!authedUser || !productId) {
      setDealState(null);
      return undefined;
    }
    let alive = true;
    setDealState(null);
    fetch(`${backend}/orders/for/${productId}`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    })
      .then((res) => {
        // A refused answer is no answer: keep the form open rather than
        // locking reviews because the new SQL is not in the database yet.
        if (!res.ok) throw new Error("order state unavailable");
        return res.json();
      })
      .then((data) => {
        if (!alive) return;
        // The endpoint answers the database's names (can_review) and, from the
        // Supabase client, camelCase copies too. Either one opens the form.
        setDealState({
          can_review: Boolean(
            data.can_review ?? data.canReview ?? data.data?.can_review
          ),
          already_reviewed: Boolean(
            data.already_reviewed ??
              data.alreadyReviewed ??
              data.data?.already_reviewed
          ),
        });
      })
      .catch(() => {
        if (alive) setDealState({ can_review: true, already_reviewed: false });
      });
    return () => {
      alive = false;
    };
  }, [authedUser, productId, authToken]);

  const reviewOpen = Boolean(dealState && dealState.can_review);
  const alreadyReviewed = Boolean(dealState && dealState.already_reviewed);
  const reviewPending = Boolean(authedUser) && dealState === null;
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
        .catch((err) =>
          setFavoriteError(err.message || t("المفضلة مش شغالة"))
        );
    } else {
      dispatch(addFavorite({ authToken, product: details }))
        .unwrap()
        .catch((err) =>
          setFavoriteError(err.message || t("المفضلة مش شغالة"))
        );
    }
  };
  const allReviews = useMemo(
    () => [...(details?.reviews || []), ...myReviews],
    [details, myReviews]
  );
  const averageRate =
    useMemo(
      () => allReviews.reduce((prev, cur) => prev + cur.rate, 0) / allReviews.length,
      [allReviews]
    ) || 0;

  // Same request the card in «منتجاتي» sends: only the owner can delete, and
  // afterwards the listing is gone, so the page has nowhere left to stand.
  const deleteListing = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      const res = await fetch(`${backend}/products/${productId}`, {
        method: "DELETE",
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || t("الحذف مش شغال"));
      }
      navigate("/profile/products");
    } catch (err) {
      setDeleteError(err.message || t("الحذف مش شغال"));
    }
    setDeleting(false);
  };

  const submitReview = async () => {
    if (!reviewRate || reviewSending) return;
    setReviewSending(true);
    setReviewError("");
    setReviewSent(false);
    try {
      const res = await fetch(`${backend}/products/${productId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rate: reviewRate, description: reviewText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("التقييم ماحصلش"));
      setMyReviews((prev) => [
        ...prev.filter((item) => item.mine !== true),
        {
          authorName: t("أنت"),
          rate: reviewRate,
          title: "",
          description: reviewText,
          mine: true,
        },
      ]);
      setReviewSent(true);
      setReviewText("");
    } catch (err) {
      setReviewError(err.message || t("التقييم ماحصلش"));
    }
    setReviewSending(false);
  };

  const submitReport = async () => {
    if (!reportReason) {
      setReportError(t("اختار سبب البلاغ"));
      return;
    }
    setReportError("");
    try {
      const res = await fetch(`${backend}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("البلاغ مابعتش"));
      // One report per person per listing: a second attempt says when the
      // first one was, instead of quietly doing nothing.
      setReportAlready(
        data.already && data.at
          ? t("انت بلّغت عن الإعلان ده قبل كده، بتاريخ {date}.", {
              date: new Date(data.at).toLocaleDateString("ar-EG"),
            })
          : ""
      );
      setReportSent(true);
      setReportOpen(false);
    } catch (err) {
      setReportError(err.message || t("البلاغ مابعتش"));
    }
  };
  return (
    <div className={className}>
      {loading ? (
        <Spinner side={50} color="var(--secondary-color)" className="mx-auto" />
      ) : (
        details && (
          <>
            <div
              className={`${classes.head} d-flex gap-3 my-3 align-items-center justify-content-between`}
            >
              <div className="d-flex gap-2 align-items-center">
                <span
                  className={`${classes.pill} border-0 d-block text-white bg-sec rounded-pill py-1 px-4`}
                >
                  <FontAwesomeIcon className="ms-2" icon={faRectangleList} />
                  {t("التفاصيل")}
                </span>
                {authedUser && authedUser.isAdmin && (
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/product/${productId}`)}
                    className={`${classes.pill} border-0 rounded-pill py-1 px-3 fw-semibold`}
                    style={{ backgroundColor: "#4a2c2a", color: "var(--ink-on-inverse)" }}
                  >
                    {t("محادثات وإحصائيات")}
                  </button>
                )}
                {!isOwner && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleFavorites();
                    }}
                    className={`border-0 rounded-circle ${classes["add-to-fav"]}`}
                    title={
                      isFavorite
                        ? t("إزالة من المفضلة")
                        : t("أضف إلى المفضلة")
                    }
                    aria-pressed={isFavorite}
                    style={isFavorite ? { color: "#E0245E" } : undefined}
                  >
                    <FontAwesomeIcon
                      icon={isFavorite ? faHeartSolid : faHeart}
                    />
                  </button>
                )}
              </div>
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReportOpen((prev) => !prev);
                    setReportError("");
                  }}
                  className={`${classes.report} border-0 bg-transparent text-danger fw-semibold d-flex align-items-center gap-1`}
                  style={{ fontSize: "0.8rem" }}
                >
                  <FontAwesomeIcon icon={faFlag} />
                  {t("بلّغ عن الإعلان")}
                </button>
                {listingState === "active" && (
                  <button
                    className={`${classes.pill} border-0 bg-sec text-white rounded-pill py-1 px-4`}
                  >
                    {t("متاح")}
                  </button>
                )}
              </div>
            </div>
            {listingState !== "active" && (
              <div className="my-2">
                <ListingStateBadge product={listing} />
              </div>
            )}
            {isOwner && (
              <div className="my-2 d-flex gap-2 flex-wrap align-items-center">
                <span
                  className="fw-semibold"
                  style={{ fontSize: "0.8rem", color: "var(--ink)" }}
                >
                  {t("الحالة")}:
                </span>
                <ListingStateActions
                  product={listing}
                  onChanged={(saved) => setStateChange(saved)}
                />
              </div>
            )}
            {!isOwner && !rented && (
              <div className="my-2">
                <DealButton product={listing} />
              </div>
            )}
            {reportOpen && (
              <div
                className="p-3 my-3 rounded-3"
                style={{ backgroundColor: "var(--gold-wash)" }}
              >
                <h6 className="text-main mb-2">
                  {t("إيه المشكلة في الإعلان ده؟")}
                </h6>
                <select
                  className="d-block w-100 p-2 rounded-2 border mb-2"
                  value={reportReason}
                  onChange={(event) => setReportReason(event.target.value)}
                >
                  <option value="">{t("اختار السبب")}</option>
                  {[
                    "إعلان مكرر",
                    "محتوى غير لائق",
                    "سعر مضلل",
                    "منتج مش موجود",
                    "نصب أو احتيال",
                    "حاجة تانية",
                  ].map((reason) => (
                    <option key={reason} value={reason}>
                      {t(reason)}
                    </option>
                  ))}
                </select>
                <textarea
                  className="d-block w-100 p-2 rounded-2 border mb-2"
                  rows={3}
                  placeholder={t("تفاصيل إضافية (اختياري)")}
                  value={reportDetails}
                  onChange={(event) => setReportDetails(event.target.value)}
                />
                {reportError && (
                  <p className="text-danger fw-semibold mb-2">{reportError}</p>
                )}
                <div className="d-flex gap-2">
                  <button
                    type="button"
                    onClick={submitReport}
                    className="border-0 rounded-2 py-2 px-4 fw-semibold text-white"
                    style={{ backgroundColor: "var(--danger)" }}
                  >
                    {t("ابعت البلاغ")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="border-0 rounded-2 py-2 px-4 fw-semibold bg-white"
                  >
                    {t("إلغاء")}
                  </button>
                </div>
              </div>
            )}
            {reportSent && (
              <p className="text-success fw-semibold mb-0">
                {reportAlready || t("وصلنا البلاغ، شكراً — هنراجعه.")}
              </p>
            )}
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
              <h6 style={{ color: "var(--ink)" }} className="fw-semibold">
                {t("المكان")}
              </h6>
              <div className="d-flex gap-2 align-items-center">
                <FontAwesomeIcon className="text-main" icon={faLocationDot} />
                <span
                  className="d-block"
                  style={{ color: "var(--product-text-color" }}
                >
                  {details.city || t("غير محدد")}
                </span>
              </div>
            </div>
            {details.category?.title && (
              <div className="d-flex gap-2 my-3 w-75 align-items-center justify-content-between">
                <h6 style={{ color: "var(--ink)" }} className="fw-semibold">
                  {t("التصنيف")}
                </h6>
                <span
                  className="d-block"
                  style={{ color: "var(--product-text-color)" }}
                >
                  {tc(details.category.title)}
                </span>
              </div>
            )}
            <div className="d-flex gap-2 my-3 w-75 align-items-center justify-content-between">
              <h6 style={{ color: "var(--ink)" }} className="fw-semibold">
                {t("السعر")}
              </h6>
              <div className="d-flex gap-2 align-items-center">
                <h6 className="text-main mb-0">
                  {money(details.price)} {t("جنيه")}
                </h6>
                {showsDuration(details) && (
                  <p className="text-sec mb-0">
                    {t("لمدة {duration} {unit}", {
                      duration:
                        lang === "ar"
                          ? arabicDigits(details.duration)
                          : details.duration,
                      unit: t(unitLabel(details.enum_durations)),
                    })}
                  </p>
                )}
              </div>
            </div>
            {isOwner ? (
              <div className="d-flex gap-2 my-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => navigate(`/product/${productId}/edit`)}
                  className="border border-2 bg-white rounded-2 py-2 px-4 fw-semibold d-flex align-items-center gap-2"
                  style={{ color: "var(--brand-ink)" }}
                >
                  <FontAwesomeIcon icon={faPen} />
                  {t("تعديل")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError("");
                    setDeleteOpen(true);
                  }}
                  className="border border-2 bg-white rounded-2 py-2 px-4 fw-semibold d-flex align-items-center gap-2 text-danger"
                >
                  <FontAwesomeIcon icon={faTrash} />
                  {t("حذف")}
                </button>
              </div>
            ) : rented ? (
              <div
                className="my-3 p-3 rounded-3"
                style={{ backgroundColor: "var(--gold-wash)" }}
              >
                <p className="fw-semibold mb-1" style={{ color: "var(--ink)" }}>
                  {rentUntil
                    ? t("الإعلان ده متأجر لحد {date}.", { date: rentUntil })
                    : t("الإعلان ده متأجر دلوقتي.")}
                </p>
                <p className="text-sec mb-2" style={{ fontSize: "0.85rem" }}>
                  {t(
                    "هيرجع متاح لوحده بعد التاريخ ده، وساعتها تقدر تضيفه للعربة أو تتعامل مع البايع."
                  )}
                </p>
                <RentNotifyButton product={listing} />
              </div>
            ) : (
              // A phone already has this button pinned to the bottom of the
              // screen (SingleProduct's bar); a second copy in the page would
              // be the same button twice, one under the other.
              <div className="d-none d-lg-block">
                <AddToCartButton product={details} className="w-100 my-3" />
              </div>
            )}
            <div className="my-3">
              <h6 className="text-main">{t("شروط الحجز")}</h6>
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
              <h5 className="text-center">{t("مراجعة المستخدمين")}</h5>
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
                  {t("من 5")}
                </span>
              </div>
              <div>
                {allReviews
                  .slice(0, page * itemsPerPage)
                  .map((review, i) => (
                    <SingleReview key={i} review={review} />
                  ))}
                {!allReviews.length && (
                  <p className="text-center text-danger my-3 fw-semibold">
                    {t("لا توجد مراجعات!")}
                  </p>
                )}
              </div>
              {isOwner ? null : rented ? (
                <p className="text-sec fw-semibold text-center my-3">
                  {t("التقييم بيتفتح بعد ما الإيجار يخلص.")}
                </p>
              ) : authedUser && reviewOpen ? (
                <div
                  className="p-3 my-4 rounded-3"
                  style={{ backgroundColor: "var(--gold-wash)" }}
                >
                  <h6 className="text-main mb-2">{t("قيّم المنتج")}</h6>
                  <div className="d-flex gap-1 mb-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRate(star)}
                        className="border-0 bg-transparent p-0"
                        style={{
                          fontSize: "1.4rem",
                          color: star <= reviewRate ? "#f5a623" : "#c9c9c9",
                        }}
                        aria-label={t("{count} نجوم", { count: star })}
                      >
                        <FontAwesomeIcon icon={faStarSolid} />
                      </button>
                    ))}
                  </div>
                  <textarea
                    className="d-block w-100 p-2 rounded-2 border mb-2"
                    rows={3}
                    placeholder={t("اكتب رأيك (اختياري)")}
                    value={reviewText}
                    onChange={(event) => setReviewText(event.target.value)}
                  />
                  {reviewError && (
                    <p className="text-danger fw-semibold mb-2">{reviewError}</p>
                  )}
                  {reviewSent && (
                    <p className="text-success fw-semibold mb-2">
                      {t("تم حفظ تقييمك، شكراً.")}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={submitReview}
                    disabled={!reviewRate || reviewSending}
                    className="border-0 rounded-2 py-2 px-4 fw-semibold text-white"
                    style={{ backgroundColor: "var(--main-color)" }}
                  >
                    {reviewSending ? t("بيتحفظ...") : t("احفظ التقييم")}
                  </button>
                </div>
              ) : !authedUser ? (
                <p className="text-sec fw-semibold text-center my-3">
                  {t("سجّل الدخول علشان تقيّم المنتج.")}
                </p>
              ) : reviewPending ? null : alreadyReviewed ? (
                <p className="text-sec fw-semibold text-center my-3">
                  {t("قيّمت المنتج ده قبل كده.")}
                </p>
              ) : isOwner ? null : (
                <p className="text-sec fw-semibold text-center my-3">
                  {t("التقييم بيتفتح بعد ما الصفقة تتأكد من الطرفين.")}
                </p>
              )}
              {page < Math.ceil(allReviews.length / itemsPerPage) && (
                <button
                  onClick={() => setPage((prev) => prev + 1)}
                  className={`btn text-main d-block border-0 mx-auto my-5 fw-semibold`}
                  style={{
                    backgroundColor: "var(--line)",
                  }}
                >
                  {t("مشاهدة المزيد")}
                </button>
              )}
            </div>
            {deleteOpen && (
              <Confirm
                actionHandler={deleteListing}
                closureHandler={() => {
                  if (deleting) return;
                  setDeleteOpen(false);
                  setDeleteError("");
                }}
                closing={false}
                loading={deleting}
                title={t("حذف")}
                confirmLabel={t("حذف")}
              >
                {t("هل تريد حقًا حذف هذا المنتج")}{" "}
                <span className="fw-semibold">({details.title})</span>
                {t("؟")}
                {deleteError && (
                  <span className="d-block text-danger fw-semibold mt-2">
                    {deleteError}
                  </span>
                )}
              </Confirm>
            )}
          </>
        )
      )}
    </div>
  );
};

export default memo(ProductDetails);
