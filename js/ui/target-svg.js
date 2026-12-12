import { loadSilhouetteSvg, onSilhouetteRegistryChange } from '../loader.js';
import {
  HUMAN_STANCE_PRESETS,
  getSpeciesSpec,
  getCombatantScale,
  resolveSilhouetteKey,
  getLimbLabel,
  formatHitZoneLabel
} from '../species.js';
import { computeZoneBurnTbsa, computeBurnAreaStats } from '../burns.js';
import { TISSUE_PROPERTIES, parseZRangesAttr } from '../terminal.js';
import { getCachedMeleeWeaponsRef } from './tracker.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const ZONE_PRIORITY = [
  'Head / Cranium',
  'Neck',
  'Thorax (Center Mass)',
  'Thorax / Shoulders',
  'Upper Thorax / Shoulders',
  'Abdomen / Pelvis',
  'Pelvis / Legs',
  'Legs',
  'Legs (Crouched)',
  'Arms / Weapon'
];

const AIM_PRESET_ZONES = {
  center_mass: ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'],
  head: ['Head / Cranium'],
  neck: ['Neck', 'Head / Cranium'],
  pelvis: ['Abdomen / Pelvis', 'Pelvis / Legs', 'Upper Thorax / Shoulders']
};

export const targetViewState = {
  svgEl: null,
  scale: 1,
  previewEl: null,
  renderSeq: 0,
  directMode: false,
  amputatedLimbs: new Set()
};

export function shortHitZoneLabel(zone) {
  if (!zone) return '';
  if (zone.startsWith('Thorax')) return 'Thorax';
  return String(zone).split(' / ')[0].replace(/\s*\([^)]*\)/g, '');
}

function roundTenth(value) {
  return Math.round(value * 10) / 10;
}

export function fmtSigned(n, dec = 1) {
  return (n >= 0 ? '+' : '') + n.toFixed(dec);
}

function createSvgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, val]) => el.setAttribute(k, String(val)));
  if (parent) parent.appendChild(el);
  return el;
}

function resolveAmputatedLimbSet(svgEl, amputatedLimbs = null) {
  if (amputatedLimbs instanceof Set) return amputatedLimbs;
  if (Array.isArray(amputatedLimbs) && amputatedLimbs.length > 0) return new Set(amputatedLimbs);
  if (svgEl && svgEl === targetViewState.svgEl && targetViewState.amputatedLimbs?.size > 0) {
    return targetViewState.amputatedLimbs;
  }
  return null;
}

export function detectHitZoneFromSvg(svgEl, unscaledX, unscaledY, amputatedLimbs = null) {
  const pt = new DOMPoint(unscaledX, unscaledY);
  const ampSet = resolveAmputatedLimbSet(svgEl, amputatedLimbs);

  const shapes = Array.from(svgEl.querySelectorAll('[data-zone]'));
  for (const zone of ZONE_PRIORITY) {
    for (const shape of shapes) {
      const lKey = shape.getAttribute('data-limb') || null;
      if (lKey && ampSet && ampSet.has(lKey)) continue;
      if (shape.getAttribute('data-zone') === zone && typeof shape.isPointInFill === 'function') {
        if (shape.isPointInFill(pt)) {
          return {
            zone: formatHitZoneLabel(zone, lKey),
            rawZone: zone,
            hitLimb: lKey,
            zoneProfile: {
              depthCm: parseFloat(shape.getAttribute('data-depth-cm')),
              skinCm: parseFloat(shape.getAttribute('data-skin-cm')),
              fillTissue: shape.getAttribute('data-fill-tissue') || 'muscle'
            }
          };
        }
      }
    }
  }
  return { zone: 'Miss', rawZone: 'Miss', hitLimb: null, zoneProfile: null };
}

function detectAnatomyFromSvg(svgEl, unscaledX, unscaledY, amputatedLimbs = null) {
  const pt = new DOMPoint(unscaledX, unscaledY);
  const ampSet = resolveAmputatedLimbSet(svgEl, amputatedLimbs);
  const shapes = Array.from(svgEl.querySelectorAll('[data-layer="anatomy"] [data-organ]'));
  const hits = [];
  const seen = new Set();
  for (const shape of shapes) {
    const lKey = shape.getAttribute('data-limb') || null;
    if (lKey && ampSet && ampSet.has(lKey)) continue;
    if (typeof shape.isPointInFill === 'function' && shape.isPointInFill(pt)) {
      const organ = shape.getAttribute('data-organ');
      const tissue = shape.getAttribute('data-tissue') || 'muscle';
      const zRanges = parseZRangesAttr(shape.getAttribute('data-z-ranges'));
      const key = organ + '|' + tissue + '|' + (shape.getAttribute('data-z-ranges') || '');
      if (organ && !seen.has(key)) {
        seen.add(key);
        hits.push({ organ, tissue, zRanges, limbKey: lKey });
      }
    }
  }
  return hits;
}

function sampleCutSegmentOnSvg(svgEl, centerXCm, centerYCm, swingDir, cutLenCm, scale, amputatedLimbs = null) {
  if (!svgEl || !swingDir || !Number.isFinite(cutLenCm) || cutLenCm <= 1.2) {
    const h = detectHitZoneFromSvg(svgEl, centerXCm / scale, -centerYCm / scale, amputatedLimbs);
    const a = h.zone !== 'Miss' ? detectAnatomyFromSvg(svgEl, centerXCm / scale, -centerYCm / scale, amputatedLimbs) : [];
    return {
      hitZone: h.zone,
      hitLimb: h.hitLimb || null,
      zoneProfile: h.zoneProfile,
      anatomyHits: a,
      zonesCrossed: h.zone !== 'Miss' ? [h.zone] : [],
      onBodySegments: h.zone !== 'Miss' ? [{ x1Cm: centerXCm, y1Cm: centerYCm, x2Cm: centerXCm, y2Cm: centerYCm }] : []
    };
  }

  const samples = 17;
  const zonesSet = new Set();
  const organMap = new Map();
  const pts = [];

  for (let i = 0; i < samples; i++) {
    const u = -0.5 + i / (samples - 1);
    const sxCm = centerXCm + u * cutLenCm * swingDir.dx;
    const syCm = centerYCm + u * cutLenCm * swingDir.dy;
    const hz = detectHitZoneFromSvg(svgEl, sxCm / scale, -syCm / scale, amputatedLimbs);
    const onBody = hz.zone !== 'Miss';
    pts.push({ i, u, sxCm, syCm, onBody, hit: hz });
    if (onBody) {
      zonesSet.add(hz.zone);
      const aHits = detectAnatomyFromSvg(svgEl, sxCm / scale, -syCm / scale, amputatedLimbs);
      aHits.forEach((ah) => {
        const key = ah.organ + '|' + ah.tissue;
        if (!organMap.has(key)) organMap.set(key, ah);
      });
    }
  }

  // Group contiguous on-body sample runs into visual laceration segments
  const onBodySegments = [];
  let curStart = null;
  let prevHit = null;
  pts.forEach((p) => {
    if (p.onBody) {
      if (!curStart) curStart = p;
      prevHit = p;
    } else if (curStart) {
      onBodySegments.push({ x1Cm: curStart.sxCm, y1Cm: curStart.syCm, x2Cm: prevHit.sxCm, y2Cm: prevHit.syCm });
      curStart = null;
      prevHit = null;
    }
  });
  if (curStart && prevHit) {
    onBodySegments.push({ x1Cm: curStart.sxCm, y1Cm: curStart.syCm, x2Cm: prevHit.sxCm, y2Cm: prevHit.syCm });
  }

  // Pick center sample if on body, otherwise nearest on-body sample along the cut
  const centerIdx = Math.floor(samples / 2);
  let primaryPt = pts[centerIdx];
  if (!primaryPt.onBody) {
    let bestDist = Infinity;
    pts.forEach((p) => {
      if (p.onBody && Math.abs(p.u) < bestDist) {
        bestDist = Math.abs(p.u);
        primaryPt = p;
      }
    });
  }

  return {
    hitZone: primaryPt.hit.zone,
    hitLimb: primaryPt.hit.hitLimb || null,
    zoneProfile: primaryPt.hit.zoneProfile,
    anatomyHits: [...organMap.values()],
    zonesCrossed: [...zonesSet],
    onBodySegments
  };
}

function resolvePresetAimPointFromSvg(silhouetteLayer, preset, scale) {
  if (preset === 'origin') {
    return { xCm: 0, yCm: 0 };
  }

  const candidateZones = AIM_PRESET_ZONES[preset];
  if (!candidateZones) {
    return { xCm: 0, yCm: 0 };
  }

  const shapes = Array.from(silhouetteLayer.querySelectorAll('[data-zone]'));
  for (const zone of candidateZones) {
    const matching = shapes.filter((s) => s.getAttribute('data-zone') === zone);
    if (matching.length === 0) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    matching.forEach((shape) => {
      const box = shape.getBBox();
      minX = Math.min(minX, box.x);
      minY = Math.min(minY, box.y);
      maxX = Math.max(maxX, box.x + box.width);
      maxY = Math.max(maxY, box.y + box.height);
    });

    if (Number.isFinite(minX)) {
      return {
        xCm: roundTenth(((minX + maxX) / 2) * scale),
        yCm: roundTenth(-((minY + maxY) / 2) * scale)
      };
    }
  }

  return { xCm: 0, yCm: 0 };
}

function buildReticleGroup(parent, halfSpan, isPreview) {
  const stroke = isPreview ? 'rgba(56, 189, 248, 0.55)' : '#38bdf8';
  const strokeWidth = Math.max(1.2, halfSpan * 0.008);
  const gap = halfSpan * 0.016;
  const arm = halfSpan * 0.09;
  const ringR = halfSpan * 0.045;

  const groupAttrs = { 'pointer-events': 'none' };
  if (isPreview) {
    groupAttrs.display = 'none';
  }
  const g = createSvgEl('g', groupAttrs, parent);

  const ringAttrs = {
    cx: 0,
    cy: 0,
    r: ringR,
    fill: 'none',
    stroke,
    'stroke-width': strokeWidth
  };
  if (isPreview) {
    ringAttrs['stroke-dasharray'] = `${halfSpan * 0.02} ${halfSpan * 0.015}`;
  }
  createSvgEl('circle', ringAttrs, g);

  const segments = [
    [-arm, 0, -gap, 0],
    [gap, 0, arm, 0],
    [0, -arm, 0, -gap],
    [0, gap, 0, arm]
  ];
  segments.forEach(([x1, y1, x2, y2]) => {
    createSvgEl('line', { x1, y1, x2, y2, stroke, 'stroke-width': strokeWidth }, g);
  });

  if (!isPreview) {
    createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(0.8, halfSpan * 0.007), fill: stroke }, g);
  }
  return g;
}

function clientPointToTargetCm(svgEl, clientX, clientY) {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null;
  const svgPt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return {
    xCm: roundTenth(svgPt.x),
    yCm: roundTenth(-svgPt.y)
  };
}

export function bindTargetInteraction(onSelectAimPoint) {
  const container = document.getElementById('target-svg-container');
  const hoverEl = document.getElementById('target-hover-readout');
  if (!container) return;

  container.addEventListener('mousemove', (e) => {
    const { svgEl, scale, previewEl } = targetViewState;
    if (!svgEl) return;
    const pt = clientPointToTargetCm(svgEl, e.clientX, e.clientY);
    if (!pt) return;

    if (previewEl) {
      previewEl.setAttribute('transform', 'translate(' + pt.xCm + ' ' + (-pt.yCm) + ')');
      previewEl.removeAttribute('display');
    }
    if (hoverEl) {
      const amp = targetViewState.amputatedLimbs;
      const { zone } = detectHitZoneFromSvg(svgEl, pt.xCm / scale, -pt.yCm / scale, amp);
      const hits = zone !== 'Miss' ? detectAnatomyFromSvg(svgEl, pt.xCm / scale, -pt.yCm / scale, amp) : [];
      const organNames = [...new Set(hits.map((h) => h.organ))];
      const organStr = organNames.length > 0 ? ' [' + organNames.join(', ') + ']' : '';
      hoverEl.textContent = 'Cursor: (' + fmtSigned(pt.xCm) + ', ' + fmtSigned(pt.yCm) + ') cm • ' + zone + organStr;
    }
  });

  container.addEventListener('mouseleave', () => {
    if (targetViewState.previewEl) {
      targetViewState.previewEl.setAttribute('display', 'none');
    }
    if (hoverEl) {
      hoverEl.textContent = targetViewState.directMode ? 'Click target to place shot' : 'Click target to set aim point';
    }
  });

  container.addEventListener('click', (e) => {
    const { svgEl } = targetViewState;
    if (!svgEl) return;
    const pt = clientPointToTargetCm(svgEl, e.clientX, e.clientY);
    if (!pt) return;
    onSelectAimPoint(pt.xCm, pt.yCm);
  });
}

export function syncAimControls(aimPoint) {
  const presetSel = document.getElementById('aim-preset-select');
  const xInput = document.getElementById('aim-x-input');
  const yInput = document.getElementById('aim-y-input');
  if (!aimPoint) return;

  if (presetSel) {
    presetSel.value = aimPoint.preset || 'center_mass';
  }
  if (xInput && document.activeElement !== xInput) {
    xInput.value = Number(aimPoint.xCm || 0).toFixed(1);
  }
  if (yInput && document.activeElement !== yInput) {
    yInput.value = Number(aimPoint.yCm || 0).toFixed(1);
  }
}

export async function renderTargetSVG(
  coordsInput,
  targetCombatant,
  aspect,
  aimPoint,
  showAnatomy = false,
  directMode = false,
  selectedShotIdx = 0,
  onSelectShot = null,
  patternPois = null,
  meleeOverlay = null,
  targetOptions = null
) {
  const seq = ++targetViewState.renderSeq;
  const container = document.getElementById('target-svg-container');
  const postureBadge = document.getElementById('target-posture-badge');
  const stanceSelect = document.getElementById('target-stance-select');
  const simMode = targetOptions?.simMode || (meleeOverlay && !directMode ? 'melee' : 'full');
  const spSpec = getSpeciesSpec(targetCombatant);
  const silKey = resolveSilhouetteKey({
    combatant: targetCombatant,
    simMode,
    meleeWeapons: targetOptions?.meleeWeapons || getCachedMeleeWeaponsRef()
  });
  const heightCm = targetCombatant && Number.isFinite(targetCombatant.heightCm) ? targetCombatant.heightCm : spSpec.refHeightCm;
  const scale = getCombatantScale(targetCombatant);
  const viewAspect = aspect || 'front';

  if (postureBadge) {
    postureBadge.textContent = silKey.stanceLabel + ' (' + Math.round(heightCm) + 'cm)';
  }
  if (stanceSelect) {
    if (stanceSelect.options.length === 0) {
      Object.entries(HUMAN_STANCE_PRESETS).forEach(([k, s]) => stanceSelect.add(new Option(s.label, k)));
    }
    stanceSelect.classList.toggle('hidden', spSpec.isAnimal);
    if (!spSpec.isAnimal && targetCombatant && document.activeElement !== stanceSelect) {
      stanceSelect.value = targetCombatant.stance || 'auto';
    }
  }

  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.classList.toggle('show-anatomy', Boolean(showAnatomy));
  const gridLayer = createSvgEl('g', {}, svgEl);
  const silhouetteLayer = createSvgEl(
    'g',
    { class: 'silhouette-layer', transform: 'scale(' + scale + ')', fill: '#3b4654', stroke: '#68788c', 'stroke-width': '1.2', opacity: '0.9' },
    svgEl
  );
  const overlayLayer = createSvgEl('g', {}, svgEl);

  const innerSvg = await loadSilhouetteSvg(silKey.pathPrefix, viewAspect);
  if (seq !== targetViewState.renderSeq) return null;
  silhouetteLayer.innerHTML = innerSvg;
  container.replaceChildren(svgEl);

  const amputatedLimbs = new Set(targetCombatant?.medical?.amputatedLimbs || []);
  targetViewState.amputatedLimbs = amputatedLimbs;
  const stumpAnchors = new Map();
  if (amputatedLimbs.size > 0) {
    silhouetteLayer.querySelectorAll('[data-limb]').forEach((el) => {
      const lKey = el.getAttribute('data-limb');
      if (!lKey || !amputatedLimbs.has(lKey)) return;
      el.setAttribute('display', 'none');
      const rawStump = el.getAttribute('data-stump');
      if (rawStump && !stumpAnchors.has(lKey)) {
        const parts = rawStump.split(',').map((s) => parseFloat(s.trim()));
        if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          stumpAnchors.set(lKey, { x: parts[0] * scale, y: parts[1] * scale, label: getLimbLabel(lKey) });
        }
      }
    });
  }

  const resolvedAim = directMode
    ? { xCm: 0, yCm: 0 }
    : (aimPoint && aimPoint.preset && aimPoint.preset !== 'custom'
        ? resolvePresetAimPointFromSvg(silhouetteLayer, aimPoint.preset, scale)
        : {
            xCm: aimPoint && Number.isFinite(aimPoint.xCm) ? aimPoint.xCm : 0,
            yCm: aimPoint && Number.isFinite(aimPoint.yCm) ? aimPoint.yCm : 0
          });

  const rawList = !coordsInput ? [] : (Array.isArray(coordsInput) ? coordsInput : [coordsInput]);
  const coordsList = rawList.filter((c) => c && Number.isFinite(c.xCm) && Number.isFinite(c.yCm));

  let maxImpactSpan = 0;
  const shotPositions = coordsList.map((c) => {
    const ix = resolvedAim.xCm + c.xCm;
    const iy = resolvedAim.yCm + c.yCm;
    maxImpactSpan = Math.max(maxImpactSpan, Math.abs(ix) + 35, Math.abs(iy) + 35);
    return { relX: c.xCm, relY: c.yCm, impactXCm: ix, impactYCm: iy };
  });

  const minSpan = (spSpec.key === 'horse' || (spSpec.key === 'bear' && silKey.posture === 'Reared')) ? 140 : 110;
  const maxOffset = Math.max(
    minSpan,
    Math.abs(resolvedAim.xCm) + 35,
    Math.abs(resolvedAim.yCm) + 35,
    maxImpactSpan
  );
  const halfSpan = Math.ceil(maxOffset / 50) * 50;
  const step = halfSpan <= 150 ? 50 : halfSpan <= 350 ? 100 : 250;
  svgEl.setAttribute('viewBox', (-halfSpan) + ' ' + (-halfSpan) + ' ' + (halfSpan * 2) + ' ' + (halfSpan * 2));

  for (let v = -halfSpan; v <= halfSpan; v += step) {
    const isAxis = v === 0;
    const stroke = isAxis ? '#374151' : '#1e2530';
    const width = isAxis ? 1.4 : 1;
    createSvgEl('line', { x1: v, y1: -halfSpan, x2: v, y2: halfSpan, stroke, 'stroke-width': width }, gridLayer);
    createSvgEl('line', { x1: -halfSpan, y1: v, x2: halfSpan, y2: v, stroke, 'stroke-width': width }, gridLayer);
    if (v !== 0 && Math.abs(v) < halfSpan) {
      const tx = createSvgEl('text', {
        x: v,
        y: halfSpan - 6,
        fill: '#6e7681',
        'font-size': halfSpan * 0.065,
        'text-anchor': 'middle',
        'font-family': 'monospace'
      }, gridLayer);
      tx.textContent = String(v);
      const ty = createSvgEl('text', {
        x: -halfSpan + 6,
        y: -v + 3,
        fill: '#6e7681',
        'font-size': halfSpan * 0.065,
        'text-anchor': 'start',
        'font-family': 'monospace'
      }, gridLayer);
      ty.textContent = String(v);
    }
  }

  const safeIdx = Math.min(Math.max(0, selectedShotIdx), Math.max(0, shotPositions.length - 1));
  const hasPatterns = Array.isArray(patternPois) && patternPois.length > 0;
  if (hasPatterns) {
    if (patternPois.length > 1) {
      const poiPts = patternPois
        .map((p) => (resolvedAim.xCm + p.xCm) + ',' + (-(resolvedAim.yCm + p.yCm)))
        .join(' ');
      createSvgEl('polyline', {
        points: poiPts,
        fill: 'none',
        stroke: 'rgba(217, 155, 56, 0.5)',
        'stroke-width': Math.max(1, halfSpan * 0.007),
        'stroke-dasharray': `${halfSpan * 0.025} ${halfSpan * 0.018}`,
        'pointer-events': 'none'
      }, overlayLayer);
    }
    patternPois.forEach((poi) => {
      const px = resolvedAim.xCm + poi.xCm;
      const py = -(resolvedAim.yCm + poi.yCm);
      const r70 = Math.max(2, (poi.patternSigmaCm || 0) * 1.515);
      createSvgEl('circle', {
        cx: px,
        cy: py,
        r: r70,
        fill: 'none',
        stroke: 'rgba(217, 155, 56, 0.38)',
        'stroke-width': Math.max(1, halfSpan * 0.006),
        'stroke-dasharray': `${halfSpan * 0.03} ${halfSpan * 0.02}`,
        'pointer-events': 'none'
      }, overlayLayer);
      const arm = halfSpan * 0.028;
      createSvgEl('line', { x1: px - arm, y1: py, x2: px + arm, y2: py, stroke: 'rgba(217, 155, 56, 0.65)', 'stroke-width': Math.max(1, halfSpan * 0.006), 'pointer-events': 'none' }, overlayLayer);
      createSvgEl('line', { x1: px, y1: py - arm, x2: px, y2: py + arm, stroke: 'rgba(217, 155, 56, 0.65)', 'stroke-width': Math.max(1, halfSpan * 0.006), 'pointer-events': 'none' }, overlayLayer);
    });
  } else if (!directMode && shotPositions.length === 1 && Math.hypot(shotPositions[0].relX, shotPositions[0].relY) > 2) {
    const isRedir = Boolean(meleeOverlay?.redirected);
    createSvgEl('line', {
      x1: resolvedAim.xCm,
      y1: -resolvedAim.yCm,
      x2: shotPositions[0].impactXCm,
      y2: -shotPositions[0].impactYCm,
      stroke: isRedir ? '#38bdf8' : 'rgba(230, 237, 243, 0.25)',
      'stroke-width': isRedir ? Math.max(1.5, halfSpan * 0.01) : Math.max(1, halfSpan * 0.006),
      'stroke-dasharray': `${halfSpan * 0.02} ${halfSpan * 0.015}`,
      'pointer-events': 'none'
    }, overlayLayer);
  } else if (shotPositions.length > 1) {
    const pts = shotPositions.map((p) => p.impactXCm + ',' + (-p.impactYCm)).join(' ');
    createSvgEl('polyline', {
      points: pts,
      fill: 'none',
      stroke: 'rgba(217, 155, 56, 0.45)',
      'stroke-width': Math.max(1, halfSpan * 0.007),
      'stroke-dasharray': `${halfSpan * 0.025} ${halfSpan * 0.018}`,
      'pointer-events': 'none'
    }, overlayLayer);
  }

  const previewEl = buildReticleGroup(overlayLayer, halfSpan, true);
  if (!directMode) {
    const reticleEl = buildReticleGroup(overlayLayer, halfSpan, false);
    reticleEl.setAttribute('transform', 'translate(' + resolvedAim.xCm + ' ' + (-resolvedAim.yCm) + ')');
  }

  if (meleeOverlay && meleeOverlay.swingDir) {
    const sd = meleeOverlay.swingDir;
    const ax = resolvedAim.xCm;
    const ay = -resolvedAim.yCm;
    const halfLen = 28;
    const x1 = ax - sd.dx * halfLen;
    const y1 = ay + sd.dy * halfLen;
    const x2 = ax + sd.dx * halfLen;
    const y2 = ay - sd.dy * halfLen;
    createSvgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: '#f0ad4e',
      'stroke-width': Math.max(1.8, halfSpan * 0.012),
      'stroke-dasharray': `${halfSpan * 0.03} ${halfSpan * 0.018}`,
      'pointer-events': 'none'
    }, overlayLayer);
    const arrowLen = 7;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const a1x = x2 - arrowLen * Math.cos(ang - 0.5);
    const a1y = y2 - arrowLen * Math.sin(ang - 0.5);
    const a2x = x2 - arrowLen * Math.cos(ang + 0.5);
    const a2y = y2 - arrowLen * Math.sin(ang + 0.5);
    createSvgEl('polygon', {
      points: `${x2.toFixed(1)},${y2.toFixed(1)} ${a1x.toFixed(1)},${a1y.toFixed(1)} ${a2x.toFixed(1)},${a2y.toFixed(1)}`,
      fill: '#f0ad4e',
      'pointer-events': 'none'
    }, overlayLayer);
  }

  const cutSpec = meleeOverlay?.cutSpec || null;
  const bluntSpec = meleeOverlay?.bluntSpec || null;
  const burnSpec = meleeOverlay?.burnSpec || null;

  // Preview slash bar when aiming a cut (before click / before strike)
  if (cutSpec && cutSpec.lenCm > 1.2 && meleeOverlay?.swingDir && shotPositions.length === 0) {
    const sd = meleeOverlay.swingDir;
    const cl = cutSpec.lenCm;
    const ax = resolvedAim.xCm;
    const ay = -resolvedAim.yCm;
    const x1 = ax - (cl * 0.5) * sd.dx;
    const y1 = ay + (cl * 0.5) * sd.dy;
    const x2 = ax + (cl * 0.5) * sd.dx;
    const y2 = ay - (cl * 0.5) * sd.dy;
    createSvgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: '#ff807c',
      'stroke-width': Math.max(2.6, halfSpan * 0.018),
      'stroke-linecap': 'round',
      'stroke-opacity': '0.75',
      'pointer-events': 'none'
    }, overlayLayer);
    const px = -sd.dy * 2.5;
    const py = -sd.dx * 2.5;
    createSvgEl('line', { x1: x1 - px, y1: y1 - py, x2: x1 + px, y2: y1 + py, stroke: '#fde047', 'stroke-width': 1.4, 'pointer-events': 'none' }, overlayLayer);
    createSvgEl('line', { x1: x2 - px, y1: y2 - py, x2: x2 + px, y2: y2 + py, stroke: '#fde047', 'stroke-width': 1.4, 'pointer-events': 'none' }, overlayLayer);
    const lbl = createSvgEl('text', {
      x: ax + 4,
      y: ay - 8,
      fill: '#fde047',
      'font-size': halfSpan * 0.062,
      'font-weight': '700',
      'font-family': 'monospace',
      'pointer-events': 'none'
    }, overlayLayer);
    lbl.textContent = cl.toFixed(0) + ' cm Cut Path';
  }

  const shotInfos = shotPositions.map((pos) => {
    if (cutSpec && cutSpec.lenCm > 1.2 && meleeOverlay?.swingDir) {
      const cutSample = sampleCutSegmentOnSvg(svgEl, pos.impactXCm, pos.impactYCm, meleeOverlay.swingDir, cutSpec.lenCm, scale, amputatedLimbs);
      return {
        hitZone: cutSample.hitZone,
        hitLimb: cutSample.hitLimb || null,
        zoneProfile: cutSample.zoneProfile,
        anatomyHits: cutSample.anatomyHits,
        zonesCrossed: cutSample.zonesCrossed,
        onBodySegments: cutSample.onBodySegments,
        impactXCm: pos.impactXCm,
        impactYCm: pos.impactYCm,
        marker: null
      };
    }
    const hitInfo = detectHitZoneFromSvg(svgEl, pos.impactXCm / scale, -pos.impactYCm / scale, amputatedLimbs);
    const hitZone = hitInfo.zone;
    const hitLimb = hitInfo.hitLimb || null;
    const zoneProfile = hitInfo.zoneProfile;
    const anatomyHits = hitZone !== 'Miss' ? detectAnatomyFromSvg(svgEl, pos.impactXCm / scale, -pos.impactYCm / scale, amputatedLimbs) : [];
    return {
      hitZone,
      hitLimb,
      zoneProfile,
      anatomyHits,
      zonesCrossed: hitZone !== 'Miss' ? [hitZone] : [],
      onBodySegments: [],
      impactXCm: pos.impactXCm,
      impactYCm: pos.impactYCm,
      marker: null
    };
  });

  if (stumpAnchors.size > 0) {
    const sr = Math.max(2.6, 3.6 * scale);
    const xArm = sr * 0.6;
    stumpAnchors.forEach((st) => {
      createSvgEl('circle', {
        cx: st.x,
        cy: st.y,
        r: sr,
        fill: '#7f1d1d',
        'fill-opacity': '0.92',
        stroke: '#ef4444',
        'stroke-width': Math.max(1.2, 1.5 * scale),
        'pointer-events': 'none'
      }, overlayLayer);
      createSvgEl('line', {
        x1: st.x - xArm,
        y1: st.y - xArm,
        x2: st.x + xArm,
        y2: st.y + xArm,
        stroke: '#fca5a5',
        'stroke-width': Math.max(1.0, 1.2 * scale),
        'pointer-events': 'none'
      }, overlayLayer);
      createSvgEl('line', {
        x1: st.x - xArm,
        y1: st.y + xArm,
        x2: st.x + xArm,
        y2: st.y - xArm,
        stroke: '#fca5a5',
        'stroke-width': Math.max(1.0, 1.2 * scale),
        'pointer-events': 'none'
      }, overlayLayer);
    });
  }

  // Render body-clipped thermal burn area overlay now that struck zone(s) are known
  if (burnSpec) {
    const resolvedBurnZone = burnSpec.hitZone || shotInfos[0]?.hitZone || 'Thorax (Center Mass)';
    const covMode = burnSpec.coverageMode || 'region';
    const bTbsa = Number(burnSpec.tbsaPct ?? computeZoneBurnTbsa(resolvedBurnZone, covMode, burnSpec.customTbsaPct));
    const stats = computeBurnAreaStats(bTbsa, targetCombatant);
    const bArea = Number(burnSpec.burnAreaCm2 || stats.burnAreaCm2);
    const bRad = Math.max(2.5, Number(burnSpec.patchRadiusCm || stats.burnPatchRadiusCm || 8));
    const bCx = Number.isFinite(burnSpec.impactXCm) ? burnSpec.impactXCm : (shotPositions[0]?.impactXCm ?? 0);
    const bCy = Number.isFinite(burnSpec.impactYCm) ? burnSpec.impactYCm : (shotPositions[0]?.impactYCm ?? 33);

    if (resolvedBurnZone !== 'Miss' || covMode === 'whole_facing' || covMode === 'custom') {
      const clipId = 'target-sil-clip-' + seq;
      const defs = createSvgEl('defs', {}, svgEl);
      const clipPath = createSvgEl('clipPath', { id: clipId }, defs);
      const clipScaleG = createSvgEl('g', { transform: 'scale(' + scale + ')' }, clipPath);
      silhouetteLayer.querySelectorAll('[data-zone]').forEach((sh) => {
        const lKey = sh.getAttribute('data-limb');
        if (lKey && amputatedLimbs.has(lKey)) return;
        clipScaleG.appendChild(sh.cloneNode(false));
      });

      const isShieldedBurn = burnSpec.stoppedBy === 'armor' && (burnSpec.degree || 0) === 0;
      const burnFill = isShieldedBurn ? '#3fb950' : (burnSpec.degree >= 3 ? '#dc2626' : '#f97316');
      const burnStroke = isShieldedBurn ? '#3fb950' : '#fb923c';
      const burnLayer = createSvgEl('g', { 'clip-path': 'url(#' + clipId + ')', 'pointer-events': 'none' }, overlayLayer);

      if (covMode === 'whole_facing' || bTbsa >= 22) {
        const wholeGroup = createSvgEl('g', { transform: 'scale(' + scale + ')' }, burnLayer);
        silhouetteLayer.querySelectorAll('[data-zone]').forEach((sh) => {
          const lKey = sh.getAttribute('data-limb');
          if (lKey && amputatedLimbs.has(lKey)) return;
          const cl = sh.cloneNode(false);
          cl.setAttribute('fill', burnFill);
          cl.setAttribute('fill-opacity', burnSpec.preview ? '0.22' : (burnSpec.degree >= 3 ? '0.56' : '0.42'));
          cl.setAttribute('stroke', '#fde047');
          cl.setAttribute('stroke-width', '1.4');
          wholeGroup.appendChild(cl);
        });
      } else if (covMode === 'aspect' && resolvedBurnZone !== 'Miss') {
        const aspectGroup = createSvgEl('g', { transform: 'scale(' + scale + ')' }, burnLayer);
        silhouetteLayer.querySelectorAll('[data-zone]').forEach((sh) => {
          const lKey = sh.getAttribute('data-limb') || null;
          if (lKey && amputatedLimbs.has(lKey)) return;
          const rawZ = sh.getAttribute('data-zone');
          const fmtZ = formatHitZoneLabel(rawZ, lKey);
          if (rawZ === resolvedBurnZone || fmtZ === resolvedBurnZone) {
            const cl = sh.cloneNode(false);
            cl.setAttribute('fill', burnFill);
            cl.setAttribute('fill-opacity', burnSpec.preview ? '0.28' : '0.58');
            cl.setAttribute('stroke', '#fde047');
            cl.setAttribute('stroke-width', '1.6');
            aspectGroup.appendChild(cl);
          }
        });
      } else {
        createSvgEl('circle', {
          cx: bCx,
          cy: -bCy,
          r: bRad,
          fill: burnFill,
          'fill-opacity': burnSpec.preview ? '0.24' : '0.52'
        }, burnLayer);
      }

      if (covMode !== 'whole_facing' && bTbsa < 22 && covMode !== 'aspect') {
        createSvgEl('circle', {
          cx: bCx,
          cy: -bCy,
          r: bRad,
          fill: 'none',
          stroke: burnStroke,
          'stroke-width': Math.max(1.3, halfSpan * 0.009),
          'stroke-dasharray': burnSpec.preview ? `${halfSpan * 0.03} ${halfSpan * 0.02}` : 'none',
          'pointer-events': 'none'
        }, overlayLayer);
      }

      const burnTag = createSvgEl('text', {
        x: Math.min(halfSpan - 8, Math.max(-halfSpan + 8, bCx + (covMode === 'whole_facing' || covMode === 'aspect' ? 22 : bRad + 5))),
        y: Math.max(-halfSpan + 14, -bCy - (covMode === 'whole_facing' ? 35 : 4)),
        fill: isShieldedBurn ? '#9be9a8' : '#fde047',
        'font-size': halfSpan * 0.062,
        'font-weight': '700',
        'font-family': 'monospace',
        'pointer-events': 'none'
      }, overlayLayer);
      burnTag.textContent = bTbsa > 0 ? (bTbsa.toFixed(1) + '% TBSA (~' + bArea + ' cm²)') : 'Thermal Shielded';
    }
  }

  // Render non-selected shots first, then selected shot on top so labels remain legible
  const drawOrder = shotInfos.map((_, i) => i).filter((i) => i !== safeIdx);
  if (shotInfos.length > 0) drawOrder.push(safeIdx);

  const showNumbers = shotInfos.length > 1 && shotInfos.length <= 16;
  const isDense = shotInfos.length > 40;

  drawOrder.forEach((idx) => {
    const info = shotInfos[idx];
    const isMulti = shotInfos.length > 1;
    const isSelected = isMulti && idx === safeIdx;
    const dotColor = info.hitZone !== 'Miss' ? '#ff4d4d' : '#f0ad4e';
    const g = createSvgEl('g', {
      class: 'target-shot-marker',
      'data-shot-idx': String(idx),
      style: isMulti ? 'cursor:pointer;' : 'pointer-events:none;'
    }, overlayLayer);

    if (isMulti) {
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        if (onSelectShot) onSelectShot(idx);
      });
    }

    const haloR = halfSpan * (isSelected ? 0.065 : isDense ? 0.018 : isMulti ? 0.040 : 0.055);
    const coreR = halfSpan * (isDense && !isSelected ? 0.009 : isMulti ? 0.020 : 0.025);

    const halo = createSvgEl('circle', {
      cx: info.impactXCm,
      cy: -info.impactYCm,
      r: haloR,
      fill: isSelected ? '#38bdf8' : dotColor,
      'fill-opacity': (cutSpec || burnSpec) ? '0' : (isSelected ? '0.35' : (isDense ? '0.22' : '0.35')),
      stroke: (isSelected && !cutSpec && !burnSpec) ? '#38bdf8' : 'none',
      'stroke-width': (isSelected && !cutSpec && !burnSpec) ? Math.max(1.2, halfSpan * 0.008) : 0
    }, g);

    const core = createSvgEl('circle', {
      cx: info.impactXCm,
      cy: -info.impactYCm,
      r: (cutSpec || burnSpec) ? 1.5 : coreR,
      fill: dotColor,
      'fill-opacity': cutSpec ? '0' : burnSpec ? '0.25' : '1',
      stroke: isDense && !isSelected ? 'rgba(255,255,255,0.45)' : '#fff',
      'stroke-opacity': (cutSpec || burnSpec) ? '0' : '1',
      'stroke-width': Math.max(isDense ? 0.5 : 1, halfSpan * (isDense ? 0.003 : 0.006))
    }, g);

    if (cutSpec && cutSpec.lenCm > 1.2 && meleeOverlay?.swingDir) {
      const sd = meleeOverlay.swingDir;
      const cl = cutSpec.lenCm;
      const cx = info.impactXCm;
      const cy = -info.impactYCm;
      const x1 = cx - (cl * 0.5) * sd.dx;
      const y1 = cy + (cl * 0.5) * sd.dy;
      const x2 = cx + (cl * 0.5) * sd.dx;
      const y2 = cy - (cl * 0.5) * sd.dy;
      const bladeGuide = createSvgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: 'rgba(253, 224, 71, 0.55)',
        'stroke-width': Math.max(1.4, halfSpan * 0.01),
        'stroke-dasharray': `${halfSpan * 0.02} ${halfSpan * 0.014}`,
        'stroke-linecap': 'round'
      }, g);
      const px = -sd.dy * 2.5;
      const py = -sd.dx * 2.5;
      createSvgEl('line', { x1: x1 - px, y1: y1 - py, x2: x1 + px, y2: y1 + py, stroke: '#fde047', 'stroke-width': 1.3 }, g);
      createSvgEl('line', { x1: x2 - px, y1: y2 - py, x2: x2 + px, y2: y2 + py, stroke: '#fde047', 'stroke-width': 1.3 }, g);
      const cutSegEls = (info.onBodySegments || []).map((seg) =>
        createSvgEl('line', {
          x1: seg.x1Cm,
          y1: -seg.y1Cm,
          x2: seg.x2Cm,
          y2: -seg.y2Cm,
          stroke: info.hitZone === 'Miss' ? '#f0ad4e' : '#ff3b30',
          'stroke-width': Math.max(2.8, halfSpan * 0.022),
          'stroke-linecap': 'round',
          'stroke-opacity': '0.92'
        }, g)
      );
      const lbl = createSvgEl('text', {
        x: Math.min(halfSpan - 10, Math.max(-halfSpan + 10, x2 + 4)),
        y: Math.max(-halfSpan + 14, y2 - 4),
        fill: '#ffb3b8',
        'font-size': halfSpan * 0.062,
        'font-weight': '700',
        'font-family': 'monospace'
      }, g);
      lbl.textContent = cl.toFixed(0) + ' cm Cut' + (info.zonesCrossed.length > 1 ? ' (' + info.zonesCrossed.length + ' zones)' : '');
      info.cutVisual = { bladeGuide, cutSegEls };
    } else if (bluntSpec) {
      const bRad = Math.max(2.5, Math.sqrt(Math.max(1, Number(bluntSpec.areaCm2) || 12) / Math.PI));
      const bRing = createSvgEl('circle', {
        cx: info.impactXCm,
        cy: -info.impactYCm,
        r: bRad,
        fill: info.hitZone === 'Miss' ? 'rgba(240, 173, 78, 0.14)' : 'rgba(255, 77, 77, 0.22)',
        stroke: info.hitZone === 'Miss' ? '#f0ad4e' : '#ff6b6b',
        'stroke-width': Math.max(1.5, halfSpan * 0.011)
      }, g);
      info.bluntRing = bRing;
    }

    if (showNumbers || isSelected) {
      const numLbl = createSvgEl('text', {
        x: info.impactXCm + halfSpan * 0.032,
        y: -info.impactYCm - halfSpan * 0.024,
        fill: isSelected ? '#38bdf8' : '#e6edf3',
        'font-size': halfSpan * 0.068,
        'font-weight': '700',
        'font-family': 'monospace',
        'pointer-events': 'none'
      }, g);
      numLbl.textContent = String(idx + 1);
    }

    info.marker = { halo, core, isSelected, cutVisual: info.cutVisual || null, bluntRing: info.bluntRing || null };
  });

  targetViewState.svgEl = svgEl;
  targetViewState.scale = scale;
  targetViewState.previewEl = previewEl;
  targetViewState.directMode = Boolean(directMode);

  const primary = shotInfos[safeIdx] || { hitZone: null, hitLimb: null, zoneProfile: null, anatomyHits: [], zonesCrossed: [], impactXCm: null, impactYCm: null };
  return {
    hitZone: primary.hitZone,
    hitLimb: primary.hitLimb || null,
    zoneProfile: primary.zoneProfile,
    anatomyHits: primary.anatomyHits,
    zonesCrossed: primary.zonesCrossed || [],
    aimXCm: resolvedAim.xCm,
    aimYCm: resolvedAim.yCm,
    impactXCm: primary.impactXCm,
    impactYCm: primary.impactYCm,
    shotInfos
  };
}

export function renderWoundProfileSVG(terminal, hitZone, containerId = 'wound-profile-svg') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 600 150');

  if (!terminal) {
    const msg = createSvgEl('text', {
      x: 300,
      y: 79,
      fill: '#6e7681',
      'font-size': 12,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    msg.textContent = hitZone === 'Miss'
      ? 'Target Missed — no tissue penetration'
      : 'Standby — simulate or place a shot to compute wound channel';
    container.replaceChildren(svg);
    return;
  }

  const barriers = [];
  const covList = Array.isArray(terminal.coverResults) && terminal.coverResults.length > 0
    ? terminal.coverResults
    : (terminal.coverResult ? [terminal.coverResult] : []);
  covList.forEach((c) => barriers.push(Object.assign({ kind: 'Cover' }, c)));
  if (terminal.armorResult) barriers.push(Object.assign({ kind: 'Armor' }, terminal.armorResult));

  const barrierZoneW = barriers.length * 46;
  const left = 24 + barrierZoneW;
  const plotW = 558 - barrierZoneW;
  const top = 22;
  const plotH = 100;
  const cy = top + plotH * 0.5;
  const maxDepthCm = Math.max(8, terminal.totalDepthCm * 1.04);
  const halfMaxRadCm = Math.max(8, terminal.maxTempCavityCm * 0.56);
  const toX = (dCm) => left + (dCm / maxDepthCm) * plotW;
  const toDy = (rCm) => Math.min(plotH * 0.48, (rCm / halfMaxRadCm) * (plotH * 0.46));

  // Draw Cover & Armor barrier slabs at entry (left of 0 cm body entry)
  barriers.forEach((b, idx) => {
    const bx = 20 + idx * 46;
    const bw = 40;
    createSvgEl('rect', {
      x: bx,
      y: top,
      width: bw,
      height: plotH,
      fill: b.color || '#475569',
      'fill-opacity': '0.45',
      stroke: b.penetrated ? '#68788c' : '#3fb950',
      'stroke-width': b.penetrated ? 1 : 1.8
    }, svg);

    const topLbl = createSvgEl('text', {
      x: bx + bw * 0.5,
      y: 14,
      fill: b.penetrated ? '#9aa4b2' : '#9be9a8',
      'font-size': 8.5,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    topLbl.textContent = b.kind.toUpperCase();

    const subLbl = createSvgEl('text', {
      x: bx + bw * 0.5,
      y: top + plotH + 15,
      fill: '#8b949e',
      'font-size': 8,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    subLbl.textContent = b.nominalThicknessMm + 'mm';

    if (b.penetrated) {
      createSvgEl('line', { x1: bx, y1: cy, x2: bx + bw, y2: cy, stroke: '#d92b3a', 'stroke-width': 2.5 }, svg);
    } else {
      const ratio = Math.min(0.85, Math.max(0.25, b.penetratedMm / Math.max(1, b.effectiveThicknessMm)));
      const stopX = bx + bw * ratio;
      createSvgEl('line', { x1: bx, y1: cy, x2: stopX, y2: cy, stroke: '#f0ad4e', 'stroke-width': 2.5 }, svg);
      createSvgEl('circle', { cx: stopX, cy, r: 4, fill: '#3fb950', stroke: '#fff', 'stroke-width': 1 }, svg);
    }
  });

  let cursorCm = 0;
  (terminal.layers || terminal.layerResults || []).forEach((layer) => {
    const tInfo = TISSUE_PROPERTIES[layer.type] || { color: '#526071' };
    const x0 = toX(cursorCm);
    const x1 = toX(cursorCm + layer.thicknessCm);
    const w = Math.max(1, x1 - x0);
    createSvgEl('rect', {
      x: x0,
      y: top,
      width: w,
      height: plotH,
      fill: tInfo.color,
      'fill-opacity': '0.26',
      stroke: 'rgba(230,237,243,0.14)',
      'stroke-width': 0.8
    }, svg);

    if (w >= 34) {
      const lbl = createSvgEl('text', {
        x: x0 + w * 0.5,
        y: 14,
        fill: '#9aa4b2',
        'font-size': 8.5,
        'text-anchor': 'middle',
        'font-family': 'monospace'
      }, svg);
      lbl.textContent = layer.label.length > 12 ? layer.label.slice(0, 11) + '…' : layer.label;
    }
    cursorCm += layer.thicknessCm;
  });

  createSvgEl('line', {
    x1: left,
    y1: cy,
    x2: toX(terminal.totalDepthCm),
    y2: cy,
    stroke: 'rgba(255,255,255,0.22)',
    'stroke-dasharray': '4 3',
    'stroke-width': 1
  }, svg);

  for (let cm = 0; cm <= Math.ceil(maxDepthCm); cm += 5) {
    const tx = toX(cm);
    if (tx > left + plotW) break;
    createSvgEl('line', { x1: tx, y1: top + plotH, x2: tx, y2: top + plotH + 4, stroke: '#485466', 'stroke-width': 1 }, svg);
    const lbl = createSvgEl('text', {
      x: tx,
      y: top + plotH + 15,
      fill: '#6e7681',
      'font-size': 9,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    lbl.textContent = cm + 'cm';
  }

  if (terminal.stoppedBy) {
    const stopMsg = createSvgEl('text', {
      x: left + plotW * 0.5,
      y: cy - 10,
      fill: '#9be9a8',
      'font-size': 11,
      'text-anchor': 'middle',
      'font-family': 'monospace',
      'font-weight': 'bold'
    }, svg);
    stopMsg.textContent = terminal.stoppedBy === 'cover'
      ? 'STOPPED BY COVER — 0 CM BODY PENETRATION'
      : terminal.stoppedBy === 'shield'
        ? 'BLOCKED BY SHIELD — 0 CM BODY PENETRATION'
        : terminal.stoppedBy === 'parry'
          ? 'PARRIED — 0 CM BODY PENETRATION'
          : 'DEFEATED BY ARMOR (BFD ' + (terminal.armorResult ? terminal.armorResult.bfdMm : 0) + ' mm)';
    container.replaceChildren(svg);
    return;
  }

  const pts = terminal.profile;
  if (pts.length > 1) {
    const tempUpper = pts.map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy - toDy(p.tempRadiusCm)).toFixed(1));
    const tempLower = pts.slice().reverse().map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy + toDy(p.tempRadiusCm)).toFixed(1));
    createSvgEl('polygon', {
      points: tempUpper.concat(tempLower).join(' '),
      fill: '#ff6b8b',
      'fill-opacity': '0.32',
      stroke: '#ff8da6',
      'stroke-width': 1
    }, svg);

    const permUpper = pts.map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy - Math.max(1.2, toDy(p.permRadiusCm))).toFixed(1));
    const permLower = pts.slice().reverse().map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy + Math.max(1.2, toDy(p.permRadiusCm))).toFixed(1));
    createSvgEl('polygon', {
      points: permUpper.concat(permLower).join(' '),
      fill: '#d92b3a',
      'fill-opacity': '0.88',
      stroke: '#ffb3b8',
      'stroke-width': 0.7
    }, svg);
  }

  const endX = toX(terminal.penetrationCm);
  if (terminal.exited) {
    createSvgEl('line', { x1: endX - 6, y1: cy, x2: endX + 10, y2: cy, stroke: '#f0ad4e', 'stroke-width': 2 }, svg);
    const exitLbl = createSvgEl('text', {
      x: Math.min(580, endX - 4),
      y: top + 13,
      fill: '#f0ad4e',
      'font-size': 9.5,
      'text-anchor': 'end',
      'font-family': 'monospace',
      'font-weight': 'bold'
    }, svg);
    exitLbl.textContent = 'EXIT ' + (terminal.exitVelocityMs || 0).toFixed(0) + ' m/s';
  } else {
    createSvgEl('circle', { cx: endX, cy, r: 4, fill: '#f0ad4e', stroke: '#fff', 'stroke-width': 1 }, svg);
    const stopLbl = createSvgEl('text', {
      x: Math.min(570, endX + 6),
      y: cy - 7,
      fill: '#f0ad4e',
      'font-size': 9.5,
      'text-anchor': endX > 460 ? 'end' : 'start',
      'font-family': 'monospace',
      'font-weight': 'bold'
    }, svg);
    stopLbl.textContent = 'STOP @ ' + (terminal.penetrationCm || 0).toFixed(1) + ' cm';
  }

  container.replaceChildren(svg);
}


export const silhouetteEvalCache = new Map();
onSilhouetteRegistryChange(() => silhouetteEvalCache.clear());

function ensureHitScratchContainer() {
  let box = document.getElementById('svg-hit-scratch');
  if (!box) {
    box = document.createElement('div');
    box.id = 'svg-hit-scratch';
    box.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;pointer-events:none;visibility:hidden;';
    document.body.appendChild(box);
  }
  return box;
}

export async function getCachedSilhouetteEvaluator(pathPrefix, aspect) {
  const normPrefix = (pathPrefix || 'human/standing').toLowerCase();
  const key = normPrefix + '|' + (aspect || 'front');
  if (silhouetteEvalCache.has(key)) {
    return silhouetteEvalCache.get(key);
  }

  const innerSvg = await loadSilhouetteSvg(normPrefix, aspect || 'front');
  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.setAttribute('viewBox', '-150 -150 300 300');
  const g = createSvgEl('g', {}, svgEl);
  g.innerHTML = innerSvg;
  ensureHitScratchContainer().appendChild(svgEl);

  const rawZoneShapes = Array.from(svgEl.querySelectorAll('[data-zone]'));
  const zoneEntries = [];
  for (const zone of ZONE_PRIORITY) {
    for (const shape of rawZoneShapes) {
      if (shape.getAttribute('data-zone') === zone && typeof shape.isPointInFill === 'function') {
        zoneEntries.push({
          zone,
          limbKey: shape.getAttribute('data-limb') || null,
          shape,
          zoneProfile: {
            depthCm: parseFloat(shape.getAttribute('data-depth-cm')),
            skinCm: parseFloat(shape.getAttribute('data-skin-cm')),
            fillTissue: shape.getAttribute('data-fill-tissue') || 'muscle'
          }
        });
      }
    }
  }

  const anatomyEntries = [];
  const seenAnat = new Set();
  for (const shape of svgEl.querySelectorAll('[data-layer="anatomy"] [data-organ]')) {
    if (typeof shape.isPointInFill !== 'function') continue;
    const organ = shape.getAttribute('data-organ');
    const tissue = shape.getAttribute('data-tissue') || 'muscle';
    const rawRanges = shape.getAttribute('data-z-ranges') || '';
    const limbKey = shape.getAttribute('data-limb') || null;
    const dkey = organ + '|' + tissue + '|' + rawRanges + '|' + (limbKey || '');
    if (organ && !seenAnat.has(dkey)) {
      seenAnat.add(dkey);
      anatomyEntries.push({
        shape,
        organ,
        tissue,
        limbKey,
        zRanges: parseZRangesAttr(rawRanges)
      });
    }
  }

  const entry = { svgEl, zoneEntries, anatomyEntries };
  silhouetteEvalCache.set(key, entry);
  return entry;
}

export function evaluateCachedSilhouetteHit(evaluator, combatant, impactXCm, impactYCm) {
  if (!evaluator) return { hitZone: 'Miss', hitLimb: null, zoneProfile: null, anatomyHits: [], impactXCm, impactYCm };
  const scale = getCombatantScale(combatant);
  const pt = new DOMPoint(impactXCm / scale, -impactYCm / scale);
  const ampSet = combatant?.medical?.amputatedLimbs?.length
    ? new Set(combatant.medical.amputatedLimbs)
    : null;

  let hitZone = 'Miss';
  let hitLimb = null;
  let zoneProfile = null;
  for (const entry of evaluator.zoneEntries) {
    if (entry.limbKey && ampSet && ampSet.has(entry.limbKey)) continue;
    if (entry.shape.isPointInFill(pt)) {
      hitLimb = entry.limbKey || null;
      hitZone = formatHitZoneLabel(entry.zone, hitLimb);
      zoneProfile = entry.zoneProfile;
      break;
    }
  }
  if (hitZone === 'Miss') {
    return { hitZone: 'Miss', hitLimb: null, zoneProfile: null, anatomyHits: [], impactXCm, impactYCm };
  }

  const anatomyHits = [];
  for (const a of evaluator.anatomyEntries) {
    if (a.limbKey && ampSet && ampSet.has(a.limbKey)) continue;
    if (a.shape.isPointInFill(pt)) {
      anatomyHits.push({ organ: a.organ, tissue: a.tissue, zRanges: a.zRanges, limbKey: a.limbKey || null });
    }
  }
  return { hitZone, hitLimb, zoneProfile, anatomyHits, impactXCm, impactYCm };
}

