# 研究業績更新 仕様書（mshungo.github.io）v2

この仕様書を受け取ったら、確認を求めずに直ちに「手順1」から実行せよ。
定期実行（スケジュール）は作らない。2回目以降は、ユーザーの指示（§7）で起動する。

## 方針
- 漏れゼロ：どれか1つの典拠にある業績は、サイトに載せるか、除外理由付きでPR本文に挙げる。黙って落とすことはしない。
- 積極リンク：各業績に、公開されている本文・DOI・リポジトリ・出版社ページ・発表資料のリンクを付ける。
- 自分でPDFを置くのは、権利上問題のないものだけ。公式の公開版があれば、それへのリンクを優先する。

## 0. 前提
- 作業フォルダ：C:\Users\mshun\Dropbox\Develop\mshungo
- リポジトリ：https://github.com/mshungo/mshungo.github.io（master への push で GitHub Actions がデプロイ）
- データ：data/publications.yaml（papers / books / others / theses）、data/talks.yaml、data/grants.yaml

## 1. 初期化（初回のみ。完了済みの項目は飛ばす）
1-1. `git --version` と `gh auth status` を実行する。git が無い、または GitHub 未認証なら停止して報告する。
1-2. 作業フォルダが git 作業コピーでなければ、作業コピーにする。既存ファイルは消さない。
     `git init` → `git remote add origin https://github.com/mshungo/mshungo.github.io` → `git fetch origin` → `git checkout -t origin/master`
     master に hugo.toml が無ければ（PR #1 未マージ）、停止して報告する。
1-3. 旧 `pdf\` を `static\pdf\` とハッシュで照合する。すべて一致すれば `pdf\` を削除する。一致しないファイルは `_inbox\` へ移す。
1-4. `_inbox\` と `_inbox\_done\` を作り、`.gitignore` に `_inbox/` を追加する。
1-5. この仕様書の全文を `docs/update-spec.md` として保存する。
     CLAUDE.md を次の2行に置き換える。
     「業績更新は docs/update-spec.md に従う。」
     「master へ直接 push せず、必ず PR で出す。」
1-6. リンク表示に対応させる。全区分の項目に任意キー `links:`（`- label: … / url: …` の配列）を追加できるようにし、
     layouts/partials と layouts/_default/publications.html を修正して、各項目の末尾に [label] リンクを並べる。
     既存の `pdf:` もそのまま表示する。
1-7. `hugo version` を確認する。無ければ `winget install Hugo.Hugo.Extended` を試す。失敗しても続行する。

## 2. 典拠の収集（全件監査。初回と §7「監査」で実行）
次の典拠をすべて当たる。取得に失敗した典拠は「未照合」としてPR本文に必ず書く。
2-1. researchmap：https://researchmap.jp/mshungo の各業績欄。各業績の添付ファイル（attachment_file）とURL欄も取得する。
     取得できなければ、`_inbox\` 内の researchmap エクスポート（xlsx/csv）を使う。
2-2. KAKEN（https://kaken.nii.ac.jp）：研究者名「森田俊吾」の研究課題と研究成果（論文・発表）。課題番号ページのURLも取得する。
2-3. CiNii Research（https://cir.nii.ac.jp）：「森田 俊吾」「MORITA Shungo」で論文・図書を検索する。
     同姓同名を除くため、所属（東京大学・奈良女子大学）や主題（フランス詩・メショニック）で本人かを確認する。
     DOI と、J-STAGE・機関リポジトリのURLを取得する。
2-4. 奈良女子大学学術情報リポジトリと東京大学学術機関リポジトリ（UTokyo Repository）で、本人論文の公開PDFのURLを探す。
2-5. Gmail：
     - `label:サイト掲載候補` の全件
     - `(採択 OR 掲載 OR 刊行 OR 登壇 OR 発表 OR 招待 OR acceptance OR publication OR colloque OR journée) newer_than:2y` のうち、本人の業績に関わるもの
     いずれもスレッドを全文で読む。プログラムや出版社ページのURLがあれば控える。
2-6. `_inbox\` の全ファイル。PDFは1ページ目と最終ページで、誌名・号・頁・年月・複製に関する表記を確認する。
2-7. 対照表を作る。各業績について、典拠ごとの有無と、サイトでの掲載状況（未掲載／掲載・値一致／掲載・値相違）を一覧にし、`_inbox\audit-YYYYMMDD.csv` に保存する。

## 3. 更新
3-1. 対照表で「未掲載」の業績は、すべて次のどちらかにする。
     (a) 該当YAMLの該当区分に、日付順を保って追加する。
     (b) PR本文の「除外」に理由付きで記載する。理由は、未確定、本人でない、重複などに限る。
3-2. 値は典拠の原文から転記する。推測で補わない。不明な項目は空文字にする。
3-3. 典拠どうしの値が食い違う場合は、既存の値を書き換えない。PR本文に、両方の値と典拠を挙げる。
3-4. リンク：各業績に、見つかったものをすべて `links:` で付ける。優先順は次のとおり。
     DOI → 公式の公開PDF（J-STAGE・リポジトリ）→ 出版社・叢書ページ → CiNii → 学会・研究会のプログラムページ → researchmap 添付資料 → KAKEN 課題ページ
     リンク先が開けることを確認する。開けないものは付けず、PR本文に記載する。
3-5. 自前でPDFを置くのは、次の条件を満たすものだけ。
     - 本人作成の発表資料（レジュメ・スライド）、または公式の公開版がない本人論文
     - PDFに出版社の複製禁止表記がない
     置く場合は `static/pdf/works/`（論文）または `static/pdf/talks/`（発表資料）に、英数字のファイル名で置く。原本は `_inbox\_done\` へ移す。
     公式の公開版がある論文は、PDFを置かずにリンクだけにする。
3-6. 次のものは参照しない。
     - 人事・応募書類（Documents\p-Univ\人事・雇用 を含む）
     - 他人の個人情報
     - 研究課題の配分額

## 4. 確認と提出
4-1. Hugo があれば `hugo --gc --minify` でビルドし、エラーと警告が0件であることを確認する。
4-2. 作業ブランチ `update/YYYYMMDD` に commit して push し、`gh pr create --base master` で PR を作る。PR本文には次の7点を書く。
     - 追加した業績と、その典拠
     - 追加したリンクの件数と内訳
     - 典拠どうしの食い違い
     - 除外した業績と理由
     - 未照合の典拠
     - researchmap 側に未登録の業績
     - リンク切れ・取得できなかったリンク
4-3. PR の Actions の結果を待って報告する。マージはしない。

## 5. 報告の形式（各1行）
- 監査した業績の総数
- 新規追加の件数
- リンク追加の件数
- 食い違いの件数
- 除外の件数
- 未照合の典拠
- PR の URL
- ビルドの成否

## 7. 2回目以降の指示（ユーザーが出す）
- 「監査」：§2〜4 を全部実行する。
- 「更新：<期間や内容>」：指定範囲だけ §2〜4 を実行する。ただし §2-1（researchmap）と §2-7（対照表）は毎回必ず実行する。
- 「追加：<業績の情報や _inbox のファイル>」：その業績だけを §3〜4 で処理する。
- 「リンク整備」：§3-4 と §3-5 だけを、全業績を対象に実行する。
