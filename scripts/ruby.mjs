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

function wrapRuby(surface, reading) {
  const hira = kataToHira(reading).replace(/\s+/g, "");
  if (!surface || !hira || !KANJI_RE.test(surface)) return surface;
  if (kataToHira(surface) === hira) return surface;
  return `<ruby><rb>${surface}</rb><rt aria-hidden="true">${hira}</rt></ruby>`;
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
  for (const token of tokens) {
    const surface = token.surface_form || "";
    const override = dict.find(([key]) => key === surface);
    const reading = override ? override[1] : (token.reading && token.reading !== "*" ? token.reading : "");
    html += wrapRuby(surface, reading);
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
  for (const part of applyDict(text, dict)) {
    if (part.type === "dict" && [...part.surface].length <= 8) html += wrapRuby(part.surface, part.reading);
    else html += tokenizePlain(part.surface, tokenizer, dict);
  }
  return html;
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
    if (skip.length) return chunk;
    return rubyPlain(chunk, tokenizer, dict);
  });
}
