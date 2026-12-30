#!/usr/bin/env node
/**
 * Check ruby against parent text, neighboring ruby, and borders.
 * Combination: Chromium and WebKit × 3 fonts × 3 sizes × 3 backgrounds × contrast on/off × 320/390/1280.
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
      for (const font of fonts) {
        for (const size of sizes) {
          for (const bg of bgs) {
            for (const contrast of contrasts) {
              await page.evaluate(({ font, size, bg, contrast }) => {
                const root = document.documentElement;
                root.classList.remove("font-gothic", "font-mincho", "mode-large", "mode-xlarge", "bg-cream", "bg-dark", "mode-contrast");
                root.classList.toggle("font-gothic", font === "gothic");
                root.classList.toggle("font-mincho", font === "mincho");
                root.classList.toggle("mode-large", size === "large" || size === "xlarge");
                root.classList.toggle("mode-xlarge", size === "xlarge");
                root.classList.toggle("bg-cream", bg === "cream");
                root.classList.toggle("bg-dark", bg === "dark");
                root.classList.toggle("mode-contrast", contrast);
                root.classList.add("mode-ruby");
                const panel = document.getElementById("settings-panel");
                if (panel) panel.hidden = false;
                window.dispatchEvent(new Event("resize"));
              }, { font, size, bg, contrast });
              await page.evaluate(async () => {
                await document.fonts.ready;
                window.dispatchEvent(new Event("resize"));
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              });
              combos++;
              const layout = await page.evaluate(collectLayout);
              const label = `${engine} ${url} ${width} ${font} ${size} ${bg} contrast=${contrast}`;
              if (layout.overflow) failures.push(`${label}: 横スクロールがあります`);
              if (layout.sticky && Math.abs(layout.navOffset - Math.ceil(layout.headerHeight)) > 1) {
                failures.push(`${label}: 固定ナビの高さと scroll-padding-top が一致しません`);
              }
              if (layout.issues.length) {
                failures.push(`${label}: ルビの配置が崩れています (${layout.issues[0].type})`);
              }
            }
          }
        }
      }

      if (axeSource) {
        await page.evaluate(() => {
          const root = document.documentElement;
          root.classList.remove("font-gothic", "font-mincho", "mode-large", "mode-xlarge", "bg-cream", "bg-dark", "mode-contrast");
          root.classList.add("mode-ruby");
          const panel = document.getElementById("settings-panel");
          if (panel) panel.hidden = false;
        });
        await page.addScriptTag({ content: axeSource });
        const axeIds = await page.evaluate(async () => (await axe.run(document)).violations.map((v) => v.id));
        if (axeIds.length) failures.push(`${engine} ${url} ${width}: axe ${axeIds.join(", ")}`);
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
  await browser.close();
}

server.close();

if (failures.length) {
  console.log("テスト失敗:");
  for (const failure of failures.slice(0, 20)) console.log("- " + failure);
  process.exit(1);
}
console.log(`ルビ配置OK (${combos}通り)`);
