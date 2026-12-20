import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = 'oomcmoo@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId: string;
};
const FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const CF_ACCESS_TEAM_DOMAIN = (process.env.CF_ACCESS_TEAM_DOMAIN || '').trim();
const CF_ACCESS_AUD = (process.env.CF_ACCESS_AUD || '').trim();
const CF_ACCESS_ENABLED = Boolean(CF_ACCESS_TEAM_DOMAIN && CF_ACCESS_AUD);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapGeminiProxyError(
  err: unknown,
  fallbackMessage: string
): { status: number; message: string; isKeyConfigError: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('permission_denied')) {
    return {
      status: 503,
      message: 'The Gemini API key is missing or invalid. Please check or select a valid API key in Settings > Secrets.',
      isKeyConfigError: true,
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('"code":429')) {
    return {
      status: 429,
      message: 'AI quota limit reached. Select a billing-enabled API key in Settings > Secrets to continue.',
      isKeyConfigError: true,
    };
  }
  return {
    status: 502,
    message: fallbackMessage,
    isKeyConfigError: false,
  };
}

// ============================================================================
// Structured Security Audit Ring Buffer (Cloud Run + Cloudflare Logpush ready)
// ============================================================================
type SecuritySeverity = 'info' | 'warning' | 'high' | 'critical';

interface SecurityEvent {
  id: string;
  ts: string;
  type: string;
  severity: SecuritySeverity;
  path: string;
  method: string;
  ip: string;
  cfRay: string | null;
  cfCountry: string | null;
  uid: string | null;
  detail: string;
}

const MAX_SECURITY_EVENTS = 250;
const securityEvents: SecurityEvent[] = [];

function getClientIp(req: Request): string {
  const cfIp = req.header('cf-connecting-ip');
  if (cfIp) return cfIp.slice(0, 64);
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function recordSecurityEvent(
  req: Request,
  type: string,
  severity: SecuritySeverity,
  detail: string,
  uid: string | null = null
): void {
  const event: SecurityEvent = {
    id: crypto.randomUUID(),
    ts: new Date().toISOString(),
    type: type.slice(0, 64),
    severity,
    path: req.path.slice(0, 160),
    method: req.method.slice(0, 12),
    ip: getClientIp(req),
    cfRay: req.header('cf-ray')?.slice(0, 64) || null,
    cfCountry: req.header('cf-ipcountry')?.slice(0, 8) || null,
    uid: uid ? uid.slice(0, 128) : null,
    detail: detail.slice(0, 300),
  };

  securityEvents.unshift(event);
  if (securityEvents.length > MAX_SECURITY_EVENTS) {
    securityEvents.length = MAX_SECURITY_EVENTS;
  }

  // Structured single-line JSON log compatible with Cloud Logging & Cloudflare Logpush
  const logPayload = { channel: 'security_audit', ...event };
  if (severity === 'critical' || severity === 'high') {
    console.warn(JSON.stringify(logPayload));
  } else {
    console.log(JSON.stringify(logPayload));
  }
}

// ============================================================================
// In-Memory Sliding Window Rate Limiter (with periodic cleanup)
// ============================================================================
interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      rateBuckets.delete(key);
    }
  }
}, 60_000).unref();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxRequests) {
    return false;
  }
  existing.count += 1;
  return true;
}

// ============================================================================
// Cryptographic JWT Verification (Firebase ID Token + optional CF Access JWT)
// ============================================================================
interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

let googleCertCache: CachedCerts = { certs: {}, expiresAt: 0 };

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < googleCertCache.expiresAt && Object.keys(googleCertCache.certs).length > 0) {
    return googleCertCache.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Google public certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 3600) : 1800;
  googleCertCache = { certs, expiresAt: now + ttlSec * 1000 };
  return certs;
}

function base64UrlDecode(input: string): Buffer {
  const pad = '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm or missing key ID');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(certPem, base64UrlDecode(sigB64));
  if (!signatureOk) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Invalid token issuer');
  }
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Invalid token audience');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issued-at time');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
    emailVerified: payload.email_verified === true,
  };
}

interface CfJwk {
  kid?: string;
  kty?: string;
  n?: string;
  e?: string;
}

let cfJwksCache: { keys: CfJwk[]; expiresAt: number } = { keys: [], expiresAt: 0 };

async function getCloudflareAccessJwks(): Promise<CfJwk[]> {
  const now = Date.now();
  if (now < cfJwksCache.expiresAt && cfJwksCache.keys.length > 0) {
    return cfJwksCache.keys;
  }
  const cleanDomain = CF_ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const resp = await fetch(`https://${cleanDomain}/cdn-cgi/access/certs`);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Cloudflare Access JWKS (${resp.status})`);
  }
  const body = (await resp.json()) as { keys?: CfJwk[] };
  const keys = Array.isArray(body.keys) ? body.keys : [];
  cfJwksCache = { keys, expiresAt: now + 30 * 60 * 1000 };
  return keys;
}

async function verifyCloudflareAccessJwt(jwt: string): Promise<void> {
  const parts = jwt.split('.');
  if (parts.length !== 3) throw new Error('Malformed CF Access JWT');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Invalid CF Access JWT header');

  const keys = await getCloudflareAccessJwks();
  const jwk = keys.find((k) => k.kid === header.kid && k.kty === 'RSA' && k.n && k.e);
  if (!jwk) throw new Error('Unknown CF Access signing key');

  const keyObject = crypto.createPublicKey({
    key: { kty: 'RSA', n: jwk.n!, e: jwk.e! },
    format: 'jwk',
  });
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(keyObject, base64UrlDecode(sigB64))) {
    throw new Error('Invalid CF Access JWT signature');
  }

  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string | string[];
    exp?: number;
    iss?: string;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  const cleanDomain = CF_ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const expectedIss = `https://${cleanDomain}`;
  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.iss !== expectedIss || !audList.includes(CF_ACCESS_AUD)) {
    throw new Error('CF Access JWT issuer/audience mismatch');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('CF Access JWT expired');
  }
}

// ============================================================================
// Express App Setup
// ============================================================================
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Hardened Security Headers (compatible with iframe previews & Google Sign-In popup)
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (req.secure || req.header('x-forwarded-proto') === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Zero Trust Cloudflare Access gate on /api/* when CF_ACCESS_* env vars are configured
app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
  if (!CF_ACCESS_ENABLED) return next();
  const cfJwt = req.header('cf-access-jwt-assertion');
  if (!cfJwt) {
    recordSecurityEvent(req, 'cf_access_missing_jwt', 'high', 'Blocked API request without Cloudflare Access JWT');
    res.status(403).json({ error: 'Zero Trust edge verification required.' });
    return;
  }
  try {
    await verifyCloudflareAccessJwt(cfJwt);
    next();
  } catch (err) {
    recordSecurityEvent(
      req,
      'cf_access_invalid_jwt',
      'critical',
      err instanceof Error ? err.message : 'Invalid CF Access JWT'
    );
    res.status(403).json({ error: 'Invalid Zero Trust assertion.' });
  }
});

// Global API Rate Limit & JSON size cap
app.use('/api', express.json({ limit: '64kb' }));
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`global:${ip}`, 60, 60_000)) {
    recordSecurityEvent(req, 'rate_limit_global', 'warning', 'Global API rate limit exceeded');
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
    return;
  }
  next();
});

// Same-Origin CSRF check for state-changing API routes
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = req.header('origin');
  const expectedHost = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim();
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== expectedHost) {
        recordSecurityEvent(
          req,
          'csrf_origin_mismatch',
          'high',
          `Blocked cross-origin ${req.method} from ${originHost} (expected ${expectedHost})`
        );
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
    } catch {
      recordSecurityEvent(req, 'csrf_invalid_origin', 'high', 'Blocked malformed Origin header');
      res.status(403).json({ error: 'Invalid Origin header.' });
      return;
    }
  }
  next();
});

// Middleware: Require Verified Firebase User
interface AuthedRequest extends Request {
  authUser?: VerifiedFirebaseUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.header('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    recordSecurityEvent(req, 'missing_auth_token', 'warning', 'API call without Bearer token');
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 4096) {
    recordSecurityEvent(req, 'invalid_auth_token', 'high', 'Malformed Bearer token length');
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified) {
      recordSecurityEvent(req, 'unverified_email_blocked', 'warning', 'Blocked unverified email', user.uid);
      res.status(403).json({ error: 'Verified email required.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    recordSecurityEvent(
      req,
      'invalid_auth_token',
      'high',
      err instanceof Error ? err.message : 'Token verification failed'
    );
    res.status(401).json({ error: 'Authentication token rejected.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const u = req.authUser;
  if (!u || !u.emailVerified || u.email?.toLowerCase() !== ADMIN_EMAIL) {
    recordSecurityEvent(
      req,
      'admin_access_denied',
      'high',
      'Non-admin attempted to access security audit endpoint',
      u?.uid || null
    );
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    cloudflareZeroTrustConfigured: CF_ACCESS_ENABLED,
  });
});

// Authenticated AI Chat Proxy (keeps GEMINI_API_KEY strictly server-side)
app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  const ip = getClientIp(req);
  if (!checkRateLimit(`ai_chat_uid:${uid}`, 15, 60_000) || !checkRateLimit(`ai_chat_ip:${ip}`, 25, 60_000)) {
    recordSecurityEvent(req, 'rate_limit_ai_chat', 'warning', 'AI chat rate limit exceeded', uid);
    res.status(429).json({ error: 'AI chat rate limit exceeded. Try again shortly.' });
    return;
  }
  const ai = getAiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI service is not configured yet. Please check your API key in Settings > Secrets.',
    });
    return;
  }

  const rawMessages = req.body?.messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0 || rawMessages.length > 15) {
    res.status(400).json({ error: 'Messages must be an array of 1 to 15 items.' });
    return;
  }

  const sanitizedMessages: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const m of rawMessages) {
    if (!m || typeof m !== 'object') {
      res.status(400).json({ error: 'Invalid message format.' });
      return;
    }
    const role = m.role === 'user' ? 'user' : m.role === 'model' ? 'model' : null;
    if (!role || typeof m.content !== 'string') {
      res.status(400).json({ error: 'Invalid message role or content.' });
      return;
    }
    const text = m.content.trim();
    if (!text || text.length > 2000) {
      res.status(400).json({ error: 'Each message must be 1 to 2000 characters.' });
      return;
    }
    sanitizedMessages.push({ role, parts: [{ text }] });
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: sanitizedMessages,
      config: {
        systemInstruction:
          'You are a helpful social assistant for oOMCMOo Digital. Help users with group conversations, ideas, and friendly discussion. Never ask for passwords, private keys, seed phrases, or API keys. Keep responses brief and friendly.',
      },
    });
    res.json({ text: response.text || '' });
  } catch (err) {
    const mapped = mapGeminiProxyError(err, 'AI assistant request failed.');
    if (mapped.isKeyConfigError) {
      console.warn(`AI chat proxy config notice (${mapped.status}): ${mapped.message}`);
    } else {
      console.error('AI chat proxy error:', err instanceof Error ? err.message : err);
    }
    res.status(mapped.status).json({ error: mapped.message });
  }
});

// Client-reported policy/security violation logging (strictly bounded & rate-limited)
const ALLOWED_CLIENT_EVENT_TYPES = new Set([
  'blocked_unsafe_url',
  'invalid_invite_attempt',
  'wallet_signature_rejected',
  'oversized_upload_blocked',
  'prohibited_listing_blocked',
  'listing_reported',
]);

app.post('/api/security/client-event', requireAuth, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  if (!checkRateLimit(`sec_client:${uid}`, 10, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded.' });
    return;
  }
  const type = typeof req.body?.type === 'string' ? req.body.type : '';
  const detail = typeof req.body?.detail === 'string' ? req.body.detail : '';
  if (!ALLOWED_CLIENT_EVENT_TYPES.has(type) || detail.length > 240) {
    res.status(400).json({ error: 'Invalid event payload.' });
    return;
  }
  recordSecurityEvent(req, `client:${type}`, 'info', detail, uid);
  res.json({ recorded: true });
});

// Admin-only Security Audit Endpoint
app.get('/api/security/events', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const severityCounts = securityEvents.reduce(
    (acc, ev) => {
      acc[ev.severity] = (acc[ev.severity] || 0) + 1;
      return acc;
    },
    { info: 0, warning: 0, high: 0, critical: 0 } as Record<SecuritySeverity, number>
  );

  res.json({
    cloudflare: {
      accessJwtEnforced: CF_ACCESS_ENABLED,
      receivingCfHeaders: Boolean(req.header('cf-ray') || req.header('cf-connecting-ip')),
    },
    totals: {
      total: securityEvents.length,
      ...severityCounts,
    },
    events: securityEvents.slice(0, 100),
  });
});

// Admin-only clean project ZIP export (excludes secrets, node_modules, dist, .git, and .aistudio)
app.get('/api/security/export-project', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const uid = req.authUser!.uid;
  if (!checkRateLimit(`sec_export:${uid}`, 3, 60_000)) {
    recordSecurityEvent(req, 'rate_limit_export', 'warning', 'Project export rate limit exceeded', uid);
    res.status(429).json({ error: 'Too many export requests. Please wait a minute and try again.' });
    return;
  }

  const tmpZip = path.join(os.tmpdir(), `oomcmoo-export-${crypto.randomUUID()}.zip`);
  const pyScript = [
    'import os, sys, zipfile',
    'root, out_path = sys.argv[1], sys.argv[2]',
    'skip_dirs = {"node_modules", "dist", "build", "coverage", ".git", ".aistudio", ".wrangler", "__pycache__"}',
    'skip_exts = (".pem", ".key", ".log", ".zip", ".gz")',
    'with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:',
    '    for dirpath, dirnames, filenames in os.walk(root):',
    '        dirnames[:] = sorted(d for d in dirnames if d not in skip_dirs)',
    '        for name in sorted(filenames):',
    '            if name in (".DS_Store", ".dev.vars"):',
    '                continue',
    '            if name.startswith(".env") and name != ".env.example":',
    '                continue',
    '            if name.lower().endswith(skip_exts):',
    '                continue',
    '            full = os.path.join(dirpath, name)',
    '            if os.path.islink(full) or not os.path.isfile(full):',
    '                continue',
    '            rel = os.path.relpath(full, root)',
    '            zf.write(full, os.path.join("oomcmoo-digital", rel))',
  ].join('\n');

  const cleanup = () => {
    fs.unlink(tmpZip, () => {
      // ignore cleanup errors
    });
  };

  execFile('python3', ['-c', pyScript, __dirname, tmpZip], { timeout: 20_000 }, (err) => {
    if (err) {
      cleanup();
      console.error('Project export error:', err.message);
      res.status(500).json({ error: 'Could not create project archive in this environment.' });
      return;
    }

    recordSecurityEvent(req, 'admin_project_export', 'info', 'Admin downloaded project source archive', uid);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="oomcmoo-digital-project.zip"');
    res.setHeader('Cache-Control', 'no-store');

    res.sendFile(tmpZip, (sendErr) => {
      cleanup();
      if (sendErr && !res.headersSent) {
        res.status(500).json({ error: 'Failed to stream project archive.' });
      }
    });
  });
});

// Handle malformed JSON errors cleanly without leaking stack traces
app.use('/api', (err: Error & { status?: number; type?: string }, req: Request, res: Response, _next: NextFunction) => {
  if (err.type === 'entity.too.large') {
    recordSecurityEvent(req, 'payload_too_large', 'warning', 'Blocked oversized API JSON body');
    res.status(413).json({ error: 'Request payload too large.' });
    return;
  }
  if (err instanceof SyntaxError && err.status === 400) {
    recordSecurityEvent(req, 'malformed_json', 'warning', 'Rejected invalid JSON body');
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }
  console.error('Unhandled API error:', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

// Unknown API route handler
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

// ============================================================================
// Vite Dev Middleware / Production Static Hosting
// ============================================================================
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-hmr-client-ws',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('/vite/dist/client/client.mjs')) {
              const patched = code
                .replace(
                  'transport.connect(createHMRHandler(handleMessage));',
                  '/* HMR WebSocket disabled in middleware mode */'
                )
                .replace('ws.send(JSON.stringify(data));', 'ws?.send(JSON.stringify(data));');
              return { code: patched, map: null };
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir, { dotfiles: 'ignore' }));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (mode=${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
