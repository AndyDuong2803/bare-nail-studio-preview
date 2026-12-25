(() => {
  const onReady = (callback) => {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", callback, { once: true });
    } else {
      callback();
    }
  };

  const excludedPaths = [
    "/bare-nail-studio-preview/gift-card",
    "/bare-nail-studio-preview/gift-card.html",
    "/bare-nail-studio-preview/gift-card-success",
    "/bare-nail-studio-preview/gift-card-success.html",
    "/bare-nail-studio-preview/gift-card-desk",
    "/bare-nail-studio-preview/gift-card-desk.html",
    "/bare-nail-studio-preview/staff",
  ];

  const isExcludedPath = () => excludedPaths.some((path) =>
    window.location.pathname === path || window.location.pathname.startsWith(`${path}/`),
  );

  const initBarePromo = () => {
    if (isExcludedPath() || document.getElementById("bare-promo")) return;

    const lastShownKey = "bare-promo-last-shown-v1";
    const repeatAfterMs = 8 * 60 * 60 * 1000;
    const isCoolingDown = () => {
      try {
        const lastShown = Number(window.localStorage.getItem(lastShownKey));
        return Number.isFinite(lastShown) && lastShown > 0 && Date.now() - lastShown < repeatAfterMs;
      } catch (_) {
        // Avoid repeated automatic popups when this browser cannot remember them.
        return true;
      }
    };
    if (isCoolingDown()) return;

    if (!document.querySelector("link[data-bare-promo-style]")) {
      const stylesheet = document.createElement("link");
      stylesheet.rel = "stylesheet";
      stylesheet.href = "assets/css/bare-promo.css?v=lux-v1";
      stylesheet.dataset.barePromoStyle = "true";
      document.head.appendChild(stylesheet);
    }

    const modal = document.createElement("div");
    modal.className = "bare-promo";
    modal.id = "bare-promo";
    modal.hidden = true;
    // HOLIDAY PROMO START
    modal.innerHTML = `
      <section class="bare-promo__dialog" role="dialog" aria-modal="true" aria-labelledby="bare-promo-title" tabindex="-1">
        <button class="bare-promo__close" type="button" data-bare-promo-close aria-label="Close promotion">&times;</button>
        <div class="bare-promo__visual">
          <img src="assets/images/home-lux/holiday-622.webp" alt="Wooden pedicure tray with treatment bowls, a candle and festive greenery">
        </div>
        <div class="bare-promo__copy">
          <p class="bare-promo__kicker">LIMITED-TIME</p>
          <h2 id="bare-promo-title">Holiday Pedicure</h2>
          <p>A festive, spa-indulgent pedicure that refreshes, softens and nourishes.</p>
          <p class="bare-promo__treatments">Hot Stones / Paraffin Wax / Hot Towels</p>
          <a href="https://barenailstudio4180.simplepos.us/new-home" target="_blank" rel="noopener noreferrer">BOOK NOW</a>
        </div>
      </section>
    `;
    // HOLIDAY PROMO END

    document.body.appendChild(modal);

    const config = {
      delayMs: 1000,
    };
    const dialog = modal.querySelector(".bare-promo__dialog");
    const closeButtons = [...modal.querySelectorAll("[data-bare-promo-close]")];
    let previouslyFocused = null;
    let previouslyLocked = false;

    const close = () => {
      if (modal.hidden) return;
      modal.hidden = true;
      if (!previouslyLocked) document.body.classList.remove("bare-promo-lock");
      if (previouslyFocused && typeof previouslyFocused.focus === "function") {
        previouslyFocused.focus({ preventScroll: true });
      }
    };

    const show = () => {
      if (!modal.hidden || isCoolingDown()) return;
      try {
        window.localStorage.setItem(lastShownKey, String(Date.now()));
      } catch (_) {
        return;
      }
      previouslyFocused = document.activeElement;
      previouslyLocked = document.body.classList.contains("bare-promo-lock");
      modal.hidden = false;
      document.body.classList.add("bare-promo-lock");
      closeButtons[0].focus({ preventScroll: true });
    };

    closeButtons.forEach((button) => button.addEventListener("click", close));
    modal.addEventListener("click", (event) => {
      if (event.target === modal) close();
    });

    document.addEventListener("keydown", (event) => {
      if (modal.hidden) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...dialog.querySelectorAll("a[href], button:not([disabled]), [tabindex]:not([tabindex=\"-1\"])")]
        .filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });

    // Never show the popup before its stylesheet has arrived.
    const style = document.querySelector("link[data-bare-promo-style]");
    // On the home page the popup waits until the visitor has scrolled past the first screen.
    const hero = document.querySelector('body[data-lux="home"] .lux-hero');
    const showPastHero = () => {
      if (hero.getBoundingClientRect().bottom > 0) return;
      window.removeEventListener("scroll", showPastHero);
      show();
    };
    const schedule = () => {
      if (!hero) {
        window.setTimeout(show, config.delayMs);
        return;
      }
      window.addEventListener("scroll", showPastHero, { passive: true });
      showPastHero();
    };
    if (style.sheet) schedule();
    else style.addEventListener("load", schedule, { once: true });
  };

  const initGiftCardFloat = () => {
    if (isExcludedPath() || document.querySelector(".bare-gift-card-float")) return;

    const link = document.createElement("a");
    link.className = "bare-gift-card-float";
    link.href = "gift-card.html";
    link.setAttribute("aria-label", "Shop B.A.R.E Nail Studio Gift Cards");
    link.innerHTML = '<span class="bare-gift-card-float__mark" aria-hidden="true">✦</span><span>Gift Cards</span>';
    document.body.appendChild(link);
  };

  onReady(() => {
    const trigger = document.querySelector(
      ".Header_mobileMenuTrigger__oNR1j",
    );
    const menu = document.querySelector(".Header_mobileNav__FuzZI");
    const openIcon = document.querySelector(".Header_triggerOpen__zC_88");
    const closeIcon = document.querySelector(".Header_triggerClose__YviSO");

    if (trigger && menu) {
      const setMenuState = (open) => {
        menu.classList.toggle("Header_mobileNavOpen__TS0MH", open);
        trigger.setAttribute("aria-expanded", String(open));
        if (openIcon) openIcon.style.display = open ? "none" : "flex";
        if (closeIcon) closeIcon.style.display = open ? "flex" : "none";
      };

      trigger.setAttribute("aria-expanded", "false");
      trigger.addEventListener("click", () => {
        setMenuState(!menu.classList.contains("Header_mobileNavOpen__TS0MH"));
      });

      menu.querySelectorAll("a").forEach((link) => {
        link.addEventListener("click", () => setMenuState(false));
      });
    }

    if (!document.body.hasAttribute("data-lux")) {
      document.querySelectorAll('a[href^="#"]').forEach((link) => {
        link.addEventListener("click", (event) => {
          const target = document.querySelector(link.getAttribute("href"));
          if (!target) return;
          event.preventDefault();
          target.scrollIntoView({ behavior: "smooth" });
        });
      });
    }

    document.querySelectorAll('.Header_navLink__Rvw2c[href="gift-card.html"], .Header_mobileNavLink__Ai4_9[href="gift-card.html"]').forEach((link) => {
      if (link.querySelector(".bare-gift-card-new")) return;
      const badge = document.createElement("span");
      badge.className = "bare-gift-card-new";
      badge.textContent = "NEW";
      link.appendChild(badge);
    });

    initGiftCardFloat();
    initBarePromo();
    window.setTimeout(initGiftCardFloat, 0);
  });
})();
