// «موثّق» — one badge, used everywhere a seller's name appears.
//
// The flag comes from profiles.is_verified, which only an admin can set
// (supabase/admin-verification-notifications-20261220.sql). A listing card
// carries it as sellerVerified, the product page as seller.verified.
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { useI18n } from "../i18n";
import { C } from "./Admin/adminStyles";

const SIZES = {
  sm: { fontSize: "0.68rem", padding: "0.1rem 0.4rem", gap: "0.2rem" },
  md: { fontSize: "0.78rem", padding: "0.18rem 0.55rem", gap: "0.3rem" },
};

// `iconOnly` is for tight places (a card corner, a chat header) where the
// word would wrap. The title carries the meaning for a screen reader and a
// hover, so nothing is lost.
const VerifiedBadge = ({ size = "sm", iconOnly = false, className = "" }) => {
  const { t } = useI18n();
  const scale = SIZES[size] || SIZES.sm;
  return (
    <span
      className={className}
      title={t("موثّق")}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: scale.gap,
        fontSize: scale.fontSize,
        padding: scale.padding,
        borderRadius: 999,
        background: "var(--success-bg)",
        color: C.green,
        fontWeight: 800,
        whiteSpace: "nowrap",
        verticalAlign: "middle",
      }}
    >
      <FontAwesomeIcon icon={faCircleCheck} />
      {!iconOnly && <span>{t("موثّق")}</span>}
    </span>
  );
};

export default VerifiedBadge;
