(() => {
  const links = Array.from(document.querySelectorAll(".f-links a.link-logo-only"));
  if (!links.length) return;

  function nameVisible(link) {
    const tip = link.querySelector(".link-name");
    if (!tip) return false;
    const style = getComputedStyle(tip);
    return style.visibility === "visible" && style.opacity !== "0";
  }

  function placeName(link) {
    const tip = link.querySelector(".link-name");
    if (!tip) return;
    tip.style.left = "0";
    tip.style.transform = "none";
    const linkRect = link.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const centered = linkRect.left + (linkRect.width - tipRect.width) / 2;
    tip.style.left = `${centered - linkRect.left}px`;
    const pad = 8;
    const rect = tip.getBoundingClientRect();
    let shift = 0;
    if (rect.left < pad) shift = pad - rect.left;
    if (rect.right + shift > window.innerWidth - pad) {
      shift = window.innerWidth - pad - rect.right;
    }
    if (shift) tip.style.transform = `translateX(${shift}px)`;
  }

  function dismissVisible() {
    let dismissed = false;
    for (const link of links) {
      if (link.matches(":hover") || link === document.activeElement || link.contains(document.activeElement)) {
        if (nameVisible(link) || !link.classList.contains("is-name-dismissed")) {
          link.classList.add("is-name-dismissed");
          dismissed = true;
        }
      }
    }
    return dismissed;
  }

  function clearDismissed(link) {
    link.classList.remove("is-name-dismissed");
  }

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (dismissVisible()) event.preventDefault();
  });

  for (const link of links) {
    link.addEventListener("pointerenter", () => placeName(link));
    link.addEventListener("focus", () => placeName(link));
    link.addEventListener("pointerleave", () => clearDismissed(link));
    link.addEventListener("mouseleave", () => clearDismissed(link));
    link.addEventListener("blur", () => clearDismissed(link));
  }

  window.addEventListener("resize", () => {
    for (const link of links) {
      if (link.matches(":hover") || link === document.activeElement) placeName(link);
    }
  });
})();
