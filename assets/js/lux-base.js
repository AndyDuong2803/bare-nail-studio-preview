(() => {
  const header = document.querySelector(".lux-header");
  if (!header || !document.body.hasAttribute("data-lux")) return;

  const trigger = header.querySelector(".Header_mobileMenuTrigger__oNR1j");
  const syncHeader = () => header.classList.toggle("lux-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", syncHeader, { passive: true });
  syncHeader();

  const footer = document.querySelector(".lux-footer");
  const viewAll = document.querySelector(".lux-services-all");
  const syncFloats = () => {
    document.body.classList.toggle("lux-at-footer", !!footer && footer.getBoundingClientRect().top < window.innerHeight);
    if (!viewAll) return;
    const link = viewAll.getBoundingClientRect();
    const covered = [...document.querySelectorAll("body > .bare-gift-card-float, body > .bareConciergeLauncher")].some((button) => {
      const box = button.getBoundingClientRect();
      return box.left < link.right + 8 && box.right > link.left - 8 && box.top < link.bottom + 8 && box.bottom > link.top - 8;
    });
    document.body.classList.toggle("lux-over-link", covered);
  };
  window.addEventListener("scroll", syncFloats, { passive: true });
  window.addEventListener("resize", syncFloats, { passive: true });
  window.addEventListener("load", syncFloats);
  syncFloats();

  header.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && trigger?.getAttribute("aria-expanded") === "true") {
      event.preventDefault();
      trigger.click();
      trigger.focus();
    }
  });
})();
