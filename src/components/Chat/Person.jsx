import { memo } from "react";
import classes from "./Person.module.css";
import Avatar from "../Avatar";
import { useI18n } from "../../i18n";

const timeOf = (value, locale) => {
  if (!value) return "";
  try {
    return new Date(value).toLocaleTimeString(locale, {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (err) {
    return "";
  }
};

const Person = ({ conversation, active, setActive, onToggleAside }) => {
  const { t, locale } = useI18n();
  const { other, lastMessage, unread } = conversation;
  return (
    <div
      onClick={() => {
        setActive(conversation.id);
        onToggleAside();
      }}
      className={`transition-main cursor-pointer px-3 w-100 ${classes.person} ${
        active?.id === conversation.id ? classes.active : ""
      } d-flex gap-3 align-items-center`}
    >
      <div
        style={{
          minWidth: "60px",
          width: "60px",
          minHeight: "60px",
          height: "60px",
        }}
        className="position-relative"
      >
        <Avatar
          src={other.image}
          name={other.name}
          className="rounded-circle d-block w-100 h-100"
        />
      </div>
      <div className="py-2 flex-grow-1 overflow-hidden">
        <h6 className="text-secondary mt-1" style={{ fontSize: "1.1rem" }}>
          {other.name}
        </h6>
        <p
          className="text-truncate opacity-75 mb-0"
          style={{ color: "var(--address-color)", fontSize: "0.9rem" }}
        >
          {lastMessage ? lastMessage.text : t("ابدأ الكلام")}
        </p>
      </div>
      <div className="d-flex flex-column align-items-end">
        <h6 className="opacity-75" style={{ fontSize: "0.8rem" }}>
          {timeOf(lastMessage?.at, locale)}
        </h6>
        {unread > 0 && (
          <span
            className={`rounded-circle ms-1 bg-sec text-white d-inline-block text-center`}
            style={{ minWidth: "18px", minHeight: "18px", fontSize: "0.6rem" }}
          >
            {unread}
          </span>
        )}
      </div>
    </div>
  );
};

export default memo(Person);
