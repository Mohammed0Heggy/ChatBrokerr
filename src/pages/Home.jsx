import { memo } from "react";
import Slider from "../components/Home/Slider";
import HomeCategories from "../components/Home/HomeCategories";
import Offers from "../components/Home/Offers";
import MostRented from "../components/Home/MostRented";
import Recommends from "../components/Home/Recommends";
import Chatbot from "../components/Home/Chatbot";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n";

const Home = () => {
  const { t } = useI18n();
  return (
    <main className="position-relative">
      {/* A stranger's first line: what this place is, in one sentence, before
          any banner. The slider below stays as it is. */}
      <section className="container mt-3">
        <div
          className="rounded-4 px-3 py-3 d-flex align-items-center gap-3 flex-wrap"
          style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
        >
          <div className="flex-grow-1">
            <p className="fw-bold mb-1" style={{ color: "var(--brand-ink)", fontSize: "1.05rem" }}>
              {t("بيع واشتري مستعمل في مصر، من غير وسيط.")}
            </p>
            <p className="mb-0" style={{ color: "var(--ink-muted)", fontSize: "0.86rem" }}>
              {t("إعلانات في كل المحافظات، كلّم البايع واتفق معاه على طول.")}
            </p>
          </div>
          <div className="d-flex gap-2">
            <Link
              to="/search?q="
              className="text-decoration-none rounded-pill px-3 py-2 fw-semibold text-white"
              style={{ backgroundColor: "var(--secondary-color)", fontSize: "0.85rem" }}
            >
              {t("تصفح الإعلانات")}
            </Link>
            <Link
              to="/new-product"
              className="text-decoration-none rounded-pill px-3 py-2 fw-semibold"
              style={{ backgroundColor: "var(--surface-2)", color: "var(--brand-ink)", border: "1px solid var(--line-soft)", fontSize: "0.85rem" }}
            >
              {t("أضف إعلان")}
            </Link>
          </div>
        </div>
      </section>
      <Slider />
      <HomeCategories />
      <Offers />
      <MostRented />
      <Recommends />
      <div className="position-absolute start-0 top-0 h-100">
        <Chatbot />
      </div>
    </main>
  );
};

export default memo(Home);
