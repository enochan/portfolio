#!/usr/bin/env node
/**
 * Check ruby against parent text, neighboring ruby, and borders.
 * Combination: Chromium and WebKit × 3 fonts × 3 sizes × 3 backgrounds × contrast on/off × 320/390/1280 × ruby on/off.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    try {
      return require("/tmp/pw/node_modules/playwright");
    } catch {
      return null;
    }
  }
}

function loadAxeSource() {
  const candidates = [
    path.join(root, "node_modules/axe-core/axe.min.js"),
    "/tmp/pw/node_modules/axe-core/axe.min.js",
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  }
  return null;
}

const playwright = loadPlaywright();
if (!playwright) {
  console.log("ルビ配置のブラウザ確認をスキップしました。");
  process.exit(0);
}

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

function collectLayout() {
  const issues = [];
  const sameLine = (a, b) => {
    const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return overlapY > Math.min(a.height, b.height) * 0.4;
  };
  for (const ruby of document.querySelectorAll("ruby")) {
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
  const header = document.querySelector("header.band-cobalt");
  return {
    issues,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    sticky: header ? getComputedStyle(header).position === "sticky" : false,
    navOffset: parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0,
    headerHeight: header ? header.getBoundingClientRect().height : 0,
  };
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
const axeSource = loadAxeSource();
const failures = [];
let combos = 0;

for (const engine of engines) {
  const browser = await launchEngine(engine);
  for (const url of pages) {
    for (const width of widths) {
      const { page, context } = await newPage(browser, engine, width);
      await page.goto(`http://127.0.0.1:${port}${url}`, { waitUntil: "networkidle" });
      for (const rubyOn of [true, false]) {
        for (const font of fonts) {
          for (const size of sizes) {
            for (const bg of bgs) {
              for (const contrast of contrasts) {
                if (engine === "webkit") console.error(`webkit ${url} ${width} ${font} ${size} ${bg} ${contrast} ${rubyOn}`);
                await page.evaluate(({ font, size, bg, contrast, rubyOn }) => {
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
                  window.dispatchEvent(new Event("resize"));
                }, { font, size, bg, contrast, rubyOn });
                await page.evaluate(async () => {
                  await document.fonts.ready;
                  window.dispatchEvent(new Event("resize"));
                  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                });
                combos++;
                if (combos % 100 === 0) console.error(`progress ${combos} ${engine} ${url} ${width}`);
                const layout = await page.evaluate(collectLayout);
                const label = `${engine} ${url} ${width} ${font} ${size} ${bg} contrast=${contrast} ruby=${rubyOn}`;
                if (layout.overflow) failures.push(`${label}: 横スクロールがあります`);
                if (layout.sticky && Math.abs(layout.navOffset - Math.ceil(layout.headerHeight)) > 1) {
                  failures.push(`${label}: 固定ナビの高さと scroll-padding-top が一致しません`);
                }
                if (rubyOn && layout.issues.length) {
                  failures.push(`${label}: ルビの配置が崩れています (${layout.issues[0].type})`);
                }
                if (!rubyOn && layout.issues.some((issue) => issue.type === "legend-border" || issue.type === "panel-border")) {
                  failures.push(`${label}: 枠線との重なりがあります (${layout.issues[0].type})`);
                }
                if (url === "/") {
                  const slashAtStart = await page.evaluate(() => {
                    const role = document.querySelector(".id-role");
                    if (!role) return false;
                    const walker = document.createTreeWalker(role, NodeFilter.SHOW_TEXT);
                    const chars = [];
                    let node;
                    while ((node = walker.nextNode())) {
                      if (node.parentElement?.closest("rt")) continue;
                      for (let i = 0; i < node.textContent.length; i++) {
                        const range = document.createRange();
                        range.setStart(node, i);
                        range.setEnd(node, i + 1);
                        const rect = range.getBoundingClientRect();
                        if (rect.width || rect.height) chars.push({ ch: node.textContent[i], top: rect.top, left: rect.left });
                      }
                    }
                    const lines = [];
                    for (const c of chars) {
                      const line = lines.find((item) => Math.abs(item.top - c.top) < 4);
                      if (line) line.chars.push(c);
                      else lines.push({ top: c.top, chars: [c] });
                    }
                    return lines.some((line) => line.chars.sort((a, b) => a.left - b.left)[0]?.ch === "／");
                  });
                  if (slashAtStart) failures.push(`${label}: 肩書きの「／」が行頭に来ています`);
                }
              }
            }
          }
        }
      }

      if (axeSource) {
        for (const rubyOn of [true, false]) {
          await page.evaluate((rubyOn) => {
            const root = document.documentElement;
            root.classList.remove("font-gothic", "font-mincho", "mode-large", "mode-xlarge", "bg-cream", "bg-dark", "mode-contrast", "mode-ruby");
            root.classList.toggle("mode-ruby", rubyOn);
            const panel = document.getElementById("settings-panel");
            if (panel) panel.hidden = false;
          }, rubyOn);
          await page.addScriptTag({ content: axeSource });
          const axeIds = await page.evaluate(async () => (await axe.run(document)).violations.map((v) => v.id));
          if (axeIds.length) failures.push(`${engine} ${url} ${width} ruby=${rubyOn}: axe ${axeIds.join(", ")}`);
        }
      } else {
        failures.push("axe-core が見つかりません");
      }

      await page.close();
      if (context) await context.close();
    }
  }

  const { page, context } = await newPage(browser, engine, 390);
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    document.documentElement.classList.add("font-mincho", "mode-ruby");
  });
  await page.evaluate(() => document.fonts.ready);
  const relationGap = await page.evaluate(() => {
    const title = [...document.querySelectorAll(".rec-title")].find((el) => el.textContent.includes("関係"));
    const rubies = [...title.querySelectorAll("ruby")];
    const rel = rubies.find((r) => r.querySelector("rb")?.textContent === "関係");
    const sei = rubies.find((r) => r.querySelector("rb")?.textContent === "性");
    return sei.querySelector("rt").getBoundingClientRect().left - rel.querySelector("rt").getBoundingClientRect().right;
  });
  if (relationGap < 0.4) failures.push(`${engine}: 明朝・標準で関係性の隣り合うルビが重なっています`);

  const rubyOffHidden = await page.evaluate(() => {
    document.documentElement.classList.remove("mode-ruby");
    const rt = document.querySelector("rt");
    return rt ? getComputedStyle(rt).display === "none" : false;
  });
  if (!rubyOffHidden) failures.push(`${engine}: ルビオフのとき rt が隠れていません`);

  await page.close();
  if (context) await context.close();

  for (const width of [320, 390, 1280]) {
    const opened = await newPage(browser, engine, width);
    await opened.page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
    const wrap = await opened.page.evaluate(async () => {
      const visibleText = (el) => {
        const clone = el.cloneNode(true);
        clone.querySelectorAll("rt, rp").forEach((node) => node.remove());
        return clone.textContent.replace(/[\u2060\u200b]/g, "");
      };
      const lineMetrics = (el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const chars = [];
        let node;
        while ((node = walker.nextNode())) {
          if (node.parentElement?.closest("rt, rp")) continue;
          for (let i = 0; i < node.textContent.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const rect = range.getBoundingClientRect();
            if (rect.width || rect.height) chars.push({ ch: node.textContent[i], top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right });
          }
        }
        const lines = [];
        for (const ch of chars) {
          const line = lines.find((item) => Math.abs(item.top - ch.top) < 14);
          if (line) {
            line.top = Math.min(line.top, ch.top);
            line.bottom = Math.max(line.bottom, ch.bottom);
            line.chars.push(ch);
          } else {
            lines.push({ top: ch.top, bottom: ch.bottom, chars: [ch] });
          }
        }
        lines.sort((a, b) => a.bottom - b.bottom);
        const advances = [];
        for (let i = 1; i < lines.length; i++) advances.push(lines[i].top - lines[i - 1].top);
        const typical = advances.length ? advances.slice().sort((a, b) => a - b)[Math.floor(advances.length / 2)] : 0;
        const empty = advances.some((advance) => typical > 0 && advance > typical * 1.7);
        let maxGap = 0;
        for (const line of lines) {
          const sorted = line.chars.slice().sort((a, b) => a.left - b.left);
          for (let i = 1; i < sorted.length; i++) {
            if (sorted[i].ch === " " || sorted[i - 1].ch === " " || sorted[i].ch === "\u00a0" || sorted[i - 1].ch === "\u00a0") continue;
            maxGap = Math.max(maxGap, sorted[i].left - sorted[i - 1].right);
          }
        }
        const short = lines.some((line) => line.chars.map((ch) => ch.ch || "").join("").replace(/[\s\u2060\u200b]/g, "").length <= 2);
        return { lines: lines.length, empty, maxGap, short, texts: lines.map((line) => line.chars.map((ch) => ch.ch || "").join("").replace(/[\u2060\u200b]/g, "")) };
      };
      const sample = () => {
        const titles = [...document.querySelectorAll(".rec-title")].filter((el) => visibleText(el).length >= 12);
        const lead = document.querySelector(".career-lead");
        const statement = document.querySelector(".def");
        return {
          titles: titles.map((el) => ({ text: visibleText(el), ...lineMetrics(el) })),
          lead: lead ? { text: visibleText(lead), ...lineMetrics(lead) } : null,
          statement: statement ? { text: visibleText(statement), ...lineMetrics(statement) } : null,
        };
      };
      const root = document.documentElement;
      root.classList.remove("font-gothic", "font-mincho", "mode-large", "mode-xlarge", "mode-ruby");
      await document.fonts.ready;
      const off = sample();
      root.classList.add("mode-ruby");
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const on = sample();
      return { off, on };
    });
    const label = `${engine} ${width}`;
    const targetOff = wrap.off.titles.find((item) => item.text.includes("測ること"));
    const targetOn = wrap.on.titles.find((item) => item.text.includes("測ること"));
    if (!targetOff || !targetOn) failures.push(`${label}: 活動タイトル「測ること・評価することが、支援と人を変える」が見つかりません`);
    else {
      if (targetOn.lines - targetOff.lines > 1) {
        failures.push(`${label}: 活動タイトルの行数がルビのオンとオフで違います (${targetOff.lines} / ${targetOn.lines})`);
      }
      if (targetOn.empty) failures.push(`${label}: 活動タイトルにルビ由来の空行があります`);
      if (targetOn.maxGap > 4.05) failures.push(`${label}: 活動タイトルのルビのあいだに余分なすき間があります (${targetOn.maxGap.toFixed(1)}px)`);
      if (targetOn.short) failures.push(`${label}: 活動タイトルに1〜2文字だけの行があります (${targetOn.texts.join(" / ")})`);
    }
    wrap.on.titles.forEach((item, index) => {
      const before = wrap.off.titles[index];
      if (!before) return;
      if (Math.abs(item.lines - before.lines) > 1) {
        failures.push(`${label}: 活動一覧の行数差が大きすぎます (${before.text.slice(0, 18)} ${before.lines} / ${item.lines})`);
      }
      if (item.empty) failures.push(`${label}: 活動一覧にルビ由来の空行があります`);
      if (item.maxGap > 4.05) failures.push(`${label}: 活動一覧の語間に余分なすき間があります (${item.maxGap.toFixed(1)}px)`);
      if (item.short) failures.push(`${label}: 活動一覧に1〜2文字だけの行があります (${item.texts.filter((line) => [...line.replace(/[\s\u2060\u200b]/g, "")].length <= 2).join(" / ")})`);
    });
    for (const key of ["lead", "statement"]) {
      const before = wrap.off[key];
      const after = wrap.on[key];
      if (!before || !after) continue;
      if (Math.abs(after.lines - before.lines) > 1) {
        failures.push(`${label}: 本文の行数がルビのオンとオフで大きく違います (${before.lines} / ${after.lines})`);
      }
      if (after.empty) failures.push(`${label}: 本文にルビ由来の空行があります`);
      if (after.maxGap > 4.05) failures.push(`${label}: 本文の語間に余分なすき間があります (${after.maxGap.toFixed(1)}px)`);
    }
    await opened.page.close();
    if (opened.context) await opened.context.close();
  }

  await browser.close();
}

server.close();

if (failures.length) {
  console.log("テスト失敗:");
  for (const failure of failures.slice(0, 40)) console.log("- " + failure);
  process.exit(1);
}
console.log(`ルビ配置OK (${combos}通り)`);
