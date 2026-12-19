import { getServerLocale } from '@/lib/i18n/get-locale';

// Manifiesto de la app instalable de Entre Hermanos. El alcance es todo el sitio para que /fellowship (inglés) también quede dentro.
export async function GET() {
  const en = (await getServerLocale()) === 'en';
  const name = en ? 'Fellowship' : 'Entre Hermanos';
  const body = {
    id: '/entre-hermanos',
    name,
    short_name: name,
    description: en ? 'Services, volunteers and donations among the Alianza Oasis community.' : 'Servicios, voluntarios y donaciones entre la comunidad de Alianza Oasis.',
    start_url: '/entre-hermanos',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/images/admin-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/images/admin-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store' } });
}
