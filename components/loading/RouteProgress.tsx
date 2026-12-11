"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Barra fina arriba que aparece al tocar un enlace interno y termina cuando
 * la nueva página llega. La página anterior se queda visible: no hay parpadeos.
 */
export function RouteProgress() {
  const pathname = usePathname();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const timers = useRef<number[]>([]);
  const clear = () => { timers.current.forEach(window.clearTimeout); timers.current = []; };

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      clear();
      // Solo se muestra si la página tarda más de 150 ms: las rápidas no parpadean.
      timers.current.push(window.setTimeout(() => setState("loading"), 150));
      timers.current.push(window.setTimeout(() => setState("idle"), 10000));
    };
    document.addEventListener("click", onClick, true);
    return () => { document.removeEventListener("click", onClick, true); clear(); };
  }, []);

  useEffect(() => {
    clear();
    setState(s => (s === "loading" ? "done" : "idle"));
    const t = window.setTimeout(() => setState("idle"), 350);
    timers.current.push(t);
    return clear;
  }, [pathname]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[190] h-[3px]">
      <div
        className="h-full origin-left bg-gradient-to-r from-[#6fa8ea] to-[#f3c48b]"
        style={{
          transform: `scaleX(${state === "loading" ? 0.85 : state === "done" ? 1 : 0})`,
          opacity: state === "idle" ? 0 : 1,
          transition: state === "loading" ? "transform 8s cubic-bezier(.1,.6,.2,1)" : state === "done" ? "transform .2s ease-out, opacity .3s ease .2s" : "none",
        }}
      />
    </div>
  );
}
