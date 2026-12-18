import {
  faBars,
  faCamera,
  faPaperPlane,
  faMicrophone,
  faStop,
} from "@fortawesome/free-solid-svg-icons";
import { faSmile } from "@fortawesome/free-regular-svg-icons";
import Message from "./Message";
import Spinner from "../../UI/Spinner";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useEffect, useRef, useState } from "react";

const ChatArea = ({
  conversation,
  messages,
  loading,
  typing,
  onSend,
  onTyping,
  style,
  className,
  onToggleAside,
}) => {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const bottom = useRef(null);
  const fileInput = useRef(null);
  const recorder = useRef(null);
  const chunks = useRef([]);

  useEffect(() => {
    if (bottom.current) bottom.current.scrollIntoView({ block: "end" });
  }, [messages.length, conversation?.id]);

  const send = async (text, file, kind) => {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      await onSend(text || "", file || null, kind || null);
      setMessage("");
    } catch (err) {
      setError(err.message || "الرسالة مابعتتش");
    }
    setSending(false);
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
      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size) chunks.current.push(event.data);
      };
      mediaRecorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunks.current, {
          type: mediaRecorder.mimeType || "audio/webm",
        });
        if (blob.size) send("", blob, "audio");
      };
      recorder.current = mediaRecorder;
      mediaRecorder.start();
      setRecording(true);
    } catch (err) {
      setError("مش قادر أفتح الميكروفون");
    }
  };

  const stopRecording = () => {
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.stop();
    }
    setRecording(false);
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
            <img
              className={`rounded-circle d-block w-100 h-100 object-fit-cover`}
              src={conversation.other.image}
              alt=""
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
          messages.map((item) => <Message key={item.id} message={item} />)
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
      <div className="d-flex gap-2 px-3 mt-1 align-items-center">
        <button
          onClick={() => (recording ? stopRecording() : send(message))}
          disabled={sending || (!recording && !message.trim())}
          style={{ width: "40px", height: "40px" }}
          className="border-0 px-2 bg-sec transition-main rounded-circle position-relative text-white"
          title={recording ? "اقفل التسجيل" : "ابعت"}
        >
          <FontAwesomeIcon
            className="position-absolute start-50 top-50 translate-middle"
            icon={recording ? faStop : faPaperPlane}
          />
        </button>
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
            placeholder={recording ? "بيسجل صوت..." : "مراسلة"}
            onChange={(e) => {
              setMessage(e.target.value);
              if (onTyping) onTyping();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") send(message);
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
              color: recording ? "#d00" : "var(--address-color)",
            }}
            className="border-0 px-2 bg-transparent"
            type="button"
            onClick={() => (recording ? stopRecording() : startRecording())}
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
      </div>
    </div>
  );
};

export default memo(ChatArea);
