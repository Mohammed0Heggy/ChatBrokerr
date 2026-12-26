// سجل الأخطاء — كل خطأ في المتصفح بيتسجل في قاعدة البيانات، من غير أي خدمة
// تانية ومن غير حساب.
//
// نفس أسلوب عدّاد الزيارات (src/lib/analytics.js): نداء مباشر لـSupabase،
// مش بنستنى ردّه، ولو فشل بنسكت. الموقع بيعرض عادي لو السجل وقع.
//
// اللي بيتسجل: نص الخطأ، الـstack مقطوع، المسار (من غير ?query)، إصدار البيلد،
// معرّف جلسة مجهول، نوع الجهاز، ومصدر الخطأ (window / promise / react).
// اللي مش بيتسجل: IP، حساب، كوكيز، إيميلات، ولا أي حاجة بعد علامة ? في أي
// رابط. التنضيف ده بيحصل هنا في المتصفح قبل ما النص يتبعت خالص.
//
// الدالة اللي بتستقبل في Supabase: public.error_report() في
// supabase/error-monitoring.sql. وهي كمان بتقطع النص وبتحدد سقف لكل جلسة،
// فحلقة خطأ واحدة مش هتقدر تملأ الجدول.

import { useEffect } from "react";

const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "";

const SESSION_KEY = "chatBrokerErrorSession";
const TEST_KEY = "chatBrokerErrorsTest";

// سقف المتصفح: ٨ أخطاء في الصفحة الواحدة، ونفس الخطأ مرة كل ٣٠ ثانية.
const MAX_PER_PAGE = 8;
const REPEAT_MS = 30 * 1000;

const configured = () => Boolean(SUPABASE_URL && SUPABASE_KEY);

// في التطوير (npm start) الأخطاء مش بتبعت، عشان السجل يفضل فيه أخطاء الموقع
// الحقيقي بس. لو عايز تجرب على جهازك: localStorage.setItem("chatBrokerErrorsTest", "1")
const enabled = () => {
  if (!configured()) return false;
  if (process.env.NODE_ENV === "production") return true;
  try {
    return window.localStorage.getItem(TEST_KEY) === "1";
  } catch (err) {
    return false;
  }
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

// معرّف الجلسة = التاب ده. بيتغير لما التاب يتقفل، ومش مربوط بأي حساب.
const sessionId = () => {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = randomId();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch (err) {
    return randomId();
  }
};

const device = () => {
  const ua = (navigator.userAgent || "").toLowerCase();
  if (/ipad|tablet|playbook|silk/.test(ua)) return "tablet";
  if (/mobi|android|iphone|ipod/.test(ua)) return "mobile";
  return "desktop";
};

// إصدار البيلد: اسم ملف الـmain بعد البناء (main.9f2c1a.js) بيتغير مع كل
// نشر، فبيه تعرف الخطأ جه من أنهي نسخة. تقدر تحط REACT_APP_APP_VERSION في
// إعدادات Vercel لو عايز رقم نسخة مقروء بدل البصمة.
const buildId = () => {
  try {
    // CRA بيحط متغيرات REACT_APP_* في process.env وقت البناء. لو البيلد
    // مش بيعمل كده، بنكمل من غيرها بدل ما التسجيل كله يقع.
    const fromEnv = process.env.REACT_APP_APP_VERSION;
    if (fromEnv) return String(fromEnv).slice(0, 40);
  } catch (err) {
    // No process.env in this build.
  }
  try {
    const scripts = Array.from(document.querySelectorAll("script[src]"));
    for (let i = 0; i < scripts.length; i += 1) {
      const src = scripts[i].getAttribute("src") || "";
      const match = src.match(/\/main\.[0-9a-z]+\.js/);
      if (match) return match[0].replace("/", "").slice(0, 40);
    }
  } catch (err) {
    // A browser without querySelectorAll: no build id, that is all.
  }
  return "dev";
};

// التنضيف: إيميلات، أي ?query أو #hash جوه أي رابط، وتوكنات JWT.
const clean = (value) => {
  if (!value) return "";
  try {
    return String(value)
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
      .replace(/https?:\/\/[^\s)"'<>]+/g, (url) => url.split(/[?#]/)[0])
      .replace(/eyJ[\w-]{20,}(\.[\w-]{10,}){0,2}/g, "[token]")
      .slice(0, 4000);
  } catch (err) {
    return "";
  }
};

// ضجة المتصفح نفسها، مش أخطاء الموقع: مش بنبعت منها حاجة.
const NOISE = [
  /^Script error\.?$/i,
  /ResizeObserver loop/i,
  /^Non-Error promise rejection captured/i,
  /^undefined is not an object \(evaluating 'navigator\./i,
];

const noisy = (message) => NOISE.some((rule) => rule.test(message));

const sent = new Map();
let sentCount = 0;

const send = (payload) => {
  const endpoint = `${SUPABASE_URL}/rest/v1/rpc/error_report?apikey=${encodeURIComponent(SUPABASE_KEY)}`;
  try {
    const request = fetch(endpoint, {
      method: "POST",
      keepalive: true,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (request && request.catch) request.catch(() => {});
  } catch (err) {
    // A report that fails is not the page's problem.
  }
};

// reportError(error, { source }) — النداء اللي بيستخدمه ErrorBoundary
// والمستمعين تحت. آمن لو اتنادى بأي حاجة: نص، Error، أو قيمة غريبة.
export const reportError = (error, options = {}) => {
  try {
    if (!enabled()) return;
    const source = ["window", "promise", "react"].includes(options.source)
      ? options.source
      : "window";

    const message = clean(
      typeof error === "string"
        ? error
        : (error && error.message) || options.message || ""
    );
    if (!message || noisy(message)) return;

    const stack = clean(
      [error && error.stack, options.stack].filter(Boolean).join("\n")
    );
    const route = clean(window.location.pathname || "").slice(0, 200);

    const key = `${source}|${message}|${stack.split("\n")[0] || ""}`;
    const now = Date.now();
    const last = sent.get(key);
    if (last && now - last < REPEAT_MS) return;
    if (sentCount >= MAX_PER_PAGE) return;

    sent.set(key, now);
    sentCount += 1;

    send({
      p_message: message,
      p_stack: stack || null,
      p_route: route || null,
      p_app_version: buildId(),
      p_session: sessionId(),
      p_device: device(),
      p_source: source,
    });
  } catch (err) {
    // مفيش أي احتمال إن سجل الأخطاء يوقف الصفحة.
  }
};

// الخطأ اللي بيوصل من ملف على دومين تاني بييجي من غير أي تفاصيل ("Script
// error.")، فبنستخدم النص اللي المتصفح كتبه لو الـError نفسه فاضي.
const fromErrorEvent = (event) => {
  if (!event) return null;
  if (event.error && event.error.message) return event.error;
  if (event.message) {
    const error = new Error(event.message);
    if (event.filename) {
      error.stack = `${event.message}\n    at ${event.filename}:${event.lineno || 0}:${event.colno || 0}`;
    }
    return error;
  }
  return null;
};

// بيتثبت مرة واحدة في App: window.onerror (بصيغة addEventListener عشان
// ميكلّبش على أي مستمع تاني) وunhandledrejection.
export const useErrorMonitor = () => {
  useEffect(() => {
    if (!configured()) return undefined;

    const onError = (event) => {
      const error = fromErrorEvent(event);
      if (error) reportError(error, { source: "window" });
    };

    const onRejection = (event) => {
      const reason = event && event.reason;
      if (reason && reason.message) {
        reportError(reason, { source: "promise" });
      } else if (reason) {
        reportError(new Error(String(reason)), { source: "promise" });
      }
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
};

export default reportError;
