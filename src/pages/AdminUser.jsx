// صفحة المستخدم للأدمن: كل حاجة عن حساب واحد في مكان واحد.
//
// بياناته وتوثيقه، أرقامه، إعلاناته ومعاها الصفقات اللي على كل إعلان، البلاغات
// ضده، تذاكرته، وسجل اللي اتعمل عليه. وكل إجراء من هنا بيتسجل في
// public.admin_actions بمين وليه وإمتى (supabase/admin-verification-notifications-20261220.sql).
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowRight,
  faBan,
  faCircleCheck,
  faEye,
  faEyeSlash,
  faTrashCan,
  faCommentDots,
  faHandshake,
  faFlag,
  faInbox,
  faClock,
  faClockRotateLeft,
  faLock,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../UI/Spinner";
import { backend } from "../App";
import { useI18n } from "../i18n";
import Avatar from "../components/Avatar";
import { lastSeenFor } from "../supabase/presence";
import { isOnline, lastSeenLabel } from "../utils/last-seen";
import {
  C,
  btn,
  card,
  chip,
  empty,
  field,
  head,
  label,
  panel,
  sub,
  title,
  waNumber,
  when,
} from "../components/Admin/adminStyles";
import VerifiedBadge from "../components/VerifiedBadge";

const STATUS_TONE = {
  created: "soft",
  agreed: "gold",
  paid: "navy",
  completed: "green",
  cancelled: "soft",
  disputed: "red",
};

const STATUS_TEXT = {
  created: "مفتوحة",
  agreed: "مستنية تأكيد",
  paid: "مدفوعة",
  completed: "خلصت",
  cancelled: "ملغية",
  disputed: "نزاع مفتوح",
};

const LISTING_STATE = {
  active: "معروض",
  sold: "اتباع",
  swapped: "اتستبدل",
  rented: "متأجر",
};

const ACTION_TEXT = {
  block: "حظر",
  unblock: "شيل حظر",
  verify: "توثيق",
  unverify: "شيل توثيق",
  hide_listing: "إخفاء إعلان",
  unhide_listing: "إرجاع إعلان",
  delete_listing: "حذف إعلان",
  close_order: "قفل صفقة",
  message: "رسالة",
};

const AdminUser = () => {
  const { t, locale } = useI18n();
  const { id } = useParams();
  const token = useSelector((state) => state.auth.token);
  const me = useSelector((state) => state.auth.user);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [reason, setReason] = useState("");
  const [openListing, setOpenListing] = useState(null);
  const [message, setMessage] = useState(null); // { productId, productTitle, body }
  const [notice, setNotice] = useState("");
  // When this person was last in the app. null means "could not ask", and then
  // the header shows nothing rather than a wrong time. Same admin-only read the
  // users list uses (supabase/last-seen-20261221.sql).
  const [seen, setSeen] = useState(null);

  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await fetch(`${backend}/admin/user/${id}`, { headers });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.message || t("مش قادر أفتح الحساب"));
      setData(payload);
    } catch (err) {
      setError(err.message || t("مش قادر أفتح الحساب"));
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, t, token]);

  useEffect(() => {
    load();
  }, [load]);

  const refreshSeen = useCallback(async (profileId) => {
    const map = await lastSeenFor([profileId]);
    if (map) setSeen(map);
  }, []);

  // «متصل الآن» is only true for a couple of minutes, so the header re-reads it
  // once a minute while the page is on screen, and not at all in the background.
  useEffect(() => {
    refreshSeen(id);
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      refreshSeen(id);
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [id, refreshSeen]);

  const act = async (key, url, body) => {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`${backend}${url}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body || {}),
      });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.message || t("الحركة ماسجّلتش"));
      setNotice(
        url.includes("delete") && answer.removed === false
          ? t("الإعلان عليه صفقات، فاتخفى بدل ما يتمسح.")
          : t("اتعمل واتسجل في سجل الإجراءات.")
      );
      setReason("");
      await load();
    } catch (err) {
      setError(err.message || t("الحركة ماسجّلتش"));
    }
    setBusy(null);
  };

  const sendMessage = async () => {
    if (!message || !message.body.trim()) return;
    setBusy("message");
    setError("");
    try {
      const res = await fetch(`${backend}/admin/user/${id}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          product_id: message.productId || null,
          body: message.body,
        }),
      });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.message || t("الرسالة مابعتتش"));
      setMessage(null);
      setNotice(t("الرسالة وصلت لصاحب الحساب في «رسائلي»."));
      await load();
    } catch (err) {
      setError(err.message || t("الرسالة مابعتتش"));
    }
    setBusy(null);
  };

  if (!me || !me.isAdmin) {
    return (
      <main className="container my-5 text-center">
        <p className="fw-semibold">{t("الصفحة دي للإدارة بس.")}</p>
        <Link to="/" className="text-main fw-semibold">
          {t("رجوع للرئيسية")}
        </Link>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="container my-5">
        <Spinner side={40} color="var(--secondary-color)" className="mx-auto" />
      </main>
    );
  }

  if (!data || !data.user) {
    return (
      <main className="container my-5 text-center">
        <p className="fw-semibold text-danger">{error || t("الحساب مش موجود.")}</p>
        <Link to="/admin?tab=users" className="text-main fw-semibold">
          {t("رجوع للمستخدمين")}
        </Link>
      </main>
    );
  }

  const user = data.user;
  const stats = data.stats || {};
  const listings = data.listings || [];
  const reports = data.reports || [];
  const tickets = data.tickets || [];
  const actions = data.actions || [];

  const number = (value) => Number(value) || 0;
  // The only place the schema records a place is the listing's city; there is
  // no address field on a profile and none on an order.
  const cities = Array.from(
    new Set(listings.map((item) => String(item.city || "").trim()).filter(Boolean))
  );

  return (
    <main className="container my-4" dir="rtl">
      <Link
        to="/admin?tab=users"
        className="d-inline-flex align-items-center gap-2 mb-3 text-decoration-none fw-bold"
        style={{ color: C.navy }}
      >
        <FontAwesomeIcon icon={faArrowRight} /> {t("رجوع للمستخدمين")}
      </Link>

      <section
        style={{
          ...head,
          border: "1px solid transparent",
          borderRadius: 18,
          background: "linear-gradient(135deg, var(--main-color) 0%, var(--navy-mid) 100%)",
          color: "var(--ink-on-inverse)",
          padding: "1rem",
        }}
      >
        <div style={{ display: "flex", gap: "0.8rem", alignItems: "center", flexWrap: "wrap" }}>
          <Avatar
            src={user.image}
            name={user.name}
            style={{ width: 60, height: 60, borderRadius: "50%", fontSize: "1.3rem" }}
          />
          <div style={{ flex: 1, minWidth: 180 }}>
            <h1 style={{ ...title, color: "var(--ink-on-inverse)", fontSize: "1.1rem", display: "flex", gap: "0.4rem", alignItems: "center" }}>
              {user.name || t("مستخدم")}
              {user.is_verified && <VerifiedBadge size="sm" />}
            </h1>
            {/* آخر ظهور، مش حالة الحساب: نقطة وعلامة ساعة بدل شيب تاني جنب
                «نشط» و«التوثيق»، عشان الفرق يبان من نظرة. */}
            {seen && (
              <p
                style={{
                  margin: "0.2rem 0 0",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  color: isOnline(seen[user.id]) ? "#8ef0b6" : "rgba(255,255,255,0.88)",
                }}
              >
                {isOnline(seen[user.id]) ? (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: "#37d67a",
                      display: "inline-block",
                    }}
                  />
                ) : (
                  <FontAwesomeIcon
                    icon={faClock}
                    style={{ opacity: 0.75, fontSize: "0.72rem" }}
                  />
                )}
                {lastSeenLabel(seen[user.id], t, locale)}
              </p>
            )}
            <p style={{ ...sub, color: "rgba(255,255,255,0.85)", fontSize: "0.78rem" }}>
              {user.email} {user.phone_number ? `· ${user.phone_number}` : ""} ·{" "}
              {t("على الموقع من")} {when(user.created_at)}
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
            {user.is_admin && <span style={chip("navy")}>{t("أدمن")}</span>}
            {user.is_blocked ? (
              <span style={chip("red")}>{t("محظور")}</span>
            ) : (
              <span style={{ ...chip("soft"), background: "rgba(255,255,255,0.16)", color: "var(--ink-on-inverse)" }}>
                {t("نشط")}
              </span>
            )}
            <span style={{ ...chip("soft"), background: "rgba(255,255,255,0.16)", color: "var(--ink-on-inverse)" }}>
              {t("التوثيق")}: {user.verification_status === "approved" ? t("موثّق") : user.verification_status === "pending" ? t("تحت المراجعة") : t("مش موثّق")}
            </span>
          </div>
        </div>
      </section>

      <section style={{ ...card, marginTop: "0.7rem", display: "flex", gap: "0.8rem", flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ ...sub, fontSize: "0.78rem", fontWeight: 800, color: C.navy }}>
          {t("بيانات التواصل")}
        </span>
        {user.phone_number ? (
          <>
            <a
              href={`tel:${user.phone_number}`}
              style={{ ...chip("navy"), textDecoration: "none" }}
              dir="ltr"
            >
              {user.phone_number}
            </a>
            <a
              href={`https://wa.me/${waNumber(user.phone_number)}`}
              target="_blank"
              rel="noreferrer"
              style={{ ...chip("green"), textDecoration: "none" }}
            >
              {t("واتساب")}
            </a>
          </>
        ) : (
          <span style={{ ...sub, fontSize: "0.78rem" }}>{t("مفيش رقم موبايل")}</span>
        )}
        {user.email ? (
          <a href={`mailto:${user.email}`} style={{ ...chip("gold"), textDecoration: "none" }} dir="ltr">
            {user.email}
          </a>
        ) : (
          <span style={{ ...sub, fontSize: "0.78rem" }}>{t("مفيش إيميل")}</span>
        )}
        {cities.length > 0 && (
          <span style={{ ...chip("soft"), fontWeight: 700 }}>
            {t("بيعلن في")}: {cities.join(" · ")}
          </span>
        )}
      </section>

      <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", margin: "0.8rem 0" }}>
        <input
          style={{ ...field, flex: 1, minWidth: 200 }}
          value={reason}
          maxLength={200}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t("سبب الإجراء (بيتسجل في السجل)")}
        />
        <button
          type="button"
          style={btn(user.is_blocked ? "ghost" : "danger", busy === "block")}
          disabled={Boolean(busy)}
          onClick={() => act("block", `/admin/user/${user.id}/${user.is_blocked ? "unblock" : "block"}`, { reason })}
        >
          <FontAwesomeIcon icon={faBan} /> {user.is_blocked ? t("شيل الحظر") : t("احظر الحساب")}
        </button>
        <button
          type="button"
          style={btn(user.is_verified ? "ghost" : "primary", busy === "verify")}
          disabled={Boolean(busy)}
          onClick={() => act("verify", `/admin/user/${user.id}/${user.is_verified ? "unverify" : "verify"}`, { reason })}
        >
          <FontAwesomeIcon icon={faCircleCheck} /> {user.is_verified ? t("شيل التوثيق") : t("وثّق الحساب")}
        </button>
        <button
          type="button"
          style={btn("gold")}
          onClick={() => setMessage({ productId: null, productTitle: null, body: "" })}
        >
          <FontAwesomeIcon icon={faCommentDots} /> {t("ابعت رسالة")}
        </button>
      </div>

      {notice && (
        <p style={{ ...sub, color: C.green, fontWeight: 700 }}>{notice}</p>
      )}
      {error && <p style={{ ...sub, color: C.red, fontWeight: 700 }}>{error}</p>}

      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.9rem" }}>
        {[
          [t("إعلانات"), number(stats.listings)],
          [t("معروض دلوقتي"), number(stats.live_listings)],
          [t("صفقات"), number(stats.deals)],
          [t("صفقات مفتوحة"), number(stats.open_deals)],
          [t("بلاغات"), number(stats.reports)],
          [t("تذاكر"), number(stats.tickets)],
        ].map(([text, value]) => (
          <div key={text} style={{ ...card, padding: "0.6rem 0.9rem", minWidth: 110 }}>
            <p style={{ ...sub, margin: 0, fontSize: "0.72rem" }}>{text}</p>
            <p style={{ margin: 0, fontWeight: 800, color: C.navy, fontSize: "1.15rem" }}>{value}</p>
          </div>
        ))}
      </div>

      <section style={{ ...panel, marginBottom: "0.9rem" }}>
        <div style={head}>
          <h2 style={title}>{t("إعلاناته والصفقات اللي عليها")}</h2>
          <p style={{ ...sub, fontSize: "0.76rem" }}>
            {t("كل إعلان، وتحته اللي بيحصل عليه: مين الطرف التاني، والحالة، والتواريخ.")}
          </p>
        </div>
        <div style={{ padding: "0.8rem 1rem 1rem" }}>
          {listings.length === 0 ? (
            <div style={empty}>{t("مفيش إعلانات لسه.")}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.7rem" }}>
              {listings.map((listing) => {
                const open = openListing === listing.id;
                return (
                  <article key={listing.id} style={{ border: `1px solid ${C.line}`, borderRadius: 14, padding: "0.75rem 0.9rem" }}>
                    <div style={{ display: "flex", gap: "0.6rem", alignItems: "center", flexWrap: "wrap" }}>
                      {listing.image && (
                        <img src={listing.image} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: "cover" }} />
                      )}
                      <div style={{ flex: 1, minWidth: 150 }}>
                        <Link to={`/product/${listing.id}`} style={{ color: C.ink, fontWeight: 800, textDecoration: "none" }}>
                          {listing.title}
                        </Link>
                        <p style={{ ...sub, fontSize: "0.75rem", margin: 0 }}>
                          {number(listing.price)} {t("جنيه")} · {when(listing.created_at)}
                        </p>
                      </div>
                      <span style={chip(listing.listing_state === "active" ? "green" : "soft")}>
                        {t(LISTING_STATE[listing.listing_state] || "معروض")}
                      </span>
                      {listing.is_hidden && <span style={chip("red")}>{t("مخفي")}</span>}
                      <span style={chip("navy")}>
                        <FontAwesomeIcon icon={faHandshake} /> {number(listing.deals_count)}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
                      <button type="button" style={btn("ghost")} onClick={() => setOpenListing(open ? null : listing.id)}>
                        {open ? t("اقفل الصفقات") : t("الصفقات ({count})", { count: number(listing.deals_count) })}
                      </button>
                      <button
                        type="button"
                        style={btn("ghost", busy === `hide-${listing.id}`)}
                        disabled={Boolean(busy)}
                        onClick={() => act(`hide-${listing.id}`, `/admin/listing/${listing.id}/${listing.is_hidden ? "unhide" : "hide"}`, { reason })}
                      >
                        <FontAwesomeIcon icon={listing.is_hidden ? faEye : faEyeSlash} />
                        {listing.is_hidden ? t("رجّعه للموقع") : t("اخفيه")}
                      </button>
                      <button
                        type="button"
                        style={btn("danger", busy === `delete-${listing.id}`)}
                        disabled={Boolean(busy)}
                        onClick={() => act(`delete-${listing.id}`, `/admin/listing/${listing.id}/delete`, { reason })}
                      >
                        <FontAwesomeIcon icon={faTrashCan} /> {t("احذفه")}
                      </button>
                      <button
                        type="button"
                        style={btn("gold")}
                        onClick={() =>
                          setMessage({ productId: listing.id, productTitle: listing.title, body: "" })
                        }
                      >
                        <FontAwesomeIcon icon={faCommentDots} /> {t("رسالة عن الإعلان")}
                      </button>
                    </div>

                    {open && (
                      <div style={{ marginTop: "0.6rem", borderTop: `1px dashed ${C.line}`, paddingTop: "0.5rem" }}>
                        {(listing.orders || []).length === 0 ? (
                          <p style={{ ...sub, fontSize: "0.78rem" }}>{t("مفيش صفقات على الإعلان ده.")}</p>
                        ) : (
                          listing.orders.map((order) => (
                            <div
                              key={order.id}
                              style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap", padding: "0.3rem 0" }}
                            >
                              <span style={chip(STATUS_TONE[order.status] || "soft")}>
                                {t(STATUS_TEXT[order.status] || order.status)}
                              </span>
                              <span style={{ ...sub, fontSize: "0.78rem" }}>
                                #{order.id} · {t("المشتري")}: {order.buyer_name || "—"} · {t("البائع")}: {order.seller_name || "—"} ·{" "}
                                {number(order.amount)} {t("جنيه")} · {when(order.created_at)}
                              </span>
                              {["created", "agreed", "paid", "disputed"].includes(order.status) && (
                                <button
                                  type="button"
                                  style={{ ...btn("danger"), padding: "0.3rem 0.6rem" }}
                                  disabled={Boolean(busy)}
                                  onClick={() => act(`order-${order.id}`, `/admin/order/${order.id}/close`, { reason })}
                                >
                                  <FontAwesomeIcon icon={faLock} /> {t("اقفل الصفقة")}
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <div style={{ display: "flex", gap: "0.9rem", flexWrap: "wrap" }}>
        <section style={{ ...panel, flex: "1 1 320px" }}>
          <div style={head}>
            <h2 style={title}>
              <FontAwesomeIcon icon={faFlag} /> {t("بلاغات على إعلاناته")}
            </h2>
          </div>
          <div style={{ padding: "0.7rem 1rem 0.9rem" }}>
            {reports.length === 0 ? (
              <p style={{ ...sub, fontSize: "0.8rem" }}>{t("مفيش بلاغات.")}</p>
            ) : (
              reports.map((report) => (
                <div key={report.id} style={{ borderBottom: `1px solid ${C.line}`, padding: "0.4rem 0" }}>
                  <p style={{ ...sub, margin: 0, fontWeight: 700, color: C.ink }}>
                    {report.reason} · {report.product_title || t("إعلان")}
                  </p>
                  <p style={{ ...sub, margin: 0, fontSize: "0.72rem" }}>
                    {t("من")} {report.reporter_name || t("مستخدم")} · {when(report.created_at)} ·{" "}
                    {report.status === "open" ? t("مفتوح") : t("مقفول")}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        <section style={{ ...panel, flex: "1 1 320px" }}>
          <div style={head}>
            <h2 style={title}>
              <FontAwesomeIcon icon={faInbox} /> {t("تذاكرته")}
            </h2>
          </div>
          <div style={{ padding: "0.7rem 1rem 0.9rem" }}>
            {tickets.length === 0 ? (
              <p style={{ ...sub, fontSize: "0.8rem" }}>{t("مفيش تذاكر.")}</p>
            ) : (
              tickets.map((ticket) => (
                <div key={ticket.id} style={{ borderBottom: `1px solid ${C.line}`, padding: "0.4rem 0" }}>
                  <p style={{ ...sub, margin: 0, fontWeight: 700, color: C.ink }}>
                    {ticket.subject}{" "}
                    <span style={chip(ticket.awaiting === "admin" ? "gold" : ticket.awaiting === "user" ? "navy" : "green")}>
                      {ticket.awaiting === "admin" ? t("دورك") : ticket.awaiting === "user" ? t("مستنية رد صاحبها") : t("مقفولة")}
                    </span>
                  </p>
                  <p style={{ ...sub, margin: 0, fontSize: "0.72rem" }}>
                    {ticket.product_title ? `${ticket.product_title} · ` : ""}
                    {when(ticket.last_entry_at || ticket.created_at)}
                  </p>
                </div>
              ))
            )}
            <Link to="/admin?tab=inbox" className="fw-bold text-decoration-none" style={{ color: C.navy, fontSize: "0.8rem" }}>
              {t("افتح صندوق الرسايل")}
            </Link>
          </div>
        </section>
      </div>

      <section style={{ ...panel, marginTop: "0.9rem" }}>
        <div style={head}>
          <h2 style={title}>
            <FontAwesomeIcon icon={faClockRotateLeft} /> {t("سجل الإجراءات على الحساب")}
          </h2>
          <p style={{ ...sub, fontSize: "0.76rem" }}>{t("مين عمل إيه، وإمتى، وليه.")}</p>
        </div>
        <div style={{ padding: "0.7rem 1rem 0.9rem" }}>
          {actions.length === 0 ? (
            <p style={{ ...sub, fontSize: "0.8rem" }}>{t("مفيش إجراءات مسجلة.")}</p>
          ) : (
            actions.map((action) => (
              <div key={action.id} style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", padding: "0.3rem 0", borderBottom: `1px solid ${C.line}` }}>
                <span style={chip("soft")}>{t(ACTION_TEXT[action.action] || action.action)}</span>
                <span style={{ ...sub, fontSize: "0.78rem", margin: 0 }}>
                  {action.admin_name || t("أدمن")} · {when(action.created_at)}
                  {action.reason ? ` · ${action.reason}` : ""}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {message && (
        <div
          onClick={() => setMessage(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2200,
            background: "rgba(8, 50, 75, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{ background: "var(--surface-2)", borderRadius: 18, padding: "1rem", width: "100%", maxWidth: 460 }}
          >
            <h3 style={title}>{t("رسالة لصاحب الحساب")}</h3>
            <p style={{ ...sub, marginTop: "0.3rem" }}>
              {message.productTitle
                ? t("الرسالة هتتبعت بخصوص «{title}» وهتظهر في صندوقه مرتبطة بالإعلان.", { title: message.productTitle })
                : t("الرسالة هتظهر في صندوقه في «رسائلي».")}
            </p>
            <label style={{ ...label, marginTop: "0.5rem" }} htmlFor="admin-msg">
              {t("الرسالة")}
            </label>
            <textarea
              id="admin-msg"
              style={{ ...field, minHeight: 100, resize: "vertical" }}
              value={message.body}
              maxLength={1000}
              onChange={(event) => setMessage((prev) => ({ ...prev, body: event.target.value }))}
              placeholder={t("اكتب رسالتك.")}
            />
            <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.6rem", flexWrap: "wrap" }}>
              <button
                type="button"
                style={btn("primary", busy === "message" || !message.body.trim())}
                disabled={busy === "message" || !message.body.trim()}
                onClick={sendMessage}
              >
                {t("ابعت")}
              </button>
              <button type="button" style={btn("ghost")} onClick={() => setMessage(null)}>
                {t("إلغاء")}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

export default AdminUser;
