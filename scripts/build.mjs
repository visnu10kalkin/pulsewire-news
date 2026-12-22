import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");

const editionsConfig = JSON.parse(fs.readFileSync(path.join(ROOT, "config/editions.json"), "utf8"));
const articlesData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/articles.json"), "utf8"));
const scoreboardData = JSON.parse(fs.readFileSync(path.join(ROOT, "data/scoreboard.json"), "utf8"));

const stylesCss = fs.readFileSync(path.join(ROOT, "src/styles.css"), "utf8");
const appJs = fs.readFileSync(path.join(ROOT, "src/app.js"), "utf8");

function escHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escXml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function slugifyCategory(cat) {
  return cat.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function formatDate(iso, timeZone = "UTC") {
  try {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function renderEditionBar(currentEdition, allEditions, basePath = "") {
  const pills = allEditions
    .map((ed) => {
      const active = ed.id === currentEdition.id ? "active" : "";
      return `<a class="edition-pill ${active}" href="${escHtml(ed.domain)}/" title="Switch to ${escHtml(ed.name)}">${escHtml(ed.shortName)} Edition</a>`;
    })
    .join("");

  return `
    <div class="edition-bar">
      <div class="container edition-bar-inner">
        <div class="edition-links">
          <span>Editions:</span>
          ${pills}
        </div>
        <div class="edition-meta">
          <span>24/7 AI Newsroom</span>
          <span>•</span>
          <span>Updated ${escHtml(formatDate(articlesData.lastAgentRun, currentEdition.timezone))}</span>
        </div>
      </div>
    </div>
  `;
}

function renderHeader(edition, basePath = "", showSearch = true) {
  return `
    <header class="site-header">
      <div class="container header-main">
        <a class="brand" href="${basePath}index.html">
          <div class="brand-mark">PW</div>
          <div>
            <div class="brand-title">${escHtml(edition.name)}</div>
            <div class="brand-tagline">${escHtml(edition.tagline)}</div>
          </div>
        </a>
        <div class="header-actions">
          ${
            showSearch
              ? `<label class="search-box" aria-label="Search news">
                  <span>&#128269;</span>
                  <input id="searchInput" type="search" placeholder="Search news & sports..." />
                </label>`
              : `<a class="btn-icon" href="${basePath}index.html">All Stories</a>`
          }
          <a class="btn-icon" href="${basePath}rss.xml">RSS</a>
          <button id="themeToggle" class="btn-icon" type="button">Dark</button>
        </div>
      </div>
    </header>
  `;
}

function renderFooter(edition, allEditions, basePath = "") {
  const editionLinks = allEditions
    .map((ed) => `<a href="${escHtml(ed.domain)}/">${escHtml(ed.name)}</a>`)
    .join("");

  return `
    <footer class="site-footer">
      <div class="container footer-grid">
        <div>
          <strong>${escHtml(edition.name)}</strong> — Automated 24/7 News &amp; Sports Desk.<br />
          <span>Canonical Domain: ${escHtml(edition.domain)}</span>
        </div>
        <div class="footer-links">
          ${editionLinks}
          <a href="${basePath}sitemap.xml">Sitemap</a>
          <a href="${basePath}rss.xml">RSS Feed</a>
        </div>
      </div>
    </footer>
  `;
}

function renderHead({ title, description, keywords = [], canonicalUrl, edition, basePath = "", jsonLd = null, ogType = "website" }) {
  const ldScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="${escHtml(edition.language)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)}</title>
  <meta name="description" content="${escHtml(description)}" />
  ${keywords.length ? `<meta name="keywords" content="${escHtml(keywords.join(", "))}" />` : ""}
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="google-site-verification" content="9Siy78hhkwotxccq5BkAnLp6JuKOWIQMw3ywmv-DFs0" />
  <link rel="canonical" href="${escHtml(canonicalUrl)}" />
  <link rel="alternate" type="application/rss+xml" title="${escHtml(edition.name)} RSS" href="${escHtml(edition.domain)}/rss.xml" />

  <!-- Open Graph -->
  <meta property="og:type" content="${escHtml(ogType)}" />
  <meta property="og:site_name" content="${escHtml(edition.name)}" />
  <meta property="og:title" content="${escHtml(title)}" />
  <meta property="og:description" content="${escHtml(description)}" />
  <meta property="og:url" content="${escHtml(canonicalUrl)}" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escHtml(title)}" />
  <meta name="twitter:description" content="${escHtml(description)}" />

  <style>:root { --accent: ${escHtml(edition.accentColor)}; }</style>
  <link rel="stylesheet" href="${basePath}assets/styles.css" />
  ${ldScript}
</head>`;
}

function buildHomepage(edition, allEditions, articles, matches) {
  const breaking = articles.filter((a) => a.breaking);
  const tickerItems = (breaking.length ? breaking : articles.slice(0, 4))
    .map((a) => `<a href="articles/${escHtml(a.slug)}/"><strong>${escHtml(a.category)}:</strong> ${escHtml(a.title)}</a>`)
    .join("");

  const scoreboardHtml = matches.length
    ? `
      <section class="scoreboard" aria-label="Sports Scoreboard">
        <div class="container scoreboard-grid">
          ${matches
            .map(
              (m) => `
            <div class="score-card">
              <div class="score-head">
                <span>${escHtml(m.league)}</span>
                <span class="score-status">${escHtml(m.status)}</span>
              </div>
              <div class="score-row"><span>${escHtml(m.teamA)}</span><span>${escHtml(m.scoreA)}</span></div>
              <div class="score-row"><span>${escHtml(m.teamB)}</span><span>${escHtml(m.scoreB)}</span></div>
              <div class="score-note">${escHtml(m.summary)}</div>
            </div>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const lead = articles[0];
  const sideStories = articles.slice(1, 5);

  const heroHtml = lead
    ? `
      <section class="hero-grid">
        <article class="hero-main">
          <a href="articles/${escHtml(lead.slug)}/" class="hero-cover">
            <span class="cat-tag">${escHtml(lead.category)}</span>
            <h1>${escHtml(lead.title)}</h1>
          </a>
          <div class="hero-body">
            <p>${escHtml(lead.summary)}</p>
            <div class="meta-line">
              <span>${escHtml(lead.author)}</span>
              <span>•</span>
              <time datetime="${escHtml(lead.publishedAt)}">${escHtml(formatDate(lead.publishedAt, edition.timezone))}</time>
              <span>•</span>
              <span>${escHtml(lead.readingTime)}</span>
            </div>
          </div>
        </article>
        <div class="hero-side">
          ${sideStories
            .map(
              (s) => `
            <a class="side-card" href="articles/${escHtml(s.slug)}/">
              <div class="card-cat">${escHtml(s.category)}</div>
              <h3>${escHtml(s.title)}</h3>
              <div class="meta-line">
                <time datetime="${escHtml(s.publishedAt)}">${escHtml(formatDate(s.publishedAt, edition.timezone))}</time>
                <span>•</span>
                <span>${escHtml(s.readingTime)}</span>
              </div>
            </a>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const catButtons = [
    `<button class="cat-pill active" type="button" data-filter-cat="all">All</button>`,
    ...edition.categories.map(
      (cat) => `<button class="cat-pill" type="button" data-filter-cat="${escHtml(cat)}">${escHtml(cat)}</button>`
    )
  ].join("");

  const catLinks = edition.categories
    .map((cat) => `<a class="cat-pill" href="category/${slugifyCategory(cat)}/">${escHtml(cat)} Hub</a>`)
    .join("");

  const cardsHtml = articles
    .map(
      (a) => `
      <article class="article-card" data-article-card data-category="${escHtml(a.category)}">
        <div class="card-banner"></div>
        <div class="card-content">
          <div class="card-cat">${escHtml(a.category)}</div>
          <h3><a href="articles/${escHtml(a.slug)}/">${escHtml(a.title)}</a></h3>
          <p>${escHtml(a.summary)}</p>
          <div class="meta-line">
            <time datetime="${escHtml(a.publishedAt)}">${escHtml(formatDate(a.publishedAt, edition.timezone))}</time>
            <span>•</span>
            <span>${escHtml(a.readingTime)}</span>
          </div>
        </div>
      </article>`
    )
    .join("");

  const orgJsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: edition.name,
    url: `${edition.domain}/`,
    description: edition.defaultDescription
  };

  return `${renderHead({
    title: `${edition.name} — ${edition.tagline}`,
    description: edition.defaultDescription,
    keywords: [edition.name, "breaking news", "sports news", ...edition.categories],
    canonicalUrl: `${edition.domain}/`,
    edition,
    basePath: "",
    jsonLd: orgJsonLd
  })}
<body>
  ${renderEditionBar(edition, allEditions, "")}
  ${renderHeader(edition, "", true)}
  <div class="ticker-wrap">
    <div class="container ticker-inner">
      <span class="ticker-badge">Live Wire</span>
      <div class="ticker-items">${tickerItems}</div>
    </div>
  </div>
  ${scoreboardHtml}
  <main class="container">
    <nav class="cat-nav" aria-label="Filter by category">
      ${catButtons}
    </nav>
    ${heroHtml}
    <div class="section-head">
      <h2>Latest Headlines &amp; Sports</h2>
      <span>${articles.length} stories indexed</span>
    </div>
    <section class="articles-grid" id="articlesGrid">
      ${cardsHtml}
    </section>
    <p id="emptyState" class="hidden" style="padding: 24px 0; color: var(--text-muted);">No matching stories found for your filter.</p>
    <div class="section-head">
      <h2>Dedicated SEO Category Hubs</h2>
    </div>
    <nav class="cat-nav" style="padding-bottom: 32px;" aria-label="Category pages">
      ${catLinks}
    </nav>
  </main>
  ${renderFooter(edition, allEditions, "")}
  <script src="assets/app.js"></script>
</body>
</html>`;
}

function buildArticlePage(edition, allEditions, article, related) {
  const canonicalUrl = `${edition.domain}/articles/${article.slug}/`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.seoTitle || article.title,
    description: article.seoDescription || article.summary,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt || article.publishedAt,
    articleSection: article.category,
    keywords: (article.keywords || []).join(", "),
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl
    },
    author: {
      "@type": "Organization",
      name: article.author || edition.name
    },
    publisher: {
      "@type": "Organization",
      name: edition.name,
      url: `${edition.domain}/`
    }
  };

  const takeawaysHtml =
    article.keyTakeaways && article.keyTakeaways.length
      ? `
      <aside class="takeaways">
        <h2>Key Takeaways</h2>
        <ul>
          ${article.keyTakeaways.map((t) => `<li>${escHtml(t)}</li>`).join("")}
        </ul>
      </aside>`
      : "";

  const bodyHtml = (article.body || [])
    .map((p) => `<p>${escHtml(p)}</p>`)
    .join("");

  const relatedHtml = related.length
    ? `
      <section style="margin-top: 36px;">
        <div class="section-head"><h2>More in ${escHtml(edition.shortName)} Edition</h2></div>
        <div class="articles-grid">
          ${related
            .map(
              (r) => `
            <article class="article-card">
              <div class="card-banner"></div>
              <div class="card-content">
                <div class="card-cat">${escHtml(r.category)}</div>
                <h3><a href="../../articles/${escHtml(r.slug)}/">${escHtml(r.title)}</a></h3>
                <p>${escHtml(r.summary)}</p>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  return `${renderHead({
    title: `${article.seoTitle || article.title} | ${edition.name}`,
    description: article.seoDescription || article.summary,
    keywords: article.keywords || [article.category],
    canonicalUrl,
    edition,
    basePath: "../../",
    jsonLd,
    ogType: "article"
  })}
<body>
  ${renderEditionBar(edition, allEditions, "../../")}
  ${renderHeader(edition, "../../", false)}
  <main class="container">
    <article class="article-layout">
      <div class="breadcrumb">
        <a href="../../index.html">Home</a> /
        <a href="../../category/${slugifyCategory(article.category)}/">${escHtml(article.category)}</a>
      </div>
      <div class="card-cat">${escHtml(article.category)}</div>
      <h1>${escHtml(article.title)}</h1>
      <p class="article-lead">${escHtml(article.summary)}</p>
      <div class="meta-line" style="margin-bottom: 18px;">
        <span>By <strong>${escHtml(article.author)}</strong></span>
        <span>•</span>
        <time datetime="${escHtml(article.publishedAt)}">Published ${escHtml(formatDate(article.publishedAt, edition.timezone))}</time>
        <span>•</span>
        <span>${escHtml(article.readingTime)}</span>
      </div>
      ${takeawaysHtml}
      <div class="article-prose">
        ${bodyHtml}
      </div>
      <div class="share-bar">
        <button id="copyLinkBtn" class="btn-icon" type="button">Copy Link</button>
        <a class="btn-icon" href="../../index.html">Back to ${escHtml(edition.shortName)} Headlines</a>
      </div>
    </article>
    ${relatedHtml}
  </main>
  ${renderFooter(edition, allEditions, "../../")}
  <script src="../../assets/app.js"></script>
</body>
</html>`;
}

function buildCategoryPage(edition, allEditions, category, catArticles) {
  const catSlug = slugifyCategory(category);
  const canonicalUrl = `${edition.domain}/category/${catSlug}/`;

  return `${renderHead({
    title: `${category} News & Updates | ${edition.name}`,
    description: `Latest 24/7 ${category} news, analysis, and headlines on ${edition.name}.`,
    keywords: [category, edition.name, `${category} news`],
    canonicalUrl,
    edition,
    basePath: "../../"
  })}
<body>
  ${renderEditionBar(edition, allEditions, "../../")}
  ${renderHeader(edition, "../../", false)}
  <main class="container" style="padding-top: 24px;">
    <div class="breadcrumb"><a href="../../index.html">Home</a> / ${escHtml(category)}</div>
    <div class="section-head">
      <h2>${escHtml(category)} — ${escHtml(edition.name)}</h2>
      <span>${catArticles.length} stories</span>
    </div>
    <section class="articles-grid">
      ${catArticles
        .map(
          (a) => `
        <article class="article-card">
          <div class="card-banner"></div>
          <div class="card-content">
            <div class="card-cat">${escHtml(a.category)}</div>
            <h3><a href="../../articles/${escHtml(a.slug)}/">${escHtml(a.title)}</a></h3>
            <p>${escHtml(a.summary)}</p>
            <div class="meta-line">
              <time datetime="${escHtml(a.publishedAt)}">${escHtml(formatDate(a.publishedAt, edition.timezone))}</time>
            </div>
          </div>
        </article>`
        )
        .join("")}
    </section>
  </main>
  ${renderFooter(edition, allEditions, "../../")}
  <script src="../../assets/app.js"></script>
</body>
</html>`;
}

function buildSitemap(edition, articles) {
  const now = new Date().toISOString();
  const urls = [
    { loc: `${edition.domain}/`, lastmod: now, changefreq: "hourly", priority: "1.0" },
    ...edition.categories.map((cat) => ({
      loc: `${edition.domain}/category/${slugifyCategory(cat)}/`,
      lastmod: now,
      changefreq: "daily",
      priority: "0.8"
    })),
    ...articles.map((a) => ({
      loc: `${edition.domain}/articles/${a.slug}/`,
      lastmod: a.updatedAt || a.publishedAt || now,
      changefreq: "daily",
      priority: "0.9"
    }))
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${escXml(u.loc)}</loc>
    <lastmod>${escXml(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>
`;
}

function buildRobots(edition) {
  return `User-agent: *
Allow: /

Sitemap: ${edition.domain}/sitemap.xml
`;
}

function buildRss(edition, articles) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escXml(edition.name)}</title>
    <link>${escXml(edition.domain)}/</link>
    <description>${escXml(edition.defaultDescription)}</description>
    <language>${escXml(edition.language)}</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${articles
  .slice(0, 30)
  .map(
    (a) => `    <item>
      <title>${escXml(a.title)}</title>
      <link>${escXml(edition.domain)}/articles/${escXml(a.slug)}/</link>
      <guid>${escXml(edition.domain)}/articles/${escXml(a.slug)}/</guid>
      <pubDate>${new Date(a.publishedAt).toUTCString()}</pubDate>
      <category>${escXml(a.category)}</category>
      <description>${escXml(a.seoDescription || a.summary)}</description>
    </item>`
  )
  .join("\n")}
  </channel>
</rss>
`;
}

function buildAll() {
  fs.rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);

  const sortedArticles = [...articlesData.articles].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );

  for (const edition of editionsConfig.editions) {
    const outDir = path.join(DIST, edition.id);
    ensureDir(path.join(outDir, "assets"));
    fs.writeFileSync(path.join(outDir, "assets/styles.css"), stylesCss);
    fs.writeFileSync(path.join(outDir, "assets/app.js"), appJs);

    const edArticles = sortedArticles.filter((a) => (a.editions || []).includes(edition.id));
    const edMatches = (scoreboardData.matches || []).filter((m) => (m.editions || []).includes(edition.id));

    fs.writeFileSync(path.join(outDir, "index.html"), buildHomepage(edition, editionsConfig.editions, edArticles, edMatches));

    for (const article of edArticles) {
      const artDir = path.join(outDir, "articles", article.slug);
      ensureDir(artDir);
      const related = edArticles.filter((x) => x.slug !== article.slug).slice(0, 3);
      fs.writeFileSync(path.join(artDir, "index.html"), buildArticlePage(edition, editionsConfig.editions, article, related));
    }

    for (const category of edition.categories) {
      const catDir = path.join(outDir, "category", slugifyCategory(category));
      ensureDir(catDir);
      const catArticles = edArticles.filter((a) => a.category.toLowerCase() === category.toLowerCase());
      fs.writeFileSync(path.join(catDir, "index.html"), buildCategoryPage(edition, editionsConfig.editions, category, catArticles));
    }

    fs.writeFileSync(path.join(outDir, "sitemap.xml"), buildSitemap(edition, edArticles));
    fs.writeFileSync(path.join(outDir, "robots.txt"), buildRobots(edition));
    fs.writeFileSync(path.join(outDir, "rss.xml"), buildRss(edition, edArticles));

    console.log(`[build] ${edition.id} -> ${edArticles.length} articles, ${edition.categories.length} category hubs, sitemap.xml, rss.xml`);
  }
}

buildAll();
