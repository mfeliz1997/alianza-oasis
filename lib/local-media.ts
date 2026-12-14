/** Rutas estáticas servidas desde /public (copiadas desde /assets). */
export const localMedia = {
  /** Video del inicio, sin sonido (~1.4 MB cada uno): horizontal y vertical para celular. */
  heroVideo: "/media/hero-pc.mp4",
  heroPoster: "/images/hero-pc.jpg",
  heroVideoPortrait: "/media/hero-movil.mp4",
  heroPosterPortrait: "/images/hero-movil.jpg",
  services: {
    sundaySpanish: "/images/services/servicio-domingo-945-b.jpg",
    sundayEnglish: "/images/services/servicio-domingo-1200-b.jpg",
    friday: "/images/services/servicio-viernes-b.jpg",
  },
  community: [
    "/images/community/worship-1.jpg",
    "/images/community/worship-2.jpg",
    "/images/community/worship-3.jpg",
  ],
  logo: "/images/logo-oasis.png",
  leaders: {
    danielVilla: "/images/leaders/pastorvilla.avif",
    edwardDeLosSantos: "/images/leaders/eduardelossantos.avif",
  },
  ministries: {
    adoracion: [
      "/images/ministries/adoracion/1.avif",
      "/images/ministries/adoracion/2.avif",
      "/images/ministries/adoracion/3.avif",
      "/images/ministries/adoracion/4.avif",
      "/images/ministries/adoracion/5.avif",
    ],
    oasisYouth: [
      "/images/ministries/oasis-youth/1.avif",
      "/images/ministries/oasis-youth/2.avif",
      "/images/ministries/oasis-youth/3.avif",
      "/images/ministries/oasis-youth/4.avif",
      "/images/ministries/oasis-youth/5.avif",
      "/images/ministries/oasis-youth/6.avif",
      "/images/ministries/oasis-youth/7.avif",
      "/images/ministries/oasis-youth/8.avif",
      "/images/ministries/oasis-youth/9.avif",
      "/images/ministries/oasis-youth/10.avif",
      "/images/ministries/oasis-youth/11.avif",
      "/images/ministries/oasis-youth/12.avif",
      "/images/ministries/oasis-youth/13.avif",
      "/images/ministries/oasis-youth/14.avif",
      "/images/ministries/oasis-youth/15.avif",
    ],
    danza: ["/images/ministries/danza/1.avif"],
    fogata: ["/images/ministries/fogata/1.avif"],
  },
} as const;
