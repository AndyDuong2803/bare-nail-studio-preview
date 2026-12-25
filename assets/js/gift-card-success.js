(() => {
  const config = window.BARE_GIFT_CARD_CONFIG;
  if (!config) return;
  const API_BASE = config.apiBase;
  const POLL_ATTEMPTS = 15;
  const POLL_INTERVAL_MS = 3000;
  const REQUEST_TIMEOUT_MS = 10000;
  const params = new URLSearchParams(location.search);
  const sessionId = params.get("session_id");
  const purchaseId = params.get("purchase_id");
  const reference = purchaseId ? `purchase_id=${encodeURIComponent(purchaseId)}` : `session_id=${encodeURIComponent(sessionId)}`;
  const accessToken = new URLSearchParams(location.hash.slice(1)).get("access_token");
  const processing = document.querySelector("#gift-card-processing");
  const ready = document.querySelector("#gift-card-ready");
  const error = document.querySelector("#gift-card-error");
  const status = document.querySelector("#gift-card-status");
  const errorMessage = document.querySelector("#gift-card-error-message");
  const retryButton = document.querySelector("#retry-gift-card");
  const qrFallback = document.querySelector("#gift-card-qr-fallback");
  const cardImage = document.querySelector("#gift-card-image");
  const downloadButton = document.querySelector("#download-gift-card");
  const copyButton = document.querySelector("#copy-gift-card-code");
  const shareButton = document.querySelector("#share-gift-card");
  let timer;
  let polling = false;
  let cardImageUrl = "";
  let cardImageBlob = null;

  const show = (state) => {
    [processing, ready, error].forEach((element) => element?.setAttribute("hidden", ""));
    state?.removeAttribute("hidden");
  };

  const showError = (text, retryable = true) => {
    if (errorMessage) errorMessage.textContent = text;
    if (retryButton) retryButton.hidden = !retryable;
    show(error);
  };

  const copyText = async (value) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch { /* use the compatibility fallback below */ }
    const helper = document.createElement("textarea");
    helper.value = value;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    let copied = false;
    try { copied = document.execCommand("copy"); } catch { copied = false; }
    helper.remove();
    return copied;
  };

  const flashButton = (button, text) => {
    if (!button) return;
    const original = button.dataset.originalLabel || button.textContent;
    button.dataset.originalLabel = original;
    button.textContent = text;
    window.setTimeout(() => { if (button.isConnected) button.textContent = original; }, 2200);
  };

  const downloadCard = () => {
    if (!downloadButton) return;
    if (!cardImageBlob) { flashButton(downloadButton, "Download unavailable"); return; }
    try {
      const link = document.createElement("a");
      const objectUrl = URL.createObjectURL(cardImageBlob);
      link.href = objectUrl;
      link.download = "bare-nail-studio-gift-card.png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      flashButton(downloadButton, "Downloaded");
    } catch { flashButton(downloadButton, "Download unavailable"); }
  };

  const loadServerCardImage = async () => {
    if (!cardImage) return;
    const response = await fetch(`${API_BASE}/api/gift-cards/card-image?${reference}`, { headers: { "X-Gift-Card-Access-Token": accessToken }, cache: "no-store" });
    if (!response.ok) throw new Error("image");
    const blob = await response.blob();
    cardImageBlob = blob;
    if (cardImageUrl) URL.revokeObjectURL(cardImageUrl);
    cardImageUrl = URL.createObjectURL(blob);
    cardImage.src = cardImageUrl;
  };

  const renderReady = (card) => {
    if (!card || !card.code) { showError("Your Gift Card is not available yet."); return; }
    const deliveryStatus = document.querySelector("#gift-card-delivery-status");
    if (deliveryStatus && card.delivery?.method === "email") {
      const delivery = card.delivery.status;
      deliveryStatus.textContent = delivery === "SENT"
        ? "Your Gift Card has been emailed to the recipient."
        : delivery === "FAILED"
          ? "Your Gift Card is ready, but the email could not be delivered. Download or share it, or contact the studio for help."
          : "Your Gift Card is ready. Email delivery is still in progress.";
      deliveryStatus.removeAttribute("hidden");
    }
    qrFallback?.setAttribute("hidden", "");
    document.querySelector("#gift-card-code").textContent = card.code;
    loadServerCardImage().catch(() => {
      if (cardImage) cardImage.hidden = true;
      qrFallback?.removeAttribute("hidden");
    });
    if (downloadButton) downloadButton.onclick = () => downloadCard();
    if (copyButton) copyButton.onclick = async () => flashButton(copyButton, (await copyText(card.code)) ? "Copied" : "Copy unavailable");
    if (shareButton) shareButton.onclick = async () => {
      if (navigator.share) {
        try {
          await navigator.share({ title: "B.A.R.E Nail Studio Gift Card", text: "Your B.A.R.E Nail Studio Gift Card", url: location.href });
          flashButton(shareButton, "Shared");
          return;
        } catch (shareError) {
          if (shareError?.name === "AbortError") return;
        }
      }
      flashButton(shareButton, (await copyText(location.href)) ? "Link copied" : "Copy unavailable");
    };
    show(ready);
    try { window.sessionStorage.removeItem(`bare-gift-card-checkout-${config.environment}`); } catch { /* optional storage */ }
  };

  const wait = () => new Promise((resolve) => { timer = window.setTimeout(resolve, POLL_INTERVAL_MS); });

  const poll = async () => {
    if (polling) return;
    polling = true;
    window.clearTimeout(timer);
    if ((!sessionId && !purchaseId) || !accessToken) {
      polling = false;
      showError("This Gift Card link is incomplete or no longer available.", false);
      return;
    }
    show(processing);
    status.textContent = "Preparing your Gift Card…";
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
      const controller = new AbortController();
      const requestTimer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(`${API_BASE}/api/gift-cards/status?${reference}`, {
          headers: { "X-Gift-Card-Access-Token": accessToken },
          cache: "no-store",
          signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && result.status === "ready") { renderReady(result.gift_card); polling = false; return; }
        if (response.ok && result.status === "failed") { polling = false; showError("We couldn't prepare this Gift Card. Please contact the studio.", false); return; }
        if (response.status === 404) { polling = false; showError("This Gift Card link is invalid or has expired.", false); return; }
      } catch { /* retry transient network/API failures */ }
      finally { window.clearTimeout(requestTimer); }
      if (attempt < POLL_ATTEMPTS - 1) {
        status.textContent = "Preparing your Gift Card…";
        await wait();
      }
    }
    polling = false;
    showError("We are still checking your payment. Try again shortly, or contact the studio before making another purchase.", true);
  };

  retryButton?.addEventListener("click", poll);
  window.addEventListener("beforeunload", () => window.clearTimeout(timer));
  poll();
})();
