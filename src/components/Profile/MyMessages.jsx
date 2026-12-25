// «رسائلي للإدارة» — one ticket per issue, with the whole conversation on it.
//
// The person can reply at any time, including after the admin closed it: the
// reply goes back on the same ticket and returns it to the admin's queue. No
// new ticket for the same problem, so the admin always knows which thread is
// which.
import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCommentDots,
  faInbox,
  faLock,
  faPaperPlane,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, card, chip, field, sub, title, when } from "../Admin/adminStyles";

const KIND_TEXT = {
  complaint: "شكوى",
  suggestion: "اقتراح",
  question: "سؤال",
};

const TURN = {
  admin: { label: "مستنية رد الإدارة", tone: "gold" },
  user: { label: "دورك", tone: "navy" },
  closed: { label: "مقفولة", tone: "green" },
};

const MyMessages = ({ token, onOpenContact }) => {
  const { t } = useI18n();
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${backend}/messages/admin`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب رسايلك"));
      setTickets(data.messages || data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب رسايلك"));
      setTickets([]);
    }
  }, [t, token]);

  useEffect(() => {
    load();
  }, [load]);

  const reply = async (ticket) => {
    if (!draft.trim()) return;
    setBusy(ticket.id);
    setError("");
    try {
      const res = await fetch(`${backend}/messages/admin/${ticket.id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ body: draft }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("الرد مابعتش"));
      setDraft("");
      setOpenId(null);
      await load();
    } catch (err) {
      setError(err.message || t("الرد مابعتش"));
    }
    setBusy(null);
  };

  const close = async (ticket) => {
    setBusy(ticket.id);
    setError("");
    try {
      const res = await fetch(`${backend}/messages/admin/${ticket.id}/close`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("التذكرة ماقفلتش"));
      await load();
    } catch (err) {
      setError(err.message || t("التذكرة ماقفلتش"));
    }
    setBusy(null);
  };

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

      {tickets === null ? (
        <p style={sub}>{t("بنجيب رسايلك…")}</p>
      ) : tickets.length === 0 ? (
        <div style={{ textAlign: "center", padding: "1.5rem 0.5rem" }}>
          <FontAwesomeIcon icon={faInbox} style={{ fontSize: "1.6rem", color: C.line }} />
          <p style={{ ...sub, marginTop: "0.5rem" }}>
            {t("مفيش رسايل لسه. لو حصلت مشكلة أو عندك اقتراح، ابعت من هنا وهيوصل للإدارة على طول.")}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem", marginTop: "0.7rem" }}>
          {tickets.map((ticket) => {
            const turn = TURN[ticket.awaiting] || TURN.admin;
            const entries = Array.isArray(ticket.entries) ? ticket.entries : [];
            const writing = openId === ticket.id;
            return (
              <div
                key={ticket.id}
                style={{
                  border: `1px solid ${ticket.awaiting === "user" ? C.gold : C.line}`,
                  borderRadius: 14,
                  padding: "0.75rem 0.85rem",
                  background: ticket.awaiting === "user" ? "var(--surface-2)" : "var(--surface)",
                }}
              >
                <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
                  <span style={chip("navy")}>{t(KIND_TEXT[ticket.kind] || "رسالة")}</span>
                  <strong style={{ color: C.ink, fontSize: "0.9rem", flex: 1, minWidth: 120 }}>
                    {ticket.subject}
                  </strong>
                  <span style={chip(turn.tone)}>
                    {ticket.awaiting === "closed" && <FontAwesomeIcon icon={faLock} />} {t(turn.label)}
                  </span>
                </div>

                <div style={{ marginTop: "0.45rem", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  {entries.map((entry) => (
                    <div
                      key={entry.id}
                      style={{
                        alignSelf: entry.author === "user" ? "flex-start" : "flex-end",
                        maxWidth: "92%",
                        background: entry.author === "user" ? "var(--surface-2)" : "var(--success-bg)",
                        border: `1px solid ${entry.author === "user" ? C.line : "var(--line)"}`,
                        borderRadius: 12,
                        padding: "0.45rem 0.7rem",
                      }}
                    >
                      <p style={{ ...sub, margin: 0, fontSize: "0.7rem", fontWeight: 800, color: entry.author === "user" ? C.soft : C.green }}>
                        {entry.author === "user" ? t("أنت") : t("الإدارة")} · {when(entry.at)}
                      </p>
                      <p style={{ ...sub, margin: 0, whiteSpace: "pre-wrap" }}>{entry.body}</p>
                    </div>
                  ))}
                </div>

                {writing ? (
                  <div style={{ marginTop: "0.5rem" }}>
                    <textarea
                      style={{ ...field, minHeight: 70, resize: "vertical" }}
                      value={draft}
                      maxLength={1000}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder={t("اكتب ردك على نفس التذكرة.")}
                    />
                    <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.4rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        style={btn("primary", busy === ticket.id || !draft.trim())}
                        disabled={busy === ticket.id || !draft.trim()}
                        onClick={() => reply(ticket)}
                      >
                        <FontAwesomeIcon icon={faPaperPlane} /> {t("ابعت الرد")}
                      </button>
                      <button
                        type="button"
                        style={btn("ghost")}
                        onClick={() => {
                          setOpenId(null);
                          setDraft("");
                        }}
                      >
                        {t("إلغاء")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      type="button"
                      style={btn(ticket.awaiting === "user" ? "gold" : "ghost")}
                      onClick={() => {
                        setOpenId(ticket.id);
                        setDraft("");
                      }}
                    >
                      {ticket.status === "closed" ? t("افتحها ورد") : t("رد")}
                    </button>
                    {ticket.status === "open" && (
                      <button
                        type="button"
                        style={btn("ghost", busy === ticket.id)}
                        disabled={busy === ticket.id}
                        onClick={() => close(ticket)}
                      >
                        <FontAwesomeIcon icon={faLock} /> {t("اقفلها، المشكلة اتحلت")}
                      </button>
                    )}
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
