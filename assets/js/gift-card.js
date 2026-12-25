(() => {
  const config = window.BARE_GIFT_CARD_CONFIG;
  if (!config) return;
  const API_BASE = config.apiBase;
  const MIN_CENTS = 1000;
  const MAX_CENTS = 50000;
  const CHECKOUT_TIMEOUT_MS = 15000;
  const form = document.querySelector("#gift-card-form");
  if (!form) return;

  const amountInput = document.querySelector("#custom-amount");
  const amountButtons = [...document.querySelectorAll("[data-gift-amount]")];
  const message = document.querySelector("#gift-card-message");
  const emailDelivery = document.querySelector("#email-delivery");
  const recipientEmailField = document.querySelector("#recipient-email-field");
  const recipientEmail = document.querySelector("#recipient-email");
  const submit = form.querySelector("button[type=submit]");
  const draftKey = `bare-gift-card-draft-${config.environment}`;
  const attemptKey = `bare-gift-card-checkout-${config.environment}`;
  const storage = (() => {
    try { return window.sessionStorage; } catch { return null; }
  })();
  let checkoutAttempt;
  try { checkoutAttempt = JSON.parse(storage?.getItem(attemptKey) || "null"); } catch { /* optional storage */ }
  if (checkoutAttempt?.redirected) checkoutAttempt = null;

  const parseCents = (value) => {
    const normalized = String(value ?? "").trim().replace(/^\$/, "");
    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
    const [whole, fraction = ""] = normalized.split(".");
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isSafeInteger(cents) && cents >= MIN_CENTS && cents <= MAX_CENTS ? cents : null;
  };

  const money = (cents) => `$${(cents / 100).toFixed(2)}`;
  const feeAgreed = document.querySelector("#fee-agreed");
  const feeFor = (cents) => Math.floor((cents * 3 + 50) / 100);
  const syncFee = () => {
    const cents = parseCents(amountInput.value) ?? 0;
    document.querySelector("#fee-value").textContent = money(cents);
    document.querySelector("#fee-amount").textContent = money(feeFor(cents));
    document.querySelector("#fee-total").textContent = money(cents + feeFor(cents));
    submit.textContent = cents ? `Buy Gift Card · ${money(cents + feeFor(cents))}` : "Buy Gift Card";
  };

  const field = (name) => form.elements.namedItem(name);
  const setInvalid = (element, invalid) => {
    if (element) element.setAttribute("aria-invalid", invalid ? "true" : "false");
  };
  const setFieldError = (element, text = "") => {
    if (!element) return;
    const id = `${element.id || element.name}-error`;
    let error = document.getElementById(id);
    if (!error) {
      error = document.createElement("p");
      error.id = id;
      error.className = "giftCardFieldError";
      error.setAttribute("role", "alert");
      element.insertAdjacentElement("afterend", error);
      const describedBy = new Set((element.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
      describedBy.add(id);
      element.setAttribute("aria-describedby", [...describedBy].join(" "));
    }
    error.textContent = text;
    error.hidden = !text;
  };
  const setMessage = (text) => { if (message) message.textContent = text; };

  const currentValues = () => ({
    amount: amountInput.value,
    purchaser_name: field("purchaser_name").value,
    recipient_name: field("recipient_name").value,
  });

  const saveDraft = () => {
    try { storage?.setItem(draftKey, JSON.stringify(currentValues())); } catch { /* storage is optional */ }
  };

  const selectAmount = (button) => {
    amountButtons.forEach((item) => {
      const selected = item === button;
      item.classList.toggle("is-selected", selected);
      item.setAttribute("aria-pressed", selected ? "true" : "false");
    });
    amountInput.value = button ? button.dataset.giftAmount : "";
    setInvalid(amountInput, false);
    setFieldError(amountInput);
    syncFee();
    saveDraft();
  };

  const syncPreset = () => {
    const cents = parseCents(amountInput.value);
    amountButtons.forEach((item) => {
      const selected = cents !== null && parseCents(item.dataset.giftAmount) === cents;
      item.classList.toggle("is-selected", selected);
      item.setAttribute("aria-pressed", selected ? "true" : "false");
    });
  };

  amountButtons.forEach((button) => button.addEventListener("click", () => selectAmount(button)));
  amountInput.addEventListener("input", () => {
    amountButtons.forEach((item) => { item.classList.remove("is-selected"); item.setAttribute("aria-pressed", "false"); });
    setInvalid(amountInput, false);
    setFieldError(amountInput);
    syncFee();
    saveDraft();
  });
  amountInput.addEventListener("blur", () => {
    const cents = parseCents(amountInput.value);
    if (cents !== null) { amountInput.value = (cents / 100).toFixed(2); syncPreset(); syncFee(); saveDraft(); }
  });
  ["purchaser_name", "recipient_name"].forEach((name) => {
    field(name).addEventListener("input", () => { setInvalid(field(name), false); setFieldError(field(name)); saveDraft(); });
  });
  const syncDelivery = () => {
    const enabled = emailDelivery.checked;
    recipientEmailField.hidden = !enabled;
    emailDelivery.setAttribute("aria-expanded", String(enabled));
    if (!enabled) { recipientEmail.value = ""; setInvalid(recipientEmail, false); setFieldError(recipientEmail); }
  };
  emailDelivery.addEventListener("change", syncDelivery);
  recipientEmail.addEventListener("input", () => { setInvalid(recipientEmail, false); setFieldError(recipientEmail); });

  try {
    const draft = storage?.getItem(draftKey);
    if (draft) {
      const values = JSON.parse(draft);
      field("purchaser_name").value = values.purchaser_name || "";
      field("recipient_name").value = values.recipient_name || "";
      amountInput.value = values.amount || (values.amount_cents ? (Number(values.amount_cents) / 100).toFixed(2) : "");
      syncPreset();
    }
  } catch {
    try { storage?.removeItem(draftKey); } catch { /* storage is optional */ }
  }
  syncDelivery();
  syncFee();
  feeAgreed.addEventListener("change", () => setFieldError(feeAgreed.closest("label")));

  if (new URLSearchParams(location.search).get("checkout") === "cancelled") {
    setMessage("Payment was not completed. Your Gift Card details are still here.");
  }

  const resetSubmit = () => {
    submit.disabled = false;
    submit.setAttribute("aria-busy", "false");
    submit.removeAttribute("data-state");
    syncFee();
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    setMessage("");

    const amountCents = parseCents(amountInput.value);
    const purchaserName = field("purchaser_name").value.trim();
    const recipientName = field("recipient_name").value.trim();
    const deliverByEmail = emailDelivery.checked;
    const email = recipientEmail.value.trim().toLowerCase();
    const amountError = amountCents === null;
    const purchaserError = !purchaserName || purchaserName.length > 120;
    const recipientError = !recipientName || recipientName.length > 120;
    const emailError = deliverByEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320);
    setInvalid(amountInput, amountError);
    setInvalid(field("purchaser_name"), purchaserError);
    setInvalid(field("recipient_name"), recipientError);
    setInvalid(recipientEmail, emailError);
    setFieldError(amountInput, amountError ? "Choose an amount between $10 and $500 (up to 2 decimals)." : "");
    setFieldError(field("purchaser_name"), purchaserError ? "Enter your name (up to 120 characters)." : "");
    setFieldError(field("recipient_name"), recipientError ? "Enter the recipient's name (up to 120 characters)." : "");
    setFieldError(recipientEmail, emailError ? "Enter a valid recipient email address." : "");

    if (!amountError && !purchaserError && !recipientError && !emailError && !feeAgreed.checked) {
      setFieldError(feeAgreed.closest("label"), "Please agree to the 3% card processing fee to continue.");
      setMessage("Please agree to the 3% card processing fee to continue.");
      feeAgreed.focus();
      return;
    }
    if (amountError || purchaserError || recipientError || emailError) {
      if (amountError) setMessage("Choose an amount between $10 and $500 (up to 2 decimals).");
      else if (purchaserError) setMessage("Please enter your name (up to 120 characters).");
      else if (recipientError) setMessage("Please enter the recipient's name (up to 120 characters).");
      else setMessage("Enter a valid recipient email address.");
      (amountError ? amountInput : purchaserError ? field("purchaser_name") : recipientError ? field("recipient_name") : recipientEmail).focus();
      return;
    }

    const values = { amount_cents: amountCents, purchaser_name: purchaserName, recipient_name: recipientName, delivery_method: deliverByEmail ? "email" : "self", fee_agreed: true, ...(deliverByEmail ? { recipient_email: email } : {}) };
    const request = JSON.stringify(values);
    if (!checkoutAttempt || checkoutAttempt.request !== request) {
      checkoutAttempt = { request, key: crypto.randomUUID() };
      try { storage?.setItem(attemptKey, JSON.stringify(checkoutAttempt)); } catch { /* optional storage */ }
    }
    saveDraft();
    submit.disabled = true;
    submit.setAttribute("aria-busy", "true");
    submit.setAttribute("data-state", "loading");
    submit.textContent = "Opening secure checkout…";

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), CHECKOUT_TIMEOUT_MS);
    try {
      const response = await fetch(`${API_BASE}/api/gift-cards/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Idempotency-Key": checkoutAttempt.key, "X-Gift-Card-Environment": config.environment },
        body: JSON.stringify(values),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.checkout_url !== "string") throw new Error("checkout");
      if (!config.validCheckoutUrl(result.checkout_url)) throw new Error("checkout");
      checkoutAttempt.redirected = true;
      try { storage?.setItem(attemptKey, JSON.stringify(checkoutAttempt)); } catch { /* optional storage */ }
      location.assign(result.checkout_url);
    } catch {
      setMessage("We couldn't start checkout. Please check your connection and try again.");
      resetSubmit();
    } finally {
      window.clearTimeout(timeout);
    }
  });
  window.addEventListener("pageshow", () => {
    if (checkoutAttempt?.redirected) {
      checkoutAttempt = null;
      try { storage?.removeItem(attemptKey); } catch { /* optional storage */ }
    }
    resetSubmit();
  });
})();
