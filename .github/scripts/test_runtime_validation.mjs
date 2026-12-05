import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const targetIndexPath = process.env.INDEX_HTML_PATH
  ? path.resolve(process.env.INDEX_HTML_PATH)
  : path.resolve('index.html');

function extractMainScript(html) {
  const matches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(matches.length > 0, `${targetIndexPath} に <script> が見つかりません`);
  return matches[matches.length - 1][1];
}

function createElement(tag) {
  const attrs = new Map();
  const classes = new Set();
  const children = [];
  const el = {
    tagName: tag.toUpperCase(),
    dataset: {},
    hidden: false,
    checked: false,
    value: 'all',
    textContent: '',
    className: '',
    href: '',
    lang: '',
    parentNode: null,
    children,
    elements: {
      namedItem: () => ({
        id: 'mock',
        value: '',
        validity: { typeMismatch: false },
        addEventListener: () => {},
        setAttribute: () => {},
        removeAttribute: () => {},
        focus: () => {},
      }),
    },
    classList: {
      add: (...cs) => cs.forEach((c) => classes.add(c)),
      remove: (...cs) => cs.forEach((c) => classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    removeAttribute(k) {
      attrs.delete(k);
    },
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      child.parentNode = el;
      const idx = ref ? children.indexOf(ref) : -1;
      if (idx === -1) children.push(child);
      else children.splice(idx, 0, child);
      return child;
    },
    remove() {
      if (!el.parentNode) return;
      const i = el.parentNode.children.indexOf(el);
      if (i >= 0) el.parentNode.children.splice(i, 1);
      el.parentNode = null;
    },
    addEventListener: () => {},
    focus: () => {},
    closest: () => ({ textContent: 'すべて' }),
    querySelector(sel) {
      return el.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      const out = [];
      const visit = (node) => {
        for (const c of node.children) {
          if (
            (sel === 'ol' && c.tagName === 'OL') ||
            (sel === 'li' && c.tagName === 'LI') ||
            (sel === 'h3' && c.tagName === 'H3') ||
            (sel === 'time' && c.tagName === 'TIME') ||
            (sel === '.meta' && c.className.split(/\s+/).includes('meta')) ||
            (sel === '.submit' && c.className.split(/\s+/).includes('submit')) ||
            (sel === 'li:not([hidden])' && c.tagName === 'LI' && !c.hidden)
          ) {
            out.push(c);
          }
          visit(c);
        }
      };
      visit(el);
      return out;
    },
    get firstChild() {
      return children[0] || null;
    },
  };
  return el;
}

async function runIndexScript({ eventsPayload, worksPayload }) {
  const html = fs.readFileSync(targetIndexPath, 'utf8');
  const scriptSrc = extractMainScript(html);

  const timelineContainer = createElement('div');
  const upcoming = createElement('div');
  upcoming.setAttribute('id', 'upcoming');
  const upList = createElement('ol');
  upcoming.appendChild(upList);
  const more = createElement('p');
  more.className = 'more';
  timelineContainer.appendChild(upcoming);
  timelineContainer.appendChild(more);

  const worksList = createElement('ol');
  worksList.setAttribute('id', 'works-list');

  const checkedInput = createElement('input');
  checkedInput.value = 'all';
  checkedInput.checked = true;

  const makeFilterRoot = (id) => {
    const fsEl = createElement('fieldset');
    fsEl.setAttribute('id', id);
    fsEl.querySelector = () => checkedInput;
    return fsEl;
  };

  const form = createElement('form');
  form.setAttribute('id', 'contact-form');
  const submit = createElement('button');
  submit.className = 'submit';
  form.appendChild(submit);

  const byId = {
    upcoming,
    count: createElement('div'),
    'count-text': createElement('p'),
    'tl-empty': createElement('p'),
    'tl-reset-wrap': createElement('p'),
    'tl-error': createElement('p'),
    'tl-filters': makeFilterRoot('tl-filters'),
    'tl-reset': createElement('button'),
    'works-list': worksList,
    'works-count-text': createElement('p'),
    'works-empty': createElement('p'),
    'works-reset-wrap': createElement('p'),
    'works-error': createElement('p'),
    'works-filters': makeFilterRoot('works-filters'),
    'works-reset': createElement('button'),
    'contact-form': form,
    'form-status': createElement('div'),
    theme: createElement('button'),
    'theme-reset': createElement('button'),
  };

  const loggedErrors = [];
  const docEl = createElement('html');

  const document = {
    documentElement: docEl,
    createElement,
    getElementById: (id) => byId[id] || createElement('div'),
    querySelector: (sel) => {
      if (sel === '.more') return more;
      if (sel.includes('input[value="all"]')) return checkedInput;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === '.year:not(#upcoming)') {
        return timelineContainer.children.filter((c) => c !== upcoming && c !== more);
      }
      if (sel === '#timeline ol.tl li' || sel === 'ol.tl li') {
        const items = [];
        for (const block of timelineContainer.children) {
          for (const ol of block.querySelectorAll('ol')) {
            items.push(...ol.children);
          }
        }
        return items;
      }
      if (sel === '#timeline .year' || sel === '.year') {
        return timelineContainer.children.filter((c) => c !== more);
      }
      return [];
    },
  };

  const pending = [];
  const fetch = (url) => {
    const payload = url === 'events.json' ? eventsPayload : worksPayload;
    const p = Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(payload),
    });
    pending.push(p);
    return p;
  };

  const context = {
    window: {},
    document,
    fetch,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    FormData: class {
      forEach() {}
    },
    console: {
      error: (...args) => loggedErrors.push(args),
      log: () => {},
    },
    Intl,
    Date,
    URL,
    Array,
    Number,
    String,
    RegExp,
    Error,
    Promise,
  };

  vm.runInNewContext(scriptSrc, context, { filename: targetIndexPath });
  await Promise.all(pending);
  // Flush microtask queue so `.then()` chains complete.
  await new Promise((r) => setTimeout(r, 10));

  const renderedEvents = document.querySelectorAll('#timeline ol.tl li');
  const renderedWorks = worksList.children;
  return { renderedEvents, renderedWorks, loggedErrors };
}

test('events.json のランタイム検証が不正な項目をすべて拒否する', async () => {
  const validEvent = {
    date: '2026-11-27',
    type: 'talk',
    label: '研修',
    title: '正常なイベント',
    url: 'https://example.com/event',
  };
  const invalidEvents = [
    // 過去コミット d2203b5 で見逃されていたケース: type / label 欠損
    { date: '2026-11-28', title: 'typeとlabelが欠けた項目' },
    // 許可されていない type（talk/write/career 以外）
    { date: '2026-11-28', type: 'seminar', label: '登壇', title: '未知のtype' },
    // 存在しないカレンダー日付
    { date: '2026-02-30', type: 'talk', label: '登壇', title: '実在しない日付' },
    // 危険・不正な URL スキーム
    {
      date: '2026-11-28',
      type: 'write',
      label: '執筆',
      title: '不正URLスキーム',
      url: 'javascript:alert(1)',
    },
    // 空白のみの title
    { date: '2026-11-28', type: 'talk', label: '登壇', title: '   ' },
  ];

  const { renderedEvents } = await runIndexScript({
    eventsPayload: [validEvent, ...invalidEvents],
    worksPayload: [],
  });

  assert.equal(
    renderedEvents.length,
    1,
    `events.json の不正項目が通過してしまいました（描画件数: ${renderedEvents.length}, 期待: 1）。` +
      'index.html の events.json 検証で実在日付・許可type（talk/write/career）・非空label/title・http(s) URL を確認してください。'
  );
});

test('works.json のランタイム検証が不正な項目をすべて拒否する', async () => {
  const html = fs.readFileSync(targetIndexPath, 'utf8');
  if (!html.includes("fetch('works.json'")) {
    return;
  }

  const validPaper = {
    type: 'paper',
    year: '2025',
    title: 'Valid Paper Title',
  };
  const validPatent = {
    type: 'patent',
    number: '特許7706589',
    title: '有効な特許',
  };
  const invalidWorks = [
    // paper なのに year が欠けている
    { type: 'paper', title: 'yearが欠けた論文' },
    // patent なのに number が欠けている
    { type: 'patent', title: '番号が欠けた特許' },
    // 未知の type
    { type: 'talk', year: '2025', title: '未知の業績種別' },
    // 空白のみの title
    { type: 'book', year: '2020', title: '   ' },
  ];

  const { renderedWorks } = await runIndexScript({
    eventsPayload: [],
    worksPayload: [validPaper, validPatent, ...invalidWorks],
  });

  assert.equal(
    renderedWorks.length,
    2,
    `works.json の不正項目が通過してしまいました（描画件数: ${renderedWorks.length}, 期待: 2）。` +
      'index.html の works.json 検証で type・非空title・patent の number・それ以外の4桁 year を確認してください。'
  );
});
