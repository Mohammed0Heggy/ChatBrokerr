import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.min.js";
import "./App.css";
import "./motion.css";
import "./mobile-fix.css";
// Last, so its tokens and its Bootstrap overrides win over Bootstrap's own.
import "./theme.css";
import {
  Link,
  Route,
  Routes,
  useLocation,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import Home from "./pages/Home";
import Chatbot from "./components/Home/Chatbot";
import { useCallback, useEffect, useRef, useState } from "react";
import Header from "./components/Header/Header";
import MobileHeader from "./components/Header/MobileHeader";
import Footer from "./components/Footer";
import Offers from "./pages/Offers";
import SingleCategory from "./pages/SingleCategory";
import Favorites from "./pages/Favorites";
import Cart from "./pages/Cart";
import Admin from "./pages/Admin";
import AdminUser from "./pages/AdminUser";
import AdminProduct from "./pages/AdminProduct";
import SingleProduct from "./pages/SingleProduct";
import Auth from "./components/Auth/Auth";
import NewProduct from "./pages/NewProduct";
import { useDispatch, useSelector } from "react-redux";
import Profile from "./pages/Profile";
import { logout, authenticateUser } from "./store/auth-slice";
import { useCartSync } from "./store/cart-sync";
import {
  sessionToken,
  sessionUser,
  sessionState,
  consumeAuthRedirect,
  pendingEmail,
} from "./supabase/client";
import Chat from "./pages/Chat";
import MessageAlerts from "./components/MessageAlerts";
import PresenceHeartbeat from "./components/PresenceHeartbeat";
import Search from "./pages/Search";
import NotFound from "./pages/NotFound";
import Legal from "./pages/Legal";
import Orders from "./pages/Orders";
import Checkout from "./pages/Checkout";
import ErrorBoundary from "./components/ErrorBoundary";
import PhotoNudge from "./components/Profile/PhotoNudge";
import Dashboard from "./pages/Dashboard";
import Seller from "./pages/Seller";
import SignInGate from "./pages/SignInGate";
import { useI18n } from "./i18n";
import { useAnalytics } from "./lib/analytics";
import { useErrorMonitor } from "./lib/error-monitor";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHandshake } from "@fortawesome/free-solid-svg-icons";

export const backend = "https://chat-broker-api.azurewebsites.net/api/v1";

// The same two variables src/supabase/client.js reads. With them set the app
// talks to Supabase; without them there is no backend behind it at all.
const SUPABASE_CONFIGURED = Boolean(
  process.env.REACT_APP_SUPABASE_URL &&
    process.env.REACT_APP_SUPABASE_ANON_KEY
);

// The demo account is a local affordance, and this repo is public: its
// credentials are read from the environment and never written here. With them
// unset there is no account for the welcome card to offer, so it does not show.
const DEMO_EMAIL = process.env.REACT_APP_DEMO_EMAIL || "";
const DEMO_PASSWORD = process.env.REACT_APP_DEMO_PASSWORD || "";
const DEMO_ACCOUNT = Boolean(DEMO_EMAIL && DEMO_PASSWORD);

function App() {
  // A confirmation mail brings the browser back with the session in the hash
  // (#access_token=…). This runs on the first render, before the search params
  // below are read, so the register form never flashes and the tokens leave
  // the address bar.
  const [authRedirect] = useState(() => consumeAuthRedirect());
  const { t } = useI18n();
  const [screenSize, setScreenSize] = useState(window.innerWidth);
  const authedUser = useSelector((state) => state.auth.user);
  const authToken = useSelector((state) => state.auth.token);
  // The cart is a database row per person now, so what is added on the phone
  // shows here and the other way round. Signed out, it stays in the browser.
  useCartSync(authedUser, authToken);
  const [params, setParams] = useSearchParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [authClosing, setAuthClosing] = useState(false);
  // عدّاد الزيارات: بيقرا المسار بس وبيبعت في الخلفية، ومش بيستنى أي رد.
  useAnalytics(location.pathname, Boolean(authedUser));
  // سجل الأخطاء: بيسمع أخطاء السكربت والـpromises اللي محدش لقطها، وبيبعت
  // في الخلفية. لو Supabase مش متظبط، مش بيعمل حاجة.
  useErrorMonitor();

  const closeAuthHandler = useCallback(() => {
    setAuthClosing(true);
    setTimeout(() => {
      setParams((prev) => {
        prev.delete("auth");
        return prev;
      });
      setAuthClosing(false);
    }, 200);
  }, [setParams]);

  // The demo card is a first-visit welcome: it shows once per browser, and
  // never over a confirmation link the visitor is coming back from.
  // A first-visit welcome, on the home page only. Somebody who opened a
  // listing from a WhatsApp link must see that listing, not a card over it.
  const [showDemo, setShowDemo] = useState(() => {
    if (authRedirect) return false;
    if (window.location.pathname !== "/") return false;
    // No Supabase project and no demo credentials in the environment: the card
    // has no account to offer, so it stays out of the way.
    if (!SUPABASE_CONFIGURED && !DEMO_ACCOUNT) return false;
    try {
      return !window.localStorage.getItem("chatBrokerDemoSeen");
    } catch (err) {
      return true;
    }
  });
  const [copied, setCopied] = useState("");

  // One line for a moment after the confirmation link signs somebody in, so
  // the header changing is not the only sign that it worked.
  const [notice, setNotice] = useState("");
  // The small line the rest of the app asks for with a window event, such as
  // «تمت الإضافة للعربة». It sits above the phone's sticky buy bar.
  const [toast, setToast] = useState("");
  // A blocked account stops at this screen, even with a token that was already
  // open. The server refuses its writes too (public.guard_blocked_actor), so
  // ignoring this screen gets nowhere.
  const [blocked, setBlocked] = useState(false);
  const redirectHandled = useRef(false);

  useEffect(() => {
    if (!authRedirect || redirectHandled.current) return undefined;
    redirectHandled.current = true;

    if (authRedirect.status === "confirmed") {
      // A password-reset link carries a session too, but nobody should be let
      // in on it: it only buys the right to set a new password.
      if (authRedirect.type === "recovery") {
        setParams((prev) => {
          prev.set("auth", "login");
          prev.set("reset", "new");
          if (authRedirect.email) prev.set("email", authRedirect.email);
          return prev;
        });
        return undefined;
      }
      sessionUser().then((restored) => {
        if (restored) {
          dispatch(authenticateUser(restored));
          setNotice(t("تم تأكيد إيميلك ودخلت على حسابك"));
          return;
        }
        // The mail was confirmed but the session could not be used here: the
        // login form with the address filled in is the way back in.
        setParams((prev) => {
          prev.set("auth", "login");
          prev.set("confirm", "ok");
          if (authRedirect.email) prev.set("email", authRedirect.email);
          return prev;
        });
      });
      return undefined;
    }

    setParams((prev) => {
      prev.set("auth", "login");
      prev.set("confirm", "expired");
      if (authRedirect.email) prev.set("email", authRedirect.email);
      return prev;
    });
    return undefined;
  }, [authRedirect, dispatch, setParams, t]);

  // A confirmation link can come back two ways. The older one puts the tokens
  // in the hash and consumeAuthRedirect handles it above. The newer one comes
  // back as ?code=... (or ?error=...), which this app cannot exchange on its
  // own: there is no verifier in the browser. Before this, that link landed on
  // whatever page was in the address bar with no word at all, which reads as
  // "the link did nothing". Now it always ends on the sign-in card with the
  // address filled in and a sentence saying what happened.
  useEffect(() => {
    if (authRedirect || redirectHandled.current) return undefined;
    const code = params.get("code");
    const failure = params.get("error") || params.get("error_description");
    if (!code && !failure) return undefined;
    redirectHandled.current = true;
    const address = pendingEmail();
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("code");
      next.delete("error");
      next.delete("error_code");
      next.delete("error_description");
      next.set("auth", "login");
      next.set("confirm", code ? "ok" : "expired");
      if (address) next.set("email", address);
      return next;
    });
    return undefined;
  }, [authRedirect, params, setParams]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(""), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const showToast = (event) => setToast((event && event.detail) || "");
    window.addEventListener("chatbroker:toast", showToast);
    return () => window.removeEventListener("chatbroker:toast", showToast);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  // The demo account only exists without a Supabase project, and only when its
  // credentials came from the environment. Both have to hold to offer it.
  const demoAccount = !SUPABASE_CONFIGURED && DEMO_ACCOUNT;

  // «يلا بينا» opens the sign-up card instead of just getting out of the way:
  // the card's whole job is to start somebody off.
  const startSignup = () => {
    closeDemo();
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("auth", "register");
      return next;
    });
  };

  const closeDemo = () => {
    try {
      window.localStorage.setItem("chatBrokerDemoSeen", "1");
    } catch (err) {
      // Private mode: it just shows again next time.
    }
    setShowDemo(false);
  };

  const copyHandler = (label, value) => {
    navigator.clipboard?.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(""), 1500);
  };

  // The Supabase session is what authenticates every request; the store only
  // remembers who was signed in. A leftover "userData" cookie from the old
  // backend used to put a user back in the store on every load with no session
  // behind it, so the header said "Mohammad" while /chat answered "سجّل الدخول
  // الأول" and the profile page failed. Now the store follows the session.
  useEffect(() => {
    if (!authedUser) return undefined;
    let alive = true;
    sessionToken().then((token) => {
      if (alive && !token) dispatch(logout());
    });
    sessionState()
      .then((state) => {
        if (!alive) return;
        if (state.blocked) {
          setBlocked(true);
          dispatch(logout());
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [authedUser, dispatch]);


  useEffect(() => {
    const changeSize = () => setScreenSize(window.innerWidth);
    window.addEventListener("resize", changeSize);
    return () => window.removeEventListener("resize", changeSize);
  }, []);

  // Paymob sends the customer back to "/?checkout=<id>": a deep link would be
  // a 404 on a static deploy, while the home address always exists. This hands
  // them to the checkout page, which then asks the server what really happened.
  useEffect(() => {
    const paid = params.get("checkout");
    if (!paid) return;
    navigate(`/checkout/${paid}`, { replace: true });
  }, [params, navigate]);

  if (blocked) {
    return (
      <div
        dir="rtl"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "1.5rem",
          background: "linear-gradient(135deg, #08324b 0%, var(--navy-mid) 100%)",
        }}
      >
        <div
          style={{
            background: "var(--surface-2)",
            borderRadius: 20,
            padding: "1.6rem 1.3rem",
            maxWidth: 440,
            textAlign: "center",
            boxShadow: "0 25px 60px rgba(0,0,0,0.3)",
          }}
        >
          <div style={{ fontSize: "2rem" }}>🚫</div>
          <h3 style={{ color: "var(--brand-ink)", fontWeight: 800, marginTop: "0.4rem" }}>
            {t("الحساب ده محظور")}
          </h3>
          <p style={{ color: "var(--ink-muted)", fontWeight: 600, lineHeight: 1.8 }}>
            {t(
              "مش هتقدر تستخدم الموقع دلوقتي. لو فيه حاجة محتاج توضّحها، كلّم الإدارة من صفحة الشكاوى."
            )}
          </p>
          <Link
            to="/disputes"
            style={{
              display: "inline-block",
              marginTop: "0.4rem",
              background: "var(--secondary-color)",
              color: "var(--ink-on-inverse)",
              borderRadius: 12,
              padding: "0.6rem 1rem",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            {t("صفحة الشكاوى")}
          </Link>
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem("chatBrokerAuth");
              localStorage.removeItem("chatBrokerSession");
              window.location.href = "/";
            }}
            style={{
              display: "block",
              width: "100%",
              marginTop: "0.6rem",
              border: "1px solid var(--line-soft)",
              background: "var(--surface-2)",
              color: "var(--brand-ink)",
              borderRadius: 12,
              padding: "0.55rem",
              fontWeight: 700,
            }}
          >
            {t("تسجيل الخروج")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="App d-flex flex-column">
      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            bottom: 96,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1600,
            maxWidth: "92vw",
            background: "var(--main-color)",
            color: "var(--ink-on-inverse)",
            padding: "0.5rem 1rem",
            borderRadius: 999,
            fontWeight: 700,
            fontSize: "0.9rem",
            boxShadow: "0 10px 30px rgba(8, 50, 75, 0.35)",
            pointerEvents: "none",
          }}
        >
          {toast}
        </div>
      )}
      {notice && (
        <div
          role="status"
          style={{
            position: "fixed",
            bottom: 90,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1500,
            maxWidth: "92vw",
            background: "var(--main-color)",
            color: "var(--ink-on-inverse)",
            padding: "0.6rem 1rem",
            borderRadius: 12,
            fontWeight: 700,
            boxShadow: "0 10px 30px rgba(8, 50, 75, 0.35)",
          }}
        >
          {notice}
        </div>
      )}
      {showDemo && (
        <div
          onClick={closeDemo}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2000,
            background: "rgba(8, 50, 75, 0.55)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            animation: "demoFade 0.35s ease",
          }}
        >
          <style>{`
            @keyframes demoFade { from { opacity: 0 } to { opacity: 1 } }
            @keyframes demoPop { from { opacity: 0; transform: translateY(24px) scale(0.92) } to { opacity: 1; transform: none } }
          `}</style>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 400,
              borderRadius: 24,
              padding: "2rem 1.5rem 1.5rem",
              color: "var(--ink-on-inverse)",
              textAlign: "center",
              background: "linear-gradient(135deg, var(--main-color) 0%, var(--navy-mid) 100%)",
              boxShadow: "0 25px 60px rgba(8, 50, 75, 0.55)",
              animation: "demoPop 0.45s cubic-bezier(.2,.9,.3,1.2)",
            }}
          >
            <div style={{ fontSize: "2.1rem" }}>
              <FontAwesomeIcon icon={faHandshake} />
            </div>
            <h4 style={{ fontWeight: 800, margin: "0.5rem 0 0.25rem" }}>
              {t("أهلًا بيك في Chat Broker")}
            </h4>
            <p style={{ opacity: 0.95, margin: "0 0 0.35rem", fontWeight: 600 }}>
              {t("بيع واشتري مستعمل في مصر — كلّم البايع واتفق معاه.")}
            </p>
            <p style={{ opacity: 0.85, marginBottom: "1.25rem", fontSize: "0.9rem" }}>
              {demoAccount
                ? t("جرّب التطبيق بحساب الديمو ده")
                : t("سجّل حساب جديد أو ادخل بحسابك")}
            </p>
            {demoAccount && [
              [t("البريد الإلكتروني"), DEMO_EMAIL],
              [t("كلمة السر"), DEMO_PASSWORD],
            ].map(([label, value]) => (
              <div
                key={label}
                onClick={() => copyHandler(label, value)}
                style={{
                  cursor: "pointer",
                  background: "rgba(239, 223, 206, 0.12)",
                  border: "1px solid var(--secondary-color)",
                  borderRadius: 14,
                  padding: "0.7rem 1rem",
                  marginBottom: "0.75rem",
                  textAlign: "left",
                }}
              >
                <div style={{ fontSize: "0.7rem", opacity: 0.9, color: "var(--pink-color)", textTransform: "uppercase", letterSpacing: 1 }}>
                  {label}{" "}
                  {copied === label ? t("· اتنسخ ✓") : t("· دوس عشان تنسخ")}
                </div>
                <div style={{ fontWeight: 700, fontFamily: "monospace", fontSize: "1.05rem" }}>
                  {value}
                </div>
              </div>
            ))}
            <button
              onClick={startSignup}
              style={{
                width: "100%",
                marginTop: "0.5rem",
                border: 0,
                borderRadius: 14,
                padding: "0.8rem",
                fontWeight: 800,
                color: "var(--ink-on-inverse)",
                background: "var(--secondary-color)",
              }}
            >
              {t("يلا بينا")}
            </button>
          </div>
        </div>
      )}
      {!authedUser && params.get("auth") && (
        <Auth closing={authClosing} onClick={closeAuthHandler} />
      )}
      {screenSize < 768 ? <MobileHeader /> : <Header />}
      <PhotoNudge />
      <ErrorBoundary>
      {/* The route's own content is keyed by the address, so a page fades up
          when the address changes and stays still when anything else does. */}
      <div key={location.pathname} className="cb-page">
      <Routes>
        <Route path="/" element={<Home />} />
        {/* The legal pages are public. The footer and the sign-up card link
            every visitor here, signed in or not, so these three routes must
            stay outside the signed-in block below. */}
        <Route path="/terms" element={<Legal doc="terms" />} />
        <Route path="/privacy" element={<Legal doc="privacy" />} />
        <Route path="/disputes" element={<Legal doc="disputes" />} />
        {authedUser && (
          <>
            <Route path="/profile/*" element={<Profile />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/favorites" element={<Favorites />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/checkout/:checkoutId" element={<Checkout />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/admin" element={<Admin />} />
            <Route path="/admin/user/:id" element={<AdminUser />} />
            <Route path="/admin/product/:id" element={<AdminProduct />} />
            <Route path="/new-product" element={<NewProduct />} />
            <Route path="/product/:productId/edit" element={<NewProduct />} />
          </>
        )}
        {/* The same addresses, for a visitor who is not signed in: the page
            asks them in rather than 404-ing as if the link were dead. */}
        {!authedUser && (
          <>
            <Route path="/profile/*" element={<SignInGate />} />
            <Route path="/chat" element={<SignInGate title={t("كلّم البايع بعد ما تسجّل الدخول")} />} />
            <Route path="/cart" element={<SignInGate title={t("عربة التسوق محتاجة حساب")} />} />
            <Route path="/checkout" element={<SignInGate title={t("الدفع محتاج حساب")} />} />
            <Route path="/checkout/:checkoutId" element={<SignInGate title={t("الدفع محتاج حساب")} />} />
            <Route path="/orders" element={<SignInGate title={t("الصفقات محتاجة حساب")} />} />
            <Route path="/dashboard" element={<SignInGate title={t("لوحة البائع محتاجة حساب")} />} />
            <Route path="/new-product" element={<SignInGate title={t("نشر إعلان محتاج حساب")} />} />
            <Route path="/product/:productId/edit" element={<SignInGate title={t("تعديل إعلان محتاج حساب")} />} />
          </>
        )}
        <Route path="/offers" element={<Offers />} />
        <Route path="/search" element={<Search />} />
        <Route path="/product/:productId" element={<SingleProduct />} />
        <Route path="/seller/:sellerId" element={<Seller />} />
        <Route path="/category/:categoryId" element={<SingleCategory />} />
        <Route path="/*" element={<NotFound />} />
      </Routes>
      </div>
      </ErrorBoundary>
      <Chatbot />
      <Footer />
      <MessageAlerts />
      <PresenceHeartbeat />
    </div>
  );
}

export default App;
