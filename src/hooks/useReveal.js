import { useEffect, useRef, useState } from "react";
import "./reveal.css";

// A card starts slightly faded and low, and settles when it scrolls into view.
// No library: one IntersectionObserver per card, dropped as soon as the card
// has arrived. When the person has asked for reduced motion, or the browser has
// no observer at all, the card is shown straight away and never hidden.
const canHide = () =>
  typeof window !== "undefined" &&
  "IntersectionObserver" in window &&
  !(
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

const useReveal = () => {
  const ref = useRef(null);
  const [shown, setShown] = useState(() => !canHide());

  useEffect(() => {
    if (shown) return undefined;
    const node = ref.current;
    if (!node) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setShown(true);
            observer.disconnect();
            return;
          }
        }
      },
      { rootMargin: "0px 0px -30px 0px", threshold: 0.05 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [shown]);

  return [ref, shown ? "cb-reveal cb-reveal-in" : "cb-reveal"];
};

export default useReveal;
