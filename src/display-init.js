(function () {
  const root = document.documentElement;
  root.classList.add("js");
  try {
    const saved = JSON.parse(localStorage.getItem("denomoto-display-settings") || "{}") || {};
    const get = (k, d) => typeof saved[k] === "boolean" ? saved[k] : d;
    const text = saved.text === "large" || saved.text === "xlarge" || saved.text === "standard" ? saved.text : (saved.large === true ? "large" : "standard");
    const leading = saved.leading === "wide" || saved.leading === "wider" || saved.leading === "standard" ? saved.leading : (saved.wide === true ? "wide" : "standard");
    root.classList.toggle("mode-large", text === "large" || text === "xlarge");
    root.classList.toggle("mode-xlarge", text === "xlarge");
    root.classList.toggle("mode-wide", leading === "wide" || leading === "wider");
    root.classList.toggle("mode-wider", leading === "wider");
    root.classList.toggle("mode-contrast", get("contrast", matchMedia("(prefers-contrast: more)").matches));
    const bg = saved.bg === "white" || saved.bg === "cream" || saved.bg === "dark" ? saved.bg : "white";
    root.classList.toggle("bg-cream", bg === "cream");
    root.classList.toggle("bg-dark", bg === "dark");
    root.classList.toggle("font-gothic", saved.font === "gothic");
    root.classList.toggle("font-mincho", saved.font === "mincho");
    root.classList.toggle("mode-ruby", saved.ruby === true);
    root.classList.toggle("reduce-motion", matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (e) {}
})();
