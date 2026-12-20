# 「文字のつづき」のフォント更新

馬酔木明朝・青磁の正式版を公開したら、紹介ページの見本、試し書き、収録字数、ダウンロード先を同じ版に揃えます。紹介文や見本の文章は、掲載内容を見直すときだけ編集します。

## 新版を反映する

1. [馬酔木明朝](https://github.com/metasta/asebi-mincho/releases/latest)または[青磁](https://github.com/metasta/seiji-fonts/releases/latest)で、目的の版に **Latest** が付いていることを確認します。先行版は対象外です。
2. 青磁は [Publish Web Fonts](https://github.com/metasta/seiji-fonts/actions/workflows/publish-webfonts.yml) の完了を待ちます。試し書きには、紹介する版と同じ版のWebフォントが必要です。
3. GitHub Desktop で `metasta.github.io` の `master` を開き、作業中の変更が更新対象と重ならないことを確認します。
4. ターミナルでリポジトリの直下に移動します。以下は Mac で `uv` と `curl` を使う手順です。

```sh
cd ~/Developer/metasta.github.io
```

更新対象に応じて、次のうち一つを実行します。初回は `uv` で Python 3.13 と必要なライブラリを自動で取得します。

| 更新対象 | コマンド |
| --- | --- |
| 馬酔木明朝 | `uv run --python 3.13 --with-requirements tools/fonts/requirements.txt tools/fonts/update.py asebi` |
| 青磁 | `uv run --python 3.13 --with-requirements tools/fonts/requirements.txt tools/fonts/update.py seiji` |
| 両方 | `uv run --python 3.13 --with-requirements tools/fonts/requirements.txt tools/fonts/update.py all` |

画面にリリースのタグ、ZIP名、変更したファイル名が出ます。すべて一致した場合は「変更なし」と出ます。コミットとプッシュは手動です。

手元に正式版のZIPがある場合は、`asebi` または `seiji` の後に `--zip ZIPのパス` を追加できます。ZIPの照合と資料の確認にはインターネット接続が必要です。

## 公開前の確認

更新後に次のコマンドを実行し、「変更なし」と出ることを確認します。対象を一方に絞る場合は、末尾の `all` を `asebi` または `seiji` に変更します。`verify.py` はファイルを書き換えません。

```sh
uv run --python 3.13 --with-requirements tools/fonts/requirements.txt tools/fonts/verify.py all
```

リポジトリの直下で次のコマンドを実行し、Safari で見本を開きます。確認後はターミナルで Control + C を押して終了します。

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

- [馬酔木明朝](http://127.0.0.1:8080/back-in-type-continued/asebi-mincho/)と[青磁](http://127.0.0.1:8080/back-in-type-continued/seiji/)で、扉と組見本を確認します。試し書きに「弁解　弁当　余」を入力し、「VS付きの字をコピー」から「余」を末尾に追加します。縦組みと横組みで「弁」の書き分けと「餘」「余」の違いを確認します。青磁は6枠とも確認します。
- 収録字数と版番号、ダウンロード先、資料のリンク先を確認します。見出しへのリンクは、目的の見出しまで移動するかも確かめます。
- 青磁を更新した場合は、馬酔木明朝の末尾にある青磁へのリンクと、[長雨の紹介ページ](http://127.0.0.1:8080/back-in-type-continued/nagame/)の見本も確認します。長雨のテーマ本体は別のリポジトリで配信するため、ローカルサーバーでは導入欄のコード取得に失敗する場合があります。

GitHub Desktop で差分を確認し、新しい WOFF2 と文字情報の JavaScript を含めてコミットします。プッシュ後に[公開ページ](https://metasta.github.io/back-in-type-continued/)でも試し書きを確認します。

## 生成元と更新範囲

- 馬酔木明朝は配布ZIPのOTFから試し書き用の全収録版と見本用の2本を作成します。
- 青磁は見本用の6本を作成します。試し書きと長雨の見本は[青磁の配信目録](https://metasta.github.io/seiji-fonts/web/latest.json)にある版別の全収録版を参照します。各ファイルのハッシュを目録と照合し、フォント内の各テーブルを元のOTFと比較します。青磁の配信先には直近3版が残るため、新版の公開ごとに紹介ページを更新します。長雨の配布テーマは変更しません。
- 漢字の字数は配布ZIPの「収録漢字.txt」から、青磁の漢字以外の字数は「収録非漢字.txt」から集計します。試し書きの収録文字、異体字シーケンス、文脈による字形の切替規則は各OTFから取得します。
- 見本の本文やルビを編集したときも同じ更新コマンドを実行します。見本の構成やCSSのクラスを変えた場合は、[見本の文字を集める処理](webfonts.py)も確認します。

## 更新が止まった場合

ファイルの書き込みは、指定した全製品の生成と照合が済んでから始まります。

| 状況 | 対処 |
| --- | --- |
| 青磁の配信目録に対象版がない | 配信処理と対象タグを確認し、公開完了後に再実行します。 |
| ZIPやWOFF2のハッシュが一致しない | 配布ファイルと公開元を確認します。同じ版のファイルを差し替えた場合は、版を改めて再公開する必要があります。 |
| VS付きの字やライセンスに差がある | 配布版の資料と照合し、コピー欄やライセンスを確認してから再実行します。 |
| 資料や生成物へのリンクが見つからない | リンク先の移動、HTMLやCSSの構造の変更を確認します。 |
| 実行中に対象ファイルが変わった | 別の作業の変更を確認してから再実行します。 |

## 旧ファイルの整理

`verify.py` は、製品を一つに絞った場合も「文字のつづき」全体を点検します。対象は HTML、CSS、JavaScript と長雨のテーマ本文に直接記載した、サイト内の WOFF2 と試し書き用の文字情報（`*-coverage*.js`）へのリンクです。

- 「参照先がありません」と出た場合は、表示されたファイルでリンク先を修正するか、欠けたファイルを復元してから再度検証します。
- 「サイト内に参照なし（要確認）」と出たファイルは、整理の候補です。外部サイトからの参照やプログラムで組み立てたURLは検出できないため、自動削除はしません。

削除の前に、長雨の配布版・比較用HTMLの参照先を確認します。長雨の正式版 v2026.12.17 と現行の比較用HTMLは、[青磁の配信用CSS](https://metasta.github.io/seiji-fonts/web/latest.css)を参照します。旧URLを直接指定した開発版や過去の比較用HTMLで当時の表示を再現する場合は、削除前のコミット `5d26590` から青磁0.500・0.900の該当ファイルを取得し、手元で参照先を変更します。

## ツールのテスト

ツールを変更したときは、次のテストも実行します。テスト中はGitHubに接続しません。

```sh
uv run --python 3.13 --with-requirements tools/fonts/requirements.txt python -m unittest discover -s tools/fonts
```
