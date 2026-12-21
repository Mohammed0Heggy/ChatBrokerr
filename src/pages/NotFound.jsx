import { Link } from "react-router-dom";
import { useI18n } from "../i18n";

const NotFound = () => {
  const { t } = useI18n();
  return (
  <main className="container my-5 text-center">
    <p className="fw-bold mb-1" style={{ fontSize: "4rem", color: "var(--main-color)" }}>
      404
    </p>
    <h5 className="text-main mb-2">{t("الصفحة دي مش موجودة")}</h5>
    <p className="text-sec fw-semibold mb-4">
      {t("اللينك ده مش شغال. لو كنت بتحاول توصل لصفحة محتاجة حساب، سجّل الدخول الأول.")}
    </p>
    <Link
      to="/"
      className="d-inline-block text-decoration-none rounded-2 py-2 px-4 fw-semibold text-white"
      style={{ backgroundColor: "var(--secondary-color)" }}
    >
      {t("رجوع للرئيسية")}
    </Link>
  </main>
  );
};

export default NotFound;
