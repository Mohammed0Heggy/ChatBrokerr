import { useI18n } from "../../i18n";

// The last six months, as bars. It is drawn with plain elements on purpose:
// the dashboard used to lean on a charting package that is not in the project's
// dependencies, so the page could not even build. This has no dependency at all.
const months = {
  "01": "يناير",
  "02": "فبراير",
  "03": "مارس",
  "04": "أبريل",
  "05": "مايو",
  "06": "يونيو",
  "07": "يوليو",
  "08": "أغسطس",
  "09": "سبتمبر",
  "10": "أكتوبر",
  "11": "نوفمبر",
  "12": "ديسمبر",
};

const label = (month) => {
  const [, mm] = String(month || "").split("-");
  return months[mm] || month;
};

const SERIES = [
  { key: "views", color: "#71dfff", name: "مشاهدات" },
  { key: "messages", color: "#8884d8", name: "رسائل" },
  { key: "chats", color: "#6ce5a9", name: "محادثات" },
];

const StatisticsPerMonth = ({ data = [] }) => {
  const { t } = useI18n();
  const rows = Array.isArray(data) ? data : [];
  const peak = rows.reduce(
    (max, row) =>
      Math.max(
        max,
        ...SERIES.map((series) => Number(row[series.key]) || 0)
      ),
    0
  );
  const allZero = peak === 0;

  return (
    <div
      className="bg-white rounded-4 p-3"
      style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
    >
      <div className="d-flex align-items-center justify-content-between mb-3 flex-wrap gap-2">
        <p className="fw-bold mb-0" style={{ color: "var(--ink-strong)" }}>
          {t("آخر ٦ شهور")}
        </p>
        <div className="d-flex gap-3">
          {SERIES.map((series) => (
            <span
              key={series.key}
              className="d-flex align-items-center gap-1"
              style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: 3,
                  backgroundColor: series.color,
                  display: "inline-block",
                }}
              />
              {t(series.name)}
            </span>
          ))}
        </div>
      </div>

      {allZero ? (
        <p className="mb-0 text-center py-4" style={{ fontSize: "0.85rem", color: "var(--ink-muted)" }}>
          {t("لسه مفيش حركة في الشهور دي.")}
        </p>
      ) : (
        <div dir="ltr" className="d-flex align-items-end justify-content-between gap-2" style={{ height: 190 }}>
          {rows.map((row) => (
            <div key={row.month} className="d-flex flex-column align-items-center flex-fill h-100">
              <div className="d-flex align-items-end justify-content-center gap-1 flex-fill w-100">
                {SERIES.map((series) => {
                  const value = Number(row[series.key]) || 0;
                  const height = peak ? Math.max(value > 0 ? 3 : 0, (value / peak) * 100) : 0;
                  return (
                    <div
                      key={series.key}
                      title={`${t(series.name)}: ${value}`}
                      style={{
                        width: 12,
                        height: `${height}%`,
                        backgroundColor: series.color,
                        borderRadius: "4px 4px 0 0",
                        transition: "height 0.3s ease",
                      }}
                    />
                  );
                })}
              </div>
              <span style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginTop: 6 }}>
                {label(row.month)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default StatisticsPerMonth;
