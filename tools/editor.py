"""choki local editor — write blog posts on this PC, with photos dropped in.

    python tools/editor.py          (or double-click tools/editor.cmd)

Opens http://127.0.0.1:1414/ in the browser, with its own Hugo server on
port 1315 for the right-hand preview, which shows the post as it will look on
the site.

What it does
  * lists the posts in content/blog/, makes new ones (content/blog/<slug>/index.md)
  * edits the title, the date and the Markdown body; Ctrl+S saves
  * photos dropped on the page are turned upright, shrunk to 2000px and saved as
    JPEG *without* EXIF / GPS into the post's folder; dropped on the text they
    also put {{< photo "file.jpg" "caption" >}} there
  * a post that is still a single file (ganzo.md) becomes a folder
    (ganzo/index.md) the first time a photo is added; its URL does not change
  * backups: before a post is overwritten, the old text is copied to
    _backup/editor/<slug>/; a deleted photo is moved there instead of erased.
    "履歴…" lists them and puts an old version back. _backup/ is not in git
    (it is only on this PC / Dropbox) and is never published.

  * "公開…" publishes what changed in content/blog/ to mshungo.github.io:
    it checks the changes (no mail address in the text, no place / camera data
    in the photos, the site builds), makes a pull request on GitHub, merges it,
    and GitHub Actions puts the site online. Nothing is pushed to master
    directly, and changes outside content/blog/ are never included.

Only this PC can reach it (127.0.0.1), and it touches nothing outside
content/blog/. Publishing needs git and the GitHub CLI (gh, logged in).
Standard library + Pillow (+ pillow-heif for iPhone HEIC photos, if installed).

    python tools/editor.py --dry-run     publish stops before anything is sent
"""

from __future__ import annotations

import io
import json
import mimetypes
import os
import re
import tempfile
import shutil
import socket
import subprocess
import sys
import threading
import unicodedata
import webbrowser
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from PIL import Image, ImageOps

try:  # iPhone photos
    from pillow_heif import register_heif_opener

    register_heif_opener()
except ImportError:
    pass

ROOT = Path(__file__).resolve().parent.parent
BLOG = ROOT / "content" / "blog"
UI = Path(__file__).resolve().parent / "editor"
PORT = int(os.environ.get("CHOKI_EDITOR_PORT", 1414))
HUGO_PORT = int(os.environ.get("CHOKI_HUGO_PORT", 1315))   # its own preview server, apart from any `hugo server` on 1313
JST = timezone(timedelta(hours=9))
SLUG = re.compile(r"^[a-z0-9][a-z0-9_-]{0,80}$")
PHOTO = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(jpe?g|png|webp|gif)$", re.I)
MAX_SIDE = 2000
MAX_UPLOAD = 60 * 1024 * 1024
BACKUP = ROOT / "_backup" / "editor"     # git-ignored: never published
KEEP_VERSIONS = 300                       # text versions kept per post (photos are all kept)
BACKUP_ID = re.compile(r"^\d{8}-\d{6}(?:-\d+)?--[A-Za-z0-9][A-Za-z0-9._-]{0,120}$")


# ---------- posts ----------

def post_file(slug: str) -> Path | None:
    """content/blog/<slug>/index.md or content/blog/<slug>.md"""
    if not SLUG.match(slug):
        return None
    for p in (BLOG / slug / "index.md", BLOG / f"{slug}.md"):
        if p.is_file():
            return p
    return None


def split_front(text: str) -> tuple[str, str]:
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?", text, re.S)
    if not m:
        return "", text
    return m.group(1), text[m.end():]


def front_value(front: str, key: str) -> str:
    m = re.search(rf"^{key}:\s*(.*)$", front, re.M)
    if not m:
        return ""
    v = m.group(1).strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        v = v[1:-1]
        if m.group(1).strip()[0] == '"':
            v = v.replace('\\"', '"').replace("\\\\", "\\")
    return v


def set_front(front: str, key: str, line: str) -> str:
    if re.search(rf"^{key}:", front, re.M):
        return re.sub(rf"^{key}:.*$", lambda _: line, front, count=1, flags=re.M)
    return f"{line}\n{front}" if front else line


def quote(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def photos_of(slug: str) -> list[str]:
    d = BLOG / slug
    if not d.is_dir():
        return []
    return sorted(p.name for p in d.iterdir() if p.is_file() and PHOTO.match(p.name))


def read_post(slug: str) -> dict | None:
    p = post_file(slug)
    if not p:
        return None
    front, body = split_front(p.read_text(encoding="utf-8"))
    return {
        "slug": slug,
        "title": front_value(front, "title"),
        "date": front_value(front, "date"),
        "body": body.lstrip("\n"),
        "bundle": p.name == "index.md",
        "photos": photos_of(slug),
        "path": p.relative_to(ROOT).as_posix(),
    }


def list_posts() -> list[dict]:
    out = []
    for p in list(BLOG.glob("*.md")) + list(BLOG.glob("*/index.md")):
        if p.name == "_index.md":
            continue
        slug = p.parent.name if p.name == "index.md" else p.stem
        front, _ = split_front(p.read_text(encoding="utf-8"))
        out.append({"slug": slug, "title": front_value(front, "title"), "date": front_value(front, "date")})
    out.sort(key=lambda x: x["date"], reverse=True)
    return out


def save_post(slug: str, title: str, date: str, body: str) -> dict:
    p = post_file(slug)
    if not p:
        raise ValueError("no such post")
    front, _ = split_front(p.read_text(encoding="utf-8"))
    front = set_front(front, "title", f"title: {quote(title)}")
    front = set_front(front, "date", f"date: {date}")
    body = body.replace("\r\n", "\n").strip("\n")
    text = f"---\n{front}\n---\n\n{body}\n"
    if text.encode("utf-8") != p.read_bytes():
        backup(slug, p, "post.md")          # the version before this save
    p.write_text(text, encoding="utf-8", newline="\n")
    return read_post(slug)


def new_post(slug: str, title: str) -> dict:
    if not SLUG.match(slug):
        raise ValueError("slug: use a-z, 0-9 and - only")
    if post_file(slug) or (BLOG / slug).exists():
        raise ValueError(f"{slug} already exists")
    d = BLOG / slug
    d.mkdir()
    now = datetime.now(JST).replace(second=0, microsecond=0).isoformat()
    (d / "index.md").write_text(
        "---\n"
        f"title: {quote(title or '')}\n"
        f"date: {now}\n"
        "# 写真はこのフォルダに置きます。本文の好きな場所に {{< photo \"ファイル名.jpg\" \"キャプション\" >}}。\n"
        "# 本文で使わなかった写真は、記事のいちばん下にまとめて並びます。\n"
        "---\n\n",
        encoding="utf-8",
        newline="\n",
    )
    return read_post(slug)


def ensure_bundle(slug: str) -> Path:
    """a single-file post becomes <slug>/index.md so photos can sit next to it"""
    p = post_file(slug)
    if not p:
        raise ValueError("no such post")
    if p.name == "index.md":
        return p.parent
    d = BLOG / slug
    d.mkdir(exist_ok=True)
    try:  # keep git history as a rename
        subprocess.run(["git", "mv", str(p), str(d / "index.md")], cwd=ROOT, check=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError):
        shutil.move(p, d / "index.md")
    return d


# ---------- photos ----------

def clean_name(name: str) -> str:
    stem = unicodedata.normalize("NFKD", Path(name).stem).encode("ascii", "ignore").decode().lower()  # Forêt -> foret
    stem = re.sub(r"[^a-z0-9]+", "-", stem).strip("-")[:40]
    return stem or "photo"


def add_photo(slug: str, filename: str, data: bytes) -> str:
    d = ensure_bundle(slug)
    try:
        im = Image.open(io.BytesIO(data))
        im = ImageOps.exif_transpose(im)  # turn it upright, then forget the EXIF
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"cannot read this image ({e.__class__.__name__})") from e
    for k in ("exif", "xmp", "XML:com.adobe.xmp", "comment", "photoshop", "dpi"):
        im.info.pop(k, None)  # nothing of the camera's (place, time, device) goes on
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    keep_png = im.mode in ("RGBA", "LA", "P") and Path(filename).suffix.lower() == ".png"
    ext = ".png" if keep_png else ".jpg"
    nums = [int(m.group(1)) for n in photos_of(slug) if (m := re.match(r"^(\d+)-", n))]
    n = max(nums, default=0) + 1
    name = f"{n:02d}-{clean_name(filename)}{ext}"
    while (d / name).exists():
        n += 1
        name = f"{n:02d}-{clean_name(filename)}{ext}"
    out = d / name
    if keep_png:
        im.save(out, "PNG", optimize=True)  # no exif / text chunks are passed on
    else:
        im.convert("RGB").save(out, "JPEG", quality=88, optimize=True, progressive=True)
    return name


def delete_photo(slug: str, name: str) -> None:
    if not SLUG.match(slug) or not PHOTO.match(name):
        raise ValueError("bad name")
    p = BLOG / slug / name
    if not p.is_file():
        raise ValueError("no such photo")
    backup(slug, p, name, move=True)        # kept in _backup/, not erased


# ---------- backups: _backup/editor/<slug>/<YYYYmmdd-HHMMSS>--<name> ----------

def backup(slug: str, src: Path, name: str, *, move: bool = False) -> None:
    d = BACKUP / slug
    d.mkdir(parents=True, exist_ok=True)
    olds = sorted(d.glob(f"*--{name}"))
    if not move and olds and olds[-1].read_bytes() == src.read_bytes():
        return                               # the same version is already there
    stamp = datetime.now(JST).strftime("%Y%m%d-%H%M%S")
    dst, n = d / f"{stamp}--{name}", 1
    while dst.exists():
        dst, n = d / f"{stamp}-{n}--{name}", n + 1
    if move:
        shutil.move(src, dst)
    else:
        shutil.copy2(src, dst)
    if name == "post.md":
        for old in sorted(d.glob("*--post.md"))[:-KEEP_VERSIONS]:
            old.unlink()


def backup_file(slug: str, bid: str) -> Path:
    p = BACKUP / slug / bid
    if not SLUG.match(slug) or not BACKUP_ID.match(bid) or not p.is_file():
        raise ValueError("no such backup")
    return p


def list_backups(slug: str) -> dict:
    if not SLUG.match(slug):
        raise ValueError("bad slug")
    d = BACKUP / slug
    versions, photos = [], []
    for p in sorted(d.iterdir() if d.is_dir() else [], reverse=True):
        if not BACKUP_ID.match(p.name):
            continue
        stamp, name = p.name.split("--", 1)
        when = f"{stamp[:4]}-{stamp[4:6]}-{stamp[6:8]} {stamp[9:11]}:{stamp[11:13]}:{stamp[13:15]}"
        if name == "post.md":
            front, body = split_front(p.read_text(encoding="utf-8"))
            versions.append({"id": p.name, "when": when, "title": front_value(front, "title"),
                             "chars": len(body.strip())})
        elif PHOTO.match(name):
            photos.append({"id": p.name, "when": when, "name": name,
                           "back": (BLOG / slug / name).exists()})
    return {"versions": versions, "photos": photos}


def read_backup(slug: str, bid: str) -> dict:
    front, body = split_front(backup_file(slug, bid).read_text(encoding="utf-8"))
    return {"title": front_value(front, "title"), "date": front_value(front, "date"), "body": body.lstrip("\n")}


def restore_photo(slug: str, bid: str) -> dict:
    src = backup_file(slug, bid)
    name = bid.split("--", 1)[1]
    if not PHOTO.match(name):
        raise ValueError("not a photo")
    d = ensure_bundle(slug)
    dst, stem, n = d / name, Path(name).stem, 2
    while dst.exists():                      # never overwrite a photo that is there now
        dst, n = d / f"{stem}-{n}{Path(name).suffix}", n + 1
    shutil.copy2(src, dst)                   # the backup stays, too
    return {"name": dst.name, "post": read_post(slug)}


# ---------- publish: content/blog/ -> pull request -> merge -> GitHub Actions ----------
#
# The commit is built on top of GitHub's master with a separate index, so the files
# here are never touched while publishing, and only content/blog/ goes in.
# CLAUDE.md: nothing is pushed to master directly; it always goes through a PR.

DRY_RUN = "--dry-run" in sys.argv
PUBLISH_LOCK = threading.Lock()
MAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".tif", ".tiff"}
TEXT_EXT = {".md", ".markdown", ".txt", ".html", ".yaml", ".yml", ".toml", ".json"}


class PublishError(Exception):
    pass


def run(cmd: list[str], *, env=None, check=True, data: bytes | None = None) -> str:
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, env=env, input=data)
    out = r.stdout.decode("utf-8", "replace")
    if check and r.returncode:
        err = (r.stderr.decode("utf-8", "replace") or out).strip().splitlines()
        raise PublishError(f"{' '.join(cmd[:2])}: {err[-1] if err else r.returncode}")
    return out


def git(*args, **kw) -> str:
    return run(["git", *args], **kw)


def gh(*args, **kw) -> str:
    exe = shutil.which("gh")
    if not exe:
        raise PublishError("GitHub CLI (gh) が見つかりません")
    return run([exe, *args], **kw)


def blog_changes() -> list[dict]:
    """what changed in content/blog/ here, compared with the last commit (HEAD)"""
    raw = git("status", "--porcelain=v1", "-z", "-uall", "--", "content/blog")
    items = raw.split("\0")
    out, i = [], 0
    while i < len(items):
        e = items[i]
        i += 1
        if len(e) < 4:
            continue
        xy, path = e[:2], e[3:]
        paths = [path]
        if "R" in xy or "C" in xy:  # renames carry the old path next
            paths.append(items[i])
            i += 1
        for p in paths:
            exists = (ROOT / p).exists()
            st = "新規" if xy == "??" or "A" in xy else ("削除" if not exists else "変更")
            out.append({"path": p, "status": st, "exists": exists})
    seen, uniq = set(), []
    for c in out:
        if c["path"] not in seen:
            seen.add(c["path"])
            uniq.append(c)
    return sorted(uniq, key=lambda c: c["path"])


def other_changes() -> list[str]:
    """changed files outside content/blog/ (never published from here)"""
    raw = git("status", "--porcelain=v1", "-uall")
    paths = [ln[3:] for ln in raw.splitlines() if len(ln) > 3]
    return [p for p in paths if not p.startswith("content/blog/")]


def photo_has_meta(p: Path) -> bool:
    try:
        with Image.open(p) as im:
            return bool(im.getexif()) or any(k in im.info for k in ("exif", "xmp", "XML:com.adobe.xmp", "photoshop"))
    except Exception:  # noqa: BLE001
        return False


def strip_photo(p: Path) -> None:
    """re-save a photo without EXIF / GPS / XMP (turned upright first)"""
    with Image.open(p) as src:
        im = ImageOps.exif_transpose(src)
        im.load()  # read it all before the file is written over
    for k in ("exif", "xmp", "XML:com.adobe.xmp", "comment", "photoshop"):
        im.info.pop(k, None)
    if p.suffix.lower() == ".png":
        im.save(p, "PNG", optimize=True)
    elif p.suffix.lower() == ".webp":
        im.save(p, "WEBP", quality=90)
    else:
        im.convert("RGB").save(p, "JPEG", quality=90, optimize=True, progressive=True)


def check_publish() -> dict:
    """everything the dialog shows before publishing; nothing is changed"""
    blockers, notes = [], []
    if not shutil.which("gh"):
        blockers.append("GitHub CLI（gh）が見つかりません。")
    elif subprocess.run([shutil.which("gh"), "auth", "status"], capture_output=True).returncode:
        blockers.append("GitHub CLI（gh）にログインしていません（gh auth login）。")
    git("fetch", "-q", "origin", "master")
    changes = blog_changes()
    if not changes:
        blockers.append("公開する変更がありません（content/blog/ に変更なし）。")
    # the same file changed on GitHub since this copy was last synced: publishing would undo that edit
    behind = git("diff", "--name-only", "HEAD", "origin/master", "--", "content/blog").split()
    clash = sorted({c["path"] for c in changes} & set(behind))
    if clash:
        blockers.append("GitHub 側でも変更されているファイルがあります。先に同期してください：" + "、".join(clash))
    photos = []
    for c in changes:
        p = ROOT / c["path"]
        if not c["exists"]:
            continue
        ext = p.suffix.lower()
        if ext in TEXT_EXT:
            text = p.read_text(encoding="utf-8", errors="replace")
            for n, line in enumerate(text.splitlines(), 1):
                if MAIL.search(line):
                    blockers.append(f"メールアドレスらしい文字列があります：{c['path']} の {n} 行目。消してから公開してください。")
        elif ext in IMAGE_EXT and photo_has_meta(p):
            photos.append(c["path"])
    if photos:
        notes.append("位置情報などの撮影データが残っている写真は、公開の前に消します：" + "、".join(photos))
    others = other_changes()
    if others:
        notes.append(f"content/blog/ の外の変更（{len(others)} 件）は公開しません。")
    return {"changes": changes, "blockers": blockers, "notes": notes, "dry_run": DRY_RUN}


def hugo_builds() -> None:
    exe = shutil.which("hugo")
    if not exe:
        raise PublishError("hugo が見つからないので、サイトが作れるか確かめられません")
    out = tempfile.mkdtemp(prefix="choki-build-")
    try:
        r = subprocess.run([exe, "--gc", "--minify", "--quiet", "-d", out], cwd=ROOT, capture_output=True)
        if r.returncode:
            msg = (r.stderr or r.stdout).decode("utf-8", "replace").strip().splitlines()
            raise PublishError("サイトが作れません：" + (msg[-1] if msg else "hugo error"))
    finally:
        shutil.rmtree(out, ignore_errors=True)


def sync_local(published: set[str], old_head: str) -> str:
    """bring this copy up to GitHub's master without touching what is being edited"""
    branch = git("symbolic-ref", "--short", "-q", "HEAD", check=False).strip()
    if branch != "master":
        return f"このフォルダは {branch or '（ブランチなし）'} にいるので、master への同期はしませんでした。"
    git("fetch", "-q", "origin", "master")
    new = git("rev-parse", "origin/master").strip()
    if subprocess.run(["git", "merge-base", "--is-ancestor", old_head, new], cwd=ROOT).returncode:
        return "手元の master が GitHub と分かれているので、同期はしませんでした。"
    remote_changed = set(git("diff", "--name-only", old_head, new).split())
    dirty = {ln[3:] for ln in git("status", "--porcelain=v1", "-uall").splitlines() if len(ln) > 3}
    clash = (remote_changed & dirty) - published
    if clash:
        return "手元とGitHubの両方で変わったファイルがあるので、同期はしませんでした：" + "、".join(sorted(clash))
    git("reset", "-q", "--mixed", new)          # branch + index move; the files here stay as they are
    for p in sorted(remote_changed - published - dirty):
        if git("ls-files", "--", p).strip():
            git("checkout", "-q", "--", p)      # take GitHub's version of files edited elsewhere
        elif (ROOT / p).exists():
            (ROOT / p).unlink()                 # removed on GitHub
    return ""


def publish(message: str) -> dict:
    if not PUBLISH_LOCK.acquire(blocking=False):
        raise PublishError("公開の処理がすでに動いています")
    try:
        info = check_publish()
        if info["blockers"]:
            raise PublishError(" / ".join(info["blockers"]))
        changes = info["changes"]
        for c in changes:  # photos: drop place / camera data in the files themselves (the repository is public)
            p = ROOT / c["path"]
            if c["exists"] and p.suffix.lower() in IMAGE_EXT and photo_has_meta(p):
                strip_photo(p)
        hugo_builds()
        message = (message or "").strip() or "ブログを更新"
        base = git("rev-parse", "origin/master").strip()
        old_head = git("rev-parse", "HEAD").strip()
        fd, index = tempfile.mkstemp(prefix="choki-index-")
        os.close(fd)
        env = {**os.environ, "GIT_INDEX_FILE": index}
        try:
            git("read-tree", base, env=env)
            for c in changes:
                if c["exists"]:
                    sha = git("hash-object", "-w", "--", c["path"]).strip()
                    git("update-index", "--add", "--cacheinfo", f"100644,{sha},{c['path']}", env=env)
                else:
                    git("update-index", "--force-remove", "--", c["path"], env=env)
            tree = git("write-tree", env=env).strip()
        finally:
            os.unlink(index)
        if tree == git("rev-parse", f"{base}^{{tree}}").strip():
            raise PublishError("GitHub の内容と同じなので、公開するものがありません")
        commit = git("commit-tree", tree, "-p", base, "-m", message).strip()
        files = "\n".join(f"- {c['status']}：{c['path']}" for c in changes)
        if DRY_RUN:
            stat = git("show", "--stat", "--format=%s", commit)
            return {"dry_run": True, "commit": commit, "stat": stat}
        branch = f"blog/{datetime.now(JST):%Y%m%d-%H%M%S}"
        git("push", "-q", "origin", f"{commit}:refs/heads/{branch}")
        body = f"ローカル編集アプリ（tools/editor）から公開。\n\n{files}\n"
        url = gh("pr", "create", "--base", "master", "--head", branch, "--title", message, "--body", body).strip().splitlines()[-1]
        gh("pr", "merge", url, "--merge")
        merged = gh("pr", "view", url, "--json", "mergeCommit", "--jq", ".mergeCommit.oid").strip()
        git("push", "-q", "origin", "--delete", branch, check=False)
        note = sync_local({c["path"] for c in changes}, old_head)
        return {"pr": url, "merge": merged, "note": note}
    finally:
        PUBLISH_LOCK.release()


def deploy_status(sha: str) -> dict:
    """the GitHub Actions run that puts this merge online"""
    if not re.fullmatch(r"[0-9a-f]{40}", sha or ""):
        raise ValueError("bad sha")
    runs = json.loads(gh("run", "list", "--branch", "master", "--limit", "10",
                         "--json", "headSha,status,conclusion,url"))
    for r in runs:
        if r["headSha"] == sha:
            return {"status": r["status"], "conclusion": r.get("conclusion") or "", "url": r["url"]}
    return {"status": "waiting", "conclusion": "", "url": ""}


# ---------- http ----------

class Handler(BaseHTTPRequestHandler):
    server_version = "choki-editor"

    def log_message(self, fmt, *args):  # quieter console
        if not self.path.startswith("/photo/"):
            sys.stderr.write("  %s %s\n" % (self.command, unquote(self.path)))

    def _host_ok(self) -> bool:
        # only pages from this editor (blocks other sites and DNS-rebinding tricks)
        host = (self.headers.get("Host") or "").split(":")[0]
        return host in ("127.0.0.1", "localhost")

    def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code: int = 200):
        self._send(code, json.dumps(obj, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def _err(self, msg: str, code: int = 400):
        self._json({"error": msg}, code)

    def do_GET(self):
        if not self._host_ok():
            return self._err("forbidden", 403)
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path in ("/", "/index.html"):
            return self._send(200, (UI / "index.html").read_bytes(), "text/html; charset=utf-8")
        if u.path in ("/editor.css", "/editor.js"):
            ctype = "text/css" if u.path.endswith("css") else "text/javascript"
            return self._send(200, (UI / u.path[1:]).read_bytes(), ctype + "; charset=utf-8")
        if u.path == "/api/posts":
            return self._json({"posts": list_posts(), "hugo": HUGO_PORT})
        if u.path == "/api/post":
            post = read_post(q.get("slug", [""])[0])
            return self._json(post) if post else self._err("no such post", 404)
        try:
            if u.path == "/api/backups":
                return self._json(list_backups(q.get("slug", [""])[0]))
            if u.path == "/api/backup":
                return self._json(read_backup(q.get("slug", [""])[0], q.get("id", [""])[0]))
        except ValueError as e:
            return self._err(str(e), 404)
        m = re.match(r"^/(photo|backup-photo)/([^/]+)/([^/]+)$", u.path)
        if m:
            kind, slug, name = m.group(1), unquote(m.group(2)), unquote(m.group(3))
            p = BLOG / slug / name if kind == "photo" else BACKUP / slug / name
            ok = PHOTO.match(name) if kind == "photo" else BACKUP_ID.match(name) and PHOTO.match(name.split("--", 1)[1])
            if SLUG.match(slug) and ok and p.is_file():
                ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
                return self._send(200, p.read_bytes(), ctype)
            return self._err("not found", 404)
        return self._err("not found", 404)

    def do_POST(self):
        # a custom header means a browser on another site cannot post here without a preflight we never answer
        if not self._host_ok() or self.headers.get("X-Choki") != "1":
            return self._err("forbidden", 403)
        u = urlparse(self.path)
        q = parse_qs(u.query)
        size = int(self.headers.get("Content-Length") or 0)
        if size > MAX_UPLOAD:
            return self._err("too large", 413)
        raw = self.rfile.read(size)
        try:
            if u.path == "/api/photo":
                slug = q.get("slug", [""])[0]
                name = add_photo(slug, unquote(self.headers.get("X-Filename") or "photo.jpg"), raw)
                return self._json({"name": name, "post": read_post(slug)})
            if u.path == "/api/hugo/restart":
                HUGO.restart()
                return self._json({"ok": HUGO.proc is not None})
            data = json.loads(raw or b"{}")
            if u.path == "/api/post":
                return self._json(save_post(data["slug"], data.get("title", ""), data["date"], data.get("body", "")))
            if u.path == "/api/new":
                return self._json(new_post(data.get("slug", ""), data.get("title", "")))
            if u.path == "/api/backup/photo":
                return self._json(restore_photo(data["slug"], data["id"]))
            if u.path == "/api/photo/delete":
                delete_photo(data["slug"], data["name"])
                return self._json(read_post(data["slug"]))
            if u.path == "/api/publish/check":
                return self._json(check_publish())
            if u.path == "/api/publish":
                out = publish(data.get("message", ""))
                HUGO.restart()  # the folder may have changed while syncing
                return self._json(out)
            if u.path == "/api/publish/status":
                return self._json(deploy_status(data.get("sha", "")))
        except PublishError as e:
            return self._err(str(e), 409)
        except (ValueError, KeyError) as e:
            return self._err(str(e))
        return self._err("not found", 404)


def port_open(port: int) -> bool:
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", port)) == 0


class Hugo:
    """The editor's own `hugo server` for the preview pane.

    Hugo 0.140 does not notice a photo added to a folder that already existed
    until it is restarted, so the editor restarts it after adding or deleting a
    photo (the site builds in well under a second)."""

    def __init__(self):
        self.proc: subprocess.Popen | None = None
        self.lock = threading.Lock()
        self.exe = shutil.which("hugo")

    def start(self):
        if not self.exe:
            return
        self.proc = subprocess.Popen(
            [self.exe, "server", "--port", str(HUGO_PORT), "--bind", "127.0.0.1", "--disableFastRender"],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.STDOUT,
        )
        for _ in range(100):  # wait until it answers (≤ 10 s)
            if port_open(HUGO_PORT) or self.proc.poll() is not None:
                break
            threading.Event().wait(0.1)

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        self.proc = None

    def restart(self):
        with self.lock:
            self.stop()
            self.start()


HUGO = Hugo()


def main():
    if port_open(HUGO_PORT):
        sys.exit(f"port {HUGO_PORT} is in use: is the editor already running?")
    print("starting the preview (hugo server) …")
    HUGO.start()
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    url = f"http://127.0.0.1:{PORT}/"
    print(f"choki editor: {url}   (Ctrl+C to stop)")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, webbrowser.open, [url]).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        HUGO.stop()


if __name__ == "__main__":
    main()
