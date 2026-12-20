# oOMCMOo Digital

Full-stack social, marketplace, chat, and creator platform built with React 19, Vite, Tailwind CSS v4, Express (`server.ts`), and Firebase Auth & Firestore.

## Included Highlights
- **3 Live Switchable Website Templates:** Sky / Red / White (default), Brand Hologram, and Clean Studio
- **Neon Baseball-Script Titles, Flash Loading Intro, Holographic HUD Menu (with Web Audio synth sounds), and Light Particle Background**
- **Marketplace & Moderation:** Create/edit/delete listings, photo uploads, MEGA Cloud links, prohibited-item screening, seller attestation, Report Listing modal, and Admin Moderation Queue
- **Legal & Safety Baseline:** `/terms`, `/privacy`, `/prohibited-items`, and strict `firestore.rules`
- **Security & Edge Ready:** Server-side Gemini chat proxy, Firebase ID token verification, rate limits, audit logs (`/security`), and Cloudflare Zero Trust worker template (`cloudflare/`)

## Quick Start & Deployment
- **Local run:** `cp .env.example .env`, set `GEMINI_API_KEY`, then `npm ci && npm run dev`
- **Deploy via GitHub (Free):** See [`DEPLOY_GITHUB.md`](./DEPLOY_GITHUB.md)
- **Cloudflare Zero Trust:** See [`cloudflare/ZERO_TRUST_POLICY.md`](./cloudflare/ZERO_TRUST_POLICY.md)
