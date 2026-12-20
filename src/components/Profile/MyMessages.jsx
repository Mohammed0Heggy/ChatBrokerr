// «رسائلي للإدارة» — what the person sent, and the admin's reply.
//
// A complaint that disappears into an inbox with no visible answer is worse
// than no inbox at all, so every message keeps its status and its reply on
// this page.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCommentDots, faInbox } from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, card, chip, sub, title, when } from "../Admin/adminStyles";

const KIND_TEXT = {
  complaint: "شكوى",
  suggestion: "اقتراح",
  question: "سؤال",
};

const STATUS = {
  new: { label: "وصلت", tone: "gold" },
  read: { label: "اتقرت", tone: "navy" },
  closed: { label: "اترد عليها", tone: "green" },
};

const MyMessages = ({ token, onOpenContact }) => {
  const { t } = useI18n();
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${backend}/messages/admin`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب رسايلك"));
      setItems(data.messages || data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب رسايلك"));
      setItems([]);
    }
  }, [t, token]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
        <FontAwesomeIcon icon={faCommentDots} style={{ color: C.navy }} />
        <h3 style={{ ...title, flex: 1 }}>{t("رسائلي للإدارة")}</h3>
        {onOpenContact && (
          <button type="button" style={btn("ghost")} onClick={() => onOpenContact("complaint")}>
            {t("رسالة جديدة")}
          </button>
        )}
      </div>

      {error && <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>}

      {items === null ? (
        <p style={sub}>{t("بنجيب رسايلك…")}</p>
      ) : items.length === 0 ? (
        <div style={{ textAlign: "center", padding: "1.5rem 0.5rem" }}>
          <FontAwesomeIcon icon={faInbox} style={{ fontSize: "1.6rem", color: C.line }} />
          <p style={{ ...sub, marginTop: "0.5rem" }}>
            {t("مفيش رسايل لسه. لو حصلت مشكلة أو عندك اقتراح، ابعت من هنا وهيوصل للإدارة على طول.")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem", marginTop: "0.7rem" }}>
          {items.map((item) => {
            const state = STATUS[item.status] || STATUS.new;
            return (
              <div
                key={item.id}
                style={{ border: `1px solid ${C.line}`, borderRadius: 14, padding: "0.75rem 0.85rem" }}
              >
                <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                  <span style={chip("navy")}>{t(KIND_TEXT[item.kind] || "رسالة")}</span>
                  <strong style={{ color: C.ink, fontSize: "0.9rem" }}>{item.subject}</strong>
                  <span style={{ ...chip(state.tone), marginInlineStart: "auto" }}>{t(state.label)}</span>
                </div>
                <p style={{ ...sub, marginTop: "0.35rem", whiteSpace: "pre-wrap" }}>{item.body}</p>
                <p style={{ ...sub, fontSize: "0.72rem", marginTop: "0.3rem" }}>{when(item.created_at)}</p>
                {item.reply && (
                  <div
                    style={{
                      marginTop: "0.5rem",
                      background: "#f3f8f5",
                      border: "1px solid #d6eade",
                      borderRadius: 12,
                      padding: "0.6rem 0.75rem",
                    }}
                  >
                    <p style={{ ...sub, color: C.green, fontWeight: 800, margin: 0 }}>
                      {t("رد الإدارة")}
                    </p>
                    <p style={{ ...sub, whiteSpace: "pre-wrap" }}>{item.reply}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyMessages;
