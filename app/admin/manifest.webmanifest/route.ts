import { getServerLocale } from '@/lib/i18n/get-locale';

// El nombre de la app instalada sigue el idioma: Entre Hermanos (español) o Fellowship (inglés).
export async function GET() {
  const en = (await getServerLocale()) === 'en';
  const body = {
    id: '/admin',
    name: en ? 'Fellowship · Admin' : 'Entre Hermanos · Admin',
    short_name: en ? 'Fellowship Admin' : 'Entre Hermanos',
    description: en ? 'Administration of Alianza Oasis Fellowship.' : 'Administración de Entre Hermanos de Alianza Oasis.',
    start_url: '/admin',
    scope: '/admin',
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
