import {
  faChartSimple,
  faChevronDown,
  faHandshake,
  faRightFromBracket,
  faUser,
  faUserShield,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import classes from "./UserMenu.module.css";
import { backend } from "../../App";
import ConfirmDialog from "../ConfirmDialog";
import { logout } from "../../store/auth-slice";
import { useI18n } from "../../i18n";

// The account, in one place. The bar used to carry the name, the stats, the
// add-product link, the admin link and sign-out side by side, which is what
// made it long. They live behind the name now, and the name carries the
// person's own photo once they have uploaded one.
const UserMenu = () => {
  const { t } = useI18n();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [, setParams] = useSearchParams();
  const authedUser = useSelector((state) => state.auth.user);
  const [open, setOpen] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const box = useRef(null);

  // A click anywhere else, or Escape, closes it. The same click must not also
  // reach the notifications panel behind it, so the button stops it.
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (box.current && box.current.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Opening a page from the menu closes it.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  const handleLogout = async () => {
    setConfirmLogout(false);
    setOpen(false);
    await fetch(`${backend}/users/logout`, { method: "POST" }).catch(() => {});
    dispatch(logout());
    navigate("/");
  };

  if (!authedUser) {
    return (
      <button
        type="button"
        onClick={() =>
          setParams((prev) => {
            prev.set("auth", "login");
            return prev;
          })
        }
        className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.trigger}`}
      >
        <span className={`${classes.label} ${classes.name}`}>{t("حسابي")}</span>
        <FontAwesomeIcon icon={faUser} className="fs-5" />
      </button>
    );
  }

  const photo = authedUser.image || "";
  const name = authedUser.name || "";

  return (
    <div className={classes.wrap} ref={box}>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.trigger} ${
          open ? classes.triggerOpen : ""
        }`}
      >
        <span className={`${classes.label} ${classes.name}`}>{name}</span>
        {photo ? (
          <img className={classes.avatar} src={photo} alt="" />
        ) : (
          <FontAwesomeIcon icon={faUser} className="fs-5" />
        )}
        <FontAwesomeIcon
          icon={faChevronDown}
          className={`${classes.chevron} ${open ? classes.chevronUp : ""}`}
        />
      </button>

      {open && (
        <div className={classes.menu} role="menu">
          <div className={classes.head}>
            {photo ? (
              <img className={classes.headPhoto} src={photo} alt="" />
            ) : (
              <span className={classes.headGlyph}>
                <FontAwesomeIcon icon={faUser} />
              </span>
            )}
            <div className={classes.headText}>
              <span className={classes.headName}>{name}</span>
              {authedUser.email && (
                <span className={classes.headMail} dir="ltr">
                  {authedUser.email}
                </span>
              )}
            </div>
          </div>

          <Link className={classes.item} to="/profile" role="menuitem">
            <FontAwesomeIcon icon={faUser} />
            <span>{t("حسابي")}</span>
          </Link>
          <Link className={classes.item} to="/dashboard" role="menuitem">
            <FontAwesomeIcon icon={faChartSimple} />
            <span>{t("إحصائياتي")}</span>
          </Link>
          <Link className={classes.item} to="/orders" role="menuitem">
            <FontAwesomeIcon icon={faHandshake} />
            <span>{t("الصفقات")}</span>
          </Link>
          {authedUser.isAdmin && (
            <Link className={classes.item} to="/admin" role="menuitem">
              <FontAwesomeIcon icon={faUserShield} />
              <span>{t("الإدارة")}</span>
            </Link>
          )}

          <button
            type="button"
            role="menuitem"
            className={`${classes.item} ${classes.logout}`}
            onClick={() => setConfirmLogout(true)}
          >
            <FontAwesomeIcon icon={faRightFromBracket} />
            <span>{t("تسجيل الخروج")}</span>
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmLogout}
        title={t("تسجيل الخروج؟")}
        message={t("هتخرج من حسابك وهتحتاج تدخل تاني.")}
        confirmLabel={t("اخرج")}
        onConfirm={handleLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
};

export default memo(UserMenu);
