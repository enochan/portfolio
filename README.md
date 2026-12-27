# portfolio

榎本大貴（株式会社LITALICO 執行役員／LITALICO研究所 所長／AI統括部長、任意団体「みんなのアクセス」代表）の個人ポートフォリオサイトです。

公開予定のURL: https://denomoto.ai/

このリポジトリは、データファイルを編集してプルリクエストで更新する構成です。管理画面や外部 CMS はありません。初めて訪れた人が、短い移動で「誰で、何を考え、何をしてきたか」を追えるようにしています。

## 構成

| 場所 | 内容 |
| --- | --- |
| `data/site.json` | プロフィール、顔写真、考え、テーマ、リンク、学歴、所属学会、空でも持てるプロダクト・紹介したい本・ミニアプリ、`llms.txt` 用の文章 |
| `public/` | 顔写真など、公開してよい静的ファイル。`_headers` もここ |
| `events.json` | 活動と経歴。テーマの言葉は各項目の `keywords` に付ける |
| `works.json` | 研究業績（論文・特許・受賞・書籍）。代表は `featured: true`。テーマの言葉は `keywords` |
| `src/index.template.html` | トップページのテンプレート。本文はビルド時にデータから入れる |
| `src/archive.template.html` | 活動と研究の全件ページ。種類別の絞り込みを残す |
| `scripts/build.mjs` | データから `dist/index.html`、`dist/archive/index.html`、`dist/llms.txt` を作る |
| `scripts/validate.py` | データの書き間違いと、生成結果を確認する |
| `src/worker.js` | Cloudflare Workers の入口。いまは静的ファイルを返し、`/api/` は後から足す場所 |
| `wrangler.jsonc` | Worker 名、アカウント、独自ドメイン `denomoto.ai`、配信する `dist/` |
| `dist/` | ビルド結果。公開サイトに出すのはこの中だけ。Git には入れない |
| `favicon.ico` / `apple-touch-icon.png` | ファビコンとホーム画面用アイコン |
| `public/_headers` | `llms.txt` と JSON を UTF-8 で返すための配信ヘッダー。ビルド時に `dist/` へ入る |

`README.md`、`wrangler.jsonc`、`package.json`、テンプレート、検証スクリプト、`data/site.json` は `dist/` に入らないので、公開サイトからは見えません。

ページの URL（canonical、OGP、`llms.txt`）は `https://denomoto.ai/` です。全件は `https://denomoto.ai/archive/` です。問い合わせフォームは、これまでどおり FormSubmit を使います。

## ローカルでの確認

Node.js と Python 3 が必要です。

```sh
npm install
npm run check
python3 -m http.server 8000 --directory dist
```

ブラウザで http://localhost:8000/ と http://localhost:8000/archive/ を開きます。`npm run check` はビルドと検証をまとめて実行します。

配信される HTML には本文が入っているので、JavaScript が無効でもプロフィール、考え、テーマごとの一覧、直近の活動、研究、経歴、全件を読めます。テーマの切り替え、グラフ表示、メニュー、絞り込み、予定の移動、フォームの入力チェックは JavaScript を使います。

## コンテンツの追加・修正

事実の文言は、確認できたものだけを書きます。同じ実績を複数のファイルに書きません。テーマの言葉は、項目の内容に合わせて付けます。

1. 変えるファイルを編集します。
2. `npm run check` を実行し、エラーが出たら直します。
3. ブランチを切ってコミットし、プルリクエストを作ります。`main` へ直接は push しません。
4. 表示を確認してからマージします。公開は、下のデプロイ手順で行います。

### 今後の予定や活動を足す

`events.json` に 1 件足すだけで足ります。`index.html` や `llms.txt` を手で直す必要はありません。

配列の中にオブジェクトを 1 つ追加します。並び順は自由です。表示時に日付の新しい順になります。

```json
{"date": "2026-12-10", "type": "talk", "label": "登壇", "title": "タイトル", "detail": "会場や主催", "keywords": ["AI"]}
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
| `keywords` | 任意 | `data/site.json` の `themes` にある語。項目の内容に合わせて付ける |

Asia/Tokyo の今日より後の日付は、トップでは「今後の予定」に、全件ページでは「これから」に移り、予定のバッジが付きます。日付が過ぎると、データを書き換えなくても通常の並びに戻ります。トップの直近の活動は、予定を除いた新しい順の5件です。経歴はトップの経歴欄と、全件ページのタイムラインに出ます。

### 研究業績を足す

`works.json` に、題名を確認できたものだけ追加します。学会発表の全件は複製しません。正本は [researchmap](https://researchmap.jp/denomoto) です。

- 論文・受賞・書籍は `type`、`year`、`title`
- 特許は `type`、`number`、`title`
- 任意: `venue`、`people`、`work`、`note`、`reviewed`、`lang`、`keywords`、`featured`

トップの「代表的な研究」は、`featured: true` の業績です。1件も指定がなければ、年の新しい順に数件出します。特許に年がない場合は、新しい順の後ろになります。

執筆に関わった本は `type` が `book` の業績です。紹介したい本は `data/site.json` の `recommendedBooks` に分けて書きます。空のあいだ、紹介したい本の欄は出ません。

特許の件数を変えたときは、`data/site.json` の `worksIntro` と `llms.patents` に書いてある件数も合わせてください。検証が不一致を検出します。全件ページの案内は短い `worksGuide` です。

### テーマを直す

`data/site.json` の `themes` に4〜6語を書きます。各項目の `keywords` は、この一覧にある語だけ使えます。内容に合わせて付け、文字列が本文にあるかだけでは決めません。実績の一覧を別ファイルへ複製しません。該当が0件のテーマは、データには残し、テーマ検索のボタンと結果には出しません。`recommendedBooks` に項目を足すと、「読書・勉強」から探せます。分担執筆の本には「読書・勉強」を付けません。

### プロダクト、紹介したい本、ミニアプリ

`data/site.json` に配列で持ちます。空のあいだ、トップの欄は出ません。プロダクトが空のあいだ、ヘッダーの「プロダクト」も出ません。ミニアプリ自体は、このリポジトリでは作りません。

```json
"products": [
  {"name": "名称", "role": "役割", "description": "説明"}
]
```

```json
"apps": [
  {"name": "名称", "url": "https://example.com/", "description": "短い説明"}
]
```

### プロフィールやリンクを直す

`data/site.json` を編集します。ページの文章と `llms.txt` の文章は、このファイルから作られます。`llms.txt` を手で同期する必要はありません。冒頭の外部リンクは `heroLinks`、リンク欄は `links` です。同じ URL を重ねて書きません。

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
- テーマは一覧が基本です。同じ選択のまま、小さなグラフに切り替えられます。グラフでは、選んだテーマの周囲が開きます。端末の「動きを減らす」設定では静止します。
- 全件ページの絞り込みはラジオボタンです。件数は画面に出ます。
- 最初の明暗は OS の設定に従います。フッターのボタンで固定でき、「端末の設定に戻す」で戻せます。
- 「このサイトで守っていること」はフッターで開閉します。
- 文字は 14px 以上です。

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

7. 出力された URL と https://denomoto.ai/ を開き、トップ、https://denomoto.ai/archive/ 、`https://denomoto.ai/llms.txt` が表示されることを確認します。
8. 問題があれば、Cloudflare の Workers の画面から直前のバージョンへ戻せます。

`wrangler deploy` は `dist/` だけを配信します。独自ドメイン `denomoto.ai` は `wrangler.jsonc` の Custom Domain 設定で結びます。デプロイ時に Cloudflare が DNS と証明書を用意します。すでに別の DNS レコードが `denomoto.ai` にある場合は、デプロイ前に Cloudflare の DNS 画面で内容を確認してください。

GitHub Pages（https://enochan.github.io/portfolio/）は、独自ドメインへ切り替えたあと、リポジトリの Settings → Pages で止めてください。止めるまでは、古い公開が残ることがあります。

問い合わせフォームや、後から足すサーバー処理は、`src/worker.js` の `/api/` 以下に追加します。静的ファイルの配信はそのまま使えます。
