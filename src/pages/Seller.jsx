import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCalendarDays,
  faChartSimple,
  faComments,
  faStar,
} from "@fortawesome/free-solid-svg-icons";
import ProductItem from "../components/Home/ProductItem";
import CardSkeleton from "../components/Skeleton/CardSkeleton";
import Skeleton from "../components/Skeleton/Skeleton";
import VerifiedBadge from "../components/VerifiedBadge";
import { backend } from "../App";
import { useI18n } from "../i18n";
import SCategory from "./SingleCategory.module.css";

// A seller's public page: who they are, how they are rated, and the rest of
// what they have on offer. It reads the same answer the profile page already
// used (/users/get_user_profile/:id), and that answer carries no contact
// details for anyone but the owner, so nothing private can leak here.
const Seller = () => {
  const { t, locale } = useI18n();
  const { sellerId } = useParams();
  const authedUser = useSelector((state) => state.auth.user);
  const [seller, setSeller] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    fetch(`${backend}/users/get_user_profile/${encodeURIComponent(sellerId)}`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        if (!data || !data.id) {
          setError(t("مفيش حد بالاسم ده."));
        } else {
          setSeller(data);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(t("صفحة البايع ماجتش. جرّب تحدّد الصفحة."));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sellerId, t]);

  if (loading) {
    return (
      <main className="container my-4">
        {/* The page arrives with a header card and a grid of cards, so it waits
            in that shape instead of a spinner on an empty screen. */}
        <div
          className="rounded-4 mb-3"
          style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)", padding: "1rem" }}
        >
          <Skeleton className="mb-2" style={{ height: "1.2rem", width: "45%" }} />
          <Skeleton className="mb-2" style={{ width: "30%" }} />
          <Skeleton style={{ width: "60%" }} />
        </div>
        <div className="d-flex flex-wrap gap-3 justify-content-center">
          {[...Array(6).keys()].map((key) => (
            <div key={`loading-${key}`} style={{ width: 260 }}>
              <CardSkeleton delay={key % 4} style={{ width: "100%" }} />
            </div>
          ))}
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="container my-4" dir="rtl">
        <p className="fw-bold" style={{ color: "var(--brand-ink)" }}>
          {error}
        </p>
        <Link to="/" className="fw-semibold" style={{ color: "var(--gold-ink)" }}>
          {t("ارجع للرئيسية")}
        </Link>
      </main>
    );
  }

  const isOwner = Boolean(authedUser && String(authedUser.id) === String(seller.id));
  const listings = seller.products || [];
  const since = seller.memberSince
    ? new Date(seller.memberSince).toLocaleDateString(
        locale === "en" ? "en-GB" : "ar-EG",
        { year: "numeric", month: "long" }
      )
    : "";
  // A conversation in this site is always about a listing, so «تواصل» opens the
  // chat on the newest one they have on offer.
  const firstListing = listings[0];

  return (
    <main className="container my-4" dir="rtl">
      <div
        className="rounded-4 p-3 p-md-4 mb-4"
        style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
      >
        <div className="d-flex align-items-center gap-3 flex-wrap">
          <div
            style={{ width: 82, height: 82 }}
            className="rounded-circle overflow-hidden flex-shrink-0 bg-white border"
          >
            {seller.image ? (
              <img
                src={seller.image}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              <div
                className="w-100 h-100 d-flex align-items-center justify-content-center fw-bold fs-3"
                style={{ color: "var(--gold-ink)" }}
              >
                {(seller.name || "?").trim().charAt(0)}
              </div>
            )}
          </div>
          <div className="flex-grow-1">
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h1 className="fs-5 fw-bold mb-0" style={{ color: "var(--brand-ink)" }}>
                {seller.name}
              </h1>
              {seller.verified && <VerifiedBadge iconOnly />}
              {seller.blocked && (
                <span
                  className="rounded-pill px-2 py-1"
                  style={{ fontSize: "0.72rem", backgroundColor: "var(--danger-line)", color: "var(--danger)" }}
                >
                  {t("الحساب موقوف")}
                </span>
              )}
            </div>
            <div
              className="d-flex align-items-center gap-3 flex-wrap mt-2"
              style={{ fontSize: "0.85rem", color: "var(--ink-muted)" }}
            >
              {seller.rating > 0 ? (
                <span className="fw-semibold" style={{ color: "var(--gold-ink)" }}>
                  <FontAwesomeIcon icon={faStar} className="ms-1" />
                  {seller.rating}
                  <span className="fw-normal me-1" style={{ color: "var(--ink-muted)" }}>
                    ({t("تقييمات: {n}", { n: seller.reviewsCount })})
                  </span>
                </span>
              ) : (
                <span>{t("لسه مفيش تقييمات")}</span>
              )}
              <span>
                <FontAwesomeIcon icon={faCalendarDays} className="ms-1" />
                {t("معانا من {date}", { date: since })}
              </span>
              <span>
                {t("إعلانات: {n}", { n: seller.listingsCount })}
              </span>
            </div>
          </div>
          <div className="d-flex gap-2 flex-wrap">
            {isOwner ? (
              <Link
                to="/dashboard"
                className="text-decoration-none rounded-pill px-3 py-2 fw-semibold text-white"
                style={{ backgroundColor: "var(--secondary-color)" }}
              >
                <FontAwesomeIcon icon={faChartSimple} className="ms-1" />
                {t("لوحة البائع")}
              </Link>
            ) : firstListing ? (
              <Link
                to={`/chat?product=${firstListing.id}`}
                className="text-decoration-none rounded-pill px-3 py-2 fw-semibold text-white"
                style={{ backgroundColor: "var(--secondary-color)" }}
              >
                <FontAwesomeIcon icon={faComments} className="ms-1" />
                {t("تواصل مع البايع")}
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <p className="fw-bold mb-3" style={{ color: "var(--brand-ink)" }}>
        {t("إعلانات {name}", { name: seller.name })}
      </p>

      {listings.length === 0 ? (
        <p style={{ color: "var(--ink-muted)" }}>
          {seller.blocked
            ? t("الحساب ده موقوف، فإعلاناته مش معروضة.")
            : t("مفيش إعلانات معروضة للبايع ده دلوقتي.")}
        </p>
      ) : (
        <div className={SCategory.offersContainer}>
          {listings.map((product) => (
            <div className={SCategory.card} key={product.productId}>
              <ProductItem product={product} />
            </div>
          ))}
        </div>
      )}
    </main>
  );
};

export default Seller;
