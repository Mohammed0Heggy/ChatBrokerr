import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faChartSimple,
  faPlus,
  faRotate,
} from "@fortawesome/free-solid-svg-icons";
import StatisticsCard from "../components/Dashbaord/StatisticsCard";
import StatisticsPerMonth from "../components/Dashbaord/StatisticsPerMonth";
import LastReview from "../components/Dashbaord/lastReview";
import TopListings from "../components/Dashbaord/TrendingSearch";
import Skeleton from "../components/Skeleton/Skeleton";
import { backend } from "../App";
import { useI18n } from "../i18n";
import { money } from "../components/Home/Badge";

// The seller's own numbers: what people looked at, saved, wrote about, and
// what is actually being dealt on. Every figure comes from
// public.seller_dashboard(), which reads the caller's own profile and returns
// nothing but that seller's rows.
const color = {
  viewsColor: "#71dfff",
  favoritesColor: "#f7a1c4",
  messagesColor: "#8884d8",
  listingsColor: "#6ce5a9",
  dealsColor: "#cb955b",
};

const growth = (monthly, key) => {
  if (!Array.isArray(monthly) || monthly.length < 2) return "";
  const now = monthly[monthly.length - 1];
  const before = monthly[monthly.length - 2];
  const a = Number(before[key]) || 0;
  const b = Number(now[key]) || 0;
  if (a === 0) return b === 0 ? "" : "+100%";
  const change = Math.round(((b - a) / a) * 100);
  return `${change > 0 ? "+" : ""}${change}%`;
};

const STATE_LABEL = {
  active: "معروض",
  sold: "اتباع",
  swapped: "اتبدل",
  rented: "متأجر",
};

const STATE_STYLE = {
  active: { color: "var(--success)", backgroundColor: "var(--success-bg)" },
  sold: { color: "var(--ink-muted)", backgroundColor: "var(--surface-3)" },
  swapped: { color: "var(--ink-muted)", backgroundColor: "var(--surface-3)" },
  rented: { color: "var(--gold-ink)", backgroundColor: "var(--gold-wash)" },
};

const Dashboard = () => {
  const { t } = useI18n();
  const token = useSelector((state) => state.auth.token);
  const authedUser = useSelector((state) => state.auth.user);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${backend}/seller/dashboard`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setStats(data || null);
    } catch (err) {
      setError(t("الأرقام ماجتش. جرّب تحدّد الصفحة تاني."));
    }
    setLoading(false);
  }, [token, t]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    // The page arrives as a title, five number tiles and a list. It waits in
    // that shape, so nothing jumps when the numbers land.
    return (
      <main className="container my-4" dir="rtl">
        <div className="d-flex align-items-center justify-content-between mb-3">
          <Skeleton style={{ height: "1.5rem", width: 130 }} />
          <Skeleton style={{ height: "2.1rem", width: 120, borderRadius: 999 }} />
        </div>
        <div className="row g-3 mb-3">
          {[...Array(5).keys()].map((key) => (
            <div className="col-6 col-lg" key={`loading-tile-${key}`}>
              <div
                className="rounded-4 p-3 h-100"
                style={{
                  backgroundColor: "var(--surface-2)",
                  boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
                }}
              >
                <Skeleton className="mb-2" style={{ width: "65%" }} />
                <Skeleton style={{ height: "1.7rem", width: "45%" }} />
              </div>
            </div>
          ))}
        </div>
        <div
          className="bg-white rounded-4 p-3"
          style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
        >
          <Skeleton className="mb-3" style={{ height: "1.1rem", width: 110 }} />
          {[...Array(3).keys()].map((key) => (
            <div className="d-flex align-items-center gap-2 mb-2" key={`loading-row-${key}`}>
              <Skeleton style={{ width: 46, height: 46, borderRadius: 10 }} />
              <div className="flex-grow-1">
                <Skeleton className="mb-1" style={{ width: "55%" }} />
                <Skeleton style={{ width: "35%" }} />
              </div>
            </div>
          ))}
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="container my-4">
        <div
          className="rounded-4 p-4 text-center"
          style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
        >
          <p className="fw-bold mb-3" style={{ color: "var(--brand-ink)" }}>
            {error}
          </p>
          <button
            type="button"
            onClick={load}
            className="btn border-0 rounded-pill text-white px-4 py-2 fw-semibold"
            style={{ backgroundColor: "var(--secondary-color)" }}
          >
            <FontAwesomeIcon icon={faRotate} className="ms-1" />
            {t("جرّب تاني")}
          </button>
        </div>
      </main>
    );
  }

  const data = stats || {};
  const totals = data.totals || {};
  const listings = data.listings || [];
  const monthly = data.monthly || [];
  const name = (data.seller && data.seller.name) || authedUser?.name || "";

  // A seller with nothing listed yet is the state most people see first, so it
  // gets a page of its own rather than a wall of zeros.
  if (!listings.length) {
    return (
      <main className="container my-4" dir="rtl">
        <h1 className="fs-4 fw-bold mb-3" style={{ color: "var(--brand-ink)" }}>
          {t("لوحة البائع")}
        </h1>
        <div
          className="rounded-4 p-4 text-center"
          style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
        >
          <div className="fs-1 mb-2">
            <FontAwesomeIcon icon={faChartSimple} style={{ color: "var(--gold-ink)" }} />
          </div>
          <p className="fw-bold mb-2" style={{ color: "var(--brand-ink)" }}>
            {t("لسه مفيش أرقام تتحسب")}
          </p>
          <p className="mb-3" style={{ color: "var(--ink-muted)", fontSize: "0.9rem" }}>
            {t(
              "أول ما تنشر إعلان، هنا هتشوف كام واحد شافه، وكام واحد حفظه، والرسايل والصفقات — شهر بشهر."
            )}
          </p>
          <Link
            to="/new-product"
            className="btn border-0 rounded-pill text-white px-4 py-2 fw-semibold"
            style={{ backgroundColor: "var(--secondary-color)" }}
          >
            <FontAwesomeIcon icon={faPlus} className="ms-1" />
            {t("أضف إعلان")}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="container my-4" dir="rtl">
      <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
        <h1 className="fs-4 fw-bold mb-0" style={{ color: "var(--brand-ink)" }}>
          {t("لوحة البائع")}
          {name ? (
            <span className="fw-normal fs-6 me-2" style={{ color: "var(--ink-muted)" }}>
              — {name}
            </span>
          ) : null}
        </h1>
        <Link
          to="/new-product"
          className="text-decoration-none fw-semibold d-flex align-items-center gap-2 rounded-pill px-3 py-2"
          style={{ backgroundColor: "var(--gold-wash)", color: "var(--brand-ink)" }}
        >
          <FontAwesomeIcon icon={faPlus} />
          {t("إعلان جديد")}
        </Link>
      </div>

      <div className="row g-3 mb-3">
        <div className="col-6 col-lg">
          <StatisticsCard
            statisticsTitle={t("مشاهدات الإعلانات")}
            color={color.viewsColor}
            value={totals.views ?? 0}
            ChangeInValue={growth(monthly, "views")}
          />
        </div>
        <div className="col-6 col-lg">
          <StatisticsCard
            statisticsTitle={t("المفضلة")}
            color={color.favoritesColor}
            value={totals.favorites ?? 0}
            ChangeInValue=""
          />
        </div>
        <div className="col-6 col-lg">
          <StatisticsCard
            statisticsTitle={t("الرسائل")}
            color={color.messagesColor}
            value={totals.messages ?? 0}
            ChangeInValue={growth(monthly, "messages")}
          />
        </div>
        <div className="col-6 col-lg">
          <StatisticsCard
            statisticsTitle={t("إعلانات معروضة")}
            color={color.listingsColor}
            value={totals.live ?? 0}
            ChangeInValue=""
          />
        </div>
        <div className="col-6 col-lg">
          <StatisticsCard
            statisticsTitle={t("صفقات مفتوحة")}
            color={color.dealsColor}
            value={totals.deals_open ?? 0}
            ChangeInValue=""
          />
        </div>
      </div>

      <div className="mb-3">
        <StatisticsPerMonth data={monthly} />
      </div>

      <div className="bg-white rounded-4 p-3 mb-3" style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
        <div className="d-flex align-items-center justify-content-between mb-3">
          <p className="fw-bold mb-0" style={{ color: "var(--ink-strong)" }}>
            {t("إعلاناتك")}
          </p>
          <span style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            {t("الإعلانات: {count}", { count: totals.listings ?? listings.length })}
          </span>
        </div>

        {/* A phone gets one block per listing; a wide screen gets a table. */}
        <div className="d-lg-none d-flex flex-column gap-2">
          {listings.map((item) => (
            <Link
              key={item.id}
              to={`/product/${item.id}`}
              className="text-decoration-none rounded-3 border p-2"
              style={{ borderColor: "var(--line-soft)", color: "inherit" }}
            >
              <div className="d-flex align-items-center gap-2">
                {item.image ? (
                  <img
                    src={item.image}
                    alt=""
                    style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 10 }}
                  />
                ) : (
                  <div
                    style={{ width: 46, height: 46, borderRadius: 10, backgroundColor: "var(--gold-wash)" }}
                  />
                )}
                <div className="flex-grow-1">
                  <p className="mb-0 fw-bold text-truncate" style={{ fontSize: "0.88rem" }}>
                    {item.title}
                  </p>
                  <span
                    className="rounded-pill px-2"
                    style={{ fontSize: "0.7rem", ...(STATE_STYLE[item.state] || STATE_STYLE.active) }}
                  >
                    {t(STATE_LABEL[item.state] || "معروض")}
                  </span>
                </div>
                <FontAwesomeIcon icon={faArrowLeft} style={{ color: "var(--ink-faint)" }} />
              </div>
              <div className="d-flex gap-3 mt-2" style={{ fontSize: "0.78rem", color: "var(--ink)" }}>
                <span>{t("مشاهدات: {n}", { n: item.views })}</span>
                <span>{t("مفضلة: {n}", { n: item.favorites })}</span>
                <span>{t("رسايل: {n}", { n: item.messages })}</span>
                <span>{t("صفقات: {n}", { n: (item.deals_open || 0) + (item.deals_done || 0) })}</span>
              </div>
            </Link>
          ))}
        </div>

        <div className="table-responsive d-none d-lg-block">
          <table className="table align-middle mb-0">
            <thead>
              <tr style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                <th scope="col">{t("الإعلان")}</th>
                <th scope="col">{t("الحالة")}</th>
                <th scope="col">{t("مشاهدات")}</th>
                <th scope="col">{t("مفضلة")}</th>
                <th scope="col">{t("رسايل")}</th>
                <th scope="col">{t("صفقات")}</th>
                <th scope="col">{t("السعر")}</th>
              </tr>
            </thead>
            <tbody>
              {listings.map((item) => (
                <tr key={item.id} style={{ fontSize: "0.85rem" }}>
                  <td>
                    <Link
                      to={`/product/${item.id}`}
                      className="text-decoration-none fw-semibold"
                      style={{ color: "var(--ink-strong)" }}
                    >
                      {item.title}
                    </Link>
                  </td>
                  <td>
                    <span
                      className="rounded-pill px-2 py-1"
                      style={{ fontSize: "0.72rem", ...(STATE_STYLE[item.state] || STATE_STYLE.active) }}
                    >
                      {t(STATE_LABEL[item.state] || "معروض")}
                    </span>
                  </td>
                  <td>{item.views}</td>
                  <td>{item.favorites}</td>
                  <td>{item.messages}</td>
                  <td>{(item.deals_open || 0) + (item.deals_done || 0)}</td>
                  <td className="fw-semibold">{money(item.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-md-7">
          <LastReview items={data.recent_reviews || []} />
        </div>
        <div className="col-md-5">
          <TopListings
            items={data.top_listings || []}
            title={t("أكتر إعلاناتك مشاهدة")}
            metric="views"
            to={(id) => `/product/${id}`}
          />
        </div>
      </div>
    </main>
  );
};

export default Dashboard;
