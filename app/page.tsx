import { LiveStreamHeroSection } from "@/components/live-stream/LiveStreamHeroSection";
import { EventsCarousel } from "@/components/events/EventsCarousel";
import { LatestStreamSection } from "@/components/home/LatestStreamSection";
import { ServiceScheduleSection } from "@/components/home/ServiceScheduleSection";
import { ServiciosSection } from "@/components/home/ServiciosSection";
import { VisitSection } from "@/components/home/VisitSection";
import { getLatestStream } from "@/lib/latest-stream";

export default async function HomePage() {
  const latest = await getLatestStream();
  return (
    <>
      <LiveStreamHeroSection />
      {/* Sección "¿Cómo podemos servirte?" desactivada por ahora: <QuickActions /> (components/home/QuickActions.tsx) */}
      <ServiceScheduleSection />
      {latest && <LatestStreamSection videoId={latest.videoId} title={latest.title} />}
      <ServiciosSection />
      <EventsCarousel />
      <VisitSection />
    </>
  );
}
