// Listing reports: the queue that already existed, in the new shell.
//
// The actions are the same three: close the report, delete the listing, block
// the owner. Nothing about the rules changed here; only where it lives and how
// it reads.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFlag, faTrashCan, faCheck, faBan, faInbox } from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, chip, empty, sub, when } from "./adminStyles";

const ReportsPanel = ({ token, onChanged }) => {
  const { t } = useI18n();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${backend}/admin/reports`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب البلاغات"));
      setItems(data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب البلاغات"));
      setItems([]);
    }
  }, [t, token]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (url, method, reportId, patch) => {
    setBusy(reportId);
    setError("");
    try {
      const res = await fetch(`${backend}${url}`, {
        method,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t("الحركة ماسجّلتش"));
      setItems((prev) => (prev || []).map((item) => (item.id === reportId ? { ...item, ...patch } : item)));
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || t("الحركة ماسجّلتش"));
    }
    setBusy(null);
  };

  if (items === null) return <p style={empty}>{t("بنجيب البلاغات…")}</p>;

  return (
    <div>
      {error && <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>}
      {items.length === 0 ? (
        <div style={empty}>
          <FontAwesomeIcon icon={faInbox} style={{ fontSize: "1.7rem", color: C.line }} />
          <p style={{ marginTop: "0.5rem" }}>{t("مفيش بلاغات — كله تمام.")}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
          {items.map((report) => {
            const open = report.status === "open";
            const owner = report.product && report.product.owner;
            return (
              <article
                key={report.id}
                style={{
                  border: `1px solid ${open ? C.gold : C.line}`,
                  borderRadius: 14,
                  padding: "0.8rem 0.9rem",
                  background: open ? "#fffdf8" : "#fafafa",
                }}
              >
                <div style={{ display: "flex", gap: "0.7rem", flexWrap: "wrap" }}>
                  {report.product && (
                    <Link to={`/product/${report.product.id}`}>
                      <img
                        src={report.product.image}
                        alt=""
                        style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 10 }}
                      />
                    </Link>
                  )}
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <p style={{ margin: 0, fontWeight: 800, color: C.navy }}>
                      <FontAwesomeIcon icon={faFlag} style={{ marginInlineEnd: 6 }} />
                      {report.reason}
                    </p>
                    {report.product ? (
                      <Link
                        to={`/admin/product/${report.product.id}`}
                        style={{ color: C.ink, fontWeight: 700, fontSize: "0.88rem", textDecoration: "none" }}
                      >
                        {report.product.title}
                      </Link>
                    ) : (
                      <span style={{ ...sub, fontWeight: 700 }}>{t("الإعلان اتشال")}</span>
                    )}
                    {report.details && <p style={{ ...sub, marginTop: "0.25rem" }}>{report.details}</p>}
                    <p style={{ ...sub, fontSize: "0.72rem", marginTop: "0.25rem" }}>
                      {owner ? `${t("صاحب الإعلان")}: ${owner.name}${owner.isBlocked ? ` (${t("محظور")})` : ""} · ` : ""}
                      {t("من")} {report.reporter ? report.reporter.name : t("مستخدم")} · {when(report.at)}
                    </p>
                  </div>
                  <span style={chip(open ? "gold" : "soft")}>{open ? t("مفتوح") : t("مقفول")}</span>
                </div>

                {open && (
                  <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.6rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      style={btn("primary", busy === report.id)}
                      disabled={busy === report.id}
                      onClick={() => run(`/admin/reports/${report.id}/close`, "POST", report.id, { status: "closed" })}
                    >
                      <FontAwesomeIcon icon={faCheck} /> {t("اقفل البلاغ")}
                    </button>
                    {report.product && (
                      <button
                        type="button"
                        style={btn("danger", busy === report.id)}
                        disabled={busy === report.id}
                        onClick={() =>
                          run(`/admin/products/${report.product.id}`, "DELETE", report.id, {
                            status: "closed",
                            product: null,
                          })
                        }
                      >
                        <FontAwesomeIcon icon={faTrashCan} /> {t("احذف الإعلان")}
                      </button>
                    )}
                    {owner && (
                      <button
                        type="button"
                        style={btn("ghost", busy === report.id)}
                        disabled={busy === report.id}
                        onClick={() =>
                          run(
                            `/admin/users/${owner.id}/${owner.isBlocked ? "unblock" : "block"}`,
                            "POST",
                            report.id,
                            {
                              product: {
                                ...report.product,
                                owner: { ...owner, isBlocked: !owner.isBlocked },
                              },
                            }
                          )
                        }
                      >
                        <FontAwesomeIcon icon={faBan} /> {owner.isBlocked ? t("شيل الحظر") : t("احظر المستخدم")}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ReportsPanel;
