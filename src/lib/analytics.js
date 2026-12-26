// عدّاد الزيارات — بيتكلم مع Supabase مباشرة، من غير ما يعدّي على أي صفحة.
//
// الهدف: أرقام حقيقية لصاحب الموقع (كام واحد جه، قعد قد إيه، فتح أنهي إعلان)
// من غير أي حاجة شخصية: مفيش IP، مفيش كوكيز، مفيش بيانات حساب. معرّفين
// مجهولين بس: واحد للجهاز (في localStorage) وواحد للتاب (في sessionStorage).
//
// القواعد اللي الملف ده ملتزم بيها:
//   - مفيش أي حاجة بتوقف الصفحة: كل نداء بيتبعت ومش بنستنى ردّه، ولو فشل
//     بنسكت. الموقع بيعرض عادي لو الإحصائيات وقعت.
//   - اللي بيقفل الصفحة قبل ما تخلص تحميل، بيتسجل برضه: آخر حركة بتتبعت
//     بـ sendBeacon على pagehide.
//   - صفحات /admin مش بتتحسب، عشان زياراتك انت مش ترافيك.
//
// تعريف الجلسة: تاب واحد مفتوح. بتخلص لما التاب يتقفل أو بعد ٣٠ دقيقة من
// غير حركة؛ الرجوع بعد كده = جلسة جديدة. الزائر بيفضل هو هو.

import { useEffect, useRef } from "react";

const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "";

const SESSION_KEY = "chatBrokerVisit";
const VISITOR_KEY = "chatBrokerVisitor";
const IDLE_MS = 30 * 60 * 1000;
const MAX_DURATION_MS = 2 * 60 * 60 * 1000;
const MIN_DWELL_MS = 700;

const configured = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

// A visitor who asked not to be tracked is not tracked.
const optedOut = () => {
  try {
    if (navigator.doNotTrack === "1" || window.doNotTrack === "1") return true;
    if (navigator.globalPrivacyControl === true) return true;
  } catch (err) {
    // An old browser without these: not an opt-out.
  }
  return false;
};

const randomId = () => {
  try {
    if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
  } catch (err) {
    // Falls through to the hand-built id below.
  }
  const hex = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 32; i += 1) out += hex[Math.floor(Math.random() * 16)];
  return [
    out.slice(0, 8),
    out.slice(8, 12),
    out.slice(12, 16),
    out.slice(16, 20),
    out.slice(20, 32),
  ].join("-");
};

const readStore = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch (err) {
    return null;
  }
};

const writeStore = (storage, key, value) => {
  try {
    storage.setItem(key, value);
  } catch (err) {
    // Private mode with storage disabled: the visit still counts, the ids
    // just do not survive the page.
  }
};

const visitorId = () => {
  let id = readStore(window.localStorage, VISITOR_KEY);
  if (!id) {
    id = randomId();
    writeStore(window.localStorage, VISITOR_KEY, id);
  }
  return id;
};

// The current tab's session, refreshed on every call.
const currentSession = () => {
  const now = Date.now();
  let saved = null;
  try {
    saved = JSON.parse(readStore(window.sessionStorage, SESSION_KEY) || "null");
  } catch (err) {
    saved = null;
  }
  const isNew = !saved || !saved.id || !saved.at || now - saved.at > IDLE_MS;
  const next = isNew ? { id: randomId(), at: now } : { id: saved.id, at: now };
  writeStore(window.sessionStorage, SESSION_KEY, JSON.stringify(next));
  return { id: next.id, isNew };
};

const device = () => {
  const ua = (navigator.userAgent || "").toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(ua)) return "tablet";
  if (/mobi|android|iphone|ipod/.test(ua)) return "mobile";
  return "desktop";
};

// Where the visit came from, hostname only: never the full address, because
// a full address can carry a search term or a name.
const referrerHost = () => {
  try {
    return document.referrer ? new URL(document.referrer).hostname.slice(0, 120) : "";
  } catch (err) {
    return "";
  }
};

const rpc = (fn, body, beacon = false) => {
  const endpoint = `${SUPABASE_URL}/rest/v1/rpc/${fn}?apikey=${encodeURIComponent(SUPABASE_KEY)}`;
  const payload = JSON.stringify(body);

  // A page that is being closed gets sendBeacon: it is the only call the
  // browser promises to finish after the page is gone.
  if (beacon && navigator.sendBeacon) {
    try {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon(endpoint, blob)) return;
    } catch (err) {
      // Falls through to fetch with keepalive.
    }
  }

  try {
    const request = fetch(endpoint, {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
      },
      body: payload,
    });
    if (request && request.catch) request.catch(() => {});
  } catch (err) {
    // A tracking call that fails is not the page's problem.
  }
};

export const track = (name, props = {}, { beacon = false } = {}) => {
  if (!configured() || optedOut()) return;
  const session = currentSession();
  rpc(
    "analytics_track",
    {
      p_session: session.id,
      p_visitor: visitorId(),
      p_event: name,
      p_path: props.path ? String(props.path).slice(0, 200) : null,
      p_product_id: props.productId || null,
      p_term: props.term ? String(props.term).slice(0, 160) : null,
      p_duration_ms: props.durationMs
        ? Math.min(MAX_DURATION_MS, Math.round(props.durationMs))
        : null,
      p_device: device(),
      p_referrer: props.referrer || null,
      p_authenticated: Boolean(props.authed),
    },
    beacon
  );
};

// الصفحة اللي الزائر واقف عليها، ومسافة الوقت اللي قعدها فيها. بتتبعت مع
// كل تنقل، عشان اللوحة تعرف الصفحة اللي الناس بتسيبها منها.
export const useAnalytics = (pathname, authed) => {
  const authedRef = useRef(authed);
  authedRef.current = authed;
  const pathRef = useRef(null);
  const enteredRef = useRef(Date.now());
  const leftRef = useRef(false);

  useEffect(() => {
    if (!pathname) return;

    const now = Date.now();
    const previous = pathRef.current;
    if (previous && !previous.startsWith("/admin")) {
      const spent = now - enteredRef.current;
      if (spent >= MIN_DWELL_MS) {
        track("page_leave", {
          path: previous,
          durationMs: spent,
          authed: authedRef.current,
        });
      }
    }

    pathRef.current = pathname;
    enteredRef.current = now;
    leftRef.current = false;

    if (pathname.startsWith("/admin")) return;

    const session = currentSession();
    track("page_view", {
      path: pathname,
      authed: authedRef.current,
      referrer: session.isNew ? referrerHost() : null,
    });

    // فتح صفحة إعلان = الاهتمام بيه. الرقم ده اللي بيبني جدول "أكتر إعلان
    // بيتفتح".
    const product = pathname.match(/^\/product\/(\d+)/);
    if (product) {
      track("product_view", {
        path: pathname,
        productId: Number(product[1]),
        authed: authedRef.current,
      });
    }
  }, [pathname]);

  // اللي بيسيب الصفحة قبل ما تخلص: التاب اتقفل، أو اتنقل لتطبيق تاني، أو
  // قفل المتصفح. sendBeacon بيوصل حتى بعد ما الصفحة تروح.
  useEffect(() => {
    const leave = () => {
      const path = pathRef.current;
      if (!path || path.startsWith("/admin") || leftRef.current) return;
      const spent = Date.now() - enteredRef.current;
      leftRef.current = true;
      if (spent < MIN_DWELL_MS) return;
      track(
        "page_leave",
        { path, durationMs: spent, authed: authedRef.current },
        { beacon: true }
      );
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        leave();
      } else {
        // رجع للتاب: الوقت اللي كان بره مش وقت قعدة على الموقع.
        enteredRef.current = Date.now();
        leftRef.current = false;
      }
    };

    const onPageHide = () => leave();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);
};

export default track;
