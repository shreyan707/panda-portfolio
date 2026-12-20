// 1. SOUND ENGINE
const AudioFX = (() => {
  let ctx = null, enabled = true, lastTick = 0;
  function ensure() {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function unlock() { ensure(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); }
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  function blip(type, f0, f1, dur, g0, stop, attack) {
    const c = ensure(); if (!c || c.state !== 'running') return;
    const t = c.currentTime, osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    if (attack) { g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(g0, t + 0.012); }
    else g.gain.setValueAtTime(g0, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + stop - 0.02);
    osc.connect(g); g.connect(c.destination); osc.start(t); osc.stop(t + stop);
  }
  return {
    isEnabled: () => enabled,
    setEnabled(v) {
      enabled = !!v;
      const label = enabled ? '♪' : '♪̸';
      document.getElementById('nav-sound-btn').textContent = label;
      document.getElementById('footer-sound-btn').textContent = label;
    },
    tick(pitch = 1) {
      if (!enabled) return;
      const now = performance.now(); if (now - lastTick < 55) return; lastTick = now;
      blip('sine', 340 * Math.max(0.75, Math.min(1.6, pitch)), 110, 0.025, 0.018, 0.035, false);
    },
    tone(open = true) { if (enabled) blip('sine', open ? 400 : 320, open ? 540 : 210, 0.085, 0.04, 0.22, true); },
    click() { if (enabled) blip('triangle', 860, 240, 0.03, 0.036, 0.04, false); }
  };
})();

// 2. DATA (js/data.js, generated from content/site.json)
const { site: config, projects } = window.PORTFOLIO;

// 3. STATE
const ALL = '✦';
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
let activeCategory = ALL;
let activeView = 'canvas';
let filtered = [];
let modalProjectIdx = 0, modalImageIdx = 0, cardsRevealed = false;

function getFiltered() {
  if (activeCategory === ALL || activeCategory.toLowerCase() === 'all') return [...projects];
  return projects.filter(p => p.category.toLowerCase() === activeCategory.toLowerCase());
}
function fallbackSvg(project) {
  const title = String(project.title || 'WORK').replace(/[<>&'"]/g, '');
  const cat = String(project.category || 'SPATIAL').toUpperCase().replace(/[<>&'"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="960" viewBox="0 0 800 960"><rect width="800" height="960" fill="#141416"/><text x="50%" y="48%" dominant-baseline="middle" text-anchor="middle" fill="rgba(255,255,255,0.7)" font-family="monospace" font-size="22" letter-spacing="6">${cat}</text><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="rgba(255,255,255,0.4)" font-family="sans-serif" font-size="16">${title}</text></svg>`;
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}
function metaLine(p) { return `${p.title} — ${p.category}${p.year ? ` (${p.year})` : ''}`; }
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('translate-y-12', 'opacity-0');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('translate-y-12', 'opacity-0'), 2200);
}

function applyChromeConfig() {
  const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v ?? ''; };
  document.title = `${config.brand} · ◈`;
  const root = document.documentElement.style;
  root.setProperty('--glass-blur', `${config.glassBlur || 18}px`);
  root.setProperty('--glass-opacity', String(config.glassOpacity || 0.78));
  root.setProperty('--motion-blur', `${config.motionBlur ?? 7}px`);
  root.setProperty('--cursor-opacity', String(config.cursorOpacity ?? 0.42));
  setText('curtain-brand', config.brand || ''); setText('curtain-subtitle', config.discipline || '◈');
  setText('nav-brand-mark', config.mark || '◈'); setText('nav-brand-title', config.brand || '');
  setText('nav-discipline', config.discipline || ''); setText('about-heading', config.aboutHeading);
  setText('about-bio', config.aboutBio); setText('about-location', config.location);
  setText('contact-email', config.email); setText('contact-location', config.location);
  setText('footer-copyright', config.copyright);

  const pillWrap = document.getElementById('category-pills');
  pillWrap.innerHTML = '';
  config.categories.forEach(cat => {
    const active = cat.toLowerCase() === activeCategory.toLowerCase();
    const btn = document.createElement('button');
    btn.type = 'button'; btn.textContent = cat;
    btn.className = active
      ? 'px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] bg-white text-[#FF6347] whitespace-nowrap shrink-0'
      : 'px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/90 hover:text-white border border-transparent hover:border-white/35 whitespace-nowrap shrink-0';
    btn.addEventListener('click', () => {
      AudioFX.click(); activeCategory = cat; filtered = getFiltered(); applyChromeConfig(); refreshView();
    });
    pillWrap.appendChild(btn);
  });
}

// 4. CANVAS
const canvasEl = document.getElementById('canvas-view');
const canvasLayer = document.getElementById('canvas-layer');
const readoutEl = document.getElementById('active-readout');
const coordsEl = document.getElementById('coords-readout');
const zoomResetBtn = document.getElementById('zoom-reset-btn');
const TILE_W = 280, TILE_H = 340, STRIDE_X = 330, STRIDE_Y = 398;
const tiles = new Map();
let panX = 64, panY = 104, zoom = 0.72, velX = 0, velY = 0;
let isDragging = false, movedDuringDrag = false, lastX = 0, lastY = 0, startX = 0, startY = 0, rafId = null;

// Steps through projects along each row and offsets every row, so repeats land far apart.
function projectAt(c, r, n) { return (((c + r * Math.max(1, Math.round(n * 0.382))) % n) + n) % n; }
function stopInertia() { if (rafId) { cancelAnimationFrame(rafId); rafId = null; } }

function setZoom(next) {
  const clamped = Math.max(0.35, Math.min(1.8, Number(next.toFixed(2))));
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  const wx = (cx - panX) / zoom, wy = (cy - panY) / zoom;
  zoom = clamped; panX = cx - wx * zoom; panY = cy - wy * zoom;
  zoomResetBtn.textContent = `${Math.round(zoom * 100)}%`;
  updateCanvas(false);
}

function renderCanvas(animateEntrance = false) {
  tiles.forEach(el => el.remove()); tiles.clear(); canvasLayer.innerHTML = '';
  if (!filtered.length) {
    canvasLayer.innerHTML = '<div class="fixed inset-0 flex items-center justify-center font-mono text-xs uppercase tracking-[0.2em]">0 works found</div>';
    return;
  }
  updateCanvas(animateEntrance);
}

function updateCanvas(animateEntrance = false) {
  if (!filtered.length) return;
  const vw = window.innerWidth, vh = window.innerHeight;
  const globeRadius = Math.max(260, Math.min(vw, vh) * 0.43) * 3.6;
  const centerX = vw * 0.5, centerY = vh * 0.52;

  canvasLayer.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
  canvasEl.style.backgroundPosition = `${panX * 0.18}px ${panY * 0.18}px, ${-panX * 0.14}px ${panY * 0.12}px, ${panX * 0.08}px ${-panY * 0.16}px`;
  coordsEl.textContent = `X:${String(Math.round(-panX)).padStart(4, '0')} Y:${String(Math.round(-panY)).padStart(4, '0')}`;

  const minCol = Math.floor((-panX / zoom - STRIDE_X) / STRIDE_X);
  const maxCol = Math.ceil(((vw - panX) / zoom + STRIDE_X) / STRIDE_X);
  const minRow = Math.floor((-panY / zoom - STRIDE_Y) / STRIDE_Y);
  const maxRow = Math.ceil(((vh - panY) / zoom + STRIDE_Y) / STRIDE_Y);
  const seen = new Set();
  let stagger = 0;

  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      const key = `${c},${r}`;
      seen.add(key);
      const projIdx = projectAt(c, r, filtered.length);
      const project = filtered[projIdx];
      const idxLabel = String(projIdx + 1).padStart(2, '0');
      const baseX = c * STRIDE_X;
      const baseY = r * STRIDE_Y + (Math.abs(c) % 2 === 1 ? 32 : 0);

      let card = tiles.get(key);
      if (!card) {
        const fb = fallbackSvg(project), imgCount = project.media.length;
        card = document.createElement('article');
        card.className = 'group project-3d-card globe-tile absolute bg-paper dark:bg-obsidian border border-black/15 dark:border-white/15 overflow-hidden cursor-pointer';
        if (animateEntrance && !cardsRevealed) {
          card.classList.add('spatial-card-enter');
          card.style.animationDelay = `${Math.min(stagger * 35, 450)}ms`;
          stagger++;
        }
        card.style.width = `${TILE_W}px`; card.style.height = `${TILE_H}px`;
        card.innerHTML = `
          <img src="${esc(project.media[0].thumb)}" alt="${esc(project.title)}" draggable="false" onerror="this.onerror=null;this.src='${fb}';" class="project-3d-img w-full h-full object-cover pointer-events-none" />
          <span class="absolute top-2.5 left-2.5 px-2 py-0.5 bg-neutral-950/85 text-white font-mono text-[9px] tracking-[0.14em]">${idxLabel}</span>
          <span class="absolute top-2.5 right-2.5 px-2 py-0.5 bg-neutral-950/85 text-white font-mono text-[9px]">${imgCount} IMG</span>
          <div class="absolute inset-x-0 bottom-0 p-3 bg-neutral-950/90 border-t border-white/15 translate-y-full group-hover:translate-y-0 transition-transform duration-200">
            <p class="font-mono text-[9px] uppercase tracking-[0.18em] text-neutral-400">${esc(project.category)}${project.year ? ' · ' + esc(project.year) : ''}</p>
            <h3 class="text-white text-xs font-medium truncate mt-0.5">${esc(project.title)}</h3>
          </div>`;
        const imgEl = card.querySelector('.project-3d-img');
        card.addEventListener('mousemove', e => {
          if (isDragging) return;
          const rect = card.getBoundingClientRect();
          imgEl.style.setProperty('--tilt-y', `${((((e.clientX - rect.left) / rect.width) - 0.5) * 18).toFixed(2)}deg`);
          imgEl.style.setProperty('--tilt-x', `${(-(((e.clientY - rect.top) / rect.height) - 0.5) * 18).toFixed(2)}deg`);
        });
        card.addEventListener('mouseleave', () => { imgEl.style.setProperty('--tilt-x', '0deg'); imgEl.style.setProperty('--tilt-y', '0deg'); });
        card.addEventListener('mouseenter', () => {
          if (!isDragging) { AudioFX.tick(1.15); readoutEl.textContent = `${idxLabel} / ${metaLine(project)}`; }
        });
        card.addEventListener('click', () => { if (!movedDuringDrag) openDetail(projIdx); });
        canvasLayer.appendChild(card);
        tiles.set(key, card);
      }

      const screenX = (baseX + TILE_W * 0.5) * zoom + panX;
      const screenY = (baseY + TILE_H * 0.5) * zoom + panY;
      const dx = (screenX - centerX) / globeRadius, dy = (screenY - centerY) / globeRadius;
      const r2 = dx * dx + dy * dy;
      {
        const zDepth = Math.sqrt(Math.max(0.04, 1 - Math.min(0.96, r2))) * globeRadius * 0.1;
        const yaw = Math.max(-24, Math.min(24, dx * 22));
        const pitch = Math.max(-20, Math.min(20, -dy * 20));
        const edgeFade = r2 > 0.72 ? Math.max(0, 1 - (r2 - 0.72) / 0.66) : 1;
        card.style.opacity = '1';
        card.style.pointerEvents = 'auto';
        card.style.zIndex = String(Math.round(zDepth));
        card.style.setProperty('--glint-x', `${Math.max(10, Math.min(90, 50 - dx * 32))}%`);
        card.style.setProperty('--glint-y', `${Math.max(10, Math.min(90, 50 - dy * 32))}%`);
        card.style.setProperty('--shade', Math.min(0.55, r2 * 0.45).toFixed(2));
        card.style.transform = `translate3d(${baseX}px, ${baseY}px, ${zDepth.toFixed(1)}px) rotateY(${yaw.toFixed(1)}deg) rotateX(${pitch.toFixed(1)}deg)`;
      }
    }
  }
  tiles.forEach((el, key) => { if (!seen.has(key)) { el.remove(); tiles.delete(key); } });
  if (animateEntrance && stagger > 0) cardsRevealed = true;
}

function runInertia() {
  velX *= 0.92; velY *= 0.92; panX += velX; panY += velY;
  updateCanvas(false);
  if (Math.hypot(velX, velY) > 0.35) rafId = requestAnimationFrame(runInertia);
  else { velX = 0; velY = 0; rafId = null; }
}
function startDrag(x, y) {
  stopInertia(); isDragging = true; movedDuringDrag = false;
  startX = lastX = x; startY = lastY = y; velX = velY = 0;
  canvasEl.classList.add('is-dragging');
}
function moveDrag(x, y) { // silent: no sound while dragging
  if (!isDragging) return;
  const dx = x - lastX, dy = y - lastY;
  lastX = x; lastY = y;
  if (Math.hypot(x - startX, y - startY) > 6) movedDuringDrag = true;
  panX += dx; panY += dy;
  velX = dx * 0.75 + velX * 0.25; velY = dy * 0.75 + velY * 0.25;
  updateCanvas(false);
}
function endDrag() {
  if (!isDragging) return;
  isDragging = false; canvasEl.classList.remove('is-dragging');
  if (Math.hypot(velX, velY) > 0.9) runInertia();
  setTimeout(() => { movedDuringDrag = false; }, 45);
}
canvasEl.addEventListener('mousedown', e => startDrag(e.clientX, e.clientY));
window.addEventListener('mousemove', e => moveDrag(e.clientX, e.clientY));
window.addEventListener('mouseup', endDrag);
canvasEl.addEventListener('touchstart', e => { if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener('touchmove', e => { if (isDragging && e.touches.length === 1) moveDrag(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
window.addEventListener('touchend', endDrag);
canvasEl.addEventListener('wheel', e => {
  if (activeView !== 'canvas') return;
  e.preventDefault(); stopInertia();
  panX -= e.deltaX; panY -= e.deltaY;
  AudioFX.tick(1.05); updateCanvas(false);
}, { passive: false });
document.getElementById('zoom-in-btn').addEventListener('click', () => { AudioFX.click(); setZoom(zoom + 0.15); });
document.getElementById('zoom-out-btn').addEventListener('click', () => { AudioFX.click(); setZoom(zoom - 0.15); });
zoomResetBtn.addEventListener('click', () => { AudioFX.click(); setZoom(1); });

// 5. INDEX VIEW
const indexView = document.getElementById('index-view');
const indexGrid = document.getElementById('index-grid');
const indexEmpty = document.getElementById('index-empty');

function buildIndex() {
  document.getElementById('index-count').textContent = String(filtered.length).padStart(2, '0');
  document.getElementById('index-active-cat').textContent = activeCategory;
  indexGrid.innerHTML = '';
  if (!filtered.length) { indexEmpty.classList.remove('hidden'); return; }
  indexEmpty.classList.add('hidden');

  filtered.forEach((p, idx) => {
    const fb = fallbackSvg(p);
    const normX = ((idx % 4) / 3) * 2 - 1;
    const normY = ((Math.floor(idx / 4) / Math.max(1, Math.ceil(filtered.length / 4) - 1)) * 2 - 1) || 0;
    const zOff = ((1 - Math.min(1, (normX * normX + normY * normY) * 0.5)) * 8).toFixed(1);
    const card = document.createElement('article');
    card.className = 'group globe-tile border border-black/15 dark:border-white/15 bg-paper dark:bg-obsidian overflow-hidden cursor-pointer';
    card.style.transform = `translate3d(0, 0, ${zOff}px) rotateY(${(normX * 6).toFixed(1)}deg) rotateX(${(-normY * 4).toFixed(1)}deg)`;
    card.style.setProperty('--shade', Math.min(0.4, (normX * normX + normY * normY) * 0.2).toFixed(2));
    card.innerHTML = `
      <div class="project-3d-card relative w-full aspect-[4/5] overflow-hidden bg-neutral-200 dark:bg-neutral-900 border-b border-black/15 dark:border-white/15">
        <img src="${esc(p.media[0].thumb)}" alt="${esc(p.title)}" loading="lazy" onerror="this.onerror=null;this.src='${fb}';" class="project-3d-img w-full h-full object-cover" />
        <span class="absolute top-2.5 left-2.5 px-2 py-0.5 bg-neutral-950/80 text-white font-mono text-[9px] tracking-[0.14em]">${String(idx + 1).padStart(2, '0')}</span>
        <span class="absolute top-2.5 right-2.5 px-2 py-0.5 bg-neutral-950/80 text-white font-mono text-[9px]">${p.media.length} IMG</span>
      </div>
      <div class="p-3.5 space-y-1">
        <div class="flex items-baseline justify-between gap-2"><h3 class="text-sm font-medium truncate">${esc(p.title)}</h3><span class="font-mono text-[10px] text-neutral-500 shrink-0">${esc(p.year)}</span></div>
        <div class="flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-neutral-500 dark:text-neutral-400"><span>${esc(p.category)}</span><span class="truncate">${esc(p.client || p.location || '')}</span></div>
      </div>`;
    const frame = card.querySelector('.project-3d-card'), imgEl = card.querySelector('.project-3d-img');
    frame.addEventListener('mousemove', e => {
      const rect = frame.getBoundingClientRect();
      imgEl.style.setProperty('--tilt-y', `${((((e.clientX - rect.left) / rect.width) - 0.5) * 16).toFixed(2)}deg`);
      imgEl.style.setProperty('--tilt-x', `${(-(((e.clientY - rect.top) / rect.height) - 0.5) * 16).toFixed(2)}deg`);
    });
    frame.addEventListener('mouseleave', () => { imgEl.style.setProperty('--tilt-x', '0deg'); imgEl.style.setProperty('--tilt-y', '0deg'); });
    card.addEventListener('mouseenter', () => { AudioFX.tick(1.1); readoutEl.textContent = `${String(idx + 1).padStart(2, '0')} / ${metaLine(p)}`; });
    card.addEventListener('click', () => openDetail(idx));
    indexGrid.appendChild(card);
  });
}
let lastScroll = 0;
window.addEventListener('scroll', () => {
  if (activeView !== 'index') return;
  if (Math.abs(window.scrollY - lastScroll) > 75) { lastScroll = window.scrollY; AudioFX.tick(0.95); }
}, { passive: true });

// 6. VIEWS & DETAIL
function setView(mode) {
  activeView = mode;
  const cBtn = document.getElementById('view-canvas-btn'), iBtn = document.getElementById('view-index-btn');
  const on = 'px-3 py-1 font-mono text-[11px] bg-white text-[#FF6347] transition-colors';
  const off = 'px-3 py-1 font-mono text-[11px] text-white/90 hover:text-white transition-colors';
  if (mode === 'canvas') {
    canvasEl.classList.remove('hidden'); indexView.classList.add('hidden');
    cBtn.className = on; iBtn.className = off; renderCanvas(false);
  } else {
    indexView.classList.remove('hidden'); canvasEl.classList.add('hidden');
    iBtn.className = on; cBtn.className = off; buildIndex();
  }
}
function refreshView() { if (activeView === 'canvas') renderCanvas(false); else buildIndex(); }
document.getElementById('view-canvas-btn').addEventListener('click', () => { AudioFX.click(); setView('canvas'); });
document.getElementById('view-index-btn').addEventListener('click', () => { AudioFX.click(); setView('index'); });

function toggleSound() {
  const next = !AudioFX.isEnabled();
  AudioFX.setEnabled(next);
  if (next) AudioFX.tone(true);
  toast(next ? 'Sound enabled' : 'Sound muted');
}
document.getElementById('nav-sound-btn').addEventListener('click', toggleSound);
document.getElementById('footer-sound-btn').addEventListener('click', toggleSound);
document.getElementById('nav-theme-btn').addEventListener('click', () => { AudioFX.click(); const dark = document.documentElement.classList.toggle('dark'); try { localStorage.setItem('pp_theme_v1', dark ? 'dark' : 'light'); } catch (_) {} });

function recenterCanvas() {
  AudioFX.tone(true); stopInertia();
  zoom = 0.72; panX = 64; panY = 104;
  zoomResetBtn.textContent = '72%';
  updateCanvas(false);
}
document.getElementById('footer-center-btn').addEventListener('click', recenterCanvas);
document.getElementById('brand-home-btn').addEventListener('click', () => {
  AudioFX.click(); activeCategory = ALL; filtered = getFiltered(); applyChromeConfig(); recenterCanvas();
});

const detailModal = document.getElementById('detail-modal');
const detailPanel = document.getElementById('detail-panel');
const mainImg = document.getElementById('detail-main-img'), mainVideo = document.getElementById('detail-main-video');
mainImg.addEventListener('click', () => window.open(mainImg.src, '_blank', 'noopener'));
function renderDetailImage(idx) {
  const p = filtered[modalProjectIdx]; if (!p) return;
  const items = p.media;
  modalImageIdx = ((idx % items.length) + items.length) % items.length;
  const item = items[modalImageIdx];
  mainVideo.pause();
  mainImg.classList.toggle('hidden', !!item.video);
  mainVideo.classList.toggle('hidden', !item.video);
  if (item.video) {
    mainVideo.poster = item.src; mainVideo.src = item.video;
    mainVideo.play().catch(() => {});
  } else {
    mainVideo.removeAttribute('src');
    mainImg.onerror = () => { mainImg.onerror = null; mainImg.src = fallbackSvg(p); };
    mainImg.alt = `${p.title}, image ${modalImageIdx + 1} of ${items.length}`;
    mainImg.src = item.src;
    const next = items[(modalImageIdx + 1) % items.length];
    if (!next.video) new Image().src = next.src;
  }
  document.getElementById('detail-img-counter').textContent = `${String(modalImageIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
  const multi = items.length > 1;
  document.getElementById('detail-img-prev').classList.toggle('hidden', !multi);
  document.getElementById('detail-img-next').classList.toggle('hidden', !multi);
  Array.from(document.getElementById('detail-thumbs').children).forEach((btn, i) => {
    btn.classList.toggle('border-white', i === modalImageIdx);
    btn.classList.toggle('opacity-100', i === modalImageIdx);
    btn.classList.toggle('opacity-45', i !== modalImageIdx);
  });
}
function loadDetail(idx) {
  const p = filtered[idx]; if (!p) return;
  const items = p.media, fb = fallbackSvg(p), thumbs = document.getElementById('detail-thumbs');
  thumbs.innerHTML = '';
  document.getElementById('detail-gallery-count').textContent = String(items.length).padStart(2, '0');
  items.forEach((item, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'aspect-[4/3] w-full border border-black/20 dark:border-white/20 overflow-hidden opacity-55 hover:opacity-100 transition-opacity' + (item.video ? ' video-thumb' : '');
    b.setAttribute('aria-label', `${item.video ? 'Video' : 'Image'} ${i + 1}`);
    b.innerHTML = `<img src="${esc(item.thumb)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fb}';" class="w-full h-full object-cover" />`;
    b.addEventListener('click', () => { AudioFX.click(); renderDetailImage(i); });
    thumbs.appendChild(b);
  });
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  set('detail-index', String(idx + 1).padStart(2, '0')); set('detail-category', p.category); set('detail-year', p.year);
  set('detail-title', p.title); set('detail-description', p.description || '');
  document.getElementById('detail-year-sep').classList.toggle('hidden', !p.year);
  ['client', 'role', 'location'].forEach(k => {
    const el = document.getElementById('detail-' + k);
    el.textContent = p[k] || ''; el.parentElement.classList.toggle('hidden', !p[k]);
  });
  document.querySelector('#detail-panel dl').classList.toggle('hidden', !(p.client || p.role || p.location));
  set('detail-project-counter', `${String(idx + 1).padStart(2, '0')} / ${String(filtered.length).padStart(2, '0')}`);
  history.replaceState(null, '', '#' + p.slug);
  renderDetailImage(0);
}
function openDetail(idx) {
  if (!filtered.length) return;
  AudioFX.tone(true); modalProjectIdx = idx; loadDetail(idx);
  detailModal.classList.remove('hidden'); detailModal.classList.add('flex');
  requestAnimationFrame(() => { detailModal.classList.remove('opacity-0'); detailPanel.classList.remove('scale-95'); });
}
function closeDetail() {
  mainVideo.pause(); history.replaceState(null, '', location.pathname + location.search);
  AudioFX.tone(false);
  detailModal.classList.add('opacity-0'); detailPanel.classList.add('scale-95');
  setTimeout(() => { detailModal.classList.add('hidden'); detailModal.classList.remove('flex'); }, 200);
}
document.getElementById('detail-close').addEventListener('click', closeDetail);
detailModal.addEventListener('click', e => { if (e.target === detailModal) closeDetail(); });
document.getElementById('detail-img-prev').addEventListener('click', () => { AudioFX.click(); renderDetailImage(modalImageIdx - 1); });
document.getElementById('detail-img-next').addEventListener('click', () => { AudioFX.click(); renderDetailImage(modalImageIdx + 1); });
document.getElementById('detail-prev-project').addEventListener('click', () => { AudioFX.click(); modalProjectIdx = (modalProjectIdx - 1 + filtered.length) % filtered.length; loadDetail(modalProjectIdx); });
document.getElementById('detail-next-project').addEventListener('click', () => { AudioFX.click(); modalProjectIdx = (modalProjectIdx + 1) % filtered.length; loadDetail(modalProjectIdx); });
window.addEventListener('keydown', e => {
  if (detailModal.classList.contains('hidden')) return;
  if (e.key === 'Escape') closeDetail();
  if (e.key === 'ArrowLeft') { AudioFX.click(); renderDetailImage(modalImageIdx - 1); }
  if (e.key === 'ArrowRight') { AudioFX.click(); renderDetailImage(modalImageIdx + 1); }
});

// About & Contact
const aboutDrawer = document.getElementById('about-drawer'), aboutPanel = document.getElementById('about-panel');
document.getElementById('nav-about-btn').addEventListener('click', () => {
  AudioFX.tone(true); aboutDrawer.classList.remove('hidden'); aboutDrawer.classList.add('flex');
  requestAnimationFrame(() => { aboutDrawer.classList.remove('opacity-0'); aboutPanel.classList.remove('translate-x-full'); });
});
function closeAbout() {
  AudioFX.tone(false); aboutDrawer.classList.add('opacity-0'); aboutPanel.classList.add('translate-x-full');
  setTimeout(() => { aboutDrawer.classList.add('hidden'); aboutDrawer.classList.remove('flex'); }, 200);
}
document.getElementById('about-close').addEventListener('click', closeAbout);
aboutDrawer.addEventListener('click', e => { if (e.target === aboutDrawer) closeAbout(); });

const contactModal = document.getElementById('contact-modal'), contactPanel = document.getElementById('contact-panel');
document.getElementById('nav-contact-btn').addEventListener('click', () => {
  AudioFX.tone(true); contactModal.classList.remove('hidden'); contactModal.classList.add('flex');
  requestAnimationFrame(() => { contactModal.classList.remove('opacity-0'); contactPanel.classList.remove('scale-95'); });
});
function closeContact() {
  AudioFX.tone(false); contactModal.classList.add('opacity-0'); contactPanel.classList.add('scale-95');
  setTimeout(() => { contactModal.classList.add('hidden'); contactModal.classList.remove('flex'); }, 200);
}
document.getElementById('contact-close').addEventListener('click', closeContact);
contactModal.addEventListener('click', e => { if (e.target === contactModal) closeContact(); });
document.getElementById('copy-email-btn').addEventListener('click', () => {
  AudioFX.click();
  const text = document.getElementById('contact-email').textContent.trim();
  const fallback = () => { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (_) {} document.body.removeChild(t); };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback); else fallback();
  toast('Email copied');
});

document.getElementById('index-reset-filter').addEventListener('click', () => { AudioFX.click(); activeCategory = ALL; filtered = getFiltered(); applyChromeConfig(); buildIndex(); });
window.addEventListener('resize', () => { if (activeView === 'canvas') updateCanvas(false); else buildIndex(); });

// 7. BUBBLE CURSOR
(() => {
  if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;
  const bubble = document.getElementById('bubble-cursor'), core = document.getElementById('bubble-cursor-core');
  let tX = -120, tY = -120, cX = -120, cY = -120, angle = 0, sX = 1, sY = 1, visible = false;
  window.addEventListener('pointermove', e => {
    tX = e.clientX; tY = e.clientY;
    if (!visible) { cX = tX; cY = tY; visible = true; bubble.style.opacity = '1'; }
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { visible = false; bubble.style.opacity = '0'; });
  (function tick() {
    const dx = tX - cX, dy = tY - cY;
    cX += dx * 0.24; cY += dy * 0.24;
    const speed = Math.hypot(dx, dy);
    if (speed > 0.4) angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const press = isDragging ? 0.84 : 1, el = Math.min(0.65, speed * 0.018);
    sX += ((1 + el) * press - sX) * 0.26;
    sY += (Math.max(0.58, 1 - el * 0.55) * press - sY) * 0.26;
    bubble.style.transform = `translate3d(${(cX - 17).toFixed(2)}px, ${(cY - 17).toFixed(2)}px, 0)`;
    core.style.setProperty('--cursor-angle', `${angle.toFixed(1)}deg`);
    core.style.setProperty('--cursor-stretch-x', sX.toFixed(3));
    core.style.setProperty('--cursor-stretch-y', sY.toFixed(3));
    requestAnimationFrame(tick);
  })();
})();

// 8. INIT
window.addEventListener('DOMContentLoaded', () => {
  filtered = getFiltered();
  applyChromeConfig();
  zoomResetBtn.textContent = `${Math.round(zoom * 100)}%`;
  setView('canvas');
  renderCanvas(true);
  const curtain = document.getElementById('opening-curtain');
  requestAnimationFrame(() => curtain.classList.add('is-active'));
  setTimeout(() => { curtain.classList.add('is-done'); document.body.classList.add('is-revealed'); }, 850);
  setTimeout(() => curtain.remove(), 1600);
  // Shareable links: site-url/#project-slug
  const linked = projects.findIndex(p => '#' + p.slug === location.hash);
  if (linked !== -1) openDetail(linked);
});

// 9. PINCH ZOOM
(function(){
var el=document.getElementById('canvas-view'); if(!el)return;
var d0=0,z0=1,active=false,lastTap=0;
function dist(t){return Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);}
function mid(t){return {x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2};}
el.addEventListener('touchstart',function(e){
  if(e.touches.length===2){
    try{stopInertia();isDragging=false;el.classList.remove('is-dragging');}catch(_){}
    active=true;d0=dist(e.touches);z0=zoom;
  }
},{passive:true});
el.addEventListener('touchmove',function(e){
  if(!active||e.touches.length!==2)return;
  e.preventDefault();
  var m=mid(e.touches),next=Math.max(0.35,Math.min(1.8,z0*dist(e.touches)/d0));
  var wx=(m.x-panX)/zoom,wy=(m.y-panY)/zoom;
  zoom=next;panX=m.x-wx*zoom;panY=m.y-wy*zoom;
  try{zoomResetBtn.textContent=Math.round(zoom*100)+'%';}catch(_){}
  updateCanvas(false);
},{passive:false});
el.addEventListener('touchend',function(e){
  if(e.touches.length<2)active=false;
  if(e.touches.length===0&&e.changedTouches.length===1&&!movedDuringDrag){
    var now=Date.now();
    if(now-lastTap<280){ /* double-tap on empty canvas area: reset zoom */
      if(!e.target.closest('article')){try{setZoom(zoom>0.9?0.72:1.2);}catch(_){}}
      lastTap=0;
    } else lastTap=now;
  }
},{passive:true});
})();
