// The seller's side of verification.
//
// Four states, each with its own sentence and its own one action:
//   none      — why verify, and «اطلب التوثيق»
//   pending   — when it was sent, and what happens next
//   approved  — the badge, and the cap is gone
//   rejected  — the admin's reason, and «اطلب تاني»
//
// The numbers come from public.my_verification() so the card always agrees
// with the rule that actually blocks the fourth listing.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleCheck,
  faClock,
  faShieldHalved,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, card, chip, field, label, sub, title } from "../Admin/adminStyles";
import VerifiedBadge from "../VerifiedBadge";

const VerificationCard = ({ token, onOpenContact }) => {
  const { t } = useI18n();
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${backend}/verification`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب حالة التوثيق"));
      setState(data);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب حالة التوثيق"));
    }
    setLoading(false);
  }, [t, token]);

  useEffect(() => {
    load();
  }, [load]);

  const ask = async () => {
    setSending(true);
    setError("");
    try {
      const res = await fetch(`${backend}/verification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ note }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("الطلب مابعتش"));
      setSent(data.already ? t("طلبك موجود بالفعل.") : t("وصلنا طلبك."));
      setNote("");
      await load();
    } catch (err) {
      setError(err.message || t("الطلب مابعتش"));
    }
    setSending(false);
  };

  if (loading) {
    return (
      <div style={card}>
        <p style={sub}>{t("بنجيب حالة حسابك…")}</p>
      </div>
    );
  }

  if (error && !state) {
    return (
      <div style={card}>
        <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>
        <button type="button" style={btn("ghost")} onClick={load}>
          {t("جرّب تاني")}
        </button>
      </div>
    );
  }

  const status = (state && state.status) || "none";
  const listings = (state && state.listings) || 0;
  const cap = state ? state.cap : 3;

  return (
    <div style={card}>
      <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap" }}>
        <span
          style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            background: status === "approved" ? "var(--success-bg)" : "var(--cream, var(--gold-wash))",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: status === "approved" ? C.green : C.navy,
          }}
        >
          <FontAwesomeIcon icon={faShieldHalved} />
        </span>
        <h3 style={{ ...title, flex: 1, minWidth: 140 }}>{t("توثيق الحساب")}</h3>
        {status === "approved" ? (
          <VerifiedBadge size="md" />
        ) : (
          <span style={chip(status === "pending" ? "gold" : status === "rejected" ? "red" : "soft")}>
            {status === "pending"
              ? t("تحت المراجعة")
              : status === "rejected"
              ? t("مرفوض")
              : t("مش موثّق")}
          </span>
        )}
      </div>

      <p style={{ ...sub, marginTop: "0.6rem" }}>
        {status === "approved"
          ? t("حسابك موثّق: علامة «موثّق» بتظهر جنب اسمك على كل إعلان، ومفيش حد لعدد الإعلانات.")
          : t("الحساب الموثّق بياخد علامة جنب اسمه، وبينشر من غير حد. الحساب اللي لسه ما اتوثّقش بيقدر ينشر {cap} إعلانات بس.", {
              cap: 3,
            })}
      </p>

      {cap ? (
        <p style={{ ...sub, marginTop: "0.25rem", color: C.navy, fontWeight: 700 }}>
          {t("عندك {count} من {cap} إعلانات.", { count: listings, cap })}
        </p>
      ) : null}

      {status === "pending" && (
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", marginTop: "0.6rem", flexWrap: "wrap" }}>
          <span style={chip("gold")}>
            <FontAwesomeIcon icon={faClock} /> {t("مستني مراجعة الإدارة")}
          </span>
          {state && state.requested_at && (
            <span style={sub}>{t("اتبعت في {date}", { date: new Date(state.requested_at).toLocaleDateString("ar-EG") })}</span>
          )}
        </div>
      )}

      {status === "rejected" && (
        <div
          style={{
            marginTop: "0.7rem",
            background: "var(--danger-bg)",
            border: "1px solid var(--danger-line)",
            borderRadius: 12,
            padding: "0.7rem 0.85rem",
          }}
        >
          <p style={{ ...sub, color: C.red, fontWeight: 700, margin: 0 }}>
            <FontAwesomeIcon icon={faTriangleExclamation} /> {t("السبب")}:{" "}
            {state.reason || t("مش واضح")}
          </p>
        </div>
      )}

      {(status === "none" || status === "rejected") && (
        <div style={{ marginTop: "0.9rem" }}>
          <label style={label} htmlFor="verify-note">
            {t("تقول إيه للإدارة؟ (اختياري)")}
          </label>
          <textarea
            id="verify-note"
            style={{ ...field, minHeight: 74, resize: "vertical" }}
            value={note}
            maxLength={400}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("مثال: بصيت على حسابي وإعلاناتي، وعايز أوثّقه عشان أنشر أكتر.")}
          />
          <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.6rem", flexWrap: "wrap" }}>
            <button type="button" style={btn("primary", sending)} disabled={sending} onClick={ask}>
              {sending ? t("بيبعت…") : t("اطلب التوثيق")}
            </button>
            {onOpenContact && (
              <button type="button" style={btn("ghost")} onClick={() => onOpenContact("question")}>
                {t("عندي سؤال للإدارة")}
              </button>
            )}
          </div>
        </div>
      )}

      {status === "approved" && onOpenContact && (
        <button
          type="button"
          style={{ ...btn("ghost"), marginTop: "0.8rem" }}
          onClick={() => onOpenContact("suggestion")}
        >
          {t("ابعت اقتراح للإدارة")}
        </button>
      )}

      {sent && (
        <p style={{ ...sub, color: C.green, fontWeight: 700, marginTop: "0.6rem" }}>
          <FontAwesomeIcon icon={faCircleCheck} /> {sent}
        </p>
      )}
      {error && (
        <p style={{ ...sub, color: C.red, fontWeight: 700, marginTop: "0.6rem" }}>{error}</p>
      )}
    </div>
  );
};

export default VerificationCard;
