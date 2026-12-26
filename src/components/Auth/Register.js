import { memo, useEffect, useMemo, useRef, useState } from "react";
import AuthInput from "./AuthInput";
import {
  faCamera,
  faEnvelope,
  faLock,
  faPhone,
  faUser,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { useNavigate, useLocation } from "react-router";
import { useDispatch } from "react-redux";
import { authenticateUser, updateUserData } from "../../store/auth-slice";
import { track } from "../../lib/analytics";
import { useI18n } from "../../i18n";
import { GOVS } from "../../utils/govs";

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
  /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);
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
  // Where they are: required, and the same list the listings use.
  const [city, setCity] = useState({ value: "", isTouched: false });
  // The picture is optional and never holds the sign-up up: it is uploaded
  // after the account exists, and the site keeps asking for it until it is
  // there (PhotoNudge + the profile page).
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");

  // One tap, one request. Without this a second tap while the first is still
  // travelling sends the same sign-up again, and Supabase answers the repeat
  // with 429 («you can only request this after 35 seconds») while the account
  // it already created sits there waiting for its mail to be opened.
  const submitting = useRef(false);

  const navigate = useNavigate();
  const location = useLocation();
  // Where to land after the account exists: the page they were on, with the
  // sign-in parameters taken out. Somebody who signed up because a listing
  // asked them to gets the listing back, not the home page.
  const backTo = (() => {
    const rest = new URLSearchParams(location.search);
    ["auth", "confirm", "email", "reset"].forEach((key) => rest.delete(key));
    const query = rest.toString();
    return `${location.pathname}${query ? `?${query}` : ""}`;
  })();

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
      passowrdConstraint(password.value) &&
      GOVS.includes(city.value);

    if (!isFormValid) {
      const touchInput = (prev) => ({ ...prev, isTouched: true });
      setName(touchInput);
      setPhone(touchInput);
      setEmail(touchInput);
      setPassword(touchInput);
      setCity(touchInput);
      return;
    }

    const formdata = new FormData();
    formdata.append("name", name.value.trim());
    formdata.append("phone_number", phone.value.trim());
    formdata.append("email", email.value.trim());
    formdata.append("password", password.value);
    formdata.append("city", city.value);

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
      // حساب جديد: الرقم ده هو اللي بيحسب نسبة التحويل من الزوار.
      track("signup");
      // With "Confirm email" on there is no session yet: the account exists but
      // cannot sign in until the link in the mail is opened. The form gives way
      // to the «اتعمل حساب» panel, so nothing invites a second sign-up.
      if (!data.token) {
        if (onSent) onSent(email.value.trim());
        return;
      }
      // Confirmation off: the sign-up already returned a session.
      dispatch(authenticateUser(data));
      // The picture chosen on the form goes up now that there is a session.
      // If it fails, nothing stops the person: the reminder asks again.
      if (photo) {
        try {
          const form = new FormData();
          form.append("image", photo);
          const up = await fetch(`${backend}/users/update_img`, {
            method: "POST",
            headers: { Authorization: `Bearer ${data.token}` },
            body: form,
          });
          if (up.ok) {
            const saved = await up.json().catch(() => ({}));
            const url = (saved && saved.user && saved.user.image) || null;
            if (url) dispatch(updateUserData({ image: url }));
          }
        } catch (err) {
          // Nothing to say here: they are inside, and the profile page has the
          // same upload with a real error message.
        }
      }
      navigate(backTo, { replace: true });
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
      <div className="my-3">
        <label htmlFor="signup-city" className="fw-semibold d-block mb-2" style={{ color: "var(--brand-ink)" }}>
          {t("المحافظة")}
        </label>
        <select
          id="signup-city"
          className="form-select rounded-2"
          value={city.value}
          onChange={(event) => setCity({ value: event.target.value, isTouched: true })}
          onBlur={() => setCity((prev) => ({ ...prev, isTouched: true }))}
        >
          <option value="">{t("اختار محافظتك")}</option>
          {GOVS.map((gov) => (
            <option key={gov} value={gov}>{gov}</option>
          ))}
        </select>
        {city.isTouched && !GOVS.includes(city.value) && (
          <p className="text-danger fw-semibold mb-0 mt-1" style={{ fontSize: "0.8rem" }}>
            {t("اختار محافظتك عشان الناس تعرف تلاقيك.")}
          </p>
        )}
      </div>
      <div className="my-3">
        <label
          htmlFor="signup-photo"
          className="fw-semibold d-block mb-2"
          style={{ color: "var(--brand-ink)" }}
        >
          {t("صورة شخصية")}
          <span className="d-inline-block me-2 fw-normal" style={{ color: "var(--ink-muted)" }}>
            {t("(اختياري)")}
          </span>
        </label>
        <div className="d-flex align-items-center gap-2">
          <label
            htmlFor="signup-photo"
            className="d-flex align-items-center justify-content-center rounded-circle border flex-shrink-0 overflow-hidden"
            style={{
              width: 56,
              height: 56,
              cursor: "pointer",
              backgroundColor: "var(--gold-wash)",
              borderColor: "var(--line-soft)",
              color: "var(--gold-ink)",
            }}
          >
            {photoPreview ? (
              <img
                src={photoPreview}
                alt=""
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              <FontAwesomeIcon icon={faCamera} />
            )}
          </label>
          <div className="flex-grow-1" style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            {t("اختياري — تقدر تضيفها بعدين من حسابك.")}
          </div>
          {photo && (
            <button
              type="button"
              onClick={() => {
                setPhoto(null);
                setPhotoPreview("");
              }}
              className="btn btn-sm border-0 bg-transparent d-flex align-items-center gap-1"
              style={{ color: "var(--danger)", fontSize: "0.8rem" }}
            >
              <FontAwesomeIcon icon={faXmark} />
              {t("شيل الصورة")}
            </button>
          )}
        </div>
        <input
          id="signup-photo"
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files && event.target.files[0];
            if (!file || !/^image\//.test(file.type || "")) return;
            setPhoto(file);
            const reader = new FileReader();
            reader.onload = (e) => setPhotoPreview(e.target.result);
            reader.readAsDataURL(file);
          }}
        />
      </div>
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
