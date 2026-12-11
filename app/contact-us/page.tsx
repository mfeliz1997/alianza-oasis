import { getMergedSite } from "@/lib/cms/merge-site";
import { ContactForm } from "@/app/contact-us/ContactForm";
import { getServerLocale } from "@/lib/i18n/get-locale";
import { getMessages } from "@/lib/i18n/messages";
import { siteContent } from "@/lib/site-content";

export async function generateMetadata() {
  const locale = await getServerLocale();
  return {
    title: locale === "en" ? "Contact" : "Contacto",
  };
}

export default async function ContactUsPage() {
  const site = await getMergedSite();
  const locale = await getServerLocale();
  const t = getMessages(locale);
  const c = t.contactPage;
  const { address } = siteContent;

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 md:px-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{c.title}</h1>
      <p className="mt-4 max-w-2xl text-muted-foreground">{c.intro}</p>

      <div className="mt-12 grid gap-12 lg:grid-cols-2">
        <ContactForm
          labels={{
            name: c.name,
            email: c.email,
            message: c.message,
            submit: c.submit,
            sending: locale === "en" ? "Sending…" : "Enviando…",
            ok: locale === "en" ? "Thank you! We received your message and will get back to you soon." : "¡Gracias! Recibimos tu mensaje y te responderemos pronto.",
            invalid: locale === "en" ? "Please check your name, email and message." : "Revisa tu nombre, correo y mensaje.",
            busy: locale === "en" ? "Too many messages right now. Please try again later." : "Hay muchos mensajes ahora. Inténtalo más tarde.",
            failed: locale === "en" ? "We couldn't send your message. Please try again or call us." : "No pudimos enviar tu mensaje. Inténtalo otra vez o llámanos.",
          }}
        />

        <div className="space-y-8">
          <div>
            <p className="text-sm text-muted-foreground">{c.address}</p>
            <address className="mt-1 not-italic font-medium leading-relaxed">
              {address.line1}
              <br />
              {address.city}, {address.state} {address.zip}
            </address>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{c.phone}</p>
            <a
              href={site.phoneHref}
              className="mt-1 block font-medium hover:text-brand-teal"
            >
              {site.phone}
            </a>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">{c.email}</p>
            <a
              href={`mailto:${site.email}`}
              className="mt-1 block font-medium hover:text-brand-teal"
            >
              {site.email}
            </a>
          </div>
          <div className="rounded-2xl border border-border bg-brand-sky/60 p-5 text-sm">
            <p className="font-medium">{c.directions}</p>
            <p className="mt-2 text-muted-foreground">{t.schedule.directionsTrain}</p>
            <p className="mt-2 text-muted-foreground">{t.visit.directionsParking}</p>
          </div>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${address.line1}, ${address.city}, ${address.state} ${address.zip}`)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-12 w-full items-center justify-center rounded-full border border-border bg-white px-6 text-sm font-medium text-primary transition hover:bg-brand-sky sm:w-auto"
          >
            {locale === "en" ? "Get directions" : "Cómo llegar"}
          </a>
          <div className="aspect-video overflow-hidden rounded-2xl border border-border bg-brand-sky">
            <iframe
              src={site.mapEmbedUrl.replace(/hl=[a-z]{2}/i, `hl=${locale}`)}
              title={c.directions}
              className="h-full w-full"
              loading="lazy"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
