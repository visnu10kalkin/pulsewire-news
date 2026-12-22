import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolveArticleImage } from "./image-resolver.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ARTICLES_PATH = path.join(ROOT, "data/articles.json");

const DRY_RUN = process.argv.includes("--dry-run");
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";

const RSS_FEEDS = [
  { name: "BBC World", region: "global", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { name: "BBC Sport", region: "west", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
  { name: "Times of India", region: "india", url: "https://timesofindia.indiatimes.com/rssfeedstopstories.cms" },
  { name: "ESPN Top Headlines", region: "west", url: "https://www.espn.com/espn/rss/news" }
];

function stripTags(str = "") {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssItems(xml, sourceName, region) {
  const items = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  for (const raw of itemMatches.slice(0, 6)) {
    const title = stripTags((raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
    const description = stripTags((raw.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || "");
    const link = stripTags((raw.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || "");
    const pubDate = stripTags((raw.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1] || "");
    const imgMatch =
      raw.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i) ||
      raw.match(/<enclosure[^>]+type=["']image\/[^"']+["'][^>]+url=["']([^"']+)["']/i) ||
      raw.match(/<img[^>]+src=["']([^"']+)["']/i);
    const imageUrl = imgMatch && /^https?:\/\//i.test(imgMatch[1]) ? imgMatch[1] : "";
    if (title) {
      items.push({ sourceName, region, title, description: description.slice(0, 320), link, pubDate, imageUrl });
    }
  }
  return items;
}

async function fetchAllFeeds() {
  const all = [];
  for (const feed of RSS_FEEDS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(feed.url, {
        signal: controller.signal,
        headers: { "User-Agent": "PulseWireBot/1.0" }
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const xml = await res.text();
      all.push(...parseRssItems(xml, feed.name, feed.region));
    } catch {
      console.log(`[agent] Skipped unreachable feed: ${feed.name}`);
    }
  }
  return all;
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 72);
}

async function generateWithGemini(feedItems, existingSlugs) {
  const prompt = `You are the Chief AI Editor & SEO Strategist for PulseWire, a 24/7 multi-edition news and sports network.
Given these raw headlines from global and regional feeds, select up to 4 of the biggest, distinct stories (covering India news/cricket, West US/Europe news/sports, and Global/Tech/Business) that are NOT already in: ${JSON.stringify([...existingSlugs].slice(0, 30))}.

Raw feed items:
${JSON.stringify(feedItems.slice(0, 20), null, 2)}

Return a JSON array of objects. Each object MUST have:
- "slug": URL-safe kebab-case slug (unique, 4-8 words)
- "title": Compelling editorial headline
- "seoTitle": Google Search optimized title (<= 60 chars)
- "seoDescription": Google Search meta description (135-155 chars)
- "keywords": array of 4 SEO keywords
- "category": one of ["World", "India", "US & Europe", "Business", "Tech", "Cricket", "Football", "US Sports"]
- "editions": array subset of ["india", "west", "global"] (always include "global"; include "india" for India/Cricket/major global stories; include "west" for US/Europe/Football/US Sports/major global stories)
- "breaking": boolean
- "featured": boolean
- "author": string (e.g. "PulseWire AI Desk")
- "summary": 1-2 sentence lead summary
- "imageUrl": copy the matching source item's imageUrl if present, or ""
- "keyTakeaways": array of 3 concise bullet strings
- "body": array of 3 original, well-written journalistic paragraphs (do not copy-paste raw feed text verbatim)`;

  const models = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3-flash-preview"];
  const bodyPayload = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.4,
      responseMimeType: "application/json"
    }
  });

  let lastError = null;
  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyPayload
      });

      if (res.ok) {
        const json = await res.json();
        const rawText = (json?.candidates?.[0]?.content?.parts?.[0]?.text || "[]")
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        const startIdx = rawText.indexOf("[");
        const endIdx = rawText.lastIndexOf("]");
        const sliced = startIdx !== -1 && endIdx > startIdx ? rawText.slice(startIdx, endIdx + 1) : rawText;
        const cleaned = sliced.replace(/,\s*([}\]])/g, "$1");
        try {
          const parsed = JSON.parse(cleaned);
          return Array.isArray(parsed) ? parsed : [];
        } catch (parseErr) {
          lastError = parseErr;
          console.log(`[agent] ${model} returned malformed JSON (attempt ${attempt}), retrying...`);
          continue;
        }
      }

      const errText = await res.text();
      lastError = new Error(`Gemini API (${model}) error ${res.status}: ${errText}`);
      if (res.status === 503 || res.status === 429) {
        console.log(`[agent] ${model} returned ${res.status} (attempt ${attempt}), retrying...`);
        await new Promise((r) => setTimeout(r, attempt * 2500));
        continue;
      }
      break;
    }
  }

  throw lastError || new Error("All Gemini models failed");
}

async function main() {
  const store = JSON.parse(fs.readFileSync(ARTICLES_PATH, "utf8"));
  const existingSlugs = new Set(store.articles.map((a) => a.slug));

  console.log(`[agent] Starting 24/7 AI News & SEO update (dryRun=${DRY_RUN})...`);
  const feedItems = await fetchAllFeeds();
  console.log(`[agent] Fetched ${feedItems.length} raw items from RSS feeds.`);

  if (DRY_RUN || !GEMINI_API_KEY) {
    console.log(
      !GEMINI_API_KEY
        ? "[agent] GEMINI_API_KEY not set — skipping live AI generation and rebuilding existing edition sites."
        : "[agent] Dry-run mode — skipping live write and rebuilding existing edition sites."
    );
    execSync("node scripts/build.mjs", { cwd: ROOT, stdio: "inherit" });
    return;
  }

  if (!feedItems.length) {
    console.log("[agent] No feed items fetched. Rebuilding existing site.");
    execSync("node scripts/build.mjs", { cwd: ROOT, stdio: "inherit" });
    return;
  }

  const generated = await generateWithGemini(feedItems, existingSlugs);
  const now = new Date().toISOString();
  let added = 0;

  for (const item of generated) {
    const cleanSlug = slugify(item.slug || item.title || "");
    if (!cleanSlug || existingSlugs.has(cleanSlug)) continue;
    existingSlugs.add(cleanSlug);

    const resolvedImage = await resolveArticleImage({
      ...item,
      imageUrl: typeof item.imageUrl === "string" && /^https?:\/\//i.test(item.imageUrl) ? item.imageUrl : ""
    });

    store.articles.unshift({
      id: `${cleanSlug}-${Date.now()}`,
      slug: cleanSlug,
      title: item.title,
      seoTitle: item.seoTitle || item.title,
      seoDescription: item.seoDescription || item.summary,
      keywords: Array.isArray(item.keywords) ? item.keywords : [item.category],
      category: item.category || "World",
      editions: Array.isArray(item.editions) && item.editions.length ? item.editions : ["global"],
      featured: Boolean(item.featured),
      breaking: Boolean(item.breaking),
      author: item.author || "PulseWire AI Desk",
      publishedAt: now,
      updatedAt: now,
      readingTime: "3 min read",
      sourceName: "PulseWire AI Editorial",
      sourceUrl: "",
      imageUrl: resolvedImage,
      summary: item.summary,
      keyTakeaways: Array.isArray(item.keyTakeaways) ? item.keyTakeaways : [],
      body: Array.isArray(item.body) ? item.body : [item.summary]
    });
    added += 1;
  }

  store.lastAgentRun = now;
  store.articles = store.articles.slice(0, 120);
  fs.writeFileSync(ARTICLES_PATH, JSON.stringify(store, null, 2));
  console.log(`[agent] Added ${added} new AI-curated & SEO-optimized articles.`);

  execSync("node scripts/build.mjs", { cwd: ROOT, stdio: "inherit" });
}

main().catch((err) => {
  console.error("[agent] Error:", err);
  process.exit(1);
});
