// «نسيت كلمة السر؟»: ask for the address, Supabase mails the reset link.
//
// The mail brings him back with a session in the hash (type=recovery); App
// reads it and opens the new-password step instead of signing him in.
import { memo, useMemo, useState } from "react";
import { faEnvelope, faEnvelopeCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import AuthInput from "./AuthInput";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import classes from "./Auth.module.css";

const emailConstraint = (value) =>
  /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);

const ForgotPassword = ({ initialEmail = "", onBack }) => {
  const { t } = useI18n();
  const [email, setEmail] = useState({
    value: initialEmail,
    isTouched: false,
  });
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const [error, setError] = useState("");
  // Called before the early return below, so the hook order never changes.
  const envelopeIcon = useMemo(() => faEnvelope, []);

  const send = async (e) => {
    e.preventDefault();
    if (loading) return;
    if (!emailConstraint(email.value)) {
      setEmail((prev) => ({ ...prev, isTouched: true }));
      return;
    }

    setLoading(true);
    setError("");
    const formdata = new FormData();
    formdata.append("email", email.value.trim());

    try {
      const res = await fetch(`${backend}/users/forgot_password`, {
        method: "POST",
        body: formdata,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t("مش قادر أبعت اللينك"));
      setSentTo(email.value.trim());
    } catch (err) {
      setError(err.message || t("مش قادر أبعت اللينك"));
    }
    setLoading(false);
  };

  if (sentTo) {
    return (
      <div className={`${classes.done} text-center`} role="status">
        <FontAwesomeIcon
          icon={faEnvelopeCircleCheck}
          className={classes.doneIcon}
        />
        <p className="fw-bold mb-1">{t("بص على إيميلك ✓")}</p>
        <p className="mb-1">{t("بعتنالك لينك تغيير كلمة السر على:")}</p>
        <p className={classes.doneEmail} dir="ltr">
          {sentTo}
        </p>
        <p className="mb-2 mt-2">
          {t("افتحه ودوس على اللينك، وهترجع هنا تكتب كلمة سر جديدة.")}
        </p>
        <p className={classes.doneHint}>{t("لو مش لاقيه، بص في الـSpam")}</p>
        <p className={`${classes.assumption} fw-semibold mt-3 mb-0`}>
          <button className="border-0 bg-transparent" onClick={onBack}>
            {t("رجوع لتسجيل الدخول")}
          </button>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={send} noValidate>
      <p className="text-center mb-1">
        {t("اكتب إيميلك وهنبعتلك لينك تغيّر منه كلمة السر.")}
      </p>
      <AuthInput
        autoFocus
        constraint={emailConstraint}
        icon={envelopeIcon}
        message={t("البريد الإلكتروني غير صحيح")}
        placeholder={t("البريد الإلكتروني")}
        type="email"
        onChange={setEmail}
        onBlur={setEmail}
        value={email.value}
        isTouched={email.isTouched}
      />
      {error && (
        <p className="text-danger text-center mt-2 mb-0" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <Spinner
          side={30}
          stroke={3.5}
          color="var(--secondary-color)"
          className="mx-auto mt-3"
        />
      ) : (
        <button
          type="submit"
          className="d-block w-100 p-2 mt-4 rounded-2 border-0 text-white"
          style={{ backgroundColor: "var(--secondary-color)" }}
        >
          {t("ابعت لينك التغيير")}
        </button>
      )}
      <p className={`${classes.assumption} fw-semibold text-center mt-2 mb-0`}>
        <button className="border-0 bg-transparent" onClick={onBack}>
          {t("رجوع لتسجيل الدخول")}
        </button>
      </p>
    </form>
  );
};

export default memo(ForgotPassword);
