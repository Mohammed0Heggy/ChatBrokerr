// «بلّغني لما يرجع متاح» on a listing that is out on rent.
//
// The request is a row in public.rental_notices
// (supabase/rental-availability-20261220.sql), and the notification is written
// on the day the rental ends — the app asks the database for due notices
// whenever it loads the bell, so nothing has to run in the background.
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBell, faCheck } from "@fortawesome/free-solid-svg-icons";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import classes from "./RentNotifyButton.module.css";

const RentNotifyButton = ({ product }) => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const authedUser = useSelector((state) => state.auth.user);
  const token = useSelector((state) => state.auth.token);
  const productId = product && (product.productId ?? product.id);
  const [watching, setWatching] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Has this person already asked? A signed-out visitor has not.
  useEffect(() => {
    if (!authedUser || !productId) {
      setWatching(false);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    fetch(`${backend}/products/${productId}/watch`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive || !data) return;
        setWatching(Boolean(data.watching ?? data.data?.watching));
      })
      .catch(() => {
        // No answer is no request: the button still works.
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [authedUser, productId, token]);

  const send = useCallback(
    async (method) => {
      if (!authedUser) {
        navigate("?auth=login");
        return;
      }
      setBusy(true);
      setError("");
      try {
        const res = await fetch(`${backend}/products/${productId}/watch`, {
          method,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || t("مش قادر أسجل طلبك، جرّب تاني"));
        }
        setWatching(method === "POST");
      } catch (err) {
        setError(err.message || t("مش قادر أسجل طلبك، جرّب تاني"));
      }
      setBusy(false);
    },
    [authedUser, navigate, productId, t, token]
  );

  if (!productId) return null;

  return (
    <div className={classes.wrap}>
      {watching ? (
        <div className={classes.done}>
          <FontAwesomeIcon icon={faCheck} />
          <span>{t("هنبعتلك إشعار أول ما الإعلان يرجع متاح.")}</span>
          <button
            type="button"
            className={classes.cancel}
            disabled={busy}
            onClick={() => send("DELETE")}
          >
            {t("إلغاء")}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={classes.button}
          disabled={busy || loading}
          onClick={() => send("POST")}
        >
          <FontAwesomeIcon icon={faBell} />
          {busy ? t("بيتسجل...") : t("بلّغني لما يرجع متاح")}
        </button>
      )}
      {error && <p className={classes.error}>{error}</p>}
    </div>
  );
};

export default RentNotifyButton;
