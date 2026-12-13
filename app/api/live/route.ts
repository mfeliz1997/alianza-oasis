import { NextResponse } from "next/server";
import { getNextLiveStream, getSiteSettings } from "@/lib/sanity/fetch";
import { resolveLiveStreamHeroState } from "@/lib/youtube";

export const dynamic = "force-dynamic";

/** Lo consulta el inicio cada minuto para mostrar el envivo sin recargar. */
export async function GET() {
  const [scheduled, settings] = await Promise.all([getNextLiveStream(), getSiteSettings()]);
  const state = await resolveLiveStreamHeroState(scheduled, settings);
  return NextResponse.json({ videoId: state.mode === "live" ? state.videoId : null });
}
