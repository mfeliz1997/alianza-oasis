// Detecta el envivo leyendo la página pública /live del canal: no necesita API key ni gasta cuota.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";
const TTL_MS = 45_000;

export type PageLive = { videoId: string; title: string | null } | null;

/** Solo es envivo si /live apunta a un video y ese video está transmitiendo ahora (no programado). */
export function parseLivePage(html: string): PageLive {
  const videoId = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1];
  if (!videoId || !/"isLiveNow":true/.test(html)) return null;
  const title = html.match(/<meta name="title" content="([^"]*)"/)?.[1] ?? null;
  return { videoId, title: title && title.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&") };
}

let cache: { at: number; result: Promise<PageLive> } | null = null;

export function getPageLive(handle: string): Promise<PageLive> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.result;
  const result = fetch(`https://www.youtube.com/@${handle}/live`, {
    headers: { "User-Agent": UA, "Accept-Language": "es" },
    cache: "no-store", // la página pesa demasiado para la caché de Next; se guarda en memoria
    signal: AbortSignal.timeout(4000),
  })
    .then(async (res) => (res.ok ? parseLivePage(await res.text()) : null))
    .catch(() => null);
  cache = { at: Date.now(), result };
  return result;
}
