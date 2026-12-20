// Paying for the cart.
//
// The page never decides a price. The database reads every price itself
// (public.checkout_start), turns each listing in the cart into its own order,
// and the payment server asks Paymob for the total once. This page only shows
// what came back and then sends the browser to Paymob's hosted checkout.
//
// Coming back from that page proves nothing: the redirect is unsigned. So the
// page asks the server what the callback recorded, and says «مدفوعة» only when
// the server says paid.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faCircleCheck,
  faLock,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../UI/Spinner";
import { backend } from "../App";
import { useI18n } from "../i18n";
import { clearCart, removeFromCart } from "../store/cartSlice";
import { formatUntil, isRentedOut } from "../components/Product/ListingState";
import classes from "./Checkout.module.css";

// Every route in src/supabase/client.js answers with a wrapper
// ({ data, payload, checkout }), never the raw body. Reading .url or .status
// off the wrapper is what made the first version of this page say the gateway
// returned no link when it had. One place to unwrap, used by both calls.
const unwrap = (body) => {
  if (!body || typeof body !== "object") return {};
  return body.checkout || body.data || body.payload || body;
};

const POLL_EVERY_MS = 3000;
const POLL_LIMIT = 40; // about two minutes

const Checkout = () => {
  const { t, locale } = useI18n();
  const { checkoutId } = useParams();
  const dispatch = useDispatch();
  const items = useSelector((state) => state.cart.items);
  const token = useSelector((state) => state.auth.token);

  const [stage, setStage] = useState(checkoutId ? "waiting" : "review");
  const [checkout, setCheckout] = useState(null);
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false);
  const [missing, setMissing] = useState([]);
  // Listings that became a rental after they went into the cart. They are not
  // paid for: the page takes them out and says until when.
  const [rented, setRented] = useState([]);
  // Which items of this cart were already looked at, so the check runs once
  // per item instead of on every render.
  const checked = useRef(new Set());
  const timer = useRef(null);

  const total = items.reduce((sum, item) => sum + Number(item.price || 0), 0);
  const amount = Number((checkout && checkout.amount) || total || 0);

  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  // Ask the server what the callback wrote. This is the only thing that can
  // turn the page green.
  const readStatus = useCallback(
    async (id) => {
      const res = await fetch(`${backend}/checkout/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = unwrap(await res.json());
      if (!res.ok) throw new Error(data.message || t("مش قادر أجيب حالة الدفع"));
      return data;
    },
    [t, token]
  );

  useEffect(() => {
    if (stage !== "waiting" || !checkoutId) return undefined;
    let alive = true;
    let attempts = 0;

    const tick = async () => {
      attempts += 1;
      try {
        const data = await readStatus(checkoutId);
        if (!alive) return;
        setCheckout(data);
        if (data.status === "paid") {
          dispatch(clearCart());
          setStage("paid");
          return;
        }
        if (data.status === "failed" || data.status === "cancelled") {
          setError(data.failure_reason || t("الدفع ماحصلش"));
          setStage("failed");
          return;
        }
      } catch (err) {
        // A couple of misses while the callback lands is normal; a run of them
        // is worth showing.
        if (alive && attempts > 3) {
          setError(err.message || t("مش قادر أجيب حالة الدفع"));
          setStage("failed");
          return;
        }
      }
      if (!alive) return;
      if (attempts >= POLL_LIMIT) {
        setSlow(true);
        return;
      }
      timer.current = setTimeout(tick, POLL_EVERY_MS);
    };

    tick();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [stage, checkoutId, dispatch, readStatus, t]);

  const refresh = async () => {
    if (!checkoutId) return;
    setSlow(false);
    setStage("waiting");
  };

  // A listing can change between the cart and the payment: the owner may mark
  // it rented (or the rental may start from a completed deal). The cart holds
  // an id and a picture, not the listing's state, so every item is asked about
  // again and a rented one is taken out before any money moves.
  const recheckRented = useCallback(
    async (list) => {
      const rows = await Promise.all(
        (list || []).map(async (item) => {
          try {
            const res = await fetch(`${backend}/products/${item.id}`, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
            });
            if (!res.ok) return null; // gone is findMissing()'s job
            const body = await res.json().catch(() => null);
            const product =
              body &&
              (body.data ?? body.product ?? body.payload ?? (body.id ? body : null));
            if (!product || !isRentedOut(product)) return null;
            return { item, until: formatUntil(product, locale) };
          } catch (err) {
            // A network blip is not a rented listing.
            return null;
          }
        })
      );
      const found = rows.filter(Boolean);
      if (!found.length) return found;
      found.forEach((row) => dispatch(removeFromCart(row.item.id)));
      setRented((current) => {
        const seen = new Set(current.map((row) => String(row.item.id)));
        return [
          ...current,
          ...found.filter((row) => !seen.has(String(row.item.id))),
        ];
      });
      return found;
    },
    [dispatch, locale, token]
  );

  // Checked as soon as the cart is on screen, so nobody fills in a payment
  // page for something that is out on rent.
  useEffect(() => {
    if (stage !== "review") return;
    const pending = items.filter((item) => !checked.current.has(String(item.id)));
    if (!pending.length) return;
    pending.forEach((item) => checked.current.add(String(item.id)));
    recheckRented(pending);
  }, [stage, items, recheckRented]);

  // A listing can disappear between the cart and the payment (the seller
  // deleted it). The database refuses the whole cart, which is right: it must
  // not guess. But the cart knows the name and the picture of what is gone, so
  // the page can say «شاليه على البحر» instead of a number, and let him take
  // it out and pay for the rest.
  const findMissing = async () => {
    const checked = await Promise.all(
      items.map(async (item) => {
        try {
          const res = await fetch(`${backend}/products/${item.id}`, {
            headers: authHeaders,
          });
          if (res.status === 404) return item;
          const body = await res.json().catch(() => null);
          const product =
            body &&
            (body.data ?? body.product ?? body.payload ?? (body.id ? body : null));
          return product ? null : item;
        } catch (err) {
          // A network blip is not a missing listing.
          return null;
        }
      })
    );
    return checked.filter(Boolean);
  };

  const dropItem = (item) => {
    dispatch(removeFromCart(item.id));
    setMissing((current) => current.filter((row) => row.id !== item.id));
  };

  const pay = async () => {
    setError("");
    setMissing([]);
    setStage("opening");
    try {
      // Asked again here, not only when the page opened: the listing may have
      // been marked rented while this page was open.
      const blocked = await recheckRented(items);
      if (blocked.length) {
        setStage("review");
        return;
      }
      const res = await fetch(`${backend}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          product_ids: items.map((item) => Number(item.id)),
        }),
      });
      const data = unwrap(await res.json());
      if (!res.ok) {
        // The payment server runs the same rental rule before it charges
        // anything. When it is the one that refuses, the cart is corrected
        // here too, with the same block.
        if (Array.isArray(data.rented) && data.rented.length) {
          const rows = data.rented.map((row) => ({
            item:
              items.find((entry) => String(entry.id) === String(row.id)) || {
                id: String(row.id),
                title: row.title,
              },
            until: formatUntil({ rentUntil: row.until }, locale),
          }));
          rows.forEach((row) => dispatch(removeFromCart(row.item.id)));
          setRented((current) => {
            const seen = new Set(current.map((row) => String(row.item.id)));
            return [
              ...current,
              ...rows.filter((row) => !seen.has(String(row.item.id))),
            ];
          });
          setStage("review");
          return;
        }
        const gone = await findMissing();
        if (gone.length) {
          setMissing(gone);
          setError("");
          setStage("review");
          return;
        }
        throw new Error(
          [data.message, data.detail].filter(Boolean).join("\n") ||
            t("حصل خطأ، جرّب تاني")
        );
      }
      if (!data.url) {
        console.error("Chat Broker: paymob-checkout answered without a link", data);
        throw new Error(
          [data.message, data.detail].filter(Boolean).join("\n") ||
            t("بوابة الدفع مارجعتش رابط دفع")
        );
      }
      // Off to Paymob's own page. The card details never touch this site.
      window.location.href = data.url;
    } catch (err) {
      setError(err.message || t("حصل خطأ، جرّب تاني"));
      setStage("review");
    }
  };

  const money = (value) => Number(value || 0).toLocaleString("en-US");

  const summary = (
    <>
      <div className={classes.items}>
        {items.map((item) => (
          <div key={item.id} className={classes.item}>
            <Link to={`/product/${item.id}`} className={classes.thumb}>
              {item.image ? (
                <img src={item.image} alt={item.title || ""} />
              ) : (
                <span className={classes.noImage} />
              )}
            </Link>
            <div className={classes.itemBody}>
              <Link to={`/product/${item.id}`} className={classes.title}>
                {item.title || t("إعلان")}
              </Link>
              {item.city && <span className={classes.city}>{item.city}</span>}
            </div>
            <span className={classes.price}>
              {money(item.price)} {t("جنيه")}
            </span>
          </div>
        ))}
      </div>

      <div className={classes.total}>
        <span>{t("الإجمالي")}</span>
        <span className={classes.totalValue}>
          {money(amount)} {t("جنيه")}
        </span>
      </div>
    </>
  );

  return (
    <main className={`${classes.page} container`}>
      <div className={classes.header}>
        <h1 className={classes.heading}>
          <FontAwesomeIcon icon={faLock} />
          {t("الدفع")}
        </h1>
        <p className={classes.sub}>
          {t(
            "كل إعلان في العربة بيتحول لصفقة لوحده مع البايع بتاعه، والدفع واحد للكل. الكارت بيتكتب على صفحة باي موب، ومش بيوصل للموقع."
          )}
        </p>
      </div>

      {error && stage !== "review" && (
        <p className={classes.error}>
          <FontAwesomeIcon icon={faTriangleExclamation} />
          {error}
        </p>
      )}

      {stage === "review" && (
        <>
          {rented.length > 0 && (
            <div className={classes.rented}>
              <p className={classes.rentedTitle}>
                {t("الإعلانات دي بقت متأجرة، شيلناها من العربة:")}
              </p>
              {rented.map((row) => (
                <div key={row.item.id} className={classes.missingRow}>
                  <span className={classes.missingThumb}>
                    {row.item.image ? (
                      <img src={row.item.image} alt={row.item.title || ""} />
                    ) : null}
                  </span>
                  <span className={classes.rentedName}>
                    {row.item.title || t("إعلان")}
                  </span>
                  <span className={classes.rentedDate}>
                    {row.until
                      ? t("متأجر لحد {date}", { date: row.until })
                      : t("متأجر")}
                  </span>
                </div>
              ))}
              <p className={classes.rentedHint}>
                {t(
                  "الإعلان المتأجر مايتدفعش لحد ما التاريخ ده يعدّي، وبيرجع متاح لوحده بعدها."
                )}
              </p>
            </div>
          )}
          {items.length === 0 ? (
            <div className={classes.state}>
              <p className={classes.stateTitle}>{t("العربة فاضية.")}</p>
              <Link to="/" className={classes.primary}>
                {t("تصفح المنتجات")}
              </Link>
            </div>
          ) : (
            <>
              {missing.length > 0 && (
                <div className={classes.missing}>
                  <p className={classes.missingTitle}>
                    {t("الإعلانات دي مش موجودة خلاص، شيلها من العربة وكمّل الدفع للباقي:")}
                  </p>
                  {missing.map((item) => (
                    <div key={item.id} className={classes.missingRow}>
                      <span className={classes.missingThumb}>
                        {item.image ? (
                          <img src={item.image} alt={item.title || ""} />
                        ) : null}
                      </span>
                      <span className={classes.missingName}>
                        {item.title || t("إعلان")}
                      </span>
                      <button
                        type="button"
                        className={classes.missingDrop}
                        onClick={() => dropItem(item)}
                      >
                        {t("شيله من العربة")}
                      </button>
                    </div>
                  ))}
                  <p className={classes.missingHint}>
                    {t(
                      "الإعلان ده صاحبه شاله من الموقع. لو شيلته من العربة، الدفع هيكمّل على اللي فاضل."
                    )}
                  </p>
                </div>
              )}

              {summary}
              {error && <p className={classes.error}>{error}</p>}
              <button
                type="button"
                className={classes.primaryWide}
                onClick={pay}
              >
                <FontAwesomeIcon icon={faLock} />
                {t("ادفع {amount} جنيه", { amount: money(total) })}
              </button>
              <Link to="/cart" className={classes.back}>
                <FontAwesomeIcon icon={faArrowLeft} />
                {t("رجوع للعربة")}
              </Link>
            </>
          )}
        </>
      )}

      {stage === "opening" && (
        <div className={classes.state}>
          <Spinner side={46} color="var(--secondary-color)" />
          <p className={classes.stateTitle}>{t("بنجهز صفحة الدفع…")}</p>
        </div>
      )}

      {stage === "waiting" && (
        <div className={classes.state}>
          {slow ? (
            <>
              <FontAwesomeIcon
                icon={faTriangleExclamation}
                className={classes.warnIcon}
              />
              <p className={classes.stateTitle}>
                {t("لسه مستنيين تأكيد الدفع من البوابة.")}
              </p>
              <p className={classes.stateText}>
                {t(
                  "لو خلصت الدفع فعلًا، اضغط «حدّث الحالة». لو قفلت الصفحة قبل ما تدفع، العملية هتتلغي والإعلانات ترجع متاحة."
                )}
              </p>
              <button
                type="button"
                className={classes.primary}
                onClick={refresh}
              >
                {t("حدّث الحالة")}
              </button>
            </>
          ) : (
            <>
              <Spinner side={46} color="var(--secondary-color)" />
              <p className={classes.stateTitle}>
                {t("مستنيين تأكيد الدفع من بوابة الدفع…")}
              </p>
              <p className={classes.stateText}>
                {t(
                  "متقفلش الصفحة. الصفحة دي بتتأكد من السيرفر، مش من المتصفح، فممكن تاخد ثانية."
                )}
              </p>
            </>
          )}
          {checkout && (
            <p className={classes.stateMeta}>
              {t("الإجمالي")}: {money(checkout.amount)} {t("جنيه")} · #
              {checkout.checkout_id}
            </p>
          )}
        </div>
      )}

      {stage === "paid" && (
        <div className={classes.state}>
          <FontAwesomeIcon icon={faCircleCheck} className={classes.okIcon} />
          <p className={classes.stateTitle}>{t("اتدفعت خلاص ✓")}</p>
          <p className={classes.stateText}>
            {t(
              "الفلوس وصلت لبوابة الدفع، وكل إعلان بقى صفقة مدفوعة. البايع بيلاقيها في «الصفقات» ويأكد التسليم، وبعدها التقييم بيفتح لك."
            )}
          </p>
          {checkout && (
            <p className={classes.stateMeta}>
              {money(checkout.amount)} {t("جنيه")} · #{checkout.checkout_id}
            </p>
          )}
          <div className={classes.stateActions}>
            <Link to="/orders" className={classes.primary}>
              {t("شوف صفقاتك")}
            </Link>
            <Link to="/" className={classes.ghost}>
              {t("تصفح المنتجات")}
            </Link>
          </div>
        </div>
      )}

      {stage === "failed" && (
        <div className={classes.state}>
          <FontAwesomeIcon
            icon={faTriangleExclamation}
            className={classes.warnIcon}
          />
          <p className={classes.stateTitle}>{t("الدفع ماحصلش")}</p>
          <p className={classes.stateText}>{error}</p>
          <p className={classes.stateText}>
            {t("مفيش فلوس اتخصمت. الإعلانات رجعت متاحة، وتقدر تجرب تاني.")}
          </p>
          <div className={classes.stateActions}>
            <Link to="/cart" className={classes.primary}>
              {t("ارجع للعربة وجرّب تاني")}
            </Link>
            <Link to="/orders" className={classes.ghost}>
              {t("شوف صفقاتك")}
            </Link>
          </div>
        </div>
      )}
    </main>
  );
};

export default Checkout;
