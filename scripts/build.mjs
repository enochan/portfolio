#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
}

function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function visibleDate(date, label) {
  if (label) return label;
  const m = String(date || "").match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!m) return "";
  let text = Number(m[1]) + "年" + Number(m[2]) + "月";
  if (m[3]) text += Number(m[3]) + "日";
  return text;
}

function eventItem(item) {
  const media = item.media ? `<span>${esc(item.media)}</span>` : "";
  const title = item.url
    ? `<a href="${esc(item.url)}">${esc(item.title)}</a>`
    : esc(item.title);
  const detail = item.detail ? `<span class="w">${esc(item.detail)}</span>` : "";
  return `<li data-type="${esc(item.type)}"><div class="ev"><div class="meta"><span class="badge">${esc(item.label)}</span><time datetime="${esc(item.date)}">${esc(visibleDate(item.date, item.dateLabel))}</time>${media}</div><h4>${title}</h4>${detail}</div></li>`;
}

function timelineHtml(events) {
  const sorted = events
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (a.item.date === b.item.date) return a.index - b.index;
      return a.item.date < b.item.date ? 1 : -1;
    })
    .map((entry) => entry.item);

  const years = [];
  const byYear = new Map();
  for (const item of sorted) {
    const year = item.date.slice(0, 4);
    if (!byYear.has(year)) {
      byYear.set(year, []);
      years.push(year);
    }
    byYear.get(year).push(item);
  }

  return years
    .map((year) => {
      const items = byYear.get(year).map((item) => "       " + eventItem(item)).join("\n");
      return `     <div class="year">\n      <h3>${esc(year)}</h3>\n      <ol class="tl">\n${items}\n      </ol>\n     </div>`;
    })
    .join("\n\n");
}

function workItem(item) {
  const label = { paper: "論文", patent: "特許", award: "受賞", book: "書籍" }[item.type] || item.type;
  let meta = `<span class="badge">${esc(label)}</span>`;
  if (item.type === "patent") meta += `<span class="when">${esc(item.number)}</span>`;
  else if (item.year) meta += `<time datetime="${esc(item.year)}">${esc(item.year)}年</time>`;
  if (item.reviewed) meta += `<span class="rev">査読あり</span>`;
  const english = item.lang === "en" || (/[A-Za-z]/.test(item.title) && !/[\u3040-\u30ff\u4e00-\u9faf]/.test(item.title));
  const lang = english ? ' lang="en"' : "";
  const bits = [];
  if (item.work) bits.push("「" + item.work + "」");
  if (item.venue) bits.push(item.venue);
  if (item.people) bits.push(item.people);
  if (item.note) bits.push(item.note);
  const sub = bits.join("。") + (bits.length ? "。" : "");
  return `    <li data-type="${esc(item.type)}"><div class="ev"><div class="meta">${meta}</div><h3${lang}>${esc(item.title)}</h3><span class="w">${esc(sub)}</span></div></li>`;
}

function llmsText(site, works) {
  const url = site.siteUrl;
  const counts = { paper: 0, patent: 0, award: 0, book: 0 };
  for (const work of works) counts[work.type] = (counts[work.type] || 0) + 1;
  const layers = site.layers
    .map((layer) => `  - ${layer.title}：${layer.body}`)
    .join("\n");
  const links = site.links
    .map((link) => {
      if (link.label === "researchmap") {
        return `- [researchmap](${link.url})：${site.llms.presentationsNote}`;
      }
      return `- [${link.label}](${link.url})`;
    })
    .join("\n");

  return `# ${site.name}

> ${site.llms.summary}

${site.llms.intro}

## 主な活動

- AI活用の3つのレイヤー
${layers}
- ${site.llms.talks}
- ${site.llms.writes}

## 研究業績

- ${site.llms.researchLead}
- ${site.llms.patents}
- ページに出している論文は${counts.paper}件、受賞は${counts.award}件、書籍は${counts.book}件です。${site.llms.worksNote}
- ${site.llms.education}
- ${site.llms.societies}

## このサイトで守っていること

${site.practice.map((line) => `- ${line}`).join("\n")}
- ${site.practiceOutside}

## 連絡

- [お問い合わせフォーム](${url}#contact)：${site.llms.contactLead}
- ${site.llms.contactFields}
- ${site.llms.contactRequest}
- ${site.llms.contactReply}
- ${site.llms.contactFormSubmit}

## リンク

- [ポートフォリオサイト](${url})：${site.llms.siteBlurb}
${links}
`;
}

function fill(template, values) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error("missing placeholder " + key);
    return values[key];
  });
}

const site = readJson("data/site.json");
const events = readJson("events.json");
const works = readJson("works.json");
const template = fs.readFileSync(path.join(root, "src/index.template.html"), "utf8");

function photoHtml(site) {
  const photo = site.photo;
  if (!photo || typeof photo !== "object") return "";
  const src = typeof photo.src === "string" ? photo.src.trim() : "";
  const alt = typeof photo.alt === "string" ? photo.alt.trim() : "";
  if (!src) return "";
  if (!alt) throw new Error("data/site.json: 顔写真を出すときは alt が必要です。");
  if (!/^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(src)) {
    throw new Error("data/site.json: photo.src は public/ 内の画像ファイル名にしてください。");
  }
  const file = path.join(root, "public", src);
  if (!fs.existsSync(file)) throw new Error("顔写真のファイルがありません: public/" + src);
  return `    <img class="photo" src="${esc(src)}" alt="${esc(alt)}" width="120" height="120">\n`;
}

const html = fill(template, {
  TITLE: esc(site.title),
  DESCRIPTION: esc(site.description),
  SITE_URL: esc(site.siteUrl),
  NAME: esc(site.name),
  PHOTO: photoHtml(site),
  EYEBROW: esc(site.eyebrow),
  ROLE: site.roleLines.map(esc).join("<br>"),
  VISION_LEAD: esc(site.visionLead),
  VISION_REST: esc(site.visionRest),
  DEFINITION: esc(site.definition),
  CAREER: esc(site.career),
  LAYERS: site.layers
    .map(
      (layer, index) =>
        `    <li><span class="n" aria-hidden="true">${index + 1}</span><h3>${esc(layer.title)}</h3><p>${esc(layer.body)}</p></li>`
    )
    .join("\n"),
  CURRENT_ROLE_TITLE: esc(site.currentRoleTitle),
  CURRENT_ROLE_ITEMS: site.currentRoleItems.map((line) => `       <li>${esc(line)}</li>`).join("\n"),
  LINKS: site.links.map((link) => `      <li><a href="${esc(link.url)}">${esc(link.label)}</a></li>`).join("\n"),
  EVENT_COUNT: String(events.length),
  TIMELINE: timelineHtml(events),
  PRESENTATIONS_URL: esc(site.presentationsUrl),
  WORKS_INTRO: esc(site.worksIntro),
  WORKS: works.map(workItem).join("\n"),
  EDUCATION: site.education.map((line) => `     <li>${esc(line)}</li>`).join("\n"),
  SOCIETIES: esc(site.societies),
  PRACTICE: site.practice.map((line) => `    <li>${esc(line)}</li>`).join("\n"),
  PRACTICE_OUTSIDE: esc(site.practiceOutside),
});

if (html.includes("{{")) throw new Error("unfilled placeholder remains");

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, "index.html"), html);
fs.writeFileSync(path.join(dist, "llms.txt"), llmsText(site, works));
for (const name of ["favicon.ico", "apple-touch-icon.png", "events.json", "works.json"]) {
  fs.copyFileSync(path.join(root, name), path.join(dist, name));
}
fs.copyFileSync(path.join(root, "public/_headers"), path.join(dist, "_headers"));
const photoSrc = site.photo && typeof site.photo.src === "string" ? site.photo.src.trim() : "";
if (photoSrc) fs.copyFileSync(path.join(root, "public", photoSrc), path.join(dist, photoSrc));

console.log("built dist/");
