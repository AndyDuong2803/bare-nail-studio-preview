(() => {
  // Port 8000 is occupied by another local Docker application; keep the
  // BARE development API isolated on 8001 without changing production routing.
  const apiBase = window.BARE_CONCIERGE_API_BASE || ((window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") ? "http://127.0.0.1:8001" : "https://api.barenailstudio.com");
  const bookingUrl = "https://barenailstudio4180.simplepos.us/";
  const instagramUrl = "https://www.instagram.com/b.a.r.e_nailstudio";
  const phoneUrl = "tel:+19042634868";
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  const historyKey = "bare.concierge.history.v3";
  const profileKey = "bare.concierge.profile.v1";
  const newRequestId = () => window.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); });
  const safeUrl = (value, campaign = false) => {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) return "";
      const query = new URLSearchParams();
      if (campaign) ["utm_source", "utm_medium", "utm_campaign"].forEach((key) => { if (url.searchParams.has(key)) query.set(key, url.searchParams.get(key).slice(0, 100)); });
      return `${url.origin}${url.pathname}${query.size ? `?${query}` : ""}`.slice(0, 2000);
    } catch (_) { return ""; }
  };
  const browserContext = () => ({ page_url: safeUrl(window.location.href, true), referrer: safeUrl(document.referrer) });
  const maxHistoryTurns = 20;
  const historyTtlMs = 30 * 24 * 60 * 60 * 1000;
  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  const isVietnamese = (text) => /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]|\b(xin chao|cam on|ban|minh|tiem|mong|dich vu|khong|giup)\b/i.test(text || "");
  const loadingCopy = (text, image = false) => isVietnamese(text)
    ? [image ? "Đang xem ảnh bạn gửi" : "Đang xem yêu cầu của bạn", "Đang xử lý thông tin", "Đang chuẩn bị gợi ý phù hợp", "Đang tổng hợp câu trả lời"]
    : [image ? "Looking at your photo" : "Reading your request", "Processing the information", "Preparing helpful suggestions", "Putting the answer together"];
  const state = {
    busy: false,
    attachedFile: null,
    attachedPreviewUrl: null,
    ownedPreviewUrls: [],
    currentDesigns: [],
    lightboxIndex: null,
    health: null,
    healthCheckedAt: 0,
    history: [],
    historyHydrated: false,
    profileReady: null,
    profileDismissed: false,
    hasDetails: false,
  };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const request = async (path, options = {}) => {
    let response;
    try {
      response = await fetch(`${apiBase}${path}`, { credentials: "include", ...options });
    } catch (_) {
      const error = new Error("I can’t reach the Concierge right now. Please try again shortly.");
      error.status = 0;
      throw error;
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(body.detail || "I can’t complete that request right now.");
      error.status = response.status;
      throw error;
    }
    return body;
  };

  const errorText = (error, uploaded = false, text = "") => {
    const vi = isVietnamese(text);
    if (error.status === 429) return vi ? "Hiện có nhiều yêu cầu. Bạn chờ một chút rồi thử lại nhé." : "The Concierge is busy. Please wait a moment and try again.";
    if (error.status === 415) return vi ? "Bạn chọn ảnh JPEG, PNG, WEBP hoặc AVIF nhé." : "Please choose a JPEG, PNG, WEBP, or AVIF image.";
    if (error.status === 413) return vi ? "Ảnh này quá lớn. Bạn chọn ảnh nhỏ hơn nhé." : "That image is too large. Please choose a smaller image.";
    if (error.status === 422) return error.message;
    return vi ? `Mình chưa hoàn tất được yêu cầu này. Bạn có thể thử lại hoặc nhắn tiệm qua Instagram: ${instagramUrl}` : `I couldn't complete this request. Please try again or contact the studio on Instagram: ${instagramUrl}`;
  };

  const init = () => {
    if (document.querySelector(".bareConciergeLauncher")) return;
    document.body.classList.add("hasBareConcierge");

    const launcher = el("button", "bareConciergeLauncher", "Ask BARE AI");
    launcher.type = "button";
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-controls", "bare-concierge-dialog");

    const dialog = el("section", "bareConciergeDialog");
    dialog.id = "bare-concierge-dialog";
    dialog.hidden = true;
    dialog.setAttribute("aria-label", "BARE AI Concierge");

    const head = el("div", "bareConciergeHead");
    const title = el("strong", "", "BARE AI Concierge");
    const close = el("button", "bareConciergeClose", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close concierge");
    const clear = el("button", "bareConciergeClear", "Clear chat");
    clear.type = "button";
    clear.setAttribute("aria-label", "Clear conversation");
    head.append(title, clear, close);

    const disclosure = el("p", "bareConciergeDisclosure", "AI suggestions are informational and do not confirm or hold a booking.");
    const availability = el("div", "bareConciergeAvailability");
    availability.hidden = true;
    availability.setAttribute("role", "status");
    const messages = el("div", "bareConciergeMessages");
    const starter = el("div", "bareConciergeStarter");
    const status = el("div", "bareConciergeStatus");

    const form = el("form", "bareConciergeForm");
    const attachmentInput = document.createElement("input");
    attachmentInput.type = "file";
    attachmentInput.accept = "image/jpeg,image/png,image/webp,image/avif";
    attachmentInput.className = "bareConciergeFileInput";
    attachmentInput.setAttribute("aria-label", "Choose an inspiration image");
    const attach = el("button", "bareConciergeAttach", "Add photo");
    attach.type = "button";
    attach.setAttribute("aria-label", "Add an inspiration image");
    const input = document.createElement("textarea");
    input.placeholder = "Ask about services, style, staff, or hours…";
    input.maxLength = 4000;
    input.rows = 1;
    input.setAttribute("aria-label", "Message");
    const submit = el("button", "bareConciergeSend", "Send");
    submit.type = "submit";
    const attachmentPreview = el("div", "bareConciergeAttachmentPreview");
    attachmentPreview.hidden = true;
    form.append(attachmentPreview, attach, input, submit, attachmentInput);

    dialog.append(head, disclosure, availability, messages, status, form);
    document.body.append(launcher, dialog);

    const detailsLink = el("button", "bareConciergeDetailsLink", "Add your details");
    detailsLink.type = "button";
    detailsLink.hidden = true;
    disclosure.after(detailsLink);
    const profileOverlay = el("div", "bareConciergeProfileOverlay");
    profileOverlay.hidden = true;
    const profileForm = el("form", "bareConciergeProfile");
    profileForm.setAttribute("role", "dialog");
    profileForm.setAttribute("aria-modal", "true");
    profileForm.setAttribute("aria-labelledby", "bare-profile-title");
    const profileTitle = el("h2", "", "What should we call you?");
    profileTitle.id = "bare-profile-title";
    const profileClose = el("button", "bareConciergeProfileClose", "×");
    profileClose.type = "button";
    profileClose.setAttribute("aria-label", "Skip your details");
    const nameLabel = el("label", "", "Name (optional)");
    const nameInput = document.createElement("input");
    nameInput.name = "name";
    nameInput.autocomplete = "given-name";
    nameInput.maxLength = 80;
    nameLabel.append(nameInput);
    const emailLabel = el("label", "", "Email (optional)");
    const emailInput = document.createElement("input");
    emailInput.name = "email";
    emailInput.type = "email";
    emailInput.autocomplete = "email";
    emailInput.maxLength = 254;
    emailLabel.append(emailInput);
    const profileError = el("p", "bareConciergeProfileError");
    profileError.setAttribute("role", "status");
    const profileActions = el("div", "bareConciergeProfileActions");
    const profileContinue = el("button", "bareConciergeSend", "Continue");
    profileContinue.type = "submit";
    const profileSkip = el("button", "bareConciergeAction", "Skip");
    profileSkip.type = "button";
    profileActions.append(profileContinue, profileSkip);
    profileForm.append(profileClose, profileTitle, el("p", "", "Share a name if you like, or jump straight into the chat."), nameLabel, emailLabel, profileError, profileActions);
    profileOverlay.append(profileForm);
    dialog.append(profileOverlay);

    const rememberProfilePrompt = () => {
      state.profileDismissed = true;
      try { window.localStorage.setItem(profileKey, "seen"); } catch (_) { /* browser memory still prevents repeat prompts */ }
    };
    const closeProfile = () => {
      rememberProfilePrompt();
      profileOverlay.hidden = true;
      profileError.textContent = "";
      input.focus();
    };
    const dismissProfile = () => {
      closeProfile();
      state.profileReady?.then(() => request("/api/concierge/visitor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...browserContext(), dismissed: true }) })).catch(() => {});
    };
    const showProfile = () => {
      if (state.hasDetails || dialog.hidden || state.busy) return;
      rememberProfilePrompt();
      profileOverlay.hidden = false;
      nameInput.focus();
    };
    const prepareVisitor = () => {
      if (state.profileReady) return state.profileReady;
      let seen = state.profileDismissed;
      try { seen = seen || Boolean(window.localStorage.getItem(profileKey)); } catch (_) { /* optional storage */ }
      const hadHistory = state.history.some((turn) => turn.role === "user");
      state.profileDismissed = seen || hadHistory;
      state.profileReady = request("/api/concierge/visitor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...browserContext(), had_history: hadHistory, dismissed: seen }) })
        .then((profile) => {
          state.hasDetails = profile.has_details;
          state.profileDismissed = state.profileDismissed || profile.prompt_dismissed;
          detailsLink.hidden = state.hasDetails;
          if (!state.profileDismissed) showProfile();
        }).catch(() => {
          // Optional identity must never prevent a guest from chatting.
          detailsLink.hidden = false;
          if (!state.profileDismissed) showProfile();
          state.profileReady = null;
        });
      return state.profileReady;
    };
    profileClose.addEventListener("click", dismissProfile);
    profileSkip.addEventListener("click", dismissProfile);
    detailsLink.addEventListener("click", showProfile);
    profileForm.addEventListener("keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); dismissProfile(); }
      if (event.key === "Tab") {
        const controls = [profileClose, nameInput, emailInput, profileContinue, profileSkip].filter((control) => !control.disabled);
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    });
    profileForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      profileContinue.disabled = true;
      profileError.textContent = "";
      try {
        await state.profileReady;
        const profile = await request("/api/concierge/visitor/details", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: nameInput.value.trim(), email: emailInput.value.trim() }) });
        state.hasDetails = profile.has_details;
        detailsLink.hidden = state.hasDetails;
        emailInput.value = "";
        closeProfile();
      } catch (_) { profileError.textContent = "Could not save your details. Try again, or skip to chat."; }
      finally { profileContinue.disabled = false; }
    });
    dialog.addEventListener("click", (event) => {
      const link = event.target.closest("a[href]");
      if (!link) return;
      const href = link.getAttribute("href");
      let action;
      if (href.startsWith("tel:")) action = "call";
      else {
        try { const url = new URL(href); if (url.hostname === "barenailstudio4180.simplepos.us") action = "booking"; else if (["www.instagram.com", "instagram.com"].includes(url.hostname)) action = "instagram"; } catch (_) { /* local action */ }
      }
      if (action) request("/api/concierge/interactions", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event_id: newRequestId(), action }) }).catch(() => {});
    });

    const lightbox = el("dialog", "bareConciergeLightbox");
    lightbox.setAttribute("aria-label", "Portfolio design preview");
    const lightboxClose = el("button", "bareConciergeLightboxClose", "×");
    lightboxClose.type = "button";
    lightboxClose.setAttribute("aria-label", "Close image preview");
    const lightboxPrevious = el("button", "bareConciergeLightboxPrevious", "Previous");
    lightboxPrevious.type = "button";
    const lightboxNext = el("button", "bareConciergeLightboxNext", "Next");
    lightboxNext.type = "button";
    const lightboxImage = document.createElement("img");
    const lightboxCopy = el("div", "bareConciergeLightboxCopy");
    const lightboxDescription = el("p", "bareConciergeLightboxDescription");
    const lightboxTags = el("div", "bareConciergeLightboxTags");
    const askAboutDesignButton = el("button", "bareConciergeLightboxAction", "Ask about this design");
    askAboutDesignButton.type = "button";
    lightboxCopy.append(lightboxDescription, lightboxTags, askAboutDesignButton);
    lightbox.append(lightboxClose, lightboxPrevious, lightboxImage, lightboxNext, lightboxCopy);
    document.body.append(lightbox);

    const appendTrustedLinks = (node, text) => {
      const trustedUrls = [instagramUrl, bookingUrl];
      let remaining = String(text || "");
      while (remaining) {
        const match = trustedUrls
          .map((url) => ({ url, index: remaining.indexOf(url) }))
          .filter((item) => item.index >= 0)
          .sort((left, right) => left.index - right.index)[0];
        if (!match) {
          node.append(document.createTextNode(remaining));
          break;
        }
        if (match.index > 0) node.append(document.createTextNode(remaining.slice(0, match.index)));
        const link = document.createElement("a");
        link.href = match.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = match.url;
        node.append(link);
        remaining = remaining.slice(match.index + match.url.length);
      }
    };

    const appendFormattedReply = (node, text) => {
      // Render the small Markdown subset models commonly emit without ever
      // accepting HTML, arbitrary links, or inserting untrusted innerHTML.
      const formatted = String(text || "")
        .replace(/\s+(?=\*\*[^*\n]+\*\*\s*[-:–—])/g, "\n\n")
        .replace(/\s+(?=[•]\s)/g, "\n")
        .replace(/^#{1,6}\s+/gm, "");
      formatted.split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          const strong = el("strong", "");
          appendTrustedLinks(strong, part.slice(2, -2));
          node.append(strong);
        } else appendTrustedLinks(node, part);
      });
    };

    const addMessage = (text, role = "ai") => {
      const node = el("div", `bareConciergeMessage ${role}`);
      if (role === "ai") appendFormattedReply(node, text);
      else node.textContent = text;
      messages.append(node);
      messages.scrollTop = messages.scrollHeight;
      return node;
    };

    const loadHistory = () => {
      try {
        const saved = JSON.parse(window.localStorage.getItem(historyKey) || "null");
        if (!saved || !Array.isArray(saved.turns) || (saved.savedAt && Date.now() - saved.savedAt > historyTtlMs)) return [];
        return saved.turns
          .filter((turn) => turn && (turn.role === "user" || turn.role === "assistant") && typeof turn.text === "string")
          .slice(-maxHistoryTurns)
          .map((turn) => ({
            role: turn.role,
            text: turn.text.replace(/\s+/g, " ").trim().slice(0, 1000),
            kind: turn.kind === "image" ? "image" : "text",
          }))
          .filter((turn) => turn.text);
      } catch (_) {
        return [];
      }
    };

    const persistHistory = () => {
      try {
        window.localStorage.setItem(historyKey, JSON.stringify({ savedAt: Date.now(), turns: state.history.slice(-maxHistoryTurns) }));
      } catch (_) {
        // Private browsing or a full storage quota should not break chat.
      }
    };

    const recordTurn = (role, text, kind = "text") => {
      const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 1000);
      if (!clean || (role !== "user" && role !== "assistant")) return;
      state.history = [...state.history, { role, text: clean, kind: kind === "image" ? "image" : "text" }].slice(-maxHistoryTurns);
      persistHistory();
    };

    // Keep the visible local history useful, but send only the latest three
    // user/assistant exchanges to control prompt size and reduce stale context.
    const recentTurnsForRequest = () => state.history.slice(-6).map((turn) => ({
      role: turn.role,
      text: turn.text,
      kind: turn.kind,
    }));

    const renderStarterVisibility = () => {
      starter.hidden = state.history.some((turn) => turn.role === "user") || Boolean(messages.querySelector(".bareConciergeMessage.user"));
    };

    const hydrateHistory = () => {
      if (state.historyHydrated) return;
      state.historyHydrated = true;
      state.history = loadHistory();
      if (state.history.length) {
        state.history.forEach((turn) => {
          const label = turn.kind === "image" ? `📷 ${turn.text}` : turn.text;
          addMessage(label, turn.role === "user" ? "user" : "ai");
        });
      }
      renderStarterVisibility();
    };

    const resizeComposer = () => {
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
    };

    const updateSubmitState = () => {
      const canSend = Boolean(input.value.trim() || state.attachedFile);
      submit.disabled = Boolean(state.busy || !state.health?.chat_ready || !canSend);
      detailsLink.disabled = state.busy;
    };

    const clearComposer = () => {
      input.value = "";
      resizeComposer();
      updateSubmitState();
    };

    const hideStarter = () => {
      starter.hidden = true;
    };

    const clearConversation = async () => {
      if (state.busy) return;
      state.busy = true;
      updateSubmitState();
      try {
        await request("/api/concierge/reset", { method: "POST" });
      } catch (_) {
        setStatus("Could not clear the conversation. Please try again.");
        return;
      } finally {
        state.busy = false;
        updateSubmitState();
      }
      closeLightbox();
      state.currentDesigns = [];
      clearAttachment();
      state.history = [];
      state.historyHydrated = true;
      try { window.localStorage.removeItem(historyKey); } catch (_) { /* ignore storage errors */ }
      messages.replaceChildren();
      addMessage("Hi — I can help you explore BARE services, nail styles, staff availability, and the booking page.", "ai");
      messages.append(starter);
      starter.hidden = false;
      setStatus("");
      input.focus();
    };

    const setStatus = (text) => {
      status.textContent = text;
      status.hidden = !text;
    };

    const startLoading = (text, image = false, target = status) => {
      const copies = loadingCopy(text, image);
      const label = el("span", "bareConciergeLoadingLabel", copies[0]);
      const dots = el("span", "bareConciergeLoadingDots");
      dots.setAttribute("aria-hidden", "true");
      for (let index = 0; index < 3; index += 1) dots.append(el("span", "", "·"));
      target.replaceChildren(label, dots);
      target.hidden = false;
      target.classList.add("bareConciergeLoading");
      target.setAttribute("role", "status");
      // Announce waiting once, not every cosmetic text change.
      target.setAttribute("aria-label", isVietnamese(text) ? "Đang xử lý yêu cầu, vui lòng chờ." : "Processing your request, please wait.");
      label.setAttribute("aria-hidden", "true");
      let index = 0;
      const timer = window.setInterval(() => {
        index = (index + 1) % copies.length;
        label.textContent = copies[index];
        label.classList.remove("bareConciergeLoadingEnter");
        // Restart the short fade without delaying or blocking the response.
        void label.offsetWidth;
        label.classList.add("bareConciergeLoadingEnter");
      }, 2400);
      return () => {
        window.clearInterval(timer);
        target.classList.remove("bareConciergeLoading");
        target.removeAttribute("role");
        target.removeAttribute("aria-label");
        if (target === status) setStatus("");
      };
    };

    const renderAvailability = (health) => {
      state.health = health;
      availability.replaceChildren();
      if (!health?.chat_ready) {
        availability.hidden = false;
        availability.append(el("span", "", "Concierge is temporarily unavailable."));
        const link = document.createElement("a");
        link.href = bookingUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open booking";
        availability.append(link);
        attach.disabled = true;
        updateSubmitState();
        return;
      }
      if (!health.visual_search_ready) {
        availability.hidden = false;
        availability.textContent = "Image search is temporarily unavailable. Text chat is still available.";
        attach.disabled = true;
      } else {
        availability.hidden = true;
        attach.disabled = false;
      }
      updateSubmitState();
    };

    const refreshHealth = async () => {
      if (Date.now() - state.healthCheckedAt < 60_000 && state.health) {
        renderAvailability(state.health);
        return;
      }
      try {
        const health = await request("/api/concierge/health");
        state.healthCheckedAt = Date.now();
        renderAvailability(health);
      } catch (_) {
        renderAvailability({ chat_ready: false, visual_search_ready: false });
      }
    };

    const clearAttachment = ({ revoke = true } = {}) => {
      if (revoke && state.attachedPreviewUrl) URL.revokeObjectURL(state.attachedPreviewUrl);
      state.attachedFile = null;
      state.attachedPreviewUrl = null;
      attachmentInput.value = "";
      attachmentPreview.replaceChildren();
      attachmentPreview.hidden = true;
      updateSubmitState();
    };

    const attachImage = (file) => {
      if (!file || !allowedTypes.has(file.type)) {
        setStatus("Please choose a JPEG, PNG, WEBP, or AVIF image.");
        return;
      }
      clearAttachment();
      state.attachedFile = file;
      state.attachedPreviewUrl = URL.createObjectURL(file);
      const image = document.createElement("img");
      image.src = state.attachedPreviewUrl;
      image.alt = "Selected inspiration image";
      const remove = el("button", "bareConciergeAttachmentRemove", "Remove image");
      remove.type = "button";
      remove.addEventListener("click", () => clearAttachment());
      attachmentPreview.append(image, remove);
      attachmentPreview.hidden = false;
      input.focus();
      setStatus("Private temporary upload. Deleted by midnight ET.");
      updateSubmitState();
    };

    const appendContactActions = (node, actions = []) => {
      const wrapper = el("div", "bareConciergeContactActions");
      if (actions.includes("book")) {
        const link = document.createElement("a");
        link.className = "bareConciergeAction";
        link.href = bookingUrl;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Booking now";
        wrapper.append(link);
      }
      if (actions.includes("call")) {
        const link = document.createElement("a");
        link.className = "bareConciergeAction";
        link.href = phoneUrl;
        link.textContent = "Call now";
        wrapper.append(link);
      }
      if (wrapper.children.length) node.append(wrapper);
    };

    const appendBookingAction = (node) => {
      appendContactActions(node, ["book"]);
    };

    const renderCard = (card, index, collection) => {
      const node = el("article", "bareConciergeCard");
      if (card.type === "design") {
        node.classList.add("bareConciergeDesignCard");
        const preview = el("button", "bareConciergeDesignPreview");
        preview.type = "button";
        const image = document.createElement("img");
        image.src = card.asset_url;
        image.alt = card.description || "BARE portfolio design";
        preview.append(image);
        preview.addEventListener("click", () => openLightbox(index, collection));
        const details = el("div", "bareConciergeDesignDetails");
        details.append(el("p", "", card.description || "BARE portfolio design"));
        if (!String(card.design_id || "").startsWith("gallery-static-")) {
          const ask = el("button", "bareConciergeAction", "Ask about this design");
          ask.type = "button";
          ask.addEventListener("click", () => askAboutDesign(card.design_id));
          details.append(ask);
        }
        node.append(preview, details);
      } else if (card.type === "service") {
        const price = card.price_cents == null ? "Price varies" : `${card.adjustable_price ? "From " : ""}$${(card.price_cents / 100).toFixed(0)}`;
        node.append(el("strong", "", card.name), el("p", "", `${card.category_name} · ${price}${card.duration_minutes ? ` · ${card.duration_minutes} min` : ""}`));
      } else if (card.type === "staff") {
        node.append(el("strong", "", card.name), el("p", "", card.verified_capabilities?.length ? `Verified capabilities: ${card.verified_capabilities.join(", ")}` : "Offers the selected service."));
      } else if (card.type === "availability") {
        const windows = (card.ranges || []).map((range) => `${new Date(range.start_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })}–${new Date(range.end_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })}`).join(", ");
        node.append(el("strong", "", `Availability · ${card.date_local}`), el("p", "", windows || "No availability windows returned."), el("p", "", "Exact booking must be confirmed on SimplePOS."));
      }
      return node;
    };

    const renderVisualResult = (node, body) => {
      node.className = "bareConciergeMessage ai bareConciergeVisualReply";
      const priceConsultation = body.intent === "design_price";
      const reply = el("p", "bareConciergeReply");
      appendFormattedReply(reply, body.reply);
      node.replaceChildren();
      if (priceConsultation && body.visual?.description) node.append(el("p", "bareConciergeVisualDescription", body.visual.description));
      node.append(reply);
      if (!priceConsultation && body.visual?.description) node.append(el("p", "bareConciergeVisualDescription", body.visual.description));
      if (!priceConsultation && body.visual?.tags?.length) {
        const tags = el("div", "bareConciergeTags");
        body.visual.tags.forEach((tag) => tags.append(el("span", "bareConciergeTag", tag)));
        node.append(tags);
      }
      const designs = (body.cards || []).filter((card) => card.type === "design");
      state.currentDesigns = designs;
      if (designs.length) {
        const rail = el("div", "bareConciergeDesignRail");
        designs.forEach((card, index) => rail.append(renderCard(card, index, designs)));
        node.append(rail);
      } else if (!priceConsultation) {
        const retry = el("button", "bareConciergeAction", "Try another image");
        retry.type = "button";
        retry.addEventListener("click", () => attachmentInput.click());
        node.append(retry);
      }
      if (body.follow_up_question) node.append(el("p", "bareConciergeFollowUp", body.follow_up_question));
      messages.scrollTop = messages.scrollHeight;
    };

    const renderStandardResponse = (body) => {
      const node = addMessage(body.reply || "I’m ready to help.", "ai");
      if (Array.isArray(body.reply_items) && body.reply_items.length) {
        const list = document.createElement("ul");
        list.className = "bareConciergeReplyItems";
        body.reply_items.slice(0, 12).forEach((item) => {
          const entry = el("li", "");
          appendFormattedReply(entry, item);
          list.append(entry);
        });
        node.append(list);
      }
      const cards = body.cards || [];
      cards.forEach((card, index) => node.append(renderCard(card, index, cards)));
      if (body.follow_up_question) node.append(el("p", "bareConciergeFollowUp", body.follow_up_question));
      appendContactActions(node, body.next_actions || []);
      if ((body.next_actions || []).includes("find_nail_style")) {
        const action = el("a", "bareConciergeAction", "Add an inspiration photo");
        action.href = "#concierge";
        action.addEventListener("click", () => attachmentInput.click());
        node.append(action);
      }
    };

    const sendTextMessage = async (message, selectedDesignId = null) => {
      const clean = message.trim();
      if (!clean || state.busy) return;
      const recentTurns = recentTurnsForRequest();
      state.busy = true;
      closeProfile();
      hideStarter();
      updateSubmitState();
      addMessage(clean, "user");
      recordTurn("user", clean);
      clearComposer();
      const stopLoading = startLoading(clean);
      try {
        await prepareVisitor();
        const responsePromise = request("/api/concierge/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: clean, selected_design_id: selectedDesignId, recent_turns: recentTurns, request_id: newRequestId(), ...browserContext() }),
        });
        const [body] = await Promise.all([responsePromise, wait(650)]);
        renderStandardResponse(body);
        recordTurn("assistant", body.reply || "I’m ready to help.");
        setStatus("");
      } catch (error) {
        const node = addMessage(errorText(error, false, clean), "ai");
        recordTurn("assistant", errorText(error, false, clean));
        if (error.status === 503 || error.status === 0) appendBookingAction(node);
        setStatus("");
      } finally {
        stopLoading();
        state.busy = false;
        updateSubmitState();
        input.focus();
      }
    };

    const sendImageMessage = async (file, message) => {
      if (!file || state.busy) return;
      const recentTurns = recentTurnsForRequest();
      state.busy = true;
      closeProfile();
      hideStarter();
      updateSubmitState();
      const previewUrl = state.attachedPreviewUrl;
      if (previewUrl) state.ownedPreviewUrls.push(previewUrl);
      clearAttachment({ revoke: false });
      const userBubble = el("div", "bareConciergeMessage user bareConciergeImageMessage");
      const image = document.createElement("img");
      image.src = previewUrl;
      image.alt = "Your uploaded inspiration image";
      userBubble.append(image);
      if (message.trim()) userBubble.append(el("p", "", message.trim()));
      messages.append(userBubble);
      recordTurn("user", message.trim() || "I shared an inspiration image.", "image");
      const stopLoading = startLoading(message || "I shared an inspiration image.", true);
      messages.scrollTop = messages.scrollHeight;
      const form = new FormData();
      form.append("image", file);
      if (message.trim()) form.append("message", message.trim());
      form.append("recent_turns", JSON.stringify(recentTurns));
      form.append("request_id", newRequestId());
      Object.entries(browserContext()).forEach(([key, value]) => form.append(key, value));
      try {
        await prepareVisitor();
        const responsePromise = request("/api/concierge/image-messages", { method: "POST", body: form });
        const [body] = await Promise.all([responsePromise, wait(800)]);
        stopLoading();
        renderVisualResult(addMessage("", "ai"), body);
        recordTurn("assistant", [body.reply, body.visual?.description, body.follow_up_question].filter(Boolean).join(" "));
        setStatus("");
      } catch (error) {
        stopLoading();
        const messageText = errorText(error, true, message);
        const progress = addMessage(messageText, "ai");
        recordTurn("assistant", messageText);
        const retry = el("button", "bareConciergeAction", "Try this image again");
        retry.type = "button";
        retry.addEventListener("click", () => sendImageMessage(file, message));
        progress.append(retry);
        setStatus("");
      } finally {
        stopLoading();
        state.busy = false;
        updateSubmitState();
        input.focus();
      }
    };

    function updateLightbox() {
      const design = state.currentDesigns[state.lightboxIndex];
      if (!design) return;
      lightboxImage.src = design.asset_url;
      lightboxImage.alt = design.description || "BARE portfolio design";
      lightboxDescription.textContent = design.description || "BARE portfolio design";
      lightboxTags.replaceChildren();
      (design.highlights || []).forEach((tag) => lightboxTags.append(el("span", "bareConciergeTag", tag)));
      lightboxPrevious.disabled = state.lightboxIndex <= 0;
      lightboxNext.disabled = state.lightboxIndex >= state.currentDesigns.length - 1;
    }

    function openLightbox(index, collection = state.currentDesigns) {
      state.currentDesigns = collection;
      state.lightboxIndex = index;
      updateLightbox();
      if (typeof lightbox.showModal === "function") lightbox.showModal();
      else lightbox.setAttribute("open", "");
    }

    const closeLightbox = () => {
      state.lightboxIndex = null;
      if (typeof lightbox.close === "function" && lightbox.open) lightbox.close();
      else lightbox.removeAttribute("open");
    };

    const askAboutDesign = (designId) => {
      closeLightbox();
      const lastUser = [...state.history].reverse().find((turn) => turn.role === "user");
      sendTextMessage(isVietnamese(lastUser?.text || "") ? "Tư vấn giúp tôi về mẫu này." : "Tell me about this design.", designId);
    };

    const openConcierge = () => {
      dialog.hidden = false;
      launcher.setAttribute("aria-expanded", "true");
      hydrateHistory();
      if (!messages.children.length) addMessage("Hi — I can help you explore BARE services, nail styles, staff availability, and the booking page.", "ai");
      messages.append(starter);
      renderStarterVisibility();
      refreshHealth();
      prepareVisitor();
      input.focus();
    };

    const closeConcierge = () => {
      if (!profileOverlay.hidden) dismissProfile();
      dialog.hidden = true;
      launcher.setAttribute("aria-expanded", "false");
    };

    [
      ["Find a style", () => sendTextMessage("I'm not sure which nail style would suit me. Show me a few BARE designs and ask one question to narrow it down.")],
      ["Choose a service", () => sendTextMessage("I'm new to nail services. Help me choose the right service by asking the most important question first.")],
      ["Check availability", () => sendTextMessage("I'd like to check availability. Help me choose a service first, then tell me what availability information you need.")],
    ].forEach(([label, action]) => {
      const button = el("button", "", label);
      button.type = "button";
      button.addEventListener("click", action);
      starter.append(button);
    });

    launcher.addEventListener("click", () => dialog.hidden ? openConcierge() : closeConcierge());
    close.addEventListener("click", closeConcierge);
    clear.addEventListener("click", clearConversation);
    attach.addEventListener("click", () => attachmentInput.click());
    attachmentInput.addEventListener("change", () => attachImage(attachmentInput.files?.[0]));
    input.addEventListener("input", () => {
      resizeComposer();
      updateSubmitState();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing && !state.busy) {
        event.preventDefault();
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else submit.click();
      }
    });
    input.addEventListener("paste", (event) => {
      const file = [...(event.clipboardData?.items || [])].find((item) => item.kind === "file" && allowedTypes.has(item.type))?.getAsFile();
      if (file) {
        event.preventDefault();
        attachImage(file);
      }
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (state.busy) return;
      const message = input.value.trim();
      const file = state.attachedFile;
      if (!file && !message) return;
      // Capture then clear exactly once. This avoids sending the same caption on
      // the next turn after an image upload.
      clearComposer();
      if (file) sendImageMessage(file, message);
      else sendTextMessage(message);
    });
    lightboxClose.addEventListener("click", closeLightbox);
    lightboxPrevious.addEventListener("click", () => { if (state.lightboxIndex > 0) { state.lightboxIndex -= 1; updateLightbox(); } });
    lightboxNext.addEventListener("click", () => { if (state.lightboxIndex < state.currentDesigns.length - 1) { state.lightboxIndex += 1; updateLightbox(); } });
    askAboutDesignButton.addEventListener("click", () => { const design = state.currentDesigns[state.lightboxIndex]; if (design) askAboutDesign(design.design_id); });
    lightbox.addEventListener("click", (event) => { if (event.target === lightbox) closeLightbox(); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !dialog.hidden) closeConcierge(); });
    window.addEventListener("beforeunload", () => state.ownedPreviewUrls.forEach((url) => URL.revokeObjectURL(url)));
    resizeComposer();
    updateSubmitState();
    if (window.location.hash === "#concierge") openConcierge();
    window.addEventListener("hashchange", () => { if (window.location.hash === "#concierge") openConcierge(); });
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
