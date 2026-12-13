"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, X } from "lucide-react";
import { supabase, churchId } from "@/lib/entre-hermanos/supabase";
import { useLocale } from "@/components/providers/LocaleProvider";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const ASKED_KEY = "push-asked-on"; // día en que se preguntó por última vez
const today = () => new Date().toLocaleDateString("en-CA");

const text = {
  es: { title: "¿Quieres enterarte primero?", body: "Te avisamos de los eventos nuevos y antes de cada servicio. Puedes quitarlo cuando quieras.", yes: "Sí, avísame", no: "Ahora no", done: "¡Listo! Te avisaremos.", denied: "Las notificaciones están bloqueadas en tu navegador." },
  en: { title: "Want to hear first?", body: "We'll let you know about new events and before each service. You can turn it off anytime.", yes: "Yes, notify me", no: "Not now", done: "All set! We'll keep you posted.", denied: "Notifications are blocked in your browser." },
} as const;

function urlBase64ToUint8Array(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function subscribe(locale: string) {
  if (!VAPID || !supabase) return false;
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID) }));
  const json = sub.toJSON();
  const { data } = await supabase.rpc("eh_push_subscribe", { p_church: churchId, p_endpoint: json.endpoint, p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth, p_locale: locale === "en" ? "en" : "es" });
  return data === "ok";
}

/** Pide permiso como máximo una vez al día. Si ya aceptó, no vuelve a salir mientras no quite el permiso. */
export function NotificationPrompt() {
  const { locale } = useLocale();
  const t = text[locale === "en" ? "en" : "es"];
  const path = usePathname();
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState("");
  const skip = path.startsWith("/admin") || path.startsWith("/entre-hermanos");

  useEffect(() => {
    if (skip || !VAPID || !supabase || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return;
    if (Notification.permission === "granted") { void subscribe(locale).catch(() => {}); return; } // ya aceptó: solo mantener el registro al día
    if (Notification.permission === "denied") return;
    if (localStorage.getItem(ASKED_KEY) === today()) return;
    // No tapa la primera impresión ni se encima con el popover del evento: si está abierto, espera a que se cierre.
    let id = 0;
    // Se anota al mostrarse: si la persona no toca nada, tampoco vuelve a salir hoy.
    const open = () => { if (Notification.permission !== "default") return; localStorage.setItem(ASKED_KEY, today()); setShow(true); };
    const reveal = () => {
      if (document.documentElement.dataset.popup === "open") { window.addEventListener("popup:closed", () => { id = window.setTimeout(open, 1500); }, { once: true }); return; }
      open();
    };
    id = window.setTimeout(reveal, 12000);
    return () => window.clearTimeout(id);
  }, [skip, locale]);

  const dismiss = () => setShow(false);
  const accept = async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setMsg(t.denied); window.setTimeout(() => setShow(false), 3500); return; }
      await subscribe(locale);
      setMsg(t.done);
    } catch { setMsg(""); }
    window.setTimeout(() => setShow(false), 2500);
  };

  if (!show || skip) return null;
  return (
    <div role="dialog" aria-label={t.title} className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-md rounded-3xl border border-border bg-white p-5 shadow-2xl sm:left-auto sm:right-5 sm:bottom-5">
      <button type="button" onClick={dismiss} aria-label={t.no} className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-sky text-brand-teal"><Bell className="h-5 w-5" aria-hidden /></span>
        <div className="pr-6">
          <p className="font-semibold text-primary">{msg || t.title}</p>
          {!msg && <p className="mt-1 text-sm text-muted-foreground">{t.body}</p>}
        </div>
      </div>
      {!msg && (
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => void accept()} className="h-11 flex-1 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">{t.yes}</button>
          <button type="button" onClick={dismiss} className="h-11 rounded-full px-5 text-sm font-medium text-muted-foreground hover:bg-muted">{t.no}</button>
        </div>
      )}
    </div>
  );
}
