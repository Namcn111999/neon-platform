// Liveness probe for the web container (Docker / load balancer).
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({ status: 'ok' });
}
