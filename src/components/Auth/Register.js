import { memo, useEffect, useMemo, useState } from "react";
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

const Register = ({ setAlert }) => {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState({ value: "", isTouched: false });
  const [phone, setPhone] = useState({ value: "", isTouched: false });
  const [email, setEmail] = useState({ value: "", isTouched: false });
  const [password, setPassword] = useState({ value: "", isTouched: false });

  const navigate = useNavigate();

  useEffect(() => {
    setAlert({ error: false, message: "" });
  }, [setAlert]);

  const registerHandler = async (e) => {
    e.preventDefault();
    const isFormValid =
      nameConstraint(name.value) &&
      telConstraint(phone.value) &&
      emailConstraint(email.value) &&
      passowrdConstraint(password.value);

    if (isFormValid) {
      const formdata = new FormData();
      formdata.append("name", name.value);
      formdata.append("phone_number", phone.value);
      formdata.append("email", email.value);
      formdata.append("password", password.value);

      setLoading(true);
      try {
        const res = await fetch(`${backend}/users/register`, {
          method: "POST",
          body: formdata,
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        // With email confirmation on, there is no session yet: stay on the page
        // and tell them to open the mail instead of sending them to a login
        // that cannot work until they confirm.
        if (!data.token) {
          setAlert({
            error: false,
            message:
              data.message ||
              t(
                "تم إنشاء الحساب. افتح رسالة التأكيد اللي وصلك على البريد الأول."
              ),
          });
          setLoading(false);
          return;
        }
        navigate("?auth=login");
      } catch (err) {
        console.log(err);
        setAlert({ error: true, message: err.message });
      }
      setLoading(false);
    } else {
      const touchInput = (prev) => ({ ...prev, isTouched: true });
      setName(touchInput);
      setPhone(touchInput);
      setEmail(touchInput);
      setPassword(touchInput);
    }
  };

  return (
    <form>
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
          className="d-block w-100 p-2 mt-4 rounded-2 border-0 text-white"
          style={{ backgroundColor: "var(--secondary-color)" }}
          onClick={registerHandler}
        >
          {t("إنشاء حساب")}
        </button>
      )}
    </form>
  );
};

export default memo(Register);
