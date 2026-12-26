// لوحة الإحصائيات — الأرقام اللي بتقول لصاحب الموقع إيه اللي بيحصل فعلًا.
//
// كل رقم هنا جاي من public.admin_analytics() في supabase/analytics.sql، نداء
// واحد بيرجّع كل حاجة، عشان الصفحة تفتح مرة واحدة بدل عشر طلبات.
//
// التعريفات اللي اللوحة مبنية عليها (ومكتوبة تحت في الصفحة نفسها):
//   زيارة   = صفحة اتفتحت. التنقل بين الصفحات بيعدّد زيارة لكل صفحة.
//   جلسة    = تاب واحد مفتوح، بتخلص لما التاب يتقفل أو بعد ٣٠ دقيقة سكوت.
//   زائر    = جهاز/متصفح واحد، بمعرّف مجهول. مفيش أي بيانات شخصية.
//   المدة   = من أول حركة لآخر حركة في الجلسة، وسقفها ساعتين.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowsRotate,
  faChartColumn,
  faClock,
  faEye,
  faMagnifyingGlass,
  faMobileScreen,
  faRobot,
  faUserPlus,
  faUsers,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import Spinner from "../../UI/Spinner";
import { C, btn, card, chip, empty, head, panel, sub, title } from "./adminStyles";

const RANGES = [7, 30, 90];

const PATH_LABELS = {
  "/": "الرئيسية",
  "/offers": "العروض",
  "/search": "البحث",
  "/cart": "العربة",
  "/favorites": "المفضلة",
  "/orders": "الصفقات",
  "/chat": "المحادثات",
  "/dashboard": "لوحة البائع",
  "/profile": "حسابي",
  "/new-product": "إضافة إعلان",
  "/terms": "الشروط",
  "/privacy": "الخصوصية",
  "/disputes": "الشكاوى",
};

const pathLabel = (path, t) => {
  if (!path) return "—";
  if (PATH_LABELS[path]) return t(PATH_LABELS[path]);
  const product = path.match(/^\/product\/(\d+)/);
  if (product) return t("إعلان #{id}", { id: product[1] });
  const category = path.match(/^\/category\/(\d+)/);
  if (category) return t("قسم #{id}", { id: category[1] });
  const seller = path.match(/^\/seller\/(\d+)/);
  if (seller) return t("صفحة بايع #{id}", { id: seller[1] });
  return path;
};

// ٩٥ ثانية → "1:35". الرقم اللي بيتقري في لمحة.
const clock = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
};

const shortDay = (day) => {
  const parts = String(day || "").split("-");
  if (parts.length < 3) return day || "";
  return `${Number(parts[2])}/${Number(parts[1])}`;
};

const percent = (part, whole) => {
  const a = Number(part) || 0;
  const b = Number(whole) || 0;
  if (!b) return 0;
  return Math.round((a / b) * 100);
};

const Tile = ({ icon, label, value, hint, color }) => (
  <div
    style={{
      ...card,
      padding: "0.85rem 0.9rem",
      display: "flex",
      flexDirection: "column",
      gap: "0.25rem",
      borderTop: `3px solid ${color || C.gold}`,
      height: "100%",
    }}
  >
    <span style={{ ...sub, fontSize: "0.76rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
      {icon ? <FontAwesomeIcon icon={icon} style={{ color: color || C.gold }} /> : null}
      {label}
    </span>
    <span style={{ fontSize: "1.45rem", fontWeight: 800, color: C.navy, lineHeight: 1.2 }}>
      {value}
    </span>
    {hint ? <span style={{ ...sub, fontSize: "0.72rem" }}>{hint}</span> : null}
  </div>
);

const Section = ({ heading, hint, children, action }) => (
  <section style={{ ...panel, height: "100%" }}>
    <div style={head}>
      <div>
        <h3 style={{ ...title, fontSize: "0.95rem" }}>{heading}</h3>
        {hint ? <p style={{ ...sub, fontSize: "0.75rem", marginTop: 2 }}>{hint}</p> : null}
      </div>
      {action}
    </div>
    <div style={{ padding: "0.8rem 0.9rem 1rem" }}>{children}</div>
  </section>
);

// شريط لكل يوم. أعرض شريط = أكتر يوم زيارات، والرقم فوقه في tooltip.
const DailyChart = ({ rows = [], t }) => {
  const list = Array.isArray(rows) ? rows : [];
  const peak = list.reduce((max, row) => Math.max(max, Number(row.views) || 0), 0);
  const labelEvery = list.length > 45 ? 10 : list.length > 14 ? 5 : 1;

  if (!list.length) {
    return <p style={{ ...empty, padding: "1.5rem" }}>{t("مفيش أيام في المدى ده.")}</p>;
  }

  return (
    <div>
      <div
        dir="ltr"
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 2,
          height: 170,
          borderBottom: `1px solid ${C.line}`,
        }}
      >
        {list.map((row) => {
          const views = Number(row.views) || 0;
          const height = peak ? Math.max(views > 0 ? 3 : 0, (views / peak) * 100) : 0;
          return (
            <div
              key={row.day}
              title={`${row.day} — ${t("{count} زيارة", { count: views })} · ${t("{count} جلسة", { count: row.sessions })}`}
              style={{
                flex: "1 1 0",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                height: "100%",
              }}
            >
              <div
                style={{
                  width: "100%",
                  maxWidth: 18,
                  height: `${height}%`,
                  background: "linear-gradient(180deg, var(--secondary-color), rgba(203,149,91,0.45))",
                  borderRadius: "4px 4px 0 0",
                }}
              />
            </div>
          );
        })}
      </div>
      <div dir="ltr" style={{ display: "flex", gap: 2, marginTop: 6 }}>
        {list.map((row, index) => (
          <span
            key={`${row.day}-label`}
            style={{
              flex: "1 1 0",
              textAlign: "center",
              fontSize: "0.62rem",
              color: "var(--ink-muted)",
              whiteSpace: "nowrap",
              overflow: "hidden",
            }}
          >
            {index % labelEvery === 0 || index === list.length - 1 ? shortDay(row.day) : ""}
          </span>
        ))}
      </div>
    </div>
  );
};

// قائمة ترتيب بسيطة: اسم، شريط، رقم.
const RankList = ({ rows = [], label, value, total, t }) => {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) {
    return <p style={{ ...empty, padding: "1.2rem 0.5rem", fontSize: "0.8rem" }}>{t("لسه مفيش بيانات هنا.")}</p>;
  }
  const peak = list.reduce((max, row) => Math.max(max, Number(value(row)) || 0), 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
      {list.map((row, index) => {
        const amount = Number(value(row)) || 0;
        const width = peak ? Math.max(4, (amount / peak) * 100) : 0;
        return (
          <div key={`${label(row)}-${index}`} style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span
              style={{
                fontSize: "0.8rem",
                color: "var(--ink-strong)",
                flex: "1 1 auto",
                minWidth: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={label(row)}
            >
              {label(row)}
            </span>
            <span style={{ flex: "0 0 38%", height: 7, background: "var(--surface-3)", borderRadius: 99 }}>
              <span
                style={{
                  display: "block",
                  width: `${width}%`,
                  height: "100%",
                  borderRadius: 99,
                  background: "var(--secondary-color)",
                }}
              />
            </span>
            <span style={{ fontSize: "0.78rem", fontWeight: 700, color: C.navy, minWidth: 34, textAlign: "left" }}>
              {amount}
              {total ? <span style={{ fontWeight: 400, color: "var(--ink-muted)" }}> ({percent(amount, total)}%)</span> : null}
            </span>
          </div>
        );
      })}
    </div>
  );
};

const AnalyticsPanel = ({ token }) => {
  const { t } = useI18n();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (range) => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`${backend}/admin/analytics?days=${range}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const answer = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(answer.message || t("مش قادر أجيب أرقام الإحصائيات"));
        }
        setData(answer);
      } catch (err) {
        setError(err.message || t("مش قادر أجيب أرقام الإحصائيات"));
      }
      setLoading(false);
    },
    [token, t]
  );

  useEffect(() => {
    load(days);
  }, [days, load]);

  const totals = (data && data.totals) || {};
  const sessions = Number(totals.sessions) || 0;
  const visitors = Number(totals.visitors) || 0;
  const views = Number(totals.page_views) || 0;
  const perSession = sessions ? (views / sessions).toFixed(1) : "0";
  const signupRate = percent(totals.signups, visitors);
  const singleRate = percent(totals.single_page, sessions);
  const deviceNames = { mobile: "موبايل", tablet: "تابلت", desktop: "كمبيوتر" };
  const durationNames = {
    "0-10": "أقل من ١٠ ثواني",
    "10-30": "١٠–٣٠ ثانية",
    "30-60": "٣٠–٦٠ ثانية",
    "1-3": "١–٣ دقايق",
    "3-10": "٣–١٠ دقايق",
    "10+": "أكتر من ١٠ دقايق",
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          gap: "0.4rem",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "0.9rem",
        }}
      >
        <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
          {RANGES.map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => setDays(range)}
              style={{
                ...btn(days === range ? "primary" : "ghost"),
                padding: "0.4rem 0.8rem",
                fontSize: "0.8rem",
              }}
            >
              {t("آخر {count} يوم", { count: range })}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
          {totals.live_now > 0 && (
            <span style={{ ...chip("green") }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 99,
                  background: "var(--success)",
                  display: "inline-block",
                }}
              />
              {t("{count} دلوقتي على الموقع", { count: totals.live_now })}
            </span>
          )}
          <button
            type="button"
            onClick={() => load(days)}
            style={{ ...btn("ghost"), padding: "0.4rem 0.8rem", fontSize: "0.8rem" }}
          >
            <FontAwesomeIcon icon={faArrowsRotate} /> {t("حدّث")}
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div style={{ padding: "3rem 0", textAlign: "center" }}>
          <Spinner side={40} color="var(--secondary-color)" />
        </div>
      ) : error ? (
        <div style={{ ...card, textAlign: "center", padding: "1.6rem" }}>
          <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>
          <button type="button" onClick={() => load(days)} style={btn("gold")}>
            <FontAwesomeIcon icon={faArrowsRotate} /> {t("جرّب تاني")}
          </button>
        </div>
      ) : (
        <>
          <div className="row g-3 mb-3">
            <div className="col-6 col-lg-2">
              <Tile
                icon={faEye}
                color="#71dfff"
                label={t("زيارات")}
                value={views.toLocaleString("en-US")}
                hint={t("صفحة اتفتحت")}
              />
            </div>
            <div className="col-6 col-lg-2">
              <Tile
                icon={faUsers}
                color="#8884d8"
                label={t("جلسات")}
                value={sessions.toLocaleString("en-US")}
                hint={t("{count} زائر", { count: visitors })}
              />
            </div>
            <div className="col-6 col-lg-2">
              <Tile
                icon={faClock}
                color="#6ce5a9"
                label={t("متوسط القعدة")}
                value={clock(totals.avg_seconds)}
                hint={t("دقيقة:ثانية")}
              />
            </div>
            <div className="col-6 col-lg-2">
              <Tile
                icon={faChartColumn}
                color="#cb955b"
                label={t("صفحات / جلسة")}
                value={perSession}
                hint={t("متوسط")}
              />
            </div>
            <div className="col-6 col-lg-2">
              <Tile
                icon={faUserPlus}
                color="#f7a1c4"
                label={t("تسجيلات جديدة")}
                value={Number(totals.signups || 0).toLocaleString("en-US")}
                hint={t("{rate}% من الزوار", { rate: signupRate })}
              />
            </div>
            <div className="col-6 col-lg-2">
              <Tile
                icon={faMobileScreen}
                color="#9ad0ec"
                label={t("جلسات بصفحة واحدة")}
                value={`${singleRate}%`}
                hint={t("{count} جلسة", { count: totals.single_page || 0 })}
              />
            </div>
          </div>

          {views === 0 ? (
            <div style={{ ...card, textAlign: "center", padding: "2rem 1rem" }}>
              <div style={{ fontSize: "1.6rem", marginBottom: "0.4rem" }}>
                <FontAwesomeIcon icon={faChartColumn} style={{ color: C.gold }} />
              </div>
              <p style={{ fontWeight: 800, color: C.navy, marginBottom: "0.35rem" }}>
                {t("لسه مفيش زيارات متسجلة")}
              </p>
              <p style={{ ...sub, marginBottom: 0 }}>
                {t(
                  "التسجيل بيبدأ من أول ما النسخة الجديدة تتنشر. افتح الموقع من المتصفح أو الموبايل، وارجع للصفحة دي بعد شوية."
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="row g-3 mb-3">
                <div className="col-12">
                  <Section
                    heading={t("الزيارات يوم بيوم")}
                    hint={t("كل شريط يوم، وطوله بعدد الصفحات اللي اتفتحت فيه. الوقت بتوقيت القاهرة.")}
                  >
                    <DailyChart rows={data.daily} t={t} />
                  </Section>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <Section heading={t("أكتر الصفحات زيارة")} hint={t("المسار اللي الناس بتفتحه أكتر.")}>
                    <RankList
                      rows={data.top_pages}
                      total={views}
                      label={(row) => pathLabel(row.path, t)}
                      value={(row) => row.views}
                      t={t}
                    />
                  </Section>
                </div>
                <div className="col-md-6">
                  <Section
                    heading={t("آخر صفحة قبل ما يمشي")}
                    hint={t("الصفحة اللي الجلسة بتخلص عندها — دي اللي محتاجة تحسين.")}
                  >
                    <RankList
                      rows={data.exit_pages}
                      total={sessions}
                      label={(row) => pathLabel(row.path, t)}
                      value={(row) => row.sessions}
                      t={t}
                    />
                  </Section>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-12">
                  <Section
                    heading={t("أكتر الإعلانات اللي بتتفتح")}
                    hint={t("كل إعلان اتفتحت صفحته كام مرة، وكام محادثة بدأت عليه.")}
                  >
                    {Array.isArray(data.top_products) && data.top_products.length ? (
                      <div className="table-responsive">
                        <table className="table align-middle mb-0">
                          <thead>
                            <tr style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                              <th scope="col">{t("الإعلان")}</th>
                              <th scope="col">{t("فتحات")}</th>
                              <th scope="col">{t("محادثات")}</th>
                              <th scope="col">{t("محادثة لكل ١٠٠ فتحة")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.top_products.map((row) => (
                              <tr key={row.id} style={{ fontSize: "0.85rem" }}>
                                <td>
                                  <a
                                    href={`/product/${row.id}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    style={{ color: "var(--ink-strong)", fontWeight: 600, textDecoration: "none" }}
                                  >
                                    {row.title}
                                  </a>
                                </td>
                                <td>{row.views}</td>
                                <td>{row.chats}</td>
                                <td>
                                  <span
                                    style={{
                                      ...chip(row.chats > 0 ? "green" : "gold"),
                                    }}
                                  >
                                    {percent(row.chats, row.views)}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p style={{ ...empty, padding: "1.2rem" }}>{t("لسه محدش فتح صفحة إعلان في المدى ده.")}</p>
                    )}
                  </Section>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <Section
                    heading={t("إعلانات بتتفتح ومحدش بيسأل")}
                    hint={t("٣ فتحات أو أكتر، ومفيش ولا محادثة. السعر أو الصور أو الوصف محتاجين شغل.")}
                  >
                    {Array.isArray(data.quiet_products) && data.quiet_products.length ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                        {data.quiet_products.map((row) => (
                          <a
                            key={row.id}
                            href={`/product/${row.id}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: "0.5rem",
                              fontSize: "0.84rem",
                              color: "var(--ink-strong)",
                              textDecoration: "none",
                              borderBottom: `1px dashed ${C.line}`,
                              paddingBottom: "0.35rem",
                            }}
                          >
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {row.title}
                            </span>
                            <span style={{ color: "var(--ink-muted)", flex: "0 0 auto" }}>
                              {t("{count} فتحة", { count: row.views })}
                            </span>
                          </a>
                        ))}
                      </div>
                    ) : (
                      <p style={{ ...empty, padding: "1.2rem" }}>{t("مفيش إعلان في الحالة دي — كل اللي بيتفتح بيجيب محادثات.")}</p>
                    )}
                  </Section>
                </div>
                <div className="col-md-6">
                  <Section
                    heading={t("الشات بوت")}
                    hint={t("{opens} فتحة و{asks} سؤال. دي أكتر اللي الناس بتسأل عنه.", {
                      opens: totals.assistant_opens || 0,
                      asks: totals.assistant_asks || 0,
                    })}
                  >
                    {Array.isArray(data.assistant_questions) && data.assistant_questions.length ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                        {data.assistant_questions.map((row, index) => (
                          <div
                            key={`${row.term}-${index}`}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              gap: "0.5rem",
                              fontSize: "0.82rem",
                              borderBottom: `1px dashed ${C.line}`,
                              paddingBottom: "0.3rem",
                            }}
                          >
                            <span style={{ color: "var(--ink)" }}>{row.term}</span>
                            <span style={{ color: "var(--ink-muted)", flex: "0 0 auto" }}>{row.count}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ ...empty, padding: "1.2rem", display: "flex", gap: "0.4rem", justifyContent: "center" }}>
                        <FontAwesomeIcon icon={faRobot} /> {t("لسه محدش سأل الشات بوت.")}
                      </p>
                    )}
                  </Section>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <Section
                    heading={t("الناس بتدوّر على إيه")}
                    hint={t("{count} بحث في المدى ده.", { count: totals.searches || 0 })}
                  >
                    {Array.isArray(data.top_searches) && data.top_searches.length ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                        {data.top_searches.map((row, index) => (
                          <span key={`${row.term}-${index}`} style={{ ...chip(index < 3 ? "gold" : "soft") }}>
                            <FontAwesomeIcon icon={faMagnifyingGlass} style={{ fontSize: "0.65rem" }} />
                            {row.term}
                            <strong>{row.count}</strong>
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p style={{ ...empty, padding: "1.2rem" }}>{t("لسه مفيش بحث متسجل.")}</p>
                    )}
                  </Section>
                </div>
                <div className="col-md-6">
                  <Section heading={t("الجهاز ووقت الزيارة")} hint={t("نوع الجهاز، وساعة اليوم اللي الناس بتدخل فيه.")}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
                      <RankList
                        rows={data.devices}
                        total={sessions}
                        label={(row) => t(deviceNames[row.device] || "كمبيوتر")}
                        value={(row) => row.sessions}
                        t={t}
                      />
                      <div>
                        <p style={{ ...sub, fontSize: "0.75rem", marginBottom: "0.35rem" }}>
                          {t("الزيارات على مدار اليوم (بتوقيت القاهرة)")}
                        </p>
                        <div dir="ltr" style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 64 }}>
                          {(data.hourly || []).map((row) => {
                            const peak = (data.hourly || []).reduce(
                              (max, item) => Math.max(max, Number(item.views) || 0),
                              0
                            );
                            const height = peak ? Math.max(Number(row.views) > 0 ? 4 : 0, (Number(row.views) / peak) * 100) : 0;
                            return (
                              <div
                                key={row.hour}
                                title={`${row.hour}:00 — ${row.views}`}
                                style={{ flex: "1 1 0", height: "100%", display: "flex", alignItems: "flex-end" }}
                              >
                                <div
                                  style={{
                                    width: "100%",
                                    height: `${height}%`,
                                    background: "var(--surface-inverse)",
                                    opacity: 0.35 + height / 250,
                                    borderRadius: "3px 3px 0 0",
                                  }}
                                />
                              </div>
                            );
                          })}
                        </div>
                        <div dir="ltr" style={{ display: "flex", justifyContent: "space-between", fontSize: "0.6rem", color: "var(--ink-muted)" }}>
                          <span>0</span>
                          <span>6</span>
                          <span>12</span>
                          <span>18</span>
                          <span>23</span>
                        </div>
                      </div>
                      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                        <span style={chip("navy")}>
                          {t("جديد: {count}", { count: totals.new_visitors || 0 })}
                        </span>
                        <span style={chip("gold")}>
                          {t("راجع: {count}", { count: totals.returning || 0 })}
                        </span>
                        <span style={chip("green")}>
                          {t("رجعوا تاني: {count}", { count: totals.repeat || 0 })}
                        </span>
                      </div>
                    </div>
                  </Section>
                </div>
              </div>

              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <Section heading={t("قعدوا قد إيه")} hint={t("توزيع الجلسات على مدد البقاء.")}>
                    <RankList
                      rows={data.durations}
                      total={sessions}
                      label={(row) => t(durationNames[row.code] || row.code)}
                      value={(row) => row.sessions}
                      t={t}
                    />
                  </Section>
                </div>
                <div className="col-md-6">
                  <Section
                    heading={t("آخر الزيارات")}
                    hint={t("آخر ٢٠ جلسة: الجهاز، عدد الصفحات، ومدة القعدة. من غير أي بيانات شخصية.")}
                  >
                    {Array.isArray(data.recent_sessions) && data.recent_sessions.length ? (
                      <div style={{ maxHeight: 280, overflowY: "auto" }}>
                        <table className="table table-sm align-middle mb-0">
                          <thead>
                            <tr style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                              <th scope="col">{t("الوقت")}</th>
                              <th scope="col">{t("الجهاز")}</th>
                              <th scope="col">{t("صفحات")}</th>
                              <th scope="col">{t("المدة")}</th>
                              <th scope="col">{t("بدأ من")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.recent_sessions.map((row, index) => (
                              <tr key={`${row.at}-${index}`} style={{ fontSize: "0.76rem" }}>
                                <td style={{ whiteSpace: "nowrap" }}>
                                  {row.at
                                    ? new Date(row.at).toLocaleString("ar-EG", {
                                        day: "numeric",
                                        month: "short",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })
                                    : ""}
                                </td>
                                <td>{t(deviceNames[row.device] || "كمبيوتر")}</td>
                                <td>{row.pages}</td>
                                <td>{clock(row.seconds)}</td>
                                <td style={{ maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {pathLabel(row.entry, t)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p style={{ ...empty, padding: "1.2rem" }}>{t("لسه مفيش جلسات.")}</p>
                    )}
                  </Section>
                </div>
              </div>

              <p style={{ ...sub, fontSize: "0.74rem", lineHeight: 1.9 }}>
                {t("إزاي بنحسب:")}{" "}
                {t(
                  "الزيارة = صفحة اتفتحت. الجلسة = تاب واحد مفتوح، بتخلص لما يتقفل أو بعد ٣٠ دقيقة سكوت. المدة = من أول حركة لآخر حركة، وسقفها ساعتين. الزوار بمعرّفات مجهولة، من غير IP ولا كوكيز، وصفحات الإدارة مش محسوبة."
                )}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
};

export default AnalyticsPanel;
