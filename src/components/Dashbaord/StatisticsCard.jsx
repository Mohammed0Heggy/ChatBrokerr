const StatisticsCard = ({ statisticsTitle, color, value, ChangeInValue }) => (
  <div
    className="flex-fill bg-white rounded-4 p-3"
    style={{ borderTop: `3px solid ${color}`, boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
  >
    <p className="mb-1 fw-semibold" style={{ fontSize: "0.85rem", color: "var(--ink-muted)" }}>
      {statisticsTitle}
    </p>
    <div className="d-flex align-items-end justify-content-between gap-2">
      <h3 className="mb-0 fw-bold" style={{ color: "var(--ink-strong)" }}>
        {value}
      </h3>
      {ChangeInValue ? (
        <span
          className="fw-bold rounded-pill px-2 py-1"
          style={{ fontSize: "0.72rem", color, backgroundColor: `${color}22` }}
        >
          {ChangeInValue}
        </span>
      ) : null}
    </div>
  </div>
);

export default StatisticsCard;
