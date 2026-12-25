// The admin inbox: complaints, suggestions and questions, as conversations.
//
// A ticket is one issue, with a thread. Whose turn it is shows at a glance:
// دورك means the person is waiting on an answer. Answering hands it back to
// them; only an explicit close ends it, and their next reply opens it again on
// the same ticket rather than starting a new one.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faInbox,
  faPaperPlane,
  faCommentDots,
  faLightbulb,
  faCircleQuestion,
  faLock,
  faReply,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, chip, empty, field, label, sub, when } from "./adminStyles";

const FILTERS = [
  { key: "waiting", label: "مستنية ردك" },
  { key: "mine", label: "مستنية رد صاحبها" },
  { key: "closed", label: "مقفولة" },
  { key: "all", label: "الكل" },
];

const KIND = {
  complaint: { label: "شكوى", tone: "red", icon: faCommentDots },
  suggestion: { label: "اقتراح", tone: "gold", icon: faLightbulb },
  question: { label: "سؤال", tone: "navy", icon: faCircleQuestion },
};

const TurnChip = ({ ticket, t }) => {
  if (ticket.awaiting === "admin") {
    return <span style={chip("gold")}>{t("دورك")}</span>;
  }
  if (ticket.awaiting === "user") {
    return <span style={chip("navy")}>{t("مستنية رد صاحبها")}</span>;
  }
  return (
    <span style={chip("green")}>
      <FontAwesomeIcon icon={faLock} /> {t("مقفولة")}
    </span>
  );
};

const InboxPanel = ({ token, onChanged }) => {
  const { t } = useI18n();
  const [filter, setFilter] = useState("waiting");
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(
        `${backend}/admin/inbox?filter=${encodeURIComponent(filter)}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب الرسايل"));
      setTickets(data.tickets || data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب الرسايل"));
      setTickets([]);
    }
  }, [filter, t, token]);

  useEffect(() => {
    setTickets(null);
    setOpen(null);
    load();
  }, [load]);

  const act = async (id, text, action) => {
    setBusy(id);
    setError("");
    try {
      const res = await fetch(`${backend}/admin/inbox/${id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reply: text || null, action }),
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
            key={item.key}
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

      {tickets === null ? (
        <p style={empty}>{t("بنجيب الرسايل…")}</p>
      ) : tickets.length === 0 ? (
        <div style={empty}>
          <FontAwesomeIcon icon={faInbox} style={{ fontSize: "1.7rem", color: C.line }} />
          <p style={{ marginTop: "0.5rem" }}>
            {filter === "waiting"
              ? t("مفيش حاجة مستنية ردك. لما حد يبعت شكوى أو يرد على تذكرة، هتلاقيها هنا.")
              : t("مفيش تذاكر في الحالة دي.")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
          {tickets.map((ticket) => {
            const kind = KIND[ticket.kind] || KIND.complaint;
            const isOpen = open === ticket.id;
            const entries = Array.isArray(ticket.entries) ? ticket.entries : [];
            return (
              <article
                key={ticket.id}
                style={{
                  border: `1px solid ${ticket.awaiting === "admin" ? C.gold : C.line}`,
                  borderRadius: 14,
                  padding: "0.8rem 0.9rem",
                  background: ticket.awaiting === "admin" ? "var(--surface-2)" : "var(--surface)",
                }}
              >
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                  <span style={chip(kind.tone)}>
                    <FontAwesomeIcon icon={kind.icon} /> {t(kind.label)}
                  </span>
                  <strong style={{ color: C.ink, flex: 1, minWidth: 140 }}>{ticket.subject}</strong>
                  <span style={chip("soft")}>#{ticket.id}</span>
                  <TurnChip ticket={ticket} t={t} />
                </div>

                <p style={{ ...sub, fontSize: "0.72rem", marginTop: "0.3rem" }}>
                  {ticket.user_name || t("مستخدم")}
                  {ticket.user_email ? ` · ${ticket.user_email}` : ""} · {when(ticket.last_entry_at || ticket.created_at)}
                  {ticket.product_title ? ` · ${t("عن إعلان")}: ${ticket.product_title}` : ""}
                </p>

                <div style={{ marginTop: "0.5rem", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  {entries.map((entry) => (
                    <div
                      key={entry.id}
                      style={{
                        background: entry.author === "admin" ? "var(--success-bg)" : "var(--surface-2)",
                        border: `1px solid ${entry.author === "admin" ? "var(--line)" : C.line}`,
                        borderRadius: 12,
                        padding: "0.45rem 0.7rem",
                      }}
                    >
                      <p style={{ ...sub, fontWeight: 800, margin: 0, fontSize: "0.72rem", color: entry.author === "admin" ? C.green : C.soft }}>
                        {entry.author === "admin" ? t("الإدارة") : entry.name || t("صاحب التذكرة")}
                        <span style={{ fontWeight: 400 }}> · {when(entry.at)}</span>
                      </p>
                      <p style={{ ...sub, margin: 0, whiteSpace: "pre-wrap" }}>{entry.body}</p>
                    </div>
                  ))}
                </div>

                {isOpen ? (
                  <div style={{ marginTop: "0.6rem" }}>
                    <label style={label} htmlFor={`reply-${ticket.id}`}>
                      {t("الرد (بيوصل صاحبه إشعار ويفضل على نفس التذكرة)")}
                    </label>
                    <textarea
                      id={`reply-${ticket.id}`}
                      style={{ ...field, minHeight: 80, resize: "vertical" }}
                      value={reply}
                      maxLength={1000}
                      onChange={(event) => setReply(event.target.value)}
                      placeholder={t("اكتب رد واضح ومختصر.")}
                    />
                    <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.45rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        style={btn("primary", busy === ticket.id)}
                        disabled={busy === ticket.id || !reply.trim()}
                        onClick={() => act(ticket.id, reply, "reply")}
                      >
                        <FontAwesomeIcon icon={faReply} /> {t("ابعت الرد")}
                      </button>
                      <button
                        type="button"
                        style={btn("gold", busy === ticket.id)}
                        disabled={busy === ticket.id || !reply.trim()}
                        onClick={() => act(ticket.id, reply, "close")}
                      >
                        <FontAwesomeIcon icon={faPaperPlane} /> {t("ابعت الرد واقفلها")}
                      </button>
                      <button
                        type="button"
                        style={btn("ghost", busy === ticket.id)}
                        disabled={busy === ticket.id}
                        onClick={() => act(ticket.id, null, "close")}
                      >
                        <FontAwesomeIcon icon={faLock} /> {t("اقفلها من غير رد")}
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
                        setOpen(ticket.id);
                        setReply("");
                      }}
                    >
                      <FontAwesomeIcon icon={faReply} /> {t("رد")}
                    </button>
                    {ticket.status === "closed" && (
                      <span style={{ ...sub, fontSize: "0.75rem" }}>
                        {t("مقفولة. لو رد صاحبها، هترجع للطابور لوحدها.")}
                      </span>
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
