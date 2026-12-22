# PulseWire — 24/7 AI-Managed Multi-Edition News & Sports Platform

A zero-dependency, multi-domain static news & sports platform built for **$0/month 24/7 hosting** (Cloudflare Pages / GitHub Pages) with automated **daily morning AI updates** and **Google SEO**.

## Architecture

- **`config/editions.json`** — Configures separate domains/editions:
  - `dist/india` -> **PulseWire India** (`https://pulsewire-india.pages.dev`)
  - `dist/west` -> **PulseWire West** (`https://pulsewire-west.pages.dev`)
  - `dist/global` -> **PulseWire World** (`https://pulsewire-world.pages.dev`)
- **`scripts/build.mjs`** — Builds static HTML pages per edition, including:
  - `NewsArticle` & `NewsMediaOrganization` JSON-LD schema
  - Canonical URLs, OpenGraph, and Twitter Cards
  - Auto-generated `sitemap.xml`, `robots.txt`, `rss.xml`, and SEO category hubs
- **`scripts/agent-update.mjs`** — Fetches global/regional RSS feeds, uses Gemini (`gemini-2.5-flash`) to summarize, categorize, route by edition, and generate SEO metadata, then rebuilds all sites.
- **`.github/workflows/daily-update.yml`** — Runs automatically every morning at `01:00 UTC` (6:30 AM IST).

## Local Commands

```bash
# Build all 3 editions (dist/india, dist/west, dist/global)
npm run build

# Test the AI agent in dry-run mode (no API key needed)
npm run agent:dry-run

# Preview an edition locally (india | west | global)
node scripts/serve.mjs india
```

## Free 24/7 Deployment Setup

1. Push this folder to a **GitHub** repository.
2. Add `GEMINI_API_KEY` in **GitHub Repo -> Settings -> Secrets and variables -> Actions**.
3. Create 3 free **Cloudflare Pages** (or GitHub Pages) projects pointing to the same repo, setting each project's build output directory to:
   - Domain 1: `dist/india`
   - Domain 2: `dist/west`
   - Domain 3: `dist/global`
4. Update the `domain` URLs in `config/editions.json` to match your live domains and submit each `sitemap.xml` to **Google Search Console**.
