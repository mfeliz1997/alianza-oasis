import { getUpcomingEvents } from "@/lib/sanity/fetch";
import { urlFor } from "@/lib/sanity/image";
import { getServerLocale } from "@/lib/i18n/get-locale";
import { getMessages } from "@/lib/i18n/messages";
import { UpcomingFeed } from "./UpcomingFeed";

/** Próximos eventos: los del CMS más los eventos y anuncios de /admin. */
export async function EventsCarousel() {
  const events = await getUpcomingEvents();
  const t = getMessages(await getServerLocale());

  return (
    <UpcomingFeed
      cms={events.map((e) => ({
        id: e._id,
        title: e.title,
        startDate: e.startDate,
        imageUrl: e.image?.asset?._id ? urlFor(e.image).width(640).height(480).url() : null,
        imageAlt: e.image?.alt ?? e.title,
      }))}
      eyebrow={t.events.eyebrow}
      title={t.events.title}
      viewAll={t.events.viewAll}
      empty={t.events.empty}
    />
  );
}
