import {
  faBars,
  faCamera,
  faPaperPlane,
  faMicrophone,
  faStop,
  faCheck,
  faTrashCan,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { faSmile } from "@fortawesome/free-regular-svg-icons";
import Message from "./Message";
import Confirm from "../../UI/Confirm";
import Spinner from "../../UI/Spinner";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useEffect, useRef, useState } from "react";
import classes from "./ChatArea.module.css";
import Avatar from "../Avatar";

// 0:07 — the recorder counts up in the same shape a voice note shows.
const clockOf = (total) => {
  const seconds = Math.max(0, Math.floor(total || 0));
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
};

const ChatArea = ({
  conversation,
  messages,
  loading,
  typing,
  tools,
  onSend,
  onEdit,
  onDelete,
  onTyping,
  style,
  className,
  onToggleAside,
}) => {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [editing, setEditing] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const bottom = useRef(null);
  const fileInput = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);
  const discard = useRef(false);

  useEffect(() => {
    if (bottom.current) bottom.current.scrollIntoView({ block: "end" });
  }, [messages.length, conversation?.id]);

  // Another conversation starts with a clean input, not with the message you
  // were editing in the one before it.
  useEffect(() => {
    setEditing(null);
    setMessage("");
    setError("");
  }, [conversation?.id]);

  useEffect(() => {
    if (editing) setMessage(editing.text || "");
  }, [editing]);

  // The recording bar counts while the mic is open.
  useEffect(() => {
    if (!recording) {
      setSeconds(0);
      return () => {};
    }
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  const send = async (text, file, kind) => {
    if (sending) return;
    const trimmed = String(text || "").trim();
    if (editing && !trimmed) return;
    setSending(true);
    setError("");
    try {
      if (editing) {
        await onEdit(editing.id, trimmed);
        setEditing(null);
        setMessage("");
      } else {
        await onSend(text || "", file || null, kind || null);
        setMessage("");
      }
    } catch (err) {
      setError(
        err.message || (editing ? "الرسالة ماتعدلتش" : "الرسالة مابعتتش")
      );
    }
    setSending(false);
  };

  // الحذف بيسأل الأول في نافذة من ستايل الموقع، مش في نافذة المتصفح.
  const removeMessage = (target) => {
    setError("");
    setPendingDelete(target);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setError("");
    try {
      await onDelete(pendingDelete.id);
      setPendingDelete(null);
    } catch (err) {
      setPendingDelete(null);
      setError(err.message || "الرسالة ماتحذفتش");
    }
    setDeleting(false);
  };

  const cancelEdit = () => {
    setEditing(null);
    setMessage("");
    setError("");
  };

  const handlePickImage = (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (file) send("", file, "image");
  };

  const startRecording = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      chunks.current = [];
      discard.current = false;
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size) chunks.current.push(event.data);
      };
      mediaRecorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        if (discard.current) {
          chunks.current = [];
          return;
        }
        const blob = new Blob(chunks.current, {
          type: mediaRecorder.mimeType || "audio/webm",
        });
        if (blob.size) send("", blob, "audio");
      };
      recorder.current = mediaRecorder;
      mediaRecorder.start();
      setEditing(null);
      setMessage("");
      setRecording(true);
    } catch (err) {
      setError("مش قادر أفتح الميكروفون");
    }
  };

  // keep = true: ابعت التسجيل. keep = false: ارميه.
  const finishRecording = (keep) => {
    discard.current = !keep;
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.stop();
    } else {
      setRecording(false);
    }
  };

  return (
    <div style={style} className={`${className} d-flex flex-column`}>
      <div className="d-flex align-items-center gap-1 px-3 py-2 border-bottom">
        <button
          className="px-2 py-1 border-0 bg-transparent d-lg-none"
          style={{ fontSize: "1.1rem" }}
          onClick={onToggleAside}
        >
          <FontAwesomeIcon icon={faBars} />
        </button>
        <div className="flex-grow-1 d-flex justify-content-between gap-2 align-items-center">
          <div>
            <h6 className="text-secondary mt-1 mb-0" style={{ fontSize: "1.1rem" }}>
              {conversation.other.name}
            </h6>
            <p
              className="mb-0 opacity-75"
              style={{ color: "var(--address-color)", fontSize: "0.8rem" }}
            >
              {typing
                ? "بيكتب..."
                : conversation.product
                ? `بخصوص: ${conversation.product.title}`
                : ""}
            </p>
          </div>
          <div
            style={{ width: "40px", height: "40px" }}
            className="position-relative flex-shrink-0"
          >
            <Avatar
              src={conversation.other.image}
              name={conversation.other.name}
              className="rounded-circle d-block w-100 h-100"
            />
          </div>
        </div>
      </div>
      <div
        className="p-3 flex-grow-1 overflow-auto scrollbar-none"
        style={{ maxHeight: "100%" }}
      >
        {loading ? (
          <Spinner side={36} color="var(--secondary-color)" className="mx-auto" />
        ) : messages.length === 0 ? (
          <p
            className="text-sec fw-semibold text-center my-4"
            style={{ fontSize: "0.9rem" }}
          >
            ابدأ الكلام — أول رسالة بتفتح المحادثة.
          </p>
        ) : (
          messages.map((item) => (
            <Message
              key={item.id}
              message={item}
              tools={tools}
              onEdit={setEditing}
              onDelete={removeMessage}
            />
          ))
        )}
        <div ref={bottom} />
      </div>
      {error && (
        <p
          className="text-danger fw-semibold text-center mb-1"
          style={{ fontSize: "0.8rem" }}
        >
          {error}
        </p>
      )}
      {editing && (
        <div className="d-flex align-items-center gap-2 px-3 pt-1">
          <span
            style={{ fontSize: "0.8rem", color: "var(--gold-ink)" }}
          >
            بتعدّل رسالتك
          </span>
          <button
            type="button"
            className="border-0 bg-transparent px-1"
            onClick={cancelEdit}
            title="إلغاء التعديل"
            style={{ color: "var(--address-color)" }}
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      )}
      <div className="d-flex gap-2 px-3 mt-1 align-items-center">
        <button
          onClick={() => (recording ? finishRecording(true) : send(message))}
          disabled={sending || (!recording && !message.trim())}
          style={{ width: "40px", height: "40px" }}
          className="border-0 px-2 bg-sec transition-main rounded-circle position-relative text-white"
          title={recording ? "ابعت التسجيل" : editing ? "احفظ التعديل" : "ابعت"}
        >
          <FontAwesomeIcon
            className="position-absolute start-50 top-50 translate-middle"
            icon={recording ? faStop : editing ? faCheck : faPaperPlane}
          />
        </button>
        {recording ? (
          <div
            className={`flex-grow-1 d-flex align-items-center gap-2 bg-light border p-1 rounded-pill ${classes["record-bar"]}`}
          >
            <button
              type="button"
              className="border-0 bg-transparent px-2"
              style={{ color: "var(--danger)" }}
              title="إلغاء التسجيل"
              onClick={() => finishRecording(false)}
            >
              <FontAwesomeIcon icon={faTrashCan} />
            </button>
            <span className={classes.dot} />
            <span
              className="fw-semibold"
              style={{
                fontSize: "0.9rem",
                color: "var(--danger)",
                direction: "ltr",
                whiteSpace: "nowrap",
                flexShrink: 0,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {clockOf(seconds)}
            </span>
            <span
              className="flex-grow-1 text-truncate opacity-75"
              style={{ fontSize: "0.8rem", color: "var(--address-color)" }}
            >
              جاري التسجيل
              <span className="d-none d-sm-inline"> — دوس الإرسال لما تخلص</span>
            </span>
          </div>
        ) : (
          <div className="parent-input-focus transition-main border flex-grow-1 d-flex gap-1 align-items-center bg-light p-1 rounded-pill">
            <button
              style={{ fontSize: "1.1rem", color: "var(--address-color)" }}
              className="border-0 px-2 bg-transparent"
              type="button"
            >
              <FontAwesomeIcon icon={faSmile} />
            </button>
            <input
              className=" w-100 border-0 outline-none bg-transparent p-2"
              type="text"
              placeholder={editing ? "عدّل رسالتك..." : "مراسلة"}
              onChange={(e) => {
                setMessage(e.target.value);
                if (onTyping) onTyping();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") send(message);
                if (e.key === "Escape" && editing) cancelEdit();
              }}
              value={message}
            />
            <button
              style={{ fontSize: "1.1rem", color: "var(--address-color)" }}
              className="border-0 px-2 bg-transparent"
              type="button"
              onClick={() => fileInput.current && fileInput.current.click()}
              title="ابعت صورة"
            >
              <FontAwesomeIcon icon={faCamera} />
            </button>
            <button
              style={{
                fontSize: "1.1rem",
                color: "var(--address-color)",
              }}
              className="border-0 px-2 bg-transparent"
              type="button"
              onClick={startRecording}
              title="ابعت فويس"
            >
              <FontAwesomeIcon icon={faMicrophone} />
            </button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="d-none"
              onChange={handlePickImage}
            />
          </div>
        )}
      </div>
      {pendingDelete && (
        <Confirm
          title="حذف الرسالة"
          confirmLabel="احذف"
          actionHandler={confirmDelete}
          closureHandler={() => setPendingDelete(null)}
          loading={deleting}
          style={{ maxWidth: "calc(100vw - 24px)" }}
        >
          الرسالة هتتشال عندك وعند الطرف التاني، ومش هينفع ترجّعها تاني.
        </Confirm>
      )}
    </div>
  );
};

export default memo(ChatArea);
