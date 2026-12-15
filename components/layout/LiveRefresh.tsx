"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Las páginas públicas (inicio, ministerios, líderes…) vienen del servidor.
 * Cada minuto, y al volver a la pestaña o a la app, se piden de nuevo para ver lo que se cambió en el CMS sin recargar.
 * No se usa en /admin ni en Entre Hermanos, que ya se actualizan solos.
 */
export function LiveRefresh() {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (path.startsWith("/admin") || path.startsWith("/entre-hermanos") || path.startsWith("/fellowship")) return;
    let last = Date.now();
    const go = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 20000) return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(go, 60000);
    document.addEventListener("visibilitychange", go);
    window.addEventListener("online", go);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", go); window.removeEventListener("online", go); };
  }, [path, router]);
  return null;
}
