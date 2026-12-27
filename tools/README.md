# 「文字のつづき」を更新する

**説明文の推敲は、各ページの `index.html` を直接編集して保存すれば完了です。** 原稿からHTMLを生成する工程はありません。見本の文章やルビを変えた場合は、[見本用フォントの更新](#見本用フォントの更新)が必要です。

## 普段の推敲

1. GitHub Desktop で `metasta.github.io` の `master` を開き、ほかの作業の変更を確認します。
2. 下表のファイルをテキストエディタで開きます。画面の文や見出しを検索して、該当する部分を直し、UTF-8で保存します。
3. GitHub Desktop の **Repository → Open in Terminal** でターミナルを開き、次の2行を実行します。

```sh
./site check
./site preview
```

4. Safari で下表の「確認」を開きます。保存のたびにページを再読み込みできます。画面を広くしたときと狭くしたときの改行、リンク先を確認したら、ターミナルで Control + C を押します。
5. GitHub Desktop の **Changes** で差分を確認します。変更内容ごとに **Commit to master**、公開する段階で **Push origin** を実行し、[公開ページ](https://metasta.github.io/back-in-type-continued/)で確認します。

| ページ | 編集するファイル（`back-in-type-continued/` の中） | 手元の表示 |
| --- | --- | --- |
| トップ | [index.html](../back-in-type-continued/index.html) | [確認](http://127.0.0.1:8080/back-in-type-continued/) |
| 青磁 | [seiji/index.html](../back-in-type-continued/seiji/index.html) | [確認](http://127.0.0.1:8080/back-in-type-continued/seiji/) |
| 馬酔木 | [asebi-mincho/index.html](../back-in-type-continued/asebi-mincho/index.html) | [確認](http://127.0.0.1:8080/back-in-type-continued/asebi-mincho/) |
| 長雨 | [nagame/index.html](../back-in-type-continued/nagame/index.html) | [確認](http://127.0.0.1:8080/back-in-type-continued/nagame/) |
| 長雨の手引き | [nagame/guide/index.html](../back-in-type-continued/nagame/guide/index.html) | [確認](http://127.0.0.1:8080/back-in-type-continued/nagame/guide/) |

ターミナルを別に開いたときは、先に `cd ~/Developer/metasta.github.io` を実行します。`./site` だけでコマンドの一覧が出ます。どのコマンドでもコミットや公開は行いません。

## HTMLを直すときの目印

- `<main` から本文です。`<!--` で始まるコメントに章名や注意点があります。自動整形はオフにします。ルビや縦組み、試し書きの文例では、改行や空白も表示に影響します。
- 版番号や字数だけを `<span data-font-value="version">2.008</span>` などで囲んであります。この部分はひとまとまりで移動できます。前後の文章や単位は自由に直せます。馬酔木の収録範囲へのリンクでは、`data-font-title` の付いたタグの `title` 内に字数を一つ残します。
- `font-feature-end` は行末で分けたくない語句を囲む指定です。推敲に合わせて範囲を調整します。「機能」の本文は各見出しの下にあります。見本の字形は `samp` の中に配布版から自動で組み込みます。コピー欄の `hidden` 付きの字数は、一覧と配布版の照合に必要です。
- `cover-font`、`specimen-paths`、`theme-payload` の長いデータはそのまま残します。本文と別に、検索結果や共有時の説明を直す場合は、冒頭の `description` と `og:description` を確認します。
- `./site check` は通信せず、タグの対応、サイト内リンク、版番号と配布先の対応、VS一覧の件数、扉の埋め込みデータなどを点検します。外部のリンク先や見本の欠字、配布版の収録字数との一致は、この確認だけでは判定できません。

## 長雨の紹介と導入

- **説明文や手引き**は上表のHTMLを編集します。引用文やルビを直した場合は下表の `./site update seiji` も実行します。
- **テーマだけの更新**は[長雨の更新と公開](https://github.com/metasta/nagame/blob/master/docs/release.md)を参照してください。正式版の公開後に導入欄の配信内容が更新されます。このサイトの変更は不要です。
- **通信障害用の予備コード**は別に管理します。手元のプレビューでは長雨の配信元が別のため、予備コードの注意が出ます。通常の配信は[公開ページの導入欄](https://metasta.github.io/back-in-type-continued/nagame/#install)で確認します。

| 必要な作業 | コマンド |
| --- | --- |
| 最新の配布ZIPと配信内容を照合し、予備コードの版を確認 | `./site verify nagame` |
| 照合後に予備コードを更新 | `./site update nagame` |

いずれも `curl` とインターネット接続が必要です。予備コードの更新時は `nagame/index.html` と `nagame/nagame-theme.txt` の両方をコミットしてプッシュします。フォント用の `./site update all` には予備コードの更新は含みません。

## 見本用フォントの更新

次の場合は、保存後に表のコマンドを一つ実行します。**見本の文章だけを変えた場合も、取得するのは GitHub の最新の正式版です。** 公開予定の版に **Latest** が付いているか確認します。青磁では [Publish Web Fonts](https://github.com/metasta/seiji-fonts/actions/workflows/publish-webfonts.yml) の完了を待ちます。

| 更新のきっかけ | 実行するコマンド |
| --- | --- |
| [馬酔木の新版](https://github.com/metasta/asebi-mincho/releases/latest)、扉の歌・仮名序・ルビ・試し書きの文例の変更 | `./site update asebi` |
| [青磁の新版](https://github.com/metasta/seiji-fonts/releases/latest)、青磁の扉・組見本・ルビ・試し書きの文例、長雨の紹介ページの見本文やルビの変更 | `./site update seiji` |
| 両方を一度に更新 | `./site update all` |

更新と再検証が続けて実行されます。最初に変更ファイルの一覧が出ても、**再検証で「変更なし」**と出て最後の点検まで通れば完了です。照合だけなら `./site verify all` を使用します。対象を `asebi` または `seiji` に絞ることもできます。

続いて `./site preview` で扉、試し書き、ダウンロード先を確認します。青磁を更新したら長雨の見本も確認します。GitHub Desktop では、新規のフォントや文字情報のファイルも含めてコミットします。旧版のファイルは自動削除されません。

- 普段の確認には Python 3.9 以降、フォント処理には加えて `uv` と `curl` が必要です。必要なライブラリは `uv` で自動取得します。
- 固定の字形見本の差し替え、更新が途中で止まった場合、旧ファイルの整理は[フォント更新の詳細](fonts/README.md)を参照してください。再検証で止まった場合は書き込み済みの変更を確認し、原因が解消するまで公開を保留します。
