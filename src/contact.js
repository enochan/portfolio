const CATEGORIES = new Set([
  "登壇・講演のご依頼",
  "取材・執筆のご依頼",
  "共同研究・ご相談",
  "その他",
]);

const LIMITS = {
  name: 100,
  affiliation: 200,
  email: 254,
  message: 4000,
};

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const TURNSTILE_ACTION = "contact";
const TEST_TURNSTILE_SECRETS = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA",
]);
const TEST_TURNSTILE_SITE_KEY = "1x00000000000000000000AA";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function wantsJson(request) {
  const accept = request.headers.get("Accept") || "";
  return accept.includes("application/json");
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function htmlPage({ title, heading, body, status }) {
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; background: #FFFFFF; color: #111318; font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif; font-size: 1rem; line-height: 1.65; }
  main { width: min(42rem, 100%); margin: 0 auto; padding: 30px 20px; }
  h1 { font-size: 1.5rem; }
  a { color: #294799; }
  .status { border: 2px solid #111318; padding: .8rem 1rem; font-weight: 700; }
  .status.error { background: #FFF4F1; color: #8A1C12; border-color: #8A1C12; }
  .back { display: inline-flex; align-items: center; min-height: 44px; margin-top: 1.2rem; }
</style>
</head>
<body>
<main>
  <h1>${heading}</h1>
  <p class="status${status >= 400 ? " error" : ""}" role="status">${body}</p>
  <p><a class="back" href="/#contact">お問い合わせへ戻る</a></p>
</main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function respond(request, { ok, status, message, errors }) {
  if (wantsJson(request)) {
    return json({ ok, message, errors: errors || {} }, status);
  }
  return htmlPage({
    title: ok ? "送信しました｜榎本大貴" : "送信できませんでした｜榎本大貴",
    heading: ok ? "お問い合わせ" : "送信できませんでした",
    body: message,
    status,
  });
}

function trimField(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function validateContact(fields) {
  const errors = {};
  const name = trimField(fields.name);
  const affiliation = trimField(fields.affiliation);
  const email = trimField(fields.email);
  const category = trimField(fields.category);
  const message = trimField(fields.message);

  if (!name) errors.name = "お名前を入力してください。";
  else if (name.length > LIMITS.name) errors.name = `お名前は${LIMITS.name}文字以内で入力してください。`;

  if (affiliation.length > LIMITS.affiliation) {
    errors.affiliation = `ご所属は${LIMITS.affiliation}文字以内で入力してください。`;
  }

  if (!email) errors.email = "メールアドレスを入力してください。";
  else if (email.length > LIMITS.email) errors.email = `メールアドレスは${LIMITS.email}文字以内で入力してください。`;
  else if (!EMAIL_RE.test(email)) errors.email = "メールアドレスの形式で入力してください（例：name@example.com）。";

  if (!category) errors.category = "用件の種類を選んでください。";
  else if (!CATEGORIES.has(category)) errors.category = "用件の種類を選んでください。";

  if (!message) errors.message = "内容を入力してください。";
  else if (message.length > LIMITS.message) errors.message = `内容は${LIMITS.message}文字以内で入力してください。`;

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    values: { name, affiliation, email, category, message },
  };
}

function allowedHostnames(env) {
  return new Set(
    String(env.TURNSTILE_HOSTNAMES || "")
      .split(",")
      .map((hostname) => hostname.trim())
      .filter(Boolean),
  );
}

function isTestSecret(secret) {
  return TEST_TURNSTILE_SECRETS.has(secret);
}

export function turnstileSiteKey(env, hostname) {
  const configured = String(env.TURNSTILE_SITE_KEY || "").trim();
  if (configured && !configured.startsWith("REPLACE_")) return configured;
  if (isTestSecret(String(env.TURNSTILE_SECRET || "").trim())) return TEST_TURNSTILE_SITE_KEY;
  if (hostname === "localhost" || hostname === "127.0.0.1") return TEST_TURNSTILE_SITE_KEY;
  return "";
}

async function verifyTurnstile(token, secret, remoteip, env) {
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return false;
  }
  if (!secret) return false;

  let result;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret,
        response: token,
        remoteip: remoteip || "",
      }),
    });
    if (!response.ok) return false;
    result = await response.json();
  } catch {
    return false;
  }

  if (!result || result.success !== true) return false;
  if (isTestSecret(secret)) return true;

  const hostnames = allowedHostnames(env);
  if (hostnames.size === 0) return false;
  if (result.action && result.action !== TURNSTILE_ACTION) return false;
  if (!hostnames.has(result.hostname)) return false;
  return true;
}

async function hashIp(ip, secret) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(ip || "unknown"));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hitRateLimit(env, ipHash) {
  const now = Date.now();
  const row = await env.DB.prepare(
    "SELECT window_start, count FROM contact_rate_limits WHERE ip_hash = ?",
  ).bind(ipHash).first();

  if (!row) {
    await env.DB.prepare(
      "INSERT INTO contact_rate_limits (ip_hash, window_start, count) VALUES (?, ?, 1)",
    ).bind(ipHash, new Date(now).toISOString()).run();
    return false;
  }

  const started = Date.parse(row.window_start);
  if (!Number.isFinite(started) || now - started >= RATE_LIMIT_WINDOW_MS) {
    await env.DB.prepare(
      "UPDATE contact_rate_limits SET window_start = ?, count = 1 WHERE ip_hash = ?",
    ).bind(new Date(now).toISOString(), ipHash).run();
    return false;
  }

  if (row.count >= RATE_LIMIT_MAX) return true;

  await env.DB.prepare(
    "UPDATE contact_rate_limits SET count = count + 1 WHERE ip_hash = ?",
  ).bind(ipHash).run();
  return false;
}

async function readFields(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (contentType.includes("application/json")) {
    const data = await request.json();
    return data && typeof data === "object" ? data : {};
  }
  const form = await request.formData();
  const fields = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string") fields[key] = value;
  }
  return fields;
}

export async function handleContact(request, env) {
  if (request.method !== "POST") {
    return respond(request, {
      ok: false,
      status: 405,
      message: "この窓口は送信専用です。",
    });
  }

  const length = Number(request.headers.get("Content-Length") || "0");
  if (Number.isFinite(length) && length > 20_000) {
    return respond(request, {
      ok: false,
      status: 413,
      message: "送信内容が大きすぎます。",
    });
  }

  let fields;
  try {
    fields = await readFields(request);
  } catch {
    return respond(request, {
      ok: false,
      status: 400,
      message: "送信内容を読み取れませんでした。",
    });
  }

  if (trimField(fields.website)) {
    return respond(request, {
      ok: true,
      status: 200,
      message: "お問い合わせを受け付けました。ありがとうございました。",
    });
  }

  const checked = validateContact(fields);
  if (!checked.ok) {
    return respond(request, {
      ok: false,
      status: 400,
      message: "入力内容に問題があります。各項目を確認してください。",
      errors: checked.errors,
    });
  }

  const secret = String(env.TURNSTILE_SECRET || "").trim();
  const token = trimField(fields["cf-turnstile-response"]);
  const fromScript = trimField(fields.client) === "js" || wantsJson(request);
  if (fromScript || token) {
    const ip = request.headers.get("CF-Connecting-IP") || "";
    const verified = await verifyTurnstile(token, secret, ip, env);
    if (!verified) {
      return respond(request, {
        ok: false,
        status: 403,
        message: "送信の確認ができませんでした。ページを再読み込みして、もう一度お試しください。",
      });
    }
  }

  if (!env.DB) {
    return respond(request, {
      ok: false,
      status: 500,
      message: "送信できませんでした。しばらくしてから、もう一度お試しください。",
    });
  }

  try {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const ipHash = await hashIp(ip, secret || "local-rate-limit");
    if (await hitRateLimit(env, ipHash)) {
      return respond(request, {
        ok: false,
        status: 429,
        message: "送信が続いています。しばらくしてから、もう一度お試しください。",
      });
    }

    await env.DB.prepare(
      `INSERT INTO contact_submissions
        (created_at, name, affiliation, email, category, message, status)
       VALUES (?, ?, ?, ?, ?, ?, 'new')`,
    ).bind(
      new Date().toISOString(),
      checked.values.name,
      checked.values.affiliation || null,
      checked.values.email,
      checked.values.category,
      checked.values.message,
    ).run();
  } catch {
    return respond(request, {
      ok: false,
      status: 500,
      message: "送信できませんでした。しばらくしてから、もう一度お試しください。",
    });
  }

  return respond(request, {
    ok: true,
    status: 200,
    message: "お問い合わせを受け付けました。ありがとうございました。",
  });
}

