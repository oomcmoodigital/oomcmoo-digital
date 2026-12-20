/**
 * Cloudflare Zero Trust Edge Worker for oOMCMOo Digital
 *
 * Deploy on your custom domain behind Cloudflare WAF + Access:
 *   1. Update ORIGIN_URL in wrangler.toml to your production origin URL.
 *   2. Enable Cloudflare Access on /security and /api/security/* (and optionally all routes).
 *   3. Enable Workers Logs / Logpush in the Cloudflare dashboard to archive every JSON event.
 */

export interface Env {
  ORIGIN_URL: string;
  REQUIRE_ACCESS_JWT_FOR_ADMIN?: string;
}

const BLOCKED_PROBE_PATTERNS = [
  /\/\.env/i,
  /\/\.git/i,
  /\/wp-admin/i,
  /\/wp-login/i,
  /\/phpmyadmin/i,
  /\.\.%2f/i,
  /\.\.\//,
  /\/etc\/passwd/i,
];

function logEdgeEvent(request: Request, type: string, severity: 'warning' | 'high' | 'critical', detail: string) {
  const cf = (request as Request & { cf?: { country?: string; asn?: number; colo?: string } }).cf;
  const event = {
    channel: 'cloudflare_edge_security',
    ts: new Date().toISOString(),
    type,
    severity,
    method: request.method,
    path: new URL(request.url).pathname,
    ip: request.headers.get('cf-connecting-ip') || 'unknown',
    cfRay: request.headers.get('cf-ray') || null,
    country: cf?.country || request.headers.get('cf-ipcountry') || null,
    asn: cf?.asn || null,
    colo: cf?.colo || null,
    detail,
  };
  console.warn(JSON.stringify(event));
}

function applyZeroTrustHeaders(headers: Headers) {
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  headers.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  headers.set(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://apis.google.com https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: https: blob:",
      "media-src 'self' https: blob:",
      "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://mega.nz https://*.firebaseapp.com https://accounts.google.com",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 1. Block known automated vulnerability probes & path traversal attempts
    if (BLOCKED_PROBE_PATTERNS.some((re) => re.test(url.pathname + url.search))) {
      logEdgeEvent(request, 'edge_probe_blocked', 'high', 'Blocked suspicious path or traversal pattern');
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 2. Allow only safe HTTP methods
    if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(request.method)) {
      logEdgeEvent(request, 'edge_method_blocked', 'warning', `Blocked unsupported method ${request.method}`);
      return new Response('Method Not Allowed', { status: 405 });
    }

    // 3. Enforce Cloudflare Access JWT on admin/security routes when enabled
    if (
      env.REQUIRE_ACCESS_JWT_FOR_ADMIN === 'true' &&
      (url.pathname.startsWith('/security') || url.pathname.startsWith('/api/security')) &&
      !request.headers.get('cf-access-jwt-assertion')
    ) {
      logEdgeEvent(request, 'edge_access_jwt_missing', 'critical', 'Admin route accessed without CF Access JWT');
      return new Response(JSON.stringify({ error: 'Zero Trust verification required' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 4. Proxy to origin preserving Cloudflare trace headers
    const originBase = new URL(env.ORIGIN_URL);
    const upstreamUrl = new URL(url.pathname + url.search, originBase);
    const upstreamReq = new Request(upstreamUrl.toString(), request);
    const upstreamRes = await fetch(upstreamReq);

    // 5. Attach hardened Zero Trust response headers
    const responseHeaders = new Headers(upstreamRes.headers);
    applyZeroTrustHeaders(responseHeaders);

    if (upstreamRes.status === 401 || upstreamRes.status === 403 || upstreamRes.status === 429) {
      logEdgeEvent(
        request,
        `origin_status_${upstreamRes.status}`,
        upstreamRes.status === 429 ? 'warning' : 'high',
        `Origin returned HTTP ${upstreamRes.status}`
      );
    }

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: responseHeaders,
    });
  },
};
