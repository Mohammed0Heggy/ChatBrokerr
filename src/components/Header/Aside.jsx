import {
  faArrowRight,
  faShoppingCart,
  faRightFromBracket,
  faGlobe,
  faHandshake,
  faChartSimple,
  faUserShield,
} from "@fortawesome/free-solid-svg-icons";
import classes from "./Header.module.css";
import {
  faBell,
  faHeart,
  faMessage,
  faSquarePlus,
  faUser,
} from "@fortawesome/free-regular-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Categories from "./Categories";
import { useDispatch, useSelector } from "react-redux";
import Notifications from "./Notifications";
import Modal from "../../UI/Modal";
import { fetchFavorites } from "../../store/favoritesSlice";
import { logout } from "../../store/auth-slice";
import { backend } from "../../App";
import ConfirmDialog from "../ConfirmDialog";
import { subscribeToTable } from "../../supabase/realtime";
import { useI18n } from "../../i18n";

const Aside = ({ onClick, closing }) => {
  const { t, lang, toggleLang } = useI18n();
  const authedUser = useSelector((state) => state.auth.user);
  const [notificationsVisible, setNotificationsVisible] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [unread, setUnread] = useState(0);
  const navigate = useNavigate();

  const dispatch = useDispatch();
  const favoriteProducts = useSelector((state) => state.favorites.list);

  const cartCount = useSelector((state) => state.cart.items.length);
  const handleLogout = async () => {
    setConfirmLogout(false);
    await fetch(`${backend}/users/logout`, { method: "POST" }).catch(() => {});
    dispatch(logout());
    navigate("/");
  };

  useEffect(() => {
    dispatch(fetchFavorites());
  }, [dispatch]);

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

  return (
    <>
    <Modal
      onClick={onClick}
      closing={closing}
      className={`${classes.aside} ${
        closing ? classes["slide-out"] : ""
      } py-3 bg-white position-fixed top-0 end-0 overflow-hidden h-100`}
    >
      <div
        className={`transition-main position-relative h-100 ${
          notificationsVisible ? "start-100" : "start-0"
        } d-flex`}
        style={{ width: "200%" }}
      >
        <div className={`w-50 overflow-auto ${classes.main}`}>
          <Link
            to={authedUser ? "/profile" : "?auth=login"}
            className={`px-3 my-2 py-1 text-decoration-none bg-transparent fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
          >
            <FontAwesomeIcon icon={faUser} className="fs-5" />
            <span>{authedUser ? authedUser.name : t("حسابي")}</span>
          </Link>
          {authedUser && (
            <Link
              to="/dashboard"
              className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
            >
              <FontAwesomeIcon icon={faChartSimple} className="fs-5" />
              <span>{t("إحصائياتي")}</span>
            </Link>
          )}
          {authedUser && authedUser.isAdmin && (
            <Link
              to="/admin"
              className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
            >
              <FontAwesomeIcon icon={faUserShield} className="fs-5" />
              <span>{t("الإدارة")}</span>
            </Link>
          )}
          {authedUser && (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className={`px-3 my-2 py-1 bg-transparent fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
            >
              <FontAwesomeIcon icon={faRightFromBracket} className="fs-5" />
              <span>{t("تسجيل الخروج")}</span>
            </button>
          )}
          <Link
            to={authedUser ? "/new-product" : "?auth=login"}
            className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
          >
            <FontAwesomeIcon icon={faSquarePlus} className="fs-5" />
            <span>{t("إضافة منتج للحجز")}</span>
          </Link>
          <button
            onClick={() =>
              authedUser
                ? setNotificationsVisible((prev) => !prev)
                : navigate("?auth=login")
            }
            className={`px-3 my-2 py-1 bg-transparent fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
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
            <span>{t("الإشعارات")}</span>
          </button>
          <Link
            className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
            to={authedUser ? "/chat" : "?auth=login"}
          >
            <div className="position-relative">
              <span
                className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
              >
                0
              </span>
              <FontAwesomeIcon icon={faMessage} className="fs-5" />
            </div>
            <span>{t("الدردشة")}</span>
          </Link>
          <Link
            className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
            to={authedUser ? "/orders" : "?auth=login"}
          >
            <FontAwesomeIcon icon={faHandshake} className="fs-5" />
            <span>{t("الصفقات")}</span>
          </Link>
          <Link
            className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
            to={authedUser ? "/favorites" : "?auth=login"}
          >
            <div className="position-relative">
              <span
                className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
              >
                {favoriteProducts.length}
              </span>
              <FontAwesomeIcon icon={faHeart} className="fs-5" />
            </div>
            <span>{t("المفضلة")}</span>
          </Link>
          <Link
            to={authedUser ? "/cart" : "?auth=login"}
            className={`px-3 my-2 py-1 text-decoration-none fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
          >
            <div className="position-relative">
              <span
                className={`position-absolute top-0 end-0 rounded-circle text-white d-flex justify-content-center align-items-center ${classes.amount}`}
              >
                {cartCount}
              </span>
              <FontAwesomeIcon icon={faShoppingCart} className="fs-5" />
            </div>
            <span>{t("عربة التسوق")}</span>
          </Link>
          <button
            type="button"
            onClick={toggleLang}
            aria-label={lang === "ar" ? "English" : "عربي"}
            className={`px-3 my-2 py-1 bg-transparent fw-semibold d-flex align-items-center gap-2 text-nowrap border-0 ${classes.button}`}
          >
            <FontAwesomeIcon icon={faGlobe} className="fs-5" />
            <span>{lang === "ar" ? "English" : "عربي"}</span>
          </button>
          <div>
            <h4
              style={{ color: "var(--secondary-color)" }}
              className="mx-3 mt-4 mb-0"
            >
              {t("الفئات")}
            </h4>
            <Categories />
          </div>
        </div>
        <div className="w-50">
          <button
            onClick={() => setNotificationsVisible(false)}
            className="btn text-main border-0"
          >
            <FontAwesomeIcon icon={faArrowRight} />
          </button>
          {notificationsVisible && (
            <Notifications className="h-100" mobile />
          )}
        </div>
      </div>
    </Modal>
    <ConfirmDialog
      open={confirmLogout}
      title={t("تسجيل الخروج؟")}
      message={t("هتخرج من حسابك وهتحتاج تدخل تاني.")}
      confirmLabel={t("اخرج")}
      onConfirm={handleLogout}
      onCancel={() => setConfirmLogout(false)}
    />
    </>
  );
};

export default memo(Aside);
