// The verification queue: who asked, why, and the one decision.
//
// A rejection needs a sentence, because the person reads it in their profile
// and has to know what to fix. Approving lifts the 3-listing cap at once
// (public.limit_new_account_products reads is_verified).
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleCheck,
  faCircleXmark,
  faShieldHalved,
  faClock,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, chip, empty, field, label, sub, when } from "./adminStyles";
import Avatar from "../Avatar";

const FILTERS = [
  { key: "pending", label: "مستنية قرار" },
  { key: "approved", label: "موثّقين" },
  { key: "rejected", label: "مرفوضين" },
  { key: "", label: "الكل" },
];

const VerificationQueue = ({ token, onChanged }) => {
  const { t } = useI18n();
  const [filter, setFilter] = useState("pending");
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(
        `${backend}/admin/verification?status=${encodeURIComponent(filter)}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب الطلبات"));
      setItems(data.requests || data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب الطلبات"));
      setItems([]);
    }
  }, [filter, t, token]);

  useEffect(() => {
    setItems(null);
    load();
  }, [load]);

  const decide = async (profileId, approve) => {
    if (!approve && !reason.trim()) {
      setRejecting(profileId);
      return;
    }
    setBusy(profileId);
    setError("");
    try {
      const res = await fetch(`${backend}/admin/verification/${profileId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ approve, reason: approve ? null : reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("القرار ماسجّلش"));
      setReason("");
      setRejecting(null);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || t("القرار ماسجّلش"));
    }
    setBusy(null);
  };

  return (
    <div>
      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginBottom: "0.8rem" }}>
        {FILTERS.map((item) => (
          <button
            key={item.key || "all"}
            type="button"
            onClick={() => setFilter(item.key)}
            style={{
              ...chip(filter === item.key ? "navy" : "soft"),
              border: `1px solid ${filter === item.key ? C.navy : C.line}`,
              cursor: "pointer",
              padding: "0.35rem 0.75rem",
            }}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      {error && <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>}

      {items === null ? (
        <p style={empty}>{t("بنجيب الطلبات…")}</p>
      ) : items.length === 0 ? (
        <div style={empty}>
          <FontAwesomeIcon icon={faShieldHalved} style={{ fontSize: "1.7rem", color: C.line }} />
          <p style={{ marginTop: "0.5rem" }}>
            {filter === "pending"
              ? t("مفيش طلبات توثيق مستنية. لما حد يطلب، هتلاقيه هنا.")
              : t("مفيش حد في الحالة دي.")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
          {items.map((item) => (
            <article
              key={item.id}
              style={{ border: `1px solid ${C.line}`, borderRadius: 14, padding: "0.8rem 0.9rem" }}
            >
              <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                <Avatar
                  src={item.image}
                  name={item.name}
                  style={{ width: 42, height: 42, borderRadius: "50%", fontSize: "0.95rem" }}
                />
                <div style={{ flex: 1, minWidth: 150 }}>
                  <strong style={{ color: C.ink }}>{item.name || t("مستخدم")}</strong>
                  <p style={{ ...sub, fontSize: "0.78rem" }}>{item.email}</p>
                </div>
                <span style={chip(item.status === "approved" ? "green" : item.status === "rejected" ? "red" : "gold")}>
                  {item.status === "approved"
                    ? t("موثّق")
                    : item.status === "rejected"
                    ? t("مرفوض")
                    : t("مستني قرار")}
                </span>
              </div>

              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
                <span style={chip("soft")}>{t("{count} إعلان", { count: item.listings || 0 })}</span>
                <span style={chip("soft")}>{t("على الموقع من {days} يوم", { days: item.days || 0 })}</span>
                {item.reports > 0 && (
                  <span style={chip("red")}>{t("{count} بلاغ", { count: item.reports })}</span>
                )}
                {item.phone_number && <span style={chip("soft")}>{item.phone_number}</span>}
              </div>

              {item.note && (
                <p style={{ ...sub, marginTop: "0.5rem", background: "var(--surface-2)", borderRadius: 10, padding: "0.5rem 0.7rem" }}>
                  {item.note}
                </p>
              )}

              {item.requested_at && (
                <p style={{ ...sub, fontSize: "0.72rem", marginTop: "0.35rem" }}>
                  <FontAwesomeIcon icon={faClock} /> {t("طلب في {date}", { date: when(item.requested_at) })}
                </p>
              )}

              {item.status !== "approved" && (
                <div style={{ marginTop: "0.6rem" }}>
                  {rejecting === item.id ? (
                    <div>
                      <label style={label} htmlFor={`reason-${item.id}`}>
                        {t("سبب الرفض (المستخدم هيقراه)")}
                      </label>
                      <textarea
                        id={`reason-${item.id}`}
                        style={{ ...field, minHeight: 70, resize: "vertical" }}
                        value={reason}
                        maxLength={300}
                        onChange={(event) => setReason(event.target.value)}
                        placeholder={t("مثال: مفيش رقم موبايل صحيح، أو الإعلانات مش واضحة.")}
                      />
                      <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.45rem", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          style={btn("danger", busy === item.id)}
                          disabled={busy === item.id}
                          onClick={() => decide(item.id, false)}
                        >
                          <FontAwesomeIcon icon={faCircleXmark} /> {t("أكّد الرفض")}
                        </button>
                        <button
                          type="button"
                          style={btn("ghost")}
                          onClick={() => {
                            setRejecting(null);
                            setReason("");
                          }}
                        >
                          {t("إلغاء")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        style={btn("primary", busy === item.id)}
                        disabled={busy === item.id}
                        onClick={() => decide(item.id, true)}
                      >
                        <FontAwesomeIcon icon={faCircleCheck} /> {t("وثّق الحساب")}
                      </button>
                      <button
                        type="button"
                        style={btn("danger", busy === item.id)}
                        disabled={busy === item.id}
                        onClick={() => {
                          setRejecting(item.id);
                          setReason("");
                        }}
                      >
                        {t("ارفض")}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

export default VerificationQueue;
