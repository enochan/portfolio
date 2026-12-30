#!/usr/bin/env node
/**
 * Check ruby against parent text, neighboring ruby, and borders.
 * Combination: 3 fonts × 3 sizes × 3 backgrounds × contrast on/off × 320/390/1280.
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
    if (!rt || !rb || getComputedStyle(rt).display === "none") continue;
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
    for (const rtRect of rtRects) {
      for (const rbRect of rbRects) {
        if (!sameLine(rtRect, rbRect)) continue;
        if (rbRect.top - rtRect.bottom < -3.2) {
          issues.push({ type: "parent", text: ruby.textContent, gap: rbRect.top - rtRect.bottom });
        }
      }
      let node = ruby.parentElement;
      while (node && node !== document.documentElement) {
        const borderTop = parseFloat(getComputedStyle(node).borderTopWidth) || 0;
        if (borderTop > 0) {
          const gap = rtRect.top - (node.getBoundingClientRect().top + borderTop);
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

const server = await startServer();
const { port } = server.address();
const chrome = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"].find((p) => fs.existsSync(p));
const browser = await playwright.chromium.launch({
  executablePath: chrome,
  args: ["--font-render-hinting=none"],
});
const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
const failures = [];
let combos = 0;

for (const url of pages) {
  await page.goto(`http://127.0.0.1:${port}${url}`, { waitUntil: "networkidle" });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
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
            await page.evaluate(() => document.fonts.ready);
            combos++;
            const layout = await page.evaluate(collectLayout);
            if (layout.overflow) failures.push(`${url} ${width} ${font} ${size} ${bg} contrast=${contrast}: 横スクロールがあります`);
            if (layout.sticky && Math.abs(layout.navOffset - Math.ceil(layout.headerHeight)) > 1) {
              failures.push(`${url} ${width} ${font} ${size}: 固定ナビの高さと scroll-padding-top が一致しません`);
            }
            if (layout.issues.length) {
              failures.push(`${url} ${width} ${font} ${size} ${bg} contrast=${contrast}: ルビが重なっています (${layout.issues[0].type})`);
            }
          }
        }
      }
    }
  }
}

await page.setViewportSize({ width: 390, height: 900 });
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
if (relationGap < 0.4) failures.push("明朝・標準で関係性の隣り合うルビが重なっています");

await browser.close();
server.close();

if (failures.length) {
  console.log("テスト失敗:");
  for (const failure of failures.slice(0, 20)) console.log("- " + failure);
  process.exit(1);
}
console.log(`ルビ配置OK (${combos}通り)`);
