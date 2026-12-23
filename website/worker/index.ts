/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Bind resources to your worker in `wrangler.toml`. After adding bindings, a type definition for the
 * `Env` object can be regenerated with `npm run cf-typegen`.
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

// The public demo app (demo/ in this package), deployed to the teenybase.work zone.
const DEMO_BACKEND = 'https://demo.teenybase.work';

export default {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);

    // Redirect to teenybase.com if not already there (or localhost for dev)
    if (url.hostname !== 'teenybase.com' && url.hostname !== 'www.teenybase.com' && !url.hostname.startsWith('localhost')) {
      url.protocol = 'https:';
      url.hostname = 'teenybase.com';
      return Response.redirect(url.toString(), 301);
    }

    // Redirect www → apex
    if (url.hostname === 'www.teenybase.com') {
      url.hostname = 'teenybase.com';
      return Response.redirect(url.toString(), 301);
    }

    // Proxy /api/v1/* to the demo backend for the admin panel iframe
    if (url.pathname.startsWith('/api/v1/')) {
      const target = new URL(url.pathname + url.search, DEMO_BACKEND);
      const proxyReq = new Request(target.toString(), {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: 'manual',
      });
      const res = await fetch(proxyReq);
      // Rewrite Location header for redirects to stay on same origin
      const location = res.headers.get('Location');
      if (location && res.status >= 300 && res.status < 400) {
        const headers = new Headers(res.headers);
        const locUrl = new URL(location, DEMO_BACKEND);
        headers.set('Location', locUrl.pathname + locUrl.search);
        return new Response(res.body, { status: res.status, headers });
      }
      return res;
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
