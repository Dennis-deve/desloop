export const dynamic = 'force-dynamic';

/** Load balancers and Kubernetes probe this. It never touches the API, so a slow API cannot take the web servers out of rotation. */
export function GET() {
  return new Response('ok', { headers: { 'cache-control': 'no-store' } });
}
