import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faEyeSlash } from "@fortawesome/free-solid-svg-icons";
import classes from "./AuthInput.module.css";
import { memo, useRef, useState } from "react";
import { useI18n } from "../../i18n";

const AuthInput = ({
  constraint,
  type,
  placeholder,
  icon,
  message,
  autoFocus,
  onChange,
  onBlur,
  value,
  isTouched,
}) => {
  const { t, dir } = useI18n();
  const invalid = isTouched && !constraint(value);
  const isPassword = type === "password";
  const [visible, setVisible] = useState(false);
  const inputRef = useRef(null);

  // Show or hide the password without losing the value or the caret.
  const toggleVisibility = () => {
    const input = inputRef.current;
    const start = input ? input.selectionStart : null;
    const end = input ? input.selectionEnd : null;
    setVisible((prev) => !prev);
    requestAnimationFrame(() => {
      const field = inputRef.current;
      if (!field) return;
      field.focus();
      if (start === null || end === null) return;
      try {
        field.setSelectionRange(start, end);
      } catch (err) {
        // The browser refused the range; the caret keeps its own place.
      }
    });
  };

  return (
    <div>
      <div
        className={`${classes.info} ${
          invalid ? classes.invalid : ""
        } d-flex align-items-center gap-2 mt-3 ps-3 rounded-2 overflow-hidden`}
      >
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          onBlur={() => onBlur((prev) => ({ ...prev, isTouched: true }))}
          onChange={(e) =>
            onChange((prev) => ({ ...prev, value: e.target.value }))
          }
          value={value}
          type={isPassword ? (visible ? "text" : "password") : type || "text"}
          placeholder={placeholder}
          className="w-100 p-2 flex-grow-1 border-0 outline-none"
          style={{ direction: dir }}
        />
        <FontAwesomeIcon icon={icon} />
        {isPassword && (
          <button
            type="button"
            // Keeps the field focused, so clicking the eye does not mark the
            // field as touched and does not show the validation message.
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleVisibility}
            aria-label={visible ? t("إخفاء كلمة السر") : t("إظهار كلمة السر")}
            title={visible ? t("إخفاء كلمة السر") : t("إظهار كلمة السر")}
            className="border-0 bg-transparent p-0 me-1 d-flex align-items-center"
          >
            <FontAwesomeIcon icon={visible ? faEyeSlash : faEye} />
          </button>
        )}
      </div>
      {invalid && <p className={classes.hint}>{message}</p>}
    </div>
  );
};

export default memo(AuthInput);
