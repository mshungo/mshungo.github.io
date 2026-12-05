#!/usr/bin/env python3
"""Generate the static site from _build/site.json (Python 3 stdlib only).

Usage: python3 _build/build.py
Outputs: index.html (fr), en/index.html (en), extra pages, 404.html, sitemap.xml
"""
import json
from html import escape
from pathlib import Path

SRC = Path(__file__).resolve().parent
ROOT = SRC.parent
S = json.loads((SRC / "site.json").read_text(encoding="utf-8"))
BASE = S["base_url"].rstrip("/")
HOME = {"fr": "/", "en": "/en/"}
UI = {
    "fr": {"lang_label": "Français", "materials": "Documents", "materials_ja": "資料"},
    "en": {"lang_label": "English", "materials": "Materials", "materials_ja": "資料"},
}


def human_size(n):
    return f"{n / 1024 / 1024:.1f} MB" if n >= 1024 * 1024 else f"{round(n / 1024)} KB"


def header(current):
    items = [(x["url"], x["label"]) for x in S.get("links", [])]
    lis = []
    for href, label in items:
        cur = ' aria-current="page"' if href == current else ""
        lis.append(f'''                <li class="nav-item">
                    <a class="nav-link" href="{escape(href)}"{cur}>{escape(label)}</a>
                </li>''')
    nav = "\n".join(lis)
    nav_row = f'''
        <div class="row justify-content-center">
            <ul class="nav nav-primary">
{nav}
            </ul>
        </div>''' if lis else ""
    return f'''<div class="mt-xl header{"" if lis else " no-nav"}">
    <div class="container">
        <div class="row justify-content-center">
            <div class="col-auto">
                <a href="/">
                    <h1 class="name">{escape(S["site_name"])}</h1>
                </a>
            </div>
        </div>{nav_row}
    </div>
</div>'''


def write(path, lang, title, body, current=None, alternates=None):
    url = BASE + path
    alt = ""
    if alternates:
        alt = "\n".join(f'    <link rel="alternate" hreflang="{l}" href="{BASE}{p}">' for l, p in alternates.items()) + "\n"
    html = f'''<!doctype html>
<html lang="{lang}">

<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no">
    <title>{escape(title)}</title>
    <meta property="og:site_name" content="{escape(S["site_name"])}">
    <meta property="og:type" content="website">
    <meta property="og:url" content="{url}">
    <meta property="og:title" content="{escape(title)}">
    <link rel="canonical" href="{url}">
{alt}    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/twitter-bootstrap/4.5.2/css/bootstrap.min.css" integrity="sha512-MoRNloxbStBcD8z3M/2BmnT+rg4IsMxPkXaGh2zD6LGNNFE80W3onsAhRcMAMrSoyWL9xD7Ert0men7vR8LUZg==" crossorigin="anonymous">
    <link rel="stylesheet" href="/css/custom.css">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>

<body>
{header(current)}

<div class="content">
    <div class="container">
        <div class="row justify-content-center">
            <div class="col-sm-12 col-lg-8">
{body}
            </div>
        </div>
    </div>
</div>

</body>

</html>
'''
    dest = ROOT / path.lstrip("/")
    if path.endswith("/"):
        dest = dest / "index.html"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(html, encoding="utf-8")


def ja(text, cls="ja"):
    return f' <span class="{cls}">{escape(text)}</span>' if text else ""


def home(lang):
    name = S["name"]
    out = [f'                <h1 class="mx-0 mx-md-4 blog-post-title">{escape(name[lang])}{ja(name.get("ja"))}</h1>']
    md = []
    prof = S["profile"]
    if prof.get(lang):
        md.append(f"<p>{escape(prof[lang])}{ja(prof.get('ja'), 'ja line')}</p>")
    for sec in S["sections"]:
        if not sec["items"]:
            continue
        md.append(f'<h2 id="{sec["id"]}">{escape(sec[lang])}{ja(sec.get("ja"))}</h2>')
        md.append("<ul>")
        for it in sec["items"]:
            text = escape(it.get(lang) or it.get("fr") or it.get("en"))
            if it.get("url"):
                text = f'<a href="{escape(it["url"])}">{text}</a>'
            year = f'<span class="year">{escape(it["year"])}</span>' if it.get("year") else ""
            extra = ja(it.get("ja"), "ja line")
            if it.get("page"):
                extra += f' <a href="{escape(it["page"])}">{UI[lang]["materials"]}</a>{ja(UI[lang]["materials_ja"])}'
            md.append(f"<li>{year}{text}{extra}</li>")
        md.append("</ul>")
    out.append('                <div class="markdown blog-post-content cv">\n' + "\n".join(md) + "\n                </div>")
    title = f'{name[lang]} ({name["ja"]})'
    write(HOME[lang], lang, title, "\n".join(out), current=HOME[lang], alternates=HOME)


def extra_page(p):
    lis = []
    for f in p["files"]:
        size = human_size((ROOT / f["href"].lstrip("/")).stat().st_size)
        lis.append(f'<li><p><a href="{escape(f["href"])}">{escape(f["fr"])} / {escape(f["en"])}</a>'
                   f'{ja(f.get("ja"))} <span class="ja">(PDF, {size})</span></p></li>')
    body = f'''                <h1 class="mx-0 mx-md-4 blog-post-title">{escape(p["title"])}</h1>
                <div class="mb-md-4 meta">{escape(p["meta"])}</div>
                <div class="markdown blog-post-content">
<ul>
{chr(10).join(lis)}
</ul>
                </div>'''
    write(p["path"], "ja", f'{p["title"]} - {S["site_name"]}', body)


def main():
    home("fr")
    home("en")
    for p in S.get("pages", []):
        extra_page(p)
    write("/404.html", "en", f'Page introuvable / Page not found - {S["site_name"]}',
          '                <div class="markdown"><p>Page introuvable / Page not found <span class="ja">ページが見つかりません</span></p>'
          '<p><a href="/">Accueil / Home</a></p></div>')
    urls = list(HOME.values()) + [p["path"] for p in S.get("pages", [])]
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(f"  <url><loc>{BASE}{u}</loc></url>" for u in urls) + "\n</urlset>\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
