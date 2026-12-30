(() => {
  const root = document.documentElement;
  const STORAGE_KEY = "denomoto-display-settings";
  const toggleBtn = document.getElementById("settings-toggle");
  const panel = document.getElementById("settings-panel");
  const statusEl = document.getElementById("settings-status");
  const closeBtn = document.getElementById("btn-close");
  const resetBtn = document.getElementById("btn-reset");
  if (!toggleBtn || !panel || !statusEl || !closeBtn || !resetBtn) return;
  const TEXT_LEVELS = ["standard", "large", "xlarge"];
  const LEADING_LEVELS = ["standard", "wide", "wider"];
  const BG_LEVELS = ["white", "cream", "dark"];
  const FONT_LEVELS = ["standard", "gothic", "mincho"];
  const TEXT_LABELS = { standard: "標準", large: "大", xlarge: "特大" };
  const LEADING_LABELS = { standard: "標準", wide: "広い", wider: "もっと広い" };
  const BG_LABELS = { white: "白（標準）", cream: "クリーム", dark: "黒（ダーク）" };
  const FONT_LABELS = { standard: "標準（端末のフォント：ヒラギノ角ゴ、游ゴシックなど）", gothic: "BIZ UDPゴシック", mincho: "BIZ UDP明朝" };
  const toggles = [
    { key: "contrast", id: "btn-contrast", cls: "mode-contrast", label: "高コントラスト" },
    { key: "ruby", id: "btn-ruby", cls: "mode-ruby", label: "ルビ" },
  ];
  const mqMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const mqContrast = matchMedia("(prefers-contrast: more)");
  let overrides = {};
  let migrated = false;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (saved && typeof saved === "object") {
      if (TEXT_LEVELS.includes(saved.text)) overrides.text = saved.text;
      else if (saved.large === true) {
        overrides.text = "large";
        migrated = true;
      } else if (saved.large === false) {
        overrides.text = "standard";
        migrated = true;
      }
      if (LEADING_LEVELS.includes(saved.leading)) overrides.leading = saved.leading;
      else if (saved.wide === true) {
        overrides.leading = "wide";
        migrated = true;
      } else if (saved.wide === false) {
        overrides.leading = "standard";
        migrated = true;
      }
      if (BG_LEVELS.includes(saved.bg)) overrides.bg = saved.bg;
      if (FONT_LEVELS.includes(saved.font)) overrides.font = saved.font;
      for (const o of toggles) if (typeof saved[o.key] === "boolean") overrides[o.key] = saved[o.key];
    }
  } catch (e) {}

  const defaults = () => ({
    text: "standard",
    leading: "standard",
    bg: "white",
    font: "standard",
    contrast: mqContrast.matches,
    ruby: false,
  });
  const current = () => ({ ...defaults(), ...overrides });
  const still = () => mqMotion.matches;
  let isOpen = false;
  let closeTimer = null;

  function save() {
    try {
      if (Object.keys(overrides).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
      else localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
  }

  function updateScrollPadding() {
    root.style.scrollPaddingBottom = isOpen ? panel.offsetHeight + 20 + "px" : "";
  }

  function updateNavOffset() {
    const header = document.querySelector("header.band-cobalt");
    if (!header) return;
    const sticky = getComputedStyle(header).position === "sticky";
    root.style.setProperty("--nav-offset", sticky ? Math.ceil(header.getBoundingClientRect().height) + "px" : "0px");
  }

  function setRadio(name, value) {
    const input = panel.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (input) input.checked = true;
  }

  function apply() {
    const state = current();
    const text = TEXT_LEVELS.includes(state.text) ? state.text : "standard";
    const leading = LEADING_LEVELS.includes(state.leading) ? state.leading : "standard";
    const bg = BG_LEVELS.includes(state.bg) ? state.bg : "white";
    const font = FONT_LEVELS.includes(state.font) ? state.font : "standard";
    root.classList.toggle("mode-large", text === "large" || text === "xlarge");
    root.classList.toggle("mode-xlarge", text === "xlarge");
    root.classList.toggle("mode-wide", leading === "wide" || leading === "wider");
    root.classList.toggle("mode-wider", leading === "wider");
    root.classList.toggle("bg-cream", bg === "cream");
    root.classList.toggle("bg-dark", bg === "dark");
    root.classList.toggle("font-gothic", font === "gothic");
    root.classList.toggle("font-mincho", font === "mincho");
    setRadio("text-size", text);
    setRadio("leading", leading);
    setRadio("bg", bg);
    setRadio("font", font);
    root.classList.toggle("reduce-motion", mqMotion.matches);
    for (const o of toggles) {
      const on = !!state[o.key];
      root.classList.toggle(o.cls, on);
      const el = document.getElementById(o.id);
      if (!el) continue;
      el.setAttribute("aria-pressed", String(on));
      el.querySelector(".opt-state").textContent = on ? "✓ オン" : "オフ";
    }
    if (still()) {
      for (const a of document.getAnimations()) a.cancel();
      if (!isOpen) panel.hidden = true;
      panel.classList.remove("is-opening", "is-closing");
    }
    updateScrollPadding();
    updateNavOffset();
  }

  function finishClose() {
    clearTimeout(closeTimer);
    closeTimer = null;
    panel.hidden = true;
    panel.inert = false;
    panel.classList.remove("is-closing", "is-opening");
  }

  function openPanel() {
    clearTimeout(closeTimer);
    isOpen = true;
    panel.hidden = false;
    panel.inert = false;
    panel.classList.remove("is-closing", "is-opening");
    toggleBtn.setAttribute("aria-expanded", "true");
    root.classList.add("interactive");
    if (!still()) {
      void panel.offsetWidth;
      panel.classList.add("is-opening");
    }
    panel.focus({ preventScroll: true });
    updateScrollPadding();
  }

  function closePanel(returnFocus = true) {
    if (!isOpen) return;
    isOpen = false;
    toggleBtn.setAttribute("aria-expanded", "false");
    panel.classList.remove("is-opening");
    if (returnFocus) toggleBtn.focus({ preventScroll: true });
    if (still()) finishClose();
    else {
      panel.inert = true;
      panel.classList.add("is-closing");
      closeTimer = setTimeout(finishClose, 150);
    }
    updateScrollPadding();
  }

  function focusable() {
    return Array.from(panel.querySelectorAll("button:not([disabled]), input:not([disabled])")).filter((el) => {
      if (el.type === "radio" && !el.checked) return false;
      return true;
    });
  }

  function bindRadios(name, key, labels, heading) {
    for (const input of panel.querySelectorAll('input[name="' + name + '"]')) {
      input.addEventListener("change", () => {
        if (!input.checked) return;
        root.classList.add("interactive");
        overrides[key] = input.value;
        apply();
        save();
        statusEl.textContent = "「" + heading + "」を「" + labels[input.value] + "」にしました";
      });
    }
  }

  toggleBtn.addEventListener("click", () => (isOpen ? closePanel(true) : openPanel()));
  closeBtn.addEventListener("click", () => closePanel(true));

  document.addEventListener("keydown", (e) => {
    if (!isOpen) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closePanel(true);
      return;
    }
    if (e.key === "Tab") {
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        closePanel(true);
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        closePanel(false);
        const main = document.getElementById("main");
        if (main) main.focus({ preventScroll: true });
      }
    }
  });

  document.addEventListener("pointerdown", (e) => {
    if (isOpen && !panel.contains(e.target) && !toggleBtn.contains(e.target)) closePanel(false);
  });

  document.addEventListener("focusin", (e) => {
    if (!isOpen) return;
    if (panel.contains(e.target)) return;
    if (e.target !== toggleBtn) closePanel(false);
  });

  bindRadios("text-size", "text", TEXT_LABELS, "文字の大きさ");
  bindRadios("leading", "leading", LEADING_LABELS, "行間");
  bindRadios("bg", "bg", BG_LABELS, "背景色");
  bindRadios("font", "font", FONT_LABELS, "フォント");
  for (const o of toggles) {
    const el = document.getElementById(o.id);
    if (!el) continue;
    el.addEventListener("click", () => {
      root.classList.add("interactive");
      overrides[o.key] = !current()[o.key];
      apply();
      save();
      statusEl.textContent = "「" + o.label + "」を" + (current()[o.key] ? "オン" : "オフ") + "にしました";
    });
  }
  const resetStatus = document.getElementById("reset-status");
  let resetTimer = null;
  let resetFadeTimer = null;
  function showResetFeedback() {
    if (!resetStatus) return;
    clearTimeout(resetTimer);
    clearTimeout(resetFadeTimer);
    resetStatus.classList.remove("is-fading");
    resetStatus.textContent = "";
    resetStatus.textContent = "標準に戻しました";
    resetBtn.classList.add("is-pressed");
    resetBtn.focus({ preventScroll: true });
    const hold = 3000;
    if (still()) {
      resetBtn.classList.remove("is-pressed");
      resetTimer = setTimeout(() => {
        resetStatus.textContent = "";
      }, hold);
      return;
    }
    setTimeout(() => resetBtn.classList.remove("is-pressed"), 200);
    resetTimer = setTimeout(() => {
      resetStatus.classList.add("is-fading");
      resetFadeTimer = setTimeout(() => {
        resetStatus.classList.remove("is-fading");
        resetStatus.textContent = "";
      }, 200);
    }, hold);
  }
  resetBtn.addEventListener("click", () => {
    root.classList.add("interactive");
    overrides = {};
    apply();
    save();
    showResetFeedback();
  });
  mqMotion.addEventListener("change", apply);
  mqContrast.addEventListener("change", apply);
  window.addEventListener("resize", () => {
    updateScrollPadding();
    updateNavOffset();
  });
  const headerEl = document.querySelector("header.band-cobalt");
  if (headerEl && typeof ResizeObserver === "function") {
    new ResizeObserver(updateNavOffset).observe(headerEl);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateNavOffset);
  apply();
  if (migrated) save();
})();
