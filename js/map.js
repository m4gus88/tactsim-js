const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
  if (parent) parent.appendChild(el);
  return el;
}

function roundTenth(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Derive Range (m), Compass Azimuth (deg, 0=North/+Y, 90=East/+X), and
 * Target Facing Aspect ('front' | 'oblique' | 'side') from two map tokens.
 */
export function computeShooterTargetGeometry(shooter, target) {
  const sp = shooter && shooter.pos ? shooter.pos : { xM: -10, yM: 0, facingDeg: 90 };
  const tp = target && target.pos ? target.pos : { xM: 10, yM: 0, facingDeg: 270 };
  const dx = tp.xM - sp.xM;
  const dy = tp.yM - sp.yM;
  const rawRange = Math.hypot(dx, dy);
  const rangeM = Math.max(1, roundTenth(rawRange));
  const rawAz = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
  const azimuthDeg = rawRange > 0.01 ? Math.round(rawAz) % 360 : 90;

  // Signed angle (-180..+180) between target facing vector and vector pointing back toward shooter
  const incomingAz = (rawAz + 180) % 360;
  const signedDeg = (((tp.facingDeg - incomingAz) + 540) % 360) - 180;
  let aspect = 'back';
  if (signedDeg >= -22.5 && signedDeg < 22.5) aspect = 'front';
  else if (signedDeg >= -67.5 && signedDeg < -22.5) aspect = 'front-right';
  else if (signedDeg >= -112.5 && signedDeg < -67.5) aspect = 'side-right';
  else if (signedDeg >= -157.5 && signedDeg < -112.5) aspect = 'back-right';
  else if (signedDeg >= 22.5 && signedDeg < 67.5) aspect = 'front-left';
  else if (signedDeg >= 67.5 && signedDeg < 112.5) aspect = 'side-left';
  else if (signedDeg >= 112.5 && signedDeg < 157.5) aspect = 'back-left';

  return { rangeM, azimuthDeg, aspect, dx, dy, exactRangeM: rawRange };
}

function formatAspectLabel(aspect) {
  return (aspect || 'front')
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const mapViewState = {
  svgEl: null,
  dbRef: null,
  callbacks: null,
  drag: null
};

function clientToWorldM(svgEl, clientX, clientY) {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null;
  const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { xM: pt.x, yM: -pt.y };
}

function formatDeg(deg) {
  return String(((Math.round(deg) % 360) + 360) % 360).padStart(3, '0') + '°';
}

export function renderTacticalMap(db, lastSimResult = null) {
  const container = document.getElementById('tactical-map-container');
  if (!container) return;

  const mapState = db.map || { viewCenterX: 0, viewCenterY: 0, viewWidthM: 32, syncGeometry: true };
  const rect = container.getBoundingClientRect();
  const aspectRatio = rect.width > 50 && rect.height > 50 ? rect.width / rect.height : 1.55;
  const viewW = Math.min(300, Math.max(6, Number(mapState.viewWidthM) || 32));
  const viewH = viewW / aspectRatio;
  const minX = mapState.viewCenterX - viewW * 0.5;
  const maxX = mapState.viewCenterX + viewW * 0.5;
  const minY = -mapState.viewCenterY - viewH * 0.5;
  const maxY = -mapState.viewCenterY + viewH * 0.5;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', minX.toFixed(3) + ' ' + minY.toFixed(3) + ' ' + viewW.toFixed(3) + ' ' + viewH.toFixed(3));
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

  const gridLayer = createSvgEl('g', {}, svg);
  const rayLayer = createSvgEl('g', {}, svg);
  const tokenLayer = createSvgEl('g', {}, svg);
  const hudLayer = createSvgEl('g', { 'pointer-events': 'none' }, svg);

  // Metric Grid: 1m default resolution, auto-thinning smoothly when zoomed far out
  const minorStep = viewW <= 58 ? 1 : viewW <= 140 ? 5 : 10;
  const majorStep = viewW <= 58 ? 5 : viewW <= 140 ? 10 : 50;
  const pxScale = viewW / Math.max(300, rect.width || 650);

  const xStart = Math.floor(minX / minorStep) * minorStep;
  const xEnd = Math.ceil(maxX / minorStep) * minorStep;
  for (let gx = xStart; gx <= xEnd; gx += minorStep) {
    const isOrigin = Math.abs(gx) < 1e-6;
    const isMajor = Math.abs(gx % majorStep) < 1e-6;
    createSvgEl('line', {
      x1: gx,
      y1: minY,
      x2: gx,
      y2: maxY,
      stroke: isOrigin ? '#3b4a5e' : isMajor ? '#222b36' : '#161c24',
      'stroke-width': (isOrigin ? 1.5 : isMajor ? 1.1 : 0.7) * pxScale
    }, gridLayer);
    if (isMajor) {
      const lbl = createSvgEl('text', {
        x: gx + 3 * pxScale,
        y: maxY - 5 * pxScale,
        fill: '#5b6675',
        'font-size': 10 * pxScale,
        'font-family': 'monospace'
      }, gridLayer);
      lbl.textContent = gx + 'm';
    }
  }

  const worldYMin = -maxY;
  const worldYMax = -minY;
  const yStart = Math.floor(worldYMin / minorStep) * minorStep;
  const yEnd = Math.ceil(worldYMax / minorStep) * minorStep;
  for (let gy = yStart; gy <= yEnd; gy += minorStep) {
    const svgY = -gy;
    const isOrigin = Math.abs(gy) < 1e-6;
    const isMajor = Math.abs(gy % majorStep) < 1e-6;
    createSvgEl('line', {
      x1: minX,
      y1: svgY,
      x2: maxX,
      y2: svgY,
      stroke: isOrigin ? '#3b4a5e' : isMajor ? '#222b36' : '#161c24',
      'stroke-width': (isOrigin ? 1.5 : isMajor ? 1.1 : 0.7) * pxScale
    }, gridLayer);
    if (isMajor && !isOrigin) {
      const lbl = createSvgEl('text', {
        x: minX + 4 * pxScale,
        y: svgY - 3 * pxScale,
        fill: '#5b6675',
        'font-size': 10 * pxScale,
        'font-family': 'monospace'
      }, gridLayer);
      lbl.textContent = gy + 'm';
    }
  }

  // Compass North indicator in top-right corner
  const compX = maxX - 24 * pxScale;
  const compY = minY + 28 * pxScale;
  createSvgEl('circle', {
    cx: compX,
    cy: compY,
    r: 14 * pxScale,
    fill: 'rgba(18, 22, 27, 0.75)',
    stroke: '#303946',
    'stroke-width': 1 * pxScale
  }, hudLayer);
  createSvgEl('polygon', {
    points: `${compX},${compY - 10 * pxScale} ${compX - 4 * pxScale},${compY + 4 * pxScale} ${compX + 4 * pxScale},${compY + 4 * pxScale}`,
    fill: '#d99b38'
  }, hudLayer);
  const northTxt = createSvgEl('text', {
    x: compX,
    y: compY + 12 * pxScale,
    fill: '#8b949e',
    'font-size': 8 * pxScale,
    'font-family': 'monospace',
    'text-anchor': 'middle'
  }, hudLayer);
  northTxt.textContent = 'N';

  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);

  // Shooter -> Target Line of Fire & simulated shot rays
  if (shooter && target && shooter.id !== target.id && shooter.pos && target.pos) {
    const sx = shooter.pos.xM;
    const sy = -shooter.pos.yM;
    const tx = target.pos.xM;
    const ty = -target.pos.yM;
    const geo = computeShooterTargetGeometry(shooter, target);

    createSvgEl('line', {
      x1: sx,
      y1: sy,
      x2: tx,
      y2: ty,
      stroke: 'rgba(217, 155, 56, 0.45)',
      'stroke-width': 1.6 * pxScale,
      'stroke-dasharray': (5 * pxScale) + ' ' + (4 * pxScale),
      'pointer-events': 'none'
    }, rayLayer);

    // Simulated shot rays overlay (when shot/burst/shotgun exists)
    const simShots = lastSimResult && Array.isArray(lastSimResult.shots) ? lastSimResult.shots : [];
    const baseAzRad = (geo.azimuthDeg * Math.PI) / 180;
    const rangeM = geo.exactRangeM;
    if (simShots.length > 0 && rangeM > 0.2) {
      const displayLimit = simShots.length > 40 ? 40 : simShots.length;
      const step = Math.max(1, Math.floor(simShots.length / displayLimit));
      for (let i = 0; i < simShots.length; i += step) {
        const s = simShots[i];
        const xCm = s.zeroedCoords ? s.zeroedCoords.xCm : 0;
        const latM = xCm * 0.01;
        // Perpendicular unit vector to right of shot azimuth: (cos(az), -sin(az)) in map (+X East, +Y North) -> SVG (cos(az), +sin(az))
        const endX = sx + Math.sin(baseAzRad) * rangeM + Math.cos(baseAzRad) * latM;
        const endY = sy - Math.cos(baseAzRad) * rangeM + Math.sin(baseAzRad) * latM;
        createSvgEl('line', {
          x1: sx,
          y1: sy,
          x2: endX,
          y2: endY,
          stroke: 'rgba(255, 95, 86, 0.38)',
          'stroke-width': 1.1 * pxScale,
          'pointer-events': 'none'
        }, rayLayer);
      }
    }

    // Distance pill at midpoint of LOF
    const mx = (sx + tx) * 0.5;
    const my = (sy + ty) * 0.5;
    const pillW = 66 * pxScale;
    const pillH = 16 * pxScale;
    createSvgEl('rect', {
      x: mx - pillW * 0.5,
      y: my - pillH * 0.5,
      width: pillW,
      height: pillH,
      rx: 4 * pxScale,
      fill: 'rgba(18, 22, 27, 0.85)',
      stroke: 'rgba(217, 155, 56, 0.5)',
      'stroke-width': 0.9 * pxScale,
      'pointer-events': 'none'
    }, rayLayer);
    const distTxt = createSvgEl('text', {
      x: mx,
      y: my + 3.5 * pxScale,
      fill: '#e6edf3',
      'font-size': 9.5 * pxScale,
      'font-family': 'monospace',
      'text-anchor': 'middle',
      'pointer-events': 'none'
    }, rayLayer);
    distTxt.textContent = geo.exactRangeM.toFixed(1) + 'm @ ' + formatDeg(geo.azimuthDeg);
  }

  // Render Combatant Tokens (Posture Footprint + Facing Cone + Rotate Handle)
  const selectedId = mapState.selectedCombatantId;
  const minTokenScale = Math.max(1, viewW / 55);

  db.combatants.forEach((c) => {
    const pos = c.pos || { xM: 0, yM: 0, facingDeg: 0 };
    const cx = pos.xM;
    const cy = -pos.yM;
    const isShooter = c.id === db.shooterId;
    const isTarget = c.id === db.targetId;
    const isSelected = c.id === selectedId;

    const accentColor = isShooter ? '#d99b38' : isTarget ? '#d9534f' : '#58a6ff';
    const bodyFill = isShooter ? '#46371e' : isTarget ? '#472125' : '#243244';

    const rootG = createSvgEl('g', {
      class: 'map-token',
      'data-combatant-id': c.id,
      transform: 'translate(' + cx + ' ' + cy + ')',
      style: 'cursor:pointer;'
    }, tokenLayer);

    // Keep physical footprint realistic in meters, while ensuring minimum visibility when zoomed far out
    const bodyScale = minTokenScale;
    const rotG = createSvgEl('g', {
      transform: 'rotate(' + pos.facingDeg + ') scale(' + bodyScale + ')'
    }, rootG);

    // Facing FOV wedge pointing forward (-Y in SVG)
    createSvgEl('polygon', {
      points: '0,0 -0.62,-1.65 0.62,-1.65',
      fill: accentColor,
      'fill-opacity': isSelected ? '0.20' : '0.11',
      stroke: accentColor,
      'stroke-opacity': '0.35',
      'stroke-width': 0.035,
      'pointer-events': 'none'
    }, rotG);

    // Posture-specific overhead body footprint
    if (c.posture === 'Prone') {
      // Elongated prone soldier (~0.46m wide x 1.35m back from head/weapon)
      createSvgEl('rect', {
        x: -0.23,
        y: -0.10,
        width: 0.46,
        height: 1.32,
        rx: 0.18,
        fill: bodyFill,
        stroke: accentColor,
        'stroke-width': 0.065
      }, rotG);
      // Forward elbows/arms silhouette
      createSvgEl('polygon', {
        points: '-0.22,-0.02 0.22,-0.02 0,-0.46',
        fill: bodyFill,
        stroke: accentColor,
        'stroke-width': 0.05
      }, rotG);
      createSvgEl('circle', {
        cx: 0,
        cy: -0.06,
        r: 0.14,
        fill: accentColor,
        stroke: '#0e1217',
        'stroke-width': 0.04
      }, rotG);
    } else if (c.posture === 'Crouched') {
      // Compact knee-braced silhouette with dashed rear stance arc
      createSvgEl('ellipse', {
        cx: 0,
        cy: 0.08,
        rx: 0.28,
        ry: 0.24,
        fill: bodyFill,
        stroke: accentColor,
        'stroke-width': 0.065,
        'stroke-dasharray': '0.12 0.06'
      }, rotG);
      createSvgEl('ellipse', {
        cx: 0,
        cy: -0.02,
        rx: 0.26,
        ry: 0.15,
        fill: bodyFill,
        stroke: accentColor,
        'stroke-width': 0.06
      }, rotG);
      createSvgEl('circle', {
        cx: 0,
        cy: -0.06,
        r: 0.13,
        fill: accentColor,
        stroke: '#0e1217',
        'stroke-width': 0.04
      }, rotG);
    } else {
      // Standing upright shoulder ellipse + centered head
      createSvgEl('ellipse', {
        cx: 0,
        cy: 0,
        rx: 0.26,
        ry: 0.15,
        fill: bodyFill,
        stroke: accentColor,
        'stroke-width': 0.065
      }, rotG);
      createSvgEl('circle', {
        cx: 0,
        cy: -0.02,
        r: 0.13,
        fill: accentColor,
        stroke: '#0e1217',
        'stroke-width': 0.04
      }, rotG);
    }

    // Centerline facing direction stem + rotatable nose handle
    const handleDist = c.posture === 'Prone' ? 1.15 : 0.95;
    createSvgEl('line', {
      x1: 0,
      y1: -0.15,
      x2: 0,
      y2: -handleDist,
      stroke: accentColor,
      'stroke-width': 0.055,
      'pointer-events': 'none'
    }, rotG);

    if (isSelected) {
      createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: c.posture === 'Prone' ? 0.55 : 0.44,
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': 0.055,
        'stroke-dasharray': '0.14 0.10',
        'pointer-events': 'none'
      }, rotG);
    }

    createSvgEl('circle', {
      cx: 0,
      cy: -handleDist,
      r: isSelected ? 0.17 : 0.12,
      fill: isSelected ? '#38bdf8' : accentColor,
      stroke: '#0e1217',
      'stroke-width': 0.045,
      'data-handle': 'rotate',
      'data-combatant-id': c.id,
      style: 'cursor:grab;'
    }, rotG);

    // Crisp unrotated label underneath token
    const lblY = (c.posture === 'Prone' ? 1.55 : 0.72) * bodyScale + 6 * pxScale;
    const roleTag = isShooter ? ' [S]' : isTarget ? ' [T]' : '';
    const postTag = c.posture === 'Prone' ? ' (P)' : c.posture === 'Crouched' ? ' (C)' : ' (S)';
    const lbl = createSvgEl('text', {
      x: 0,
      y: lblY,
      fill: isSelected ? '#38bdf8' : '#e6edf3',
      'font-size': 10 * pxScale,
      'font-weight': '700',
      'font-family': 'monospace',
      'text-anchor': 'middle',
      'pointer-events': 'none'
    }, rootG);
    lbl.textContent = c.name + postTag + roleTag;
  });

  container.replaceChildren(svg);
  mapViewState.svgEl = svg;
  mapViewState.dbRef = db;

  // Update map header geometry & zoom readout
  const zoomLbl = document.getElementById('map-zoom-label');
  if (zoomLbl) zoomLbl.textContent = Math.round(viewW) + 'm';

  const geoBadge = document.getElementById('map-geometry-badge');
  if (geoBadge && shooter && target && shooter.id !== target.id) {
    const geo = computeShooterTargetGeometry(shooter, target);
    geoBadge.textContent = geo.exactRangeM.toFixed(1) + ' m @ ' + formatDeg(geo.azimuthDeg) + ' • ' + formatAspectLabel(geo.aspect);
  } else if (geoBadge) {
    geoBadge.textContent = 'Select Shooter & Target';
  }

  const syncBtn = document.getElementById('btn-map-sync');
  if (syncBtn) syncBtn.classList.toggle('active', Boolean(mapState.syncGeometry));

  syncMapSelectionBar(db);
}

export function syncMapSelectionBar(db) {
  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  const c = db.combatants.find((x) => x.id === selId) || null;

  const nameEl = document.getElementById('map-sel-name');
  const xEl = document.getElementById('map-sel-x');
  const yEl = document.getElementById('map-sel-y');
  const facEl = document.getElementById('map-sel-facing');
  const posEl = document.getElementById('map-sel-posture');
  const shBtn = document.getElementById('btn-map-set-shooter');
  const tgBtn = document.getElementById('btn-map-set-target');

  if (!c) {
    if (nameEl) nameEl.textContent = 'No Combatant';
    return;
  }
  const pos = c.pos || { xM: 0, yM: 0, facingDeg: 0 };
  if (nameEl) nameEl.textContent = c.name;
  if (xEl && document.activeElement !== xEl) xEl.value = roundTenth(pos.xM).toFixed(1);
  if (yEl && document.activeElement !== yEl) yEl.value = roundTenth(pos.yM).toFixed(1);
  if (facEl && document.activeElement !== facEl) facEl.value = Math.round(pos.facingDeg);
  if (posEl && document.activeElement !== posEl) posEl.value = c.posture;
  if (shBtn) shBtn.classList.toggle('btn-primary', c.id === db.shooterId);
  if (tgBtn) tgBtn.classList.toggle('btn-danger', c.id === db.targetId);
}

export function bindMapInteractions(callbacks) {
  const container = document.getElementById('tactical-map-container');
  const hoverEl = document.getElementById('map-cursor-readout');
  if (!container) return;
  mapViewState.callbacks = callbacks;

  container.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !mapViewState.svgEl || !mapViewState.dbRef) return;
    const worldPt = clientToWorldM(mapViewState.svgEl, e.clientX, e.clientY);
    if (!worldPt) return;

    const handleEl = e.target.closest('[data-handle="rotate"]');
    if (handleEl) {
      e.preventDefault();
      const cid = handleEl.getAttribute('data-combatant-id');
      callbacks.onSelectCombatant?.(cid);
      mapViewState.drag = { mode: 'rotate', combatantId: cid };
      return;
    }

    const tokenEl = e.target.closest('.map-token');
    if (tokenEl) {
      e.preventDefault();
      const cid = tokenEl.getAttribute('data-combatant-id');
      const comb = mapViewState.dbRef.combatants.find((x) => x.id === cid);
      const cx = comb?.pos?.xM || 0;
      const cy = comb?.pos?.yM || 0;
      callbacks.onSelectCombatant?.(cid);
      mapViewState.drag = {
        mode: 'move',
        combatantId: cid,
        offsetX: cx - worldPt.xM,
        offsetY: cy - worldPt.yM
      };
      return;
    }

    // Background drag -> Pan map
    e.preventDefault();
    const mp = mapViewState.dbRef.map;
    container.classList.add('is-panning');
    mapViewState.drag = {
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origCenterX: mp.viewCenterX,
      origCenterY: mp.viewCenterY,
      viewW: mp.viewWidthM,
      rect: container.getBoundingClientRect()
    };
  });

  window.addEventListener('mousemove', (e) => {
    const svg = mapViewState.svgEl;
    const db = mapViewState.dbRef;
    if (!svg || !db) return;

    if (!mapViewState.drag) {
      if (e.target.closest('#tactical-map-container') && hoverEl) {
        const pt = clientToWorldM(svg, e.clientX, e.clientY);
        if (pt) hoverEl.textContent = 'Cursor: (' + roundTenth(pt.xM).toFixed(1) + ', ' + roundTenth(pt.yM).toFixed(1) + ') m';
      }
      return;
    }

    const d = mapViewState.drag;
    if (d.mode === 'pan') {
      const wPx = Math.max(100, d.rect.width);
      const mPerPx = d.viewW / wPx;
      const dxPx = e.clientX - d.startClientX;
      const dyPx = e.clientY - d.startClientY;
      callbacks.onPan?.(d.origCenterX - dxPx * mPerPx, d.origCenterY + dyPx * mPerPx);
      return;
    }

    const worldPt = clientToWorldM(svg, e.clientX, e.clientY);
    if (!worldPt) return;

    if (d.mode === 'move') {
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => Math.round(v / step) * step;
      const nx = roundTenth(snap(worldPt.xM + d.offsetX));
      const ny = roundTenth(snap(worldPt.yM + d.offsetY));
      callbacks.onMoveCombatant?.(d.combatantId, nx, ny);
    } else if (d.mode === 'rotate') {
      const comb = db.combatants.find((x) => x.id === d.combatantId);
      if (!comb || !comb.pos) return;
      const dx = worldPt.xM - comb.pos.xM;
      const dy = worldPt.yM - comb.pos.yM;
      if (Math.hypot(dx, dy) > 0.05) {
        let deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        else deg = Math.round(deg);
        callbacks.onRotateCombatant?.(d.combatantId, deg % 360);
      }
    }
  });

  window.addEventListener('mouseup', () => {
    if (mapViewState.drag) {
      mapViewState.drag = null;
      container.classList.remove('is-panning');
      callbacks.onDragEnd?.();
    }
  });

  container.addEventListener('wheel', (e) => {
    if (!mapViewState.svgEl || !mapViewState.dbRef) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.18 : 1 / 1.18;
    const pivot = clientToWorldM(mapViewState.svgEl, e.clientX, e.clientY);
    callbacks.onZoom?.(factor, pivot);
  }, { passive: false });
}
