import { useEffect, useState } from "react";
import type { ViewportSize } from "../utils/cropGeometry";

function readViewport(): ViewportSize {
  if (typeof window === "undefined") return { width: 1440, height: 900, contentWidth: 1440 };
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    contentWidth: document.documentElement.clientWidth,
  };
}

export function useViewportSize(): ViewportSize {
  const [viewport, setViewport] = useState<ViewportSize>(readViewport);

  useEffect(() => {
    const update = () => setViewport(readViewport());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return viewport;
}
