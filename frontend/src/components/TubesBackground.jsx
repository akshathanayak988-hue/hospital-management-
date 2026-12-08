import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * ONE shared WebGL background for the whole site: the original threejs-components "Tubes Cursor" effect.
 *  - /login and /register: the tubes follow the real mouse / finger.
 *  - every other page: the tubes are driven along a smooth, endless infinity (lemniscate) path.
 * It is created once (route changes only switch the mode), sits behind everything and never takes pointer events.
 */
const TUBES_URL = "https://cdn.jsdelivr.net/npm/threejs-components@0.0.19/build/cursors/tubes1.min.js";
const AUTH_PATHS = ["/login", "/register"];

export default function TubesBackground() {
  const canvasRef = useRef(null);
  const { pathname } = useLocation();
  const isAuth = AUTH_PATHS.includes(pathname);
  const modeRef = useRef(isAuth);
  modeRef.current = isAuth; // read by the animation loop, so a route change never rebuilds the WebGL scene

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let cancelled = false;
    let instance = null;
    let driverFrame = 0;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    // The library has no documented teardown, so record what it registers while it starts and undo it on unmount.
    const registered = [];
    const targets = [window, document, document.body, canvas];
    const originals = targets.map((t) => t.addEventListener);
    targets.forEach((t, i) => {
      t.addEventListener = function (type, handler, options) {
        registered.push([t, type, handler, options]);
        return originals[i].call(this, type, handler, options);
      };
    });
    const originalRAF = window.requestAnimationFrame;
    const libFrames = new Set();
    window.requestAnimationFrame = function (cb) {
      const id = originalRAF.call(window, (time) => { libFrames.delete(id); cb(time); });
      libFrames.add(id);
      return id;
    };
    const unhookListeners = () => targets.forEach((t, i) => { t.addEventListener = originals[i]; });
    const unhookRAF = () => { window.requestAnimationFrame = originalRAF; };

    // Deliver a pointer position to the library. Dispatched on the canvas and bubbling, so it reaches listeners on the
    // canvas, body, document or window, whichever the library uses.
    const send = (x, y) => {
      const init = { clientX: x, clientY: y, bubbles: true, composed: true, pointerType: "mouse" };
      canvas.dispatchEvent(new PointerEvent("pointermove", init));
      canvas.dispatchEvent(new MouseEvent("mousemove", init));
    };

    // Auth pages: the canvas ignores pointer events (so the form works), so forward the real pointer to it.
    const onRealPointer = (e) => {
      if (!modeRef.current || !e.isTrusted) return;
      send(e.clientX, e.clientY);
    };

    const startDriver = () => {
      // Other pages: a smooth figure-eight, endless even when the mouse is still.
      const loop = (time) => {
        if (cancelled) return;
        if (!modeRef.current && !reduceMotion && document.visibilityState === "visible") {
          const t = time * 0.00022;
          send(window.innerWidth * (0.5 + 0.34 * Math.sin(t)), window.innerHeight * (0.5 + 0.19 * Math.sin(2 * t)));
        }
        driverFrame = originalRAF.call(window, loop);
      };
      driverFrame = originalRAF.call(window, loop);
    };

    (async () => {
      try {
        const mod = await import(/* @vite-ignore */ TUBES_URL);
        if (cancelled) return;
        const TubesCursor = mod.default || mod;
        instance = TubesCursor(canvas, {
          tubes: {
            colors: ["#f967fb", "#53bc28", "#6958d5"],
            lights: { intensity: 200, colors: ["#83f36e", "#fe8a2e", "#ff008a", "#60aed5"] },
          },
        });
        unhookListeners(); // the library has finished registering; stop recording
        window.addEventListener("pointermove", onRealPointer, { passive: true });
        startDriver();
      } catch (err) {
        // No WebGL or CDN blocked: the site stays fully usable without the background.
        console.warn("MediSlot background effect unavailable:", err);
        unhookListeners();
        unhookRAF();
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(driverFrame);
      libFrames.forEach((id) => cancelAnimationFrame(id));
      libFrames.clear();
      unhookListeners();
      unhookRAF();
      window.removeEventListener("pointermove", onRealPointer);
      registered.forEach(([t, type, handler, options]) => t.removeEventListener(type, handler, options));
      for (const m of ["dispose", "destroy", "stop"]) if (typeof instance?.[m] === "function") { try { instance[m](); } catch { /* ignore */ } }
      try { canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* ignore */ }
    };
  }, []);

  return <canvas ref={canvasRef} className="tubes-background" data-mode={isAuth ? "auth" : "app"} aria-hidden="true" />;
}
