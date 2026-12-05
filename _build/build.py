#!/usr/bin/env python3
"""Generate the static site from _build/site.json (stdlib only).

Usage: python3 _build/build.py   (run from any directory)

Optional per-post body: _build/posts/<slug>.html (HTML fragment inserted
above the file list).
"""
import json
from datetime import datetime, timezone
from html import escape
from pathlib import Path

SRC = Path(__file__).resolve().parent
ROOT = SRC.parent
SITE = json.loads((SRC / "site.json").read_text(encoding="utf-8"))
BASE = SITE["base_url"].rstrip("/")
POSTS = sorted(SITE["posts"], key=lambda p: p["date"], reverse=True)


def jdate(iso):
    d = datetime.strptime(iso, "%Y-%m-%d")
    return f"{d.year}年{d.month}月{d.day}日"


def human_size(n):
    return f"{n / 1024 / 1024:.1f} MB" if n >= 1024 * 1024 else f"{round(n / 1024)} KB"


def nav(current):
    items = [("/", "Home"), ("/blog/", "研究発表"), ("/about/", "About")]
    out = []
    for href, label in items:
        cur = ' aria-current="page"' if href == current else ""
        out.append(f'<a href="{href}"{cur}>{label}</a>')
    for x in SITE["nav_external"]:
        out.append(f'<a class="ext" href="{escape(x["url"])}" rel="noopener">{escape(x["label"])}</a>')
    return "\n      ".join(out)


def page(path, title, body, current=None, description=None, og_type="website"):
    full_title = f'{title} | {SITE["title"]}' if title else f'{SITE["title"]} | {SITE["title_latin"]}'
    desc = escape(description or SITE["description"])
    url = BASE + path
    html = f"""<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(full_title)}</title>
  <meta name="description" content="{desc}">
  <link rel="canonical" href="{url}">
  <meta property="og:site_name" content="{escape(SITE["title"])}">
  <meta property="og:locale" content="ja_JP">
  <meta property="og:type" content="{og_type}">
  <meta property="og:url" content="{url}">
  <meta property="og:title" content="{escape(full_title)}">
  <meta property="og:description" content="{desc}">
  <meta name="twitter:card" content="summary">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/css/style.css">
  <link rel="alternate" type="application/rss+xml" title="{escape(SITE["title"])}" href="{BASE}/index.xml">
</head>
<body>
  <header class="site-header">
    <div class="wrap">
      <p class="site-title"><a href="/">{escape(SITE["title"])}<span class="latin">{escape(SITE["title_latin"])}</span></a></p>
      <nav class="site-nav" aria-label="サイト内">
      {nav(current)}
      </nav>
    </div>
  </header>
  <main class="wrap">
{body}
  </main>
  <footer class="site-footer">
    <div class="wrap">&copy; {escape(SITE["title"])} ({escape(SITE["title_latin"])})</div>
  </footer>
</body>
</html>
"""
    dest = ROOT / path.lstrip("/")
    if path.endswith("/"):
        dest = dest / "index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(html, encoding="utf-8")


def entry_list(posts):
    lis = []
    for p in posts:
        lis.append(
            f'      <li><div class="title"><a href="/blog/{p["slug"]}/">{escape(p["title"])}</a></div>'
            f'<div class="meta"><time datetime="{p["date"]}">{jdate(p["date"])}</time>'
            f' ・ {escape(p["kind"])} ・ {escape(p["event"])}</div></li>'
        )
    return '    <ul class="entries">\n' + "\n".join(lis) + "\n    </ul>"


def build_post(p):
    rows = [("種別", p["kind"]), ("日付", jdate(p["date"])), ("学会・会合", p["event"])]
    if p.get("venue"):
        rows.append(("会場", p["venue"]))
    meta = "\n".join(f"      <dt>{k}</dt><dd>{escape(v)}</dd>" for k, v in rows)
    extra = SRC / "posts" / f'{p["slug"]}.html'
    extra_html = extra.read_text(encoding="utf-8") if extra.exists() else ""
    files = ""
    if p.get("files"):
        lis = []
        for f in p["files"]:
            size = human_size((ROOT / f["path"].lstrip("/")).stat().st_size)
            lis.append(
                f'      <li><a href="{escape(f["path"])}"><span>{escape(f["label"])}</span>'
                f'<span class="size">PDF・{size}</span></a></li>'
            )
        files = '    <h2>資料</h2>\n    <ul class="files">\n' + "\n".join(lis) + "\n    </ul>"
    body = f"""    <article>
    <h1>{escape(p["title"])}</h1>
    <dl class="meta-table">
{meta}
    </dl>
{extra_html}{files}
    </article>"""
    page(f'/blog/{p["slug"]}/', p["title"], body, description=f'{p["event"]}（{jdate(p["date"])}）{p["kind"]}', og_type="article")


def build_rss():
    items = []
    for p in POSTS:
        d = datetime.strptime(p["date"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        url = f'{BASE}/blog/{p["slug"]}/'
        items.append(
            f"    <item>\n      <title>{escape(p['title'])}</title>\n      <link>{url}</link>\n"
            f"      <guid>{url}</guid>\n      <pubDate>{d.strftime('%a, %d %b %Y %H:%M:%S +0000')}</pubDate>\n"
            f"      <description>{escape(p['event'])}</description>\n    </item>"
        )
    rss = f"""<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{escape(SITE["title"])}</title>
    <link>{BASE}/</link>
    <description>{escape(SITE["description"])}</description>
    <language>ja</language>
    <atom:link href="{BASE}/index.xml" rel="self" type="application/rss+xml"/>
{chr(10).join(items)}
  </channel>
</rss>
"""
    (ROOT / "index.xml").write_text(rss, encoding="utf-8")
    (ROOT / "blog" / "index.xml").write_text(rss.replace(f"{BASE}/index.xml", f"{BASE}/blog/index.xml"), encoding="utf-8")


def build_sitemap():
    urls = ["/", "/blog/", "/about/"] + [f'/blog/{p["slug"]}/' for p in POSTS]
    body = "\n".join(f"  <url><loc>{BASE}{u}</loc></url>" for u in urls)
    (ROOT / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}\n</urlset>\n',
        encoding="utf-8",
    )


def main():
    about = (SRC / "about.html").read_text(encoding="utf-8")
    page("/", None, "    <h2>最近の研究発表</h2>\n" + entry_list(POSTS[:5]) + '\n    <p style="margin-top:1rem"><a href="/blog/">すべての研究発表</a></p>', current="/")
    page("/blog/", "研究発表", "    <h1>研究発表</h1>\n" + entry_list(POSTS), current="/blog/")
    page("/about/", "About", about, current="/about/")
    for p in POSTS:
        build_post(p)
    page("/404.html", "ページが見つかりません", '    <h1>ページが見つかりません</h1>\n    <p><a href="/">トップページへ戻る</a></p>')
    build_rss()
    build_sitemap()


if __name__ == "__main__":
    main()
