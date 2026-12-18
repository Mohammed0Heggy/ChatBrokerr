import classes from "./Header.module.css";
import { } from "@fortawesome/free-regular-svg-icons";
import { faBars } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { memo, useCallback, useState } from "react";
import { Link } from "react-router-dom";
import Aside from "./Aside";
import SearchBox from "./SearchBox";

const MobileHeader = () => {
  const [dispalyAside, setDisplayAside] = useState(false);
  const [closingAside, setClosingAside] = useState(false);
  const closeAsideHandler = useCallback(() => {
    setClosingAside(true);
    setTimeout(() => {
      setDisplayAside(false);
      setClosingAside(false);
    }, 200);
  }, []);

  return (
    <header
      className={`${classes["main-header"]} d-flex align-items-center gap-3 py-3 border-bottom bg-white`}
    >
      <Link
        to="/"
        className="ms-3 fw-semibold text-nowrap fs-4 text-decoration-none"
      >
        <span className="text-sec">Chat </span>
        <span className="text-main">Broker</span>
      </Link>
      <SearchBox className={classes.search} />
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
