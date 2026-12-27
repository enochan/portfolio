export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 今後のサーバー処理（問い合わせ、訪問者メモ、ミニアプリなど）は
    // /api/ 以下に足し、それ以外は静的ファイルへ渡します。
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return new Response("Not found", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
