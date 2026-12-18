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

const Message = ({ message }) => {
  const mine = message.me;
  return (
    <div
      style={{ fontSize: "0.9rem" }}
      className={`fw-semibold d-flex flex-column align-items-${
        mine ? "start" : "end"
      }`}
    >
      <span className={`d-block mb-1 text-secondary`}>
        {timeOf(message.at)}
      </span>
      {message.kind === "image" && message.mediaUrl ? (
        <a
          href={message.mediaUrl}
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
        <audio
          controls
          src={message.mediaUrl}
          style={{ maxWidth: "80%", height: "40px" }}
        />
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
    </div>
  );
};

export default Message;
