import type { Metadata } from "next";
import { Cormorant_Garamond, Geist } from "next/font/google";
import { AppLoader } from "@/components/loading/AppLoader";
import { EventPopup } from "@/components/events/EventPopup";
import { NotificationPrompt } from "@/components/notifications/NotificationPrompt";
import { RouteProgress } from "@/components/loading/RouteProgress";
import { BrandStyles } from "@/components/providers/BrandStyles";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import { SiteHeaderShell } from "@/components/layout/SiteHeaderShell";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { getServerLocale } from "@/lib/i18n/get-locale";
import { siteContent } from "@/lib/site-content";
import "./globals.css";

const logoFont = Cormorant_Garamond({
  variable: "--font-logo",
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.alianzaoasis.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: `${siteContent.name} | ${siteContent.nameEn}`,
    template: `%s · Alianza Oasis`,
  },
  description: `${siteContent.tagline} / ${siteContent.taglineEn}`,
  openGraph: {
    type: "website",
    locale: "es_US",
    alternateLocale: ["en_US"],
    siteName: siteContent.name,
    title: `${siteContent.name} | ${siteContent.nameEn}`,
    description: siteContent.tagline,
    images: [
      {
        url: "/images/og-logo.png",
        width: 1200,
        height: 630,
        alt: `${siteContent.name} | ${siteContent.nameEn}`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteContent.name} | ${siteContent.nameEn}`,
    description: siteContent.tagline,
    images: ["/images/og-logo.png"],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getServerLocale();

  return (
    <html lang={locale} className="scroll-smooth" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${logoFont.variable} min-h-screen font-sans`}>
        <LocaleProvider initialLocale={locale}>
          <BrandStyles />
          <AppLoader />
          <RouteProgress />
          <EventPopup />
          <NotificationPrompt />
          <LiveRefresh />
          <SiteHeaderShell />
          <main>{children}</main>
          <SiteFooter />
        </LocaleProvider>
      </body>
    </html>
  );
}
