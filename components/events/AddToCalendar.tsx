"use client";

import { useRef } from "react";
import { CalendarPlus, ChevronDown } from "lucide-react";

type Props = {
  title: string;
  /** Inicio en formato ISO. */
  start: string;
  /** Fin en formato ISO (opcional). Sin fin dura 2 horas. */
  end?: string | null;
  /** Evento sin hora: ocupa todo el día. */
  allDay?: boolean;
  location?: string | null;
  description?: string | null;
  url?: string;
  locale: "es" | "en";
  className?: string;
};

const TZ = "America/New_York";
const text = {
  es: { add: "Agregar al calendario", google: "Google Calendar", apple: "iPhone, Outlook y otros (.ics)" },
  en: { add: "Add to calendar", google: "Google Calendar", apple: "iPhone, Outlook and others (.ics)" },
} as const;

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** AAAAMMDD del día en la zona de la iglesia. */
const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d).replace(/-/g, "");
const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, (m) => `\\${m}`);

function range(start: string, end: string | null | undefined, allDay?: boolean) {
  const s = new Date(start);
  if (allDay) { const next = new Date(s.getTime() + 36 * 3600000); return { dates: `${day(s)}/${day(next)}`, ics: [`DTSTART;VALUE=DATE:${day(s)}`, `DTEND;VALUE=DATE:${day(next)}`] }; }
  const e = end ? new Date(end) : new Date(s.getTime() + 2 * 3600000);
  return { dates: `${utc(s)}/${utc(e)}`, ics: [`DTSTART:${utc(s)}`, `DTEND:${utc(e)}`] };
}

/** Agrega un evento al calendario de la persona: enlace a Google o archivo .ics para iPhone y Outlook. */
export function AddToCalendar({ title, start, end, allDay, location, description, url, locale, className = "" }: Props) {
  const t = text[locale];
  const menu = useRef<HTMLDetailsElement>(null);
  const body = [description?.trim().slice(0, 1500), url].filter(Boolean).join("\n\n");

  const google = () => {
    const { dates } = range(start, end, allDay);
    const q = new URLSearchParams({ action: "TEMPLATE", text: title, dates, details: body, location: location ?? "", ctz: TZ });
    return `https://calendar.google.com/calendar/render?${q.toString()}`;
  };
  const download = () => {
    const { ics } = range(start, end, allDay);
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Alianza Oasis//Events//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      `UID:${crypto.randomUUID()}@alianzaoasis.com`, `DTSTAMP:${utc(new Date())}`, ...ics, `SUMMARY:${esc(title)}`,
      ...(location ? [`LOCATION:${esc(location)}`] : []), ...(body ? [`DESCRIPTION:${esc(body)}`] : []), ...(url ? [`URL:${url}`] : []),
      "END:VEVENT", "END:VCALENDAR"];
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href; a.download = `${title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40) || "evento"}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
    if (menu.current) menu.current.open = false;
  };

  return (
    <details ref={menu} className={`relative inline-block ${className}`}>
      <summary className="inline-flex h-12 cursor-pointer list-none items-center gap-2 rounded-full border border-brand-teal bg-white px-5 text-sm font-semibold text-brand-teal transition hover:bg-brand-teal hover:text-white [&::-webkit-details-marker]:hidden">
        <CalendarPlus className="h-4 w-4" aria-hidden />{t.add}<ChevronDown className="h-4 w-4" aria-hidden />
      </summary>
      <div className="absolute left-0 z-20 mt-2 w-72 max-w-[85vw] overflow-hidden rounded-2xl border border-border bg-white shadow-lg">
        <a href={google()} target="_blank" rel="noreferrer" onClick={() => { if (menu.current) menu.current.open = false; }} className="block px-4 py-3 text-sm font-medium hover:bg-brand-sky">{t.google}</a>
        <button type="button" onClick={download} className="block w-full border-t border-border px-4 py-3 text-left text-sm font-medium hover:bg-brand-sky">{t.apple}</button>
      </div>
    </details>
  );
}
