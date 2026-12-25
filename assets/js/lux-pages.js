(() => {
  // Services and Policies: mark the section being read in the sticky index.
  const index = document.querySelector("[data-lux-index]");
  if (index) {
    const list = index.querySelector("ul");
    const links = [...list.querySelectorAll('a[href^="#"]')];
    const sections = links.map((link) => document.getElementById(link.hash.slice(1)));
    let current = null;
    const sync = () => {
      const line = 230;
      let active = 0;
      sections.forEach((section, i) => { if (section.getBoundingClientRect().top <= line) active = i; });
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) active = links.length - 1;
      const link = links[active];
      if (link === current) return;
      current?.removeAttribute("aria-current");
      link.setAttribute("aria-current", "location");
      current = link;
      if (list.scrollWidth > list.clientWidth) {
        list.scrollLeft += link.getBoundingClientRect().left - list.getBoundingClientRect().left - parseFloat(getComputedStyle(list).paddingLeft);
      }
    };
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync, { passive: true });
    sync();
  }

  // Gift Card: the drawn card mirrors the amount that gift-card.js writes into the fee summary.
  const source = document.querySelector("#fee-value");
  const target = document.querySelector("[data-lux-card-value]");
  if (source && target) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mirror = () => {
      if (target.textContent === source.textContent) return;
      target.textContent = source.textContent;
      if (!still.matches) target.animate?.([{ opacity: 0, transform: "translateY(.22em)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: "ease-out" });
    };
    new MutationObserver(mirror).observe(source, { childList: true, characterData: true, subtree: true });
    mirror();
  }

  // Gift Card: tilt and foil. A mouse drives them; on touch screens the foil crosses the card once.
  const card = document.querySelector(".lux-gift-card");
  if (card && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const foil = document.createElement("i");
    foil.className = "lux-gift-foil";
    card.append(foil);
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      card.addEventListener("pointermove", (event) => {
        const box = card.getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
        const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
        card.classList.add("is-lit");
        card.style.setProperty("--foil-x", `${x * 100}%`);
        card.style.setProperty("--foil-y", `${y * 100}%`);
        card.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 14}deg) rotateY(${(x - 0.5) * 14}deg)`;
      });
      card.addEventListener("pointerleave", () => {
        card.classList.remove("is-lit");
        card.style.transform = "";
      });
    } else if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry], observer) => {
        if (!entry.isIntersecting) return;
        card.classList.add("is-sweeping");
        observer.disconnect();
      }, { threshold: 0.6 }).observe(card);
    }
  }
})();
