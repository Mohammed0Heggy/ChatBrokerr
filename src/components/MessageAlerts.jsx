// One alert for each new notification, on the channel the browser expects:
// a toast inside the page while the tab is focused, a browser notification
// while it is hidden or minimised.
//
// The rows come from the database itself (supabase/notifications.sql): a
// message someone sent, someone adding one of your listings to favourites, and
// a discount on a favourite. Nothing is written here; this only reads
// GET /notifications and marks one read when it is opened.
//
// There is no realtime subscription on purpose: the app talks to PostgREST
// through fetch, so a small poll is the whole machinery.
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faClose,
  faVolumeHigh,
  faVolumeXmark,
} from "@fortawesome/free-solid-svg-icons";
import { backend } from "../App";
import { useI18n } from "../i18n";
import {
  initChime,
  playChime,
  unlockChime,
} from "../utils/alertSound";
import classes from "./MessageAlerts.module.css";
import Avatar from "./Avatar";

const POLL_MS = 20000; // one small read every 20 seconds
const SHOW_MS = 9000; // a toast hides itself after this
const FRESH_MS = 10 * 60 * 1000; // older than this is the bell's job, not a popup
const SEEN_KEY = "chatBrokerAlertsSeen"; // newest notification id already announced
const SOUND_KEY = "chatBrokerAlertsSound"; // "off" mutes the chime
const ASKED_KEY = "chatBrokerBrowserNotifyAsked"; // we asked once, never again
const SOUND_SRC = `${process.env.PUBLIC_URL || ""}/notification.mp3`;
const ICON_SRC = `${process.env.PUBLIC_URL || ""}/logo192.png`;

const readFlag = (key) => {
  try {
    return window.localStorage.getItem(key);
  } catch (err) {
    return null;
  }
};

const writeFlag = (key, value) => {
  try {
    window.localStorage.setItem(key, String(value));
  } catch (err) {
    // Private mode: the flag lasts for this page only.
  }
};

const notificationsSupported = () =>
  typeof window !== "undefined" && "Notification" in window;

const permissionState = () => {
  if (!notificationsSupported()) return "unsupported";
  return window.Notification.permission;
};

const MessageAlerts = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const authedUser = useSelector((state) => state.auth.user);
  const [toast, setToast] = useState(null);
  const [soundOn, setSoundOn] = useState(() => readFlag(SOUND_KEY) !== "off");
  const [offerBrowser, setOfferBrowser] = useState(
    () =>
      permissionState() === "default" && readFlag(ASKED_KEY) !== "1"
  );

  // Read through refs so switching the language never restarts the poll and a
  // browser notification opened later still uses the current handler.
  const tRef = useRef(t);
  tRef.current = t;
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;
  const seenRef = useRef(null);
  const openRef = useRef(null);

  // ------------------------------------------------------------- the sound ----
  // src/utils/alertSound.js owns the chime: one shared AudioContext, the file
  // decoded once, an <audio> element as the fallback, and the retry after a
  // download that came back as the app's HTML page instead of audio.
  //
  // Browsers only allow sound after a real gesture, so the first click,
  // keypress or touch anywhere unlocks it and the chime is ready from then on.
  useEffect(() => {
    initChime(SOUND_SRC);
    const gestures = ["pointerdown", "keydown", "touchstart"];
    const unlock = () => unlockChime();
    gestures.forEach((name) =>
      window.addEventListener(name, unlock, { capture: true, passive: true })
    );
    return () =>
      gestures.forEach((name) =>
        window.removeEventListener(name, unlock, { capture: true })
      );
  }, []);

  // Sound is ON unless it was turned off on purpose.
  const chime = useCallback(() => {
    if (!soundOnRef.current) return;
    playChime().catch(() => {});
  }, []);

  // ---------------------------------------------------------- the wording ----
  // The database writes these rows for the recipient only, so there is nothing
  // here the person did to themselves. Each kind gets its own sentence.
  const wording = useCallback((item) => {
    const translate = tRef.current;
    const name = (item.actor && item.actor.name) || translate("مستخدم");
    if (item.kind === "message") {
      return {
        title: translate("وصلك رسالة من {name}", { name }),
        body: item.body || "",
        link: item.link || "/chat",
        avatar: item.actor && item.actor.image,
        name,
      };
    }
    if (item.kind === "favorite") {
      return {
        title: translate("{name} أضاف منتجك للمفضلة", { name }),
        body: item.body || "",
        link: item.link || "/",
        avatar: item.actor && item.actor.image,
        name,
      };
    }
    return {
      title: item.title || translate("عندك إشعار جديد"),
      body: item.body || "",
      link: item.link || "/",
      avatar: item.actor && item.actor.image,
      name,
    };
  }, []);

  // ------------------------------------------------------------ opening it ----
  const open = useCallback(
    (item) => {
      setToast(null);
      if (item.id) {
        fetch(`${backend}/notifications/${item.id}/read`, {
          method: "POST",
        }).catch(() => {});
      }
      if (item.link) navigate(item.link);
    },
    [navigate]
  );
  openRef.current = open;

  // ------------------------------------------------- a browser notification ----
  const raise = useCallback((item, text) => {
    if (permissionState() !== "granted") return false;
    try {
      const note = new window.Notification(text.title, {
        body: text.body,
        icon: ICON_SRC,
        tag: `chat-broker-${item.id}`, // the same row never stacks twice
      });
      note.onclick = () => {
        window.focus();
        if (openRef.current) openRef.current(item);
        note.close();
      };
      return true;
    } catch (err) {
      return false;
    }
  }, []);

  // --------------------------------------------------------------- the poll ----
  useEffect(() => {
    if (!authedUser) {
      seenRef.current = null;
      setToast(null);
      return undefined;
    }

    const seenKey = `${SEEN_KEY}:${authedUser.id}`;
    const stored = Number(readFlag(seenKey));
    seenRef.current = Number.isFinite(stored) && stored > 0 ? stored : null;

    let alive = true;

    const announce = (item) => {
      const text = wording(item);
      const focused =
        document.visibilityState === "visible" && document.hasFocus();
      // Focused: the toast. Hidden: the browser notification, so he is not
      // told twice. With notifications not allowed there is only the toast.
      if (!focused && raise(item, text)) {
        // The browser notification is the thing he sees; the chime is ours,
        // because the system's own notification sound can be muted.
        chime();
        return;
      }
      setToast({ ...item, ...text });
      chime();
    };

    const run = async () => {
      const res = await fetch(`${backend}/notifications`);
      if (!res.ok) return;
      const data = await res.json();
      if (!alive) return;
      const items = (data && data.data) || [];
      const me = String(authedUser.id);
      const previous = seenRef.current;
      let highest = previous === null ? -1 : previous;
      const fresh = [];

      items.forEach((item) => {
        const id = Number(item.id);
        if (!Number.isFinite(id)) return;
        if (id > highest) highest = id;
        if (previous === null) return; // the first read only sets the mark
        if (id <= previous) return;
        if (item.read) return;
        // A message you sent yourself is already on screen in the chat.
        if (item.kind === "message" && item.actor && String(item.actor.id) === me)
          return;
        const at = new Date(item.at || 0).getTime();
        if (!Number.isFinite(at) || Date.now() - at > FRESH_MS) return;
        fresh.push(item);
      });

      if (highest >= 0) {
        seenRef.current = highest;
        writeFlag(seenKey, highest);
      }
      if (!fresh.length) return;
      if (fresh.some((item) => item.kind === "message")) {
        window.dispatchEvent(new Event("chatbroker:message-notification"));
      }
      // Several at once: the newest one is the one worth interrupting for.
      fresh.sort((a, b) => Number(b.id) - Number(a.id));
      announce(fresh[0]);
    };

    run().catch(() => {});
    const timer = setInterval(() => run().catch(() => {}), POLL_MS);
    // Coming back to the tab catches up immediately instead of waiting.
    const onVisible = () => {
      if (document.visibilityState === "visible") run().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [authedUser, wording, raise, chime]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), SHOW_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // ------------------------------------------------------------- the toast ----
  const toggleSound = () => {
    setSoundOn((prev) => {
      writeFlag(SOUND_KEY, prev ? "off" : "on");
      if (prev) return false;
      // Turning it back on should be heard, not just read on the icon.
      playChime().catch(() => {});
      return true;
    });
  };

  const askBrowserNotifications = () => {
    setOfferBrowser(false);
    writeFlag(ASKED_KEY, "1");
    if (!notificationsSupported()) return;
    // On "denied" the toast keeps working and we never ask again.
    window.Notification.requestPermission().catch(() => {});
  };

  if (!toast) return null;

  return (
    <div className={classes.toast} role="status" aria-live="polite">
      <div
        className={classes.main}
        role="button"
        tabIndex={0}
        onClick={() => open(toast)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            open(toast);
          }
        }}
      >
        <Avatar src={toast.avatar} name={toast.name} className={classes.avatar} />
        <div className={classes.text}>
          <p className={classes.title}>{toast.title}</p>
          {toast.body && <p className={classes.line}>{toast.body}</p>}
          <div className={classes.actions}>
            {offerBrowser && (
              <button
                type="button"
                className={classes.offer}
                onClick={(e) => {
                  e.stopPropagation();
                  askBrowserNotifications();
                }}
              >
                {t("شغّل إشعارات المتصفح")}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className={classes.side}>
        <button
          type="button"
          className={classes.icon}
          onClick={toggleSound}
          title={soundOn ? t("اقفل الصوت") : t("شغّل الصوت")}
          aria-label={soundOn ? t("اقفل الصوت") : t("شغّل الصوت")}
        >
          <FontAwesomeIcon icon={soundOn ? faVolumeHigh : faVolumeXmark} />
        </button>
        <button
          type="button"
          className={classes.icon}
          onClick={() => setToast(null)}
          title={t("اقفل التنبيه")}
          aria-label={t("اقفل التنبيه")}
        >
          <FontAwesomeIcon icon={faClose} />
        </button>
      </div>
    </div>
  );
};

export default MessageAlerts;
