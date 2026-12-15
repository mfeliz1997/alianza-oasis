export const dynamic = 'force-dynamic';

// Identifica la versión desplegada. La app instalada lo consulta para avisar cuando hay una nueva.
export function GET() {
  return Response.json({ id: process.env.NEXT_PUBLIC_BUILD_ID || 'dev' }, { headers: { 'Cache-Control': 'no-store' } });
}
