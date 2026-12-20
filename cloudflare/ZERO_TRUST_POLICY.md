# Cloudflare Zero Trust Deployment Checklist

This app already enforces application-layer Zero Trust (server-side Gemini proxy, RS256 Firebase ID token checks, rate limiting, CSRF origin validation, strict Firestore rules, PII isolation, and structured JSON audit logs). To add **Cloudflare Zero Trust at the network edge**, attach your own custom domain to Cloudflare and apply these steps:

1. **Proxy DNS through Cloudflare (Orange Cloud)**: Point your custom domain to your deployed app origin with SSL/TLS mode set to **Full (strict)**.
2. **Deploy `cloudflare/worker.ts`**: Set `ORIGIN_URL` in `cloudflare/wrangler.toml` and deploy with `npx wrangler deploy` to enforce HSTS, strict CSP, probe blocking, and edge JSON logging.
3. **Create Cloudflare Access Policies (Zero Trust Dashboard)**:
   - Protect `/security` and `/api/security/*` with an Email Allow policy restricted to `oomcmoo@gmail.com` (require MFA).
   - Copy your **Team Domain** (`<team>.cloudflareaccess.com`) and **Application Audience (AUD)** tag.
   - Set `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD` in your server environment secrets — `server.ts` automatically verifies the `Cf-Access-Jwt-Assertion` RS256 signature on `/api/*`.
4. **Enable WAF & Rate Limiting Rules**:
   - Turn on **Cloudflare Managed Ruleset** and **OWASP Core Ruleset**.
   - Add a rate limit rule on `/api/ai/*` (e.g., 20 requests/min per IP, action: Block).
   - Enable **Bot Fight Mode** / Super Bot Fight Mode.
5. **Record Every Security Event (Logpush / Workers Logs)**:
   - Keep `[observability] enabled = true` in `wrangler.toml` to capture every `cloudflare_edge_security` JSON event.
   - Optionally configure **Logpush** (Firewall Events + HTTP Requests + Workers Trace Events) to R2, S3, Datadog, or Splunk for long-term tamper-evident retention.
