import { memo, useEffect, useMemo, useRef, useState } from "react";
import AuthInput from "./AuthInput";
import {
  faEnvelope,
  faLock,
  faPhone,
  faUser,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { useNavigate } from "react-router";
import { useDispatch } from "react-redux";
import { authenticateUser } from "../../store/auth-slice";
import { useI18n } from "../../i18n";

// A real name, not a username: Arabic or Latin letters, spaces between the
// parts, and the few marks people actually write (like "عبد الله" or "Al-Sayed").
const nameConstraint = (value) => {
  const text = String(value || "").trim();
  if (text.length < 2 || text.length > 50) return false;
  if (!/^[\p{L}\p{M}][\p{L}\p{M} '.-]*$/u.test(text)) return false;
  // At least two letters, so "a" or "-" alone does not pass.
  return (text.match(/[\p{L}\p{M}]/gu) || []).length >= 2;
};
const telConstraint = (value) => /^\d{6,}$/.test(value);
const emailConstraint = (value) =>
  /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);
const passowrdConstraint = (value) =>
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(value);

const Register = ({ setAlert, onSent, onExists, initialEmail = "" }) => {
  const { t } = useI18n();
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState({ value: "", isTouched: false });
  const [phone, setPhone] = useState({ value: "", isTouched: false });
  // An address typed on the login form arrives here, so only the name, the
  // phone and the password are left to fill.
  const [email, setEmail] = useState({
    value: initialEmail,
    isTouched: false,
  });
  const [password, setPassword] = useState({ value: "", isTouched: false });

  // One tap, one request. Without this a second tap while the first is still
  // travelling sends the same sign-up again, and Supabase answers the repeat
  // with 429 («you can only request this after 35 seconds») while the account
  // it already created sits there waiting for its mail to be opened.
  const submitting = useRef(false);

  const navigate = useNavigate();

  useEffect(() => {
    setAlert({ error: false, message: "" });
  }, [setAlert]);

  const registerHandler = async (e) => {
    e.preventDefault();
    if (submitting.current) return;

    const isFormValid =
      nameConstraint(name.value) &&
      telConstraint(phone.value) &&
      emailConstraint(email.value) &&
      passowrdConstraint(password.value);

    if (!isFormValid) {
      const touchInput = (prev) => ({ ...prev, isTouched: true });
      setName(touchInput);
      setPhone(touchInput);
      setEmail(touchInput);
      setPassword(touchInput);
      return;
    }

    const formdata = new FormData();
    formdata.append("name", name.value.trim());
    formdata.append("phone_number", phone.value.trim());
    formdata.append("email", email.value.trim());
    formdata.append("password", password.value);

    submitting.current = true;
    setLoading(true);
    setAlert({ error: false, message: "" });
    try {
      const res = await fetch(`${backend}/users/register`, {
        method: "POST",
        body: formdata,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || t("إنشاء الحساب فشل"));
      }
      // The address is taken: the card says so and offers the way in.
      if (data.exists) {
        if (onExists) onExists(email.value.trim());
        return;
      }
      // With "Confirm email" on there is no session yet: the account exists but
      // cannot sign in until the link in the mail is opened. The form gives way
      // to the «اتعمل حساب» panel, so nothing invites a second sign-up.
      if (!data.token) {
        if (onSent) onSent(email.value.trim());
        return;
      }
      // Confirmation off: the sign-up already returned a session.
      dispatch(authenticateUser(data));
      navigate("/");
    } catch (err) {
      setAlert({ error: true, message: err.message || t("إنشاء الحساب فشل") });
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <form onSubmit={registerHandler} noValidate>
      <AuthInput
        autoFocus
        constraint={nameConstraint}
        icon={useMemo(() => faUser, [])}
        message={t("الاسم غير صحيح")}
        placeholder={t("الاسم")}
        onChange={setName}
        onBlur={setName}
        value={name.value}
        isTouched={name.isTouched}
      />
      <AuthInput
        constraint={telConstraint}
        icon={useMemo(() => faPhone, [])}
        message={t("رقم الهاتف غير صحيح")}
        placeholder={t("رقم الهاتف")}
        type="tel"
        onChange={setPhone}
        onBlur={setPhone}
        value={phone.value}
        isTouched={phone.isTouched}
      />
      <AuthInput
        constraint={emailConstraint}
        icon={useMemo(() => faEnvelope, [])}
        message={t("البريد الإلكتروني غير صحيح")}
        placeholder={t("البريد الإلكتروني")}
        type="email"
        onChange={setEmail}
        onBlur={setEmail}
        value={email.value}
        isTouched={email.isTouched}
      />
      <AuthInput
        constraint={passowrdConstraint}
        icon={useMemo(() => faLock, [])}
        message={t(
          "لابد أن تكون كلمة السر مكونة من 8 رموز فأكثر وتتضمن حروف كبيرة وصغير وأرقام"
        )}
        placeholder={t("كلمة السر")}
        type="password"
        onChange={setPassword}
        onBlur={setPassword}
        value={password.value}
        isTouched={password.isTouched}
      />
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
          {t("إنشاء حساب")}
        </button>
      )}
    </form>
  );
};

export default memo(Register);
