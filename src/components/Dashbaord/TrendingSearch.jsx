import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faHeart } from "@fortawesome/free-solid-svg-icons";
import { useI18n } from "../../i18n";

// A short list beside the chart. The admin panel used it for «الأكثر مفضلة في
// نفس القسم»; the seller dashboard uses the same block for their own most
// viewed listings, so the title, the metric and the link are props now.
const TopListings = ({
  items = [],
  title,
  metric = "favorites",
  to = (id) => `/admin/product/${id}`,
}) => {
  const { t } = useI18n();
  const isViews = metric === "views";
  const heading = title || t("الأكثر مفضلة في نفس القسم");
  const empty =
    metric === "views"
      ? t("لسه محدش شاف إعلاناتك.")
      : t("مفيش إعلانات تانية في القسم ده.");

  return (
    <div
      className="bg-white rounded-4 p-3 h-100"
      style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
    >
      <p className="fw-bold mb-3" style={{ color: "var(--ink-strong)" }}>
        {heading}
      </p>
      {items.length === 0 ? (
        <p className="text-sec fw-semibold mb-0" style={{ fontSize: "0.85rem" }}>
          {empty}
        </p>
      ) : (
        <ul className="list-unstyled mb-0 d-flex flex-column gap-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="d-flex justify-content-between align-items-center gap-2"
            >
              <Link
                to={to(item.id)}
                className="text-decoration-none fw-semibold text-truncate"
                style={{ fontSize: "0.85rem", color: "var(--ink-strong)" }}
              >
                {item.title}
              </Link>
              <span
                className="fw-bold text-nowrap"
                style={{ fontSize: "0.8rem", color: isViews ? "#0f7c8c" : "#E0245E" }}
              >
                <FontAwesomeIcon icon={isViews ? faEye : faHeart} className="ms-1" />
                {isViews ? item.views : item.favorites}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default TopListings;
