const topFilters = document.getElementById("tl-filters");
const endPanel = document.getElementById("filters-end");
const bottomFilters = topFilters.cloneNode(true);
bottomFilters.id = "tl-filters-bottom";
// 上下を別のラジオグループにして、同じ種類にチェックを付ける。
for (const input of bottomFilters.querySelectorAll("input")) input.name = "tl-kind-bottom";
endPanel.prepend(bottomFilters);
endPanel.hidden = false;

function filterLabel(input) {
  const label = input.closest("label").cloneNode(true);
  label.querySelectorAll("rt, rp").forEach(node => node.remove());
  return label.textContent.replace(/[\u200b\u2060]/g, "").replace(/\s+/g, " ").trim();
}

function refreshFilters(selected = topFilters.querySelector("input:checked")) {
  for (const group of [topFilters, bottomFilters]) {
    group.querySelector(`input[value="${selected.value}"]`).checked = true;
  }
  let count = 0;
  let plans = 0;
  for (const card of document.querySelectorAll("#timeline li, #upcoming li")) {
    card.hidden = selected.value !== "all" && card.dataset.type !== selected.value;
    if (card.hidden) continue;
    count++;
    if (card.classList.contains("plan")) plans++;
  }
  for (const year of document.querySelectorAll(".year")) {
    year.hidden = !year.querySelector("li:not([hidden])");
  }
  const summary = `${filterLabel(selected)}：${count}件を表示しています` + (plans ? `（うち予定${plans}件）` : "");
  // 件数を2度読み上げないようにする。
  document.getElementById("count-text").textContent = summary;
  document.getElementById("count-text-bottom").textContent = summary;
  document.getElementById("tl-empty").hidden = count !== 0;
}

topFilters.addEventListener("change", event => refreshFilters(event.target));
bottomFilters.addEventListener("change", event => {
  const label = event.target.closest("label");
  const before = label.getBoundingClientRect().top;
  refreshFilters(event.target);
  // 件数が変わっても、今押したボタンの位置を保つ。
  window.scrollBy(0, label.getBoundingClientRect().top - before);
});
