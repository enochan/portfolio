import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { validateContact } from "../src/contact.js";

const sample = {
  name: "山田花子",
  affiliation: "テスト株式会社",
  email: "hanako@example.com",
  message: "共同研究の進め方について相談したいです。",
  website: "",
  client: "js",
  "cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX",
};

function formBody(overrides = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ ...sample, ...overrides })) {
    data.set(key, value);
  }
  return data;
}

async function post(overrides = {}, headers = {}) {
  return exports.default.fetch("https://example.com/api/contact", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "CF-Connecting-IP": "203.0.113.10",
      ...headers,
    },
    body: formBody(overrides),
  });
}

describe("validateContact", () => {
  it("必須項目が空なら項目ごとの誤りを返す", () => {
    const result = validateContact({
      name: "",
      affiliation: "",
      email: "",
      message: "",
    });
    expect(result.ok).toBe(false);
    expect(result.errors.name).toBeTruthy();
    expect(result.errors.email).toBeTruthy();
    expect(result.errors.message).toBeTruthy();
    expect(result.errors.category).toBeUndefined();
  });

  it("文字数の上限を超えた入力を拒否する", () => {
    const result = validateContact({
      ...sample,
      name: "あ".repeat(101),
      message: "い".repeat(4001),
    });
    expect(result.ok).toBe(false);
    expect(result.errors.name).toContain("100");
    expect(result.errors.message).toContain("4000");
  });

  it("架空の正しい入力を受け付ける", () => {
    const result = validateContact(sample);
    expect(result.ok).toBe(true);
    expect(result.values.email).toBe("hanako@example.com");
  });
});

describe("GET /api/contact-config", () => {
  it("サイトキーだけを返す", async () => {
    const response = await exports.default.fetch("https://example.com/api/contact-config");
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toEqual({ siteKey: "1x00000000000000000000AA" });
  });
});

describe("POST /api/contact", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("受け付けた内容を D1 に保存し、status は new にする", async () => {
    const response = await post();
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.ok).toBe(true);

    const row = await env.DB.prepare(
      "SELECT id, created_at, name, affiliation, email, category, message, status FROM contact_submissions WHERE email = ?",
    ).bind("hanako@example.com").first();

    expect(row).toMatchObject({
      name: "山田花子",
      affiliation: "テスト株式会社",
      email: "hanako@example.com",
      category: null,
      message: "共同研究の進め方について相談したいです。",
      status: "new",
    });
    expect(row.id).toBeGreaterThan(0);
    expect(row.created_at).toBeTruthy();

    const unread = await env.DB.prepare(
      "SELECT id FROM contact_submissions WHERE status = ? AND id >= ? ORDER BY id",
    ).bind("new", row.id).all();
    expect(unread.results.map((item) => item.id)).toContain(row.id);
  });

  it("入力の誤りでは保存しない", async () => {
    const response = await post({ email: "not-an-email", name: "" });
    expect(response.status).toBe(400);
    const payload = await response.json();
    expect(payload.ok).toBe(false);
    expect(payload.errors.name).toBeTruthy();
    expect(payload.errors.email).toBeTruthy();

    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_submissions").first();
    expect(count.n).toBe(0);
  });

  it("罠の項目が埋まっているときは保存せず成功として返す", async () => {
    const response = await post({ website: "https://spam.example" });
    expect(response.status).toBe(200);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_submissions").first();
    expect(count.n).toBe(0);
  });

  it("トークンがない通常 POST は拒否し、JavaScript が必要だと伝える", async () => {
    const response = await exports.default.fetch("https://example.com/api/contact", {
      method: "POST",
      headers: {
        Accept: "text/html",
        "CF-Connecting-IP": "203.0.113.11",
      },
      body: formBody({ client: "", "cf-turnstile-response": "" }),
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("role=\"status\"");
    expect(html).toContain("送信には JavaScript を有効にしてください");

    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_submissions").first();
    expect(count.n).toBe(0);
  });

  it("トークンがない JSON 送信も拒否して保存しない", async () => {
    const response = await post({ "cf-turnstile-response": "" });
    expect(response.status).toBe(403);
    const payload = await response.json();
    expect(payload.ok).toBe(false);
    expect(payload.message).toContain("送信には JavaScript を有効にしてください");

    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_submissions").first();
    expect(count.n).toBe(0);
  });

  it("Turnstile の確認に失敗したら保存しない", async () => {
    const originalFetch = globalThis.fetch.bind(globalThis);
    vi.stubGlobal("fetch", async (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (String(url).includes("/turnstile/v0/siteverify")) {
        return Response.json({ success: false, "error-codes": ["invalid-input-response"] });
      }
      return originalFetch(input, init);
    });
    const response = await post({ "cf-turnstile-response": "invalid-token" });
    expect(response.status).toBe(403);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM contact_submissions").first();
    expect(count.n).toBe(0);
  });

  it("同じ接続元からの連続送信を制限する", async () => {
    for (let i = 0; i < 5; i += 1) {
      const response = await post({ email: `hanako${i}@example.com` });
      expect(response.status).toBe(200);
    }
    const blocked = await post({ email: "hanako-over@example.com" });
    expect(blocked.status).toBe(429);

    const hashes = await env.DB.prepare("SELECT ip_hash FROM contact_rate_limits").all();
    expect(hashes.results.length).toBe(1);
    expect(hashes.results[0].ip_hash).not.toContain("203.0.113.10");
    expect(hashes.results[0].ip_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("category 列は空のまま保存できる", async () => {
    const columns = await env.DB.prepare("PRAGMA table_info(contact_submissions)").all();
    const category = columns.results.find((column) => column.name === "category");
    expect(category).toBeTruthy();
    expect(category.notnull).toBe(0);
  });

  it("created_at の索引がある", async () => {
    const indexes = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'contact_submissions'",
    ).all();
    const names = indexes.results.map((row) => row.name);
    expect(names).toContain("idx_contact_submissions_created_at");
    expect(names).toContain("idx_contact_submissions_status_id");
  });
});
