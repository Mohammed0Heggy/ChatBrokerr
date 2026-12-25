import {
  faBox,
  faUser,
  faRightFromBracket,
  faUserSlash,
  faShieldHalved,
  faCommentDots,
  faHeadset,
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
import VerificationCard from "../components/Profile/VerificationCard";
import MyMessages from "../components/Profile/MyMessages";
import ContactAdmin from "../components/Admin/ContactAdmin";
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
  {
    to: "verification",
    label: "التوثيق",
    icon: <FontAwesomeIcon icon={faShieldHalved} />,
  },
  {
    to: "messages",
    label: "رسائلي",
    icon: <FontAwesomeIcon icon={faCommentDots} />,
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
  // One contact form for the whole page: the verification card and the
  // messages tab both open it with the kind they mean.
  const [contact, setContact] = useState(null);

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
        setProfile(data);
      } catch (err) {
        setError(err);
      }
      setLoading(false);
    };

    getProfile();
  }, [user, token]);

  const openContact = (kind) => setContact(kind || "complaint");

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
          onClick={() => openContact("complaint")}
          className="py-2 px-3 border-0 rounded-2 fw-semibold d-flex align-items-center gap-2"
          style={{ backgroundColor: "var(--gold-wash)", color: "var(--brand-ink)" }}
        >
          <FontAwesomeIcon icon={faHeadset} />
          {t("تواصل مع الإدارة")}
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="ms-auto py-2 px-3 border-0 rounded-2 fw-semibold d-flex align-items-center gap-2"
          style={{ backgroundColor: "var(--gold-wash)", color: "var(--danger)" }}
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
            color: "var(--danger)",
            border: "1px solid var(--danger-line)",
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
      <ContactAdmin
        open={Boolean(contact)}
        kind={contact || "complaint"}
        token={token}
        onClose={() => setContact(null)}
      />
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
        <Route
          path="verification"
          element={<VerificationCard token={token} onOpenContact={openContact} />}
        />
        <Route
          path="messages"
          element={<MyMessages token={token} onOpenContact={openContact} />}
        />
      </Routes>
    </main>
  );
};

export default Profile;
