#!/usr/bin/env node
/**
 * Check ruby against parent text, neighboring ruby, and borders.
 * Combination: Chromium and WebKit × 3 fonts × 3 sizes × 3 backgrounds × contrast on/off × 320/390/1280 × ruby on/off.
 */
import { createRequire } from "node:module";
import * as playwright from "playwright";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const fonts = ["standard", "gothic", "mincho"];
const sizes = ["standard", "large", "xlarge"];
const bgs = ["white", "cream", "dark"];
const contrasts = [false, true];
const widths = [320, 390, 1280];
const pages = ["/", "/archive/", "/privacy/"];
const engines = ["chromium", "webkit"];

function contentType(file) {
  if (file.endsWith(".html")) return "text/html; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".json")) return "application/json; charset=utf-8";
  if (file.endsWith(".txt")) return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    let file = path.join(dist, urlPath);
    if (urlPath.endsWith("/")) file = path.join(file, "index.html");
    if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": contentType(file) });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function collectLayout(rubyOn) {
  const issues = [];
  const sameLine = (a, b) => {
    const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return overlapY > Math.min(a.height, b.height) * 0.4;
  };
  for (const ruby of rubyOn ? document.querySelectorAll("ruby") : []) {
    const rt = ruby.querySelector("rt");
    const rb = ruby.querySelector("rb");
    if (!rt || !rb) continue;
    if (!ruby.getClientRects().length || ruby.closest("[hidden]")) continue;
    const rtStyle = getComputedStyle(rt);
    const rtRect = rt.getBoundingClientRect();
    const rbRect = rb.getBoundingClientRect();
    if (rtStyle.display === "none" || rtRect.height < 1 || rtRect.width < 1) {
      issues.push({ type: "hidden", text: ruby.textContent });
      continue;
    }
    if (rtRect.top >= rbRect.top) {
      issues.push({ type: "below", text: ruby.textContent, gap: rbRect.top - rtRect.top });
    }
    if (Math.abs((rtRect.left + rtRect.right - rbRect.left - rbRect.right) / 2) > 0.5) {
      issues.push({ type: "center", text: ruby.textContent });
    }
    const role = ruby.closest(".id-role");
    if (role && rtRect.right > role.getBoundingClientRect().right + 0.5) {
      issues.push({ type: "role-overflow", text: ruby.textContent });
    }
    const next = ruby.nextElementSibling;
    if (next?.matches("ruby")) {
      const nextRt = next.querySelector("rt");
      if (nextRt && getComputedStyle(nextRt).display !== "none") {
        for (const a of rt.getClientRects()) {
          for (const b of nextRt.getClientRects()) {
            if (!sameLine(a, b)) continue;
            const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            if (overlapX > 0.4) issues.push({ type: "adjacent", text: ruby.textContent });
          }
        }
      }
    }
    const rtRects = [...rt.getClientRects()];
    const rbRects = [...rb.getClientRects()];
    for (const currentRt of rtRects) {
      for (const currentRb of rbRects) {
        if (!sameLine(currentRt, currentRb)) continue;
        if (currentRb.top - currentRt.bottom < -3.2) {
          issues.push({ type: "parent", text: ruby.textContent, gap: currentRb.top - currentRt.bottom });
        }
      }
      let node = ruby.parentElement;
      while (node && node !== document.documentElement) {
        if (ruby.closest("#settings-panel")) break;
        const borderTop = parseFloat(getComputedStyle(node).borderTopWidth) || 0;
        if (borderTop > 0) {
          const gap = currentRt.top - (node.getBoundingClientRect().top + borderTop);
          if (gap < -3.2) issues.push({ type: "border", text: ruby.textContent, gap });
          if (!ruby.closest("legend")) break;
        }
        node = node.parentElement;
      }
    }
  }
  for (const fieldset of document.querySelectorAll(".opt-set")) {
    if (fieldset.closest("[hidden]")) continue;
    const legend = fieldset.querySelector("legend");
    if (!legend) continue;
    const border = fieldset.getBoundingClientRect().top + (parseFloat(getComputedStyle(fieldset).borderTopWidth) || 0);
    const targets = [...legend.querySelectorAll("rb, rt")];
    if (!targets.length) targets.push(legend);
    for (const target of targets) {
      if (getComputedStyle(target).display === "none") continue;
      const rect = target.getBoundingClientRect();
      if (rect.height < 1) continue;
      if (rect.top < border - 0.5) {
        issues.push({ type: "legend-border", text: legend.textContent, gap: rect.top - border });
      }
    }
  }
  const panel = document.getElementById("settings-panel");
  if (panel && !panel.hidden) {
    const panelRect = panel.getBoundingClientRect();
    const borderTop = parseFloat(getComputedStyle(panel).borderTopWidth) || 0;
    const borderBottom = parseFloat(getComputedStyle(panel).borderBottomWidth) || 0;
    const innerTop = panelRect.top + borderTop;
    const innerBottom = panelRect.bottom - borderBottom;
    for (const ruby of panel.querySelectorAll("ruby")) {
      const rt = ruby.querySelector("rt");
      const rb = ruby.querySelector("rb");
      if (!rt || !rb) continue;
      const rtRect = rt.getBoundingClientRect();
      const rbRect = rb.getBoundingClientRect();
      if (rtRect.height < 1) continue;
      const fullyVisible = rbRect.top >= innerTop - 0.5 && rbRect.bottom <= innerBottom + 0.5;
      if (!fullyVisible) continue;
      const clippedAtScrollTop = panel.scrollTop > 1 && rtRect.top < innerTop - 0.5 && rbRect.top < innerTop + 28;
      if (clippedAtScrollTop) continue;
      if (rtRect.top < innerTop - 0.5 || rtRect.bottom > innerBottom + 0.5) {
        issues.push({ type: "panel-border", text: ruby.textContent });
      }
    }
  }
  const role = document.querySelector(".id-role");
  const splitRole = role && [...role.querySelectorAll(".role-end")].some((end) => end.getClientRects().length !== 1);
  const header = document.querySelector("header.band-cobalt");
  return {
    issues,
    splitRole,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    sticky: header ? getComputedStyle(header).position === "sticky" : false,
    navOffset: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
    headerHeight: header ? header.getBoundingClientRect().height : 0,
  };
}

// ルビと親文字を分け、行ごとの本文と行頭からの各文字の位置を比較する。
function measureLines() {
  const selector = ".id-role, .rec-title, .rec-sub, .career-lead, .def, .privacy-main p, .choice, .settings-btn";
  const range = document.createRange();
  return [...document.querySelectorAll(selector)].map((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const lines = [];
    const positions = [];
    let first, previous, node;
    let maxGap = 0;
    while ((node = walker.nextNode())) {
      if (node.parentElement.closest("rt, rp")) continue;
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getBoundingClientRect();
        if (!rect.width) continue;
        if (!first || Math.abs(rect.top - first.top) > 12) {
          lines.push("");
          first = rect;
          previous = null;
        }
        const char = node.data[i];
        if (previous && /[一-龥]$/u.test(lines.at(-1)) && /[一-龥]/u.test(char)) {
          maxGap = Math.max(maxGap, rect.left - previous.right);
        }
        lines[lines.length - 1] += char;
        positions.push(rect.left - first.left);
        previous = rect;
      }
    }
    return { lines: lines.join(" / "), positions, maxGap, role: el.matches(".id-role") };
  });
}

async function launchEngine(name) {
  if (name === "chromium") {
    const chrome = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((p) => fs.existsSync(p));
    return playwright.chromium.launch({
      executablePath: chrome,
      args: ["--font-render-hinting=none"],
    });
  }
  return playwright.webkit.launch();
}

async function newPage(browser, engine, width) {
  if (engine === "webkit" && width <= 390) {
    const device = width === 390 ? playwright.devices["iPhone 13"] : playwright.devices["iPhone SE"];
    const context = await browser.newContext({
      ...device,
      viewport: { width, height: 844 },
    });
    const page = await context.newPage();
    return { page, context };
  }
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  return { page, context: null };
}

const server = await startServer();
const { port } = server.address();

const failures = [];
let combos = 0;

for (const engine of engines) {
  const browser = await launchEngine(engine);
  for (const url of pages) {
    for (const width of widths) {
      const { page, context } = await newPage(browser, engine, width);
      await page.route("https://**/*", route => route.abort());
      let saved = false;
      async function capture(start, label) {
        if (saved || failures.length === start) return;
        fs.mkdirSync("test-results", { recursive: true });
        const name = label.replace(/[^a-z0-9-]+/gi, "_");
        await page.screenshot({ path: "test-results/" + name + ".png", fullPage: true });
        saved = true;
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`http://127.0.0.1:${port}${url}`, { waitUntil: "networkidle" });
      const systemFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
      const baselines = new Map();
      for (const rubyOn of [false, true]) {
        for (const font of fonts) {
          for (const size of sizes) {
            for (const bg of bgs) {
              for (const contrast of contrasts) {
                await page.evaluate(async ({ font, size, bg, contrast, rubyOn }) => {
                  const root = document.documentElement;
                  root.classList.remove("font-gothic", "font-mincho", "mode-large", "mode-xlarge", "bg-cream", "bg-dark", "mode-contrast", "mode-ruby");
                  root.classList.toggle("font-gothic", font === "gothic");
                  root.classList.toggle("font-mincho", font === "mincho");
                  root.classList.toggle("mode-large", size === "large" || size === "xlarge");
                  root.classList.toggle("mode-xlarge", size === "xlarge");
                  root.classList.toggle("bg-cream", bg === "cream");
                  root.classList.toggle("bg-dark", bg === "dark");
                  root.classList.toggle("mode-contrast", contrast);
                  root.classList.toggle("mode-ruby", rubyOn);
                  const panel = document.getElementById("settings-panel");
                  if (panel) {
                    panel.hidden = false;
                    panel.scrollTop = panel.scrollHeight;
                  }
                  await document.fonts.ready;
                  window.dispatchEvent(new Event("resize"));
                  await new Promise(requestAnimationFrame);
                }, { font, size, bg, contrast, rubyOn });
                combos++;
                if (combos % 100 === 0) console.error(`progress ${combos} ${engine} ${url} ${width}`);
                const start = failures.length;
                const layout = await page.evaluate(collectLayout, rubyOn);
                const label = `${engine} ${url} ${width} ${font} ${size} ${bg} contrast=${contrast} ruby=${rubyOn}`;
                if (layout.splitRole) failures.push(`${label}: 役職名と区切りが別の行に分かれています`);
                if (layout.overflow) failures.push(`${label}: 横スクロールがあります`);
                if (layout.sticky && Math.abs(layout.navOffset - Math.ceil(layout.headerHeight)) > 1) {
                  failures.push(`${label}: 固定ナビの高さと scroll-padding-top が一致しません`);
                }
                if (rubyOn && layout.issues.length) {
                  failures.push(`${label}: ルビの配置が崩れています (${JSON.stringify(layout.issues[0])})`);
                }
                if (!rubyOn && layout.issues.some((issue) => issue.type === "legend-border" || issue.type === "panel-border")) {
                  failures.push(`${label}: 枠線との重なりがあります (${JSON.stringify(layout.issues[0])})`);
                }
                if (bg === "white" && !contrast) {
                  const missingLines = await page.evaluate(() => {
                    const links = document.querySelectorAll("a:not(.link-logo-only, .skip-link, .cta-link)");
                    return [...links].filter(link => {
                      const style = getComputedStyle(link.querySelector(".link-text") || link);
                      return style.borderBottomStyle !== "solid" || parseFloat(style.borderBottomWidth) < 2;
                    }).map(link => link.getAttribute("href"));
                  });
                  if (missingLines.length) failures.push(`${label}: 下線がないリンク ${missingLines.join(", ")}`);
                  if (size === "standard") {
                    const previews = await page.evaluate(() => {
                      const labels = document.querySelectorAll('input[name="font"] + span');
                      return [...labels].map((el) => {
                        const family = getComputedStyle(el).fontFamily;
                        return document.fonts.check(`700 16px ${family}`, el.textContent) ? family : "";
                      });
                    });
                    if (previews[0] !== systemFont || !previews[1]?.includes("BIZ UDPGothic Preview")
                        || !previews[2]?.includes("BIZ UDPMincho Preview")) {
                      failures.push(`${label}: フォントの選択肢が各書体で表示されていません (${previews.join(" / ")})`);
                    }
                  }
                  const key = font + size;
                  const samples = await page.evaluate(measureLines);
                  if (url === "/" && samples.some((item) => item.role && /(^| \/ )／/.test(item.lines))) {
                    failures.push(`${label}: 肩書きの「／」が行頭に来ています`);
                  }
                  if (!rubyOn) baselines.set(key, samples);
                  else {
                    const before = baselines.get(key);
                    for (const [i, item] of samples.entries()) {
                      if (item.lines !== before[i]?.lines) {
                        failures.push(`${label}: 改行位置が違います (${before[i]?.lines} → ${item.lines})`);
                      } else if (item.positions.some((x, j) => Math.abs(x - before[i].positions[j]) > 0.4)) {
                        failures.push(`${label}: 字間が違います (${item.lines})`);
                      }
                      if (item.maxGap > 0.4) failures.push(`${label}: 漢字の間に ${item.maxGap}px の余白 (${item.lines})`);
                    }
                  }
                }
                await capture(start, label);
              }
            }
          }
        }
      }

      await page.addScriptTag({ content: axeSource });
      for (const rubyOn of [true, false]) {
        await page.evaluate((rubyOn) => {
          const root = document.documentElement;
          root.classList.remove("font-gothic", "font-mincho", "mode-large", "mode-xlarge", "bg-cream", "bg-dark", "mode-contrast", "mode-ruby");
          root.classList.toggle("mode-ruby", rubyOn);
          const panel = document.getElementById("settings-panel");
          if (panel) panel.hidden = false;
        }, rubyOn);
        const start = failures.length;
        if (!rubyOn && await page.locator("rt").first().isVisible()) failures.push(`${engine} ${url}: ルビオフで読みが見えます`);
        const axeIds = await page.evaluate(async () => (await axe.run(document)).violations.map((v) => v.id));
        if (axeIds.length) failures.push(`${engine} ${url} ${width} ruby=${rubyOn}: axe ${axeIds.join(", ")}`);
        await capture(start, `${engine} ${url} ${width} axe ruby=${rubyOn}`);
      }

      await page.close();
      if (context) await context.close();
    }
  }

  await browser.close();
}

server.close();

if (failures.length) {
  console.log(`テスト失敗 (${failures.length}件):`);
  for (const failure of failures.slice(0, 40)) console.log("- " + failure);
  process.exit(1);
}
console.log(`ルビ配置OK (${combos}通り)`);
