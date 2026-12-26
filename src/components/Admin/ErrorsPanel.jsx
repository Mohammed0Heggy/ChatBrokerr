// سجل الأخطاء — إيه اللي وقع في المتصفح، مجمّع بالرسالة.
//
// كل حاجة هنا جاية من public.admin_errors() في supabase/error-monitoring.sql،
// نداء واحد بيرجّع الأرقام والخطأ مجمّع وآخر ١٥ خطأ. نفس طريقة تاب الإحصائيات
// جنبه، ونفس الصلاحية: is_admin أو can_view_dashboard.
//
// اللي بيتعرض: رسالة الخطأ، عدد مراتها، الصفحات اللي حصلت فيها، آخر مرة،
// الإصدار اللي كانت فيه، والـstack لو حبيت تفتحه.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowsRotate,
  faBug,
  faClockRotateLeft,
  faCode,
  faLayerGroup,
  faMobileScreen,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import Spinner from "../../UI/Spinner";
import { C, btn, card, chip, empty, head, panel, sub, title } from "./adminStyles";

const RANGES = [
  { days: 1, label: "آخر ٢٤ ساعة" },
  { days: 7, label: "آخر ٧ أيام" },
  { days: 30, label: "آخر ٣٠ يوم" },
];

const SOURCES = {
  window: "خطأ سكربت",
  promise: "Promise من غير catch",
  react: "شاشة وقعت",
};

const DEVICES = { mobile: "موبايل", tablet: "تابلت", desktop: "كمبيوتر" };

const when = (value) => {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString("ar-EG", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (err) {
    return "";
  }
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

// سطر خطأ واحد: الرسالة، عدد المرات، والصفحات اللي حصل فيها.
const ErrorRow = ({ group, t }) => {
  const routes = Array.isArray(group.routes) ? group.routes : [];
  const shown = routes.slice(0, 3);
  const rest = routes.length - shown.length;
  const device = DEVICES[group.device] || "";

  return (
    <div style={{ ...card, padding: "0.75rem 0.85rem", borderRight: `3px solid ${C.red}` }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "0.6rem",
        }}
      >
        <code
          dir="ltr"
          style={{
            display: "block",
            fontSize: "0.82rem",
            fontWeight: 700,
            lineHeight: 1.6,
            color: C.ink,
            textAlign: "left",
            wordBreak: "break-word",
            whiteSpace: "pre-wrap",
          }}
        >
          {group.message}
        </code>
        <span style={{ ...chip("red"), flex: "0 0 auto" }}>
          {t("{count} مرة", { count: group.hits })}
        </span>
      </div>

      <div
        style={{
          display: "flex",
          gap: "0.35rem",
          flexWrap: "wrap",
          alignItems: "center",
          marginTop: "0.5rem",
        }}
      >
        {shown.map((route) => (
          <code
            key={route}
            dir="ltr"
            style={{
              background: "var(--surface-3)",
              borderRadius: 8,
              padding: "0.05rem 0.4rem",
              fontSize: "0.72rem",
              color: C.navy,
            }}
          >
            {route}
          </code>
        ))}
        {rest > 0 ? <span style={{ ...sub, fontSize: "0.72rem" }}>+{rest}</span> : null}
        {device ? <span style={{ ...chip("soft") }}>{t(device)}</span> : null}
        {group.source ? (
          <span style={{ ...chip("navy") }}>{t(SOURCES[group.source] || group.source)}</span>
        ) : null}
        <span style={{ ...sub, fontSize: "0.72rem" }}>
          {t("آخر مرة: {when}", { when: when(group.last_seen) })}
        </span>
        {group.sessions > 1 ? (
          <span style={{ ...sub, fontSize: "0.72rem" }}>
            {t("من {count} جلسة", { count: group.sessions })}
          </span>
        ) : null}
      </div>

      {group.stack ? (
        <details style={{ marginTop: "0.45rem" }}>
          <summary
            style={{
              cursor: "pointer",
              fontSize: "0.74rem",
              fontWeight: 700,
              color: C.soft,
            }}
          >
            {t("افتح الـstack")}
          </summary>
          <pre
            dir="ltr"
            style={{
              margin: "0.45rem 0 0",
              padding: "0.6rem 0.7rem",
              background: "var(--surface-3)",
              borderRadius: 10,
              fontSize: "0.72rem",
              lineHeight: 1.7,
              maxHeight: 220,
              overflow: "auto",
              textAlign: "left",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              color: C.ink,
            }}
          >
            {group.stack}
          </pre>
        </details>
      ) : null}
    </div>
  );
};

const ErrorsPanel = ({ token }) => {
  const { t } = useI18n();
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(
    async (range) => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`${backend}/admin/errors?days=${range}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const answer = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(answer.message || t("مش قادر أجيب سجل الأخطاء"));
        }
        setData(answer);
      } catch (err) {
        setError(err.message || t("مش قادر أجيب سجل الأخطاء"));
      }
      setLoading(false);
    },
    [token, t]
  );

  useEffect(() => {
    load(days);
  }, [days, load]);

  const totals = (data && data.totals) || {};
  const groups = Array.isArray(data && data.groups) ? data.groups : [];
  const recent = Array.isArray(data && data.recent) ? data.recent : [];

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
              key={range.days}
              type="button"
              onClick={() => setDays(range.days)}
              style={{
                ...btn(days === range.days ? "primary" : "ghost"),
                padding: "0.4rem 0.8rem",
                fontSize: "0.8rem",
              }}
            >
              {t(range.label)}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => load(days)}
          style={{ ...btn("ghost"), padding: "0.4rem 0.8rem", fontSize: "0.8rem" }}
        >
          <FontAwesomeIcon icon={faArrowsRotate} /> {t("حدّث")}
        </button>
      </div>

      {loading && !data ? (
        <div style={{ padding: "3rem 0", textAlign: "center" }}>
          <Spinner side={40} color="var(--secondary-color)" className="mx-auto" />
        </div>
      ) : error ? (
        <div style={{ ...card, borderColor: "var(--danger-line)" }}>
          <p style={{ ...sub, color: C.red, fontWeight: 700, marginBottom: "0.4rem" }}>
            {error}
          </p>
          <p style={{ ...sub, fontSize: "0.76rem" }}>
            {t("لو دي أول مرة تفتح التاب: شغّل ملف supabase/error-monitoring.sql في الـSQL Editor الأول.")}
          </p>
        </div>
      ) : (
        <>
          <div className="row g-3 mb-3">
            <div className="col-6 col-md-3">
              <Tile
                icon={faBug}
                label={t("أخطاء")}
                value={Number(totals.errors) || 0}
                hint={t("في المدى اللي فوق")}
                color={C.red}
              />
            </div>
            <div className="col-6 col-md-3">
              <Tile
                icon={faLayerGroup}
                label={t("رسايل مختلفة")}
                value={Number(totals.unique_messages) || 0}
                hint={t("كل سطر تحت = نوع خطأ")}
                color={C.navy}
              />
            </div>
            <div className="col-6 col-md-3">
              <Tile
                icon={faMobileScreen}
                label={t("جلسات اتأثرت")}
                value={Number(totals.sessions) || 0}
                hint={t("تاب واحد = جلسة")}
                color={C.gold}
              />
            </div>
            <div className="col-6 col-md-3">
              <Tile
                icon={faClockRotateLeft}
                label={t("آخر ٢٤ ساعة")}
                value={Number(totals.last_24h) || 0}
                hint={t("آخر ساعة: {count}", { count: Number(totals.last_hour) || 0 })}
                color={C.green}
              />
            </div>
          </div>

          <section style={{ ...panel, marginBottom: "1rem" }}>
            <div style={head}>
              <div>
                <h3 style={{ ...title, fontSize: "0.95rem" }}>{t("الأخطاء مجمّعة بالرسالة")}</h3>
                <p style={{ ...sub, fontSize: "0.75rem", marginTop: 2 }}>
                  {t("الأكتر تكرارًا الأول. اضغط على «افتح الـstack» تشوف مكان الخطأ في الكود.")}
                </p>
              </div>
              <span style={{ ...chip(groups.length ? "red" : "green") }}>
                {groups.length
                  ? t("{count} نوع", { count: groups.length })
                  : t("مفيش")}
              </span>
            </div>
            <div style={{ padding: "0.8rem 0.9rem 1rem", display: "grid", gap: "0.6rem" }}>
              {groups.length ? (
                groups.map((group) => (
                  <ErrorRow key={group.message} group={group} t={t} />
                ))
              ) : (
                <p style={{ ...empty, padding: "1.5rem" }}>
                  {t("مفيش أخطاء في المدى ده. ده خبر حلو.")}
                </p>
              )}
            </div>
          </section>

          <section style={panel}>
            <div style={head}>
              <div>
                <h3 style={{ ...title, fontSize: "0.95rem" }}>{t("آخر ١٥ خطأ")}</h3>
                <p style={{ ...sub, fontSize: "0.75rem", marginTop: 2 }}>
                  {t("كل خطأ لوحده بالوقت، عشان تعرف هو حصل إمتى بالظبط.")}
                </p>
              </div>
              <FontAwesomeIcon icon={faCode} style={{ color: C.soft }} />
            </div>
            <div style={{ padding: "0.4rem 0.6rem 0.8rem" }}>
              {recent.length ? (
                <div style={{ maxHeight: 340, overflowY: "auto" }}>
                  {recent.map((row, index) => (
                    <div
                      key={`${row.at}-${index}`}
                      style={{
                        padding: "0.45rem 0.25rem",
                        borderBottom: `1px solid ${C.line}`,
                      }}
                    >
                      <code
                        dir="ltr"
                        title={row.message}
                        style={{
                          display: "block",
                          minWidth: 0,
                          fontSize: "0.76rem",
                          color: C.ink,
                          textAlign: "left",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {row.message}
                      </code>
                      <div
                        style={{
                          display: "flex",
                          gap: "0.4rem",
                          alignItems: "center",
                          flexWrap: "wrap",
                          marginTop: "0.2rem",
                        }}
                      >
                        <span style={{ ...sub, fontSize: "0.72rem" }}>{when(row.at)}</span>
                        {row.route ? (
                          <code
                            dir="ltr"
                            style={{
                              background: "var(--surface-3)",
                              borderRadius: 8,
                              padding: "0.02rem 0.4rem",
                              fontSize: "0.7rem",
                              color: C.navy,
                            }}
                          >
                            {row.route}
                          </code>
                        ) : null}
                        {row.source ? (
                          <span style={{ ...sub, fontSize: "0.7rem" }}>
                            {t(SOURCES[row.source] || row.source)}
                          </span>
                        ) : null}
                        <span style={{ ...chip("soft") }}>{row.version || "—"}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ ...empty, padding: "1.2rem" }}>{t("لسه مفيش أخطاء مسجلة.")}</p>
              )}
            </div>
          </section>

          <p style={{ ...sub, fontSize: "0.74rem", lineHeight: 1.9, marginTop: "0.9rem" }}>
            {t("إزاي بيشتغل:")}{" "}
            {t(
              "المتصفح بيبعت الخطأ من غير أي بيانات شخصية: مفيش IP ولا حساب، والإيميلات وأي حاجة بعد علامة ? في أي رابط بتتشال قبل الإرسال. كل جلسة ليها معرّف مجهول بيتغير مع كل تاب، والجدول بيتنضف من نفسه بعد ٦٠ يوم."
            )}
          </p>
        </>
      )}
    </div>
  );
};

export default ErrorsPanel;
