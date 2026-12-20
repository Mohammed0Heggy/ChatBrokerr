// The admin inbox: complaints, suggestions and questions.
//
// Every message keeps a status so nothing gets lost: وصلت (new) → اتقرت (read)
// → اترد عليها (closed). A reply reaches the person as a notification and
// stays on their «رسائلي للإدارة» page.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faInbox, faPaperPlane, faCommentDots, faLightbulb, faCircleQuestion } from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, chip, empty, field, label, sub, when } from "./adminStyles";

const FILTERS = [
  { key: "new", label: "جديدة" },
  { key: "read", label: "اتقرت" },
  { key: "closed", label: "اترد عليها" },
  { key: "", label: "الكل" },
];

const KIND = {
  complaint: { label: "شكوى", tone: "red", icon: faCommentDots },
  suggestion: { label: "اقتراح", tone: "gold", icon: faLightbulb },
  question: { label: "سؤال", tone: "navy", icon: faCircleQuestion },
};

const InboxPanel = ({ token, onChanged }) => {
  const { t } = useI18n();
  const [filter, setFilter] = useState("new");
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(
        `${backend}/admin/inbox?status=${encodeURIComponent(filter)}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب الرسايل"));
      setItems(data.messages || data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب الرسايل"));
      setItems([]);
    }
  }, [filter, t, token]);

  useEffect(() => {
    setItems(null);
    setOpen(null);
    load();
  }, [load]);

  const act = async (id, text, status) => {
    setBusy(id);
    setError("");
    try {
      const res = await fetch(`${backend}/admin/inbox/${id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reply: text || null, status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("الرد ماسجّلش"));
      setReply("");
      setOpen(null);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || t("الرد ماسجّلش"));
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
        <p style={empty}>{t("بنجيب الرسايل…")}</p>
      ) : items.length === 0 ? (
        <div style={empty}>
          <FontAwesomeIcon icon={faInbox} style={{ fontSize: "1.7rem", color: C.line }} />
          <p style={{ marginTop: "0.5rem" }}>
            {filter === "new"
              ? t("مفيش رسايل جديدة. لما حد يبعت شكوى أو اقتراح، هتلاقيه هنا.")
              : t("مفيش رسايل في الحالة دي.")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
          {items.map((item) => {
            const kind = KIND[item.kind] || KIND.complaint;
            const isOpen = open === item.id;
            return (
              <article
                key={item.id}
                style={{
                  border: `1px solid ${item.status === "new" ? C.gold : C.line}`,
                  borderRadius: 14,
                  padding: "0.8rem 0.9rem",
                  background: item.status === "new" ? "#fffdf8" : "#fff",
                }}
              >
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                  <span style={chip(kind.tone)}>
                    <FontAwesomeIcon icon={kind.icon} /> {t(kind.label)}
                  </span>
                  <strong style={{ color: C.ink, flex: 1, minWidth: 140 }}>{item.subject}</strong>
                  <span style={chip(item.status === "new" ? "gold" : item.status === "closed" ? "green" : "navy")}>
                    {item.status === "new" ? t("جديدة") : item.status === "closed" ? t("اترد عليها") : t("اتقرت")}
                  </span>
                </div>

                <p style={{ ...sub, marginTop: "0.4rem", whiteSpace: "pre-wrap" }}>{item.body}</p>

                <p style={{ ...sub, fontSize: "0.72rem", marginTop: "0.3rem" }}>
                  {item.user_name || t("مستخدم")}
                  {item.user_email ? ` · ${item.user_email}` : ""} · {when(item.created_at)}
                  {item.product_title ? ` · ${t("عن إعلان")}: ${item.product_title}` : ""}
                </p>

                {item.reply && (
                  <div style={{ marginTop: "0.45rem", background: "#f3f8f5", border: "1px solid #d6eade", borderRadius: 10, padding: "0.5rem 0.7rem" }}>
                    <p style={{ ...sub, color: C.green, fontWeight: 800, margin: 0 }}>{t("الرد")}</p>
                    <p style={{ ...sub, whiteSpace: "pre-wrap" }}>{item.reply}</p>
                  </div>
                )}

                {isOpen ? (
                  <div style={{ marginTop: "0.6rem" }}>
                    <label style={label} htmlFor={`reply-${item.id}`}>
                      {t("الرد (المستخدم هيشوفه إشعار وفي صفحة رسايله)")}
                    </label>
                    <textarea
                      id={`reply-${item.id}`}
                      style={{ ...field, minHeight: 80, resize: "vertical" }}
                      value={reply}
                      maxLength={1000}
                      onChange={(event) => setReply(event.target.value)}
                      placeholder={t("اكتب رد واضح ومختصر.")}
                    />
                    <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.45rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        style={btn("primary", busy === item.id)}
                        disabled={busy === item.id || !reply.trim()}
                        onClick={() => act(item.id, reply, "closed")}
                      >
                        <FontAwesomeIcon icon={faPaperPlane} /> {t("ابعت الرد واقفلها")}
                      </button>
                      <button
                        type="button"
                        style={btn("ghost", busy === item.id)}
                        disabled={busy === item.id}
                        onClick={() => act(item.id, null, "read")}
                      >
                        {t("علّمها كمقروءة")}
                      </button>
                      <button
                        type="button"
                        style={btn("ghost")}
                        onClick={() => {
                          setOpen(null);
                          setReply("");
                        }}
                      >
                        {t("إلغاء")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.55rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      style={btn("gold")}
                      onClick={() => {
                        setOpen(item.id);
                        setReply(item.reply || "");
                      }}
                    >
                      {t("رد")}
                    </button>
                    {item.status !== "closed" && (
                      <button
                        type="button"
                        style={btn("ghost", busy === item.id)}
                        disabled={busy === item.id}
                        onClick={() => act(item.id, null, "read")}
                      >
                        {t("علّمها كمقروءة")}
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

export default InboxPanel;
