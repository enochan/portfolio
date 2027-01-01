#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { DomUtils, parseDocument } from "htmlparser2";
import { RECENT_LIMIT, tokyoToday, isUpcoming } from "../src/activity.js";
import { LIMITS } from "../src/contact-validation.js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDefaultJapaneseParser } from "budoux";
import { createRubyEngine, rubyDocument } from "./ruby.mjs";

const jaParser = loadDefaultJapaneseParser();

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

function phraseHtml(text) {
  return esc(text);
}

const jaWords = new Intl.Segmenter("ja", { granularity: "word" });

function mergeHiragana(parts) {
  const merged = [];
  for (const part of parts) {
    const prev = merged.at(-1);
    if (prev && /[\u3040-\u309f]$/u.test(prev) && /^[\u3040-\u309f]/u.test(part)) merged[merged.length - 1] = prev + part;
    else merged.push(part);
  }
  return merged;
}

function splitLongPhrase(part) {
  if ([...part].length <= 16) return [part];
  const words = mergeHiragana([...jaWords.segment(part)].map((item) => item.segment));
  const units = [];
  for (const word of words) {
    const prev = units.at(-1);
    if (prev && /責任$/u.test(prev) && /^者/u.test(word)) units[units.length - 1] = prev + word;
    else units.push(word);
  }
  const glued = [];
  for (const word of units) {
    const prev = glued.at(-1);
    const suffix = /^[\u3040-\u309f]{1,3}$/u.test(word)
      || /^[\u3400-\u9fff]$/u.test(word)
      || /^[\u3400-\u9fff][\u3040-\u309f]+$/u.test(word)
      || /^[、。！？／・）」』]$/u.test(word);
    const katakana = prev && /[\u3040-\u30ff\u3400-\u9fffA-Za-z0-9]$/u.test(prev) && /^[\u30a0-\u30ff]/u.test(word) && [...prev + word].length <= 14;
    const latinJa = prev && /[A-Za-z0-9]$/u.test(prev) && /^[\u3040-\u30ff\u3400-\u9fff]/u.test(word) && [...prev + word].length <= 14;
    const kanjiRun = prev && /^[\u3400-\u9fff]+$/u.test(prev) && /^[\u3400-\u9fff]+$/u.test(word) && [...prev + word].length <= 8;
    const roleTail = prev && /管理$/u.test(prev) && /^責任者/u.test(word);
    const orgTail = prev && /[\u30a0-\u30ff\u3400-\u9fff]$/u.test(prev) && /^(学会|研究所|大学|学部|学科|協会|機構)$/u.test(word) && [...prev + word].length <= 14;
    const gluedLen = prev ? [...prev + word].length : 0;
    if (prev && gluedLen <= 16 && (suffix || katakana || latinJa || kanjiRun || roleTail || orgTail)) glued[glued.length - 1] = prev + word;
    else glued.push(word);
  }
  return glued.length ? glued : [part];
}

function phraseBreaks(text) {
  if (!/[\u3040-\u30ff\u3400-\u9fff]/.test(text)) return text;
  const phrases = mergeHiragana(jaParser.parse(text)).flatMap(splitLongPhrase);
  const kept = [];
  for (let i = 0; i < phrases.length; i++) {
    const prev = kept.at(-1);
    const next = phrases[i + 1] || "";
    if (prev && /^\s+$/.test(phrases[i]) && /研究所$/.test(prev) && /^所長/.test(next)) {
      kept[kept.length - 1] = prev + "\u00a0" + next;
      i += 1;
      continue;
    }
    if (prev && /研究所$/.test(prev) && /^所長/.test(phrases[i])) {
      kept[kept.length - 1] = prev + phrases[i];
      continue;
    }
    if (prev && /管理$/.test(prev) && /^責任者/.test(phrases[i])) {
      kept[kept.length - 1] = prev + phrases[i];
      continue;
    }
    if (prev && /日本$/.test(prev) && /^[\u3400-\u9fff]/u.test(phrases[i])) {
      kept[kept.length - 1] = prev + phrases[i];
      continue;
    }
    if (prev && [...prev + phrases[i]].length <= 16 && /[\u30a0-\u30ff\u3400-\u9fff]$/u.test(prev) && /^(学会|研究所|大学|学部|学科|協会|機構)/u.test(phrases[i])) {
      kept[kept.length - 1] = prev + phrases[i];
      continue;
    }
    if (prev && [...prev + phrases[i]].length <= 16 && /[A-Za-z0-9]$/u.test(prev) && /^[\u3040-\u30ff\u3400-\u9fff]/u.test(phrases[i])) {
      kept[kept.length - 1] = prev + phrases[i];
      continue;
    }
    if (prev && [...prev + phrases[i]].length <= 16 && /[\u3040-\u309f]$/u.test(prev) && /^[\u3040-\u309f]{1,4}$/u.test(phrases[i])) {
      kept[kept.length - 1] = prev + phrases[i];
      continue;
    }
    if (prev && /^[\u3400-\u9fff]+$/u.test(prev) && /^[\u3400-\u9fff]/u.test(phrases[i])) {
      const lead = phrases[i].match(/^[\u3400-\u9fff]+/u)[0];
      if ([...prev + lead].length <= 8) {
        kept[kept.length - 1] = prev + phrases[i];
        continue;
      }
    }
    kept.push(phrases[i]);
  }
  return kept.join("\u200b");
}

function phraseDocument(html) {
  return html.replace(/<title\b[\s\S]*?<\/title>|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<ruby\b[\s\S]*?<\/ruby>|<[^>]+>|[^<]+/gi, (chunk) => (
    chunk.startsWith("<") ? chunk : phraseBreaks(chunk)
  ));
}

function wrapTail(inner, count = 3) {
  const tokens = inner.match(/<[^>]+>|[^<]+/g) || [];
  let seen = 0;
  let startToken = tokens.length;
  let inRt = false;
  for (let i = tokens.length - 1; i >= 0 && seen < count; i--) {
    const token = tokens[i];
    if (token.startsWith("<")) {
      if (/^<\/(rt|rp)\b/i.test(token)) inRt = true;
      if (/^<(rt|rp)\b/i.test(token)) inRt = false;
      continue;
    }
    if (inRt) continue;
    for (let j = token.length - 1; j >= 0 && seen < count; j--) {
      if (token[j] === "\u200b" || token[j] === "\u2060") continue;
      seen += 1;
      startToken = i;
    }
  }
  if (seen < count || startToken <= 0) return inner;
  let depth = 0;
  for (let i = 0; i < startToken; i++) {
    if (/^<(ruby|span)\b/i.test(tokens[i])) depth += 1;
    if (/^<\/(ruby|span)>/i.test(tokens[i])) depth -= 1;
  }
  while (startToken > 0 && depth > 0) {
    startToken -= 1;
    if (/^<(ruby|span)\b/i.test(tokens[startToken])) depth -= 1;
    if (/^<\/(ruby|span)>/i.test(tokens[startToken])) depth += 1;
  }
  const before = tokens.slice(0, startToken).join("");
  const tail = tokens.slice(startToken).join("");
  if (!before || !tail || /<span class="keep-tail">/.test(tail) && !tail.includes("</span>")) return inner;
  return `${before}<span class="keep-tail">${tail}</span>`;
}

// ルビ付きの漢字は箱として扱われ禁則が効かないので、前後の約物と離れないようにする。
function keepPunctuation(html) {
  return html.replace(/<div class="statement">[\s\S]*?<\/div>|<p class="project-body">[\s\S]*?<\/p>/g, (block) =>
    block.replace(/([「（]?)(<ruby>(?:(?!<\/ruby>)[\s\S])*<\/ruby>)([、。」）・]*)/g, (all, open, ruby, close) =>
      open || close ? `<span class="punct-keep">${open}${ruby}${close}</span>` : all));
}

function keepLineTails(html) {
  return keepPunctuation(html).replace(/(<h[34] class="rec-title"[^>]*>)([\s\S]*?)(<\/h[34]>)|(<p class="rec-sub">)([\s\S]*?)(<\/p>)|(<p class="career-lead">)([\s\S]*?)(<\/p>)|(<p class="def">)([\s\S]*?)(<\/p>)/g, (all, hOpen, hInner, hClose, pOpen, pInner, pClose, leadOpen, leadInner, leadClose, defOpen, defInner, defClose) => {
    if (hOpen) {
      // リンクの中に複数行の inline-block があると、下線が最終行にしか付かない。
      if (hInner.startsWith("<a ")) return all;
      return hOpen + wrapTail(hInner) + hClose;
    }
    if (pOpen) return pOpen + wrapTail(pInner) + pClose;
    if (leadOpen) return leadOpen + wrapTail(leadInner) + leadClose;
    return defOpen + wrapTail(defInner) + defClose;
  });
}

function keepHtmlText(text) {
  return esc(text).replace(/（[^）]*）/g, (part) => `<span class="nowrap">${part}</span>`);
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

const WORK_TAGS = { paper: "論文", patent: "特許", award: "受賞", book: "書籍" };

function eventTag(item) {
  return typeof item.label === "string" ? item.label.trim() : "";
}

function workTag(item) {
  if (typeof item.type !== "string" || !item.type.trim()) return "";
  return WORK_TAGS[item.type] || item.type;
}

function tagHtml(label) {
  return label ? `<p class="kind-tag">${esc(label)}</p>` : "";
}

const LINE2_SEP = " ｜ ";

function textBit(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function joinLine2(bits) {
  return bits.filter(Boolean).join(LINE2_SEP);
}

function eventLine2(item) {
  if (item.type === "write") return textBit(item.media);
  if (item.type === "talk" || item.type === "career" || item.type === "make") return textBit(item.detail);
  return textBit(item.detail) || textBit(item.media);
}

const FILTER_KINDS = [
  { type: "talk", label: "登壇・講座", swatch: "var(--cobalt)" },
  { type: "write", label: "執筆・インタビュー", labelHtml: '執筆・<span class="choice-keep">インタビュー</span>', swatch: "var(--ink)" },
  { type: "make", label: "製作", swatch: "var(--invalid)" },
  { type: "career", label: "経歴", swatch: "var(--yellow)" },
  { type: "paper", label: "論文", swatch: "var(--ink)" },
  { type: "patent", label: "特許", swatch: "var(--cobalt)" },
  { type: "award", label: "受賞", swatch: "var(--yellow)" },
  { type: "book", label: "書籍", swatch: "var(--ink-sub)" },
];

function filterChoicesHtml(events, works) {
  const present = new Set(
    [...events, ...works]
      .map((item) => (item && typeof item.type === "string" ? item.type : ""))
      .filter(Boolean),
  );
  return FILTER_KINDS
    .filter((kind) => present.has(kind.type))
    .map((kind) => `      <label class="choice"><input type="radio" name="tl-kind" value="${esc(kind.type)}"><span class="sw" style="background:${kind.swatch}" aria-hidden="true"></span><span>${kind.labelHtml || esc(kind.label)}</span></label>`)
    .join("\n");
}

function workLine2(item) {
  if (item.type === "paper") {
    return joinLine2([textBit(item.venue), textBit(item.people), item.reviewed === true ? "査読あり" : ""]);
  }
  if (item.type === "book") {
    return joinLine2([textBit(item.venue), textBit(item.people), textBit(item.note)]);
  }
  if (item.type === "award") {
    return joinLine2([textBit(item.work), textBit(item.people)]);
  }
  if (item.type === "patent") {
    return joinLine2([textBit(item.number), textBit(item.people)]);
  }
  return "";
}

function peopleHtml(people) {
  const text = textBit(people);
  return text ? `<span class="no-ruby">${esc(text)}</span>` : "";
}

function workLine2Html(item) {
  const bits = [];
  if (item.type === "paper") {
    bits.push(textBit(item.venue) ? keepHtmlText(item.venue) : "", peopleHtml(item.people), item.reviewed === true ? "査読あり" : "");
  } else if (item.type === "book") {
    bits.push(textBit(item.venue) ? keepHtmlText(item.venue) : "", peopleHtml(item.people), textBit(item.note) ? keepHtmlText(item.note) : "");
  } else if (item.type === "award") {
    bits.push(textBit(item.work) ? keepHtmlText(item.work) : "", peopleHtml(item.people));
  } else if (item.type === "patent") {
    bits.push(textBit(item.number) ? keepHtmlText(item.number) : "", peopleHtml(item.people));
  }
  return bits.filter(Boolean).join(LINE2_SEP);
}

function dateSlotHtml(datetime, visible, plan) {
  const planHtml = plan ? `<span class="plan">予定 ｜ </span>` : "";
  if (datetime && visible) {
    return `<p class="rec-meta">${planHtml}<time datetime="${esc(datetime)}">${esc(visible)}</time></p>`;
  }
  return `<p class="rec-meta rec-meta-empty">${planHtml}</p>`;
}

function line2Html(text) {
  return text ? `<p class="rec-sub">${keepHtmlText(text)}</p>` : "";
}

function line2RawHtml(html) {
  return html ? `<p class="rec-sub">${html}</p>` : "";
}

function eventCard(item, heading = "h3") {
  const title = item.url ? `<a href="${esc(item.url)}">${esc(item.title)}</a>` : esc(item.title);
  return `<li class="rec-item" data-type="${esc(item.type || "")}" data-date="${esc(item.date || "")}">${tagHtml(eventTag(item))}${dateSlotHtml(item.date, visibleDate(item.date, item.dateLabel), item.plan)}<div class="rec-body"><${heading} class="rec-title">${title}</${heading}>${line2Html(eventLine2(item))}</div></li>`;
}

function workCard(item, heading = "h3") {
  const english = item.lang === "en" || (/[A-Za-z]/.test(item.title) && !/[\u3040-\u30ff\u4e00-\u9faf]/.test(item.title));
  const lang = english ? ' lang="en"' : "";
  const title = english ? esc(item.title) : phraseHtml(item.title);
  const dateAttr = item.year ? ` data-date="${esc(item.year)}"` : "";
  return `<li class="rec-item" data-type="${esc(item.type || "")}"${dateAttr}>${tagHtml(workTag(item))}${dateSlotHtml(item.year, item.year, false)}<div class="rec-body"><${heading} class="rec-title"${lang}>${title}</${heading}>${line2RawHtml(workLine2Html(item))}</div></li>`;
}

function careerCard(item) {
  const date = item.dateLabel || visibleDate(item.date);
  const detail = item.detail ? `<p>${phraseHtml(item.detail)}</p>` : "";
  return `<li><span class="career-date">${esc(date)}</span><h3>${phraseHtml(item.title)}</h3>${detail}</li>`;
}

function workSortKey(item) {
  if (item.year) return item.year;
  return "0000";
}

function itemDateValue(item) {
  if (typeof item.date === "string" && item.date) return item.date;
  if (typeof item.year === "string" && item.year) return item.year;
  return "";
}

function dateSortParts(value) {
  const raw = String(value || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { year: raw.slice(0, 4), precision: 3, key: raw };
  if (/^\d{4}-\d{2}$/.test(raw)) return { year: raw.slice(0, 4), precision: 2, key: raw };
  if (/^\d{4}$/.test(raw)) return { year: raw, precision: 1, key: raw };
  return { year: "", precision: 0, key: "" };
}

function sortMixedDesc(entries) {
  return entries
    .map((entry, index) => ({ entry, index, parts: dateSortParts(itemDateValue(entry.item)) }))
    .sort((a, b) => {
      if (a.parts.year !== b.parts.year) {
        if (!a.parts.year) return 1;
        if (!b.parts.year) return -1;
        return a.parts.year < b.parts.year ? 1 : -1;
      }
      if (a.parts.precision !== b.parts.precision) return b.parts.precision - a.parts.precision;
      if (a.parts.key !== b.parts.key) return a.parts.key < b.parts.key ? 1 : -1;
      return a.index - b.index;
    })
    .map((row) => row.entry);
}

function mixedCard(entry, heading = "h3") {
  return entry.kind === "work" ? workCard(entry.item, heading) : eventCard(entry.item, heading);
}

function timelineHtml(events, works) {
  const mixed = sortMixedDesc([
    ...events.map((item, index) => ({ kind: "event", item, index })),
    ...works.map((item, index) => ({ kind: "work", item, index: events.length + index })),
  ]);
  const years = [];
  const byYear = new Map();
  const undated = [];
  for (const entry of mixed) {
    const year = dateSortParts(itemDateValue(entry.item)).year;
    if (!year) {
      undated.push(entry);
      continue;
    }
    if (!byYear.has(year)) {
      byYear.set(year, []);
      years.push(year);
    }
    byYear.get(year).push(entry);
  }
  const blocks = years.map((year) => {
    const items = byYear.get(year).map((entry) => "   " + mixedCard(entry, "h4")).join("\n");
    return `  <div class="year">\n   <h3>${esc(year)}</h3>\n   <ol class="rec-list">\n${items}\n   </ol>\n  </div>`;
  });
  if (undated.length) {
    const items = undated.map((entry) => "   " + mixedCard(entry, "h4")).join("\n");
    blocks.push(`  <div class="year" id="undated">\n   <ol class="rec-list">\n${items}\n   </ol>\n  </div>`);
  }
  return blocks.join("\n");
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
  const img = `<img class="photo" src="${esc(src)}" alt="${esc(alt)}" width="112" height="112">`;
  const webp = src.replace(/\.(jpg|jpeg|png)$/i, ".webp");
  if (webp !== src && fs.existsSync(path.join(root, "public", webp))) {
    return `<picture><source srcset="${esc(webp)}" type="image/webp">${img}</picture>`;
  }
  return img;
}

function optionalSection(id, heading, items, render, band = "band-white") {
  if (!Array.isArray(items) || items.length === 0) return "";
  return `<section class="${band}" id="${id}" aria-labelledby="h-${id}">
  <div class="band-inner">
   <h2 class="sec-title" id="h-${id}">${heading}</h2>
   <ol class="rec-list">
${items.map(render).join("\n")}
   </ol>
  </div>
  </section>`;
}

function statementHtml(paragraphs) {
  if (!Array.isArray(paragraphs) || !paragraphs.length) return "";
  return `<section id="thoughts" aria-labelledby="h-thoughts">
    <h2 class="sec-title" id="h-thoughts">考えていること</h2>
    <div class="statement">
${paragraphs.map((text) => `     <p>${phraseHtml(text)}</p>`).join("\n")}
    </div>
   </section>`;
}

function projectsHtml(projects) {
  if (!Array.isArray(projects) || !projects.length) return "";
  const items = projects.map((item) => `    <li><h3 class="rec-title">${phraseHtml(item.title)}</h3><p class="project-body">${phraseHtml(item.body)}</p><p class="project-link">${textLink(item.url, item.linkLabel)}</p></li>`);
  return `<section id="projects" aria-labelledby="h-projects">
    <h2 class="sec-title" id="h-projects">取り組み</h2>
    <ul class="rec-list stagger">
${items.join("\n")}
    </ul>
   </section>`;
}

function keepHtml(text, parts) {
  if (parts.join("") !== text) return phraseHtml(text);
  return parts.map((part) => `<span class="ph">${esc(part)}</span>`).join("");
}

function visionHtml(site) {
  const lead = keepHtml(site.visionLead, lineBreaks.visionLead);
  const rest = keepHtml(site.visionRest, lineBreaks.visionRest);
  return `<span class="line">${lead}</span><span class="line"><span class="keep">${rest}</span></span>`;
}

function definitionHtml(definition) {
  const quote = String(definition);
  const cut = quote.indexOf("に") + 1;
  const parts = ["アクセシビリティとは、", `「${quote.slice(0, cut)}`, `${quote.slice(cut)}」`, "だと考えます。"];
  return keepHtml(parts.join(""), parts);
}

function roleHtml(lines) {
  const phrases = lineBreaks.roles.map(value => esc(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const rolePhrase = new RegExp(`(?:${phrases.join("|")})／?`, "gu");
  return lines.map((line) => {
    const html = esc(line).replace(rolePhrase, (text) => {
      // 特大で肩書き全体を折り返すときも、役職名と直後の区切りは離さない。
      const label = text.replace(/(役員|所長|部長|代表)／?$/u, '<span class="role-end">$&</span>');
      return `<span class="nowrap">${label}</span>${text.endsWith("／") ? "<wbr>" : ""}`;
    });
    return `<span class="grp">${html}</span>`;
  }).join("<br>");
}

const LINK_LOGOS = {
  X: { file: "x-glyph-white.png", width: 23, height: 24, kind: "x" },
  note: { file: "note-glyph-white.png", width: 24, height: 24, kind: "note" },
  LinkedIn: { file: "linkedin-glyph-white.png", width: 26, height: 24, kind: "linkedin" },
  "YouTube（みんなのアクセス）": { file: "youtube-glyph-white.png", width: 31, height: 22, kind: "youtube" },
  Instagram: { file: "instagram-glyph-white.png", width: 24, height: 24, kind: "instagram" },
  Facebook: { file: "facebook-glyph-white.png", width: 26, height: 26, kind: "facebook" },
  Zenn: { file: "zenn-glyph-white.png", width: 24, height: 24, kind: "zenn" },
};

function markExternalLinks(html, siteUrl) {
  const base = new URL(siteUrl);
  const doc = parseDocument(html, { withEndIndices: true });
  const links = DomUtils.findAll(node => node.name === "a" && node.attribs.href, doc.children);
  const icon = '<svg class="external-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 5H4v15h15v-6M14 3h7v7M21 3 10 14"/></svg>';
  const hint = `<span class="visually-hidden no-ruby">（外部サイト）</span>`;
  // 後ろから挿入して、元の HTML の位置と表記を保つ。
  for (const link of links.reverse()) {
    const url = new URL(link.attribs.href, base);
    if (!["http:", "https:"].includes(url.protocol) || url.origin === base.origin) continue;
    const end = html.lastIndexOf("</a", link.endIndex);
    const logoOnly = link.attribs.class?.split(/\s+/).includes("link-logo-only");
    html = html.slice(0, end) + (logoOnly ? "" : icon) + hint + html.slice(end);
  }
  return html;
}

function textLink(url, label) {
  return `<a class="external-link" href="${esc(url)}"><span class="link-text">${esc(label)}</span></a>`;
}

function linkHtml(link) {
  const logo = LINK_LOGOS[link.label];
  if (!logo) return `    <li>${textLink(link.url, link.label)}</li>`;
  const name = esc(link.label);
  return `    <li><a class="link-logo-only" href="${esc(link.url)}"><img class="link-logo link-logo-${logo.kind}" src="logos/${logo.file}" alt="${name}" width="${logo.width}" height="${logo.height}"><span class="link-name" aria-hidden="true">${name}</span></a></li>`;
}

function splitLinks(links) {
  const logoLinks = [];
  const textLinks = [];
  for (const link of links || []) {
    if (LINK_LOGOS[link.label]) logoLinks.push(link);
    else textLinks.push(link);
  }
  return { logoLinks, textLinks };
}

function resolveHeroLinks(site) {
  const byLabel = new Map((site.links || []).map((link) => [link.label, link]));
  return (site.heroLinks || []).map((entry) => {
    const label = typeof entry === "string" ? entry : entry && entry.label;
    return byLabel.get(label);
  }).filter(Boolean);
}

const COPYRIGHT = "© 榎本大貴 / Daiki Enomoto 2026";

function llmsLink(label, href, note) {
  return note ? `- [${label}](${href}): ${note}` : `- [${label}](${href})`;
}

function llmsText(site) {
  const url = site.siteUrl;
  const links = (site.links || []).map((link) => {
    if (link.label === "researchmap") {
      return llmsLink("researchmap", link.url, site.llms.presentationsNote);
    }
    return llmsLink(link.label, link.url);
  });
  return `# ${site.name}

> ${site.llms.summary}

${site.llms.intro}

## ページ

${llmsLink("トップ", url, "プロフィール、考えていること、取り組み、活動、これまでの歩み、関心のある分野、リンク")}
${llmsLink("活動と研究の全件", url + "archive/", site.llms.archive)}
${llmsLink("プライバシーポリシー", url + "privacy/")}
${llmsLink("llms-full.txt", url + "llms-full.txt", "このサイトに載せている内容をまとめた Markdown")}

## 公開データ

${llmsLink("events.json", url + "events.json", "活動、製作、経歴")}
${llmsLink("works.json", url + "works.json", "研究業績。全一覧と書誌は researchmap が正本")}

## 外部リンク

${links.join("\n")}
${llmsLink("researchmap の発表", site.presentationsUrl, "学会発表の一覧")}
`;
}

function mdEventLine(item) {
  const date = item.dateLabel || visibleDate(item.date);
  const tag = eventTag(item);
  const title = item.url ? `[${item.title}](${item.url})` : item.title;
  const bits = [tag, date, title].filter(Boolean);
  const extra = eventLine2(item);
  return `- ${bits.join(" ｜ ")}${extra ? ` — ${extra}` : ""}`;
}

function mdWorkLine(item) {
  const tag = workTag(item);
  const bits = [tag, item.year, item.title].filter(Boolean);
  const extra = workLine2(item);
  return `- ${bits.join(" ｜ ")}${extra ? ` — ${extra}` : ""}`;
}

function optionalMdSection(heading, items, render) {
  if (!Array.isArray(items) || items.length === 0) return "";
  return `## ${heading}

${items.map(render).join("\n")}
`;
}

function llmsFullText(site, events, works) {
  const url = site.siteUrl;
  const activities = sortByDateDesc(events.filter((item) => item.type !== "career"));
  const careerItems = sortByDateDesc(events.filter((item) => item.type === "career"));
  const workOrder = ["paper", "patent", "award", "book"];
  const workBlocks = workOrder
    .map((type) => {
      const items = works.filter((item) => item.type === type);
      if (!items.length) return "";
      return `### ${WORK_TAGS[type]}

${items.map(mdWorkLine).join("\n")}
`;
    })
    .filter(Boolean)
    .join("\n");
  const statement = site.statement?.length ? `## 考えていること\n\n${site.statement.join("\n\n")}\n` : "";
  const projects = optionalMdSection("取り組み", site.projects, (item) => `- ${item.title}：${item.body}[${item.linkLabel}](${item.url})`);
  const products = optionalMdSection("関わったプロダクト", site.products, (item) => `- ${item.name}：${item.role}。${item.description}`);
  const books = optionalMdSection("紹介したい本", site.recommendedBooks, (item) => `- ${item.title}${item.note ? "：" + item.note : ""}`);
  const apps = optionalMdSection("試してみる", site.apps, (item) => `- [${item.name}](${item.url})${item.description ? "：" + item.description : ""}`);
  const links = (site.links || []).map((link) => llmsLink(link.label, link.url)).join("\n");
  return `# ${site.name}

> ${site.llms.summary}

${site.llms.intro}

出典: ${url}

## プロフィール

- 名前：${site.name}
- 肩書き：${(site.roleLines || []).join("／")}
- ${site.visionLead}${site.visionRest}
- アクセシビリティとは「${site.definition}」だと考えます。
- ${site.career}

## 関心のある分野

${(site.themes || []).map((theme) => `- ${theme}`).join("\n")}

${statement}
${projects}
${products}${books}## 活動

${site.llms.talks}
${site.llms.writes}

${activities.map(mdEventLine).join("\n")}

全件: ${url}archive/

## これまでの歩み

${careerItems.map(mdEventLine).join("\n")}

### 学歴

${(site.education || []).map((line) => `- ${line}`).join("\n")}

### 所属学会

${site.societies}

## 研究業績

${site.llms.researchLead}
${site.llms.patents}

${workBlocks}
${site.llms.presentationsNote}

${apps}## リンク

${llmsLink("ポートフォリオサイト", url)}
${links}

## このサイトで守っていること

${(site.practice || []).map((line) => `- ${line}`).join("\n")}
- ${site.practiceOutside}
`;
}

const site = readJson("data/site.json");
const events = readJson("events.json");
const works = readJson("works.json");
const lineBreaks = readJson("data/line-breaks.json");

function source(name) {
  return fs.readFileSync(path.join(root, "src", name), "utf8").trim();
}

function inline(...scripts) {
  return "(function(){\n" + scripts.join("\n").replace(/^export /gm, "") + "\n})();";
}

function pageTemplate(page, home, activity, career) {
  const header = fill(source("header.html"), { NAME: esc(site.name), HOME: home, ACTIVITY: activity, CAREER_LINK: career });
  const footer = source("footer.html").replace("{{FOOTER_LINKS}}", () => source(page + "-footer.html"));
  return source(page + ".template.html")
    .replace("{{HEADER}}", () => header)
    .replace("{{FOOTER}}", () => footer)
    .replace("{{SETTINGS}}", () => source("settings.html")) + "\n";
}

const template = pageTemplate("index", "#top", "#activity", "#career");
const archiveTemplate = pageTemplate("archive", "../", "#h-tl", "../#career");
const privacyTemplate = pageTemplate("privacy", "../", "../archive/", "../#career");
const sharedCss = fs.readFileSync(path.join(root, "src/shared.css"), "utf8");
const displayJs = fs.readFileSync(path.join(root, "src/display-settings.js"), "utf8");
const linkNamesJs = fs.readFileSync(path.join(root, "src/link-names.js"), "utf8");

const today = tokyoToday();
const activities = sortByDateDesc(events.filter((item) => item.type !== "career"));
const upcomingItems = activities.filter((item) => isUpcoming(item, today)).map((item) => ({ ...item, plan: true }));
const pastActivities = activities.filter((item) => !isUpcoming(item, today));
const careerItems = sortByDateDesc(events.filter((item) => item.type === "career"));
const featured = works.filter((item) => item.type !== "book" && item.featured === true);
const featuredWorks = (
  featured.length
    ? featured
    : works.filter((item) => item.type !== "book").slice().sort((a, b) => workSortKey(b).localeCompare(workSortKey(a)))
).slice(0, 4);
const authoredBooks = works.filter((item) => item.type === "book");
const counts = { paper: 0, patent: 0, award: 0, book: 0 };
for (const work of works) counts[work.type] = (counts[work.type] || 0) + 1;
const upcomingBlock = `<h3 class="sec-title">今後の予定</h3>\n   <ol class="rec-list" id="upcoming-list">\n${upcomingItems.map((item) => "    " + eventCard(item)).join("\n")}\n   </ol>`;

resolveHeroLinks(site);
const groupedLinks = splitLinks(site.links);
const researchmap = textLink(site.researchmapUrl, "researchmapを見る");

const html = fill(template, {
  SHARED_CSS: sharedCss,
  DISPLAY_JS: displayJs,
  DISPLAY_INIT: source("display-init.js"),
  LINK_NAMES_JS: linkNamesJs,
  ACTIVITY_JS: inline(source("activity.js"), "watchActivity();"),
  CONTACT_JS: inline(source("contact-validation.js"), source("contact-form.js")),
  ...Object.fromEntries(Object.entries(LIMITS).map(([key, value]) => ["LIMIT_" + key.toUpperCase(), value])),
  UPCOMING_HIDDEN: upcomingItems.length ? "" : " hidden",
  TITLE: esc(site.title),
  DESCRIPTION: esc(site.description),
  SITE_URL: esc(site.siteUrl),
  NAME: esc(site.name),
  PHOTO: photoHtml(site),
  ROLE: roleHtml(site.roleLines),
  VISION: visionHtml(site),
  DEFINITION: definitionHtml(site.definition),
  INTERESTS: (site.themes || []).map((theme) => `    <li><span aria-hidden="true">#</span>${esc(theme)}</li>`).join("\n"),
  STATEMENT: statementHtml(site.statement),
  PROJECTS: projectsHtml(site.projects),
  PRODUCTS: optionalSection("products", "関わったプロダクト", site.products, (item) => `    <li><p class="rec-title">${phraseHtml(item.name)}</p><p class="rec-sub">${phraseHtml(item.role)}</p><p>${phraseHtml(item.description)}</p></li>`),
  CAREER: phraseHtml(site.career),
  UPCOMING: upcomingBlock,
  RECENT: sortMixedDesc([
    ...pastActivities.slice(0, RECENT_LIMIT).map((item, index) => ({ kind: "event", item, index })),
    ...featuredWorks.map((item, index) => ({ kind: "work", item, index: 100 + index })),
    ...authoredBooks.map((item, index) => ({ kind: "work", item, index: 200 + index })),
  ]).map((entry) => "    " + mixedCard(entry)).join("\n"),
  BOOKS_EXTRA: site.recommendedBooks && site.recommendedBooks.length
    ? `<section class="band-white" id="books" aria-labelledby="h-books"><div class="band-inner"><h2 class="sec-title" id="h-books">紹介したい本</h2><ol class="rec-list">${site.recommendedBooks.map((item) => `<li><p class="rec-title">${phraseHtml(item.title)}</p><p class="rec-sub">${phraseHtml(item.note || "")}</p></li>`).join("")}</ol></div></section>`
    : "",
  WORKS_COUNT: `論文${counts.paper}・特許${counts.patent}・受賞${counts.award}・書籍${counts.book}`,
  ACTIVITY_LINKS: fill(source("activity-links.html"), { RESEARCHMAP_LINK: researchmap }),
  CAREER_ITEMS: careerItems.map((item) => "    " + careerCard(item)).join("\n"),
  EDUCATION: site.education.map((line) => `     <li>${phraseHtml(line)}</li>`).join("\n"),
  SOCIETIES: phraseHtml(site.societies),
  APPS: optionalSection("apps", "試してみる", site.apps, (item) => `    <li><p class="rec-title"><a href="${esc(item.url)}">${phraseHtml(item.name)}</a></p><p class="rec-sub">${phraseHtml(item.description || "")}</p></li>`),
  LOGO_LINKS: groupedLinks.logoLinks.map((link) => linkHtml(link)).join("\n"),
  TEXT_LINKS: groupedLinks.textLinks.map((link) => linkHtml(link)).join("\n"),
  PRACTICE: site.practice.map((line) => `    <li>${esc(line)}</li>`).join("\n"),
  PRACTICE_OUTSIDE: esc(site.practiceOutside),
  COPYRIGHT: esc(COPYRIGHT),
});

const archive = fill(archiveTemplate, {
  SHARED_CSS: sharedCss,
  DISPLAY_JS: displayJs,
  DISPLAY_INIT: source("display-init.js"),
  NAME: esc(site.name),
  SITE_URL: esc(site.siteUrl),
  WORKS_GUIDE: esc(site.worksGuide),
  RESEARCHMAP_LINK: researchmap,
  EVENT_COUNT: String(events.length + works.length),
  FILTERS: filterChoicesHtml(events, works),
  ACTIVITY_JS: inline(source("activity.js"), source("filters.js"), "watchActivity(refreshFilters);"),
  TIMELINE: timelineHtml(events, works),
  PRESENTATIONS_LINK: textLink(site.presentationsUrl, "researchmap"),
  COPYRIGHT: esc(COPYRIGHT),
});

const privacy = fill(privacyTemplate, {
  SHARED_CSS: sharedCss,
  DISPLAY_JS: displayJs,
  DISPLAY_INIT: source("display-init.js"),
  NAME: esc(site.name),
  SITE_URL: esc(site.siteUrl),
  COPYRIGHT: esc(COPYRIGHT),
});

if (html.includes("{{") || archive.includes("{{") || privacy.includes("{{")) throw new Error("unfilled placeholder remains");

const rubyEngine = await createRubyEngine(root);

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "archive"), { recursive: true });
fs.mkdirSync(path.join(dist, "privacy"), { recursive: true });
function bodyText(node) {
  if (["head", "script", "style", "rt", "rp"].includes(node.name)) return "";
  if (node.type === "text") return node.data.replace(/[\u200b\u2060]/g, "").replaceAll("\u00a0", " ");
  return (node.children || []).map(bodyText).join("");
}

for (const [dir, page] of [["", html], ["archive", archive], ["privacy", privacy]]) {
  const original = markExternalLinks(page, site.siteUrl);
  const formatted = keepLineTails(phraseDocument(rubyDocument(original, rubyEngine)));
  const before = bodyText(parseDocument(original));
  const after = bodyText(parseDocument(formatted));
  if (before !== after) {
    let i = 0;
    while (before[i] === after[i]) ++i;
    throw new Error(dir + "/index.html: ルビ・改行の処理で本文が変化 " + before.slice(i, i + 30) + " → " + after.slice(i, i + 30));
  }
  fs.writeFileSync(path.join(dist, dir, "index.html"), formatted);
}
if (rubyEngine.unresolved.size) console.warn("読みを要確認:", [...rubyEngine.unresolved].sort().join("、"));
fs.writeFileSync(path.join(dist, "llms.txt"), llmsText(site));
fs.writeFileSync(path.join(dist, "llms-full.txt"), llmsFullText(site, events, works));
for (const name of ["favicon.ico", "apple-touch-icon.png", "events.json", "works.json"]) {
  fs.copyFileSync(path.join(root, name), path.join(dist, name));
}
fs.copyFileSync(path.join(root, "public/_headers"), path.join(dist, "_headers"));
const logoDir = path.join(root, "public", "logos");
fs.mkdirSync(path.join(dist, "logos"), { recursive: true });
for (const name of fs.readdirSync(logoDir)) {
  fs.copyFileSync(path.join(logoDir, name), path.join(dist, "logos", name));
}
execFileSync("python3", [path.join(root, "scripts/subset-fonts.py")], { stdio: "inherit" });
const photoSrc = site.photo && typeof site.photo.src === "string" ? site.photo.src.trim() : "";
if (photoSrc) {
  fs.copyFileSync(path.join(root, "public", photoSrc), path.join(dist, photoSrc));
  const webp = photoSrc.replace(/\.(jpg|jpeg|png)$/i, ".webp");
  if (webp !== photoSrc && fs.existsSync(path.join(root, "public", webp))) {
    fs.copyFileSync(path.join(root, "public", webp), path.join(dist, webp));
  }
}

console.log("built dist/");
