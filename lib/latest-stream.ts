import { siteContent } from "@/lib/site-content";

export type LatestStream = { videoId: string; title: string | null };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

/**
 * Último envivo del canal de YouTube, sin API key: lee la pestaña pública
 * "Transmisiones" y toma el primer video. Se guarda en caché 30 min.
 * Si YouTube cambia su página o falla, devuelve null y la sección se oculta.
 */
export async function getLatestStream(): Promise<LatestStream | null> {
  const handle = process.env.YOUTUBE_CHANNEL_HANDLE ?? siteContent.youtube.channelHandle;
  try {
    const res = await fetch(`https://www.youtube.com/@${handle}/streams`, {
      headers: { "User-Agent": UA, "Accept-Language": "es" },
      next: { revalidate: 1800 },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const videoId = html.match(/"videoId":"([A-Za-z0-9_-]{11})"/)?.[1];
    if (!videoId) return null;

    let title: string | null = null;
    try {
      const o = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
        { next: { revalidate: 1800 } },
      );
      if (o.ok) title = ((await o.json()) as { title?: string }).title ?? null;
    } catch {}
    return { videoId, title };
  } catch {
    return null;
  }
}
