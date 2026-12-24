import {
  lonLatToMapXY,
  MAP_REGIONS,
  MAP_VIEW_H,
  MAP_VIEW_W,
  MOUNTAIN_BELTS,
  SKI_RESORTS,
} from './resortsCatalog.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function formatCoord(lat, lon) {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}°${ns}  ${Math.abs(lon).toFixed(3)}°${ew}`;
}

export function createWorldMapHome(rootEl, { onEnterResort }) {
  const stageEl = rootEl.querySelector('#map-stage');
  const tooltipEl = rootEl.querySelector('#map-tooltip');
  const cardEl = rootEl.querySelector('#resort-dossier');
  const regionBarEl = rootEl.querySelector('#map-regions');
  const zoomInBtn = rootEl.querySelector('#map-zoom-in');
  const zoomOutBtn = rootEl.querySelector('#map-zoom-out');
  const zoomResetBtn = rootEl.querySelector('#map-zoom-reset');

  const resortCountries = new Set([
    'Canada',
    'United States of America',
    'France',
    'Switzerland',
    'Austria',
    'Italy',
    'Japan',
    'Argentina',
    'New Zealand',
  ]);

  // Camera state in SVG viewBox coordinates: center (cx, cy) and zoom factor
  const cam = {
    cx: MAP_VIEW_W * 0.5,
    cy: MAP_VIEW_H * 0.5,
    zoom: 1.0,
    targetCx: MAP_VIEW_W * 0.5,
    targetCy: MAP_VIEW_H * 0.5,
    targetZoom: 1.0,
  };

  let selectedId = 'revelstoke';
  let hoveredId = null;
  let activeRegion = 'all';
  let svgEl = null;
  let cameraGroup = null;
  let pinAnchors = [];
  let beltLabels = [];
  let animRaf = null;
  let isTransitioningOut = false;

  // Build SVG skeleton immediately
  svgEl = el('svg', {
    class: 'world-map-svg',
    viewBox: `0 0 ${MAP_VIEW_W} ${MAP_VIEW_H}`,
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': 'Interactive World Ski Atlas Map',
  });

  const defs = el('defs');
  // Subtle museum paper-relief drop shadow under continents
  const filter = el('filter', {
    id: 'land-relief',
    x: '-5%',
    y: '-5%',
    width: '110%',
    height: '112%',
  });
  const feDrop = el('feDropShadow', {
    dx: '0',
    dy: '1.6',
    stdDeviation: '1.8',
    'flood-color': '#1e2c3e',
    'flood-opacity': '0.09',
  });
  filter.appendChild(feDrop);
  defs.appendChild(filter);

  const clipPath = el('clipPath', { id: 'globe-clip' });
  const clipPathShape = el('path', { d: '' });
  clipPath.appendChild(clipPathShape);
  defs.appendChild(clipPath);
  svgEl.appendChild(defs);

  cameraGroup = el('g', { class: 'map-camera' });
  svgEl.appendChild(cameraGroup);

  const oceanOutline = el('path', { class: 'map-ocean', d: '' });
  const clippedInterior = el('g', { 'clip-path': 'url(#globe-clip)' });
  const snowbeltGroup = el('g', { class: 'map-snowbelts' });
  const graticuleGroup = el('g', { class: 'map-graticule' });
  const landGroup = el('g', { class: 'map-land', filter: 'url(#land-relief)' });
  const beltsGroup = el('g', { class: 'map-belts' });
  const oceanBorder = el('path', { class: 'map-outline-border', d: '' });
  const pinsGroup = el('g', { class: 'map-pins' });

  clippedInterior.appendChild(snowbeltGroup);
  clippedInterior.appendChild(graticuleGroup);
  clippedInterior.appendChild(landGroup);
  clippedInterior.appendChild(beltsGroup);

  cameraGroup.appendChild(oceanOutline);
  cameraGroup.appendChild(clippedInterior);
  cameraGroup.appendChild(oceanBorder);
  cameraGroup.appendChild(pinsGroup);

  stageEl.innerHTML = '';
  stageEl.appendChild(svgEl);

  function clampCamera(cx, cy, zoom) {
    const z = Math.max(1.0, Math.min(6.0, zoom));
    const halfW = (MAP_VIEW_W * 0.5) / z;
    const halfH = (MAP_VIEW_H * 0.5) / z;
    const minX = halfW;
    const maxX = MAP_VIEW_W - halfW;
    const minY = halfH;
    const maxY = MAP_VIEW_H - halfH;
    return {
      cx: Math.max(minX, Math.min(maxX, cx)),
      cy: Math.max(minY, Math.min(maxY, cy)),
      zoom: z,
    };
  }

  function applyTransform() {
    const tx = MAP_VIEW_W * 0.5 - cam.cx * cam.zoom;
    const ty = MAP_VIEW_H * 0.5 - cam.cy * cam.zoom;
    cameraGroup.setAttribute(
      'transform',
      `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${cam.zoom.toFixed(4)})`
    );

    // Counter-scale pins so markers & typography stay razor-sharp at any zoom level!
    const inv = 1 / Math.pow(cam.zoom, 0.86);
    const showSecondaryLabels = cam.zoom >= 1.95;

    for (const item of pinAnchors) {
      item.anchor.setAttribute(
        'transform',
        `translate(${item.x.toFixed(1)}, ${item.y.toFixed(1)}) scale(${inv.toFixed(4)})`
      );
      const isLive = item.resort.status === 'live';
      const isSelected = item.resort.id === selectedId;
      const isHovered = item.resort.id === hoveredId;
      item.anchor.classList.toggle('is-selected', isSelected);
      item.anchor.classList.toggle('show-label', isLive || isSelected || isHovered || showSecondaryLabels);
    }

    const beltInv = 1 / Math.pow(cam.zoom, 0.72);
    for (const b of beltLabels) {
      b.node.setAttribute(
        'transform',
        `translate(${b.x.toFixed(1)}, ${b.y.toFixed(1)}) scale(${beltInv.toFixed(4)})`
      );
      b.node.style.opacity = cam.zoom > 3.2 ? '0.28' : '0.52';
    }
  }

  function ensureAnimLoop() {
    if (animRaf) return;
    const tick = () => {
      const dx = cam.targetCx - cam.cx;
      const dy = cam.targetCy - cam.cy;
      const dz = cam.targetZoom - cam.zoom;

      if (Math.abs(dx) < 0.08 && Math.abs(dy) < 0.08 && Math.abs(dz) < 0.002) {
        cam.cx = cam.targetCx;
        cam.cy = cam.targetCy;
        cam.zoom = cam.targetZoom;
        applyTransform();
        animRaf = null;
        return;
      }

      cam.cx += dx * 0.14;
      cam.cy += dy * 0.14;
      cam.zoom += dz * 0.14;
      applyTransform();
      animRaf = requestAnimationFrame(tick);
    };
    animRaf = requestAnimationFrame(tick);
  }

  function focusOnLonLat(lon, lat, zoom) {
    const [x, y] = lonLatToMapXY(lon, lat);
    const clamped = clampCamera(x, y, zoom);
    cam.targetCx = clamped.cx;
    cam.targetCy = clamped.cy;
    cam.targetZoom = clamped.zoom;
    ensureAnimLoop();
  }

  function setRegion(regionId) {
    activeRegion = regionId;
    const reg = MAP_REGIONS.find((r) => r.id === regionId) || MAP_REGIONS[0];
    regionBarEl.querySelectorAll('.region-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.region === regionId);
    });
    if (regionId === 'all') {
      cam.targetCx = MAP_VIEW_W * 0.5;
      cam.targetCy = MAP_VIEW_H * 0.5;
      cam.targetZoom = 1.0;
      ensureAnimLoop();
    } else {
      focusOnLonLat(reg.lon, reg.lat, reg.zoom);
    }
  }

  function triggerEnterResort(resort) {
    if (isTransitioningOut || resort.status !== 'live') return;
    isTransitioningOut = true;
    hideTooltip();

    // Smooth camera dive straight onto the resort pin on the world map before entering 3D!
    focusOnLonLat(resort.lon, resort.lat, 5.2);
    rootEl.classList.add('entering-resort');

    setTimeout(() => {
      onEnterResort(resort);
      setTimeout(() => {
        isTransitioningOut = false;
        rootEl.classList.remove('entering-resort');
      }, 350);
    }, 460);
  }

  function renderDossier(resort) {
    selectedId = resort.id;
    applyTransform();

    const isLive = resort.status === 'live';
    const liveResort = SKI_RESORTS.find((r) => r.status === 'live');

    cardEl.innerHTML = `
      <div class="dossier-head">
        <div class="dossier-kicker">
          <span class="dossier-no">STUDY ${resort.studyNo}</span>
          <span class="dossier-badge ${isLive ? 'live' : 'planned'}">
            ${isLive ? '<i class="live-dot"></i> LIVE 3D' : 'PLANNED'}
          </span>
        </div>
        <div class="dossier-coords">${formatCoord(resort.lat, resort.lon)}</div>
      </div>
      <h2 class="dossier-title">${resort.name}</h2>
      <div class="dossier-sub">${resort.regionName} &bull; ${resort.country}</div>
      <p class="dossier-blurb">${resort.blurb}</p>
      <div class="dossier-stats">
        <div class="d-stat">
          <span class="d-val">${resort.summitM.toLocaleString()} m</span>
          <span class="d-lbl">Summit</span>
        </div>
        <div class="d-stat">
          <span class="d-val">${resort.verticalM.toLocaleString()} m</span>
          <span class="d-lbl">Vertical</span>
        </div>
        <div class="d-stat">
          <span class="d-val">${resort.runs}</span>
          <span class="d-lbl">Runs</span>
        </div>
        <div class="d-stat">
          <span class="d-val">${resort.lifts}</span>
          <span class="d-lbl">Lifts</span>
        </div>
      </div>
      <div class="dossier-actions">
        ${
          isLive
            ? `<button type="button" class="dossier-cta" id="btn-enter-resort">
                 <span>Enter 3D Resort</span>
                 <span class="cta-arrow">&rarr;</span>
               </button>`
            : `<button type="button" class="dossier-cta secondary" id="btn-jump-live">
                 <span>Explore ${liveResort.shortName} 3D</span>
                 <span class="cta-arrow">&rarr;</span>
               </button>
               <span class="dossier-note">3D terrain build queued</span>`
        }
      </div>
    `;

    const enterBtn = cardEl.querySelector('#btn-enter-resort');
    if (enterBtn) {
      enterBtn.addEventListener('click', () => triggerEnterResort(resort));
    }
    const jumpBtn = cardEl.querySelector('#btn-jump-live');
    if (jumpBtn && liveResort) {
      jumpBtn.addEventListener('click', () => {
        renderDossier(liveResort);
        triggerEnterResort(liveResort);
      });
    }
  }

  function showTooltip(resort, clientX, clientY) {
    const isLive = resort.status === 'live';
    tooltipEl.innerHTML = `
      <div class="tt-top">
        <span class="tt-name">${resort.name}</span>
        <span class="tt-pill ${isLive ? 'live' : ''}">${isLive ? '3D LIVE' : 'PLANNED'}</span>
      </div>
      <div class="tt-meta">${resort.country} &bull; ${resort.summitM.toLocaleString()} m summit &bull; ${resort.verticalM.toLocaleString()} m vert</div>
      <div class="tt-hint">${isLive ? 'Click pin to launch 1:1 3D resort &rarr;' : 'Click pin to inspect resort'}</div>
    `;
    tooltipEl.classList.remove('hidden');

    const pad = 16;
    const rect = tooltipEl.getBoundingClientRect();
    let left = clientX + 18;
    let top = clientY - rect.height * 0.5;
    if (left + rect.width + pad > window.innerWidth) left = clientX - rect.width - 18;
    if (top < pad) top = pad;
    if (top + rect.height + pad > window.innerHeight) top = window.innerHeight - rect.height - pad;
    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${top}px`;
  }

  function hideTooltip() {
    tooltipEl.classList.add('hidden');
  }

  function buildPins() {
    pinsGroup.innerHTML = '';
    pinAnchors = [];

    // Sort so LIVE resort (Revelstoke) renders last (always crisp on top!)
    const ordered = [...SKI_RESORTS].sort((a, b) => (a.status === 'live' ? 1 : 0) - (b.status === 'live' ? 1 : 0));

    for (const resort of ordered) {
      const [x, y] = lonLatToMapXY(resort.lon, resort.lat);
      const isLive = resort.status === 'live';

      const anchor = el('g', {
        class: `resort-pin ${isLive ? 'is-live' : 'is-planned'}`,
        tabindex: '0',
        role: 'button',
        'aria-label': `${resort.name}, ${resort.country}${isLive ? ' — Launch 3D Resort' : ' — Study Planned'}`,
        'data-resort-id': resort.id,
      });

      // Clean click target sized so close European Alps pins never fight each other
      anchor.appendChild(el('circle', { class: 'pin-hit', cx: 0, cy: 0, r: isLive ? 18 : 8.5 }));

      if (isLive) {
        anchor.appendChild(el('circle', { class: 'pin-pulse-outer', cx: 0, cy: 0, r: 16 }));
        anchor.appendChild(el('circle', { class: 'pin-pulse-inner', cx: 0, cy: 0, r: 10 }));
        anchor.appendChild(el('circle', { class: 'pin-halo', cx: 0, cy: 0, r: 8.5 }));
        // Architectural mountain diamond marker
        anchor.appendChild(el('path', { class: 'pin-core-live', d: 'M0,-6.2 L5.8,0 L0,6.2 L-5.8,0 Z' }));
        anchor.appendChild(el('circle', { class: 'pin-center-dot', cx: 0, cy: 0, r: 2.1 }));

        // Prominent floating editorial callout badge for LIVE 3D resort
        const labelG = el('g', { class: 'pin-label-group live-callout', transform: 'translate(13, -15)' });
        labelG.appendChild(
          el('rect', {
            class: 'pin-badge-bg',
            x: 0,
            y: -11,
            width: 132,
            height: 22,
            rx: 11,
          })
        );
        labelG.appendChild(el('circle', { class: 'pin-badge-dot', cx: 11, cy: 0, r: 3.1 }));
        const txt = el('text', { class: 'pin-badge-text', x: 19, y: 3.5 });
        txt.textContent = 'REVELSTOKE · 3D';
        labelG.appendChild(txt);
        anchor.appendChild(labelG);
      } else {
        anchor.appendChild(el('circle', { class: 'pin-ring-planned', cx: 0, cy: 0, r: 5.5 }));
        anchor.appendChild(el('circle', { class: 'pin-core-planned', cx: 0, cy: 0, r: 3.2 }));

        const pos = resort.labelPos || 'right';
        let lx = 9;
        let ly = 3;
        let anchorAlign = 'start';
        if (pos === 'left') {
          lx = -9;
          ly = 3;
          anchorAlign = 'end';
        } else if (pos === 'bottom') {
          lx = 0;
          ly = 16;
          anchorAlign = 'middle';
        } else if (pos === 'top') {
          lx = 0;
          ly = -10;
          anchorAlign = 'middle';
        }
        const labelG = el('g', { class: 'pin-label-group', transform: `translate(${lx}, ${ly})` });
        const txt = el('text', { class: 'pin-text-planned', x: 0, y: 0, 'text-anchor': anchorAlign });
        txt.textContent = resort.shortName;
        labelG.appendChild(txt);
        anchor.appendChild(labelG);
      }

      anchor.addEventListener('pointerenter', (e) => {
        hoveredId = resort.id;
        applyTransform();
        showTooltip(resort, e.clientX, e.clientY);
      });
      anchor.addEventListener('pointermove', (e) => {
        if (hoveredId === resort.id) showTooltip(resort, e.clientX, e.clientY);
      });
      anchor.addEventListener('pointerleave', () => {
        if (hoveredId === resort.id) hoveredId = null;
        applyTransform();
        hideTooltip();
      });

      const handleActivate = () => {
        renderDossier(resort);
        if (isLive) {
          triggerEnterResort(resort);
        } else {
          focusOnLonLat(resort.lon, resort.lat, Math.max(cam.zoom, 3.2));
        }
      };

      anchor.addEventListener('click', (e) => {
        e.stopPropagation();
        handleActivate();
      });
      anchor.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleActivate();
        }
      });

      pinsGroup.appendChild(anchor);
      pinAnchors.push({ resort, anchor, x, y });
    }
  }

  function buildMountainBelts() {
    beltsGroup.innerHTML = '';
    beltLabels = [];
    for (const belt of MOUNTAIN_BELTS) {
      const [x, y] = lonLatToMapXY(belt.lon, belt.lat);
      const g = el('g', { class: 'belt-label-group' });
      const t = el('text', { class: 'belt-label', x: 0, y: 0, 'text-anchor': 'middle' });
      t.textContent = belt.label;
      g.appendChild(t);
      beltsGroup.appendChild(g);
      beltLabels.push({ node: g, x, y });
    }
  }

  function buildSnowbelts() {
    // Subtle alpine latitude bands (35°N–62°N & 35°S–52°S) illustrating global snowbelts
    snowbeltGroup.innerHTML = '';
    const bands = [
      [34, 62],
      [-52, -34],
    ];
    for (const [latMin, latMax] of bands) {
      const pts = [];
      for (let lon = -180; lon <= 180; lon += 10) pts.push(lonLatToMapXY(lon, latMax));
      for (let lon = 180; lon >= -180; lon -= 10) pts.push(lonLatToMapXY(lon, latMin));
      const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join('L') + 'Z';
      snowbeltGroup.appendChild(el('path', { class: 'map-snowbelt-band', d }));
    }
  }

  // Interactive pan & wheel-zoom on SVG stage
  let dragState = null;

  function clientToSvg(clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    // Account for preserveAspectRatio="xMidYMid meet"
    const scale = Math.min(rect.width / MAP_VIEW_W, rect.height / MAP_VIEW_H);
    const drawnW = MAP_VIEW_W * scale;
    const drawnH = MAP_VIEW_H * scale;
    const offsetX = rect.left + (rect.width - drawnW) * 0.5;
    const offsetY = rect.top + (rect.height - drawnH) * 0.5;
    return [(clientX - offsetX) / scale, (clientY - offsetY) / scale];
  }

  stageEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.resort-pin')) return;
    dragState = {
      startX: e.clientX,
      startY: e.clientY,
      startCx: cam.cx,
      startCy: cam.cy,
      moved: false,
    };
    stageEl.classList.add('dragging');
    stageEl.setPointerCapture(e.pointerId);
  });

  stageEl.addEventListener('pointermove', (e) => {
    if (!dragState) return;
    const dxPx = e.clientX - dragState.startX;
    const dyPx = e.clientY - dragState.startY;
    if (Math.hypot(dxPx, dyPx) > 4) dragState.moved = true;
    const rect = svgEl.getBoundingClientRect();
    const scale = Math.min(rect.width / MAP_VIEW_W, rect.height / MAP_VIEW_H);
    const dxSvg = dxPx / (scale * cam.zoom);
    const dySvg = dyPx / (scale * cam.zoom);
    const clamped = clampCamera(dragState.startCx - dxSvg, dragState.startCy - dySvg, cam.zoom);
    cam.cx = cam.targetCx = clamped.cx;
    cam.cy = cam.targetCy = clamped.cy;
    applyTransform();
  });

  function endDrag(e) {
    if (!dragState) return;
    dragState = null;
    stageEl.classList.remove('dragging');
    try {
      stageEl.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }
  stageEl.addEventListener('pointerup', endDrag);
  stageEl.addEventListener('pointercancel', endDrag);

  stageEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const [svgX, svgY] = clientToSvg(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.24 : 0.8;
      const nextZoom = Math.max(1.0, Math.min(6.0, cam.targetZoom * factor));
      // Keep world point under cursor steady while zooming
      const worldX = cam.cx + (svgX - MAP_VIEW_W * 0.5) / cam.zoom;
      const worldY = cam.cy + (svgY - MAP_VIEW_H * 0.5) / cam.zoom;
      const nextCx = worldX - (svgX - MAP_VIEW_W * 0.5) / nextZoom;
      const nextCy = worldY - (svgY - MAP_VIEW_H * 0.5) / nextZoom;
      const clamped = clampCamera(nextCx, nextCy, nextZoom);
      cam.targetCx = clamped.cx;
      cam.targetCy = clamped.cy;
      cam.targetZoom = clamped.zoom;
      ensureAnimLoop();
    },
    { passive: false }
  );

  // Region buttons
  regionBarEl.innerHTML = '';
  for (const reg of MAP_REGIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `region-btn${reg.id === 'all' ? ' active' : ''}`;
    btn.dataset.region = reg.id;
    btn.textContent = reg.label;
    btn.addEventListener('click', () => setRegion(reg.id));
    regionBarEl.appendChild(btn);
  }

  zoomInBtn.addEventListener('click', () => {
    const clamped = clampCamera(cam.targetCx, cam.targetCy, cam.targetZoom * 1.45);
    cam.targetCx = clamped.cx;
    cam.targetCy = clamped.cy;
    cam.targetZoom = clamped.zoom;
    ensureAnimLoop();
  });
  zoomOutBtn.addEventListener('click', () => {
    const clamped = clampCamera(cam.targetCx, cam.targetCy, cam.targetZoom / 1.45);
    cam.targetCx = clamped.cx;
    cam.targetCy = clamped.cy;
    cam.targetZoom = clamped.zoom;
    ensureAnimLoop();
  });
  zoomResetBtn.addEventListener('click', () => setRegion('all'));

  // Populate Natural Earth country paths & graticule
  async function loadMapGeometry() {
    const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
    const dataPrefix = `${baseUrl.replace(/\/$/, '')}/data`;
    const res = await fetch(`${dataPrefix}/world-countries.json`);
    if (!res.ok) throw new Error('Failed to load world map geometry');
    const world = await res.json();

    clipPathShape.setAttribute('d', world.outline);
    oceanOutline.setAttribute('d', world.outline);
    oceanBorder.setAttribute('d', world.outline);

    graticuleGroup.innerHTML = '';
    for (const g of world.graticule) {
      const cls = g.t === 'lat' && g.v === 0 ? 'map-grat equator' : 'map-grat';
      graticuleGroup.appendChild(el('path', { class: cls, d: g.d }));
    }

    landGroup.innerHTML = '';
    for (const c of world.countries) {
      const hasResort = resortCountries.has(c.n);
      const p = el('path', {
        class: `map-country${hasResort ? ' has-resort' : ''}`,
        d: c.d,
      });
      const title = el('title');
      title.textContent = c.n;
      p.appendChild(title);
      landGroup.appendChild(p);
    }

    buildSnowbelts();
    buildMountainBelts();
    buildPins();
    applyTransform();
  }

  renderDossier(SKI_RESORTS[0]);
  const readyPromise = loadMapGeometry();

  function resetCameraImmediate() {
    cam.cx = cam.targetCx = MAP_VIEW_W * 0.5;
    cam.cy = cam.targetCy = MAP_VIEW_H * 0.5;
    cam.zoom = cam.targetZoom = 1.0;
    activeRegion = 'all';
    regionBarEl.querySelectorAll('.region-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.region === 'all');
    });
    applyTransform();
  }

  return {
    readyPromise,
    resetCameraImmediate,
    setRegion,
    selectResort: (id) => {
      const r = SKI_RESORTS.find((x) => x.id === id);
      if (r) renderDossier(r);
    },
    getSelectedId: () => selectedId,
    getActiveRegion: () => activeRegion,
  };
}
