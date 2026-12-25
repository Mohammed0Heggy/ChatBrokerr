import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faStar } from "@fortawesome/free-solid-svg-icons";

const LastReview = ({ items = [] }) => (
  <div
    className="bg-white rounded-4 p-3 h-100"
    style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
  >
    <p className="fw-bold mb-3" style={{ color: "var(--ink-strong)" }}>
      آخر التقييمات
    </p>
    {items.length === 0 ? (
      <p className="text-sec fw-semibold mb-0" style={{ fontSize: "0.85rem" }}>
        مفيش تقييمات على الإعلان ده.
      </p>
    ) : (
      <div className="d-flex flex-column gap-3">
        {items.map((review, index) => (
          <div key={`${review.author_name}-${index}`}>
            <div className="d-flex justify-content-between align-items-center gap-2">
              <p className="mb-0 fw-bold" style={{ fontSize: "0.85rem", color: "var(--ink-strong)" }}>
                {review.author_name || "مستخدم"}
              </p>
              <span className="fw-bold" style={{ fontSize: "0.8rem", color: "#F5A623" }}>
                <FontAwesomeIcon icon={faStar} className="ms-1" />
                {review.rate}
              </span>
            </div>
            {review.description && (
              <p className="mb-0" style={{ fontSize: "0.82rem", color: "var(--ink)" }}>
                {review.description}
              </p>
            )}
            <p className="mb-0" style={{ fontSize: "0.72rem", color: "var(--ink-faint)" }}>
              {new Date(review.created_at).toLocaleDateString("ar-EG")}
            </p>
          </div>
        ))}
      </div>
    )}
  </div>
);

export default LastReview;
