// Where the deal stands, in order.
//
// The rows come from public.order_events, which the database has been writing
// on every move since stage 1 (append-only). order_json now carries them, so
// this needs no extra request.
import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircle, faClockRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { useI18n } from "../../i18n";
import { statusLabel } from "./orderStatus";

const TONE = {
  agreed: "var(--secondary-color)",
  paid: "#1b7f4b",
  completed: "#1b7f4b",
  disputed: "#c62828",
  cancelled: "#9aa0a6",
  created: "#9aa0a6",
};

const when = (value) => {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString("ar-EG", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (err) {
    return "";
  }
};

const OrderTimeline = ({ events, limit = 3 }) => {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const list = Array.isArray(events) ? events : [];
  if (!list.length) return null;

  const shown = open ? list : list.slice(-limit);

  return (
    <div style={{ marginTop: "0.55rem", borderTop: "1px dashed #EADFD2", paddingTop: "0.5rem" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.35rem",
          color: "var(--main-color)",
          fontWeight: 800,
          fontSize: "0.78rem",
          marginBottom: "0.35rem",
        }}
      >
        <FontAwesomeIcon icon={faClockRotateLeft} />
        {t("مسار الصفقة")}
      </div>

      <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {shown.map((event) => (
          <li
            key={event.id}
            style={{ display: "flex", gap: "0.45rem", alignItems: "flex-start", padding: "0.15rem 0" }}
          >
            <FontAwesomeIcon
              icon={faCircle}
              style={{ fontSize: "0.4rem", marginTop: "0.45rem", color: TONE[event.to_status] || "#9aa0a6" }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontSize: "0.8rem", fontWeight: 700, color: "#424750" }}>
                {statusLabel(t, event.to_status)}
                {event.actor ? (
                  <span style={{ fontWeight: 500, color: "#7a6a55" }}> · {event.actor}</span>
                ) : null}
              </p>
              {event.reason ? (
                <p style={{ margin: 0, fontSize: "0.75rem", color: "#7a6a55" }}>{event.reason}</p>
              ) : null}
              <p style={{ margin: 0, fontSize: "0.7rem", color: "#9aa0a6" }}>{when(event.at)}</p>
            </div>
          </li>
        ))}
      </ol>

      {list.length > limit && (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          style={{
            border: 0,
            background: "transparent",
            color: "var(--main-color)",
            fontWeight: 700,
            fontSize: "0.75rem",
            padding: "0.2rem 0",
            cursor: "pointer",
          }}
        >
          {open ? t("اعرض أقل") : t("كل الحركات ({count})", { count: list.length })}
        </button>
      )}
    </div>
  );
};

export default OrderTimeline;
