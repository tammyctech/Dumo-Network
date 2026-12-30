import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

// Every new page opens at the top. Links to a section (#results) keep their own position.
export default function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useLayoutEffect(() => {
    // Stops the browser putting back an old position on reload or Back.
    window.history.scrollRestoration = "manual";
  }, []);

  useLayoutEffect(() => {
    if (!hash) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, hash]);

  return null;
}
