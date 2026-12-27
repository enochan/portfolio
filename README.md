# portfolio

榎本大貴（株式会社LITALICO 執行役員／LITALICO研究所 所長／AI統括部長、任意団体「みんなのアクセス」代表）の個人ポートフォリオサイトです。

公開予定のURL: https://denomoto.ai/

このリポジトリは、データファイルを編集してプルリクエストで更新する構成です。管理画面や外部 CMS はありません。

## 構成

| 場所 | 内容 |
| --- | --- |
| `data/site.json` | プロフィール、顔写真の指定、AI活用の3つのレイヤー、現在の役割、リンク、学歴、所属学会、サイトの説明文、`llms.txt` 用の文章 |
| `public/` | 顔写真など、公開してよい静的ファイル。`_headers` もここ |
| `events.json` | タイムラインの全項目（登壇・講座、執筆・インタビュー、経歴、今後の予定） |
| `works.json` | 研究業績（論文・特許・受賞・書籍）。題名を確認できたものだけ |
| `src/index.template.html` | ページのテンプレート。見た目と操作の JavaScript を含む。本文はビルド時にデータから入れる |
| `scripts/build.mjs` | データから `dist/index.html` と `dist/llms.txt` を作る |
| `scripts/validate.py` | データの書き間違いと、生成結果を確認する |
| `src/worker.js` | Cloudflare Workers の入口。いまは静的ファイルを返し、`/api/` は後から足す場所 |
| `wrangler.jsonc` | Worker 名、アカウント、独自ドメイン `denomoto.ai`、配信する `dist/` |
| `dist/` | ビルド結果。公開サイトに出すのはこの中だけ。Git には入れない |
| `favicon.ico` / `apple-touch-icon.png` | ファビコンとホーム画面用アイコン |
| `public/_headers` | `llms.txt` と JSON を UTF-8 で返すための配信ヘッダー。ビルド時に `dist/` へ入る |

`README.md`、`wrangler.jsonc`、`package.json`、テンプレート、検証スクリプト、`data/site.json` は `dist/` に入らないので、公開サイトからは見えません。

ページの URL（canonical、OGP、`llms.txt`）は `https://denomoto.ai/` です。問い合わせフォームは、これまでどおり FormSubmit を使います。

## ローカルでの確認

Node.js と Python 3 が必要です。

```sh
npm install
npm run check
python3 -m http.server 8000 --directory dist
```

ブラウザで http://localhost:8000/ を開きます。`npm run check` はビルドと検証をまとめて実行します。

配信される HTML には本文が入っているので、JavaScript が無効でもプロフィール、タイムライン、研究業績を読めます。絞り込み、予定の「これから」への移動、フォームの入力チェックは JavaScript を使います。

## コンテンツの追加・修正

事実の文言は、確認できたものだけを書きます。同じ項目を複数のファイルに書きません。

1. 変えるファイルを編集します。
2. `npm run check` を実行し、エラーが出たら直します。
3. ブランチを切ってコミットし、プルリクエストを作ります。`main` へ直接は push しません。
4. 表示を確認してからマージします。公開は、下のデプロイ手順で行います。

### 今後の予定や活動を足す

`events.json` に 1 件足すだけで足ります。`index.html` や `llms.txt` を手で直す必要はありません。

配列の中にオブジェクトを 1 つ追加します。並び順は自由です。表示時に日付の新しい順になります。

```json
{"date": "2026-12-10", "type": "talk", "label": "登壇", "title": "タイトル", "detail": "会場や主催"}
```

| キー | 必須 | 内容 |
| --- | --- | --- |
| `date` | 必須 | 登壇・執筆は `YYYY-MM-DD`。経歴で月までしか分からないときは `YYYY-MM` |
| `type` | 必須 | `talk`（登壇・講座）、`write`（執筆・インタビュー）、`career`（経歴） |
| `label` | 必須 | バッジの文字（例：`登壇`、`講義`、`研修`、`執筆`、`インタビュー`、`経歴`） |
| `title` | 必須 | タイトル |
| `detail` | 任意 | タイトル下の補足 |
| `media` | 任意 | 日付の横の媒体名 |
| `url` | 任意 | 指定するとタイトルがリンクになる |
| `dateLabel` | 任意 | 画面の日付表記を通常と変えるときだけ（例：`2017年3月〜`） |

Asia/Tokyo の今日より後の日付は、閲覧時に「これから」へ移り、予定のバッジが付きます。日付が過ぎると、データを書き換えなくても年の中へ移ります。

### 研究業績を足す

`works.json` に、題名を確認できたものだけ追加します。学会発表の全件は複製しません。正本は [researchmap](https://researchmap.jp/denomoto) です。

- 論文・受賞・書籍は `type`、`year`、`title`
- 特許は `type`、`number`、`title`
- 任意: `venue`、`people`、`work`、`note`、`reviewed`、`lang`

特許の件数を変えたときは、`data/site.json` の `worksIntro` と `llms.patents` に書いてある件数も合わせてください。検証が不一致を検出します。

### プロフィールやリンクを直す

`data/site.json` を編集します。ページの文章と `llms.txt` の文章は、このファイルから作られます。`llms.txt` を手で同期する必要はありません。

### 顔写真を足す

今は写真がありません。`photo.src` が空のあいだ、公開ページには写真の枠も仮画像も出ません。

1. 画像ファイルを `public/` に置きます。使える拡張子は `jpg`、`jpeg`、`png`、`webp` です。ファイル名は英数字、`.`、`_`、`-` だけにします。例: `public/profile.jpg`
2. `data/site.json` の `photo` を書きます。

```json
"photo": {
  "src": "profile.jpg",
  "alt": "榎本大貴"
}
```

3. `npm run check` を実行します。`src` に書いたファイルが `public/` にないとき、または `alt` が空のときはエラーになります。
4. 表示を確認し、プルリクエストで更新します。

写真を外すときは、`src` と `alt` を空文字に戻します。ダミーの人物画像は置かないでください。

## 表示のされ方

- 「今日」は Asia/Tokyo の日付です。
- 絞り込みはラジオボタンです。件数は画面に出ます。
- 最初の明暗は OS の設定に従います。ヘッダーのボタンで固定でき、「端末の設定に戻す」で戻せます。
- 端末の「動きを減らす」設定では、アニメーションを止めます。

## 榎本さんがデプロイする手順

このリポジトリの変更だけでは公開されません。次の作業は、内容を確認したあと、榎本さんご自身で行ってください。

事前に確認すること:

- Cloudflare アカウント `f40933bfdfe865ca7d80c0a23d7aacb7` にログインできること
- ドメイン `denomoto.ai` が、そのアカウントの Cloudflare ゾーンとして有効であること（ネームサーバーが Cloudflare を向いていること）
- 手元に Node.js があること

手順:

1. このリポジトリを取得し、対象のブランチまたはマージ後の `main` に切り替えます。
2. 依存関係を入れます。

```sh
npm install
```

3. ビルドと検証をします。

```sh
npm run check
```

4. Cloudflare にログインします。表示に従ってブラウザで許可します。トークンをチャットやリポジトリに書かないでください。

```sh
npx wrangler login
npx wrangler whoami
```

5. `whoami` のアカウント ID が `f40933bfdfe865ca7d80c0a23d7aacb7` であることを確認します。
6. デプロイします。

```sh
npx wrangler deploy
```

7. 出力された URL と https://denomoto.ai/ を開き、プロフィール、タイムライン、研究業績、`https://denomoto.ai/llms.txt` が表示されることを確認します。
8. 問題があれば、Cloudflare の Workers の画面から直前のバージョンへ戻せます。

`wrangler deploy` は `dist/` だけを配信します。独自ドメイン `denomoto.ai` は `wrangler.jsonc` の Custom Domain 設定で結びます。デプロイ時に Cloudflare が DNS と証明書を用意します。すでに別の DNS レコードが `denomoto.ai` にある場合は、デプロイ前に Cloudflare の DNS 画面で内容を確認してください。

GitHub Pages（https://enochan.github.io/portfolio/）は、独自ドメインへ切り替えたあと、リポジトリの Settings → Pages で止めてください。止めるまでは、古い公開が残ることがあります。

問い合わせフォーム、訪問者のメモ、ミニアプリなどを足すときは、`src/worker.js` の `/api/` 以下に処理を追加します。静的ファイルの配信はそのまま使えます。
