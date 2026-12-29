(() => {
  const root = document.documentElement;
  const STORAGE_KEY = "denomoto-display-settings";
  const toggleBtn = document.getElementById("settings-toggle");
  const panel = document.getElementById("settings-panel");
  const statusEl = document.getElementById("settings-status");
  const closeBtn = document.getElementById("btn-close");
  const resetBtn = document.getElementById("btn-reset");
  if (!toggleBtn || !panel || !statusEl || !closeBtn || !resetBtn) return;
  const options = [
    { key: "large", id: "btn-large", cls: "mode-large", label: "文字を大きく" },
    { key: "wide", id: "btn-wide", cls: "mode-wide", label: "行間を広く" },
    { key: "contrast", id: "btn-contrast", cls: "mode-contrast", label: "高コントラスト" },
    { key: "motion", id: "btn-motion", cls: "reduce-motion", label: "動きを止める" },
  ];
  const mqMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const mqContrast = matchMedia("(prefers-contrast: more)");
  let overrides = {};
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (saved && typeof saved === "object") {
      for (const o of options) if (typeof saved[o.key] === "boolean") overrides[o.key] = saved[o.key];
    }
  } catch (e) {}

  const defaults = () => ({ large: false, wide: false, contrast: mqContrast.matches, motion: mqMotion.matches });
  const current = () => ({ ...defaults(), ...overrides });
  const still = () => mqMotion.matches || current().motion;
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

  function apply() {
    const state = current();
    for (const o of options) {
      const on = !!state[o.key];
      root.classList.toggle(o.cls, on);
      const el = document.getElementById(o.id);
      el.setAttribute("aria-pressed", String(on));
      el.querySelector(".opt-state").textContent = on ? "✓ オン" : "オフ";
    }
    if (still()) {
      for (const a of document.getAnimations()) a.cancel();
      if (!isOpen) panel.hidden = true;
      panel.classList.remove("is-opening", "is-closing");
    }
    updateScrollPadding();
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
      const items = Array.from(panel.querySelectorAll("button:not([disabled])"));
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

  for (const o of options) {
    document.getElementById(o.id).addEventListener("click", () => {
      root.classList.add("interactive");
      overrides[o.key] = !current()[o.key];
      apply();
      save();
      statusEl.textContent = "「" + o.label + "」を" + (current()[o.key] ? "オン" : "オフ") + "にしました";
    });
  }
  resetBtn.addEventListener("click", () => {
    root.classList.add("interactive");
    overrides = {};
    apply();
    save();
    statusEl.textContent = "表示設定を元に戻しました";
  });
  mqMotion.addEventListener("change", apply);
  mqContrast.addEventListener("change", apply);
  window.addEventListener("resize", updateScrollPadding);
  apply();
})();
