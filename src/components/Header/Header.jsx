import classes from "./Header.module.css";
import {
  faBell,
  faHeart,
  faMessage,
  faSquarePlus,
  faUser,
} from "@fortawesome/free-regular-svg-icons";
import {
  faShoppingCart,
  faRightFromBracket,
  faGlobe,
  faHandshake,
  faChartSimple,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import Categories from "./Categories";
import { useDispatch, useSelector } from "react-redux";
import { fetchFavorites } from "../../store/favoritesSlice";
import { logout } from "../../store/auth-slice";
import Notifications from "./Notifications";
import SearchBox from "./SearchBox";
import { backend } from "../../App";
import ConfirmDialog from "../ConfirmDialog";
import { subscribeToTable } from "../../supabase/realtime";
import { useI18n } from "../../i18n";

const Header = () => {
  const { t, lang, toggleLang } = useI18n();
  const [, setParams] = useSearchParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const authedUser = useSelector((state) => state.auth.user);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const handleLogout = async () => {
    setConfirmLogout(false);
    await fetch(`${backend}/users/logout`, { method: "POST" }).catch(() => {});
    dispatch(logout());
    navigate("/");
  };
  const favoritesCount = useSelector((state) => state.favorites.list.length);
  const cartCount = useSelector((state) => state.cart.items.length);
  // The number gives one small pulse when it changes, so adding to the cart is
  // visible even with the badge out of the corner of the eye.
  const [badgePulse, setBadgePulse] = useState(false);
  const lastCount = useRef(cartCount);
  useEffect(() => {
    if (lastCount.current === cartCount) return undefined;
    lastCount.current = cartCount;
    setBadgePulse(true);
    const timer = setTimeout(() => setBadgePulse(false), 420);
    return () => clearTimeout(timer);
  }, [cartCount]);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notificationsVanishing, setNotificationsVanishing] = useState(false);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  // The favourites list lives in the store, so it has to be filled once after
  // a refresh — otherwise the header count reads 0 until the page is opened.
  useEffect(() => {
    if (authedUser) dispatch(fetchFavorites());
  }, [authedUser, dispatch]);

  useEffect(() => {
    if (!authedUser) {
      setUnread(0);
      return () => {};
    }
    let alive = true;
    const load = () => {
      fetch(`${backend}/notifications`)
        .then((res) => res.json())
        .then((data) => {
          if (alive) setUnread(data.unread || 0);
        })
        .catch(() => {});
    };
    load();
    const stop = subscribeToTable("notifications", load);
    return () => {
      alive = false;
      stop();
    };
  }, [authedUser]);

  useEffect(() => {
    if (!authedUser) {
      setUnreadMessages(0);
      return () => {};
    }
    let alive = true;
    const loadUnreadMessages = () => {
      fetch(`${backend}/conversations`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!alive || !data || !Array.isArray(data.data)) return;
          const count = data.data.reduce(
            (sum, conversation) => sum + (Number(conversation.unread) || 0),
            0
          );
          setUnreadMessages(count);
        })
        .catch(() => {});
    };
    loadUnreadMessages();
    window.addEventListener("chatbroker:message-notification", loadUnreadMessages);
    return () => {
      alive = false;
      window.removeEventListener("chatbroker:message-notification", loadUnreadMessages);
    };
  }, [authedUser, location.pathname]);

  const handleNotificationsClosure = () => {
    setNotificationsVanishing(true);
    setTimeout(() => {
      setNotificationsVisible(false);
      setNotificationsVanishing(false);
    }, 200);
  };

  useEffect(() => {
    window.addEventListener("click", handleNotificationsClosure);
    return () =>
      window.removeEventListener("click", handleNotificationsClosure);
  }, []);

  const handleToggleNotifications = () => {
    if (authedUser)
      if (notificationsVisible) handleNotificationsClosure();
      else setNotificationsVisible(true);
    else
      setParams((prev) => {
        prev.set("auth", "login");
        return prev;
      });
  };

  return (
    <header className="bg-white z-1 position-relative">
      <div
        className={`d-flex align-items-center py-3 border-bottom ${classes["main-header"]}`}
      >
        <Link
          to="/"
          className="ms-3 fw-semibold text-nowrap fs-4 text-decoration-none"
        >
          <span className="text-sec">Chat </span>
          <span className="text-main">Broker</span>
        </Link>
        <button
          type="button"
          onClick={toggleLang}
          aria-label={lang === "ar" ? "English" : "عربي"}
          className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
        >
          <FontAwesomeIcon icon={faGlobe} className="fs-5" />
          <span
            className={`d-none d-xl-inline-block ${classes.label} ${classes["label-narrow"]}`}
          >
            {lang === "ar" ? "English" : "عربي"}
          </span>
        </button>
        <div onClick={(e) => e.stopPropagation()} className="position-relative">
          <button
            onClick={handleToggleNotifications}
            className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          >
            <div className="position-relative">
              {unread > 0 && (
                <span
                  style={{ minWidth: "16px", fontSize: "0.6rem" }}
                  className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${
                    notificationsVisible ? "bg-sec" : "bg-main"
                  } ${classes.bullet}`}
                >
                  {unread > 9 ? "9+" : unread}
                </span>
              )}

              <FontAwesomeIcon icon={faBell} className="fs-5" />
            </div>
            <span className={`d-none d-lg-inline-block ${classes.label}`}>
              {t("الإشعارات")}
            </span>
          </button>
          {notificationsVisible && (
            <Notifications
              onUnreadChange={(value) =>
                setUnread((prev) =>
                  value < 0 ? Math.max(0, prev + value) : value
                )
              }
              className={`${classes.notifications} ${
                notificationsVanishing ? classes.vanishing : ""
              } position-absolute end-0 shadow rounded-2`}
            />
          )}
        </div>
        <SearchBox className={classes.search} />
        <Link
          to={authedUser ? "/new-product" : "?auth=login"}
          className={`px-lg-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
        >
          <span className={classes.label}>{t("إضافة منتج للحجز")}</span>
          <FontAwesomeIcon icon={faSquarePlus} className="fs-5" />
        </Link>
        <Link
          to={authedUser ? "/profile" : "?auth=login"}
          className={`px-2 py-1 text-decoration-none bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
        >
          <span className={`${classes.label} ${classes["user-name"]}`}>
            {authedUser ? authedUser.name : t("حسابي")}
          </span>
          <FontAwesomeIcon icon={faUser} className="fs-5" />
        </Link>
        {authedUser && (
          <Link
            to="/dashboard"
            className={`px-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          >
            <span className={`d-none d-xl-inline-block ${classes.label}`}>
              {t("إحصائياتي")}
            </span>
            <FontAwesomeIcon icon={faChartSimple} className="fs-5" />
          </Link>
        )}
        {authedUser && authedUser.isAdmin && (
          <Link
            to="/admin"
            className={`px-2 py-1 text-decoration-none text-nowrap fw-semibold ${classes.button}`}
          >
            <span className={classes.label}>{t("الإدارة")}</span>
          </Link>
        )}
        {authedUser && (
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            title={t("تسجيل الخروج")}
            className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          >
            <span
              className={`d-none d-xl-inline-block ${classes.label} ${classes["label-wide"]}`}
            >
              {t("تسجيل الخروج")}
            </span>
            <FontAwesomeIcon icon={faRightFromBracket} className="fs-5" />
          </button>
        )}
        <ConfirmDialog
          open={confirmLogout}
          title={t("تسجيل الخروج؟")}
          message={t("هتخرج من حسابك وهتحتاج تدخل تاني.")}
          confirmLabel={t("اخرج")}
          onConfirm={handleLogout}
          onCancel={() => setConfirmLogout(false)}
        />
        <Link
          className={`px-xl-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          to={authedUser ? "/chat" : "?auth=login"}
        >
          <span className={`d-none d-xl-inline-block ${classes.label}`}>
            {t("الدردشة")}
          </span>
          <div className="position-relative">
            {unreadMessages > 0 && (
              <span
                className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
              >
                {unreadMessages}
              </span>
            )}
            <FontAwesomeIcon icon={faMessage} className="fs-5" />
          </div>
        </Link>
        <Link
          className={`px-xl-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          to={authedUser ? "/orders" : "?auth=login"}
        >
          <span className={`d-none d-xl-inline-block ${classes.label}`}>
            {t("الصفقات")}
          </span>
          <FontAwesomeIcon icon={faHandshake} className="fs-5" />
        </Link>
        <Link
          className={`px-xl-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          to={authedUser ? "/favorites" : "?auth=login"}
        >
          <span className={`d-none d-xl-inline-block ${classes.label}`}>
            {t("المفضلة")}
          </span>
          <div className="position-relative">
            <span
              className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}${
                badgePulse ? " cb-badge-pulse" : ""
              }`}
            >
              {favoritesCount}
            </span>
            <FontAwesomeIcon icon={faHeart} className="fs-5" />
          </div>
        </Link>
        <Link
          to={authedUser ? "/cart" : "?auth=login"}
          className={`px-xl-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
        >
          <span className={`d-none d-xl-inline-block ${classes.label}`}>
            {t("عربة التسوق")}
          </span>
          <div className="position-relative">
            <span
              className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
            >
              {cartCount}
            </span>
            <FontAwesomeIcon icon={faShoppingCart} className="fs-5" />
          </div>
        </Link>
      </div>
      <Categories className="d-flex align-items-center overflow-auto gap-3" />
    </header>
  );
};

export default memo(Header);
