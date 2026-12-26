import { faClock } from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faHandshake,
  faShieldHalved,
  faHeadset,
  faFlag,
  faTag,
  faHeart,
  faComment,
  faRotateRight,
} from "@fortawesome/free-solid-svg-icons";
import { memo } from "react";
import classes from "./NotificationItem.module.css";
import Avatar from "../Avatar";
import { useI18n } from "../../i18n";

const timeAgo = (value, t, locale) => {
  if (!value) return "";
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return t("الآن");
  if (minutes < 60) return t("منذ {count} دقيقة", { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("منذ {count} ساعة", { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 30) return t("منذ {count} يوم", { count: days });
  return new Date(value).toLocaleDateString(locale);
};

// A notification about a deal, a verification or a message to the admin has no
// other person behind it, so the picture slot carries the kind instead of a
// blank avatar.
const KIND_ICON = {
  order: { icon: faHandshake, color: "var(--success)", background: "var(--success-bg)" },
  verification: { icon: faShieldHalved, color: "var(--success)", background: "var(--success-bg)" },
  admin: { icon: faHeadset, color: "var(--brand-ink)", background: "var(--gold-wash)" },
  report: { icon: faFlag, color: "var(--danger)", background: "var(--danger-bg)" },
  discount: { icon: faTag, color: "var(--gold-ink)", background: "var(--gold-wash)" },
  favorite: { icon: faHeart, color: "var(--danger)", background: "var(--danger-bg)" },
  message: { icon: faComment, color: "var(--brand-ink)", background: "var(--surface-3)" },
  rental: { icon: faRotateRight, color: "var(--brand-ink)", background: "var(--surface-3)" },
};

const NotificationItem = ({ notification, onOpen }) => {
  const { t, locale } = useI18n();
  return (
    <div
      onClick={() => onOpen(notification)}
      className={`${
        notification.read ? "" : classes.unread
      } transition-main cursor-pointer d-flex gap-2 px-3 py-2 position-relative ${
        classes.notification
      }`}
    >
      <div className={`${classes.avatar} rounded-circle overflow-hidden`}>
        {notification.actor ? (
          <Avatar
            src={notification.actor.image}
            name={notification.actor.name}
            className="w-100 h-100"
          />
        ) : (
          <span
            className="w-100 h-100 d-flex align-items-center justify-content-center"
            style={{
              color: (KIND_ICON[notification.kind] || KIND_ICON.message).color,
              background: (KIND_ICON[notification.kind] || KIND_ICON.message).background,
            }}
          >
            <FontAwesomeIcon
              icon={(KIND_ICON[notification.kind] || KIND_ICON.message).icon}
              style={{ fontSize: "0.85rem" }}
            />
          </span>
        )}
      </div>
      <div className="flex-grow-1">
        <div className="d-flex mb-2 gap-1 justify-content-between align-items-center">
          <h6 style={{ color: "var(--ink)" }} className="mb-0">
            {notification.title}
          </h6>
          <div
            style={{ color: "var(--address-color)" }}
            className="text-nowrap d-flex align-items-center gap-1"
          >
            <FontAwesomeIcon icon={faClock} />
            <span className="d-block">{timeAgo(notification.at, t, locale)}</span>
          </div>
        </div>
        {notification.body && (
          <p className={`overflow-hidden ${classes.text}`} title={notification.body}>
            {notification.body}
          </p>
        )}
      </div>
      <span
        style={{ height: "1px" }}
        className="d-block position-absolute top-100 start-50 translate-middle bg-secondary w-25"
      ></span>
    </div>
  );
};

export default memo(NotificationItem);
