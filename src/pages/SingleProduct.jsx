import React, { memo, useEffect, useState } from "react";
import ProductDetails from "../components/Product/ProductDetails";
import ProductPreview from "../components/Product/ProductPreview";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faComments } from "@fortawesome/free-regular-svg-icons";
import classes from "./SingleProduct.module.css";
import { backend } from "../App";
import { useParams } from "react-router";
import Spinner from "../UI/Spinner";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { useI18n } from "../i18n";
import VerifiedBadge from "../components/VerifiedBadge";
import {
  formatUntil,
  isOwnerOf,
  isRentedOut,
} from "../components/Product/ListingState";

const SingleProduct = () => {
  const { t, locale } = useI18n();
  const authedUser = useSelector((state) => state.auth.user);
  const [product, setProduct] = useState(null);
  const { productId } = useParams();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Your own listing: there is nobody to contact, so the seller card is not
  // rendered at all.
  const isOwner = isOwnerOf(product, authedUser);
  // Out on rent: the seller is not taking a new deal until the date passes, so
  // the chat is shut for the same time.
  const rented = isRentedOut(product);
  const rentUntil = rented ? formatUntil(product, locale) : "";

  console.log(product);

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
        fetch(`${backend}/products/${productId}/view`, { method: "POST" }).catch(
          () => {}
        );
      } catch (err) {
        console.log(err.message);
        setError(err.message);
      }
      setLoading(false);
    };
    getSingleProduct();
  }, [productId]);
  return (
    <main className="container my-4 d-flex gap-4 flex-wrap flex-xl-nowrap">
      {/* With the seller card gone, the two columns take the whole width
          instead of stopping at the 77% the three-column layout uses. */}
      <div
        className={`d-flex gap-4 flex-wrap w-100 flex-lg-nowrap ${classes.details}`}
        style={isOwner ? { maxWidth: "100%" } : undefined}
      >
        {loading ? (
          <Spinner
            side={50}
            color="var(--secondary-color)"
            className="mx-auto"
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
          <Spinner
            side={50}
            color="var(--secondary-color)"
            className="mx-auto"
          />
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
      {!isOwner && (
        <div className="flex-grow-1">
          {loading ? (
            <Spinner
              side={50}
              color="var(--secondary-color)"
              className="mx-auto"
            />
          ) : (
            <div
              style={{ border: "1px solid #707070" }}
              className="rounded-3 p-2"
            >
              <h5 className="text-main text-center">{t("للمزيد من البيانات")}</h5>
              <p
                className="text-sec text-center fw-semibold"
                style={{ fontSize: "0.8rem" }}
              >
                {t("تواصل مع البائع")}
              </p>
              <div
                style={{ height: "100px", border: "1px solid #707070" }}
                className="position-relative rounded-3 bg-light my-5"
              >
                <div
                  style={{
                    transform: "translateY(-50%)",
                    border: "1px solid #707070",
                  }}
                  className="bg-light text-main position-absolute end-0 rounded-pill d-flex align-items-center gap-2"
                >
                  <div
                    style={{ maxWidth: "33px", maxHeight: "33px" }}
                    className="rounded-circle overflow-hidden"
                  >
                    <img
                      src={product?.user.image}
                      className="w-100 h-100 object-fit-cover"
                      alt=""
                    />
                  </div>
                  <span
                    className="d-block ms-3 fw-semibold text-truncate d-flex align-items-center gap-1"
                    style={{ fontSize: "0.8rem" }}
                  >
                    <Link
                      to={`/seller/${product?.user?.id}`}
                      className="text-decoration-none text-reset"
                    >
                      {product?.user.name}
                    </Link>
                    {product?.user?.verified && <VerifiedBadge iconOnly />}
                  </span>
                </div>
                {rented ? (
                  <span
                    style={{ fontSize: "0.8rem", color: "#7a6a55" }}
                    className="fw-semibold bg-light border-0 text-nowrap rounded-2 px-2 py-1 position-absolute start-50 top-100 translate-middle"
                  >
                    {rentUntil
                      ? t("التواصل بيتفتح بعد {date}.", { date: rentUntil })
                      : t("التواصل بيتفتح لما الإيجار يخلص.")}
                  </span>
                ) : (
                  <Link
                    to={`/chat?product=${productId}`}
                    style={{ fontSize: "0.9rem" }}
                    className="text-white text-decoration-none bg-sec border-0 text-nowrap rounded-2 px-2 py-1 position-absolute start-50 top-100 translate-middle"
                  >
                    <FontAwesomeIcon icon={faComments} className="ms-1" />
                    {t("تواصل معي")}
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
};

export default memo(SingleProduct);
