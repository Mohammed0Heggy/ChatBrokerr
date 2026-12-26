// لوحة الإدارة — one door for everything an admin does.
//
// Four queues, each with its count on the tab, so nothing waits unseen:
//   البلاغات     reports filed on listings
//   التوثيق      people asking to be verified (the 3-listing cap)
//   الرسايل      complaints, suggestions and questions
//   المستخدمون   search a person, verify, block
//
// The tab lives in the address (?tab=verification) so a notification can point
// straight at the right queue.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faFlag,
  faShieldHalved,
  faInbox,
  faUsers,
  faGaugeHigh,
  faArrowsRotate,
  faChartColumn,
  faBug,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../UI/Spinner";
import { backend } from "../App";
import { useI18n } from "../i18n";
import { C, btn, chip, head, panel, sub, title } from "../components/Admin/adminStyles";
import ReportsPanel from "../components/Admin/ReportsPanel";
import VerificationQueue from "../components/Admin/VerificationQueue";
import InboxPanel from "../components/Admin/InboxPanel";
import UsersPanel from "../components/Admin/UsersPanel";
import AnalyticsPanel from "../components/Admin/AnalyticsPanel";
import ErrorsPanel from "../components/Admin/ErrorsPanel";

const TABS = [
  { key: "stats", label: "الإحصائيات", icon: faChartColumn, count: null },
  // الأخطاء جنب الإحصائيات: نفس الصلاحية، وكل حاجة اتكسرت في المتصفح بتظهر
  // هنا بدل ما تروح في الرملة.
  { key: "errors", label: "الأخطاء", icon: faBug, count: null },
  { key: "reports", label: "البلاغات", icon: faFlag, count: "reports" },
  { key: "verification", label: "التوثيق", icon: faShieldHalved, count: "verifications" },
  { key: "inbox", label: "الرسايل", icon: faInbox, count: "messages" },
  { key: "users", label: "المستخدمون", icon: faUsers, count: null },
];

const Admin = () => {
  const { t } = useI18n();
  const authedUser = useSelector((state) => state.auth.user);
  const token = useSelector((state) => state.auth.token);
  const [params, setParams] = useSearchParams();
  const isAdmin = Boolean(authedUser && authedUser.isAdmin);
  // الإحصائيات ليها صلاحية لوحدها (can_view_dashboard): صاحبها بيفتح تاب
  // الأرقام بس، وباقي التابات تفضل للإدارة.
  const canSeeStats = Boolean(
    authedUser && (authedUser.isAdmin || authedUser.canViewDashboard)
  );
  const tabs = isAdmin ? TABS : TABS.filter((item) => item.key === "stats");
  const tab = tabs.some((item) => item.key === params.get("tab"))
    ? params.get("tab")
    : isAdmin
    ? "reports"
    : "stats";

  const [counts, setCounts] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const loadCounts = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${backend}/admin/overview`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب أرقام اللوحة"));
      setCounts(data);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب أرقام اللوحة"));
    }
    setLoading(false);
  }, [t, token]);

  useEffect(() => {
    // عدادات التابات التانية بتيجي من دالة للإدارة بس؛ صاحب الإحصائيات
    // مش محتاجها ومش هيتعمل له نداء هيفشل.
    if (!authedUser || !authedUser.isAdmin) {
      setLoading(false);
      return;
    }
    loadCounts();
  }, [authedUser, loadCounts]);

  const goTab = (key) => {
    const next = new URLSearchParams(params);
    next.set("tab", key);
    setParams(next, { replace: true });
  };

  if (!authedUser) {
    return (
      <main className="container my-5 text-center">
        <p className="fw-semibold">{t("سجّل الدخول الأول.")}</p>
        <Link to="/?auth=login" className="text-main fw-semibold">
          {t("تسجيل الدخول")}
        </Link>
      </main>
    );
  }

  if (authedUser && !canSeeStats && !loading) {
    return (
      <main className="container my-5 text-center">
        <p className="fw-semibold">{t("الصفحة دي للإدارة بس.")}</p>
        <Link to="/" className="text-main fw-semibold">
          {t("رجوع للرئيسية")}
        </Link>
      </main>
    );
  }

  const number = (key) => (counts && Number(counts[key])) || 0;

  return (
    <main className="container my-4" dir="rtl">
      <div
        style={{
          ...head,
          border: `1px solid ${C.line}`,
          borderRadius: 18,
          background: "linear-gradient(135deg, var(--main-color) 0%, var(--navy-mid) 100%)",
          color: "var(--ink-on-inverse)",
          borderColor: "transparent",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          <FontAwesomeIcon icon={faGaugeHigh} />
          <div>
            <h1 style={{ ...title, color: "var(--ink-on-inverse)", fontSize: "1.1rem" }}>{t("لوحة الإدارة")}</h1>
            <p style={{ ...sub, color: "rgba(255,255,255,0.8)", fontSize: "0.78rem" }}>
              {t("كل حاجة محتاجة قرار في مكان واحد.")}
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
          {isAdmin && (
            <>
              <span style={{ ...chip("soft"), background: "rgba(255,255,255,0.16)", color: "var(--ink-on-inverse)" }}>
                {t("{count} مستخدم", { count: number("users") })}
              </span>
              <span style={{ ...chip("soft"), background: "rgba(255,255,255,0.16)", color: "var(--ink-on-inverse)" }}>
                {t("{count} إعلان", { count: number("listings") })}
              </span>
            </>
          )}
          <button
            type="button"
            onClick={loadCounts}
            style={{ ...btn("ghost"), background: "rgba(255,255,255,0.14)", color: "var(--ink-on-inverse)", borderColor: "rgba(255,255,255,0.3)" }}
          >
            <FontAwesomeIcon icon={faArrowsRotate} /> {t("حدّث")}
          </button>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          gap: "0.4rem",
          flexWrap: "wrap",
          margin: "0.9rem 0",
        }}
      >
        {tabs.map((item) => {
          const active = tab === item.key;
          const badge = item.count ? number(item.count) : 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => goTab(item.key)}
              style={{
                border: `1px solid ${active ? C.navy : C.line}`,
                background: active ? "var(--surface-inverse)" : "var(--surface-2)",
                color: active ? "var(--ink-on-inverse)" : "var(--brand-ink)",
                borderRadius: 14,
                padding: "0.55rem 0.9rem",
                fontWeight: 800,
                fontSize: "0.86rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
                cursor: "pointer",
              }}
            >
              <FontAwesomeIcon icon={item.icon} />
              {t(item.label)}
              {badge > 0 && (
                <span
                  style={{
                    background: active ? C.gold : "var(--danger-bg)",
                    color: active ? "var(--ink-on-inverse)" : "var(--danger)",
                    borderRadius: 999,
                    padding: "0.05rem 0.45rem",
                    fontSize: "0.72rem",
                  }}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <p style={{ ...sub, color: C.red, fontWeight: 700, marginBottom: "0.6rem" }}>{error}</p>
      )}

      {tab === "stats" ? (
        <AnalyticsPanel token={token} />
      ) : tab === "errors" ? (
        <ErrorsPanel token={token} />
      ) : (
      <section style={panel}>
        <div style={head}>
          <h2 style={title}>
            {t((tabs.find((item) => item.key === tab) || tabs[0]).label)}
          </h2>
          <p style={{ ...sub, fontSize: "0.76rem" }}>
            {tab === "stats"
              ? t("أرقام الموقع: الزيارات، الجلسات، والإعلانات اللي الناس بتفتحها.")
              : tab === "reports"
              ? t("بلاغات على إعلانات. القرار: اقفل البلاغ، احذف الإعلان، أو احظر صاحبه.")
              : tab === "verification"
              ? t("اللي طلبوا توثيق. الموافقة بتفتح حد الإعلانات وبتحط علامة «موثّق».")
              : tab === "inbox"
              ? t("كل تذكرة بمحادثتها. اللي مستني ردك بيطلع الأول، والرد بيرجّعها لصاحبها.")
              : t("دوّر على أي حساب، ووثّقه أو احظره من هنا.")}
          </p>
        </div>

        <div style={{ padding: "0.9rem 1rem 1.1rem" }}>
          {loading ? (
            <Spinner side={40} color="var(--secondary-color)" className="mx-auto" />
          ) : tab === "reports" ? (
            <ReportsPanel token={token} onChanged={loadCounts} />
          ) : tab === "verification" ? (
            <VerificationQueue token={token} onChanged={loadCounts} />
          ) : tab === "inbox" ? (
            <InboxPanel token={token} onChanged={loadCounts} />
          ) : (
            <UsersPanel token={token} onChanged={loadCounts} />
          )}
        </div>
      </section>
      )}
    </main>
  );
};

export default Admin;
