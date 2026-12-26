import { faStar } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import React from "react";
import { useI18n } from "../../i18n";
import Avatar from "../Avatar";

const SingleReview = ({ review }) => {
  const { t } = useI18n();
  return (
    <div
      className="rounded-3 mt-3 px-3 py-2"
      style={{ backgroundColor: "var(--surface-3)" }}
    >
      <div className="d-flex gap-2 align-items-center">
        <div
          className="rounded-circle overfow-hidden"
          style={{ width: "30px", height: "30px" }}
        >
          <Avatar
            name={review.authorName}
            className="w-100 h-100 d-block"
            style={{ borderRadius: "50%" }}
            fontSize="0.85rem"
          />
        </div>
        <h6 className="text-main">{review.authorName}</h6>
      </div>
      <div className="d-flex gap-2 align-items-center">
        <div
          className="d-flex align-items-center"
          style={{ gap: "2px", fontSize: "0.7rem" }}
        >
          {[...Array(5).keys()].map((i) => (
            <FontAwesomeIcon
              key={i}
              icon={faStar}
              className={`${
                i < review.rate ? "text-warning" : "text-secondary"
              }`}
            />
          ))}
        </div>
        {/* «عملية شراء معتمدة» اتشالت: التقييم في الجدول مربوط باسم بس،
            مفيش أوردر وراه نقدر نثبت بيه إنه شراء حقيقي. */}
        {review.verified ? (
          <span
            className="text-danger fw-semibold d-block"
            style={{ fontSize: "0.9rem" }}
          >
            {t("عملية شراء معتمدة")}
          </span>
        ) : null}
      </div>
      <h6>{review.title}</h6>
      <p style={{ fontSize: "0.95rem", color: "var(--address-color)" }}>
        {review.description}
      </p>
      <button
        style={{ fontSize: "0.8rem" }}
        className="d-block me-auto text-secondary border-0 bg-transparent"
      >
        {t("أبلغ عن إساءة")}
      </button>
    </div>
  );
};

export default SingleReview;
