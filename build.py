"""Builds public/index.html from the source in src/.
Run:  python3 build.py
Cloudflare doesn't need to run this: public/index.html is already built and committed."""
from pathlib import Path
R = Path(__file__).parent
S = R / "src"
logo = (S / "logo.svg").read_text().replace("`", "")
css = "".join((S / f).read_text() for f in ["core.css", "host.css", "app.css"])
host = (S / "host.js").read_text().replace("/*@@LOGO@@*/", logo)
app = "\n".join(f.read_text() for f in sorted((S / "js").glob("*.js")))
app = app.replace("/*@@LOGO@@*/", logo).replace("/*@@THEMEICONS@@*/", (S / "theme-icons.json").read_text().strip()).replace("/*@@HEROMAX@@*/", (S / "hero-max.json").read_text().strip())
html = f"""<!doctype html>
<html lang="en" data-skin="black" data-theme="dark" data-nobg>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#09090b">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Clan HQ">
<meta name="apple-mobile-web-app-status-bar-style" content="black">
<title>Clan HQ</title>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icons/icon-192.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Rubik:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500&display=swap">
<style>{css}</style>
<script>{host}</script>
</head>
<body>
<div class="wrap" id="app"></div>
<div id="sheetroot"></div>
<script>{app}</script>
</body>
</html>
"""
(R / "public/index.html").write_text(html)
print("built public/index.html", round((R / "public/index.html").stat().st_size / 1024), "KB")
