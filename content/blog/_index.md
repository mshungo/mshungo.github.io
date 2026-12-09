---
title: "blog"
outputs: ["html", "rss"]   # the blog page itself: no card.html (only the posts get one)
# 記事フォルダに置いた写真の元ファイル（EXIF・位置情報つき）は公開しない。縮小・再エンコードした版だけを出す。
cascade:
  build:
    publishResources: false
  # each post also gets card.html: the post alone, full screen (layouts/blog/single.card.html)
  outputs: ["html", "card"]
---
