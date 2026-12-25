// Deleting the account, from the profile page.
//
// Two steps on purpose: an alert that says exactly what disappears, then the
// password. The deletion itself is server work — only the service role may
// remove a user from auth.users — so this asks
// supabase/functions/delete-account, which checks the password again and
// decides what happens to the listings and the orders.
import { memo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faLock,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import Modal from "../../UI/Modal";
import AuthInput from "../Auth/AuthInput";
import Spinner from "../../UI/Spinner";
import { backend } from "../../App";
import { useI18n } from "../../i18n";
import classes from "./DeleteAccount.module.css";

const DeleteAccount = ({ onClose, onDeleted }) => {
  const { t } = useI18n();
  const [step, setStep] = useState("confirm");
  const [password, setPassword] = useState({ value: "", isTouched: false });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [closing, setClosing] = useState(false);

  const close = () => {
    if (loading) return;
    setClosing(true);
    setTimeout(onClose, 180);
  };

  const remove = async () => {
    if (loading) return;
    if (!password.value) {
      setPassword((prev) => ({ ...prev, isTouched: true }));
      return;
    }

    setLoading(true);
    setError("");
    const formdata = new FormData();
    formdata.append("password", password.value);

    try {
      const res = await fetch(`${backend}/users/delete_account`, {
        method: "POST",
        body: formdata,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || t("حذف الحساب فشل"));
      onDeleted();
    } catch (err) {
      setError(err.message || t("حذف الحساب فشل"));
      setLoading(false);
    }
  };

  return (
    <Modal
      closing={closing}
      onClick={close}
      style={{ width: "460px", maxWidth: "100%" }}
      className={`${classes.box} ${
        closing ? classes.closing : ""
      } position-fixed top-50 start-50 bg-white p-3 rounded-2 shadow`}
    >
      <h3 className="text-main d-flex align-items-center gap-2">
        <FontAwesomeIcon icon={faTriangleExclamation} style={{ color: "var(--danger)" }} />
        {t("حذف الحساب")}
      </h3>

      {step === "confirm" ? (
        <>
          <p className="text-secondary mb-2">
            {t("هيتحذف حسابك نهائيًا، ومفيش رجوع فيه:")}
          </p>
          <ul className={classes.list}>
            <li>{t("إعلاناتك هتشيل من الموقع.")}</li>
            <li>
              {t("الاسم والإيميل والتليفون والصورة بتوعك هتتمسح من حسابك.")}
            </li>
            <li>{t("محادثاتك هتتشال، ومش هتقدر تدخل تاني بنفس الإيميل.")}</li>
            <li>
              {t(
                "الصفقات اللي خلصت بتفضل مسجلة للطرف التاني باسم «حساب محذوف»."
              )}
            </li>
          </ul>
          <div className="d-flex gap-2">
            <button
              type="button"
              onClick={() => setStep("password")}
              className="btn text-white"
              style={{ backgroundColor: "var(--danger)" }}
            >
              {t("احذف حسابي")}
            </button>
            <button
              type="button"
              onClick={close}
              className="btn btn-outline border border-sec text-sec"
            >
              {t("إلغاء")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-secondary mb-1">
            {t("اكتب كلمة السر عشان نتأكد إنه انت.")}
          </p>
          <AuthInput
            autoFocus
            constraint={(value) => String(value || "").length > 0}
            icon={faLock}
            message={t("كلمة السر مطلوبة")}
            placeholder={t("كلمة السر")}
            type="password"
            onChange={setPassword}
            onBlur={setPassword}
            value={password.value}
            isTouched={password.isTouched}
          />
          {error && (
            <p className="text-danger mt-2 mb-0" role="alert">
              {error}
            </p>
          )}
          <div className="d-flex align-items-center gap-2 mt-4">
            {loading ? (
              <Spinner side={40} color="var(--danger)" stroke={4} />
            ) : (
              <>
                <button
                  type="button"
                  onClick={remove}
                  className="btn text-white"
                  style={{ backgroundColor: "var(--danger)" }}
                >
                  {t("احذف الحساب نهائيًا")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("confirm");
                    setError("");
                  }}
                  className="btn btn-outline border border-sec text-sec"
                >
                  {t("رجوع")}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </Modal>
  );
};

export default memo(DeleteAccount);
