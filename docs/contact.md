# 問い合わせフォームの Cloudflare 準備

問い合わせは、このサイトと同じ Worker の `POST /api/contact` で受け付け、D1 の `contact_submissions` に保存します。メール通知はありません。毎朝、別の仕組みが `status` と `id` で未処理の行を読みます。

本番は `https://denomoto.ai/`、プレビューは `https://dev.denomoto.ai/` です。値をリポジトリに書かないものは、下の secret か、あとから置き換える設定です。

## D1

binding 名は本番もプレビューも `DB` です。

```sh
npx wrangler d1 create denomoto-contact
npx wrangler d1 create denomoto-contact-dev
```

出てきた `database_id` を `wrangler.jsonc` に入れます。

| 場所 | 置き換える値 |
| --- | --- |
| 本番 `d1_databases[0].database_id` | `REPLACE_WITH_PRODUCTION_D1_DATABASE_ID` |
| プレビュー `env.dev.d1_databases[0].database_id` | `REPLACE_WITH_DEV_D1_DATABASE_ID` |

マイグレーション:

```sh
# ローカル
npx wrangler d1 migrations apply DB --local

# 本番
npx wrangler d1 migrations apply DB --remote

# プレビュー
npx wrangler d1 migrations apply DB --remote --env dev
```

`0001_contact_submissions.sql` のあと、`0002_contact_category_optional.sql` を適用します。`category` 列は残し、空でも保存できます。

朝の読み出し例:

```sql
SELECT id, created_at, name, affiliation, email, category, message, status
FROM contact_submissions
WHERE status = 'new'
ORDER BY id;
```

`created_at` には `idx_contact_submissions_created_at` があります。未通知の絞り込み用に `idx_contact_submissions_status_id` もあります。読み終わったら、呼び出し側で `status` を更新してください。

## Turnstile

ウィジェットを2つ作ります。モードは Managed で足ります。

| 用途 | ホスト名 |
| --- | --- |
| 本番 | `denomoto.ai` |
| プレビュー | `dev.denomoto.ai` |
| ローカル | テスト用サイトキー `1x00000000000000000000AA` を使う。ウィジェット側のホスト名登録は不要 |

サイトキーは公開してよいので、`wrangler.jsonc` の `vars.TURNSTILE_SITE_KEY` に入れます。

| 場所 | 変数 |
| --- | --- |
| 本番 | `TURNSTILE_SITE_KEY`（`REPLACE_WITH_PRODUCTION_TURNSTILE_SITE_KEY` を置き換える） |
| プレビュー | `env.dev.vars.TURNSTILE_SITE_KEY` |
| 本番の許可ホスト | `TURNSTILE_HOSTNAMES=denomoto.ai` |
| プレビューの許可ホスト | `TURNSTILE_HOSTNAMES=dev.denomoto.ai,localhost,127.0.0.1` |

シークレットは vars に書かず、secret にします。

```sh
npx wrangler secret put TURNSTILE_SECRET
npx wrangler secret put TURNSTILE_SECRET --env dev
```

ローカルは `.dev.vars.example` を `.dev.vars` にコピーします。テスト用シークレットは `1x0000000000000000000000000000000AA` です。

## デプロイ前

1. 上の D1 と Turnstile を用意する
2. `wrangler.jsonc` の database_id とサイトキーを入れる
3. マイグレーションを適用する
4. `TURNSTILE_SECRET` を入れる
5. `npm run check` と `npm test` のあと、本人が `npx wrangler deploy` する

プレビュー用 Worker を `--env dev` で出す場合は、同じ準備を `dev` 側でも行います。
