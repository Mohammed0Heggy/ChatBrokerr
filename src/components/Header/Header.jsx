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
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Categories from "./Categories";
import { useDispatch, useSelector } from "react-redux";
import { fetchFavorites } from "../../store/favoritesSlice";
import { logout } from "../../store/auth-slice";
import Notifications from "./Notifications";
import SearchBox from "./SearchBox";
import { backend } from "../../App";
import { subscribeToTable } from "../../supabase/realtime";

const Header = () => {
  const [, setParams] = useSearchParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const authedUser = useSelector((state) => state.auth.user);

  const handleLogout = async () => {
    await fetch(`${backend}/users/logout`, { method: "POST" }).catch(() => {});
    dispatch(logout());
    navigate("/");
  };
  const favoritesCount = useSelector((state) => state.favorites.list.length);
  const cartCount = useSelector((state) =>
    state.cart.items.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0),
      0
    )
  );
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [notificationsVanishing, setNotificationsVanishing] = useState(false);
  const [unread, setUnread] = useState(0);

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
        className={`d-flex align-items-center gap-3 py-3 border-bottom ${classes["main-header"]}`}
      >
        <Link
          to="/"
          className="ms-3 fw-semibold text-nowrap fs-4 text-decoration-none"
        >
          <span className="text-sec">Chat </span>
          <span className="text-main">Broker</span>
        </Link>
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
            <span className="d-none d-lg-inline-block">الإشعارات</span>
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
          <span>إضافة منتج للحجز</span>
          <FontAwesomeIcon icon={faSquarePlus} className="fs-5" />
        </Link>
        <Link
          to={authedUser ? "/profile" : "?auth=login"}
          className={`px-2 py-1 text-decoration-none bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
        >
          <span>{authedUser ? authedUser.name : "حسابي"}</span>
          <FontAwesomeIcon icon={faUser} className="fs-5" />
        </Link>
        {authedUser && authedUser.isAdmin && (
          <Link
            to="/admin"
            className={`px-2 py-1 text-decoration-none text-nowrap fw-semibold ${classes.button}`}
          >
            الإدارة
          </Link>
        )}
        {authedUser && (
          <button
            type="button"
            onClick={handleLogout}
            title="تسجيل الخروج"
            className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          >
            <span className="d-none d-xl-inline-block">تسجيل الخروج</span>
            <FontAwesomeIcon icon={faRightFromBracket} className="fs-5" />
          </button>
        )}
        <Link
          className={`px-xl-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          to={authedUser ? "/chat" : "?auth=login"}
        >
          <span className="d-none d-xl-inline-block">الدردشة</span>
          <div className="position-relative">
            <span
              className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
            >
              0
            </span>
            <FontAwesomeIcon icon={faMessage} className="fs-5" />
          </div>
        </Link>
        <Link
          className={`px-xl-2 py-1 text-decoration-none d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
          to={authedUser ? "/favorites" : "?auth=login"}
        >
          <span className="d-none d-xl-inline-block">المفضلة</span>
          <div className="position-relative">
            <span
              className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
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
          <span className="d-none d-xl-inline-block">عربة التسوق</span>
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
