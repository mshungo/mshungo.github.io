# mshungo.github.io

静的サイト。生成元は `_build/`（Python 3 標準ライブラリのみ）。

## 研究発表の追加

1. 資料 PDF を `pdf/` に置く。
2. `_build/site.json` の `posts` に1件追加する（`slug`, `title`, `date`(YYYY-MM-DD), `kind`, `event`, `venue`（省略可）, `files`）。
3. 本文を載せる場合は `_build/posts/<slug>.html` に HTML 断片を置く（省略可）。
4. `python3 _build/build.py` を実行し、生成物をコミットする。

About の本文は `_build/about.html` を編集する。
