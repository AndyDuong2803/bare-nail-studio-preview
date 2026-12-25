(() => {
  // Select from trusted constants, never a query-string/localStorage API override.
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const environment = local ? "sandbox" : "production";
  const hosts = local
    ? ["sandbox.square.link", "connect.squareupsandbox.com"]
    : ["square.link", "checkout.square.site", "connect.squareup.com"];
  window.BARE_GIFT_CARD_CONFIG = Object.freeze({
    apiBase: local ? "http://127.0.0.1:8001" : "https://api.barenailstudio.com",
    environment,
    validCheckoutUrl(value) {
      try {
        const url = new URL(value);
        return url.protocol === "https:" && hosts.includes(url.hostname)
          && !url.username && !url.password && !url.port;
      } catch { return false; }
    },
  });
})();
