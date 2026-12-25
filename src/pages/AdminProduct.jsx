import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faComments,
  faEnvelope,
  faHeart,
  faFlag,
  faStar,
  faArrowRight,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../UI/Spinner";
import { backend } from "../App";

const Stat = ({ icon, label, value, hint }) => (
  <div
    className="p-3 rounded-3 flex-grow-1"
    style={{ border: "1px solid var(--line-soft)", minWidth: "140px" }}
  >
    <p className="mb-1 text-sec fw-semibold" style={{ fontSize: "0.8rem" }}>
      <FontAwesomeIcon icon={icon} className="ms-1" />
      {label}
    </p>
    <p className="mb-0 fw-bold text-main" style={{ fontSize: "1.4rem" }}>
      {value}
    </p>
    {hint && (
      <p className="mb-0" style={{ fontSize: "0.75rem", color: "var(--address-color)" }}>
        {hint}
      </p>
    )}
  </div>
);

const AdminProduct = () => {
  const { id } = useParams();
  const authedUser = useSelector((state) => state.auth.user);
  const [product, setProduct] = useState(null);
  const [stats, setStats] = useState(null);
  const [chats, setChats] = useState([]);
  const [openChat, setOpenChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [productRes, statsRes, chatsRes] = await Promise.all([
      fetch(`${backend}/products/${id}`).then((r) => r.json()),
      fetch(`${backend}/admin/products/${id}/stats`).then((r) => r.json()),
      fetch(`${backend}/admin/products/${id}/chats`).then((r) => r.json()),
    ]);
    if (productRes.message && !productRes.data) {
      throw new Error(productRes.message);
    }
    if (statsRes.message) throw new Error(statsRes.message);
    if (chatsRes.message) throw new Error(chatsRes.message);
    setProduct(productRes.data || null);
    setStats(statsRes.data || null);
    setChats(chatsRes.data || []);
  }, [id]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!authedUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        await load();
      } catch (err) {
        if (alive) setError(err.message || "حصل خطأ");
      }
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [authedUser, load]);

  const openConversation = async (chat) => {
    setOpenChat(chat);
    setMessages([]);
    const res = await fetch(`${backend}/admin/chats/${chat.id}/messages`).then(
      (r) => r.json()
    );
    setMessages(res.data || []);
  };

  if (!authedUser) {
    return (
      <main className="container my-5 text-center">
        <p className="fw-semibold">سجّل الدخول الأول.</p>
        <Link to="/?auth=login" className="text-main fw-semibold">
          تسجيل الدخول
        </Link>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="container my-5">
        <Spinner side={40} color="var(--secondary-color)" className="mx-auto" />
      </main>
    );
  }

  if (error) {
    return (
      <main className="container my-5 text-center">
        <p className="text-danger fw-semibold">{error}</p>
        <Link to="/admin" className="text-main fw-semibold">
          رجوع للبلاغات
        </Link>
      </main>
    );
  }

  return (
    <main className="container my-4">
      <div className="d-flex align-items-center gap-2 mb-3">
        <Link to="/admin" className="text-decoration-none fw-semibold text-main">
          <FontAwesomeIcon icon={faArrowRight} className="ms-1" />
          البلاغات
        </Link>
        <span className="text-sec">/</span>
        <span className="fw-semibold text-sec">إحصائيات الإعلان</span>
      </div>

      {product && (
        <div className="d-flex gap-3 align-items-center mb-4 flex-wrap">
          {product.image && (
            <img
              src={product.image}
              alt=""
              style={{
                width: "80px",
                height: "80px",
                objectFit: "cover",
                borderRadius: "12px",
              }}
            />
          )}
          <div>
            <h5 className="mb-1 text-main">{product.title}</h5>
            <p className="mb-0 text-sec fw-semibold" style={{ fontSize: "0.9rem" }}>
              {product.price} جنيه
              {product.seller ? ` — ${product.seller.name}` : ""}
            </p>
          </div>
        </div>
      )}

      {stats && (
        <div className="d-flex flex-wrap gap-2 mb-4">
          <Stat
            icon={faComments}
            label="محادثات"
            value={stats.conversations}
          />
          <Stat icon={faEnvelope} label="رسائل" value={stats.messages} />
          <Stat icon={faHeart} label="مفضلة" value={stats.favorites} />
          <Stat icon={faFlag} label="بلاغات" value={stats.reports} />
          <Stat
            icon={faStar}
            label="تقييمات"
            value={stats.reviews}
            hint={Number(stats.avg_rate) ? `متوسط ${stats.avg_rate} نجمة` : "بدون تقييم"}
          />
          <Stat
            icon={faStar}
            label="السعر"
            value={product ? `${product.price}` : "-"}
            hint={
              Number(stats.category_avg_price)
                ? `متوسط القسم ${stats.category_avg_price} جنيه`
                : ""
            }
          />
          <Stat
            icon={faComments}
            label="أيام منشور"
            value={stats.days_listed}
            hint={`البائع عنده ${stats.seller_listings} إعلان`}
          />
        </div>
      )}

      <h6 className="text-main mb-3">المحادثات على الإعلان</h6>

      {chats.length === 0 ? (
        <p className="text-sec fw-semibold">مفيش محادثات على الإعلان ده.</p>
      ) : (
        <div className="d-flex flex-column gap-2 mb-4">
          {chats.map((chat) => (
            <button
              key={chat.id}
              type="button"
              onClick={() => openConversation(chat)}
              className="border-0 rounded-3 p-3 text-end bg-white"
              style={{
                border: "1px solid var(--line-soft)",
                outline: openChat && openChat.id === chat.id ? "2px solid var(--secondary-color)" : "none",
              }}
            >
              <p className="mb-1 fw-bold text-main">
                {chat.buyer ? chat.buyer.name : "مستخدم"} ←{" "}
                {chat.seller ? chat.seller.name : "بائع"}
              </p>
              <p className="mb-0 text-sec" style={{ fontSize: "0.8rem" }}>
                {chat.count} رسالة —{" "}
                {new Date(chat.lastAt).toLocaleString("ar-EG")}
              </p>
            </button>
          ))}
        </div>
      )}

      {openChat && (
        <div
          className="p-3 rounded-3"
          style={{ border: "1px solid var(--line-soft)", backgroundColor: "var(--surface-2)" }}
        >
          <h6 className="text-main mb-3">
            محادثة {openChat.buyer ? openChat.buyer.name : ""} مع{" "}
            {openChat.seller ? openChat.seller.name : ""}
          </h6>
          <div className="d-flex flex-column gap-2" style={{ maxHeight: "420px", overflowY: "auto" }}>
            {messages.map((message) => (
              <div key={message.id} className="p-2 rounded-2 bg-white">
                <p className="mb-1 fw-bold text-main" style={{ fontSize: "0.8rem" }}>
                  {message.sender ? message.sender.name : "مستخدم"} —{" "}
                  <span className="fw-normal text-sec">
                    {new Date(message.at).toLocaleString("ar-EG")}
                  </span>
                </p>
                {message.kind === "image" && message.mediaUrl ? (
                  <img
                    src={message.mediaUrl}
                    alt=""
                    style={{ maxWidth: "180px", borderRadius: "8px" }}
                  />
                ) : message.kind === "voice" && message.mediaUrl ? (
                  <audio controls src={message.mediaUrl} style={{ height: "32px" }} />
                ) : (
                  <p className="mb-0" style={{ fontSize: "0.9rem" }}>
                    {message.body}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
};

export default AdminProduct;
