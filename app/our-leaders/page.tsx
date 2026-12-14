import { getLeaders } from "@/lib/sanity/fetch";
import { urlFor, getBlurDataURL } from "@/lib/sanity/image";
import { getServerLocale } from "@/lib/i18n/get-locale";
import { getMessages } from "@/lib/i18n/messages";
import { siteContent } from "@/lib/site-content";
import Image from "next/image";

export async function generateMetadata() {
  const locale = await getServerLocale();
  return { title: locale === "en" ? "Leadership" : "Liderazgo" };
}

const localPhotoByName = Object.fromEntries(
  siteContent.leaders.map((leader) => [leader.name, leader.photo])
);

export default async function OurLeadersPage() {
  const locale = await getServerLocale();
  const t = getMessages(locale).leadersPage;
  const cmsLeaders = await getLeaders();
  const localBioEn = Object.fromEntries(
    siteContent.leaders.map((leader) => [leader.name, leader.bioEn])
  );
  const leaders =
    cmsLeaders.length > 0
      ? cmsLeaders.map((l) => ({
          name: l.name,
          role: l.role,
          bio:
            (locale === "en" ? l.shortBioEn || localBioEn[l.name] : null) ||
            l.shortBio ||
            "",
          photo: l.photo,
          localPhoto: localPhotoByName[l.name] ?? null,
        }))
      : siteContent.leaders.map((l) => ({
          name: l.name,
          role: l.role,
          bio: locale === "en" ? l.bioEn : l.bio,
          photo: null as null,
          localPhoto: l.photo,
        }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 md:px-10">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {t.title}
      </h1>
      <p className="mt-4 max-w-2xl text-muted-foreground">{t.intro}</p>
      <ul className="mt-10 grid gap-6 sm:mt-12 sm:gap-8 md:grid-cols-2">
        {leaders.map((leader) => {
          const cmsSrc =
            leader.photo?.asset?._id
              ? urlFor(leader.photo).width(400).height(500).url()
              : null;
          const src = cmsSrc ?? leader.localPhoto;
          const blur =
            leader.photo?.asset?.metadata?.lqip ??
            (leader.photo?.asset?._id
              ? getBlurDataURL(leader.photo)
              : undefined);

          return (
            <li
              key={leader.name}
              className="flex flex-col overflow-hidden rounded-xl border border-border bg-card sm:flex-row"
            >
              {src && (
                <div className="relative aspect-[4/5] w-full shrink-0 bg-muted sm:w-44 md:w-52 lg:w-56">
                  <Image
                    src={src}
                    alt={leader.name}
                    fill
                    className="object-cover object-top"
                    sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, 240px"
                    placeholder={blur ? "blur" : "empty"}
                    blurDataURL={blur}
                  />
                </div>
              )}
              <div className="flex flex-1 flex-col justify-center p-6">
                <h2 className="text-xl font-semibold">{leader.name}</h2>
                <p className="text-sm font-medium text-primary">{leader.role}</p>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {leader.bio}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
