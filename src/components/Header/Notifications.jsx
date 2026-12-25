import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import NotificationItem from "./NotificationItem";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { subscribeToTable } from "../../supabase/realtime";
import { useI18n } from "../../i18n";

const Notifications = ({ className, style, mobile, onUnreadChange }) => {
  const { t } = useI18n();
  // Read through a ref so switching the language does not reload the list.
  const tRef = useRef(t);
  tRef.current = t;
  const navigate = useNavigate();
  const authedUser = useSelector((state) => state.auth.user);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`${backend}/notifications`);
    const data = await res.json();
    if (!res.ok)
      throw new Error(data.message || tRef.current("مش قادر أجيب الإشعارات"));
    setNotifications(data.data || []);
    if (onUnreadChange) onUnreadChange(data.unread || 0);
  }, [onUnreadChange]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!authedUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        await load();
      } catch (err) {
        if (alive) setError(err.message || tRef.current("حصل خطأ"));
      }
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [authedUser, load, t]);

  // A new notification lands without a refresh.
  useEffect(() => {
    if (!authedUser) return () => {};
    const stop = subscribeToTable("notifications", () => {
      load().catch(() => {});
    });
    return stop;
  }, [authedUser, load]);

  const markAllRead = async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
    if (onUnreadChange) onUnreadChange(0);
    await fetch(`${backend}/notifications/read-all`, { method: "POST" }).catch(
      () => {}
    );
  };

  const open = async (notification) => {
    if (!notification.read) {
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notification.id ? { ...item, read: true } : item
        )
      );
      if (onUnreadChange) onUnreadChange(-1);
      fetch(`${backend}/notifications/${notification.id}/read`, {
        method: "POST",
      }).catch(() => {});
    }
    if (notification.link) navigate(notification.link);
  };

  return (
    <div style={style} className={`d-flex flex-column bg-white ${className}`}>
      {!mobile && (
        <span
          style={{
            right: "10px",
            border: "10px solid transparent",
            borderBottomColor: "var(--line)",
          }}
          className="d-block position-absolute bottom-100"
        ></span>
      )}
      <div className="d-flex justify-content-center align-items-center gap-2 px-3">
        <h5 style={{ color: "var(--ink)", margin: 0 }}>{t("الإشعارات")}</h5>
        <button
          onClick={markAllRead}
          style={{ border: "1px solid var(--main-color)" }}
          className="d-block text-main my-3 me-auto btn"
        >
          {t("علم الكل كمقروء")}
        </button>
      </div>
      <div
        style={{ maxHeight: mobile ? "100%" : "400px" }}
        className="flex-grow-1 overflow-auto scrollbar-none"
      >
        {loading ? (
          <Spinner
            side={30}
            color="var(--secondary-color)"
            className="mx-auto my-4"
          />
        ) : error ? (
          <p
            className="text-danger fw-semibold text-center px-3"
            style={{ fontSize: "0.9rem" }}
          >
            {error}
          </p>
        ) : notifications.length === 0 ? (
          <p
            className="text-sec fw-semibold text-center px-3 my-4"
            style={{ fontSize: "0.9rem" }}
          >
            {t("مفيش إشعارات لسه.")}
          </p>
        ) : (
          notifications.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
              onOpen={open}
            />
          ))
        )}
      </div>
    </div>
  );
};

export default memo(Notifications);
