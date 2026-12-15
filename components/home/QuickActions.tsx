import Link from "next/link";
import { Gift, HandHeart, Sparkles } from "lucide-react";
import { getServerLocale } from "@/lib/i18n/get-locale";

const copy = {
  es: { title: "¿Cómo podemos servirte?", items: [
    { href: "/contact-us?topic=new", icon: Sparkles, title: "Soy nuevo", text: "Cuéntanos que vienes" },
    { href: "/contact-us?topic=prayer", icon: HandHeart, title: "Pedir oración", text: "Oramos por ti" },
    { href: "/giving", icon: Gift, title: "Dar", text: "Diezmos y ofrendas" },
  ] },
  en: { title: "How can we serve you?", items: [
    { href: "/contact-us?topic=new", icon: Sparkles, title: "I'm new", text: "Let us know you're coming" },
    { href: "/contact-us?topic=prayer", icon: HandHeart, title: "Request prayer", text: "We pray for you" },
    { href: "/giving", icon: Gift, title: "Give", text: "Tithes and offerings" },
  ] },
} as const;

export async function QuickActions() {
  const locale = await getServerLocale();
  const c = copy[locale];
  return (
    <section className="border-b border-border bg-white" aria-labelledby="quick-title">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 md:px-8">
        <h2 id="quick-title" className="text-xl font-semibold tracking-tight">{c.title}</h2>
        <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">
          {c.items.map(({ href, icon: Icon, title, text }) => (
            <li key={href}>
              <Link href={href} className="group flex h-full flex-col gap-2 rounded-2xl border border-border bg-brand-sky/40 p-4 transition hover:-translate-y-0.5 hover:border-brand-teal hover:bg-white hover:shadow-md sm:p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-brand-teal shadow-sm transition group-hover:bg-brand-teal group-hover:text-white"><Icon className="h-5 w-5" aria-hidden /></span>
                <span className="text-base font-semibold leading-tight">{title}</span>
                <span className="text-xs leading-snug text-muted-foreground sm:text-sm">{text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
