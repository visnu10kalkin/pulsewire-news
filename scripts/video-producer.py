import asyncio
import json
import os
import re
import subprocess
import sys
import textwrap
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ARTICLES_PATH = ROOT / "data" / "articles.json"
ANCHOR_PATH = ROOT / "assets" / "anchor" / "anchor.jpg"
OUT_DIR = ROOT / "output" / "videos"
TMP_DIR = ROOT / "output" / "tmp"

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
DRY_RUN = "--dry-run" in sys.argv


def ensure_dirs():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    TMP_DIR.mkdir(parents=True, exist_ok=True)


def fetch_json(url, payload=None, headers=None):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8") if payload is not None else None,
        headers=headers or {"Content-Type": "application/json"},
        method="POST" if payload is not None else "GET",
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def generate_broadcast_scripts(article):
    if DRY_RUN or not GEMINI_API_KEY:
        return {
            "en": {
                "title": f"{article['seoTitle'][:80]} #Shorts #PulseWire",
                "description": f"{article['summary']}\n\nRead full coverage: https://pulsewire-world.pages.dev/articles/{article['slug']}/\n\n#news #breakingnews #shorts",
                "tags": ["PulseWire News", article["category"], "Breaking News", "Shorts"],
                "script": f"Breaking update on PulseWire News. {article['title']}. {article['summary']} Read the full story now on PulseWire World.",
            },
            "hi": {
                "title": f"{article['seoTitle'][:70]} | PulseWire India #Shorts",
                "description": f"{article['summary']}\n\nपूरी खबर पढ़ें: https://pulsewire-news-ad1.pages.dev/articles/{article['slug']}/\n\n#hindinews #breakingnews #shorts",
                "tags": ["PulseWire India", "Hindi News", article["category"], "Shorts"],
                "script": f"पल्सवायर न्यूज़ पर बड़ी खबर। {article['title']}. {article['summary']} पूरी रिपोर्ट हमारी वेबसाइट पर पढ़ें।",
            },
        }

    prompt = f"""You are the Executive Broadcast Producer for PulseWire News.
Turn this article into TWO punchy 45-second YouTube Shorts news scripts (one in English, one in Hindi Devanagari) for an AI news anchor.

Article Title: {article['title']}
Category: {article['category']}
Summary: {article['summary']}
Key Takeaways: {json.dumps(article.get('keyTakeaways', []))}
Slug: {article['slug']}

Return ONLY a JSON object with keys "en" and "hi". Each must have:
- "title": catchy YouTube Shorts title (<= 85 chars, include #Shorts)
- "description": 2-line summary + link to https://pulsewire-world.pages.dev/articles/{article['slug']}/ (for en) or https://pulsewire-news-ad1.pages.dev/articles/{article['slug']}/ (for hi) + 4 hashtags
- "tags": array of 5 YouTube tags
- "script": 90-115 word natural spoken news anchor script (no stage directions, no markdown, plain spoken sentences only; Hindi script must be in natural Devanagari Hindi)."""

    models = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3-flash-preview"]
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json"},
    }

    for model in models:
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={GEMINI_API_KEY}"
            data = fetch_json(url, payload)
            raw = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.I)
            raw = re.sub(r",\s*([}\]])", r"\1", raw)
            return json.loads(raw)
        except Exception as exc:
            print(f"[video] {model} failed ({exc}), trying next...")

    raise RuntimeError("Failed to generate broadcast scripts from Gemini")


def build_fallback_srt(text, total_seconds=42.0):
    chunks = [s.strip() for s in re.split(r"(?<=[.!?।])\s+", text.strip()) if s.strip()]
    if not chunks:
        return ""
    step = max(2.0, total_seconds / len(chunks))
    lines = []
    t = 0.0
    for idx, chunk in enumerate(chunks, 1):
        start = t
        end = t + step
        t = end
        def fmt(sec):
            h = int(sec // 3600)
            m = int((sec % 3600) // 60)
            s = int(sec % 60)
            ms = int((sec - int(sec)) * 1000)
            return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"
        lines.append(f"{idx}\n{fmt(start)} --> {fmt(end)}\n{chunk}\n")
    return "\n".join(lines)


async def synthesize_tts(text, voice, audio_path, srt_path):
    import edge_tts

    communicate = edge_tts.Communicate(text, voice)
    submaker = edge_tts.SubMaker()
    with open(audio_path, "wb") as f:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] in ("WordBoundary", "SentenceBoundary"):
                submaker.feed(chunk)
    srt_text = (submaker.get_srt() or "").strip()
    if not srt_text:
        srt_text = build_fallback_srt(text)
    srt_path.write_text(srt_text, encoding="utf-8")


def download_image(url, dest_path):
    if not url:
        return False
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "PulseWireNewsBot/1.0"})
        with urllib.request.urlopen(req, timeout=12) as resp:
            dest_path.write_bytes(resp.read())
        return True
    except Exception as exc:
        print(f"[video] Image download failed ({exc}), using fallback.")
        return False


def build_overlay_png(headline, category, edition_label, out_png):
    from PIL import Image, ImageDraw, ImageFont

    w, h = 1080, 1920
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Top broadcast header
    draw.rectangle([0, 0, w, 150], fill=(15, 23, 42, 235))
    draw.rectangle([48, 42, 290, 108], fill=(220, 38, 38, 255))
    try:
        font_lg = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 40)
        font_md = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 30)
        font_sm = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 26)
    except Exception:
        font_lg = ImageFont.load_default()
        font_md = font_lg
        font_sm = font_lg

    draw.text((70, 56), "PULSEWIRE", fill=(255, 255, 255, 255), font=font_md)
    draw.text((315, 56), f"LIVE • {edition_label}", fill=(226, 232, 240, 255), font=font_md)

    # Lower-third editorial card
    draw.rectangle([0, 1340, w, 1660], fill=(15, 23, 42, 230))
    draw.rectangle([0, 1340, w, 1350], fill=(220, 38, 38, 255))
    draw.text((54, 1372), category.upper(), fill=(248, 113, 113, 255), font=font_sm)

    wrapped = textwrap.wrap(headline, width=32)[:3]
    for idx, line in enumerate(wrapped):
        draw.text((54, 1420 + idx * 54), line, fill=(255, 255, 255, 255), font=font_lg)

    img.save(out_png)


def render_short(bg_img, overlay_png, audio_path, srt_path, out_mp4):
    has_anchor = ANCHOR_PATH.exists()
    inputs = [
        "-loop", "1", "-i", str(bg_img),
        "-loop", "1", "-i", str(overlay_png),
        "-i", str(audio_path),
    ]
    if has_anchor:
        inputs.extend(["-loop", "1", "-i", str(ANCHOR_PATH)])

    has_subs = srt_path.exists() and bool(srt_path.read_text(encoding="utf-8").strip())
    srt_escaped = str(srt_path).replace("\\", "/").replace(":", "\\:")
    sub_filter = f",subtitles='{srt_escaped}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=3,MarginV=120'" if has_subs else ""
    if has_anchor:
        filter_complex = (
            "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,"
            "zoompan=z='min(zoom+0.0008,1.15)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920,setsar=1[bg];"
            "[3:v]scale=320:320:force_original_aspect_ratio=increase,crop=320:320[anc];"
            "[bg][anc]overlay=W-w-44:980[with_anc];"
            f"[with_anc][1:v]overlay=0:0{sub_filter}[v]"
        )
        audio_map = "2:a"
    else:
        filter_complex = (
            "[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1[bg];"
            f"[bg][1:v]overlay=0:0{sub_filter}[v]"
        )
        audio_map = "2:a"

    cmd = [
        "ffmpeg", "-y",
        *inputs,
        "-filter_complex", filter_complex,
        "-map", "[v]",
        "-map", audio_map,
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k",
        "-shortest",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True)


async def main():
    ensure_dirs()
    store = json.loads(ARTICLES_PATH.read_text(encoding="utf-8"))
    articles = sorted(store["articles"], key=lambda a: a.get("publishedAt", ""), reverse=True)
    if not articles:
        print("[video] No articles found.")
        return

    top_article = next((a for a in articles if a.get("breaking") or a.get("featured")), articles[0])
    print(f"[video] Producing bilingual Shorts for: {top_article['slug']}")

    scripts = generate_broadcast_scripts(top_article)
    bg_path = TMP_DIR / "bg.jpg"
    if not download_image(top_article.get("imageUrl", ""), bg_path):
        if ANCHOR_PATH.exists():
            bg_path = ANCHOR_PATH
        else:
            from PIL import Image
            Image.new("RGB", (1080, 1920), (15, 23, 42)).save(bg_path)

    variants = [
        ("en", "en-US-AndrewNeural", "WORLD DESK"),
        ("hi", "hi-IN-MadhurNeural", "INDIA • HINDI"),
    ]

    for lang, voice, label in variants:
        meta = scripts[lang]
        audio_path = TMP_DIR / f"voice-{lang}.mp3"
        srt_path = TMP_DIR / f"subs-{lang}.srt"
        overlay_png = TMP_DIR / f"overlay-{lang}.png"
        out_mp4 = OUT_DIR / f"pulsewire-{lang}.mp4"
        out_meta = OUT_DIR / f"pulsewire-{lang}.json"

        await synthesize_tts(meta["script"], voice, audio_path, srt_path)
        build_overlay_png(top_article["title"], top_article["category"], label, overlay_png)

        if DRY_RUN:
            print(f"[video] Dry-run: generated TTS + overlay for {lang}, skipping ffmpeg.")
        else:
            render_short(bg_path, overlay_png, audio_path, srt_path, out_mp4)
            print(f"[video] Rendered {out_mp4}")

        out_meta.write_text(json.dumps({**meta, "lang": lang, "videoPath": str(out_mp4)}, indent=2, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
