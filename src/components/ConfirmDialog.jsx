import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleQuestion } from "@fortawesome/free-regular-svg-icons";
import { useI18n } from "../i18n";

// A small yes/no dialog. Kept local and dependency-free so it can be dropped
// next to any button that needs one (sign-out today, delete later).
const ConfirmDialog = ({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) => {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onCancel}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 3000,
        backgroundColor: "rgba(8, 50, 75, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-4 p-4 text-center"
        style={{ maxWidth: "360px", width: "100%" }}
      >
        <FontAwesomeIcon
          icon={faCircleQuestion}
          style={{ fontSize: "2rem", color: "var(--gold-ink)" }}
        />
        <h6 className="text-main fw-bold mt-3 mb-2">{title}</h6>
        {message && (
          <p className="text-sec fw-semibold mb-4" style={{ fontSize: "0.9rem" }}>
            {message}
          </p>
        )}
        <div className="d-flex gap-2 justify-content-center">
          <button
            type="button"
            onClick={onConfirm}
            className="border-0 rounded-2 py-2 px-4 fw-semibold text-white flex-grow-1"
            style={{ backgroundColor: "var(--main-color)" }}
          >
            {confirmLabel || t("أيوه")}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="border-0 rounded-2 py-2 px-4 fw-semibold text-main flex-grow-1"
            style={{ backgroundColor: "var(--surface-3)" }}
          >
            {cancelLabel || t("إلغاء")}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
