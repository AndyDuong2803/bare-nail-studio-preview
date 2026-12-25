(() => {
  const images = [...document.querySelectorAll('.gallery_galleryImage__vAhKW')];
  if (!images.length) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const dialog = document.createElement('dialog');
  dialog.className = 'galleryPreview';
  dialog.setAttribute('aria-label', 'Image preview');
  dialog.innerHTML = '<button type="button" aria-label="Close image preview">×</button><img alt="">';
  const preview = dialog.querySelector('img');
  let current = 0;
  let opener = null;
  let busy = false;

  // Largest file the tile offers: the explicit original, else the widest srcset entry.
  const fullSource = (image) => image.dataset.previewSrc
    || image.srcset.split(',').map((item) => item.trim().split(/\s+/)[0]).filter(Boolean).pop()
    || image.src;

  const fit = () => {
    const image = images[current];
    const ratio = (image.naturalWidth || image.width || 1) / (image.naturalHeight || image.height || 1);
    const wide = window.innerWidth > 700;
    const width = Math.min(window.innerWidth - (wide ? 160 : 24), (window.innerHeight - (wide ? 80 : 144)) * ratio);
    preview.style.width = `${Math.round(width)}px`;
    preview.style.height = `${Math.round(width / ratio)}px`;
  };

  // Show the already-decoded thumbnail first, then swap in the full file when it arrives.
  const show = (index) => {
    current = (index + images.length) % images.length;
    const image = images[current];
    const full = fullSource(image);
    preview.alt = image.alt;
    preview.src = image.currentSrc || full;
    fit();
    const loader = new Image();
    const wanted = current;
    loader.onload = () => { if (wanted === current) preview.src = full; };
    loader.src = full;
  };

  const step = (direction) => {
    show(current + direction);
    if (!reduced.matches) {
      preview.animate([{ opacity: 0, transform: `translateX(${direction * 32}px)` }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    }
  };

  const canZoom = () => typeof document.startViewTransition === 'function' && !reduced.matches;

  const transition = (before, update) => {
    busy = true;
    document.documentElement.classList.add('lux-zooming');
    before.style.viewTransitionName = 'lux-photo';
    const done = () => {
      busy = false;
      document.documentElement.classList.remove('lux-zooming');
      preview.style.viewTransitionName = '';
      images.forEach((image) => { image.style.viewTransitionName = ''; });
    };
    document.startViewTransition(update).finished.then(done, done);
  };

  const open = (index, trigger) => {
    if (busy || dialog.open) return;
    opener = trigger;
    const zoom = canZoom();
    dialog.classList.toggle('is-fading', !zoom);
    if (!zoom) { dialog.showModal(); show(index); return; }
    transition(images[index], async () => {
      images[index].style.viewTransitionName = '';
      dialog.showModal();
      show(index);
      await preview.decode().catch(() => {});
      preview.style.viewTransitionName = 'lux-photo';
    });
  };

  const restoreFocus = () => opener?.focus({ preventScroll: true });

  const close = () => {
    if (busy || !dialog.open) return;
    if (!canZoom()) { dialog.close(); restoreFocus(); return; }
    const image = images[current];
    const box = image.getBoundingClientRect();
    const onScreen = box.width > 0 && box.bottom > 0 && box.top < window.innerHeight;
    transition(preview, () => {
      preview.style.viewTransitionName = '';
      dialog.close();
      if (onScreen) image.style.viewTransitionName = 'lux-photo';
      restoreFocus();
    });
  };

  dialog.querySelector('button').addEventListener('click', close);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });

  let start = null;
  let swiped = false;
  dialog.addEventListener('pointerdown', (event) => {
    swiped = false;
    start = event.pointerType !== 'mouse' && event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
  });
  dialog.addEventListener('pointercancel', () => { start = null; });
  dialog.addEventListener('pointerup', (event) => {
    if (!start || !event.isPrimary) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    swiped = true;
    step(dx < 0 ? 1 : -1);
  });
  dialog.addEventListener('click', (event) => { if (!swiped && event.target === dialog) close(); });
  window.addEventListener('resize', () => { if (dialog.open) fit(); });

  images.forEach((image, index) => {
    const trigger = image.closest('.gallery_imageWrapper__CEmic, .lux-editorial-trigger') || image;
    trigger.tabIndex = 0;
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-label', `Preview ${image.alt || 'gallery image'}`);
    trigger.addEventListener('click', () => open(index, trigger));
    trigger.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(index, trigger); } });
  });
  document.body.append(dialog);
})();
