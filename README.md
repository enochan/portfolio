# portfolio

榎本大貴（株式会社LITALICO 執行役員／LITALICO研究所 所長／AI統括部長、任意団体「みんなのアクセス」代表）の個人ポートフォリオサイトです。

公開URL https://denomoto.ai/

このリポジトリは、データファイルを編集してプルリクエストで更新する構成です。管理画面や外部 CMS はありません。初めて訪れた人が、短い移動で「誰で、何を考え、何をしてきたか」を追えるようにしています。トップの活動欄では、活動と研究を日付の新しい順に混ぜて出します。

## 構成

| 場所 | 内容 |
| --- | --- |
| `data/site.json` | プロフィール、顔写真、考え、関心のある分野、リンク、学歴、所属学会、空でも持てるプロダクト・紹介したい本・ミニアプリ、`llms.txt` 用の文章 |
| `data/ruby-dict.json` | ルビの読みの上書き。人名や用語を直すときに使う |
| `public/` | 顔写真など、公開してよい静的ファイル。`_headers` もここ |
| `events.json` | 活動、製作、経歴 |
| `works.json` | 研究業績（論文・特許・受賞・書籍）。代表は `featured: true` |
| `src/index.template.html` | トップページのテンプレート。本文はビルド時にデータから入れる |
| `src/archive.template.html` | 活動と研究の全件ページ。種類別の絞り込みを残す |
| `src/header.html`、`src/footer.html`、`src/settings.html` | 共通のナビ、フッター、表示設定。ページ別のリンクは `*-footer.html` |
| `src/activity.js` | ビルド時とブラウザーで共通の日付判定と、予定の移動 |
| `src/contact-validation.js` | Worker とブラウザーで共通の入力検証 |
| `src/shared.css` | 3ページ共通の見た目 |
| `src/display-settings.js` | 3ページ共通の表示設定 |
| `scripts/build.mjs` | データから `dist/index.html`、`dist/archive/index.html`、`dist/llms.txt`、`dist/llms-full.txt` を作る |
| `scripts/validate.py` | データの書き間違いと、生成結果を確認する |
| `scripts/test.py` | コピーライト表記と `llms.txt` / `llms-full.txt` の生成結果を確認する |
| `src/worker.js` | Cloudflare Workers の入口。静的ファイルを返し、`/api/contact` で問い合わせを受け付ける |
| `src/contact.js` | 問い合わせの入力確認、Turnstile の確認、D1 への保存 |
| `migrations/` | D1 の `contact_submissions` などを作る SQL |
| `docs/contact.md` | 本番とプレビューで必要な Cloudflare 側の準備 |
| `wrangler.jsonc` | Worker 名、アカウント、独自ドメイン `denomoto.ai`、配信する `dist/` |
| `dist/` | ビルド結果。公開サイトに出すのはこの中だけ。Git には入れない |
| `favicon.ico` / `apple-touch-icon.png` | ファビコンとホーム画面用アイコン |
| `public/_headers` | `llms.txt`、`llms-full.txt`、JSON を UTF-8 で返すための配信ヘッダー。ビルド時に `dist/` へ入る |

`README.md`、`wrangler.jsonc`、`package.json`、テンプレート、検証スクリプト、`data/site.json` は `dist/` に入らないので、公開サイトからは見えません。

ページの URL（canonical、OGP、`llms.txt`）は `https://denomoto.ai/` です。全件は `https://denomoto.ai/archive/` です。LLM 向けの要約は `https://denomoto.ai/llms.txt`、サイトに載せている内容の全文は `https://denomoto.ai/llms-full.txt` です。問い合わせは、同じ Worker の `/api/contact` で受け付け、D1 に保存します。準備は [docs/contact.md](docs/contact.md) です。

## ローカルでの確認

Node.js 22、Python 3.10 以上、uv が必要です。Python に FontTools 4.69.1 と Brotli 1.2.1 が入っていれば uv は省略できます。

```sh
npm ci
npx playwright install chromium webkit
npm run check
npm test
python3 -m http.server 8000 --directory dist
```

ブラウザで http://localhost:8000/ と http://localhost:8000/archive/ を開きます。`npm run check` はビルドと検証をまとめて実行します。`npm test` は問い合わせの受け付け、コピーライト表記、llms ファイルを確認します。さらに、活動と研究の表示を元データと照合し、Chromium と WebKit でルビの位置、折り返し、横スクロールの有無を検査します。ブラウザのインストールは初回と Playwright の更新時に必要です。

配信される HTML には本文が入っているので、JavaScript が無効でもプロフィール、考え、関心のある分野、直近の活動、研究、経歴、全件を読めます。メニュー、絞り込み、予定の移動は JavaScript を使います。問い合わせの送信には JavaScript と Turnstile の確認が必要です。入力チェックの補助も JavaScript を使います。

問い合わせをローカルで試すときは、`.dev.vars.example` を `.dev.vars` にコピーし、`npm run build` のあと `npx wrangler d1 migrations apply DB --local` と `npx wrangler dev` を実行します。Turnstile はテスト用キーで動きます。

## コンテンツの追加・修正

事実の文言は、確認できたものだけを書きます。同じ実績を複数のファイルに書きません。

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
| `date` | 必須 | 登壇・執筆・製作は `YYYY-MM-DD`。経歴で月までしか分からないときは `YYYY-MM` |
| `type` | 必須 | `talk`（登壇・講座）、`write`（執筆・インタビュー）、`make`（製作）、`career`（経歴） |
| `label` | 必須 | バッジの文字（例：`登壇`、`講義`、`研修`、`執筆`、`インタビュー`、`製作`、`経歴`） |
| `title` | 必須 | タイトル |
| `detail` | 任意 | タイトル下の補足。製作では、何を作ったかや使った技術を書く |
| `media` | 任意 | 執筆の媒体名。2行目に出る |
| `url` | 任意 | 指定するとタイトルがリンクになる。製作では GitHub などの URL を書くことが多い |
| `dateLabel` | 任意 | 画面の日付表記を通常と変えるときだけ（例：`2017年3月〜`） |

製作を足すときの例です。値は説明用の仮置きで、実在の作品ではありません。

```json
{"date": "YYYY-MM-DD", "type": "make", "label": "製作", "title": "作品名（例）", "detail": "何を作ったか、使った技術（例）", "url": "https://github.com/example/example-repo"}
```

製作の項目が1件もないあいだ、全件ページの絞り込みに「製作」は出ません。1件足すと出ます。

Asia/Tokyo の今日より後の日付は、トップでは「今後の予定」に、全件ページでは「これから」に移り、予定のバッジが付きます。日付が過ぎると、データを書き換えなくても通常の並びに戻ります。トップの直近の活動は、予定を除いた新しい順の5件です。経歴はトップの経歴欄と、全件ページのタイムラインに出ます。

### 研究業績を足す

`works.json` に、題名を確認できたものだけ追加します。学会発表の全件は複製しません。正本は [researchmap](https://researchmap.jp/denomoto) です。

- 論文・受賞・書籍は `type`、`year`、`title`
- 特許は `type`、`number`、`title`
- 任意: `venue`、`people`、`work`、`note`、`reviewed`、`lang`、`featured`

トップの「活動」には、直近の活動と研究を日付の新しい順で混ぜて出します。研究は、`featured: true` の業績です。1件も指定がなければ、年の新しい順に数件出します。年しか分からないものは、その年の中で後ろに置きます。特許に年がない場合は、一覧の後ろになります。

執筆に関わった本は `type` が `book` の業績です。紹介したい本は `data/site.json` の `recommendedBooks` に分けて書きます。空のあいだ、紹介したい本の欄は出ません。

特許の件数を変えたときは、`data/site.json` の `worksIntro` と `llms.patents` に書いてある件数も合わせてください。検証が不一致を検出します。全件ページの案内は短い `worksGuide` です。

### 関心のある分野を直す

`data/site.json` の `themes` に、アクセシビリティ、AI、障害福祉、読書・勉強、公衆衛生、品質マネジメント、手話、支援をこの順で書きます。トップでは「関心のある分野」として並べ、押せない表示にします。実績との紐付けはありません。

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

`data/site.json` を編集します。ページの文章と `llms.txt`、`llms-full.txt` の文章は、このファイルと `events.json`、`works.json` から作られます。`llms.txt` を手で同期する必要はありません。問い合わせフォームの内容と個人の連絡先は、これらのファイルに入れません。リンク欄は `links` です。`heroLinks` には `links` の label だけを書き、同じ URL を重ねて書きません。Facebook は `https://www.facebook.com/` にします。

リンク欄の X、note、LinkedIn、YouTube（みんなのアクセス）、Instagram、Facebook、Zenn は、直径 44pixel の濃いグレーの丸に、各公式配布元の白い記号だけを置いたリンクです。丸の色は `#4A4A4A` で、高コントラスト表示では `#000000` に切り替えます。記号の色は変えていません。表示は `links` のうちロゴがあるものを先に出し、そのあとに文字リンクを出します。画像の `alt` は「X」「note」「LinkedIn」「YouTube（みんなのアクセス）」「Instagram」「Facebook」「Zenn」で、リンクの名前になります。YouTube のアクセシブルネームは「YouTube」で始まります。マウスを乗せるかフォーカスすると、同じ名前が丸の下に出ます。この表示は読み上げから外しています。表示にポインターを移しても残り、Esc で消せます。名前が画面の端に寄るときは、端から 8pixel 離します。GitHub は、このサイトの `links` に GitHub の URL がないため、ロゴを付けていません。researchmap、Speaker Deck、LITALICO研究所は文字リンクのままです。

| サービス | ファイル | 取得元 | 使った版 |
| --- | --- | --- | --- |
| X | `public/logos/x-glyph-white.png` | [X Brand Toolkit](https://about.x.com/en/who-we-are/brand-toolkit) の X logo ダウンロード。ガイドラインは [X Brand Guidelines](https://about.x.com/assets/x/brand-toolkit/x-brand-guidelines.pdf) | 公式の白い SVG。透明の余白を除き、表示 23×24pixel の 3 倍に縮小。色は変えていない |
| note | `public/logos/note-glyph-white.png` | [ブランドガイドライン](https://www.help-note.com/hc/ja/articles/360000235582) の note Visual Identity.zip 内 `sub/icon.svg` | 公式の白い n。小さい場所では n を正円で使える、という案内に合わせた。表示 24×24pixel の 3 倍 |
| Zenn | `public/logos/zenn-glyph-white.png` | [Zenn メディアキット](https://zenn.dev/mediakit) の zenn-logo.zip 内 `logo-only-white.svg` | 公式の白いマーク。表示 24×24pixel の 3 倍 |
| YouTube | `public/logos/youtube-glyph-white.png` | [YouTube Icon](https://brand.youtube/youtube-icon/) の `youtube-icon.zip` 内 `yt_icon_white_digital.png`。採用した最小サイズの案内は [YouTube のブランド関連情報](https://www.youtube.com/intl/ALL_jp/howyoutubeworks/resources/brand-resources/) | 公式のモノクローム白。三角は抜けている。表示高さ 22pixel の 3 倍 |
| Instagram | `public/logos/instagram-glyph-white.png` | [Instagram brand assets](https://www.meta.com/brand/resources/instagram/instagram-brand/) の Logo pack `IG_brand_asset_pack_2023.zip` 内 White Glyph | 公式の白いグリフ。表示 24×24pixel の 3 倍 |
| Facebook | `public/logos/facebook-glyph-white.png` | [Facebook logo](https://www.meta.com/brand/resources/facebook/logo/) の Logo pack 内 Secondary Logo | 公式の白版。f は透明。表示 26×26pixel の 3 倍 |
| LinkedIn | `public/logos/linkedin-glyph-white.png` | [Downloads](https://brand.linkedin.com/downloads) の [in] Logo、`in-logo.zip` 内 `InBug-White.png`。利用条件は [[in] Logo](https://brand.linkedin.com/in-logo) | 公式の白版。® も残している。表示高さ 24pixel の 3 倍 |

利用上の要点:

- X: ロゴは黒か白だけ。独自の色にはしない。形を変えない。今回は白い公式記号を、濃いグレーの丸の上に置いている。
- note: 基本色は黒 `#000000` と白 `#FFFFFF`。それ以外の色は使えない。公式素材に白版と黒版がある。小さい場所では n を正方形または正円で使える。
- Zenn: 公式 zip に `logo-only-white.svg` がある。原則はフルカラーで、フルカラーが使えない場合はグレースケールに限る。今回は配布されている白版をそのまま使っている。
- researchmap: 公式が案内しているのはカラーのリンクバナーで、白版や黒版の記号配布はない。無断の改変も規約で禁じられているため、文字リンクにしている。
- YouTube: アイコンはフルカラー、モノクロームの黒、モノクロームの白がある。モノクロームでは三角が抜けて背景が見える。独自の色使いは禁止。榎本さんの判断で、表示高さは 20pixel 以上にしている。今回の表示高さは 22pixel。
- Instagram: 公式パックに Gradient、White、Black のグリフがある。形と色は変えない。今回は白いグリフをそのまま使っている。
- Facebook: 白版は白で、f が透明。色の変更、f だけの使用、ロゴの不完全な使用は禁止。今回は白版をそのまま使い、透明の f から丸のグレーが見える。
- LinkedIn: [in] ロゴの色は青、黒、白だけ。色や形を変えてはいけない。今回は公式の白版を使っている。
- Speaker Deck: [Logos and Marks](https://help.speakerdeck.com/help/logos-and-marks) に公式マークはあるが、「Please email support@speakerdeck.com for any and all usage requests.」とあり、利用には申請が必要。申請前にロゴを使わず、文字リンクのままにしている。

### 顔写真を足す

トップの名前の近くに顔写真を出します。文字の大きさと余白に合わせて、名前の左か上に置きます。`photo.src` が空のあいだ、公開ページには写真の枠も仮画像も出ません。今の写真は `public/profile-640.jpg` と `public/profile-640.webp` で、表示は webp を優先します。代替テキストは「青い髪の榎本大貴。ほほえんでいる」です。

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

- 「今日」は日本時間です。ブラウザーでは読み込み時、日付変更時、再表示時に当日分を予定から移し、トップの活動は直近5件を残します。代表業績と書籍は別枠で数えます。
- アクセシビリティについての考え（`definition`）は、カタカナ語が伝わりにくい人への補足として、導入部のビジョンのすぐ下に本文に近い大きさの一文で置きます。独立した欄や強調の色は使いません。
- 関心のある分野は、「これまでの歩み」の学歴と所属学会の下に、同じ大きさと色で並べます。独立した欄や帯の色では強調しません。表示上の `#` は装飾で、データには入れません。
- 3つの層はデータに残し、トップには出しません。
- トップと全件ページの活動欄は、活動と研究を混ぜた一覧です。種類は文字のタグで示します。各件の1行目は、種類のタグ、日付、タイトルの順です。URL があるときはタイトル自体がリンクです。2行目は種類ごとの補足で、登壇などは会場、執筆は媒体、製作は何を作ったかや使った技術、論文は掲載先・著者・査読、書籍は出版社・編者・注記、受賞は題目と関係者、特許は番号と発明者です。特許に日付はないので、日付の位置は空けます。種類、日付、タイトルの開始位置は、一覧全体で縦に揃えます。スマートフォンなどの狭い幅では、どの項目もタイトルをタグと日付の次の行に置き、幅いっぱいに並べます。
- トップの活動一覧の上下に「活動と研究の全件」と「researchmapを見る」を置きます。文字リンクはルビの有無にかかわらず、行ごとに下線を引きます。
- 全件ページの一覧の上下で種類を絞り込めます。選んだ種類と件数は上下で同期し、件数の読み上げは1回です。項目がある種類だけを出します。
- トップのタイトルは「榎本大貴」、全件ページは「活動と研究の全件｜榎本大貴」です。ヘッダー左上も「榎本大貴」で、トップへ戻ります。
- ヘッダー右側の「活動」「略歴」から、活動欄と略歴欄へ移動できます。画面の高さが 501px 以上で、ナビが画面の高さのおよそ 20% を超えないときは、ヘッダーのナビを画面上部に固定します。固定しないのは、画面の高さが 500px 以下のとき、幅 359px 以下かつ高さ 600px 以下で文字が「大」以上のとき、幅 520px 以下かつ高さ 640px 以下で文字が「特大」のとき、幅 520px 以下かつ高さ 860px 以下で文字が「特大」かつ行間が「もっと広い」のとき、印刷するときです。ページ内リンクとキーボードフォーカスは、固定したナビの下に来るようにしています。
- ヘッダーの「表示設定」で、文字の大きさ（標準・大・特大）、行間（標準・広い・もっと広い）、背景色（白・クリーム・黒）、フォント（標準（端末のフォント：ヒラギノ角ゴ、游ゴシックなど）・BIZ UDPゴシック・BIZ UDP明朝）、ルビ、高コントラストを切り替えられます。設定は端末に保存します。dev では文字の大きさだけタブ単位で保存します。新しいタブでは標準で始まり、同じタブでの移動や再読み込みでは選んだ大きさを保ちます。以前「文字を大きく」や「行間を広く」をオンにしていた設定は、「大」と「広い」として引き継ぎます。最初の高コントラストは OS の設定に従います。背景色の標準は白です。端末がダークモードでも、選ぶまでは白で表示します。「元に戻す」でも白に戻ります。黒は、使う人が選んだときだけです。アニメーションは、端末の「動きを減らす」設定に従います。
- ルビはビルド時に付けます。読みが違うときは `data/ruby-dict.json` を直します。漢字ごとの区切りを指定するときは、`data/ruby-boundaries.json` に「漢字1字ごとの読みを半角スペースで区切った文字列」を追加します。英語、URL、問い合わせフォームの入力欄には付けません。改行を避ける肩書きやビジョンの区切りは `data/line-breaks.json` にあります。ビルド時に装飾前後の本文を照合します。
- 標準フォントは、端末に入っているヒラギノ角ゴ、游ゴシックなどです。表示設定を開くと、フォントの選択肢をそれぞれの書体で表示します。見本用のファイルには選択肢とルビに必要な文字だけを収め、本文用の BIZ UD フォントはその書体を選んだときに読み込みます。いずれも公式の OFL 配布から作成し、ライセンスとともに `public/fonts/` から配信します。
- ビルド時に本文と選択肢の文字をフォントと照合します。不足があれば初回に公式フォントを取得し、SHA-256 を照合して `fonts/src/` に保存します。配信ファイルは `dist/fonts/` に生成し、内容のハッシュをファイル名に含めます。元の書体にない文字はビルド時に報告します。
- 「このサイトで守っていること」はフッターで開閉します。
- フッターに「© 榎本大貴 / Daiki Enomoto 2026」を出します。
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
npm ci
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
6. dev には `npm run deploy:dev` で反映します。確認先は https://dev.denomoto.ai/ です。本番反映を承認後、マージ済みの最新の `main` で `npm run deploy:prod` を実行します。どちらも未コミットの変更があると停止します。
7. 各コマンドは Worker、ドメイン、D1、Turnstile を確認してからバージョンを切り替え、配信された HTML、テキスト、JSON、フォントと問い合わせ設定を検証します。既存の独自ドメインの紐付けは変更しません。配信せずに設定を確認する場合はコマンドの末尾に ` -- --dry-run` を付けます。
8. 問題があれば、Cloudflare の Workers の画面から直前のバージョンへ戻せます。

### 手元のパソコンを使わずに配信する

GitHub の [Actions の Deploy](https://github.com/enochan/portfolio/actions/workflows/deploy.yml) で「Run workflow」を押し、配信先を選びます。押したときだけ動き、マージでは配信しません。

- `dev`: https://dev.denomoto.ai/ に出します。`branches` にブランチ名を空白区切りで書くと、`main` に重ねて、マージ前の内容を確認できます。
- `prod`: 最新の `main` を検証して https://denomoto.ai/ に出します。

最初に1回だけ、Cloudflare の API トークンを、リポジトリの [Actions のシークレット](https://github.com/enochan/portfolio/settings/secrets/actions)に `CLOUDFLARE_API_TOKEN` という名前で登録します。トークンの権限は、Worker `denomoto-portfolio` と `denomoto-portfolio-dev` だけを対象にした Editor で足ります。D1 や DNS の権限は付けません。トークンをチャットやファイルに書かないでください。

`main` 宛ての PR では GitHub Actions の `Portfolio checks` が `npm test` と両環境の配信リハーサルを実行します。テスト用データは一時ディレクトリでビルドします。レイアウトや操作の検査が失敗したときの画像は Actions の `screenshots` で7日間確認できます。

GitHub Pages（https://enochan.github.io/portfolio/）は、独自ドメインへ切り替えたあと、リポジトリの Settings → Pages で止めてください。止めるまでは、古い公開が残ることがあります。

問い合わせの受け付けは `src/worker.js` の `/api/contact` です。静的ファイルの配信はそのまま使えます。D1 と Turnstile の準備は [docs/contact.md](docs/contact.md) を見てください。
