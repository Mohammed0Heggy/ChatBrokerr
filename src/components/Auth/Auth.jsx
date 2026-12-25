import classes from "./Auth.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleInfo,
  faClose,
  faEnvelopeCircleCheck,
} from "@fortawesome/free-solid-svg-icons";
import { useSearchParams } from "react-router-dom";
import Login from "./Login";
import Register from "./Register";
import ForgotPassword from "./ForgotPassword";
import NewPassword from "./NewPassword";
import { memo, useState } from "react";
import Modal from "../../UI/Modal";
import { useI18n } from "../../i18n";

// The sign-in / sign-up card.
//
// It owns the one place a message can appear (the line above the form), so a
// failed request or a finished sign-up is never silent: before, Register set an
// alert that nothing rendered, which is why signing up looked like nothing had
// happened at all.
const Auth = (props) => {
  const { t } = useI18n();
  const [alert, setAlert] = useState({ error: false, message: "" });
  // The address a sign-up was just made for; while it is set the form gives way
  // to «اتعمل حساب» and the mail is what to do next.
  const [sentTo, setSentTo] = useState("");
  // The address a failed sign-in was tried with: the «اعمل حساب جديد» line
  // hands it to the register form so he does not type it twice.
  const [loginEmail, setLoginEmail] = useState("");
  // The address a sign-up was refused for because it already has an account.
  const [existsFor, setExistsFor] = useState("");
  // An address to fill into whichever form opens next.
  const [prefillEmail, setPrefillEmail] = useState("");
  const [params, setParams] = useSearchParams();

  const isLogin = params.get("auth") === "login";
  // Set by App when the browser comes back from the confirmation link without a
  // session to use: "ok" when the mail was confirmed, "expired" when the link
  // itself is no good.
  const confirmed = params.get("confirm");
  const confirmedEmail = params.get("email") || "";
  // "request" = the «نسيت كلمة السر؟» form; "new" = the step a reset link
  // lands on. Both live in the same card as sign-in.
  const resetStep = params.get("reset") || "";

  const switchTo = (next, email = "") => {
    setSentTo("");
    setPrefillEmail(email);
    setExistsFor("");
    setParams((prev) => {
      prev.set("auth", next);
      prev.delete("confirm");
      prev.delete("email");
      prev.delete("reset");
      return prev;
    });
  };

  const goToReset = (step) => {
    setSentTo("");
    setParams((prev) => {
      prev.set("auth", "login");
      prev.set("reset", step);
      return prev;
    });
  };

  const leaveReset = () => {
    setParams((prev) => {
      prev.delete("reset");
      return prev;
    });
  };

  const heading =
    existsFor
      ? ""
      : resetStep === "new"
      ? t("كلمة سر جديدة")
      : resetStep === "request"
      ? t("نسيت كلمة السر؟")
      : sentTo
      ? t("بص على إيميلك")
      : isLogin
      ? t("قم بتسجيل الدخول للمتابعة")
      : t("يرجى تعبئة المعلومات التالية");

  return (
    <Modal
      onClick={props.onClick}
      closing={props.closing}
      className={`${classes.auth} ${
        props.closing ? classes.closing : ""
      } bg-white position-fixed top-50 start-50  d-flex flex-column align-items-center p-4 rounded-3`}
    >
      <button
        onClick={props.onClick}
        className={`${classes.close} position-absolute border rounded-circle bg-transparent`}
      >
        <FontAwesomeIcon icon={faClose} />
      </button>
      <img
        className={classes.img}
        src={require("../../assets/logo.png")}
        alt="Chat Broker"
      />
      <h5 className="text-main text-nowrap mt-1 mb-3">
        <span className="text-sec">Chat</span> Broker
      </h5>
      {isLogin && !sentTo && !resetStep && !existsFor && (
        <h6 style={{ color: "var(--ink)" }} className={`${classes.hello} mb-0`}>
          {t("مرحبًا بك")}
        </h6>
      )}
      {heading && (
        <p style={{ color: "var(--brand-ink)" }} className="fw-semibold mb-2">
          {heading}
        </p>
      )}
      {!sentTo && !resetStep && !existsFor && (
        <p className={`${classes.assumption} fw-semibold`}>
          {isLogin ? `${t("ليس لديك حساب؟")} ` : `${t("لديك حساب؟")} `}
          <button
            className="border-0 bg-transparent"
            onClick={() => switchTo(isLogin ? "register" : "login")}
          >
            {isLogin ? t("اشترك دلوقتي") : t("تسجيل دخول")}
          </button>
        </p>
      )}
      {alert.message && (
        <p
          className={`${classes.alert} text-center mb-0 ${
            alert.error ? "text-danger" : "text-success"
          }`}
          role={alert.error ? "alert" : "status"}
        >
          {alert.message}
        </p>
      )}
      {/* Supabase answers the same thing for a wrong password and for an
          address that has no account, on purpose: nobody gets to probe which
          emails are registered. So a failed sign-in offers the way out. */}
      {isLogin && alert.error && !sentTo && !resetStep && !existsFor && (
        <p className={`${classes.assumption} fw-semibold mb-0 mt-1`}>
          {`${t("لو لسه مسجلش،")} `}
          <button
            className="border-0 bg-transparent"
            onClick={() => switchTo("register", loginEmail)}
          >
            {t("اعمل حساب جديد")}
          </button>
        </p>
      )}
      {existsFor ? (
        <div className={`${classes.done} text-center`} role="status">
          <FontAwesomeIcon icon={faCircleInfo} className={classes.doneIcon} />
          <p className="fw-bold mb-1">{t("الإيميل ده عليه حساب بالفعل")}</p>
          <p className="mb-1">{t("سجل دخول بالحساب ده:")}</p>
          <p className={classes.doneEmail} dir="ltr">
            {existsFor}
          </p>
          <p className={`${classes.assumption} fw-semibold mt-3 mb-0`}>
            <button
              className="border-0 bg-transparent"
              onClick={() => switchTo("login", existsFor)}
            >
              {t("تسجيل دخول")}
            </button>
          </p>
        </div>
      ) : resetStep === "new" ? (
        <NewPassword
          onExpired={() => goToReset("request")}
          onDone={() => {
            setParams((prev) => {
              prev.delete("reset");
              prev.delete("auth");
              return prev;
            });
          }}
        />
      ) : resetStep === "request" ? (
        <ForgotPassword
          initialEmail={loginEmail || confirmedEmail}
          onBack={leaveReset}
        />
      ) : sentTo ? (
        <div className={`${classes.done} text-center`} role="status">
          <FontAwesomeIcon
            icon={faEnvelopeCircleCheck}
            className={classes.doneIcon}
          />
          <p className="fw-bold mb-1">{t("اتعمل حساب ✓")}</p>
          <p className="mb-1">{t("بعتنالك رسالة تأكيد على:")}</p>
          <p className={classes.doneEmail} dir="ltr">
            {sentTo}
          </p>
          <p className="mb-2 mt-2">
            {t("افتحها ودوس على اللينك عشان الحساب يتفعّل، وبعدها تقدر تدخل.")}
          </p>
          <p className={classes.doneHint}>{t("لو مش لاقيها، بص في الـSpam")}</p>
          <p className={`${classes.assumption} fw-semibold mt-3 mb-0`}>
            {`${t("أكدت إيميلك؟")} `}
            <button
              className="border-0 bg-transparent"
              onClick={() => switchTo("login")}
            >
              {t("تسجيل دخول")}
            </button>
          </p>
        </div>
      ) : isLogin ? (
        <>
          {confirmed === "ok" && (
            <p className={`${classes.notice} text-center`} role="status">
              {t("تم تأكيد إيميلك ✓ ادخل ببياناتك.")}
            </p>
          )}
          {confirmed === "expired" && (
            <p
              className={`${classes.notice} ${classes.noticeError} text-center`}
              role="alert"
            >
              {t(
                "اللينك ده مش شغال (انتهت صلاحيته أو اتستخدم قبل كده). جرب تسجيل الدخول."
              )}
            </p>
          )}
          <Login
            setAlert={setAlert}
            initialEmail={confirmed ? confirmedEmail : prefillEmail}
            onFailed={setLoginEmail}
            onForgot={() => goToReset("request")}
          />
        </>
      ) : (
        <Register
          setAlert={setAlert}
          onSent={setSentTo}
          onExists={setExistsFor}
          initialEmail={prefillEmail}
        />
      )}
    </Modal>
  );
};

export default memo(Auth);
