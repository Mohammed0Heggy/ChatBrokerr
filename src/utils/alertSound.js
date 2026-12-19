// The alert chime, in one place, for the whole app.
//
// Browsers will not let a page make a sound until the person has touched it,
// and the two ways of playing sound are unlocked differently:
//   - Web Audio needs its AudioContext created and resumed inside a real
//     gesture, and on iOS a source has to actually start inside that gesture
//     before the context will ever make a sound.
//   - A plain <audio> element has to be played once inside a gesture too.
// So the first click anywhere unlocks both, once, and the fact is kept here.
//
// Web Audio is the main path: it plays a short buffer without needing a new
// gesture and shows no player. If it refuses (no AudioContext, a decode that
// fails, a context that will not resume) the same file goes through a hidden
// <audio> element instead.
//
// One failure deserves its own handling: a host that answers a missing file
// with the app's own index.html. The request comes back 200 with HTML in it,
// the decoder rejects it, and nothing is ever heard again. So the bytes are
// checked before decoding, and a failed download is retried once with a
// cache-busting query instead of being remembered as broken forever.

const state = {
  src: "",
  ctx: null,
  buffer: null,
  load: null, // the decode in flight, if any
  loadFailed: false,
  retried: false,
  element: null,
  elementLoaded: false,
  unlocked: false,
};

const AudioCtx = () =>
  typeof window === "undefined"
    ? null
    : window.AudioContext || window.webkitAudioContext || null;

const context = () => {
  if (state.ctx) return state.ctx;
  const Ctx = AudioCtx();
  if (!Ctx) return null;
  try {
    state.ctx = new Ctx();
  } catch (err) {
    state.ctx = null;
  }
  return state.ctx;
};

const urlFor = (fresh) =>
  fresh
    ? `${state.src}${state.src.includes("?") ? "&" : "?"}v=${Date.now()}`
    : state.src;

// Is this response the audio file, or the app's HTML page served in its place?
const isAudio = (res, bytes) => {
  const type = String(res.headers.get("content-type") || "").toLowerCase();
  if (type.startsWith("audio/")) return true;
  if (type.startsWith("text/") || type.includes("html") || type.includes("json"))
    return false;
  // No usable type: look at the first bytes. ID3 tag, an MPEG frame, RIFF/WAVE,
  // OggS, or an MP4 box.
  if (!bytes || bytes.byteLength < 400) return false;
  const head = Array.from(new Uint8Array(bytes.slice(0, 4)));
  const ascii = String.fromCharCode(...head);
  return (
    ascii.startsWith("ID3") ||
    ascii === "RIFF" ||
    ascii === "OggS" ||
    (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
  );
};

// Decode the chime once and keep it. `fresh` asks for the cache-busting URL,
// which is what a retry after a failed download needs.
const loadBuffer = async (fresh = false) => {
  const ctx = context();
  if (!ctx || !state.src) return null;
  if (state.buffer) return state.buffer;
  if (state.load) return state.load;

  const job = (async () => {
    try {
      const res = await fetch(urlFor(fresh), {
        cache: fresh ? "reload" : "default",
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const bytes = await res.arrayBuffer();
      if (!isAudio(res, bytes)) throw new Error("not an audio file");
      const decoded = await ctx.decodeAudioData(bytes.slice(0));
      state.buffer = decoded;
      state.loadFailed = false;
      return decoded;
    } catch (err) {
      state.loadFailed = true;
      state.buffer = null;
      return null;
    }
  })();

  state.load = job;
  try {
    return await job;
  } finally {
    if (state.load === job) state.load = null;
  }
};

// The fallback player. Created once, kept off the page, and asked to buffer as
// soon as it has a source.
const ensureElement = () => {
  if (typeof window === "undefined" || !state.src) return null;
  if (state.element) return state.element;
  const el = new window.Audio();
  el.src = state.src;
  el.preload = "auto";
  el.setAttribute("playsinline", "");
  el.addEventListener("canplaythrough", () => {
    state.elementLoaded = true;
  });
  el.load();
  state.element = el;
  return el;
};

const playElement = async () => {
  const el = ensureElement();
  if (!el) return false;
  try {
    el.muted = false;
    el.volume = 1;
    if (el.currentTime) el.currentTime = 0;
    await el.play();
    return true;
  } catch (err) {
    return false;
  }
};

// Called from the first real gesture anywhere on the page. Cheap, so the
// listeners can stay on: everything here is a no-op once it has worked.
export const unlockChime = () => {
  const ctx = context();
  // Once it is unlocked and the chime is decoded, later gestures have nothing
  // left to do.
  if (
    state.unlocked &&
    state.buffer &&
    (!ctx || ctx.state === "running") &&
    state.elementLoaded
  ) {
    return;
  }
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    try {
      // The iOS unlock: a source started inside the gesture.
      const silent = ctx.createBufferSource();
      silent.buffer = ctx.createBuffer(1, 1, 22050);
      silent.connect(ctx.destination);
      silent.start(0);
    } catch (err) {
      // Nothing to do: the element path below still gets its chance.
    }
    const retry = state.loadFailed && !state.retried;
    if (retry) state.retried = true;
    loadBuffer(retry);
  }
  const el = ensureElement();
  if (el && !state.elementLoaded) {
    // The same unlock for the element: play muted once, then put it back.
    try {
      el.muted = true;
      const playing = el.play();
      if (playing && playing.then) {
        playing
          .then(() => {
            el.pause();
            el.currentTime = 0;
            el.muted = false;
          })
          .catch(() => {
            el.muted = false;
          });
      }
    } catch (err) {
      el.muted = false;
    }
  }
  state.unlocked = true;
};

// Play it once. Resolves true when something was actually started, so a test
// button can say whether it worked instead of guessing.
export const playChime = async () => {
  const ctx = context();
  if (ctx) {
    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch (err) {
        // Fall through to the element.
      }
    }
    let buffer = state.buffer;
    if (!buffer) buffer = await loadBuffer(false);
    if (!buffer && state.loadFailed && !state.retried) {
      state.retried = true;
      buffer = await loadBuffer(true);
    }
    if (buffer && ctx.state === "running") {
      try {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        const gain = ctx.createGain();
        // The file peaks at -3.6 dBFS; a little over half of that is a modest
        // phone-in-pocket level rather than a ringtone.
        gain.gain.value = 0.55;
        source.connect(gain);
        gain.connect(ctx.destination);
        source.start(0);
        return true;
      } catch (err) {
        // The element below is the second chance.
      }
    }
  }
  return playElement();
};

// Point the engine at the file and get the fallback player ready.
export const initChime = (src) => {
  if (!src) return;
  if (state.src === src) return;
  state.src = src;
  state.buffer = null;
  state.loadFailed = false;
  state.retried = false;
  state.element = null;
  state.elementLoaded = false;
  ensureElement();
};

// For the «جرّب الصوت» button: play now and say whether it worked.
export const testChime = async () => {
  unlockChime();
  return playChime();
};

export const chimeReady = () => ({
  unlocked: state.unlocked,
  webAudio: Boolean(state.ctx && state.ctx.state === "running"),
  buffer: Boolean(state.buffer),
  element: state.elementLoaded,
});
