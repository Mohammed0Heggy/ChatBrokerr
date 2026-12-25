import { Link, useSearchParams } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLock, faArrowRight } from "@fortawesome/free-solid-svg-icons";
import { useI18n } from "../i18n";

// What a signed-in page shows somebody who is not signed in.
//
// Before this, /chat, /cart, /orders, /profile and the rest were simply not
// registered for a visitor, so tapping «تواصل معي» on a listing landed on the
// 404 page and its «يمكن اللينك قديم أو الإعلان اتشال» — which blames the
// listing for what is really a sign-in wall.
//
// The page stays at its own address, so the address bar already says where the
// person wanted to go: the sign-in card opens over this page, and the moment
// they are in, the real page renders underneath. Nothing to remember, nothing
// to redirect back to.
const SignInGate = ({ title }) => {
  const { t } = useI18n();
  const [, setParams] = useSearchParams();

  // The card opens over this page, so the address bar keeps the page the
  // person wanted and App renders <Auth> on top of it.
  const open = (kind) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("auth", kind);
      return next;
    });
  };

  return (
    <main className="container my-5" dir="rtl">
      <div
        className="mx-auto text-center rounded-4 p-4"
        style={{ maxWidth: 460, backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
      >
        <div className="fs-2 mb-2">
          <FontAwesomeIcon icon={faLock} style={{ color: "var(--gold-ink)" }} />
        </div>
        <p className="fw-bold mb-2" style={{ color: "var(--brand-ink)" }}>
          {title || t("الصفحة دي محتاجة حساب")}
        </p>
        <p className="mb-3" style={{ color: "var(--ink-muted)", fontSize: "0.9rem" }}>
          {t("سجّل الدخول أو اعمل حساب جديد، وهترجع لنفس الصفحة اللي كنت فيها.")}
        </p>
        <div className="d-flex gap-2 justify-content-center flex-wrap">
          <button
            type="button"
            onClick={() => open("login")}
            className="btn border-0 rounded-pill text-white px-4 py-2 fw-semibold"
            style={{ backgroundColor: "var(--secondary-color)" }}
          >
            {t("تسجيل الدخول")}
          </button>
          <button
            type="button"
            onClick={() => open("register")}
            className="btn rounded-pill px-4 py-2 fw-semibold"
            style={{ backgroundColor: "var(--surface-2)", color: "var(--brand-ink)", border: "1px solid var(--line-soft)" }}
          >
            {t("حساب جديد")}
          </button>
        </div>
        <Link
          to="/"
          className="d-inline-flex align-items-center gap-1 mt-3 text-decoration-none"
          style={{ color: "var(--ink-muted)", fontSize: "0.85rem" }}
        >
          <FontAwesomeIcon icon={faArrowRight} />
          {t("أو كمّل تصفح الموقع")}
        </Link>
      </div>
    </main>
  );
};

export default SignInGate;
