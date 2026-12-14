import type { Metadata } from "next";
import { supabase } from "@/lib/entre-hermanos/supabase";
import { getServerLocale } from "@/lib/i18n/get-locale";
import { inLanguage, localizePost, type PublicPost } from "@/lib/posts";

// Vista previa al compartir el enlace (WhatsApp, Facebook…): título y foto de portada del evento.
// Se consulta sin sesión, así que lo que es "solo miembros" nunca sale aquí.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (!supabase) return {};
  const { data } = await supabase.rpc("eh_get_post", { p_slug: slug });
  const raw = (data as PublicPost[] | null)?.[0];
  if (!raw) return {};
  const locale = await getServerLocale();
  if (!inLanguage(raw, locale)) return {};
  const post = localizePost(raw, locale);
  const description = post.description.slice(0, 200);
  const images = post.photos[0] ? [{ url: post.photos[0], alt: post.title }] : undefined;
  return {
    title: post.title,
    description,
    openGraph: { title: post.title, description, images, url: `/eventos/${slug}`, type: "article" },
    twitter: { card: images ? "summary_large_image" : "summary", title: post.title, description, images },
  };
}

export default function PostLayout({ children }: { children: React.ReactNode }) {
  return children;
}
