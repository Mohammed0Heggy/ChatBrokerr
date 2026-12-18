import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeart } from "@fortawesome/free-solid-svg-icons";

const TrendingSearch = ({ items = [] }) => (
  <div
    className="bg-white rounded-4 p-3 h-100"
    style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
  >
    <p className="fw-bold mb-3" style={{ color: "#1f2937" }}>
      الأكثر مفضلة في نفس القسم
    </p>
    {items.length === 0 ? (
      <p className="text-sec fw-semibold mb-0" style={{ fontSize: "0.85rem" }}>
        مفيش إعلانات تانية في القسم ده.
      </p>
    ) : (
      <ul className="list-unstyled mb-0 d-flex flex-column gap-2">
        {items.map((item) => (
          <li key={item.id} className="d-flex justify-content-between align-items-center gap-2">
            <Link
              to={`/admin/product/${item.id}`}
              className="text-decoration-none fw-semibold text-truncate"
              style={{ fontSize: "0.85rem", color: "#1f2937" }}
            >
              {item.title}
            </Link>
            <span className="fw-bold" style={{ fontSize: "0.8rem", color: "#E0245E" }}>
              <FontAwesomeIcon icon={faHeart} className="ms-1" />
              {item.favorites}
            </span>
          </li>
        ))}
      </ul>
    )}
  </div>
);

export default TrendingSearch;
