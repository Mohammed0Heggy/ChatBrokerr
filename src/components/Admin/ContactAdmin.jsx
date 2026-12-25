// «تواصل مع الإدارة» — one form for a complaint, a suggestion or a question.
//
// It lands in the admin's inbox (public.admin_messages) and lights the inbox
// tab up with a count, so nothing waits unseen. The person can follow the
// answer in «رسائلي للإدارة» inside the profile.
import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCommentDots,
  faLightbulb,
  faPaperPlane,
  faCircleQuestion,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { C, btn, chip, field, label, sub, title } from "./adminStyles";

const KINDS = [
  { key: "complaint", label: "شكوى", icon: faCommentDots },
  { key: "suggestion", label: "اقتراح", icon: faLightbulb },
  { key: "question", label: "سؤال", icon: faCircleQuestion },
];

const ContactAdmin = ({ open, token, kind = "complaint", productId = null, onClose }) => {
  const { t } = useI18n();
  const [form, setForm] = useState({ kind, subject: "", body: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // 'new' when this opened a ticket, 'joined' when it was added to the one the
  // person already has open on the same subject.
  const [done, setDone] = useState(null);

  if (!open) return null;

  const change = (key) => (event) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const send = async () => {
    if (!form.body.trim()) {
      setError(t("اكتب رسالتك الأول."));
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch(`${backend}/messages/admin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...form, product_id: productId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("الرسالة مابعتتش"));
      setDone(data.opened === false ? "joined" : "new");
      setForm({ kind: form.kind, subject: "", body: "" });
    } catch (err) {
      setError(err.message || t("الرسالة مابعتتش"));
    }
    setSending(false);
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2100,
        background: "rgba(8, 50, 75, 0.5)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 480,
          background: "var(--surface-2)",
          borderRadius: 20,
          padding: "1.1rem 1.1rem 1.2rem",
          boxShadow: "0 25px 60px rgba(8,50,75,0.35)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <h3 style={{ ...title, flex: 1 }}>{t("تواصل مع الإدارة")}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("إغلاق")}
            style={{ ...btn("ghost"), padding: "0.35rem 0.6rem" }}
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        {done ? (
          <div style={{ textAlign: "center", padding: "1rem 0.5rem" }}>
            <p style={{ ...sub, color: C.green, fontWeight: 800, fontSize: "0.95rem" }}>
              {done === "joined"
                ? t("عندك تذكرة مفتوحة بنفس الموضوع، فضّلنا رسالتك عليها. هتلاقي المحادثة كلها في «رسائلي للإدارة».")
                : t("وصلت للإدارة، وهنرد عليك في «رسائلي للإدارة» جوه حسابك.")}
            </p>
            <button type="button" style={{ ...btn("primary"), marginTop: "0.6rem" }} onClick={onClose}>
              {t("تمام")}
            </button>
          </div>
        ) : (
          <>
            <p style={{ ...sub, marginTop: "0.35rem" }}>
              {t("شكوى على حساب أو على الدفع، اقتراح، أو سؤال — اكتب هنا وهيوصل للإدارة على طول. لو عندك تذكرة مفتوحة بنفس الموضوع، الرسالة بتتضاف عليها.")}
            </p>

            <div style={{ display: "flex", gap: "0.4rem", margin: "0.7rem 0", flexWrap: "wrap" }}>
              {KINDS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, kind: item.key }))}
                  style={{
                    ...chip(form.kind === item.key ? "navy" : "soft"),
                    border: `1px solid ${form.kind === item.key ? C.navy : C.line}`,
                    cursor: "pointer",
                    padding: "0.35rem 0.7rem",
                  }}
                >
                  <FontAwesomeIcon icon={item.icon} /> {t(item.label)}
                </button>
              ))}
            </div>

            <label style={label} htmlFor="admin-subject">
              {t("الموضوع (اختياري)")}
            </label>
            <input
              id="admin-subject"
              style={field}
              value={form.subject}
              maxLength={120}
              onChange={change("subject")}
              placeholder={t("مثال: الدفع اتخصم مرتين")}
            />

            <label style={{ ...label, marginTop: "0.6rem" }} htmlFor="admin-body">
              {t("الرسالة")}
            </label>
            <textarea
              id="admin-body"
              style={{ ...field, minHeight: 110, resize: "vertical" }}
              value={form.body}
              maxLength={4000}
              onChange={change("body")}
              placeholder={t("اكتب التفاصيل: إيه اللي حصل، وإمتى، ورقم الإعلان لو فيه.")}
            />

            {error && (
              <p style={{ ...sub, color: C.red, fontWeight: 700, marginTop: "0.5rem" }}>{error}</p>
            )}

            <button
              type="button"
              style={{ ...btn("primary", sending), width: "100%", justifyContent: "center", marginTop: "0.8rem" }}
              disabled={sending}
              onClick={send}
            >
              <FontAwesomeIcon icon={faPaperPlane} />
              {sending ? t("بيبعت…") : t("ابعت للإدارة")}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default ContactAdmin;
