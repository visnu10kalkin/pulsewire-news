const CATEGORY_FALLBACK_PHOTOS = {
  India:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/40/Jama_Masjid_2011.jpg/1280px-Jama_Masjid_2011.jpg",
  Cricket:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/13/England_vs_South_Africa.jpg/1280px-England_vs_South_Africa.jpg",
  Football:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/1_arsenal_crystal_palace_epl_champions_2026.jpg/1280px-1_arsenal_crystal_palace_epl_champions_2026.jpg",
  "US Sports":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3b/Maccabi_Tel_Aviv_basketball_team_playing_against_the_Phoenix_Suns_%28FL63617771%29.jpg/1280px-Maccabi_Tel_Aviv_basketball_team_playing_against_the_Phoenix_Suns_%28FL63617771%29.jpg",
  "US & Europe":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8e/Midtown_Manhattan_Skyline_004_%28cropped%29.jpg/1280px-Midtown_Manhattan_Skyline_004_%28cropped%29.jpg",
  Business:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/New_York_Stock_Exchange_Facade_2015.jpg/1280px-New_York_Stock_Exchange_Facade_2015.jpg",
  Tech:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/17/Utah_Data_Center_Panorama_%28cropped%29.jpg/1280px-Utah_Data_Center_Panorama_%28cropped%29.jpg",
  World:
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8e/Midtown_Manhattan_Skyline_004_%28cropped%29.jpg/1280px-Midtown_Manhattan_Skyline_004_%28cropped%29.jpg"
};

async function searchWikipediaPhoto(query) {
  if (!query) return "";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url =
      "https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" +
      encodeURIComponent(query) +
      "&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=1200&format=json";
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "PulseWireNewsBot/1.0 (https://pulsewire-world.pages.dev)" }
    });
    clearTimeout(timer);
    if (!res.ok) return "";
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    const photo = pages.find(
      (p) =>
        p.thumbnail?.source &&
        /\.(jpe?g|png|webp)(\?|$)/i.test(p.thumbnail.source) &&
        !/\.svg\.png/i.test(p.thumbnail.source) &&
        !/logo|flag|icon|map/i.test(p.thumbnail.source)
    );
    return photo?.thumbnail?.source || "";
  } catch {
    return "";
  }
}

export async function resolveArticleImage(article) {
  if (article.imageUrl && /^https?:\/\//i.test(article.imageUrl)) {
    return article.imageUrl;
  }

  const queries = [
    ...(Array.isArray(article.keywords) ? article.keywords.slice(0, 2) : []),
    article.title
  ].filter(Boolean);

  for (const q of queries) {
    const found = await searchWikipediaPhoto(q);
    await new Promise((r) => setTimeout(r, 250));
    if (found) return found;
  }

  return CATEGORY_FALLBACK_PHOTOS[article.category] || CATEGORY_FALLBACK_PHOTOS.World;
}
