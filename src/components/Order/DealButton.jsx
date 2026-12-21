// «تمت الصفقة» on a listing that is not yours.
//
// Pressing it records a deal on this listing: an order, with your confirmation
// already on it, waiting for the seller. No money moves — stage 1 only records
// that the two of you closed a deal, which then closes the listing and opens
// the review for you.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHandshake } from "@fortawesome/free-solid-svg-icons";
import Confirm from "../../UI/Confirm";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import { dealLabel, statusLabel } from "./orderStatus";
import { isRentedOut } from "../Product/ListingState";
import classes from "./DealButton.module.css";

const DEALS = ["buy", "rent", "swap"];

const DealButton = ({ product }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const authedUser = useSelector((state) => state.auth.user);
  const token = useSelector((state) => state.auth.token);
  const productId = product && (product.productId ?? product.id);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [deal, setDeal] = useState("");

  // What the listing is offered for. A listing can be offered for more than
  // one thing, and then the person says which one it was.
  const deals = useMemo(() => {
    const raw = Array.isArray(product && product.deals)
      ? product.deals
      : String((product && product.deal) || "").split(",");
    const list = raw
      .map((value) => String(value).trim().toLowerCase())
      .filter((value) => DEALS.includes(value));
    return list.length ? list : ["buy"];
  }, [product]);

  // The deal this person already has on this listing, if any.
  useEffect(() => {
    if (!authedUser || !productId) {
      setOrder(null);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    fetch(`${backend}/orders/for/${productId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => res.json())
      .then((data) => {
        if (alive) setOrder(data.order || null);
      })
      .catch(() => {
        // Nothing to show is the right answer here: the button still works.
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [authedUser, productId, token]);

  const open = () => {
    if (!authedUser) {
      navigate("?auth=login");
      return;
    }
    setError("");
    setDeal(deals[0]);
    setDialog(true);
  };

  const send = useCallback(async () => {
    setSending(true);
    setError("");
    try {
      const res = await fetch(`${backend}/orders`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ product_id: productId, deal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || t("حصل خطأ، جرّب تاني"));
      setOrder(data.order || data.data || null);
      setDialog(false);
    } catch (err) {
      setError(err.message || t("حصل خطأ، جرّب تاني"));
    }
    setSending(false);
  }, [deal, productId, t, token]);

  if (!product || !productId) return null;

  // A finished listing has nothing left to record.
  const state = String(
    product.state || product.listingState || product.listing_state || "active"
  ).toLowerCase();
  if (state === "sold" || state === "swapped") return null;
  // Out on rent: no new deal until its date passes. Whoever rented it still
  // sees their own deal here; everybody else gets the notify button on the
  // page instead (ProductDetails).
  const rented = isRentedOut(product);

  return (
    <div className={classes.wrap}>
      {order ? (
        <p className={classes.mine}>
          <FontAwesomeIcon icon={faHandshake} />
          <span>
            {t("صفقتك على الإعلان ده")}:{" "}
            <span className="fw-bold">{statusLabel(t, order.status)}</span>
          </span>
          <Link to="/orders" className={classes.link}>
            {t("شوف صفقاتك")}
          </Link>
        </p>
      ) : rented ? null : (
        <button
          type="button"
          className={classes.button}
          onClick={open}
          disabled={loading}
        >
          <FontAwesomeIcon icon={faHandshake} />
          {t("أكّد إن الصفقة تمت")}
        </button>
      )}

      {dialog && (
        <Confirm
          actionHandler={send}
          closureHandler={() => {
            if (!sending) setDialog(false);
          }}
          closing={false}
          loading={sending}
          title={t("تمت الصفقة")}
          confirmLabel={t("أكّد إن الصفقة تمت")}
        >
          {t("الصفقة على الإعلان ده حصلت فعلًا؟")}{" "}
          <span className="fw-semibold">({product.title})</span>
          <span className="d-block mt-2">
            {t(
              "مفيش فلوس بتتحرك هنا. البايع بيوصله إشعار يأكد الصفقة، ولما يأكد الإعلان بيتقفل والتقييم بيفتح لك."
            )}
          </span>
          {deals.length > 1 && (
            <span className="d-block mt-2">
              <label
                className="fw-semibold d-block mb-1"
                htmlFor="deal-kind"
              >
                {t("نوع الصفقة")}
              </label>
              <select
                id="deal-kind"
                className="w-100 p-2 rounded-2 border"
                value={deal}
                onChange={(event) => setDeal(event.target.value)}
              >
                {deals.map((value) => (
                  <option key={value} value={value}>
                    {dealLabel(t, value)}
                  </option>
                ))}
              </select>
            </span>
          )}
          {error && (
            <span className="d-block text-danger fw-semibold mt-2">{error}</span>
          )}
        </Confirm>
      )}
    </div>
  );
};

export default DealButton;
