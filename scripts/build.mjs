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

function fill(template, values) {
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error("missing placeholder " + key);
    return values[key];
  });
}

function sortByDateDesc(items) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (a.item.date === b.item.date) return a.index - b.index;
      return a.item.date < b.item.date ? 1 : -1;
    })
    .map((entry) => entry.item);
}

function tokyoToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isUpcoming(item, today) {
  return /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date > today;
}

function eventCard(item, heading = "h3") {
  const media = item.media ? `<span>${esc(item.media)}</span>` : "";
  const title = item.url ? `<a href="${esc(item.url)}">${esc(item.title)}</a>` : esc(item.title);
  const detail = item.detail ? `<span class="w">${esc(item.detail)}</span>` : "";
  const plan = item.plan ? `<span class="badge plan">予定</span>` : "";
  return `<li data-type="${esc(item.type)}" data-date="${esc(item.date)}"><div class="ev"><div class="meta">${plan}<span class="badge ${esc(item.type)}">${esc(item.label)}</span><time datetime="${esc(item.date)}">${esc(visibleDate(item.date, item.dateLabel))}</time>${media}</div><${heading}>${title}</${heading}>${detail}</div></li>`;
}

function workCard(item) {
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
  return `<li data-type="${esc(item.type)}"><div class="ev"><div class="meta">${meta}</div><h3${lang}>${esc(item.title)}</h3><span class="w">${esc(sub)}</span></div></li>`;
}

function workSortKey(item) {
  if (item.year) return item.year;
  return "0000";
}

function timelineHtml(events) {
  const sorted = sortByDateDesc(events);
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
      const items = byYear.get(year).map((item) => "   " + eventCard(item, "h4")).join("\n");
      return `  <div class="year">\n   <h3>${esc(year)}</h3>\n   <ol class="plain">\n${items}\n   </ol>\n  </div>`;
    })
    .join("\n");
}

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
  return `<img class="photo" src="${esc(src)}" alt="${esc(alt)}" width="88" height="88">`;
}

function itemText(item) {
  return [item.title, item.detail, item.media, item.body, item.work, item.note, item.venue].filter(Boolean).join(" ");
}

function keywordsOf(item) {
  return Array.isArray(item.keywords) ? item.keywords : [];
}

function catalog(site, events, works) {
  const items = [];
  for (const layer of site.layers || []) {
    items.push({ kind: "考え", title: layer.title, detail: layer.body, keywords: keywordsOf(layer), date: "" });
  }
  for (const event of events) {
    items.push({
      kind: event.label,
      title: event.title,
      detail: event.detail || event.media || "",
      url: event.url,
      keywords: keywordsOf(event),
      date: event.date,
      type: event.type,
    });
  }
  for (const work of works) {
    items.push({
      kind: { paper: "論文", patent: "特許", award: "受賞", book: "書籍" }[work.type] || work.type,
      title: work.title,
      detail: work.venue || work.work || work.note || "",
      keywords: keywordsOf(work),
      date: work.year || "",
      type: work.type,
    });
  }
  for (const book of site.recommendedBooks || []) {
    const keywords = [...new Set([...(Array.isArray(book.keywords) ? book.keywords : []), "読書・勉強"])];
    items.push({
      kind: "紹介したい本",
      title: book.title,
      detail: book.note || "",
      keywords,
      date: "",
    });
  }
  return items;
}

function themePanels(site, events, works) {
  const themes = site.themes || [];
  const items = catalog(site, events, works);
  const visible = themes
    .map((theme, index) => ({ theme, index, count: items.filter((item) => item.keywords.includes(theme)).length }))
    .filter((entry) => entry.count > 0);
  const buttons = visible
    .map((entry, order) => {
      const id = "theme-" + entry.index;
      return `    <button type="button" data-theme="${esc(id)}" aria-pressed="${order === 0 ? "true" : "false"}">${esc(entry.theme)}</button>`;
    })
    .join("\n");

  const panels = visible
    .map(({ theme, index }) => {
      const id = "theme-" + index;
      const matched = items.filter((item) => item.keywords.includes(theme));
      const related = [...new Set(matched.flatMap((item) => item.keywords).filter((word) => word !== theme && themes.includes(word)))];
      const hits = matched
        .slice()
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, 5);
      const relatedHtml = related.length
        ? `<ul class="related">${related
            .map((word) => {
              const target = "theme-" + themes.indexOf(word);
              return `<li><button type="button" data-theme="${esc(target)}">${esc(word)}</button></li>`;
            })
            .join("")}</ul>`
        : `<p>関連する言葉はありません。</p>`;
      const hitsHtml = hits.length
        ? `<ol class="hits">${hits
            .map((item) => {
              const title = item.url ? `<a href="${esc(item.url)}">${esc(item.title)}</a>` : esc(item.title);
              const detail = item.detail ? `<span class="w">${esc(item.detail)}</span>` : "";
              return `<li><div class="ev"><span class="badge">${esc(item.kind)}</span><h3>${title}</h3>${detail}</div></li>`;
            })
            .join("")}</ol>`
        : `<p>このテーマの実績はまだありません。</p>`;
      const relatedNodes = related
        .map((word) => {
          const target = "theme-" + themes.indexOf(word);
          return `<li><button type="button" class="node" data-theme="${esc(target)}">${esc(word)}</button></li>`;
        })
        .join("");
      const hitNodes = hits
        .map((item) => `<li><span class="node hit">${esc(item.title)}</span></li>`)
        .join("");
      return `   <div class="theme-panel" data-theme="${esc(id)}">
    <div class="theme-layout">
     <div class="theme-list">
      <h3>${esc(theme)}</h3>
      <p>関連する言葉</p>
      ${relatedHtml}
      <p>実績</p>
      ${hitsHtml}
     </div>
     <div class="graph" hidden>
      <p class="node main">${esc(theme)}</p>
      ${related.length ? `<ul class="graph-branch">${relatedNodes}</ul>` : ""}
      ${hits.length ? `<ul class="graph-branch">${hitNodes}</ul>` : `<p>このテーマの実績はまだありません。</p>`}
     </div>
    </div>
   </div>`;
    })
    .join("\n");
  return { buttons, panels };
}

function optionalSection(id, heading, items, render) {
  if (!Array.isArray(items) || items.length === 0) return "";
  return `<section id="${id}" aria-labelledby="h-${id}">
   <h2 id="h-${id}">${heading}</h2>
   <ol class="plain">
${items.map(render).join("\n")}
   </ol>
  </section>`;
}

function llmsText(site, works) {
  const url = site.siteUrl;
  const counts = { paper: 0, patent: 0, award: 0, book: 0 };
  for (const work of works) counts[work.type] = (counts[work.type] || 0) + 1;
  const layers = site.layers.map((layer) => `  - ${layer.title}：${layer.body}`).join("\n");
  const links = site.links
    .map((link) => {
      if (link.label === "researchmap") return `- [researchmap](${link.url})：${site.llms.presentationsNote}`;
      return `- [${link.label}](${link.url})`;
    })
    .join("\n");
  return `# ${site.name}

> ${site.llms.summary}

${site.llms.intro}

## 主な活動

- 考えていること
${layers}
- ${site.llms.talks}
- ${site.llms.writes}
- ${site.llms.archive} ${url}archive/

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

const site = readJson("data/site.json");
const events = readJson("events.json");
const works = readJson("works.json");
const template = fs.readFileSync(path.join(root, "src/index.template.html"), "utf8");
const archiveTemplate = fs.readFileSync(path.join(root, "src/archive.template.html"), "utf8");

const today = tokyoToday();
const activities = sortByDateDesc(events.filter((item) => item.type !== "career"));
const upcomingItems = activities.filter((item) => isUpcoming(item, today)).map((item) => ({ ...item, plan: true }));
const pastActivities = activities.filter((item) => !isUpcoming(item, today));
const careerItems = sortByDateDesc(events.filter((item) => item.type === "career"));
const featured = works.filter((item) => item.featured === true);
const featuredWorks = (
  featured.length
    ? featured
    : works.slice().sort((a, b) => workSortKey(b).localeCompare(workSortKey(a)))
).slice(0, 4);
const authoredBooks = works.filter((item) => item.type === "book");
const themes = themePanels(site, events, works);
const upcomingBlock = upcomingItems.length
  ? `<h3>今後の予定</h3>\n   <ol class="plain" id="upcoming-list">\n${upcomingItems.map((item) => "    " + eventCard(item)).join("\n")}\n   </ol>`
  : `<div id="upcoming-empty" hidden></div>`;

const html = fill(template, {
  TITLE: esc(site.title),
  DESCRIPTION: esc(site.description),
  SITE_URL: esc(site.siteUrl),
  NAME: esc(site.name),
  PHOTO: photoHtml(site),
  ROLE: site.roleLines.map(esc).join("<br>"),
  VISION: esc(site.visionLead + site.visionRest),
  DEFINITION: esc(site.definition),
  HERO_LINKS: site.heroLinks.map((link) => `<li><a href="${esc(link.url)}">${esc(link.label)}</a></li>`).join(""),
  LAYERS: site.layers
    .map((layer, index) => `    <li><h3>${esc(layer.title)}</h3><p>${esc(layer.body)}</p></li>`)
    .join("\n"),
  THEME_BUTTONS: themes.buttons,
  THEME_PANELS: themes.panels,
  NAV_PRODUCTS: site.products && site.products.length ? `<li><a href="#products">プロダクト</a></li>` : "",
  PRODUCTS: optionalSection("products", "関わったプロダクト", site.products, (item) => `    <li><div class="ev"><h3>${esc(item.name)}</h3><p class="w">${esc(item.role)}</p><p>${esc(item.description)}</p></div></li>`),
  CAREER: esc(site.career),
  UPCOMING: upcomingBlock,
  RECENT: pastActivities.slice(0, 5).map((item) => "    " + eventCard(item)).join("\n"),
  FEATURED_WORKS: featuredWorks.map((item) => "    " + workCard(item)).join("\n"),
  AUTHORED_BOOKS: authoredBooks.map((item) => "    " + workCard(item)).join("\n"),
  RECOMMENDED_BOOKS: site.recommendedBooks && site.recommendedBooks.length
    ? `<h3>紹介したい本</h3><ol class="plain">${site.recommendedBooks.map((item) => `<li><div class="ev"><h3>${esc(item.title)}</h3><p class="w">${esc(item.note || "")}</p></div></li>`).join("")}</ol>`
    : "",
  CAREER_ITEMS: careerItems.map((item) => "    " + eventCard(item)).join("\n"),
  EDUCATION: site.education.map((line) => `     <li>${esc(line)}</li>`).join("\n"),
  SOCIETIES: esc(site.societies),
  APPS: optionalSection("apps", "試してみる", site.apps, (item) => `    <li><div class="ev"><h3><a href="${esc(item.url)}">${esc(item.name)}</a></h3><p class="w">${esc(item.description || "")}</p></div></li>`),
  LINKS: site.links.map((link) => `    <li><a href="${esc(link.url)}">${esc(link.label)}</a></li>`).join("\n"),
  PRACTICE: site.practice.map((line) => `    <li>${esc(line)}</li>`).join("\n"),
  PRACTICE_OUTSIDE: esc(site.practiceOutside),
});

const archive = fill(archiveTemplate, {
  NAME: esc(site.name),
  SITE_URL: esc(site.siteUrl),
  WORKS_GUIDE: esc(site.worksGuide),
  RESEARCHMAP: esc(site.researchmapUrl),
  EVENT_COUNT: String(events.length),
  TIMELINE: timelineHtml(events),
  PRESENTATIONS: esc(site.presentationsUrl),
  WORKS: works.map((item) => "   " + workCard(item)).join("\n"),
});

if (html.includes("{{") || archive.includes("{{")) throw new Error("unfilled placeholder remains");

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "archive"), { recursive: true });
fs.writeFileSync(path.join(dist, "index.html"), html);
fs.writeFileSync(path.join(dist, "archive", "index.html"), archive);
fs.writeFileSync(path.join(dist, "llms.txt"), llmsText(site, works));
for (const name of ["favicon.ico", "apple-touch-icon.png", "events.json", "works.json"]) {
  fs.copyFileSync(path.join(root, name), path.join(dist, name));
}
fs.copyFileSync(path.join(root, "public/_headers"), path.join(dist, "_headers"));
const photoSrc = site.photo && typeof site.photo.src === "string" ? site.photo.src.trim() : "";
if (photoSrc) fs.copyFileSync(path.join(root, "public", photoSrc), path.join(dist, photoSrc));

console.log("built dist/");
