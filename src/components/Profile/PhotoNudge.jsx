import { useState } from "react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCamera, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useI18n } from "../../i18n";

// A signed-in person with no picture gets one calm line at the top of the
// site, on every page but the two places that already ask for it (the profile
// page has its own card, and the admin panel is not the place for it).
//
// It is a reminder, not a wall: nothing is blocked, and «مش دلوقتي» puts it
// away for this visit. It comes back next time, because the picture is still
// missing - which is the whole point. The moment an upload saves, the store
// carries the new picture and this stops rendering everywhere.
const PhotoNudge = () => {
  const { t } = useI18n();
  const user = useSelector((state) => state.auth.user);
  const location = useLocation();
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(false);

  if (!user || user.image || hidden) return null;

  const path = location.pathname || "";
  if (path.startsWith("/profile") || path.startsWith("/admin")) return null;

  return (
    <div className="container mt-2">
      <div
        className="d-flex align-items-center gap-2 rounded-3 px-3 py-2"
        style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
        role="status"
      >
        <FontAwesomeIcon
          icon={faCamera}
          style={{ color: "var(--gold-ink)" }}
        />
        <div className="flex-grow-1" style={{ fontSize: "0.85rem" }}>
          <span className="fw-bold" style={{ color: "var(--brand-ink)" }}>
            {t("ناقصك صورة شخصية")}
          </span>
          <span className="d-none d-sm-inline" style={{ color: "var(--ink-muted)" }}>
            {" — "}
            {t("ضيفها عشان اللي بتتعامل معاه يعرف مين انت.")}
          </span>
        </div>
        <button
          type="button"
          onClick={() => navigate("/profile/data")}
          className="btn btn-sm border-0 rounded-pill text-white px-3 py-1 fw-semibold flex-shrink-0"
          style={{ backgroundColor: "var(--secondary-color)" }}
        >
          {t("أضف صورة")}
        </button>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label={t("مش دلوقتي")}
          title={t("مش دلوقتي")}
          className="btn btn-sm border-0 bg-transparent px-1 flex-shrink-0"
          style={{ color: "var(--ink-muted)" }}
        >
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </div>
    </div>
  );
};

export default PhotoNudge;
