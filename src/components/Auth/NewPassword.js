// The step the reset link lands on: a new password, then straight in.
//
// By the time this renders, App has already read the session out of the link
// (type=recovery) and stored it, so saving the password needs no other proof.
import { memo, useMemo, useState } from "react";
import { faLock } from "@fortawesome/free-solid-svg-icons";
import { useDispatch } from "react-redux";
import AuthInput from "./AuthInput";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { authenticateUser } from "../../store/auth-slice";
import { sessionUser } from "../../supabase/client";
import { useI18n } from "../../i18n";
import classes from "./Auth.module.css";

// The same rule the register form uses.
const passowrdConstraint = (value) =>
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(value);

const NewPassword = ({ onExpired, onDone }) => {
  const { t } = useI18n();
  const dispatch = useDispatch();
  const [password, setPassword] = useState({ value: "", isTouched: false });
  const [confirm, setConfirm] = useState({ value: "", isTouched: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const save = async (e) => {
    e.preventDefault();
    if (loading) return;
    const matches = password.value === confirm.value;
    if (!passowrdConstraint(password.value) || !matches) {
      setPassword((prev) => ({ ...prev, isTouched: true }));
      setConfirm((prev) => ({ ...prev, isTouched: true }));
      // The field itself says the two do not match; the line is for the server.
      return;
    }

    setLoading(true);
    setError("");
    const formdata = new FormData();
    formdata.append("password", password.value);

    try {
      const res = await fetch(`${backend}/users/update_password`, {
        method: "POST",
        body: formdata,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t("مش قادر أغير كلمة السر"));

      // The link's session is a real one now that a password is set: read the
      // profile and walk in, the same way a normal sign-in does.
      const restored = await sessionUser();
      if (restored) {
        dispatch(authenticateUser(restored));
        if (onDone) onDone();
        return;
      }
      throw new Error(t("اللينك ده انتهى، اطلب لينك جديد"));
    } catch (err) {
      setError(err.message || t("مش قادر أغير كلمة السر"));
      setLoading(false);
    }
  };

  return (
    <form onSubmit={save} noValidate>
      <p className="text-center mb-1">
        {t("اكتب كلمة السر الجديدة مرتين، وهتدخل على حسابك على طول.")}
      </p>
      <AuthInput
        autoFocus
        constraint={passowrdConstraint}
        icon={useMemo(() => faLock, [])}
        message={t(
          "لابد أن تكون كلمة السر مكونة من 8 رموز فأكثر وتتضمن حروف كبيرة وصغير وأرقام"
        )}
        placeholder={t("كلمة السر الجديدة")}
        type="password"
        onChange={setPassword}
        onBlur={setPassword}
        value={password.value}
        isTouched={password.isTouched}
      />
      <AuthInput
        constraint={(value) => value === password.value && value.length > 0}
        icon={useMemo(() => faLock, [])}
        message={t("كلمتين السر مش زي بعض")}
        placeholder={t("كلمة السر الجديدة تاني")}
        type="password"
        onChange={setConfirm}
        onBlur={setConfirm}
        value={confirm.value}
        isTouched={confirm.isTouched}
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
          {t("احفظ كلمة السر وادخل")}
        </button>
      )}
      <p className={`${classes.assumption} fw-semibold text-center mt-2 mb-0`}>
        <button type="button" className="border-0 bg-transparent" onClick={onExpired}>
          {t("اللينك مش شغال؟ اطلب واحد جديد")}
        </button>
      </p>
    </form>
  );
};

export default memo(NewPassword);
