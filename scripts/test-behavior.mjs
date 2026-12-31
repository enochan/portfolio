import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createRubyEngine, rubyDocument } from "./ruby.mjs";

const engine = await createRubyEngine(".");
const sample = "測る 変える 考え 方向け 事業所 関係性 所長 榎本大貴";
assert.equal(rubyDocument(sample, engine).replace(/<[^>]+>/g, ""),
  "測はかる 変かえる 考かんがえ 方かた向むけ 事じ業ぎょう所しょ 関かん係けい性せい 所しょ長ちょう 榎えの本もと大だい貴き");

const make = JSON.parse(fs.readFileSync("test/fixtures/make-event.json"));
const events = [
  make,
  ...["2026-12-03", "2026-12-02", "2026-11-30", "2026-11-29", "2026-11-28"].map(date =>
    ({ date, type: "talk", label: "登壇", title: "事業所 & AI " + date, detail: "神奈川県" })),
  { date: "2026-11-27", type: "write", label: "執筆", title: "AI", url: "https://example.com/", media: "Zenn" },
];
const works = [
  { type: "book", title: "書籍", year: "2025", featured: true },
  { type: "paper", title: "Study", venue: "Journal", year: "2025", people: "共著", reviewed: true, url: "https://example.com/study" },
  { type: "patent", title: "システム", number: "特許123", people: "榎本大貴" },
];

function fixture(dir) {
  for (const file of ["src", "scripts", "data", "public", "package.json", "apple-touch-icon.png", "favicon.ico"]) {
    fs.cpSync(file, path.join(dir, file), { recursive: true });
  }
  fs.symlinkSync(path.resolve("node_modules"), path.join(dir, "node_modules"), "dir");
  for (const [name, data] of Object.entries({ events, works })) {
    fs.writeFileSync(path.join(dir, name + ".json"), JSON.stringify(data));
  }
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { mock } from "node:test";
    mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-01T23:59:55+09:00") });
    await import("./scripts/build.mjs");
  `], { cwd: dir, stdio: "inherit" });
  const llms = fs.readFileSync(path.join(dir, "dist/llms-full.txt"), "utf8");
  for (const line of [
    `製作 ｜ 2026年12月1日 ｜ [${make.title}](${make.url}) — ${make.detail}`,
    "登壇 ｜ 2026年12月2日 ｜ 事業所 & AI 2026-12-02 — 神奈川県",
    "執筆 ｜ 2026年11月27日 ｜ [AI](https://example.com/) — Zenn",
    "論文 ｜ 2025 ｜ [Study](https://example.com/study) — Journal ｜ 共著 ｜ 査読あり",
    "特許 ｜ システム — 特許123 ｜ 榎本大貴",
  ]) assert.ok(llms.includes(line), line);
}

async function testDate(page, archive) {
  await page.clock.install({ time: new Date("2026-12-01T23:59:30+09:00") });
  await page.clock.pauseAt(new Date("2026-12-01T23:59:59+09:00"));
  await page.goto("https://fixture.test/" + (archive ? "archive/" : ""));
  const researchmap = page.locator('a[href^="https://researchmap.jp/"]');
  assert.equal(await researchmap.count(), 3);
  assert.equal(await page.getByRole("link", { name: /^researchmap(?:\s*を\s*見\s*る)?\s*（外部サイト）$/ }).count(), 3);
  for (const link of await page.locator("a[href]").all()) {
    const url = new URL(await link.getAttribute("href"), "https://denomoto.ai/");
    const external = ["http:", "https:"].includes(url.protocol) && url.origin !== "https://denomoto.ai";
    const showIcon = external && !(await link.locator("img.link-logo").count());
    assert.equal(await link.locator(".external-icon").count(), Number(showIcon), url.href);
    assert.equal(await link.getByText("（外部サイト）", { exact: true }).count(), Number(external), url.href);
    if (!external) continue;
    if (showIcon) assert.ok(await link.locator('svg.external-icon[aria-hidden="true"]').isVisible());
    assert.equal(await link.getAttribute("target"), null);
  }
  const list = archive ? "#timeline" : "#recent";
  assert.equal(await page.locator("#upcoming li").count(), 2);
  assert.equal(await page.locator(list + ' [data-type="book"]').count(), 1);
  const card = page.locator(list + ' [data-type="make"]');
  assert.equal(await card.locator(".rec-title a").getAttribute("href"), make.url);
  assert.equal(await page.locator(".rec-title a .keep-tail").count(), 0);
  assert.equal(await card.locator("time").getAttribute("datetime"), make.date);
  if (archive) {
    const top = page.locator("#tl-filters");
    const bottom = page.locator("#tl-filters-bottom");
    await top.locator('input[value="make"]').check();
    assert.ok(await bottom.locator('input[value="make"]').isChecked());
    assert.equal(await page.textContent("#count-text"), "製作：1件を表示しています");
    assert.equal(await page.textContent("#count-text-bottom"), "製作：1件を表示しています");
    await bottom.locator('input[value="talk"]').check();
    assert.ok(await top.locator('input[value="talk"]').isChecked());
    assert.equal(await page.textContent("#count-text"), "登壇・講座：5件を表示しています（うち予定2件）");
    assert.equal(await page.textContent("#count-text-bottom"), await page.textContent("#count-text"));
    assert.equal(await page.locator('#timeline-section [aria-live="polite"]').count(), 1);
  } else {
    const links = page.locator("#activity .activity-links");
    assert.equal(await links.count(), 2);
    const urls = await links.evaluateAll(groups => groups.map(group =>
      [...group.querySelectorAll("a")].map(link => link.getAttribute("href"))));
    assert.equal(urls[0][0], "archive/");
    assert.equal(urls[0].length, 2);
    assert.deepEqual(urls[0], urls[1]);
    assert.equal(await page.locator(".activity-links ~ #recent ~ .activity-links").count(), 1);
  }
  await page.clock.fastForward(1100);
  assert.equal(await page.locator("#upcoming li").count(), 1);
  assert.equal(await page.locator(list + ' [data-date="2026-12-02"] .plan').count(), 0);
  assert.equal(await page.locator(list + ' [data-date="2026-12-02"]').isVisible(), true);
  await page.clock.fastForward(86400000);
  assert.equal(await page.isHidden("#upcoming"), true);
  if (archive) {
    assert.equal(await page.textContent("#count-text"), "登壇・講座：5件を表示しています");
    assert.equal(await card.isHidden(), true);
    assert.equal(await page.textContent("#count-text-bottom"), await page.textContent("#count-text"));
    await page.check('#tl-filters-bottom input[value="all"]');
    assert.ok(await page.isChecked('#tl-filters input[value="all"]'));
    assert.equal(await card.isVisible(), true);
  } else {
    assert.deepEqual(await page.locator("#recent li").evaluateAll(nodes => nodes.slice(0, 5).map(n => n.dataset.date)),
      ["2026-12-03", "2026-12-02", "2026-12-01", "2026-11-30", "2026-11-29"]);
    assert.equal(await page.locator("#recent li").count(), 5 + works.length);
  }
}

async function testDisplay(page) {
  const dev = "https://dev.denomoto.ai/";
  const key = "denomoto-display-settings";
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ text: "xlarge", large: true, font: "mincho", ruby: true }));
    }
  }, key);
  async function checkSize(tab, size) {
    const actual = await tab.evaluate(() => {
      const root = document.documentElement.classList;
      return [document.querySelector('input[name="text-size"]:checked').value,
        root.contains("mode-large"), root.contains("mode-xlarge"),
        root.contains("font-mincho"), root.contains("mode-ruby")];
    });
    assert.deepEqual(actual, [size, size !== "standard", size === "xlarge", true, true]);
  }
  await page.goto(dev);
  await checkSize(page, "standard");
  await page.click("#settings-toggle");
  await page.check('input[name="text-size"][value="xlarge"]');
  await page.reload();
  await checkSize(page, "xlarge");
  await page.goto(dev + "archive/");
  await checkSize(page, "xlarge");
  const nextTab = await page.context().newPage();
  await nextTab.goto(dev + "privacy/");
  await checkSize(nextTab, "standard");
  await nextTab.close();
  await page.click("#settings-toggle");
  await page.click("#btn-reset");
  await page.reload();
  assert.ok(await page.isChecked('input[name="text-size"][value="standard"]'));
  await page.goto("https://denomoto.ai/");
  await checkSize(page, "xlarge");
}

async function testContact(page) {
  let requests = 0, configs = 0;
  await page.route("**/api/contact-config", route => route.fulfill(++configs === 1
    ? { status: 503, json: {} } : { json: { siteKey: "test" } }));
  await page.route("**/api/contact", route => route.fulfill(++requests === 1
    ? { status: 400, json: { errors: { email: "確認してください" } } } : { json: { ok: true } }));
  await page.route("https://challenges.cloudflare.com/**", route => route.fulfill({
    contentType: "application/javascript",
    body: 'window.turnstile = { render(host, opts) { window.options = opts; opts.callback(); return "id"; }, remove() {} };',
  }));
  await page.goto("https://fixture.test/");
  const submit = page.locator("button[type=submit]");
  assert.ok(await submit.isDisabled());
  await page.fill("#f-name", "test");
  await page.click("#retry-verification");
  await submit.click();
  assert.equal(await page.evaluate(() => document.activeElement.id), "f-email");
  await page.fill("#f-email", "test@example.com");
  await page.fill("#f-message", "hello");
  await page.evaluate(() => window.options["expired-callback"]());
  assert.ok(await submit.isDisabled());
  await page.click("#retry-verification");
  await submit.click();
  await page.waitForSelector('#f-email[aria-invalid=true]:focus');
  assert.equal(await page.inputValue("#f-message"), "hello");
  await page.fill("#f-email", "ok@example.com");
  await submit.click();
  await page.waitForSelector("#form-status.done");
  assert.equal(await page.inputValue("#f-message"), "");
  assert.equal(requests, 2);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-"));
let browser;
try {
  fixture(dir);
  browser = await chromium.launch();
  for (const test of [p => testDate(p, false), p => testDate(p, true), testDisplay, testContact]) {
    const context = await browser.newContext({ timezoneId: "America/New_York" });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error));
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (!["fixture.test", "dev.denomoto.ai", "denomoto.ai"].includes(url.host)
          || !["/", "/archive/", "/privacy/"].includes(url.pathname)) return route.abort();
      return route.fulfill({ path: path.join(dir, "dist", url.pathname, "index.html") });
    });
    try {
      await test(page);
      assert.deepEqual(errors, []);
    } catch (error) {
      fs.mkdirSync("test-results", { recursive: true });
      await page.screenshot({ path: "test-results/behavior.png", fullPage: true });
      console.error(errors);
      throw error;
    }
    await context.close();
  }
  console.log("ルビ・製作・書籍・日本時間の日付変更・絞り込み・文字サイズ・問い合わせのテストOK");
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
