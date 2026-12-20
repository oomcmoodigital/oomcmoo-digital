# Deploy oOMCMOo Digital via GitHub (Free Setup)

This repository is pre-configured to push straight to **GitHub**, run automated type-check & build checks via **GitHub Actions** (`.github/workflows/ci.yml`), deploy the full-stack app (React + Express API) for free on **Render** (`render.yaml`) or any Docker host (`Dockerfile`), and optionally sit behind **Cloudflare Zero Trust** (`cloudflare/worker.ts`).

> **Why not GitHub Pages alone?** GitHub Pages only hosts static files and cannot run your Express backend routes (`/api/ai/chat`, `/api/security/*`). Deploying your GitHub repo through Render (free tier) or Railway keeps both the UI and backend working together.

---

## 1. Push This Project to GitHub

1. Download/export the project folder to your computer (or open it locally).
2. Create a new empty repository on [GitHub](https://github.com/new) (e.g. `oomcmoo-digital`).
3. Run inside the project folder:

```bash
git init
git add .
git commit -m "Initial oOMCMOo Digital release"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/oomcmoo-digital.git
git push -u origin main
```

`.gitignore` already blocks `.env*`, `node_modules/`, `dist/`, `.wrangler/`, and private key files so no secrets get pushed. GitHub Actions will automatically verify `npm run lint` and `npm run build` on every push.

---

## 2. Deploy Free from GitHub on Render

1. Go to [Render Dashboard](https://dashboard.render.com) → **New** → **Blueprint**.
2. Connect your GitHub repository — Render reads `render.yaml` automatically.
3. Add your environment variables when prompted:
   - `GEMINI_API_KEY`: Your Gemini API key (keeps AI chat working server-side).
   - `APP_URL`: Your live Render URL (e.g. `https://oomcmoo-digital.onrender.com`).
   - `CF_ACCESS_TEAM_DOMAIN` & `CF_ACCESS_AUD`: Leave blank until you turn on Cloudflare Access below.
4. Click **Apply**. Render builds with `npm ci && npm run build`, starts with `npm start`, and monitors `/api/health`.

*(Alternative hosts: `Dockerfile` is ready for Railway, Fly.io, or Google Cloud Run with zero changes.)*

---

## 3. Authorize Your Live Domain in Firebase

Because Google Sign-In and Firestore are already powered by Firebase:

1. Open [Firebase Console](https://console.firebase.google.com) → your project → **Authentication** → **Settings** → **Authorized domains**.
2. Add your live host domain (e.g. `oomcmoo-digital.onrender.com`) and your custom domain if you add one.

---

## 4. (Optional) Put Cloudflare Zero Trust in Front

Once you attach a custom domain, follow `cloudflare/ZERO_TRUST_POLICY.md` to:
- Proxy DNS through Cloudflare (SSL/TLS: **Full (strict)**).
- Set `ORIGIN_URL` in `cloudflare/wrangler.toml` to your Render URL and run `npx wrangler deploy`.
- Protect `/security` and `/api/security/*` with Cloudflare Access (`oomcmoo@gmail.com` + MFA) and paste `CF_ACCESS_TEAM_DOMAIN` & `CF_ACCESS_AUD` into Render.
