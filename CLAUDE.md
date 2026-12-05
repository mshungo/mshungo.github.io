# mshungo.github.io 更新ルール

- サイトは Hugo。業績データは `data/publications.yaml`（論文・著書・その他・学位論文）、`data/talks.yaml`（発表）、`data/grants.yaml`（研究課題）。新しい順に先頭へ追加する。
- 掲載するのは確定情報のみ。採択前・未公表のものは載せない。
- 日付・書誌・会場はメール・PDF・researchmap の原文から転記する。推測で補わない。不明な項目は空欄のまま残し、PR本文に列挙する。
- 典拠どうしが食い違う場合は値を勝手に選ばず、PR本文に両方の値を挙げる。
- 掲載用の元データ（PDF・資料）は、ユーザーのPCの `C:\Users\mshun\Dropbox\Develop\mshungo` 以下に置かれたものだけを使う。論文PDFは `pdf\works\`、発表資料は `pdf\` に置く。ファイル名はリポジトリの `static/pdf/` 以下と同じにする。
- PDF は `static/pdf/works/` に半角英数字のファイル名で置き、`pdf:` に `/pdf/works/<ファイル名>` を書く。出版社の複製禁止表記がある版面は置かない。
- 人事・応募書類・他人の個人情報を含むファイルは参照しない。
- 変更は必ず作業ブランチから PR で出す。`master` へ直接 push しない。
- PR本文には各項目の根拠（メール件名・日付、ファイル名、researchmap）を記載する。
