import classes from "./Header.module.css";
import { } from "@fortawesome/free-regular-svg-icons";
import { faBars } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Aside from "./Aside";
import SearchBox from "./SearchBox";
import ThemeToggle from "./ThemeToggle";

const MobileHeader = () => {
  const [dispalyAside, setDisplayAside] = useState(false);
  const [closingAside, setClosingAside] = useState(false);
  const location = useLocation();
  const closeAsideHandler = useCallback(() => {
    setClosingAside(true);
    setTimeout(() => {
      setDisplayAside(false);
      setClosingAside(false);
    }, 200);
  }, []);

  // Opening a page from the sidebar must close it: the route changes but the
  // header stays mounted, so the panel used to stay open over the new page.
  useEffect(() => {
    if (!dispalyAside) return;
    closeAsideHandler();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  return (
    <header
      className={`${classes["main-header"]} d-flex align-items-center gap-3 py-3 border-bottom bg-white`}
    >
      <Link
        to="/"
        className={`ms-3 fw-semibold text-nowrap fs-4 text-decoration-none ${classes.wordmark}`}
      >
        <span className="text-sec">Chat </span>
        <span className="text-main">Broker</span>
      </Link>
      <SearchBox className={classes.search} />
      <ThemeToggle />
      <button
        onClick={() => setDisplayAside(true)}
        className={`px-2 py-1 bg-transparent d-flex align-items-center gap-2 text-nowrap ${classes.button}`}
      >
        <FontAwesomeIcon icon={faBars} className="fs-5" />
      </button>
      {dispalyAside && (
        <Aside closing={closingAside} onClick={closeAsideHandler} />
      )}
    </header>
  );
};

export default memo(MobileHeader);
