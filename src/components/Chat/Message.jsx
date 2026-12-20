import { useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faBan,
  faCheck,
  faCheckDouble,
  faEllipsisVertical,
  faPause,
  faPen,
  faPlay,
  faTrashCan,
} from "@fortawesome/free-solid-svg-icons";
import classes from "./Message.module.css";

// The edit window, the same five minutes the database enforces.
const EDIT_WINDOW = 5 * 60 * 1000;
const MENU_WIDTH = 178;

const timeOf = (value) => {
  if (!value) return "";
  try {
    return new Date(value).toLocaleTimeString("ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch (err) {
    return "";
  }
};

// نافذة واحدة للحذف والتعديل: أول ٥ دقايق من الإرسال، ونفس القاعدة مفروضة
// في الداتابيز (supabase/chat-message-tools.sql).
const withinWindow = (message) =>
  message.me &&
  !message.deletedAt &&
  Date.now() - new Date(message.at).getTime() < EDIT_WINDOW;

const canEdit = (message) =>
  withinWindow(message) && (message.kind || "text") === "text";

const clockOf = (value) => {
  const total = Math.max(0, Math.floor(value || 0));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
};

// صوت واحد بيشتغل في المرة: تشغيل رسالة بيوقف اللي قبلها.
let playingAudio = null;

// الرسالة الصوتية: زرار تشغيل، شريط تقدم بيتدوس عليه، والمدة.
const VoiceNote = ({ src, mine }) => {
  const audio = useRef(null);
  const track = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);

  const toggle = () => {
    const element = audio.current;
    if (!element) return;
    if (element.paused) {
      if (playingAudio && playingAudio !== element) playingAudio.pause();
      playingAudio = element;
      if (element.ended || (duration && element.currentTime >= duration)) {
        element.currentTime = 0;
      }
      const started = element.play();
      if (started && started.catch) started.catch(() => setPlaying(false));
    } else {
      element.pause();
    }
  };

  const seek = (event) => {
    const element = audio.current;
    const box = track.current;
    if (!element || !box || !duration) return;
    const rect = box.getBoundingClientRect();
    // الصفحة RTL: الشريط بيبدأ من اليمين.
    const ratio = Math.min(
      1,
      Math.max(0, (rect.right - event.clientX) / rect.width)
    );
    element.currentTime = ratio * duration;
    setCurrent(element.currentTime);
  };

  const total = duration > 0 ? duration : 0;
  const progress = total ? Math.min(100, (current / total) * 100) : 0;

  return (
    <div
      className={`${classes.voice} ${mine ? classes.voiceMine : classes.voiceOther}`}
    >
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrent(0);
        }}
        onTimeUpdate={(event) => setCurrent(event.target.currentTime || 0)}
        onLoadedMetadata={(event) =>
          setDuration(
            Number.isFinite(event.target.duration) ? event.target.duration : 0
          )
        }
      />
      <button
        type="button"
        className={classes.voicePlay}
        onClick={toggle}
        title={playing ? "إيقاف مؤقت" : "تشغيل"}
      >
        <FontAwesomeIcon icon={playing ? faPause : faPlay} />
      </button>
      <div
        className={classes.voiceTrack}
        ref={track}
        onClick={seek}
        role="presentation"
      >
        <div className={classes.voiceBar}>
          <span
            className={classes.voiceFill}
            style={{ width: `${progress}%` }}
          />
          <span
            className={classes.voiceKnob}
            style={{ right: `${progress}%` }}
          />
        </div>
      </div>
      <span className={classes.voiceTime}>
        {clockOf(playing ? current : total)}
      </span>
    </div>
  );
};

// علامة واحدة: اتبعتت. علامتين: وصلت. علامتين زرقا: اتقرت.
const Ticks = ({ message }) => {
  if (!message.me || message.deletedAt) return null;
  const read = Boolean(message.readAt);
  const delivered = read || Boolean(message.deliveredAt);
  return (
    <span
      className="d-inline-flex align-items-center"
      title={read ? "اتقرت" : delivered ? "اتوصلت" : "اتبعتت"}
    >
      <FontAwesomeIcon
        icon={delivered ? faCheckDouble : faCheck}
        className={read ? classes.read : classes.tick}
      />
    </span>
  );
};

const Message = ({ message, onEdit, onDelete, tools = true }) => {
  const mine = message.me;
  const [menu, setMenu] = useState(null);
  const moreRef = useRef(null);

  const openMenu = () => {
    const box = moreRef.current && moreRef.current.getBoundingClientRect();
    if (!box) return;
    setMenu({
      top: Math.min(box.bottom + 6, window.innerHeight - 110),
      left: Math.max(8, Math.min(box.left, window.innerWidth - MENU_WIDTH - 8)),
    });
  };

  const pick = (action) => {
    setMenu(null);
    action(message);
  };

  return (
    <div
      style={{ fontSize: "0.9rem" }}
      className={`fw-semibold d-flex flex-column align-items-${
        mine ? "start" : "end"
      }`}
    >
      <div className="d-flex align-items-center gap-1 mb-1 text-secondary">
        <Ticks message={message} />
        <span>{timeOf(message.at)}</span>
        {message.editedAt && !message.deletedAt && (
          <span className="opacity-75" style={{ fontSize: "0.7rem" }}>
            اتعدلت
          </span>
        )}
        {mine && tools && withinWindow(message) && (
          <button
            ref={moreRef}
            type="button"
            className={classes.more}
            onClick={openMenu}
            title="خيارات الرسالة"
          >
            <FontAwesomeIcon icon={faEllipsisVertical} />
          </button>
        )}
      </div>
      {message.deletedAt ? (
        <p
          className={`text-secondary fst-italic p-2 ${classes.deleted}`}
          style={{
            maxWidth: "80%",
            borderRadius: `${mine ? "0.5rem" : ""} 0 0.5rem 0.5rem`,
          }}
        >
          <FontAwesomeIcon icon={faBan} className="me-1" />
          اتحذفت الرسالة
        </p>
      ) : message.kind === "image" && message.mediaUrl ? (
        <a
          // Only one of our own storage links may be opened. media_url is
          // written by whoever sent the message, and an href is a place a
          // javascript: or data: URL would run in this page's origin.
          href={
            /\/storage\/v1\/object\/(sign|public)\//.test(message.mediaUrl)
              ? message.mediaUrl
              : undefined
          }
          target="_blank"
          rel="noreferrer"
          style={{ maxWidth: "80%" }}
        >
          <img
            src={message.mediaUrl}
            alt=""
            className="d-block rounded-3"
            style={{ maxWidth: "100%", maxHeight: "260px", objectFit: "cover" }}
          />
        </a>
      ) : message.kind === "audio" && message.mediaUrl ? (
        <VoiceNote src={message.mediaUrl} mine={mine} />
      ) : (
        <p
          className={`text-white p-2 ${mine ? "bg-sec" : "bg-main"}`}
          style={{
            maxWidth: "80%",
            borderRadius: `${mine ? "0.5rem" : ""} 0 0.5rem 0.5rem`,
            whiteSpace: "pre-wrap",
          }}
        >
          {message.text}
        </p>
      )}
      {menu && (
        <>
          <div className={classes.backdrop} onClick={() => setMenu(null)} />
          <div
            className={classes.menu}
            style={{ top: menu.top, left: menu.left, width: MENU_WIDTH }}
            dir="rtl"
          >
            {canEdit(message) && (
              <button type="button" onClick={() => pick(onEdit)}>
                <FontAwesomeIcon icon={faPen} />
                تعديل الرسالة
              </button>
            )}
            <button
              type="button"
              className={classes.danger}
              onClick={() => pick(onDelete)}
            >
              <FontAwesomeIcon icon={faTrashCan} />
              حذف للطرفين
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default Message;
