# portfolio

榎本大貴（株式会社LITALICO 執行役員／LITALICO研究所 所長／AI統括部長、任意団体「みんなのアクセス」代表）の個人ポートフォリオサイトです。

公開予定のURL: https://denomoto.ai/

このリポジトリは、データファイルを編集してプルリクエストで更新する構成です。管理画面や外部 CMS はありません。初めて訪れた人が、短い移動で「誰で、何を考え、何をしてきたか」を追えるようにしています。

## 構成

| 場所 | 内容 |
| --- | --- |
| `data/site.json` | プロフィール、顔写真、考え、関心のある分野、リンク、学歴、所属学会、空でも持てるプロダクト・紹介したい本・ミニアプリ、`llms.txt` 用の文章 |
| `public/` | 顔写真など、公開してよい静的ファイル。`_headers` もここ |
| `events.json` | 活動と経歴 |
| `works.json` | 研究業績（論文・特許・受賞・書籍）。代表は `featured: true` |
| `src/index.template.html` | トップページのテンプレート。本文はビルド時にデータから入れる |
| `src/archive.template.html` | 活動と研究の全件ページ。種類別の絞り込みを残す |
| `src/shared.css` | トップと全件ページで共通の見た目。ビルド時に両方へ入れる |
| `src/display-settings.js` | 表示設定。ビルド時に両方へ入れる |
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

配信される HTML には本文が入っているので、JavaScript が無効でもプロフィール、考え、関心のある分野、直近の活動、研究、経歴、全件を読めます。メニュー、絞り込み、予定の移動、フォームの入力チェックは JavaScript を使います。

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
| `date` | 必須 | 登壇・執筆は `YYYY-MM-DD`。経歴で月までしか分からないときは `YYYY-MM` |
| `type` | 必須 | `talk`（登壇・講座）、`write`（執筆・インタビュー）、`career`（経歴） |
| `label` | 必須 | バッジの文字（例：`登壇`、`講義`、`研修`、`執筆`、`インタビュー`、`経歴`） |
| `title` | 必須 | タイトル |
| `detail` | 任意 | タイトル下の補足 |
| `media` | 任意 | 日付の横の媒体名 |
| `url` | 任意 | 指定するとタイトルがリンクになる |
| `dateLabel` | 任意 | 画面の日付表記を通常と変えるときだけ（例：`2017年3月〜`） |

Asia/Tokyo の今日より後の日付は、トップでは「今後の予定」に、全件ページでは「これから」に移り、予定のバッジが付きます。日付が過ぎると、データを書き換えなくても通常の並びに戻ります。トップの直近の活動は、予定を除いた新しい順の5件です。経歴はトップの経歴欄と、全件ページのタイムラインに出ます。

### 研究業績を足す

`works.json` に、題名を確認できたものだけ追加します。学会発表の全件は複製しません。正本は [researchmap](https://researchmap.jp/denomoto) です。

- 論文・受賞・書籍は `type`、`year`、`title`
- 特許は `type`、`number`、`title`
- 任意: `venue`、`people`、`work`、`note`、`reviewed`、`lang`、`featured`

トップの「代表的な研究」は、`featured: true` の業績です。1件も指定がなければ、年の新しい順に数件出します。特許に年がない場合は、新しい順の後ろになります。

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

`data/site.json` を編集します。ページの文章と `llms.txt` の文章は、このファイルから作られます。`llms.txt` を手で同期する必要はありません。リンク欄は `links` です。`heroLinks` には `links` の label だけを書き、同じ URL を重ねて書きません。Facebook は `https://www.facebook.com/` にします。

リンク欄の X、note、LinkedIn、researchmap、YouTube（みんなのアクセス）、Instagram、Facebook、Zenn は、各公式配布元のロゴだけのリンクです。表示は `links` のうちロゴがあるものを先に出し、そのあとに文字リンクを出します。画像の `alt` は「X」「note」「LinkedIn」「researchmap」「YouTube（みんなのアクセス）」「Instagram」「Facebook」「Zenn」で、リンクの名前になります。YouTube のアクセシブルネームは「YouTube」で始まります。マウスを乗せるかフォーカスすると、同じ名前がロゴの下に出ます。この表示は読み上げから外しています。表示にポインターを移しても残り、Esc で消せます。名前が画面の端に寄るときは、端から 8pixel 離します。GitHub は、このサイトの `links` に GitHub の URL がないため、ロゴを付けていません。Speaker Deck は文字リンクのままです。ロゴのないサービスは文字リンクのままです。

| サービス | ファイル | 取得元 | 使った版 |
| --- | --- | --- | --- |
| X | `public/logos/x-logo-black.png` | [X Brand Toolkit](https://about.x.com/en/who-we-are/brand-toolkit) の X logo ダウンロード。ガイドラインは [X Brand Guidelines](https://about.x.com/assets/x/brand-toolkit/x-brand-guidelines.pdf) | 黒の単色。配布 SVG は白なので、淡い黄色の背景には黒 PNG を使う。表示 24×25pixel の 3 倍（72×75）に縮小 |
| note | `public/logos/note-logo.svg` | [ブランドガイドライン](https://www.help-note.com/hc/ja/articles/360000235582) の note Visual Identity.zip。同封の Design System Manual | 黒のワードマーク。square は素材内の余白が大きく、リンク文字と重なって見えたため、公式の横組みロゴを幅 30pixel 以上で使う |
| Zenn | `public/logos/zenn-mark.svg` | [Zenn メディアキット](https://zenn.dev/mediakit) の zenn-logo.zip 内 `logo-only.svg` | フルカラー（`#3EA8FF`）。ガイドラインは原則フルカラー |
| researchmap | `public/logos/researchmap-130.gif` | [リンクについて](https://researchmap.jp/public/about-link) の 130×40 リンクバナー | 公式バナーのカラー版。単体のロゴマーク配布はない |
| YouTube | `public/logos/youtube-icon-red.png` | アイコンは [YouTube Icon](https://brand.youtube/youtube-icon/) の `youtube-icon.zip`（2025-06-04）内 `yt_icon_red_digital.png`。採用した最小サイズの案内は [YouTube のブランド関連情報](https://www.youtube.com/intl/ALL_jp/howyoutubeworks/resources/brand-resources/) | フルカラーの赤アイコン。透明の書き出し余白を除き、表示 46×32pixel の 3 倍（138×96）に縮小。形と色は変えていない |
| Instagram | `public/logos/instagram-glyph-gradient.png` | [Instagram brand assets](https://www.meta.com/brand/resources/instagram/instagram-brand/) の Logo pack `IG_brand_asset_pack_2023.zip`。アイコンの説明は [Instagram icon](https://www.meta.com/en-gb/brand/resources/instagram/icons/) | グラデーションのグリフ。公式 SVG は画像を埋め込んだ 10.9MB なので、公式 PNG を表示 32pixel の 3 倍（96×96）に縮小 |
| Facebook | `public/logos/facebook-logo-primary.png` | [Facebook logo](https://www.meta.com/brand/resources/facebook/logo/) の Logo pack `Facebook-Brand-Asset-Pack.zip` | 現行のプライマリロゴ。公式パックにベクターはないので、PNG を表示 32pixel の 3 倍（96×96）に縮小 |
| LinkedIn | `public/logos/linkedin-in-bug-blue.png` | [Downloads](https://brand.linkedin.com/downloads) の [in] Logo、`in-logo.zip` 内 `LI-In-Bug.png`。利用条件は [[in] Logo](https://brand.linkedin.com/in-logo) | 公式の青。635×540、8,375 bytes。色と形を変えないため縮小していない。表示高さ 32pixel、幅は比率どおり約 38pixel。右下の ® も残している |

利用上の要点:

- X: 黒か白だけ。淡い背景では黒。形を変えない。周囲の余白はロゴの幅以上。外部向けには大きくはっきり出す。素材の利用はブランドガイドラインと商標ガイドラインに従う。
- note: 基本色は黒 `#000000` と白 `#FFFFFF`。比率、字間、傾斜、影、装飾、識別しにくい背景は禁止。モニター上の最小サイズはロゴ幅 30pixel。周囲に、n と o の間隔の 1.7 倍の余白。
- Zenn: 配布素材を使い、変形や装飾をしない。マーク単体は可。ロゴタイプ単体は不可。余白はマークの大きさの半分程度。フルカラーが使えないときだけグレースケール。
- researchmap: [リンクについて](https://researchmap.jp/public/about-link) はリンク許可を不要とし、公式バナーの保存と利用を案内している。バナーは予告なく変わることがある。[サービス基本規約](https://researchmap.jp/public/terms-of-service/basic-terms) 第3条は、ロゴを無断で使えないとしている。今回は、リンク用に公開されているバナーを改変せずに使っている。
- YouTube: 榎本さんの判断で、[YouTube のブランド関連情報](https://www.youtube.com/intl/ALL_jp/howyoutubeworks/resources/brand-resources/) の「アイコンのデジタル最小は高さ 20pixel」を採用した。同じページは、ソーシャルメディアのアイコンと並べるときはロゴではなくアイコンを使うこと、リンク先が YouTube チャンネルのときにアイコンをリンクにしてよいこと、余白はアイコン内の三角以上、改変しないことを案内している。表示の高さは 32pixel。三角は表示時およそ 14pixel なので、上下に 14pixel、ロゴ同士の間隔は 32pixel 取る。[YouTube Icon](https://brand.youtube/youtube-icon/) と [開発者向けブランディングガイドライン](https://developers.google.com/youtube/terms/branding-guidelines) はデジタルの最小を 100pixel としている。100pixel では他のロゴと大きさが揃わないため、20pixel の案内を使っている。
- Instagram: Brand Resource Center の素材だけを使う。形と色は変えない。放送、ラジオ、屋外広告、A4 より大きい印刷以外は、このサイトのような掲載では許可申請は不要と案内されている。アイコンページの本文はこの環境では取得できなかった。公開されている従来の案内では、最小 29×29pixel、余白はグリフの半分。表示は 32pixel にし、周囲に 16pixel の余白を取る。
- Facebook: 現行ロゴを使い、色や形を変えない。デジタルの最小は幅 16pixel。余白はロゴ幅の 1/4。ロゴの横に「Facebook」と書かない。表示は 32pixel にし、周囲に 8pixel の余白を取る。ホバー時の名前はロゴの下に一時的に出す。FAQ は、Facebook 上の自分のページへ誘導する f ロゴの利用を認めている。
- LinkedIn: 会員は [[in] Logo](https://brand.linkedin.com/in-logo) を、自分のプロフィールへのリンク、またはソーシャルアイコンの並びに使ってよい。申請の案内はない。[LinkedIn Logo](https://brand.linkedin.com/linkedin-logo)（「LinkedIn」の文字を含むロゴ）は、既存の商標ライセンスがないと使えないので使っていない。色は青、黒、白だけ。推奨は青。淡い背景でもよい。形と色は変えない。画面上の最小は [in] 部分の高さ 21pixel。余白は [in] 1つ分。表示高さ 32pixel、周囲の余白は 32pixel。
- Speaker Deck: [Logos and Marks](https://help.speakerdeck.com/help/logos-and-marks) に公式マークはあるが、「Please email support@speakerdeck.com for any and all usage requests.」とあり、利用には申請が必要。申請前にロゴを使わず、文字リンクのままにしている。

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
- 関心のある分野は、考えていることの直後に並べます。表示上の `#` は装飾で、データには入れません。
- 3つの層はデータに残し、トップには出しません。
- 全件ページの絞り込みはラジオボタンです。件数は画面に出ます。
- ヘッダーの「表示設定」で、文字を大きく、行間を広く、高コントラスト、動きを止める、を切り替えられます。設定は端末に保存します。最初の高コントラストと動きは OS の設定に従います。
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
