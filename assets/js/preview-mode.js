(function previewMode() {
  const CHAT = "Preview only. The live assistant works on the current website.";
  const PAY = "Preview only. Payments are turned off here.";
  const blocked = (value) => {
    try {
      const url = new URL(value, location.href);
      // Cổng 8001 là API dành cho lúc phát triển trên localhost.
      return url.hostname === "barenailstudio.com" || url.hostname.endsWith(".barenailstudio.com")
        || (url.port === "8001" && ["127.0.0.1", "localhost"].includes(url.hostname));
    } catch { return false; }
  };

  const fakeReply = (pathname) => {
    if (pathname === "/api/concierge/health") return { chat_ready: true, visual_search_ready: true };
    if (pathname === "/api/concierge/visitor") return { has_details: true, prompt_dismissed: true };
    if (/^\/api\/concierge\/(messages|image-messages)$/.test(pathname)) return { reply: CHAT };
    if (/^\/api\/concierge\/(reset|interactions)$/.test(pathname)) return {};
    return null;
  };

  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    if (!blocked(address)) return realFetch(input, init);
    const body = fakeReply(new URL(address, location.href).pathname);
    if (!body) return Promise.reject(new TypeError("Preview only"));
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
  };

  const realOpen = XMLHttpRequest.prototype.open;
  const realSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, address, ...rest) {
    this.previewBlocked = blocked(address);
    return realOpen.call(this, method, address, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    if (!this.previewBlocked) return realSend.call(this, body);
    setTimeout(() => { this.dispatchEvent(new ProgressEvent("error")); this.dispatchEvent(new ProgressEvent("loadend")); });
  };

  if (navigator.sendBeacon) {
    const realBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (address, data) => (blocked(address) ? false : realBeacon(address, data));
  }

  // Nút mua thẻ quà: chặn ở pha capture, trước khi mã thanh toán nhận sự kiện.
  document.addEventListener("submit", (event) => {
    if (event.target.id !== "gift-card-form") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const message = document.querySelector("#gift-card-message");
    if (!message) return;
    message.textContent = PAY;
    message.scrollIntoView({ block: "nearest" });
  }, true);

  const notice = () => {
    const key = "bare-preview-notice-closed";
    try { if (sessionStorage.getItem(key)) return; } catch { /* storage is optional */ }
    const style = document.createElement("style");
    style.textContent = `
      .kz-preview { position: fixed; left: 50%; bottom: calc(4px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 1096;
        display: flex; align-items: center; gap: 4px; padding-left: 10px; background: #0b0c0c; color: #f5efe7;
        border: 1px solid rgb(210 193 175 / 45%); font: 500 11px/1.25 Inter, system-ui, sans-serif; letter-spacing: .03em; white-space: nowrap; }
      .kz-preview button { width: 32px; height: 30px; padding: 0; border: 0; background: transparent; color: inherit; font: 400 18px/1 Arial, sans-serif; cursor: pointer; }
      .kz-preview button:focus-visible { outline: 2px solid #f5efe7; outline-offset: -3px; }
      .kz-preview.is-covering:not(:focus-within) { visibility: hidden; }
      @media (max-width: 700px) {
        .kz-preview { font-size: 10px; text-align: center; padding-left: 6px; gap: 0; }
        .kz-preview span span { display: block; }
        .kz-preview button { width: 26px; }
      }`;
    const badge = document.createElement("div");
    badge.className = "kz-preview";
    badge.innerHTML = '<span><span>Design preview</span> <span>by Kruzo Service</span></span><button type="button" aria-label="Close preview notice">×</button>';
    document.head.append(style);
    document.body.append(badge);

    // Dải này tự ẩn mỗi khi nó sắp đè lên chữ hoặc nút.
    const covering = () => {
      const box = badge.getBoundingClientRect();
      const hits = (rect) => rect.width && rect.left < box.right + 2 && rect.right > box.left - 2 && rect.top < box.bottom + 2 && rect.bottom > box.top - 2;
      // Trên điện thoại, chữ nằm sau thanh đáy đã bị thanh che, chỉ còn phải tránh nút.
      const bar = getComputedStyle(document.body, "::after");
      const onBar = bar.content !== "none" && bar.position === "fixed";
      const found = new Set();
      for (let column = 0; column <= 8; column += 1) {
        for (let row = 0; row <= 2; row += 1) {
          const x = box.left + (box.width * column) / 8;
          const y = box.top + (box.height * row) / 2;
          document.elementsFromPoint(x, Math.min(window.innerHeight - 1, y)).forEach((element) => found.add(element));
        }
      }
      for (const element of found) {
        if (badge.contains(element)) continue;
        const control = element.closest("a, button, input, textarea, select, label");
        if (control && hits(control.getBoundingClientRect())
          && (!onBar || control.matches(".bare-gift-card-float, .bareConciergeLauncher"))) return true;
        if (onBar) continue;
        for (const node of element.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          if ([...range.getClientRects()].some(hits)) return true;
        }
      }
      return false;
    };
    let queued = false;
    const check = () => {
      if (queued || !badge.isConnected) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; badge.classList.toggle("is-covering", covering()); });
    };
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check, { passive: true });
    const timer = setInterval(check, 600);
    badge.querySelector("button").addEventListener("click", () => {
      try { sessionStorage.setItem(key, "1"); } catch { /* storage is optional */ }
      clearInterval(timer);
      badge.remove();
    });
    check();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", notice, { once: true });
  else notice();
})();
