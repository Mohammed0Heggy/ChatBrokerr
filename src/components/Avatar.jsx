// A person's picture, or their first letter when there is none.
//
// The site used to give every account a bundled portrait, so somebody who had
// never uploaded a photo still showed a face that was not theirs. Nothing
// renders that file any more: with no picture the circle carries the first
// letter of the name, in the same palette on every page.
import { memo } from "react";

const Avatar = ({ src, name, className = "", style = {}, fontSize }) => {
  const letter = String(name || "").trim().charAt(0) || "?";
  const box = { flex: "0 0 auto", ...style };

  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={className}
        style={{ objectFit: "cover", ...box }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "var(--gold-wash)",
        color: "var(--gold-ink)",
        fontWeight: 700,
        lineHeight: 1,
        fontSize: fontSize || "1rem",
        userSelect: "none",
        ...box,
      }}
    >
      {letter}
    </span>
  );
};

export default memo(Avatar);
