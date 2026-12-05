# mshungo.github.io

研究業績サイト（`/` フランス語、`/en/` 英語、日本語は小さく併記）。生成元は `_build/`（Python 3 標準ライブラリのみ）。

## 更新手順

1. `_build/site.json` を編集する。
   - `profile`: 略歴（`fr` / `en` / `ja`）。空なら非表示。
   - `sections[].items`: 業績1件 = `{"year", "fr", "en", "ja"(任意), "url"(任意: DOI等), "page"(任意: 資料ページ)}`。
     項目が0件のセクションは表示されない。
   - `pages`: PDF 資料ページ（例 `/blog/guillevic/`）。PDF は `pdf/` に置く。
2. `python3 _build/build.py` を実行し、生成物をコミットする。



## ローカルプレビュー

```
./_build/preview.sh   # ビルドして http://localhost:8000/ で配信（ポート変更: PORT=8080 ./_build/preview.sh）
```
