import {
  faBox,
  faUser,
  faRightFromBracket,
  faUserSlash,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import PersonalData from "../components/Profile/PersonalData";
import MyProducts from "../components/Profile/MyProducts";
import DeleteAccount from "../components/Profile/DeleteAccount";
import { useEffect, useState } from "react";
import { backend } from "../App";
import { useDispatch, useSelector } from "react-redux";
import { logout } from "../store/auth-slice";
import { useI18n } from "../i18n";

const className = ({ isActive }) =>
  isActive
    ? `py-2 px-3 border text-decoration-none text-sec bg-white border-top-sec`
    : `py-2 px-3 border text-decoration-none text-secondary bg-light`;

const links = [
  {
    to: "data",
    label: "البيانات الشخصية",
    icon: <FontAwesomeIcon icon={faUser} />,
  },
  {
    to: "products",
    label: "منتجاتي",
    icon: <FontAwesomeIcon icon={faBox} />,
  },
];

const Profile = () => {
  const { t } = useI18n();
  const { token, user } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  // Ends the Supabase session as well as the one in the store, so the next
  // call really is anonymous.
  const handleLogout = async () => {
    await fetch(`${backend}/users/logout`, { method: "POST" }).catch(() => {});
    dispatch(logout());
    navigate("/");
  };
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);

  console.log(profile);

  useEffect(() => {
    const getProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${backend}/users/get_user_profile/${user.id}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );
        if (!res.ok) throw new Error("خطأ في تحميل ");
        const data = await res.json();
        console.log(data);
        setProfile(data);
      } catch (err) {
        setError(err);
      }
      setLoading(false);
    };

    getProfile();
  }, [user, token]);
  return (
    <main className="container my-3">
      <div className="d-flex align-items-center my-3 flex-wrap gap-2">
        {links.map((link, i) => (
          <NavLink key={i} to={link.to} className={className}>
            {link.icon}
            <span className="d-inline-block me-2">{t(link.label)}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={handleLogout}
          className="ms-auto py-2 px-3 border-0 rounded-2 fw-semibold d-flex align-items-center gap-2"
          style={{ backgroundColor: "#FFF1E1", color: "#d00" }}
        >
          <FontAwesomeIcon icon={faRightFromBracket} />
          {t("تسجيل الخروج")}
        </button>
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="py-2 px-3 rounded-2 fw-semibold d-flex align-items-center gap-2"
          style={{
            backgroundColor: "transparent",
            color: "#d00",
            border: "1px solid #f3c9c9",
          }}
        >
          <FontAwesomeIcon icon={faUserSlash} />
          {t("حذف الحساب")}
        </button>
      </div>
      {deleting && (
        <DeleteAccount
          onClose={() => setDeleting(false)}
          onDeleted={() => {
            setDeleting(false);
            dispatch(logout());
            navigate("/");
          }}
        />
      )}
      <Routes>
        <Route path="" element={<Navigate replace to="data" />} />
        <Route
          path="data"
          element={
            <PersonalData
              loading={loading}
              data={profile?.user}
              error={error}
            />
          }
        />
        <Route
          path="products"
          element={
            <MyProducts
              loading={loading}
              products={profile?.products}
              error={error}
              setProfile={setProfile}
            />
          }
        />
      </Routes>
    </main>
  );
};

export default Profile;
