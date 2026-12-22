import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const VIDEOS_DIR = path.join(ROOT, "output", "videos");

const CLIENT_ID = process.env.YOUTUBE_CLIENT_ID || "";
const CLIENT_SECRET = process.env.YOUTUBE_CLIENT_SECRET || "";
const REFRESH_TOKEN = process.env.YOUTUBE_REFRESH_TOKEN || "";
const PRIVACY = process.env.YOUTUBE_PRIVACY || "private";

async function getAccessToken() {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: REFRESH_TOKEN,
    grant_type: "refresh_token"
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString()
  });
  if (!res.ok) {
    throw new Error(`OAuth token error ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

async function uploadVideo(accessToken, meta) {
  const videoBytes = fs.readFileSync(meta.videoPath);
  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(videoBytes.length),
        "X-Upload-Content-Type": "video/mp4"
      },
      body: JSON.stringify({
        snippet: {
          title: meta.title.slice(0, 100),
          description: meta.description,
          tags: meta.tags || ["PulseWire", "News", "Shorts"],
          categoryId: "25", // News & Politics
          defaultLanguage: meta.lang
        },
        status: {
          privacyStatus: PRIVACY,
          selfDeclaredMadeForKids: false,
          containsSyntheticMedia: true
        }
      })
    }
  );

  if (!initRes.ok) {
    throw new Error(`YouTube init error ${initRes.status}: ${await initRes.text()}`);
  }

  const uploadUrl = initRes.headers.get("location");
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: videoBytes
  });

  if (!putRes.ok) {
    throw new Error(`YouTube upload error ${putRes.status}: ${await putRes.text()}`);
  }

  const uploaded = await putRes.json();
  console.log(`[youtube] Uploaded (${meta.lang}): https://youtube.com/watch?v=${uploaded.id} (${PRIVACY})`);
}

async function main() {
  if (!CLIENT_ID || !CLIENT_SECRET || !REFRESH_TOKEN) {
    console.log("[youtube] YouTube OAuth secrets not set — skipping upload. Rendered .mp4 files are saved as workflow artifacts.");
    return;
  }

  if (!fs.existsSync(VIDEOS_DIR)) {
    console.log("[youtube] No output/videos directory found.");
    return;
  }

  const accessToken = await getAccessToken();
  for (const file of fs.readdirSync(VIDEOS_DIR)) {
    if (!file.endsWith(".json")) continue;
    const meta = JSON.parse(fs.readFileSync(path.join(VIDEOS_DIR, file), "utf8"));
    if (meta.videoPath && fs.existsSync(meta.videoPath)) {
      await uploadVideo(accessToken, meta);
    }
  }
}

main().catch((err) => {
  console.error("[youtube] Error:", err);
  process.exit(1);
});
