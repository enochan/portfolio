export const RECENT_LIMIT = 5;

export function tokyoToday(now = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function isUpcoming(item, today) {
  return /^\d{4}-\d{2}-\d{2}$/.test(item.date) && item.date > today;
}

export function watchActivity(refreshFilters) {
  const upcoming = document.getElementById("upcoming");
  const plans = upcoming.querySelector("ol");
  const recent = document.getElementById("recent");
  // 年別リストを空になっても残し、日付が変わったら元の位置に戻す。
  const cards = [...document.querySelectorAll("#upcoming li, #recent li, #timeline li")]
    .map(node => ({ node, home: recent || node.parentNode }));
  let previous;
  let timer;

  function refresh() {
    clearTimeout(timer);
    const today = tokyoToday();
    const midnight = Date.parse(today + "T00:00:00+09:00") + 86400000;
    timer = setTimeout(refresh, Math.max(100, midnight - Date.now()));
    if (today === previous) return;
    previous = today;
    let past = 0;
    for (const { node, home } of cards) {
      const future = isUpcoming(node.dataset, today);
      node.classList.toggle("plan", future);
      const meta = node.querySelector(".rec-meta");
      const badge = meta.querySelector(".plan");
      if (!future) badge?.remove();
      if (future && !badge) {
        const label = document.createElement("span");
        label.className = "plan";
        label.textContent = "予定 ｜ ";
        meta.prepend(label);
      }
      if (recent && !future && ["write", "talk", "make"].includes(node.dataset.type)
          && ++past > RECENT_LIMIT) {
        node.remove();
        continue;
      }
      (future ? plans : home).append(node);
    }
    upcoming.hidden = !plans.children.length;
    refreshFilters?.();
  }
  refresh();
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
}
