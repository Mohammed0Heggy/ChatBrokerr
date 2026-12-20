// The deals area: what I am buying, what I am selling, and the admin's list.
//
// Stage 1 of payments. Nothing here charges anybody: a deal is recorded, both
// sides confirm it, the listing closes and the buyer's review opens. The money
// states exist in the database but nothing can reach them until a payment
// provider is attached.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faFlag,
  faHandshake,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../UI/Spinner";
import Confirm from "../UI/Confirm";
import { backend } from "../App";
import { useI18n } from "../i18n";
import { dealLabel, statusLabel } from "../components/Order/orderStatus";
import OrderTimeline from "../components/Order/OrderTimeline";
import classes from "./Orders.module.css";

const TABS = [
  { key: "buying", label: "بشتري" },
  { key: "selling", label: "ببيع" },
];

const Orders = () => {
  const { t, locale } = useI18n();
  const authedUser = useSelector((state) => state.auth.user);
  const token = useSelector((state) => state.auth.token);
  const isAdmin = Boolean(authedUser && authedUser.isAdmin);

  const [tab, setTab] = useState("buying");
  const [orders, setOrders] = useState({ buying: [], selling: [] });
  const [allOrders, setAllOrders] = useState([]);
  // The admin's open disputes (supabase/admin-disputes-20261219.sql). Loaded as
  // soon as an admin opens the page, so the tab carries the count.
  const [disputes, setDisputes] = useState([]);
  const [disputesLoading, setDisputesLoading] = useState(false);
  const [disputesError, setDisputesError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState("");
  const [dialog, setDialog] = useState(null); // { kind: 'cancel' | 'dispute', order }
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");

  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  const load = useCallback(async () => {
    if (!authedUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${backend}/orders`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب الصفقات"));
      const body = data.data || {};
      setOrders({
        buying: data.buying || body.buying || [],
        selling: data.selling || body.selling || [],
      });
    } catch (err) {
      setError(err.message || t("مش قادر أجيب الصفقات"));
    }
    setLoading(false);
  }, [authedUser, t, token]);

  useEffect(() => {
    load();
  }, [load]);

  const loadAll = useCallback(async () => {
    try {
      const res = await fetch(`${backend}/admin/orders`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب الصفقات"));
      setAllOrders(data.orders || data.data || []);
    } catch (err) {
      setError(err.message || t("مش قادر أجيب الصفقات"));
    }
  }, [t, token]);

  useEffect(() => {
    if (tab === "all" && isAdmin) loadAll();
  }, [tab, isAdmin, loadAll]);

  const loadDisputes = useCallback(async () => {
    if (!isAdmin) return;
    setDisputesLoading(true);
    setDisputesError("");
    try {
      const res = await fetch(`${backend}/admin/disputes`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب النزاعات"));
      setDisputes(data.disputes || data.data || []);
    } catch (err) {
      setDisputesError(err.message || t("مش قادر أجيب النزاعات"));
    }
    setDisputesLoading(false);
  }, [isAdmin, t, token]);

  useEffect(() => {
    if (isAdmin) loadDisputes();
  }, [isAdmin, loadDisputes]);

  const move = async (order, status) => {
    setBusy(order.id);
    setActionError("");
    try {
      const res = await fetch(`${backend}/orders/${order.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("حصل خطأ، جرّب تاني"));
      await load();
      if (isAdmin && tab === "all") await loadAll();
      if (isAdmin) await loadDisputes();
    } catch (err) {
      setActionError(err.message || t("حصل خطأ، جرّب تاني"));
    }
    setBusy(null);
  };

  const sendDispute = async () => {
    if (!dialog || !dialog.order) return;
    setBusy(dialog.order.id);
    setActionError("");
    try {
      const res = await fetch(`${backend}/orders/${dialog.order.id}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ reason, details }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("حصل خطأ، جرّب تاني"));
      setDialog(null);
      setReason("");
      setDetails("");
      await load();
      if (isAdmin && tab === "all") await loadAll();
      if (isAdmin) await loadDisputes();
    } catch (err) {
      setActionError(err.message || t("حصل خطأ، جرّب تاني"));
    }
    setBusy(null);
  };

  const openDialog = (kind, order) => {
    setActionError("");
    setReason("");
    setDetails("");
    setDialog({ kind, order });
  };

  const when = (value) => {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat(locale || "ar-EG", {
      day: "numeric",
      month: "long",
    }).format(date);
  };

  const card = (order, side) => {
    const mine = side === "selling";
    const other = mine ? order.buyer_name : order.seller_name;
    return (
      <article key={order.id} className={classes.card}>
        <Link to={`/product/${order.product_id}`} className={classes.thumb}>
          {order.product_image ? (
            <img src={order.product_image} alt={order.product_title || ""} />
          ) : (
            <span className={classes.noImage}>
              <FontAwesomeIcon icon={faHandshake} />
            </span>
          )}
        </Link>
        <div className={classes.body}>
          <div className={classes.head}>
            <Link
              to={`/product/${order.product_id}`}
              className={classes.title}
            >
              {order.product_title || t("إعلان")}
            </Link>
            <span
              className={`${classes.chip} ${
                classes[`chip_${order.status}`] || ""
              }`}
            >
              {statusLabel(t, order.status)}
            </span>
          </div>

          <div className={classes.meta}>
            <span className={classes.deal}>{dealLabel(t, order.deal)}</span>
            <span>
              {mine
                ? t("لـ {name}", { name: other || "—" })
                : t("من {name}", { name: other || "—" })}
            </span>
            <span>{when(order.created_at)}</span>
            <span className={classes.num}>#{order.id}</span>
          </div>

          <OrderTimeline events={order.events} />

          {(order.status === "agreed" || order.status === "paid") && (
            <div className={classes.actions}>
              {mine && (
                <button
                  type="button"
                  className={classes.primary}
                  disabled={busy === order.id}
                  onClick={() => move(order, "completed")}
                >
                  <FontAwesomeIcon icon={faCheck} />
                  {t("أكّد إن الصفقة تمت")}
                </button>
              )}
              <button
                type="button"
                className={classes.ghost}
                disabled={busy === order.id}
                onClick={() => openDialog("cancel", order)}
              >
                {t("إلغاء")}
              </button>
              <button
                type="button"
                className={classes.danger}
                disabled={busy === order.id}
                onClick={() => openDialog("dispute", order)}
              >
                <FontAwesomeIcon icon={faFlag} />
                {t("افتح نزاع")}
              </button>
            </div>
          )}

          {order.status === "paid" && !mine && (
            <p className={classes.note}>
              {t("دفعت أونلاين. البايع بيأكد التسليم والصفقة بتخلص.")}
            </p>
          )}

          {order.status === "completed" && !mine && (
            <Link
              className={classes.review}
              to={`/product/${order.product_id}`}
            >
              {t("قيّم المنتج")}
            </Link>
          )}
          {order.status === "disputed" && (
            <p className={classes.note}>{t("النزاع مفتوح، وهنراجعه.")}</p>
          )}
          {order.status === "cancelled" && (
            <p className={classes.note}>{t("الصفقة دي اتلغت.")}</p>
          )}
        </div>
      </article>
    );
  };

  const list = tab === "buying" ? orders.buying : orders.selling;

  return (
    <div className={`${classes.page} container`}>
      <div className={classes.header}>
        <h1 className={classes.heading}>
          <FontAwesomeIcon icon={faHandshake} />
          {t("الصفقات")}
        </h1>
        <p className={classes.sub}>
          {t(
            "الدفع شغال من العربة: بتدفع مرة واحدة لكل الإعلانات اللي فيها، وكل إعلان بيبقى صفقة لوحده مع البايع بتاعه. بعد كده البايع بيأكد التسليم، الإعلان بيتقفل والتقييم بيفتح للمشتري."
          )}
        </p>
      </div>

      <div className={classes.tabs}>
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={`${classes.tab} ${
              tab === item.key ? classes.tabActive : ""
            }`}
            onClick={() => setTab(item.key)}
          >
            {t(item.label)}
            <span className={classes.count}>
              {item.key === "buying"
                ? orders.buying.length
                : orders.selling.length}
            </span>
          </button>
        ))}
        {isAdmin && (
          <button
            type="button"
            className={`${classes.tab} ${
              tab === "all" ? classes.tabActive : ""
            }`}
            onClick={() => setTab("all")}
          >
            {t("كل الأوردرات")}
            <span className={classes.count}>{allOrders.length}</span>
          </button>
        )}
        {isAdmin && (
          <button
            type="button"
            className={`${classes.tab} ${
              tab === "disputes" ? classes.tabActive : ""
            }`}
            onClick={() => setTab("disputes")}
          >
            {t("النزاعات")}
            <span
              className={`${classes.count} ${
                disputes.length ? classes.countAlert : ""
              }`}
            >
              {disputes.length}
            </span>
          </button>
        )}
      </div>

      {actionError && (
        <p className="text-danger fw-semibold text-center my-2">{actionError}</p>
      )}

      {loading ? (
        <Spinner side={50} color="var(--secondary-color)" className="mx-auto" />
      ) : error ? (
        <p className={classes.empty}>{error}</p>
      ) : tab === "all" ? (
        allOrders.length ? (
          <div className={classes.adminList}>
            {allOrders.map((order) => (
              <div key={order.id} className={classes.adminRow}>
                <span className={classes.num}>#{order.id}</span>
                <span className={classes.adminTitle}>
                  {order.product_title || t("إعلان")}
                </span>
                <span>
                  {order.buyer_name || "—"} ← {order.seller_name || "—"}
                </span>
                <span className={classes.deal}>{dealLabel(t, order.deal)}</span>
                <span
                  className={`${classes.chip} ${
                    classes[`chip_${order.status}`] || ""
                  }`}
                >
                  {statusLabel(t, order.status)}
                </span>
                <span>{when(order.created_at)}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className={classes.empty}>{t("مفيش أوردرات لسه.")}</p>
        )
      ) : tab === "disputes" ? (
        disputesLoading ? (
          <Spinner
            side={50}
            color="var(--secondary-color)"
            className="mx-auto"
          />
        ) : disputesError ? (
          <p className={classes.empty}>{disputesError}</p>
        ) : disputes.length ? (
          <div className={classes.list}>
            {disputes.map((dispute) => (
              <article key={dispute.id} className={classes.card}>
                <Link
                  to={`/product/${dispute.product_id}`}
                  className={classes.thumb}
                >
                  {dispute.product_image ? (
                    <img
                      src={dispute.product_image}
                      alt={dispute.product_title || ""}
                    />
                  ) : (
                    <span className={classes.noImage}>
                      <FontAwesomeIcon icon={faHandshake} />
                    </span>
                  )}
                </Link>
                <div className={classes.body}>
                  <div className={classes.head}>
                    <Link
                      to={`/product/${dispute.product_id}`}
                      className={classes.title}
                    >
                      {dispute.product_title || t("إعلان")}
                    </Link>
                    <span className={`${classes.chip} ${classes.chip_disputed}`}>
                      {t("نزاع مفتوح")}
                    </span>
                  </div>

                  <div className={classes.meta}>
                    <span className={classes.num}>#{dispute.order_id}</span>
                    <span className={classes.deal}>
                      {dealLabel(t, dispute.order_deal)}
                    </span>
                    <span>
                      {t("المشتري")}: {dispute.buyer_name || "—"}
                    </span>
                    <span>
                      {t("البائع")}: {dispute.seller_name || "—"}
                    </span>
                  </div>

                  <p className={classes.reason}>{dispute.reason}</p>
                  {dispute.details && (
                    <p className={classes.details}>{dispute.details}</p>
                  )}
                  <p className={classes.opener}>
                    <FontAwesomeIcon icon={faFlag} />
                    {t("فتحه")} {dispute.opened_by_name || "—"} ·{" "}
                    {when(dispute.created_at)}
                  </p>

                  <div className={classes.actions}>
                    <button
                      type="button"
                      className={classes.primary}
                      disabled={busy === dispute.order_id}
                      onClick={() =>
                        move({ id: dispute.order_id }, "completed")
                      }
                    >
                      <FontAwesomeIcon icon={faCheck} />
                      {t("أكّد إن الصفقة تمت")}
                    </button>
                    <button
                      type="button"
                      className={classes.danger}
                      disabled={busy === dispute.order_id}
                      onClick={() =>
                        move({ id: dispute.order_id }, "cancelled")
                      }
                    >
                      {t("إلغاء الصفقة")}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className={classes.emptyBox}>
            <p className={classes.empty}>{t("مفيش نزاعات مفتوحة.")}</p>
            <p className={classes.hint}>
              {t("لما حد يفتح نزاع على صفقة، هتلاقيه هنا بسبب مكتوب.")}
            </p>
          </div>
        )
      ) : list.length ? (
        <div className={classes.list}>
          {list.map((order) => card(order, tab))}
        </div>
      ) : (
        <div className={classes.emptyBox}>
          <p className={classes.empty}>
            {tab === "buying"
              ? t("مفيش صفقات بتشتريها لسه.")
              : t("مفيش صفقات بتبيعها لسه.")}
          </p>
          <p className={classes.hint}>
            {tab === "buying"
              ? t("من صفحة أي إعلان مش بتاعك، دوس «تمت الصفقة».")
              : t("لما حد يدوس «تمت الصفقة» على إعلانك، هتلاقيها هنا.")}
          </p>
        </div>
      )}

      {dialog && dialog.kind === "cancel" && (
        <Confirm
          actionHandler={() => {
            const target = dialog.order;
            setDialog(null);
            move(target, "cancelled");
          }}
          closureHandler={() => setDialog(null)}
          closing={false}
          loading={busy === dialog.order.id}
          title={t("إلغاء الصفقة")}
          confirmLabel={t("إلغاء")}
        >
          {t(
            "هتقفل الصفقة دي ومش هينفع ترجعها. الإعلان هيفضل زي ما هو، ولو الصفقة حصلت فعلًا تقدر تسجلها من جديد."
          )}
        </Confirm>
      )}

      {dialog && dialog.kind === "dispute" && (
        <Confirm
          actionHandler={sendDispute}
          closureHandler={() => setDialog(null)}
          closing={false}
          loading={busy === dialog.order.id}
          title={t("افتح نزاع")}
          confirmLabel={t("ابعت النزاع")}
        >
          <span className="d-block mb-2">
            {t("إيه اللي حصل؟ اكتبه بجملة، وهنراجع الصفقة.")}
          </span>
          <label className="fw-semibold d-block mb-1" htmlFor="dispute-reason">
            {t("سبب النزاع")}
          </label>
          <textarea
            id="dispute-reason"
            className="d-block w-100 p-2 rounded-2 border mb-2"
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <label className="fw-semibold d-block mb-1" htmlFor="dispute-details">
            {t("تفاصيل إضافية (اختياري)")}
          </label>
          <textarea
            id="dispute-details"
            className="d-block w-100 p-2 rounded-2 border"
            rows={3}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
        </Confirm>
      )}
    </div>
  );
};

export default Orders;
