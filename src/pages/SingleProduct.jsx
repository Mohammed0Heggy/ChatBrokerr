import React, { memo, useEffect, useState } from "react";
import ProductDetails from "../components/Product/ProductDetails";
import ProductPreview from "../components/Product/ProductPreview";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faComments } from "@fortawesome/free-regular-svg-icons";
import { faStar, faEye, faShareNodes } from "@fortawesome/free-solid-svg-icons";
import { backend } from "../App";
import { useParams } from "react-router";
import Skeleton from "../components/Skeleton/Skeleton";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { useI18n } from "../i18n";
import VerifiedBadge from "../components/VerifiedBadge";
import { arabicDigits, money } from "../components/Home/Badge";
import AddToCartButton from "../components/Cart/AddToCartButton";
import {
  formatUntil,
  isOwnerOf,
  isRentedOut,
} from "../components/Product/ListingState";

const SingleProduct = () => {
  const { t, lang, locale } = useI18n();
  // Arabic-Indic digits belong to the Arabic page only: "Posted ١١ days ago"
  // was what an English visitor got.
  const digits = (value) => (lang === "ar" ? arabicDigits(value) : value);
  const authedUser = useSelector((state) => state.auth.user);
  const [product, setProduct] = useState(null);
  const { productId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // The seller behind the listing: their rating and how long they have been
  // here. It comes from the same public answer the seller page uses, and it
  // carries nothing but public fields.
  const [seller, setSeller] = useState(null);
  // How many people opened this listing, as the server just counted it.
  const [views, setViews] = useState(null);
  // Your own listing: there is nobody to contact, so the seller card is not
  // rendered at all.
  const isOwner = isOwnerOf(product, authedUser);
  // Out on rent: the seller is not taking a new deal until the date passes, so
  // the chat is shut for the same time.
  const rented = isRentedOut(product);
  const rentUntil = rented ? formatUntil(product, locale) : "";

  useEffect(() => {
    const getSingleProduct = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`${backend}/products/${productId}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        setProduct(data.data);
        // One view per visitor per listing per day, counted on the server. The
        // answer is not needed here: a failed count must not touch the page.
        fetch(`${backend}/products/${productId}/view`, { method: "POST" })
          .then((answer) => (answer.ok ? answer.json() : null))
          .then((counted) => {
            if (counted && typeof counted.views === "number") {
              setViews(counted.views);
            }
          })
          .catch(() => {});
      } catch (err) {
        setError(err.message);
      }
      setLoading(false);
    };
    getSingleProduct();
  }, [productId]);

  const sellerId = product?.user?.id;
  useEffect(() => {
    if (!sellerId) return undefined;
    let active = true;
    fetch(`${backend}/users/get_user_profile/${sellerId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && data.id) setSeller(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sellerId]);

  // «نُشر قبل ٣ أيام» — a buyer's first question about a classified ad.
  const postedAgo = (() => {
    const at = product?.postedAt;
    if (!at) return "";
    const days = Math.floor((Date.now() - new Date(at).getTime()) / 86400000);
    if (!Number.isFinite(days) || days < 0) return "";
    if (days === 0) return t("نُشر النهاردة");
    if (days === 1) return t("نُشر إمبارح");
    if (days < 30) return t("نُشر قبل {n} يوم", { n: digits(days) });
    const months = Math.floor(days / 30);
    return months === 1
      ? t("نُشر قبل شهر")
      : t("نُشر قبل {n} شهر", { n: digits(months) });
  })();

  const share = async () => {
    const url = window.location.href;
    const title = product?.title || "";
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        // They closed the sheet: nothing to do.
      }
    }
    window.open(
      `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`,
      "_blank",
      "noopener"
    );
  };

  const sellerSince = seller?.memberSince
    ? t("معانا من {date}", {
        date: new Date(seller.memberSince).toLocaleDateString(
          lang === "en" ? "en-GB" : "ar-EG",
          { year: "numeric", month: "long" }
        ),
      })
    : "";
  return (
    <main className="container my-4">
      {/* What a buyer asks first: how fresh is this, is anyone else looking,
          and can I send it to somebody. */}
      {!loading && !error && product ? (
        <div
          className="d-flex align-items-center gap-3 flex-wrap mb-3"
          style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}
        >
          {postedAgo ? <span>{postedAgo}</span> : null}
          {views != null ? (
            <span>
              <FontAwesomeIcon icon={faEye} className="ms-1" />
              {t("مشاهدات: {n}", { n: digits(views) })}
            </span>
          ) : null}
          <button
            type="button"
            onClick={share}
            className="btn btn-sm border-0 bg-transparent p-0 d-flex align-items-center gap-1"
            style={{ color: "var(--brand-ink)", fontWeight: 600 }}
          >
            <FontAwesomeIcon icon={faShareNodes} />
            {t("شارك الإعلان")}
          </button>
        </div>
      ) : null}
      {/* Two areas on a wide screen - the listing itself and the seller beside
          it - and the same order stacked on a phone. The widths come from the
          grid, not from a max-width on the content. */}
      <div className="row g-4 align-items-start" dir="rtl">
        <div className={isOwner ? "col-12" : "col-12 col-lg-8"}>
          <div className="d-flex gap-4 flex-column flex-lg-row">
        {loading ? (
          <Skeleton
            className="flex-grow-1"
            style={{
              aspectRatio: "4 / 3",
              width: "100%",
              minHeight: 200,
              borderRadius: 14,
            }}
          />
        ) : error ? (
          <p>No Images</p>
        ) : (
          <ProductPreview
            images={product.images}
            loading={loading}
            error={error}
            className="flex-grow-1"
          />
        )}
        {loading ? (
          <div className="flex-grow-1" style={{ minWidth: 0 }}>
            <Skeleton className="mb-2" style={{ height: "1.6rem", width: "80%" }} />
            <Skeleton className="mb-3" style={{ height: "1.2rem", width: "40%" }} />
            <Skeleton className="mb-2" />
            <Skeleton className="mb-2" />
            <Skeleton className="mb-3" style={{ width: "70%" }} />
            <Skeleton style={{ height: "2.6rem", borderRadius: 10 }} />
          </div>
        ) : error ? (
          <p>No Details</p>
        ) : (
          <ProductDetails
            details={product}
            loading={loading}
            error={error}
            className="flex-grow-1"
          />
        )}
          </div>
        </div>
        {!isOwner && (
          <div className="cb-seller-col col-12 col-lg-4">
          {loading ? (
            <div
              className="rounded-3 p-3"
              style={{ border: "1px solid var(--line-soft)", backgroundColor: "var(--surface-2)" }}
            >
              <div className="d-flex align-items-center gap-2 mb-3">
                <Skeleton
                  style={{ width: 46, height: 46, borderRadius: "50%" }}
                />
                <div className="flex-grow-1">
                  <Skeleton className="mb-1" style={{ width: "55%" }} />
                  <Skeleton style={{ width: "35%" }} />
                </div>
              </div>
              <Skeleton className="mb-2" style={{ width: "45%" }} />
              <Skeleton style={{ height: "2.4rem", borderRadius: 10 }} />
            </div>
          ) : (
            <div
              className="rounded-3 p-3"
              style={{ border: "1px solid var(--line-soft)", backgroundColor: "var(--surface-2)" }}
            >
              <div className="d-flex align-items-center gap-2">
                <div
                  className="rounded-circle overflow-hidden flex-shrink-0"
                  style={{ width: 46, height: 46, backgroundColor: "var(--gold-wash)" }}
                >
                  {product?.user?.image ? (
                    <img
                      src={product.user.image}
                      className="w-100 h-100 object-fit-cover"
                      alt=""
                    />
                  ) : (
                    <div
                      className="w-100 h-100 d-flex align-items-center justify-content-center fw-bold"
                      style={{ color: "var(--gold-ink)" }}
                    >
                      {(product?.user?.name || "?").trim().charAt(0)}
                    </div>
                  )}
                </div>
                <div className="flex-grow-1">
                  <Link
                    to={`/seller/${product?.user?.id}`}
                    className="fw-bold text-decoration-none d-flex align-items-center gap-1"
                    style={{ color: "var(--brand-ink)", fontSize: "0.95rem" }}
                  >
                    {product?.user.name}
                    {product?.user?.verified && <VerifiedBadge iconOnly />}
                  </Link>
                  <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>
                    {seller && seller.rating > 0 ? (
                      <span className="fw-semibold" style={{ color: "var(--gold-ink)" }}>
                        <FontAwesomeIcon icon={faStar} className="ms-1" />
                        {seller.rating}
                        <span className="fw-normal me-1" style={{ color: "var(--ink-muted)" }}>
                          ({seller.reviewsCount})
                        </span>
                      </span>
                    ) : (
                      <span>{t("لسه مفيش تقييم")}</span>
                    )}
                    {sellerSince ? <span> · {sellerSince}</span> : null}
                  </div>
                </div>
              </div>

              {seller ? (
                <p className="mb-2 mt-2" style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                  {t("إعلانات: {n}", { n: seller.listingsCount })}
                </p>
              ) : null}

              <Link
                to={`/seller/${product?.user?.id}`}
                className="d-block text-center rounded-2 py-2 fw-semibold text-decoration-none"
                style={{ backgroundColor: "var(--gold-wash)", color: "var(--brand-ink)", fontSize: "0.85rem" }}
              >
                {t("شوف كل إعلاناته")}
              </Link>

              {rented ? (
                <span
                  className="d-block text-center rounded-2 py-2 mt-2 fw-semibold"
                  style={{ backgroundColor: "var(--surface-2)", color: "var(--ink-muted)", fontSize: "0.85rem" }}
                >
                  {rentUntil
                    ? t("التواصل بيتفتح بعد {date}.", { date: rentUntil })
                    : t("التواصل بيتفتح لما الإيجار يخلص.")}
                </span>
              ) : (
                <Link
                  to={`/chat?product=${productId}`}
                  className="d-block text-center rounded-2 py-2 mt-2 fw-semibold text-white text-decoration-none"
                  style={{ backgroundColor: "var(--secondary-color)", fontSize: "0.85rem" }}
                >
                  <FontAwesomeIcon icon={faComments} className="ms-1" />
                  {t("تواصل معي")}
                </Link>
              )}
            </div>
          )}
        </div>
        )}
      </div>
      {/* A phone has no room for the buy button up in the page, so it follows
          the thumb. */}
      {!loading && !error && product ? (
        <>
          <div style={{ height: 84 }} className="d-lg-none" />
          <div
            className="cb-buy-bar d-lg-none position-fixed bottom-0 start-0 end-0 bg-white border-top d-flex align-items-center gap-2 px-3 py-2"
            style={{ zIndex: 1200 }}
          >
            <div className="cb-buy-bar-price flex-grow-1">
              <p className="mb-0 fw-bold" style={{ color: "var(--brand-ink)" }}>
                {money(product.price ?? product.amount)} {t("جنيه")}
              </p>
              <span style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                {product.city}
              </span>
            </div>
            <AddToCartButton
              product={product}
              className="cb-buy-bar-button px-3 text-nowrap flex-shrink-0"
            />
          </div>
        </>
      ) : null}
    </main>
  );
};

export default memo(SingleProduct);
