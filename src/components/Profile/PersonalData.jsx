import React, { useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCamera } from "@fortawesome/free-solid-svg-icons";
import ProfileHeader from "./ProfileHeader";
import { useDispatch, useSelector } from "react-redux";
import { backend } from "../../App";
import Spinner from "../../UI/Spinner";
import { updateUserData } from "../../store/auth-slice";
import { useI18n } from "../../i18n";
import { GOVS } from "../../utils/govs";
import Avatar from "../Avatar";

const fNameConstraint = (value) => /^[a-zA-Z0-9_]{3,20}$/.test(value);
const phoneConstraint = (value) => /^\d{6,}$/.test(value);
const emailConstraint = (value) =>
  /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);

const PersonalData = ({ loading, data, error }) => {
  const { t } = useI18n();
  const token = useSelector((state) => state.auth.token);
  const [edit, setEdit] = useState(false);
  const [updateLoading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [image, setImage] = useState(null);
  // The real picture, or null. The reminder on this page and the one across
  // the site both read this, so it is the one thing an upload has to set.
  const [photoUrl, setPhotoUrl] = useState(null);
  const [photoError, setPhotoError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [firstName, setFirstName] = useState({
    value: "",
    valid: true,
  });
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState({ value: "", valid: true });
  // The city lives on the profile now, so the admin can see where a person is
  // without opening one of their listings.
  const [city, setCity] = useState({ value: "", valid: true });
  const [email, setEmail] = useState({ value: "", valid: true });
  const dispatch = useDispatch();

  useEffect(() => {
    if (data) {
      setPhotoUrl(data.image || null);
      setImage(data.image || null);
      setFirstName((prev) => ({ ...prev, value: data.name }));
      setPhone((prev) => ({ ...prev, value: data.phone_number }));
      setEmail((prev) => ({ ...prev, value: data.email }));
      setCity((prev) => ({ ...prev, value: data.city || "" }));
    }
  }, [data]);

  const handleUploadImage = async (file) => {
    setUploadingImage(true);
    setPhotoError("");
    try {
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch(`${backend}/users/update_img`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });
      const saved = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(saved.message || "");
      const url = (saved && saved.user && saved.user.image) || null;
      if (url) {
        // The saved picture replaces the preview, and the store learns about
        // it so the reminder disappears everywhere at once.
        setPhotoUrl(url);
        setImage(url);
        dispatch(updateUserData({ image: url }));
      }
    } catch (err) {
      setPhotoError(err.message || t("الصورة مترفعتش. جرّب تاني."));
    }
    setUploadingImage(false);
  };

  const handleChangePhoto = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setImage(e.target.result);
        handleUploadImage(file);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (
      fNameConstraint(firstName.valid) &&
      emailConstraint(email.value) &&
      phoneConstraint(phone.value)
    ) {
      const updateData = async () => {
        setLoading(true);
        setSaveError("");
        try {
          const newData = {
            name: firstName.value,
            phone_number: phone.value,
            city: city.value || null,
          };

          const res = await fetch(`${backend}/users/update_details`, {
            method: "PUT",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ ...newData, address: "st" }),
          });
          if (!res.ok) throw new Error();
          setEdit(false);
          dispatch(updateUserData(newData));
        } catch (err) {
          setSaveError(err.message || t("التعديلات ماحفظتش. جرّب تاني."));
        }
        setLoading(false);
      };
      updateData();
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="bg-light rounded-3 my-3 overflow-hidden">
        <ProfileHeader
          edit={edit || loading || error}
          setEdit={setEdit}
          title={t("البيانات الشخصية")}
        />
        {error ? (
          <p className="text-center text-danger">
            {t("خطأ في تحميل البيانات!")}
          </p>
        ) : loading ? (
          <Spinner
            side={50}
            stroke={4}
            color="var(--secondary-color)"
            className="mx-auto my-3"
          />
        ) : (
          <div style={{ maxWidth: "80%" }} className="mx-auto my-3">
            {!photoUrl && !uploadingImage && (
              <div
                className="d-flex align-items-start gap-2 rounded-3 p-3 mb-3"
                style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
              >
                <FontAwesomeIcon
                  icon={faCamera}
                  style={{ color: "var(--gold-ink)", marginTop: 3 }}
                />
                <div className="flex-grow-1">
                  <p
                    className="fw-bold mb-1"
                    style={{ color: "var(--brand-ink)", fontSize: "0.9rem" }}
                  >
                    {t("لسه مفيش صورة شخصية")}
                  </p>
                  <p className="mb-2" style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                    {t("الصورة بتخلي اللي بتتعامل معاه يطمن. مش شرط، بس بتفرق كتير.")}
                  </p>
                  <label
                    htmlFor="change-photo"
                    className="btn btn-sm border-0 rounded-pill text-white px-3 py-1 mb-0"
                    style={{ backgroundColor: "var(--secondary-color)", cursor: "pointer" }}
                  >
                    {t("أضف صورة")}
                  </label>
                </div>
              </div>
            )}
            {photoError && (
              <p className="text-danger fw-semibold mb-2" style={{ fontSize: "0.82rem" }}>
                {photoError}
              </p>
            )}
            <div
              style={{ width: "90px", height: "90px" }}
              className="position-relative"
            >
              {uploadingImage && (
                <div className="position-absolute top-50 start-50 translate-middle z-3">
                  <Spinner
                    side={25}
                    stroke={3}
                    color="var(--secondary-color)"
                  />
                </div>
              )}
              <Avatar
                src={image}
                name={data && data.name}
                className={`rounded-circle ${
                  uploadingImage ? "opacity-50" : ""
                } d-block w-100 h-100`}
                fontSize="1.6rem"
              />
              {!uploadingImage && (
                <label
                  style={{ fontSize: "0.65rem" }}
                  className="d-block px-2 py-1 cursor-pointer bottom-0 end-0 translate-middle position-absolute bg-sec text-white border-0 rounded-pill"
                  htmlFor="change-photo"
                >
                  {photoUrl ? t("تغيير الصورة") : t("أضف صورة")}
                </label>
              )}
              <input
                onChange={handleChangePhoto}
                type="file"
                id="change-photo"
                hidden
                accept="image/*"
              />
            </div>
            <div className="d-flex align-items-center gap-3 my-3">
              <div className="flex-grow-1">
                <label
                  htmlFor="first"
                  className="mb-1 text-secondary"
                  style={{ fontSize: "0.85rem" }}
                >
                  {t("الاسم الأول")}
                  {edit && (
                    <span className="d-inline-block text-danger me-1 fw-semibold">
                      *
                    </span>
                  )}
                </label>
                <input
                  disabled={!edit}
                  value={firstName.value}
                  onChange={(e) =>
                    setFirstName({
                      value: e.target.value,
                      valid: fNameConstraint(e.target.value),
                    })
                  }
                  type="text"
                  id="first"
                  className={`border transition-main ${
                    firstName.valid ? "input-focus" : "invalid"
                  } py-1 px-2 d-block w-100 rounded-2 outline-none`}
                />
              </div>
              <div className="flex-grow-1">
                <label
                  htmlFor="last"
                  className="mb-1 text-secondary"
                  style={{ fontSize: "0.85rem" }}
                >
                  {t("الاسم الأخير")}
                  <span
                    style={{ color: "var(--ink-faint)" }}
                    className="d-inline-block me-2"
                  >
                    {t("(اختياري)")}
                  </span>
                </label>
                <input
                  disabled={!edit}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  type="text"
                  id="last"
                  className="border transition-main input-focus py-1 px-2 d-block w-100 rounded-2 outline-none"
                />
              </div>
            </div>
            <div className="my-3">
              <label
                htmlFor="profile-city"
                className="mb-1 text-secondary"
                style={{ fontSize: "0.85rem" }}
              >
                {t("المحافظة")}
              </label>
              <select
                id="profile-city"
                disabled={!edit}
                value={city.value}
                onChange={(e) => setCity({ value: e.target.value, valid: true })}
                className="border transition-main input-focus py-1 px-2 d-block w-100 rounded-2 outline-none"
              >
                <option value="">{t("اختار محافظتك")}</option>
                {GOVS.map((gov) => (
                  <option key={gov} value={gov}>{gov}</option>
                ))}
              </select>
            </div>
            <div className="my-3">
              <label
                htmlFor="phone"
                className="mb-1 text-secondary"
                style={{ fontSize: "0.85rem" }}
              >
                {t("رقم الهاتف")}
                {edit && (
                  <span className="d-inline-block text-danger me-1 fw-semibold">
                    *
                  </span>
                )}
              </label>
              <input
                disabled={!edit}
                value={phone.value}
                onChange={(e) =>
                  setPhone({
                    value: e.target.value,
                    valid: phoneConstraint(e.target.value),
                  })
                }
                type="text"
                id="phone"
                className={`border transition-main ${
                  phone.valid ? "input-focus" : "invalid"
                } py-1 px-2 d-block w-100 rounded-2 outline-none`}
              />
            </div>
            <div className="my-3">
              <label
                htmlFor="email"
                className="mb-1 text-secondary"
                style={{ fontSize: "0.85rem" }}
              >
                {t("البريد الإلكتروني")}
                {edit && (
                  <span className="d-inline-block text-danger me-1 fw-semibold">
                    *
                  </span>
                )}
              </label>
              <input
                disabled={!edit}
                value={email.value}
                onChange={(e) =>
                  setEmail({
                    value: e.target.value,
                    valid: emailConstraint(e.target.value),
                  })
                }
                type="text"
                id="email"
                className={`border transition-main ${
                  email.valid ? "input-focus" : "invalid"
                } py-1 px-2 d-block w-100 rounded-2 outline-none`}
              />
            </div>
          </div>
        )}
      </div>
      {saveError && (
        <p
          className="text-danger fw-semibold text-center mb-0"
          style={{ fontSize: "0.85rem" }}
        >
          {saveError}
        </p>
      )}
      {edit &&
        (updateLoading ? (
          <Spinner
            side={45}
            stroke={4}
            color="var(--secondary-color)"
            className="mx-auto"
          />
        ) : (
          <button
            type="submit"
            className="my-3 mx-auto d-block bg-sec text-white px-4 py-2 rounded-3 border-0"
          >
            {t("حفظ التعديلات")}
          </button>
        ))}
    </form>
  );
};

export default PersonalData;
