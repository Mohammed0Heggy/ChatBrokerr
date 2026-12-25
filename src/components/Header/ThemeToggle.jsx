import { faMoon, faSun } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useEffect, useState } from "react";
import classes from "./ThemeToggle.module.css";
import { resolvedTheme, subscribeMode, toggleMode, watchSystem } from "../../lib/theme-mode";
import { useI18n } from "../../i18n";

// One press is the other colour. The page opens in the device's own setting,
// and the first press here is a choice of its own that this browser keeps.
const ThemeToggle = ({ className = "" }) => {
  const { t } = useI18n();
  const [theme, setTheme] = useState(() => resolvedTheme());

  useEffect(() => {
    const stopWatchingSystem = watchSystem();
    const unsubscribe = subscribeMode(() => setTheme(resolvedTheme()));
    return () => {
      unsubscribe();
      stopWatchingSystem();
    };
  }, []);

  const dark = theme === "dark";
  const label = dark ? t("الوضع النهاري") : t("الوضع الليلي");

  return (
    <button
      type="button"
      onClick={toggleMode}
      title={label}
      aria-label={label}
      aria-pressed={dark}
      className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.toggle} ${className}`}
    >
      <FontAwesomeIcon icon={dark ? faSun : faMoon} className="fs-5" />
      <span className={`d-none d-xl-inline-block ${classes.label}`}>{label}</span>
    </button>
  );
};

export default ThemeToggle;
