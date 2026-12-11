import Link from "next/link";
import { getMergedSite } from "@/lib/cms/merge-site";
import { getServerLocale } from "@/lib/i18n/get-locale";
import { getMessages } from "@/lib/i18n/messages";
import { MapPin, Phone } from "lucide-react";

export async function VisitSection() {
  const site = await getMergedSite();
  const locale = await getServerLocale();
  const t = getMessages(locale);

  return (
    <section className="border-t border-border bg-brand-sky">
      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-14 sm:gap-12 sm:px-6 sm:py-20 md:grid-cols-2 md:px-8 md:py-24">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-brand-teal">
            {t.visit.eyebrow}
          </p>
          <h2 className="mt-3 text-2xl font-semibold tracking-tight">
            {t.visit.title}
          </h2>
          <ul className="mt-8 space-y-5 text-sm">
            <li className="flex gap-3 text-muted-foreground">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-gold" />
              {t.schedule.shortAddress}
            </li>
            <li className="flex gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand-gold" />
              <a href={site.phoneHref} className="font-medium hover:text-brand-teal">
                {site.phone}
              </a>
            </li>
          </ul>
          <p className="mt-6 text-sm text-muted-foreground">
            {t.visit.directionsParking}
          </p>
          <div className="mt-8 flex flex-wrap gap-4 text-sm font-medium">
            <a
              href="https://www.google.com/maps/dir/?api=1&destination=141+Audubon+Ave,+New+York,+NY+10032"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center rounded-full bg-primary px-5 text-primary-foreground transition hover:bg-primary/90"
            >
              {locale === "en" ? "Get directions" : "Cómo llegar"}
            </a>
            <Link href="/contact-us" className="inline-flex h-11 items-center text-brand-teal hover:underline">
              {t.visit.contact} →
            </Link>
            <a
              href={site.instagram}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground hover:text-foreground"
            >
              {site.instagramHandle}
            </a>
          </div>
        </div>
        <div className="aspect-[4/3] overflow-hidden rounded-2xl border border-border bg-white shadow-sm md:aspect-video">
          <iframe
            src={site.mapEmbedUrl.replace(/hl=[a-z]{2}/i, `hl=${locale}`)}
            title={locale === "en" ? "Oasis Alliance Church map" : "Mapa Iglesia Alianza Oasis"}
            className="h-full w-full"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
      </div>
    </section>
  );
}
