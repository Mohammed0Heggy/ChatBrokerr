import React, { useEffect, useState } from "react";
import ProfileHeader from "./ProfileHeader";
import { useDispatch, useSelector } from "react-redux";
import { backend } from "../../App";
import Spinner from "../../UI/Spinner";
import { updateUserData } from "../../store/auth-slice";
import { useI18n } from "../../i18n";

const fNameConstraint = (value) => /^[a-zA-Z0-9_]{3,20}$/.test(value);
const phoneConstraint = (value) => /^\d{6,}$/.test(value);
const emailConstraint = (value) =>
  /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);

const PersonalData = ({ loading, data, error }) => {
  const { t } = useI18n();
  const token = useSelector((state) => state.auth.token);
  const [edit, setEdit] = useState(false);
  const [updateLoading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [image, setImage] = useState(null);
  const [firstName, setFirstName] = useState({
    value: "",
    valid: true,
  });
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState({ value: "", valid: true });
  const [email, setEmail] = useState({ value: "", valid: true });
  const dispatch = useDispatch();

  useEffect(() => {
    if (data) {
      setImage(require("../../assets/person.jpeg"));
      setFirstName((prev) => ({ ...prev, value: data.name }));
      setPhone((prev) => ({ ...prev, value: data.phone_number }));
      setEmail((prev) => ({ ...prev, value: data.email }));
    }
  }, [data]);

  const handleUploadImage = async (file) => {
    setUploadingImage(true);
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
      if (!res.ok) throw new Error();
      console.log("Uploaded image successfully");
    } catch (err) {
      console.log(err.message);
    }
    setUploadingImage(false);
  };

  const handleChangePhoto = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (e) => {
        setImage(e.target.result);
        console.log(e.target.result);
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
        try {
          const newData = {
            name: firstName.value,
            phone_number: phone.value,
            city_id: 1,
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
          console.log(err.message);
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
              <img
                className={`rounded-circle ${
                  uploadingImage ? "opacity-50" : ""
                } d-block w-100 h-100 object-fit-cover`}
                src={image}
                alt=""
              />
              {!uploadingImage && (
                <label
                  style={{ fontSize: "0.65rem" }}
                  className="d-block px-2 py-1 cursor-pointer bottom-0 end-0 translate-middle position-absolute bg-sec text-white border-0 rounded-pill"
                  htmlFor="change-photo"
                >
                  {t("تغيير الصورة")}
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
                    style={{ color: "#aaa" }}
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
