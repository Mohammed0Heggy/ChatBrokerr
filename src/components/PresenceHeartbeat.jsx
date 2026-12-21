// The heartbeat behind «آخر ظهور».
//
// One beat a minute while the tab is actually visible, plus one the moment it
// is hidden or closed, so the last seen is the time the person really left.
// A hidden tab sends nothing at all: a browser left open on a desk overnight
// is not "online", and it costs the database nothing.
//
// The database refuses a second write inside 30 seconds (touch_presence() in
// supabase/last-seen-20261221.sql), so extra tabs, a reload or a flapping tab
// switch cannot turn into extra writes.
//
// It renders nothing.
import { useEffect } from "react";
import { useSelector } from "react-redux";
import { touchPresence } from "../supabase/presence";

const BEAT_MS = 60 * 1000; // once a minute while the tab is in front
const MIN_GAP_MS = 25 * 1000; // never ask twice inside this window

const visible = () =>
  typeof document === "undefined" || document.visibilityState === "visible";

const PresenceHeartbeat = () => {
  const authedUser = useSelector((state) => state.auth.user);

  useEffect(() => {
    if (!authedUser) return () => {};

    let timer = null;
    let lastBeat = 0;

    const beat = (keepalive) => {
      if (!visible() && !keepalive) return;
      const now = Date.now();
      if (now - lastBeat < MIN_GAP_MS) return;
      lastBeat = now;
      touchPresence({ keepalive }).catch(() => {});
    };

    const start = () => {
      if (timer) return;
      timer = setInterval(() => beat(false), BEAT_MS);
    };

    const stop = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };

    // Back in front: say hello, then keep saying it. Gone: one last beat that
    // carries the time they left, then silence.
    const onVisibility = () => {
      if (visible()) {
        beat(false);
        start();
      } else {
        stop();
        beat(true);
      }
    };

    const onLeave = () => {
      stop();
      beat(true);
    };

    if (visible()) {
      beat(false);
      start();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
    };
  }, [authedUser]);

  return null;
};

export default PresenceHeartbeat;
