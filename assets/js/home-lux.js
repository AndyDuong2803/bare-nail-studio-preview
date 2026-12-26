(() => {
  const body = document.body;
  if (body.dataset.lux !== "home") return;

  const hero = body.querySelector(".lux-hero");
  const syncHero = () => body.classList.toggle("lux-past-hero", hero.getBoundingClientRect().bottom <= 0);
  window.addEventListener("scroll", syncHero, { passive: true });
  window.addEventListener("resize", syncHero, { passive: true });
  syncHero();

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!motion.matches && "IntersectionObserver" in window) {
    const reveal = new IntersectionObserver((entries, observer) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.remove("lux-reveal-pending");
        target.classList.add("lux-reveal-visible");
        observer.unobserve(target);
      }
    });
    body.querySelectorAll("[data-lux-reveal]").forEach((image) => {
      if (image.getBoundingClientRect().top < window.innerHeight) return;
      image.classList.add("lux-reveal-pending");
      reveal.observe(image);
    });
  }

  const strip = body.querySelector(".lux-nail-strip");
  const track = strip.querySelector(".lux-strip-track");
  const toggle = strip.querySelector(".lux-strip-toggle");
  let drag = null;
  let touchActive = false;
  let touchResumeTimer = 0;
  let inView = false;
  let frame = 0;
  let lastTime = 0;
  let remainder = 0;
  let loopStart = null;
  let paused = false;

  track.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse") {
      clearTimeout(touchResumeTimer);
      touchActive = true;
      syncPlayback();
      return;
    }
    if (event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, left: track.scrollLeft };
    track.setPointerCapture(event.pointerId);
    track.classList.add("is-dragging");
    syncPlayback();
  });
  track.addEventListener("pointermove", (event) => {
    if (drag?.id === event.pointerId) track.scrollLeft = drag.left + drag.x - event.clientX;
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    track.addEventListener(type, (event) => {
      if (event.pointerType !== "mouse" && touchActive) resumeAfterTouch();
      if (drag?.id === event.pointerId) {
        drag = null;
        track.classList.remove("is-dragging");
      }
      syncPlayback();
    });
  }

  function resumeAfterTouch() {
    clearTimeout(touchResumeTimer);
    touchResumeTimer = window.setTimeout(() => {
      touchResumeTimer = 0;
      touchActive = false;
      syncPlayback();
    }, 420);
  }

  track.addEventListener("scroll", () => {
    if (touchResumeTimer && touchActive) resumeAfterTouch();
  }, { passive: true });

  function tick(time) {
    if (lastTime) {
      remainder += Math.min(32, time - lastTime) * 0.017;
      const pixels = Math.floor(remainder);
      if (pixels) {
        const loopWidth = loopStart.offsetLeft - track.firstElementChild.offsetLeft;
        track.scrollLeft = (track.scrollLeft + pixels) % loopWidth;
        remainder -= pixels;
      }
    }
    lastTime = time;
    frame = requestAnimationFrame(tick);
  }

  function syncPlayback() {
    const hovering = matchMedia("(hover: hover)").matches && strip.matches(":hover");
    const active = loopStart && inView && !paused && !motion.matches && !document.hidden
      && !drag && !touchActive && !hovering && !strip.matches(":focus-within");
    if (active && !frame) frame = requestAnimationFrame(tick);
    if (!active && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
    }
  }

  function syncMotion() {
    if (!motion.matches && !loopStart) {
      const copies = Array.from(track.children, (item) => {
        const copy = item.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        return copy;
      });
      loopStart = copies[0];
      track.append(...copies);
    }
    if (motion.matches && loopStart) {
      const loopWidth = loopStart.offsetLeft - track.firstElementChild.offsetLeft;
      track.scrollLeft %= loopWidth;
      while (loopStart.nextElementSibling) loopStart.nextElementSibling.remove();
      loopStart.remove();
      loopStart = null;
    }
    toggle.hidden = motion.matches;
    syncPlayback();
  }

  if (!("IntersectionObserver" in window)) return;
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncPlayback();
  }).observe(track);

  toggle.addEventListener("click", () => {
    paused = !paused;
    toggle.setAttribute("aria-pressed", String(paused));
    syncPlayback();
  });
  for (const type of ["pointerenter", "pointerleave", "focusin"]) {
    strip.addEventListener(type, syncPlayback);
  }
  strip.addEventListener("focusout", () => requestAnimationFrame(syncPlayback));
  document.addEventListener("visibilitychange", syncPlayback);
  motion.addEventListener("change", syncMotion);
  syncMotion();
})();
(() => {
  // Silk in the wind: a WebGL copy of the hero photo, displaced only where the mask is light.
  // The <img> stays underneath, so switching the canvas off is always safe.
  const hero = document.querySelector('body[data-lux="home"] .lux-hero');
  const photo = hero?.querySelector(".lux-hero-image img");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!photo || motion.matches || !("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;

  const canvas = document.createElement("canvas");
  canvas.className = "lux-hero-silk";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!gl) return;

  const fragment = `
    precision mediump float;
    uniform sampler2D uImage, uMask;
    uniform vec2 uSize;
    uniform vec4 uRect;
    uniform vec3 uPointer;
    uniform float uTime;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
    }
    void main() {
      vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
      vec2 uv = (px - uRect.xy) / uRect.zw;
      float mask = smoothstep(0.06, 0.95, texture2D(uMask, uv).r);
      float aspect = uRect.z / uRect.w;
      vec2 p = vec2(uv.x, uv.y / aspect);
      float n1 = noise(p * 3.0), n2 = noise(p * 7.0 + 17.3);
      float slow = uTime * 6.2831853 / 9.0, fast = uTime * 6.2831853 / 6.2;
      vec2 wave = 0.68 * vec2(sin(slow + n1 * 6.0 + p.y * 7.0), cos(slow + n1 * 5.0 - p.x * 6.0))
                + 0.32 * vec2(sin(fast + n2 * 6.0 - p.x * 13.0 + p.y * 9.0), cos(fast + n2 * 5.0 + p.y * 14.0));
      vec2 away = (px - uPointer.xy) / (uRect.z * 0.11);
      float near = uPointer.z * exp(-dot(away, away));
      // At most ~0.9% of the photo width at rest and ~1.2% next to the pointer.
      vec2 shift = wave * mask * (0.0065 + 0.0022 * near);
      shift.y *= aspect;
      vec3 color = texture2D(uImage, uv + shift).rgb;
      float light = dot(color, vec3(0.299, 0.587, 0.114));
      float band = sin(p.x * 9.0 + p.y * 5.0 - uTime * 6.2831853 / 8.0 + n1 * 4.0);
      float sheen = pow(max(band, 0.0), 10.0) * mask * smoothstep(0.4, 0.75, light) * 0.11;
      color += sheen * vec3(1.0, 0.94, 0.86) * (1.0 - color * 0.55);
      gl_FragColor = vec4(color, 1.0);
    }`;

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  };
  const vertex = compile(gl.VERTEX_SHADER, "attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }");
  const pixel = compile(gl.FRAGMENT_SHADER, fragment);
  if (!vertex || !pixel) return;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, pixel);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniform = Object.fromEntries(["uImage", "uMask", "uSize", "uRect", "uPointer", "uTime"].map((name) => [name, gl.getUniformLocation(program, name)]));
  gl.uniform1i(uniform.uImage, 0);
  gl.uniform1i(uniform.uMask, 1);

  const textures = [gl.createTexture(), gl.createTexture()];
  const upload = (unit, source) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  };
  const loadImage = (src) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

  let ready = false, inView = false, stopped = false, frame = 0, loading = 0;
  let previous = 0, drawn = 0, elapsed = 0, slowFrames = 0, warmup = 30;
  const pointer = { x: 0, y: 0, strength: 0, target: 0 };

  const layout = () => {
    const width = hero.clientWidth, height = hero.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniform.uSize, canvas.width, canvas.height);
    if (!photo.naturalWidth) return;
    // Same maths as object-fit: cover with the image's own object-position.
    const scale = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
    const w = photo.naturalWidth * scale, h = photo.naturalHeight * scale;
    const [x, y] = getComputedStyle(photo).objectPosition.split(" ").map((value) => parseFloat(value) / 100);
    gl.uniform4f(uniform.uRect, (width - w) * x * ratio, (height - h) * y * ratio, w * ratio, h * ratio);
  };

  const draw = () => {
    gl.uniform1f(uniform.uTime, elapsed);
    gl.uniform3f(uniform.uPointer, pointer.x * canvas.width, pointer.y * canvas.height, pointer.strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const pause = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
  };

  const stop = () => {
    stopped = true;
    pause();
    canvas.remove();
  };

  const tick = (time) => {
    frame = requestAnimationFrame(tick);
    if (previous) {
      const gap = time - previous;
      if (warmup) warmup -= 1;
      else slowFrames = Math.max(0, slowFrames + (gap > 50 ? 2 : -1));
      // Roughly two seconds of sustained sub-20fps rendering: give up and keep the photo.
      if (slowFrames > 60) { stop(); return; }
      elapsed += Math.min(gap, 100) / 1000;
    }
    previous = time;
    if (time - drawn < 1000 / 30 - 3) return;
    drawn = time;
    pointer.strength += (pointer.target - pointer.strength) * 0.12;
    pointer.target *= 0.95;
    draw();
  };

  const sync = () => {
    const run = ready && !stopped && inView && !document.hidden;
    if (run && !frame) frame = requestAnimationFrame(tick);
    if (!run) pause();
  };

  const load = async () => {
    const ticket = ++loading;
    ready = false;
    pause();
    canvas.classList.remove("is-live");
    try {
      await photo.decode();
      const variant = photo.currentSrc.includes("hero-tall") ? "assets/images/home-lux/hero-silk-mask-tall.webp" : "assets/images/home-lux/hero-silk-mask-wide.webp";
      const mask = await loadImage(variant);
      if (ticket !== loading || stopped) return;
      if (Math.max(photo.naturalWidth, photo.naturalHeight) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) { stop(); return; }
      upload(0, photo);
      upload(1, mask);
      layout();
      draw();
      if (gl.getError() !== gl.NO_ERROR) { stop(); return; }
      ready = true;
      requestAnimationFrame(() => canvas.classList.add("is-live"));
      sync();
    } catch {
      if (ticket === loading) stop();
    }
  };

  hero.querySelector(".lux-hero-image").after(canvas);
  new ResizeObserver(() => { if (ready) { layout(); draw(); } }).observe(hero);
  new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); }).observe(hero);
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", () => { if (motion.matches) stop(); });
  canvas.addEventListener("webglcontextlost", stop);
  hero.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    const box = hero.getBoundingClientRect();
    pointer.x = (event.clientX - box.left) / box.width;
    pointer.y = (event.clientY - box.top) / box.height;
    pointer.target = 1;
  }, { passive: true });
  photo.addEventListener("load", () => { if (!stopped) load(); });
  if (photo.complete) load();
})();
