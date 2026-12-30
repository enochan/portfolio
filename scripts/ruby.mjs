import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import kuromoji from "kuromoji";

const require = createRequire(import.meta.url);

const SKIP_TAGS = new Set([
  "script",
  "style",
  "title",
  "textarea",
  "code",
  "pre",
  "noscript",
  "svg",
  "ruby",
  "rt",
  "rp",
  "rb",
]);

const KANJI_RE = /[\u3400-\u9fff\u3005\u3006\u30f6]/u;
const LATIN_OR_URL_RE = /https?:\/\/[^\s]+|[A-Za-z][A-Za-z0-9+./:_-]*/g;
const NO_RUBY_SURFACES = new Set(["年", "月", "日", "年度"]);
const KEEP_RUBY_IN_NAMES = ["榎本大貴", "榎本", "大貴"];

function kataToHira(text) {
  return String(text).replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60),
  );
}

function loadDict(file) {
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  return Object.entries(raw)
    .filter(([surface, reading]) => surface && typeof reading === "string" && reading)
    .sort((a, b) => b[0].length - a[0].length || a[0].localeCompare(b[0], "ja"));
}

function isKanjiChar(ch) {
  return /[\u3400-\u9fff\u3005\u3006\u30f6]/u.test(ch);
}

function isKanaChar(ch) {
  return /[\u3040-\u30ff]/u.test(ch);
}

function rubyTag(base, reading) {
  return `<ruby><rb>${base}</rb><rt aria-hidden="true">${reading}</rt></ruby>`;
}

function splitSurface(surface) {
  const segs = [];
  for (const ch of surface) {
    const kind = isKanjiChar(ch) ? "kanji" : isKanaChar(ch) ? "kana" : "other";
    if (!segs.length || segs.at(-1).kind !== kind) segs.push({ kind, text: ch });
    else segs.at(-1).text += ch;
  }
  return segs;
}

function alignKanjiRuby(surface, hira) {
  const segs = splitSurface(surface);
  if (!segs.some((seg) => seg.kind === "kanji")) return surface;
  if (segs.every((seg) => seg.kind === "kanji")) return rubyTag(surface, hira);

  let rest = hira;
  let html = "";
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.kind === "kana") {
      const needle = kataToHira(seg.text);
      if (!rest.startsWith(needle)) return null;
      html += seg.text;
      rest = rest.slice(needle.length);
      continue;
    }
    if (seg.kind === "other") {
      html += seg.text;
      continue;
    }
    let nextKana = "";
    for (let j = i + 1; j < segs.length; j++) {
      if (segs[j].kind === "kana") {
        nextKana = kataToHira(segs[j].text);
        break;
      }
      if (segs[j].kind === "kanji") break;
    }
    let kanjiReading = "";
    if (nextKana) {
      const idx = rest.indexOf(nextKana);
      if (idx <= 0) return null;
      kanjiReading = rest.slice(0, idx);
      rest = rest.slice(idx);
    } else if (!segs.slice(i + 1).some((item) => item.kind === "kana")) {
      kanjiReading = rest;
      rest = "";
    } else {
      return null;
    }
    if (!kanjiReading) return null;
    html += rubyTag(seg.text, kanjiReading);
  }
  return rest ? null : html;
}

function fallbackKanjiRuby(surface, hira) {
  const segs = splitSurface(surface);
  const kanjiSegs = segs.filter((seg) => seg.kind === "kanji");
  if (kanjiSegs.length !== 1) {
    return segs.map((seg) => seg.text).join("");
  }
  let reading = hira;
  const first = segs[0];
  const last = segs.at(-1);
  if (first.kind === "kana") {
    const lead = kataToHira(first.text);
    if (reading.startsWith(lead)) reading = reading.slice(lead.length);
  }
  if (last.kind === "kana" && last !== first) {
    const tail = kataToHira(last.text);
    if (reading.endsWith(tail)) reading = reading.slice(0, -tail.length);
  }
  if (!reading) return surface;
  return segs.map((seg) => (seg.kind === "kanji" ? rubyTag(seg.text, reading) : seg.text)).join("");
}

function wrapRuby(surface, reading) {
  const hira = kataToHira(reading).replace(/\s+/g, "");
  if (!surface || !hira || !KANJI_RE.test(surface)) return surface;
  if (NO_RUBY_SURFACES.has(surface)) return surface;
  if (kataToHira(surface) === hira) return surface;
  return alignKanjiRuby(surface, hira) ?? fallbackKanjiRuby(surface, hira);
}

function rubyOwnerNameOnly(text) {
  let html = "";
  let rest = text;
  while (rest) {
    let matched = "";
    for (const name of KEEP_RUBY_IN_NAMES) {
      if (rest.startsWith(name)) {
        matched = name;
        break;
      }
    }
    if (matched) {
      const reading = matched === "榎本大貴" ? "えのもとだいき" : matched === "榎本" ? "えのもと" : "だいき";
      html += wrapRuby(matched, reading);
      rest = rest.slice(matched.length);
      continue;
    }
    html += rest[0];
    rest = rest.slice(1);
  }
  return html;
}

function applyDict(text, dict) {
  const parts = [];
  let rest = text;
  while (rest) {
    let matched = null;
    for (const [surface, reading] of dict) {
      if (!rest.startsWith(surface)) continue;
      const next = rest.slice(surface.length, surface.length + 1);
      if ([...surface].length === 1 && /[\u3400-\u9fff]/u.test(next)) continue;
      matched = { surface, reading };
      break;
    }
    if (matched) {
      parts.push({ type: "dict", surface: matched.surface, reading: matched.reading });
      rest = rest.slice(matched.surface.length);
      continue;
    }
    let next = rest.length;
    for (const [surface] of dict) {
      let from = 1;
      while (from < rest.length) {
        const idx = rest.indexOf(surface, from);
        if (idx < 0) break;
        const after = rest.slice(idx + surface.length, idx + surface.length + 1);
        if ([...surface].length === 1 && /[\u3400-\u9fff]/u.test(after)) {
          from = idx + 1;
          continue;
        }
        if (idx < next) next = idx;
        break;
      }
    }
    parts.push({ type: "text", surface: rest.slice(0, next) });
    rest = rest.slice(next);
  }
  return parts;
}

function tokenizePlain(text, tokenizer, dict = []) {
  if (!text) return "";
  if (!KANJI_RE.test(text)) return text;
  const tokens = tokenizer.tokenize(text);
  let html = "";
  let i = 0;
  while (i < tokens.length) {
    const rest = tokens.slice(i).map((token) => token.surface_form || "").join("");
    const override = dict.find(([key]) => rest.startsWith(key));
    if (override) {
      html += wrapRuby(override[0], override[1]);
      let consumed = 0;
      while (i < tokens.length && consumed < override[0].length) {
        consumed += (tokens[i].surface_form || "").length;
        i += 1;
      }
      continue;
    }
    const surface = tokens[i].surface_form || "";
    const reading = tokens[i].reading && tokens[i].reading !== "*" ? tokens[i].reading : "";
    html += wrapRuby(surface, reading);
    i += 1;
  }
  return html;
}

function rubyPlain(text, tokenizer, dict) {
  let html = "";
  let last = 0;
  const re = new RegExp(LATIN_OR_URL_RE.source, "g");
  for (const match of text.matchAll(re)) {
    if (match.index > last) html += rubyJapanese(text.slice(last, match.index), tokenizer, dict);
    html += match[0];
    last = match.index + match[0].length;
  }
  if (last < text.length) html += rubyJapanese(text.slice(last), tokenizer, dict);
  return html;
}

function rubyJapanese(text, tokenizer, dict) {
  let html = "";
  const shielded = [];
  const masked = text.replace(/方向け/g, () => {
    const key = `\uE000${shielded.length}\uE001`;
    shielded.push(`<ruby><rb>方</rb><rt aria-hidden="true">かた</rt></ruby>向け`);
    return key;
  });
  for (const part of applyDict(masked, dict)) {
    if (part.type === "dict") html += wrapRuby(part.surface, part.reading);
    else html += tokenizePlain(part.surface, tokenizer, dict);
  }
  return html.replace(/\uE000(\d+)\uE001/g, (_, idx) => shielded[Number(idx)]);
}

function parseTag(chunk) {
  const close = /^<\/([A-Za-z][\w:-]*)/.exec(chunk);
  if (close) return { name: close[1].toLowerCase(), closing: true, selfClosing: false };
  const open = /^<([A-Za-z][\w:-]*)/.exec(chunk);
  if (!open) return null;
  const name = open[1].toLowerCase();
  const selfClosing = /\/>$/.test(chunk) || ["br", "img", "hr", "meta", "link", "input", "source", "wbr"].includes(name);
  return { name, closing: false, selfClosing, chunk };
}

function shouldSkipOpen(info) {
  if (!info || info.closing) return false;
  if (SKIP_TAGS.has(info.name)) return true;
  if (info.name === "input" || info.name === "textarea" || info.name === "select") return true;
  if (/\slang\s*=\s*["']en["']/i.test(info.chunk || "")) return true;
  if (/\sclass\s*=\s*["'][^"']*\bno-ruby\b/i.test(info.chunk || "")) return true;
  return false;
}

export async function createRubyEngine(root) {
  const dicPath = path.join(path.dirname(require.resolve("kuromoji/package.json")), "dict");
  const tokenizer = await new Promise((resolve, reject) => {
    kuromoji.builder({ dicPath }).build((err, built) => (err ? reject(err) : resolve(built)));
  });
  const dict = loadDict(path.join(root, "data/ruby-dict.json"));
  return { tokenizer, dict };
}

export function rubyDocument(html, engine) {
  const { tokenizer, dict } = engine;
  const skip = [];
  return html.replace(/<title\b[\s\S]*?<\/title>|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]+>|[^<]+/gi, (chunk) => {
    if (chunk.startsWith("<")) {
      if (/^<(title|script|style)\b/i.test(chunk) && /<\/(title|script|style)>$/i.test(chunk)) return chunk;
      const info = parseTag(chunk);
      if (info?.closing) {
        if (skip.length && skip[skip.length - 1] === info.name) skip.pop();
        return chunk;
      }
      if (info && shouldSkipOpen(info) && !info.selfClosing) skip.push(info.name);
      return chunk;
    }
    if (skip.length) {
      if (skip[skip.length - 1] === "span" || skip.includes("span")) return rubyOwnerNameOnly(chunk);
      return chunk;
    }
    return rubyPlain(chunk, tokenizer, dict);
  });
}
