// The people page: search by name or email, open one person, and use the
// powers the database already gives the admin — verify, un-verify, block.
//
// The search runs inside admin_search_users() because the email column is not
// readable through the API for anyone else (supabase/privacy-limits-and-llm.sql).
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faMagnifyingGlass,
  faUserShield,
  faBan,
  faCircleCheck,
  faCircleXmark,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { lastSeenFor } from "../../supabase/presence";
import { isOnline, lastSeenLabel } from "../../utils/last-seen";
import { C, btn, chip, empty, field, sub, waNumber, when } from "./adminStyles";
import Avatar from "../Avatar";

const UsersPanel = ({ token, onChanged }) => {
  const { t, locale } = useI18n();
  const [term, setTerm] = useState("");
  const [rows, setRows] = useState(null);
  // When each person was last in the app. null means "could not ask", and
  // then the page shows no last seen at all rather than a wrong one.
  const [seen, setSeen] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [detail, setDetail] = useState(null);

  // Admin-only, and read through the database's own admin check
  // (public.admin_last_seen in supabase/last-seen-20261221.sql).
  const refreshSeen = useCallback(async (ids) => {
    const map = await lastSeenFor(ids);
    if (map) setSeen(map);
  }, []);

  const load = useCallback(
    async (search) => {
      setError("");
      try {
        const res = await fetch(
          `${backend}/admin/users?search=${encodeURIComponent(search || "")}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || t("مش قادر أجيب المستخدمين"));
        const list = data.data || [];
        setRows(list);
        refreshSeen(list.map((user) => user.id));
      } catch (err) {
        setError(err.message || t("مش قادر أجيب المستخدمين"));
        setRows([]);
      }
    },
    [t, token, refreshSeen]
  );

  useEffect(() => {
    load("");
  }, [load]);

  // «متصل الآن» is only true for a couple of minutes, so the list re-reads it
  // once a minute while it is on screen — a small admin-only read, and nothing
  // at all while the tab is in the background.
  useEffect(() => {
    if (!rows || rows.length === 0) return () => {};
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refreshSeen(rows.map((user) => user.id));
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [rows, refreshSeen]);

  const act = async (user, action) => {
    setBusy(`${user.id}-${action}`);
    setError("");
    try {
      const res = await fetch(`${backend}/admin/users/${user.id}/${action}`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("الحركة ماسجّلتش"));
      await load(term);
      if (detail && detail.id === user.id) {
        const refreshed = await fetch(`${backend}/admin/users/${user.id}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }).then((r) => r.json());
        setDetail(refreshed.data || null);
      }
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message || t("الحركة ماسجّلتش"));
    }
    setBusy(null);
  };

  const openUser = async (user) => {
    if (detail && detail.id === user.id) {
      setDetail(null);
      return;
    }
    setError("");
    try {
      const res = await fetch(`${backend}/admin/users/${user.id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أفتح الحساب"));
      setDetail(data.data || null);
    } catch (err) {
      setError(err.message || t("مش قادر أفتح الحساب"));
    }
  };

  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setRows(null);
          load(term);
        }}
        style={{ display: "flex", gap: "0.45rem", marginBottom: "0.8rem", flexWrap: "wrap" }}
      >
        <div style={{ position: "relative", flex: 1, minWidth: 220 }}>
          <FontAwesomeIcon
            icon={faMagnifyingGlass}
            style={{ position: "absolute", insetInlineStart: 12, top: 12, color: C.soft }}
          />
          <input
            style={{ ...field, paddingInlineStart: 34 }}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={t("دوّر بالاسم أو الإيميل أو الموبايل")}
          />
        </div>
        <button type="submit" style={btn("primary")}>
          {t("دوّر")}
        </button>
      </form>

      {error && <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>}

      {rows === null ? (
        <p style={empty}>{t("بنجيب المستخدمين…")}</p>
      ) : rows.length === 0 ? (
        <div style={empty}>
          <FontAwesomeIcon icon={faUserShield} style={{ fontSize: "1.7rem", color: C.line }} />
          <p style={{ marginTop: "0.5rem" }}>{t("مفيش حد بالاسم ده.")}</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
          {rows.map((user) => (
            <article key={user.id} style={{ border: `1px solid ${C.line}`, borderRadius: 14, padding: "0.75rem 0.9rem" }}>
              <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                <Avatar src={user.image} name={user.name} style={{ width: 40, height: 40, borderRadius: "50%", fontSize: "0.95rem" }} />
                <div style={{ flex: 1, minWidth: 150 }}>
                  <button
                    type="button"
                    onClick={() => openUser(user)}
                    style={{ border: 0, background: "transparent", padding: 0, color: C.navy, fontWeight: 800, textAlign: "start" }}
                  >
                    {user.name || t("مستخدم")}
                  </button>
                  <p style={{ ...sub, fontSize: "0.76rem", display: "flex", gap: "0.4rem", flexWrap: "wrap", margin: 0 }}>
                    {user.email && (
                      <a href={`mailto:${user.email}`} style={{ color: C.navy }} dir="ltr">
                        {user.email}
                      </a>
                    )}
                    {user.phone && (
                      <>
                        <a href={`tel:${user.phone}`} style={{ color: C.navy }} dir="ltr">
                          {user.phone}
                        </a>
                        <a
                          href={`https://wa.me/${waNumber(user.phone)}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: C.green, fontWeight: 700 }}
                        >
                          {t("واتساب")}
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap" }}>
                  {user.isAdmin && <span style={chip("navy")}>{t("أدمن")}</span>}
                  {user.isVerified ? <span style={chip("green")}>{t("موثّق")}</span> : <span style={chip("soft")}>{t("مش موثّق")}</span>}
                  {user.city && <span style={chip("soft")}>{user.city}</span>}
                  {user.isBlocked && <span style={chip("red")}>{t("محظور")}</span>}
                  <span style={chip("soft")}>{t("{count} إعلان", { count: user.listings })}</span>
                  {user.reports > 0 && <span style={chip("red")}>{t("{count} بلاغ", { count: user.reports })}</span>}
                  {seen && (
                    <span style={chip(isOnline(seen[user.id]) ? "green" : "soft")}>
                      {lastSeenLabel(seen[user.id], t, locale)}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.55rem", flexWrap: "wrap" }}>
                <button
                  type="button"
                  style={btn(user.isVerified ? "ghost" : "primary", busy === `${user.id}-${user.isVerified ? "unverify" : "verify"}`)}
                  disabled={Boolean(busy)}
                  onClick={() => act(user, user.isVerified ? "unverify" : "verify")}
                >
                  <FontAwesomeIcon icon={user.isVerified ? faCircleXmark : faCircleCheck} />
                  {user.isVerified ? t("شيل التوثيق") : t("وثّق")}
                </button>
                <button
                  type="button"
                  style={btn(user.isBlocked ? "ghost" : "danger", busy === `${user.id}-${user.isBlocked ? "unblock" : "block"}`)}
                  disabled={Boolean(busy)}
                  onClick={() => act(user, user.isBlocked ? "unblock" : "block")}
                >
                  <FontAwesomeIcon icon={faBan} />
                  {user.isBlocked ? t("شيل الحظر") : t("احظر")}
                </button>
                <button type="button" style={btn("ghost")} onClick={() => openUser(user)}>
                  {detail && detail.id === user.id ? t("اقفل") : t("تفاصيل")}
                </button>
                <Link to={`/admin/user/${user.id}`} style={{ ...btn("navy"), textDecoration: "none" }}>
                  {t("الصفحة الكاملة")}
                </Link>
              </div>

              {detail && detail.id === user.id && (
                <div style={{ marginTop: "0.6rem", borderTop: `1px dashed ${C.line}`, paddingTop: "0.6rem" }}>
                  <p style={{ ...sub, fontSize: "0.76rem" }}>
                    {t("على الموقع من")}: {when(detail.joinedAt)} · {t("الإعلانات")}: {detail.listings} ·{" "}
                    {t("البلاغات")}: {detail.reports}
                  </p>
                  {detail.items.length > 0 && (
                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.4rem" }}>
                      {detail.items.slice(0, 8).map((item) => (
                        <Link
                          key={item.id}
                          to={`/admin/product/${item.id}`}
                          style={{
                            display: "flex",
                            gap: "0.35rem",
                            alignItems: "center",
                            border: `1px solid ${C.line}`,
                            borderRadius: 10,
                            padding: "0.25rem 0.5rem",
                            textDecoration: "none",
                            color: C.ink,
                            fontSize: "0.75rem",
                            fontWeight: 700,
                          }}
                        >
                          <img src={item.image} alt="" style={{ width: 22, height: 22, borderRadius: 6, objectFit: "cover" }} />
                          {item.title}
                        </Link>
                      ))}
                    </div>
                  )}
                  {detail.reportList.length > 0 && (
                    <ul style={{ margin: "0.45rem 0 0", paddingInlineStart: 18 }}>
                      {detail.reportList.slice(0, 5).map((report) => (
                        <li key={report.id} style={{ ...sub, fontSize: "0.76rem" }}>
                          {report.reason} — {report.productTitle || t("إعلان")} ({report.status === "open" ? t("مفتوح") : t("مقفول")})
                        </li>
                      ))}
                    </ul>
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

export default UsersPanel;
