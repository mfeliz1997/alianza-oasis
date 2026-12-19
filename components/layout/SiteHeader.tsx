"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Globe, Menu, X } from "lucide-react";
import { ChurchLogo } from "@/components/brand/ChurchLogo";
import { cn } from "@/lib/utils";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { Locale } from "@/lib/i18n/locale";

export type SiteHeaderProps = {
  logoUrl: string;
  logoAlt: string;
  youtubeUrl: string;
  showLiveButton: boolean;
};

function LanguageToggle() {
  const { locale, setLocale, messages } = useLocale();

  const options: { id: Locale; short: string; full: string }[] = [
    { id: "es", short: "ES", full: "Español" },
    { id: "en", short: "EN", full: "English" },
  ];

  return (
    <div
      className="flex items-center gap-1 rounded-full border border-border bg-white p-1 text-sm font-semibold shadow-sm"
      role="group"
      aria-label={messages.nav.language}
    >
      <Globe className="ml-1.5 h-4 w-4 text-brand-teal" aria-hidden />
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => setLocale(opt.id)}
          aria-pressed={locale === opt.id}
          aria-label={opt.full}
          className={cn(
            "min-h-9 rounded-full px-3 py-1 transition-colors",
            locale === opt.id
              ? "bg-brand-teal text-white"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          <span className="sm:hidden">{opt.short}</span>
          <span className="hidden sm:inline">{opt.full}</span>
        </button>
      ))}
    </div>
  );
}

/** ¿Este teléfono ya entró a Entre Hermanos? Solo mira si hay una sesión guardada; el acceso real lo valida el servidor. */
const hasSavedAccess = () => {
  try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; }
};
const LAUNCHED_KEY = "eh-launched";

export function SiteHeader({
  logoUrl,
  logoAlt,
  youtubeUrl,
  showLiveButton,
}: SiteHeaderProps) {
  const [open, setOpen] = useState(false);
  const { messages, locale } = useLocale();
  const t = messages.nav;
  const path = usePathname();
  const router = useRouter();
  const [access, setAccess] = useState(false);
  const fellowshipHref = locale === "en" ? "/fellowship" : "/entre-hermanos";

  useEffect(() => {
    const saved = hasSavedAccess();
    setAccess(saved);
    // App instalada: al abrirla con el acceso guardado, entra directo a Entre Hermanos (una vez por apertura).
    // Después puede ir al inicio desde el menú sin que lo devuelvan.
    if (!saved || path !== "/" || !window.matchMedia("(display-mode: standalone)").matches) return;
    try {
      if (sessionStorage.getItem(LAUNCHED_KEY)) return;
      sessionStorage.setItem(LAUNCHED_KEY, "1");
    } catch { return; }
    router.replace(fellowshipHref);
  }, [path, router, fellowshipHref]);

  const nav = [
    { href: "/", label: t.home },
    { href: "/our-leaders", label: t.leaders },
    { href: "/our-ministries", label: t.ministries },
    { href: "/giving", label: t.giving },
    { href: "/about-us", label: t.about },
    { href: "/events", label: t.events },
    { href: "/contact-us", label: t.contact },
    // Solo se ve si este teléfono ya entró a Entre Hermanos.
    ...(access ? [{ href: fellowshipHref, label: t.fellowship }] : []),
  ];

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-white/95 backdrop-blur-md supports-[backdrop-filter]:bg-white/90">
      <div className="accent-bar h-0.5 w-full" />
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:h-[4.25rem] sm:gap-4 sm:px-6 md:px-8">
        <Link href="/" className="shrink-0" onClick={() => setOpen(false)}>
          <ChurchLogo
            alt={logoAlt}
            src={logoUrl}
            size="header"
            priority
          />
        </Link>

        <nav className="hidden items-center gap-7 lg:flex">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-[13px] font-medium text-muted-foreground transition-colors hover:text-brand-teal"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <LanguageToggle />
          {showLiveButton && (
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-full border border-brand-gold bg-brand-warm px-4 py-2 text-xs font-medium text-foreground transition hover:opacity-90 sm:inline-flex"
            >
              <span className="relative mr-1.5 inline-flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-600" />
              </span>
              {t.live}
            </a>
          )}
          <button
            type="button"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-border lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? t.closeMenu : t.openMenu}
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div
        id="mobile-nav"
        className={cn(
          "border-t border-border bg-white lg:hidden",
          open ? "block" : "hidden"
        )}
      >
        <nav className="mx-auto flex max-w-5xl flex-col px-4 py-2 sm:px-6 sm:py-4">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="border-b border-border/60 py-3.5 text-[15px] font-medium last:border-0 active:bg-muted/60"
            >
              {item.label}
            </Link>
          ))}
          {showLiveButton && (
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-2 py-3 text-[15px] font-medium text-brand-teal"
              onClick={() => setOpen(false)}
            >
              {t.live}
            </a>
          )}
        </nav>
      </div>
    </header>
  );
}
