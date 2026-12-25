(() => {
  // "Try a shade": repaints the nails in our photo. The Red <img> stays underneath, so dropping the canvas is always safe.
  const hero = document.querySelector('body[data-lux="home"] .lux-hero');
  const row = hero?.querySelector(".shade-row");
  const photo = hero?.querySelector(".shade-photo img");
  if (!row || !photo) return;

  const inputs = [...row.querySelectorAll("input")];
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const WIDTH = 1080, HEIGHT = 1440;
  const DURATION = 900;
  const EDGE = 0.08; // softness of the wet brush edge, in paint time
  // Times after the page starts loading, in ms: the tour is over by 4.5s, or does not run at all.
  const TOUR_LATEST_START = 2000;
  const TOUR_LAST_STROKE = 3450;

  // The paint colour of each shade is the swatch colour in the markup.
  const colorOf = (input) => {
    const hex = input.closest("label").style.getPropertyValue("--swatch").trim().slice(1);
    return [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  };
  // Dark polish follows the photo's shading closely; pale polish stays flatter.
  const powerOf = ([r, g, b]) => 1.25 - 0.75 * ((0.299 * r + 0.587 * g + 0.114 * b) / 255);

  const webglPainter = (base, map) => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < HEIGHT) return null;

    const fragment = `
      #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
      #else
      precision mediump float;
      #endif
      uniform sampler2D uBase, uMap, uFrom;
      uniform vec2 uSize;
      uniform vec3 uColor;
      uniform float uPower, uProgress;
      void main() {
        vec2 uv = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize;
        vec3 base = texture2D(uBase, uv).rgb;
        vec3 map = texture2D(uMap, uv).rgb; // r: nail, g: when the brush arrives, b: shine
        float s = min(base.g * 255.0 / 160.0, 1.45);
        // A half-covered edge pixel holds the skin or table beside the nail, so it takes its shading from just inside.
        if (map.r > 0.0 && map.r < 0.995) {
          float sum = 0.0, count = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 near = uv + vec2(float(x), float(y)) * vec2(${3 / WIDTH}, ${3 / HEIGHT});
            float inside = step(0.995, texture2D(uMap, near).r);
            sum += texture2D(uBase, near).g * inside;
            count += inside;
          }
          s = count > 0.0 ? min(sum / count * 255.0 / 160.0, 1.0) : 0.7;
        }
        vec3 paint = min(uColor * pow(s, uPower) + max(s - 1.0, 0.0) * 22.0 / 255.0, 1.0);
        paint = mix(paint, vec3(250.0, 248.0, 247.0) / 255.0, pow(map.b, 1.15));
        vec3 target = mix(base, paint, map.r);
        vec3 from = texture2D(uFrom, vec2(uv.x, 1.0 - uv.y)).rgb;
        float brush = uProgress * ${1 + 2 * EDGE} - ${EDGE};
        gl_FragColor = vec4(mix(from, target, smoothstep(map.g - ${EDGE}, map.g + ${EDGE}, brush)), 1.0);
      }`;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vertex = compile(gl.VERTEX_SHADER, "attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }");
    const pixel = compile(gl.FRAGMENT_SHADER, fragment);
    if (!vertex || !pixel) return null;
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, pixel);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uniform = Object.fromEntries(["uBase", "uMap", "uFrom", "uSize", "uColor", "uPower", "uProgress"].map((name) => [name, gl.getUniformLocation(program, name)]));

    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const texture = (unit, source) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
      if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    };
    texture(0, base);
    texture(1, map);
    texture(2); // the picture a new colour paints over; stays bound on unit 2
    gl.uniform1i(uniform.uBase, 0);
    gl.uniform1i(uniform.uMap, 1);
    gl.uniform1i(uniform.uFrom, 2);

    const draw = (color, progress) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniform.uSize, canvas.width, canvas.height);
      gl.uniform3f(uniform.uColor, color[0] / 255, color[1] / 255, color[2] / 255);
      gl.uniform1f(uniform.uPower, powerOf(color));
      gl.uniform1f(uniform.uProgress, progress);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    // Copy right after drawing, while the drawing buffer is still there.
    const freeze = (color, progress) => {
      draw(color, progress);
      gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, canvas.width, canvas.height, 0);
    };
    const resize = (width) => {
      const next = Math.min(WIDTH, Math.max(1, Math.round(width)));
      if (next === canvas.width) return false;
      canvas.width = next;
      canvas.height = Math.round((next * HEIGHT) / WIDTH);
      return true;
    };
    return { canvas, draw, freeze, resize };
  };

  const canvasPainter = (base, map) => {
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(map, 0, 0);
    const mapData = context.getImageData(0, 0, WIDTH, HEIGHT).data;
    context.drawImage(base, 0, 0);
    const picture = context.getImageData(0, 0, WIDTH, HEIGHT);
    const data = picture.data;

    // Only nail pixels ever change.
    const list = [];
    let left = WIDTH, top = HEIGHT, right = 0, bottom = 0;
    for (let i = 0; i < WIDTH * HEIGHT; i += 1) {
      if (!mapData[i * 4]) continue;
      list.push(i);
      const x = i % WIDTH, y = (i / WIDTH) | 0;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const original = new Uint8ClampedArray(data);
    // Shading per nail pixel. A half-covered edge pixel takes it from just inside, like the shader.
    const shading = Float32Array.from(list, (i) => {
      if (mapData[i * 4] >= 254) return Math.min(original[i * 4 + 1] / 160, 1.45);
      let sum = 0, count = 0;
      for (let y = -3; y <= 3; y += 3) for (let x = -3; x <= 3; x += 3) {
        const near = (i + y * WIDTH + x) * 4;
        if (mapData[near] >= 254) { sum += original[near + 1]; count += 1; }
      }
      return count ? Math.min(sum / count / 160, 1) : 0.7;
    });
    const from = new Uint8ClampedArray(list.length * 3);
    const shown = new Uint8ClampedArray(list.length * 3);
    const smooth = (a, b, value) => {
      const t = Math.min(1, Math.max(0, (value - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const draw = (color, progress) => {
      const power = powerOf(color), brush = progress * (1 + 2 * EDGE) - EDGE;
      for (let n = 0; n < list.length; n += 1) {
        const at = list[n] * 4;
        const alpha = mapData[at] / 255, time = mapData[at + 1] / 255, shine = Math.pow(mapData[at + 2] / 255, 1.15);
        const s = shading[n];
        const shade = Math.pow(s, power), sheen = Math.max(0, s - 1) * 22;
        const wet = smooth(time - EDGE, time + EDGE, brush);
        for (let c = 0; c < 3; c += 1) {
          const paint = Math.min(255, color[c] * shade + sheen) * (1 - shine) + (c === 0 ? 250 : c === 1 ? 248 : 247) * shine;
          const target = original[at + c] * (1 - alpha) + paint * alpha;
          shown[n * 3 + c] = from[n * 3 + c] + (target - from[n * 3 + c]) * wet;
          data[at + c] = shown[n * 3 + c];
        }
      }
      context.putImageData(picture, 0, 0, left, top, right - left + 1, bottom - top + 1);
    };
    const freeze = () => from.set(shown);
    return { canvas, draw, freeze, resize: () => false };
  };

  let painter = null;
  let color = colorOf(inputs[0]);
  let progress = 1;
  let frame = 0;
  let started = 0;
  let timers = [];

  const stopTour = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const giveUp = () => {
    stopTour();
    cancelAnimationFrame(frame);
    painter?.canvas.remove();
    painter = null;
    row.hidden = true;
    hero.dataset.shade = inputs[0].value;
  };
  const tick = (time) => {
    started ||= time;
    progress = Math.min(1, (time - started) / DURATION);
    painter.draw(color, progress);
    frame = progress < 1 ? requestAnimationFrame(tick) : 0;
  };
  const sizeCanvas = () => {
    const box = photo.getBoundingClientRect();
    // Width of the photo as object-fit: cover lays it out, in device pixels.
    return painter.resize(Math.max(box.width, (box.height * WIDTH) / HEIGHT) * Math.min(window.devicePixelRatio || 1, 2));
  };

  // A new colour starts from whatever is on screen, even half-way through a stroke.
  const choose = (input) => {
    input.checked = true;
    hero.dataset.shade = input.value;
    if (!painter) return;
    cancelAnimationFrame(frame);
    sizeCanvas();
    painter.freeze(color, progress);
    color = colorOf(input);
    progress = motion.matches ? 1 : 0;
    started = 0;
    painter.draw(color, progress);
    if (!painter.canvas.isConnected) {
      painter.canvas.setAttribute("aria-hidden", "true");
      photo.after(painter.canvas);
    }
    if (progress < 1) frame = requestAnimationFrame(tick);
  };

  row.addEventListener("change", (event) => {
    stopTour();
    choose(event.target);
  });
  for (const type of ["pointerdown", "keydown"]) document.addEventListener(type, stopTour, { capture: true, passive: true });
  motion.addEventListener("change", () => { if (motion.matches) stopTour(); });

  const loadImage = (src) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

  Promise.all([loadImage("assets/images/home-lux/shade-base.webp"), loadImage("assets/images/home-lux/shade-map.png")])
    .then(([base, map]) => {
      painter = webglPainter(base, map) || canvasPainter(base, map);
      if (!painter) { giveUp(); return; }
      painter.canvas.addEventListener("webglcontextlost", giveUp);
      sizeCanvas();
      // Lay down the Red we start from, without showing the canvas yet.
      painter.draw(color, 1);
      painter.freeze(color, 1);
      new ResizeObserver(() => {
        if (painter && sizeCanvas() && painter.canvas.isConnected) painter.draw(color, progress);
      }).observe(photo);
      row.classList.add("is-ready");

      const ready = performance.now();
      if (motion.matches || window.scrollY > hero.offsetHeight / 2 || ready > TOUR_LATEST_START) return;
      // A short tour of three shades that ends back on Red.
      const first = ready + 150;
      const step = Math.min(1200, (TOUR_LAST_STROKE - first) / 2);
      timers = ["blush", "navy", "red"].map((value, at) =>
        setTimeout(() => choose(inputs.find((input) => input.value === value)), first + at * step - ready));
    })
    .catch(giveUp);
})();
