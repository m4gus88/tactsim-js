import { COVER_MATERIALS, COVER_HEIGHT_TIERS } from './terminal.js';
import {
  getSpeciesSpec,
  getCombatantGroundYCm,
  getCombatantScale,
  normalizePostureForSpecies
} from './species.js';
import {
  computeSmokePlumeLobes,
  computeDownwindVector,
  evaluateSightlineVisibility,
  SMOKE_DENSITY_PRESETS,
  AMBIENT_LIGHT_PRESETS,
  VISION_OPTIC_PRESETS
} from './visibility.js';
import { computeCombatantMoveSpeedMs } from './movement.js';
import { computeEffectiveCapabilities } from './medical.js';
import { TERRAIN_PRESETS, evaluateTerrainAtPoint } from './terrain.js';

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

export function getShooterWeaponHeightM(shooter) {
  const spSpec = getSpeciesSpec(shooter);
  const posture = normalizePostureForSpecies(spSpec.key, shooter?.posture);
  const hM = ((shooter && Number.isFinite(shooter.heightCm) ? shooter.heightCm : spSpec.refHeightCm) / 100);
  if (spSpec.isAnimal) {
    if (posture === 'Prone') return roundTenth(Math.max(0.14, hM * 0.35));
    if (posture === 'Reared') return roundTenth(hM * 1.45);
    return roundTenth(hM * 0.92);
  }
  if (posture === 'Prone') return 0.28;
  if (posture === 'Crouched') return roundTenth(hM * 0.54);
  return roundTenth(hM * 0.84);
}

export function getTargetImpactHeightM(target, impactYCm = 33, clampGround = true) {
  const spSpec = getSpeciesSpec(target);
  const posture = normalizePostureForSpecies(spSpec.key, target?.posture);
  const scale = getCombatantScale(target);
  const groundYCm = getCombatantGroundYCm(target, posture);
  const defY = (spSpec.defaultAimYByPosture[posture] ?? 0) * scale;
  const safeY = Number.isFinite(impactYCm) ? impactYCm : defY;
  const raw = (safeY - groundYCm) * 0.01;
  return clampGround ? Math.max(0.05, raw) : raw;
}

export function resolveRelativeAspect(targetFacingDeg, incomingFromAzDeg) {
  const signedDeg = (((targetFacingDeg - incomingFromAzDeg) + 540) % 360) - 180;
  if (signedDeg >= -22.5 && signedDeg < 22.5) return 'front';
  if (signedDeg >= -67.5 && signedDeg < -22.5) return 'front-right';
  if (signedDeg >= -112.5 && signedDeg < -67.5) return 'side-right';
  if (signedDeg >= -157.5 && signedDeg < -112.5) return 'back-right';
  if (signedDeg >= 22.5 && signedDeg < 67.5) return 'front-left';
  if (signedDeg >= 67.5 && signedDeg < 112.5) return 'side-left';
  if (signedDeg >= 112.5 && signedDeg < 157.5) return 'back-left';
  return 'back';
}

export function intersectObstacleRay(sx, sy, rdx, rdy, rayLen, obs) {
  const wdx = obs.x2M - obs.x1M;
  const wdy = obs.y2M - obs.y1M;
  const wLen = Math.hypot(wdx, wdy);
  if (wLen < 0.05) return null;

  const denom = rdx * wdy - rdy * wdx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = obs.x1M - sx;
  const qpy = obs.y1M - sy;
  const u = (qpx * wdy - qpy * wdx) / denom;
  const v = (qpx * rdy - qpy * rdx) / denom;
  if (u <= 0.005 || v < 0 || v > 1) return null;

  const cosInc = Math.min(1, Math.max(0.1, Math.abs((wdx / wLen) * (rdy / rayLen) - (wdy / wLen) * (rdx / rayLen))));
  const obliquityDeg = (Math.acos(cosInc) * 180) / Math.PI;
  const mat = COVER_MATERIALS[obs.material] || COVER_MATERIALS.concrete;
  const tierInfo = COVER_HEIGHT_TIERS[obs.heightTier] || COVER_HEIGHT_TIERS.medium;
  return {
    u,
    distanceM: u * rayLen,
    hitXM: sx + u * rdx,
    hitYM: sy + u * rdy,
    obliquityDeg,
    coverHeightM: tierInfo.heightM,
    label: obs.label || mat.label
  };
}

/**
 * Trace a 3D bullet ray from shooter muzzle height at (sx, sy) to target impact height at
 * lateral offset `impactXCm` and elevation `impactYCm` on the target plane.
 * Returns all intersected obstacles between shooter and target sorted by distance, noting clearance.
 */
export function traceMapCoversForShot({ shooter, target, obstacles = [], impactXCm = 0, impactYCm = 33 }) {
  if (!shooter || !target || shooter.id === target.id || !shooter.pos || !target.pos) return [];
  if (!Array.isArray(obstacles) || obstacles.length === 0) return [];

  const sx = shooter.pos.xM;
  const sy = shooter.pos.yM;
  const tx = target.pos.xM;
  const ty = target.pos.yM;
  const dx = tx - sx;
  const dy = ty - sy;
  const baseRange = Math.hypot(dx, dy);
  if (baseRange < 0.1) return [];

  const ux = dx / baseRange;
  const uy = dy / baseRange;
  const rx = uy;
  const ry = -ux;
  const latM = (Number(impactXCm) || 0) * 0.01;
  const ix = tx + rx * latM;
  const iy = ty + ry * latM;

  const rdx = ix - sx;
  const rdy = iy - sy;
  const rayLen = Math.hypot(rdx, rdy);
  if (rayLen < 0.1) return [];

  const hShooter = getShooterWeaponHeightM(shooter);
  const hImpact = getTargetImpactHeightM(target, impactYCm, true);

  const hits = [];
  for (const obs of obstacles) {
    const isect = intersectObstacleRay(sx, sy, rdx, rdy, rayLen, obs);
    if (!isect || isect.u >= 0.995) continue;

    const rayHeightM = hShooter + isect.u * (hImpact - hShooter);
    const blocked = rayHeightM <= isect.coverHeightM;
    hits.push({
      obstacleId: obs.id,
      label: isect.label,
      material: obs.material,
      thicknessMm: obs.thicknessMm,
      heightTier: obs.heightTier,
      coverHeightM: isect.coverHeightM,
      rayHeightM,
      obliquityDeg: isect.obliquityDeg,
      blocked,
      u: isect.u,
      distanceM: isect.distanceM,
      hitXM: isect.hitXM,
      hitYM: isect.hitYM
    });
  }

  hits.sort((a, b) => a.u - b.u);
  return hits;
}

/**
 * Collect all distance-ordered map events (obstacles + combatants + optional ground strike)
 * along a full 3D ray extending beyond the primary target up to `maxRayDistM`.
 */
export function collectRayMapEvents({
  shooter,
  target,
  obstacles = [],
  combatants = [],
  impactXCm = 0,
  impactYCm = 33,
  maxRayDistM = 120
}) {
  if (!shooter || !target || shooter.id === target.id || !shooter.pos || !target.pos) return null;

  const sx = shooter.pos.xM;
  const sy = shooter.pos.yM;
  const tx = target.pos.xM;
  const ty = target.pos.yM;
  const dx = tx - sx;
  const dy = ty - sy;
  const baseRange = Math.hypot(dx, dy);
  if (baseRange < 0.1) return null;

  const ux = dx / baseRange;
  const uy = dy / baseRange;
  const rx = uy;
  const ry = -ux;
  const latM = (Number(impactXCm) || 0) * 0.01;
  const ix = tx + rx * latM;
  const iy = ty + ry * latM;

  const rdx = ix - sx;
  const rdy = iy - sy;
  const rayLen = Math.hypot(rdx, rdy);
  if (rayLen < 0.1) return null;

  const rux = rdx / rayLen;
  const ruy = rdy / rayLen;
  const rrx = ruy;
  const rry = -rux;
  const rayAzDeg = ((Math.atan2(rux, ruy) * 180) / Math.PI + 360) % 360;
  const incomingFromAz = (rayAzDeg + 180) % 360;

  const hShooter = getShooterWeaponHeightM(shooter);
  const hAtPlane = getTargetImpactHeightM(target, impactYCm, false);
  const slopeDzDu = hAtPlane - hShooter;

  const maxDistM = Math.max(maxRayDistM, baseRange * 2.5, rayLen + 45);
  const maxU = maxDistM / rayLen;

  let groundDistM = maxDistM;
  let hasGroundStop = false;
  if (slopeDzDu < -1e-4) {
    const uGround = -hShooter / slopeDzDu;
    if (uGround > 0.02 && uGround <= maxU) {
      groundDistM = uGround * rayLen;
      hasGroundStop = true;
    }
  }

  const events = [];

  for (const obs of obstacles) {
    const isect = intersectObstacleRay(sx, sy, rdx, rdy, rayLen, obs);
    if (!isect || isect.u > maxU) continue;
    if (isect.distanceM > groundDistM) continue;

    const rayHeightM = hShooter + isect.u * slopeDzDu;
    const blocked = rayHeightM >= 0 && rayHeightM <= isect.coverHeightM;
    events.push({
      kind: 'obstacle',
      u: isect.u,
      distanceM: isect.distanceM,
      xM: isect.hitXM,
      yM: isect.hitYM,
      rayHeightM,
      blocked,
      obstacleId: obs.id,
      label: isect.label,
      material: obs.material,
      thicknessMm: obs.thicknessMm,
      heightTier: obs.heightTier,
      coverHeightM: isect.coverHeightM,
      obliquityDeg: isect.obliquityDeg
    });
  }

  for (const c of combatants) {
    if (!c || c.id === shooter.id || !c.pos) continue;
    const cx = c.pos.xM;
    const cy = c.pos.yM;
    const dAlong = (cx - sx) * rux + (cy - sy) * ruy;
    const u = dAlong / rayLen;
    if (dAlong <= 0.15 || u > maxU || dAlong > groundDistM + 0.05) continue;

    const hitXM = sx + dAlong * rux;
    const hitYM = sy + dAlong * ruy;
    const localXCm = ((hitXM - cx) * rrx + (hitYM - cy) * rry) * 100;
    if (Math.abs(localXCm) > 105) continue;

    const rayHeightM = hShooter + u * slopeDzDu;
    if (rayHeightM < -0.05 || rayHeightM > 2.2) continue;

    const scale = (Number.isFinite(c.heightCm) ? c.heightCm : 175) / 175;
    const posture = c.posture || 'Standing';
    const groundYCm = posture === 'Prone' ? -16 * scale : posture === 'Crouched' ? -60 * scale : -105 * scale;
    const localYCm = rayHeightM * 100 + groundYCm;
    const aspect = resolveRelativeAspect(c.pos.facingDeg || 0, incomingFromAz);

    events.push({
      kind: 'combatant',
      u,
      distanceM: dAlong,
      xM: hitXM,
      yM: hitYM,
      rayHeightM,
      combatant: c,
      isPrimaryTarget: c.id === target.id,
      localXCm,
      localYCm,
      aspect
    });
  }

  events.sort((a, b) => a.distanceM - b.distanceM);

  return {
    origin: { xM: sx, yM: sy, heightM: hShooter },
    targetRangeM: rayLen,
    dir: { x: rux, y: ruy, rayAzDeg },
    maxEnd: {
      xM: sx + groundDistM * rux,
      yM: sy + groundDistM * ruy,
      distanceM: groundDistM,
      hitGround: hasGroundStop
    },
    events
  };
}

export function evaluateLosCoverSummary(shooter, target, obstacles = []) {
  if (!shooter || !target || shooter.id === target.id) return { state: 'none', hits: [], blockedHits: [] };
  const posture = target.posture || 'Standing';
  const chestY = posture === 'Prone' ? 4 : posture === 'Crouched' ? 12 : 33;
  const headY = posture === 'Prone' ? 14 : posture === 'Crouched' ? 42 : 68;

  const chestHits = traceMapCoversForShot({ shooter, target, obstacles, impactXCm: 0, impactYCm: chestY });
  if (chestHits.length === 0) return { state: 'none', hits: [], blockedHits: [] };

  const headHits = traceMapCoversForShot({ shooter, target, obstacles, impactXCm: 0, impactYCm: headY });
  const chestBlocked = chestHits.filter((h) => h.blocked);
  const headBlocked = headHits.filter((h) => h.blocked);

  if (chestBlocked.length > 0 && headBlocked.length > 0) {
    return { state: 'full', hits: chestHits, blockedHits: chestBlocked };
  }
  if (chestBlocked.length > 0 || headBlocked.length > 0) {
    return { state: 'partial', hits: chestHits, blockedHits: chestBlocked.length > 0 ? chestBlocked : headBlocked };
  }
  return { state: 'over', hits: chestHits, blockedHits: [] };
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
  const aspect = resolveRelativeAspect(tp.facingDeg, incomingAz);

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
  drag: null,
  hoverWorldPt: null,
  brushEl: null
};

function populateTerrainTypeSelect(selectEl) {
  if (!selectEl || selectEl.options.length > 0) return;
  Object.values(TERRAIN_PRESETS).forEach((preset) => {
    const opt = document.createElement('option');
    opt.value = preset.key;
    opt.textContent = `${preset.label} (${preset.moveMult.toFixed(2)}x Spd)`;
    selectEl.appendChild(opt);
  });
}

function renderTerrainFeatureSvg(parent, tf, preset, isSelected, pxScale, isPreview = false) {
  const pts = Array.isArray(tf.pts) ? tf.pts : [];
  if (pts.length === 0) return;
  const r = Math.max(0.4, Number(tf.radiusM) || 2.5);
  const strokeCol = isSelected ? '#38bdf8' : preset.strokeAccent;
  const fillOpacity = isPreview ? Math.min(0.65, preset.fillOpacity * 1.1) : preset.fillOpacity;
  const grp = createSvgEl('g', {
    class: isPreview ? 'map-terrain-preview' : 'map-terrain-feature',
    ...(isPreview ? { 'pointer-events': 'none' } : { 'data-terrain-id': tf.id, style: 'cursor:grab;' })
  }, parent);

  if (pts.length === 1) {
    const p = pts[0];
    createSvgEl('circle', {
      cx: p.xM,
      cy: -p.yM,
      r,
      fill: preset.color,
      'fill-opacity': fillOpacity,
      stroke: strokeCol,
      'stroke-width': (isSelected ? 2.2 : 1.1) * pxScale,
      'stroke-dasharray': isPreview || isSelected ? `${4 * pxScale} ${3 * pxScale}` : 'none'
    }, grp);
  } else {
    const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.xM.toFixed(2)} ${(-p.yM).toFixed(2)}`).join(' ');
    if (isSelected || isPreview) {
      createSvgEl('path', {
        d,
        fill: 'none',
        stroke: isSelected ? '#38bdf8' : preset.strokeAccent,
        'stroke-width': r * 2 + 2.5 * pxScale,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-opacity': isSelected ? 0.55 : 0.35,
        'stroke-dasharray': isPreview ? `${5 * pxScale} ${4 * pxScale}` : 'none'
      }, grp);
    }
    createSvgEl('path', {
      d,
      fill: 'none',
      stroke: preset.color,
      'stroke-width': r * 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'stroke-opacity': fillOpacity
    }, grp);
    if (preset.key === 'road') {
      createSvgEl('path', {
        d,
        fill: 'none',
        stroke: '#cbd5e1',
        'stroke-width': Math.max(0.08, 1.1 * pxScale),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-opacity': 0.35,
        'stroke-dasharray': `${0.9} ${0.7}`
      }, grp);
    }
  }

  if (!isPreview) {
    const midPt = pts[Math.floor(pts.length / 2)];
    const txt = createSvgEl('text', {
      x: midPt.xM,
      y: -midPt.yM + 3 * pxScale,
      fill: isSelected ? '#7dd3fc' : '#e2e8f0',
      'fill-opacity': isSelected ? 0.95 : 0.72,
      'font-size': 8.5 * pxScale,
      'font-weight': '700',
      'font-family': 'monospace',
      'text-anchor': 'middle',
      'pointer-events': 'none'
    }, grp);
    txt.textContent = tf.label && tf.label !== preset.label ? tf.label : preset.shortLabel;
  }
}

function clientToWorldM(svgEl, clientX, clientY) {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null;
  const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { xM: pt.x, yM: -pt.y };
}

function formatDeg(deg) {
  return String(((Math.round(deg) % 360) + 360) % 360).padStart(3, '0') + '°';
}

export function renderTacticalMap(db, lastSimResult = null, engagement = null) {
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

  const terrainLayer = createSvgEl('g', { 'pointer-events': mapState.tool === 'select' ? 'auto' : 'none' }, svg);
  const gridLayer = createSvgEl('g', {}, svg);
  const obsLayer = createSvgEl('g', {}, svg);
  const smokeLayer = createSvgEl('g', {}, svg);
  const rayLayer = createSvgEl('g', {}, svg);
  const tokenLayer = createSvgEl('g', {}, svg);
  const hudLayer = createSvgEl('g', { 'pointer-events': 'none' }, svg);

  // Metric Grid: 1m default resolution, auto-thinning smoothly when zoomed far out
  const minorStep = viewW <= 58 ? 1 : viewW <= 140 ? 5 : 10;
  const majorStep = viewW <= 58 ? 5 : viewW <= 140 ? 10 : 50;
  const pxScale = viewW / Math.max(300, rect.width || 650);

  const terrainFeatures = Array.isArray(mapState.terrainFeatures) ? mapState.terrainFeatures : [];
  const selectedTerrainId = mapState.selectedTerrainId;
  // Render painted terrain below grid lines so metric scale stays crisp
  terrainFeatures.forEach((tf) => {
    const preset = TERRAIN_PRESETS[tf.type] || TERRAIN_PRESETS.mud;
    renderTerrainFeatureSvg(terrainLayer, tf, preset, tf.id === selectedTerrainId, pxScale, false);
  });
  if (mapViewState.drag && mapViewState.drag.mode === 'paint_terrain') {
    const dType = mapState.terrainDrawDefaults?.type || 'mud';
    const dPreset = TERRAIN_PRESETS[dType] || TERRAIN_PRESETS.mud;
    renderTerrainFeatureSvg(terrainLayer, {
      type: dType,
      radiusM: mapViewState.drag.radiusM || mapState.terrainDrawDefaults?.radiusM || 2.5,
      pts: mapViewState.drag.pts || []
    }, dPreset, false, pxScale, true);
  }
  mapViewState.brushEl = null;
  if (mapState.tool === 'terrain') {
    const brRad = Math.max(0.5, Math.min(15, Number(mapState.terrainDrawDefaults?.radiusM) || 2.5));
    const brPreset = TERRAIN_PRESETS[mapState.terrainDrawDefaults?.type || 'mud'] || TERRAIN_PRESETS.mud;
    const hp = mapViewState.hoverWorldPt || { xM: 0, yM: 0 };
    mapViewState.brushEl = createSvgEl('circle', {
      cx: hp.xM,
      cy: -hp.yM,
      r: brRad,
      fill: brPreset.color,
      'fill-opacity': 0.14,
      stroke: '#38bdf8',
      'stroke-width': 1.3 * pxScale,
      'stroke-dasharray': `${4 * pxScale} ${3 * pxScale}`,
      display: mapViewState.hoverWorldPt ? 'inline' : 'none',
      'pointer-events': 'none'
    }, hudLayer);
  }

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

  // Wind drift indicator below Compass North
  const envState = db.environment || { windSpeedMs: 0, windDirDeg: 0, visibilityM: 5000 };
  const windSpd = Math.max(0, Number(envState.windSpeedMs) || 0);
  const windY = compY + 26 * pxScale;
  if (windSpd > 0.05) {
    const { wx, wy } = computeDownwindVector(envState.windDirDeg || 0);
    // wy > 0 is North = negative svgY
    const arrowHalf = 8 * pxScale;
    const ax1 = compX - wx * arrowHalf;
    const ay1 = windY + wy * arrowHalf;
    const ax2 = compX + wx * arrowHalf;
    const ay2 = windY - wy * arrowHalf;
    createSvgEl('circle', {
      cx: compX,
      cy: windY,
      r: 12 * pxScale,
      fill: 'rgba(18, 22, 27, 0.72)',
      stroke: 'rgba(56, 189, 248, 0.35)',
      'stroke-width': 0.9 * pxScale
    }, hudLayer);
    createSvgEl('line', {
      x1: ax1,
      y1: ay1,
      x2: ax2,
      y2: ay2,
      stroke: '#38bdf8',
      'stroke-width': 1.5 * pxScale
    }, hudLayer);
    createSvgEl('circle', {
      cx: ax2,
      cy: ay2,
      r: 2.3 * pxScale,
      fill: '#38bdf8'
    }, hudLayer);
    const wTxt = createSvgEl('text', {
      x: compX,
      y: windY + 19 * pxScale,
      fill: '#38bdf8',
      'font-size': 7.5 * pxScale,
      'font-weight': '700',
      'font-family': 'monospace',
      'text-anchor': 'middle'
    }, hudLayer);
    wTxt.textContent = windSpd.toFixed(1) + 'm/s';
  }

  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  const obstacles = Array.isArray(mapState.obstacles) ? mapState.obstacles : [];
  const selectedObsId = mapState.selectedObstacleId;
  const smokeClouds = Array.isArray(mapState.smokeClouds) ? mapState.smokeClouds : [];
  const selectedSmokeId = mapState.selectedSmokeId;

  // Render Active & GM Smoke Plumes (drifted by current wind)
  smokeClouds.forEach((cloud) => {
    const lobes = computeSmokePlumeLobes(cloud, envState, obstacles);
    if (lobes.length === 0) return;
    const isSel = cloud.id === selectedSmokeId;
    const grp = createSvgEl('g', {
      class: 'map-smoke-cloud',
      'data-smoke-id': cloud.id,
      style: 'cursor:pointer;'
    }, smokeLayer);
    const baseHex = cloud.color || '#cbd5e1';

    lobes.forEach((lobe, idx) => {
      createSvgEl('circle', {
        cx: lobe.cx,
        cy: -lobe.cy,
        r: lobe.r,
        fill: baseHex,
        'fill-opacity': (lobe.opacity * 0.58).toFixed(3),
        stroke: idx === 0 && isSel ? '#38bdf8' : baseHex,
        'stroke-opacity': idx === 0 ? (isSel ? 0.92 : 0.45) : 0.14,
        'stroke-width': (idx === 0 && isSel ? 1.8 : 0.9) * pxScale,
        'stroke-dasharray': idx === 0 ? 'none' : ((4 * pxScale) + ' ' + (3 * pxScale))
      }, grp);
    });

    // Origin emitter ring & handle
    createSvgEl('circle', {
      cx: cloud.xM,
      cy: -cloud.yM,
      r: Math.max(0.26, 4.2 * pxScale),
      fill: isSel ? '#38bdf8' : baseHex,
      stroke: cloud.irBlocking ? '#2dd4bf' : '#0e1217',
      'stroke-width': (cloud.irBlocking ? 1.8 : 1.2) * pxScale
    }, grp);

    const hasDur = Number.isFinite(cloud.durationSec) && cloud.durationSec > 0;
    const remSec = hasDur ? Math.max(0, Math.ceil(cloud.durationSec - (cloud.ageSec || 0))) : null;
    const fadeMode = hasDur && (cloud.ageSec || 0) >= cloud.durationSec;
    const tagTxt = createSvgEl('text', {
      x: cloud.xM,
      y: -cloud.yM - Math.max(0.45, 7 * pxScale),
      fill: isSel ? '#38bdf8' : baseHex,
      'font-size': 8.2 * pxScale,
      'font-weight': '700',
      'font-family': 'monospace',
      'text-anchor': 'middle',
      'pointer-events': 'none'
    }, grp);
    const pLbl = (SMOKE_DENSITY_PRESETS[cloud.preset]?.label || 'Smoke').split(' ')[0];
    const irTag = cloud.irBlocking ? ' [IR]' : '';
    tagTxt.textContent = (cloud.label || 'SMOKE') + (hasDur ? (fadeMode ? ' (Fading)' : ' (' + remSec + 's)') : ' • ' + pLbl) + irTag;
  });

  // Render Wall / Cover Obstacles
  obstacles.forEach((obs) => {
    const mat = COVER_MATERIALS[obs.material] || COVER_MATERIALS.concrete;
    const tierInfo = COVER_HEIGHT_TIERS[obs.heightTier] || COVER_HEIGHT_TIERS.medium;
    const isSel = obs.id === selectedObsId;
    const x1 = obs.x1M;
    const y1 = -obs.y1M;
    const x2 = obs.x2M;
    const y2 = -obs.y2M;

    const baseWidth = Math.max(obs.heightTier === 'high' ? 0.24 : obs.heightTier === 'medium' ? 0.17 : 0.12, (obs.thicknessMm || 100) * 0.0012);
    const visWidth = Math.max(baseWidth, 2.5 * pxScale);

    const g = createSvgEl('g', {
      class: 'map-obstacle',
      'data-obstacle-id': obs.id,
      style: mapState.tool === 'select' ? 'cursor:pointer;' : ''
    }, obsLayer);

    // Wide invisible hit-target stroke so thin cover lines are easy to click and drag
    createSvgEl('line', {
      x1, y1, x2, y2,
      stroke: 'transparent',
      'stroke-width': Math.max(0.65, 16 * pxScale),
      'stroke-linecap': 'round'
    }, g);

    if (isSel) {
      createSvgEl('line', {
        x1, y1, x2, y2,
        stroke: '#38bdf8',
        'stroke-width': visWidth + 4 * pxScale,
        'stroke-linecap': 'round',
        'stroke-opacity': '0.45'
      }, g);
    }

    createSvgEl('line', {
      x1, y1, x2, y2,
      stroke: mat.color || '#6b7280',
      'stroke-width': visWidth,
      'stroke-linecap': obs.heightTier === 'high' ? 'square' : 'round',
      'stroke-dasharray': obs.heightTier === 'low' ? (0.35 + ' ' + 0.18) : 'none'
    }, g);

    // Subtle centerline height/tier indicator on medium/high walls
    if (obs.heightTier === 'high') {
      createSvgEl('line', {
        x1, y1, x2, y2,
        stroke: '#e6edf3',
        'stroke-opacity': '0.35',
        'stroke-width': Math.max(0.03, 0.9 * pxScale),
        'pointer-events': 'none'
      }, g);
    }

    // Label when zoomed reasonably close or selected
    if (viewW <= 70 || isSel) {
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      const hShort = tierInfo.heightM.toFixed(1) + 'm';
      const lbl = createSvgEl('text', {
        x: mx,
        y: my - visWidth * 0.7 - 3 * pxScale,
        fill: isSel ? '#38bdf8' : '#b3bcc9',
        'font-size': 8.5 * pxScale,
        'font-family': 'monospace',
        'text-anchor': 'middle'
      }, g);
      lbl.textContent = (obs.label || mat.label.split(' ')[0]) + ' (' + obs.thicknessMm + 'mm, ' + hShort + ')';
    }

    if (isSel) {
      [
        { end: 'p1', cx: x1, cy: y1 },
        { end: 'p2', cx: x2, cy: y2 }
      ].forEach((pt) => {
        createSvgEl('circle', {
          cx: pt.cx,
          cy: pt.cy,
          r: Math.max(0.18, 4.8 * pxScale),
          fill: '#38bdf8',
          stroke: '#0e1217',
          'stroke-width': Math.max(0.05, 1.2 * pxScale),
          'data-obs-handle': pt.end,
          'data-obstacle-id': obs.id,
          style: 'cursor:grab;'
        }, g);
      });
    }
  });

  // Live draft preview while drawing a new wall
  if (mapViewState.drag && mapViewState.drag.mode === 'draw_wall') {
    const dw = mapViewState.drag;
    createSvgEl('line', {
      x1: dw.x1M,
      y1: -dw.y1M,
      x2: dw.x2M,
      y2: -dw.y2M,
      stroke: '#38bdf8',
      'stroke-width': Math.max(0.18, 3 * pxScale),
      'stroke-dasharray': (4 * pxScale) + ' ' + (3 * pxScale),
      'pointer-events': 'none'
    }, obsLayer);
  }

  // Shooter -> Target Line of Fire & simulated shot rays
  const losSummary = shooter && target && shooter.id !== target.id
    ? evaluateLosCoverSummary(shooter, target, obstacles)
    : { state: 'none', hits: [], blockedHits: [] };

  if (shooter && target && shooter.id !== target.id && shooter.pos && target.pos) {
    const sx = shooter.pos.xM;
    const sy = -shooter.pos.yM;
    const tx = target.pos.xM;
    const ty = -target.pos.yM;
    const geo = computeShooterTargetGeometry(shooter, target);

    const losColor = losSummary.state === 'full'
      ? 'rgba(240, 173, 78, 0.7)'
      : losSummary.state === 'partial'
        ? 'rgba(217, 155, 56, 0.65)'
        : 'rgba(217, 155, 56, 0.45)';

    createSvgEl('line', {
      x1: sx,
      y1: sy,
      x2: tx,
      y2: ty,
      stroke: losColor,
      'stroke-width': 1.6 * pxScale,
      'stroke-dasharray': (5 * pxScale) + ' ' + (4 * pxScale),
      'pointer-events': 'none'
    }, rayLayer);

    // Mark intersected obstacles along LOS
    losSummary.hits.forEach((h) => {
      createSvgEl('circle', {
        cx: h.hitXM,
        cy: -h.hitYM,
        r: Math.max(0.14, 4.2 * pxScale),
        fill: h.blocked ? '#f0ad4e' : 'none',
        stroke: h.blocked ? '#0e1217' : '#8b949e',
        'stroke-width': Math.max(0.05, 1.4 * pxScale),
        'pointer-events': 'none'
      }, rayLayer);
    });

    // Fallback un-traced shot rays overlay (when shot/burst/shotgun exists without rayTraces)
    const hasTraces = Boolean(engagement && Array.isArray(engagement.rayTraces) && engagement.rayTraces.some(Boolean));
    if (!hasTraces) {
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

  // Simulated 3D rays (firearm overpenetration/spread & detonation fragment trajectories)
  const rayTraces = engagement && Array.isArray(engagement.rayTraces)
    ? engagement.rayTraces.filter(Boolean)
    : [];
  if (rayTraces.length > 0) {
    let chosenTraces = rayTraces;
    if (rayTraces.length > 48) {
      const important = new Set();
      rayTraces.forEach((rt, i) => {
        const hasOverpenOrMulti = rt.markers.some((m) => m.kind === 'body_exit' || m.kind === 'cover_stop');
        if (i === engagement.selectedShotIdx || hasOverpenOrMulti) important.add(i);
      });
      const step = Math.max(1, Math.floor(rayTraces.length / 40));
      for (let i = 0; i < rayTraces.length; i += step) important.add(i);
      chosenTraces = [...important].sort((a, b) => a - b).map((i) => rayTraces[i]);
    }

    chosenTraces.forEach((rt) => {
      const isSelShot = chosenTraces.length === 1 || rt.shotIdx === engagement.selectedShotIdx;
      (rt.segments || []).forEach((seg) => {
        const isOverpen = seg.phase === 'overpen';
        createSvgEl('line', {
          x1: seg.x1M,
          y1: -seg.y1M,
          x2: seg.x2M,
          y2: -seg.y2M,
          stroke: isOverpen
            ? (isSelShot ? 'rgba(245, 158, 11, 0.88)' : 'rgba(245, 158, 11, 0.45)')
            : (isSelShot ? 'rgba(255, 95, 86, 0.82)' : 'rgba(255, 95, 86, 0.34)'),
          'stroke-width': (isSelShot ? 1.7 : 1.05) * pxScale,
          'stroke-dasharray': isOverpen ? ((4 * pxScale) + ' ' + (2.5 * pxScale)) : 'none',
          'pointer-events': 'none'
        }, rayLayer);
      });

      (rt.markers || []).forEach((m) => {
        if (m.kind === 'cover_stop' || m.kind === 'armor_stop') {
          createSvgEl('circle', {
            cx: m.xM,
            cy: -m.yM,
            r: Math.max(0.14, 3.8 * pxScale),
            fill: '#3fb950',
            stroke: '#0e1217',
            'stroke-width': Math.max(0.05, 1.1 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
        } else if (m.kind === 'body_stop') {
          createSvgEl('circle', {
            cx: m.xM,
            cy: -m.yM,
            r: Math.max(0.15, 4.0 * pxScale),
            fill: '#ff4d4d',
            stroke: '#ffffff',
            'stroke-width': Math.max(0.05, 1.0 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
        } else if (m.kind === 'body_exit') {
          createSvgEl('circle', {
            cx: m.xM,
            cy: -m.yM,
            r: Math.max(0.18, 4.6 * pxScale),
            fill: 'none',
            stroke: '#f59e0b',
            'stroke-width': Math.max(0.06, 1.5 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
        } else if (m.kind === 'cover_pen') {
          createSvgEl('circle', {
            cx: m.xM,
            cy: -m.yM,
            r: Math.max(0.11, 3.0 * pxScale),
            fill: '#f0ad4e',
            stroke: '#0e1217',
            'stroke-width': Math.max(0.04, 0.9 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
        } else if (m.kind === 'ground') {
          createSvgEl('circle', {
            cx: m.xM,
            cy: -m.yM,
            r: Math.max(0.11, 3.0 * pxScale),
            fill: '#6e7681',
            stroke: '#0e1217',
            'stroke-width': Math.max(0.04, 0.9 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
        }
      });
    });
  }

  // Intended explosive aim reticle & active grenade flight / bounce paths
  const sampleGrenadeAtTime = (exp) => {
    const pts = Array.isArray(exp?.points) ? exp.points : [];
    if (pts.length === 0) {
      return { xM: exp?.detonationPos?.xM || 0, yM: exp?.detonationPos?.yM || 0, zM: exp?.detonationPos?.zM || 0, airborne: false };
    }
    if (exp.status === 'detonated' || exp.status === 'dud') {
      const last = pts[pts.length - 1];
      return { xM: exp.detonationPos?.xM ?? last.xM, yM: exp.detonationPos?.yM ?? last.yM, zM: exp.detonationPos?.zM ?? last.zM, airborne: false };
    }
    const t = Math.max(0, (Number(exp.elapsedSec) || 0) - (Number(exp.launchDelaySec) || 0));
    if (t <= pts[0].t) return pts[0];
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i].t) {
        const a = pts[i - 1];
        const b = pts[i];
        const span = Math.max(1e-5, b.t - a.t);
        const f = Math.min(1, Math.max(0, (t - a.t) / span));
        return {
          xM: a.xM + (b.xM - a.xM) * f,
          yM: a.yM + (b.yM - a.yM) * f,
          zM: a.zM + (b.zM - a.zM) * f,
          airborne: b.airborne
        };
      }
    }
    return pts[pts.length - 1];
  };

  if (db.simMode === 'explosive' && db.explosiveShot) {
    const es = db.explosiveShot;
    const ax = Number(es.targetX) || 0;
    const ay = -(Number(es.targetY) || 0);
    if (es.subMode !== 'place' && shooter?.pos) {
      createSvgEl('line', {
        x1: shooter.pos.xM,
        y1: -shooter.pos.yM,
        x2: ax,
        y2: ay,
        stroke: 'rgba(56, 189, 248, 0.45)',
        'stroke-width': 1.3 * pxScale,
        'stroke-dasharray': (4 * pxScale) + ' ' + (4 * pxScale),
        'pointer-events': 'none'
      }, rayLayer);
    }
    const crossR = Math.max(0.28, 7 * pxScale);
    createSvgEl('circle', {
      cx: ax,
      cy: ay,
      r: crossR,
      fill: 'none',
      stroke: '#38bdf8',
      'stroke-width': 1.4 * pxScale,
      'stroke-dasharray': (3 * pxScale) + ' ' + (2 * pxScale),
      'pointer-events': 'none'
    }, rayLayer);
    createSvgEl('line', { x1: ax - crossR * 1.4, y1: ay, x2: ax + crossR * 1.4, y2: ay, stroke: '#38bdf8', 'stroke-width': 1.1 * pxScale, 'pointer-events': 'none' }, rayLayer);
    createSvgEl('line', { x1: ax, y1: ay - crossR * 1.4, x2: ax, y2: ay + crossR * 1.4, stroke: '#38bdf8', 'stroke-width': 1.1 * pxScale, 'pointer-events': 'none' }, rayLayer);
  }

  const activeExps = Array.isArray(mapState.activeExplosives) ? mapState.activeExplosives : [];
  activeExps.forEach((exp) => {
    const pts = Array.isArray(exp.points) ? exp.points : [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      createSvgEl('line', {
        x1: a.xM,
        y1: -a.yM,
        x2: b.xM,
        y2: -b.yM,
        stroke: b.airborne ? '#38bdf8' : '#f0ad4e',
        'stroke-width': (b.airborne ? 1.8 : 1.4) * pxScale,
        'stroke-dasharray': b.airborne ? 'none' : ((3.5 * pxScale) + ' ' + (2.5 * pxScale)),
        'pointer-events': 'none'
      }, rayLayer);
    }
    (exp.bounces || []).forEach((b) => {
      createSvgEl('circle', {
        cx: b.xM,
        cy: -b.yM,
        r: Math.max(0.11, 2.8 * pxScale),
        fill: b.kind === 'wall' ? '#fb923c' : '#94a3b8',
        stroke: '#0e1217',
        'stroke-width': 0.8 * pxScale,
        'pointer-events': 'none'
      }, rayLayer);
    });

    const cur = sampleGrenadeAtTime(exp);
    const gx = cur.xM;
    const gy = -cur.yM;
    const isDet = exp.status === 'detonated';
    const isDud = exp.status === 'dud';
    const isSmoke = exp.category === 'smoke';
    const bRad = isDet && engagement?.kind === 'explosive' && engagement?.detonationId === exp.id
      ? engagement.blastRadii
      : null;
    const isIncendiary = !isSmoke && (exp.category === 'incendiary' || Boolean(bRad?.isIncendiary));
    if (isDud) {
      createSvgEl('circle', {
        cx: gx,
        cy: gy,
        r: Math.max(0.24, 4.8 * pxScale),
        fill: '#94a3b8',
        stroke: '#0e1217',
        'stroke-width': 1.2 * pxScale,
        'pointer-events': 'none'
      }, rayLayer);
    } else if (isDet) {
      if (isSmoke) {
        // Smoke plume itself is rendered by smokeClouds; draw compact canister marker
        createSvgEl('circle', {
          cx: gx,
          cy: gy,
          r: Math.max(0.18, 3.2 * pxScale),
          fill: exp.smokeColor || '#cbd5e1',
          stroke: '#0e1217',
          'stroke-width': 1 * pxScale,
          'pointer-events': 'none'
        }, rayLayer);
      } else if (isIncendiary) {
        const flashR = bRad?.thermalFlashRadiusM || ((exp.splashRadiusM || 2.8) * 1.65);
        const splashR = bRad?.splashRadiusM || exp.splashRadiusM || 2.8;
        const isBurnOut = Boolean(exp.extinguished) || (Number(exp.burnElapsedSec || 0) >= Number(exp.burnDurationSec || 45) - 1e-4);
        if (isBurnOut) {
          createSvgEl('circle', {
            cx: gx,
            cy: gy,
            r: splashR,
            fill: 'rgba(110, 118, 129, 0.12)',
            stroke: 'rgba(139, 148, 158, 0.45)',
            'stroke-width': 1.1 * pxScale,
            'stroke-dasharray': (4 * pxScale) + ' ' + (4 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
        } else {
          createSvgEl('circle', {
            cx: gx,
            cy: gy,
            r: flashR,
            fill: 'rgba(245, 158, 11, 0.08)',
            stroke: 'rgba(245, 158, 11, 0.52)',
            'stroke-width': 1.1 * pxScale,
            'stroke-dasharray': (5 * pxScale) + ' ' + (4 * pxScale),
            'pointer-events': 'none'
          }, rayLayer);
          createSvgEl('circle', {
            cx: gx,
            cy: gy,
            r: splashR,
            fill: 'rgba(251, 146, 60, 0.24)',
            stroke: 'rgba(239, 68, 68, 0.82)',
            'stroke-width': 1.4 * pxScale,
            'pointer-events': 'none'
          }, rayLayer);
          createSvgEl('circle', {
            cx: gx,
            cy: gy,
            r: Math.max(0.32, 6 * pxScale),
            fill: 'rgba(249, 115, 22, 0.92)',
            stroke: '#fde047',
            'stroke-width': 1.2 * pxScale,
            'pointer-events': 'none'
          }, rayLayer);
        }
      } else {
        const concR = bRad?.concussionRadiusM || 3.5;
        const lethR = bRad?.lethalBlastRadiusM || 1.2;
        createSvgEl('circle', {
          cx: gx,
          cy: gy,
          r: concR,
          fill: 'rgba(240, 173, 78, 0.06)',
          stroke: 'rgba(240, 173, 78, 0.45)',
          'stroke-width': 1.1 * pxScale,
          'stroke-dasharray': (5 * pxScale) + ' ' + (4 * pxScale),
          'pointer-events': 'none'
        }, rayLayer);
        createSvgEl('circle', {
          cx: gx,
          cy: gy,
          r: lethR,
          fill: 'rgba(255, 95, 86, 0.14)',
          stroke: 'rgba(255, 95, 86, 0.7)',
          'stroke-width': 1.3 * pxScale,
          'pointer-events': 'none'
        }, rayLayer);
        createSvgEl('circle', {
          cx: gx,
          cy: gy,
          r: Math.max(0.32, 6 * pxScale),
          fill: 'rgba(255, 110, 64, 0.85)',
          stroke: '#fff',
          'stroke-width': 1.2 * pxScale,
          'pointer-events': 'none'
        }, rayLayer);
      }
    } else {
      createSvgEl('circle', {
        cx: gx,
        cy: gy,
        r: Math.max(0.22, 4.6 * pxScale),
        fill: cur.zM > 0.05 ? '#38bdf8' : '#d99b38',
        stroke: '#0e1217',
        'stroke-width': 1.3 * pxScale,
        'pointer-events': 'none'
      }, rayLayer);
    }

    const rem = Math.max(0, (exp.launchDelaySec || 0) + (exp.fuseSec || 0) - (exp.elapsedSec || 0));
    if (!(isDet && isSmoke)) {
      const isIncendiaryLbl = !isSmoke && (exp.category === 'incendiary' || Boolean(exp.splashRadiusM));
      const burnLeft = Math.max(0, Math.round((exp.burnDurationSec || 45) - (exp.burnElapsedSec || 0)));
      const isBurnOut = Boolean(exp.extinguished) || burnLeft <= 0;
      const lbl = createSvgEl('text', {
        x: gx,
        y: gy - Math.max(0.35, 8 * pxScale),
        fill: isDud ? '#cbd5e1' : isDet ? (isIncendiaryLbl ? (isBurnOut ? '#8b949e' : '#fb923c') : '#ff807c') : '#fde047',
        'font-size': 9 * pxScale,
        'font-weight': '700',
        'font-family': 'monospace',
        'text-anchor': 'middle',
        'pointer-events': 'none'
      }, rayLayer);
      lbl.textContent = isDud
        ? 'DUD'
        : isDet
          ? (isIncendiaryLbl ? (isBurnOut ? 'EXTINGUISHED' : 'BURNING (' + burnLeft + 's)') : (cur.zM > 0.1 ? 'DETONATED (' + cur.zM.toFixed(1) + 'm)' : 'DETONATED'))
          : ('T-' + rem.toFixed(1) + 's' + (cur.zM > 0.05 ? ' (z ' + cur.zM.toFixed(1) + 'm)' : ''));
    }
  });

  // Render Flying Long-Range Bullets
  const activeBullets = (Array.isArray(mapState.activeBullets) ? mapState.activeBullets : []).filter((b) => b.status === 'flying');
  activeBullets.forEach((b) => {
    const oPos = b.originPos || db.combatants.find((c) => c.id === b.shooterId)?.pos;
    if (!oPos) return;
    let tPos = b.targetPos || db.combatants.find((c) => c.id === b.targetId)?.pos;
    if (!tPos || (Math.hypot(tPos.xM - oPos.xM, tPos.yM - oPos.yM) < 0.05)) {
      const azRad = ((Number(b.azimuthDeg) || 0) * Math.PI) / 180;
      const dist = Math.max(5, Number(b.rangeM) || 20);
      tPos = { xM: oPos.xM + Math.sin(azRad) * dist, yM: oPos.yM + Math.cos(azRad) * dist };
    }
    const ox = oPos.xM;
    const oy = oPos.yM;
    const tx = tPos.xM;
    const ty = tPos.yM;

    createSvgEl('line', {
      x1: ox,
      y1: -oy,
      x2: tx,
      y2: -ty,
      stroke: 'rgba(56, 189, 248, 0.35)',
      'stroke-width': 1.2 * pxScale,
      'stroke-dasharray': (4 * pxScale) + ' ' + (3 * pxScale),
      'pointer-events': 'none'
    }, rayLayer);

    const shots = Array.isArray(b.simResult?.shots) ? b.simResult.shots : [];
    const elapsed = b.elapsedSec || 0;
    let leadBx = ox;
    let leadBy = oy;
    let drewDot = false;

    shots.forEach((s) => {
      const t0 = s.shotTimeSec || 0;
      const tof = s.timeOfFlight || 0;
      if (elapsed < t0 || tof <= 0) return;
      const frac = Math.min(1, Math.max(0, (elapsed - t0) / tof));
      const bx = ox + (tx - ox) * frac;
      const by = oy + (ty - oy) * frac;
      const tailFrac = Math.max(0, frac - 0.07);
      const sx = ox + (tx - ox) * tailFrac;
      const sy = oy + (ty - oy) * tailFrac;
      createSvgEl('line', {
        x1: sx,
        y1: -sy,
        x2: bx,
        y2: -by,
        stroke: '#38bdf8',
        'stroke-width': 2.1 * pxScale,
        'stroke-linecap': 'round',
        'pointer-events': 'none'
      }, rayLayer);
      createSvgEl('circle', {
        cx: bx,
        cy: -by,
        r: Math.max(0.16, 3.6 * pxScale),
        fill: '#e0f2fe',
        stroke: '#0284c7',
        'stroke-width': 1.1 * pxScale,
        'pointer-events': 'none'
      }, rayLayer);
      if (!drewDot) {
        leadBx = bx;
        leadBy = by;
        drewDot = true;
      }
    });

    if (drewDot) {
      const rem = Math.max(0, (b.impactTimeSec || 0) - elapsed);
      const bLbl = createSvgEl('text', {
        x: leadBx,
        y: -leadBy - Math.max(0.32, 7.5 * pxScale),
        fill: '#38bdf8',
        'font-size': 8.5 * pxScale,
        'font-weight': '700',
        'font-family': 'monospace',
        'text-anchor': 'middle',
        'pointer-events': 'none'
      }, rayLayer);
      bLbl.textContent = 'T-' + rem.toFixed(2) + 's';
    }
  });

  // Render Queued Movement Waypoints for all combatants
  (db.combatants || []).forEach((c) => {
    const waypoints = Array.isArray(c.moveQueue) ? c.moveQueue.filter((m) => m && m.type === 'waypoint') : [];
    if (waypoints.length === 0) return;
    const isSelComb = c.id === mapState.selectedCombatantId;
    let curX = c.pos?.xM || 0;
    let curY = c.pos?.yM || 0;
    waypoints.forEach((wp, idx) => {
      const tx = wp.targetX ?? curX;
      const ty = wp.targetY ?? curY;
      const col = wp.pace === 'sprint' ? '#f59e0b' : wp.pace === 'walk' ? '#60a5fa' : '#2dd4bf';
      createSvgEl('line', {
        x1: curX,
        y1: -curY,
        x2: tx,
        y2: -ty,
        stroke: col,
        'stroke-opacity': isSelComb ? '0.88' : '0.48',
        'stroke-width': (isSelComb ? 1.8 : 1.2) * pxScale,
        'stroke-dasharray': (5 * pxScale) + ' ' + (3.5 * pxScale),
        'pointer-events': 'none'
      }, rayLayer);
      createSvgEl('circle', {
        cx: tx,
        cy: -ty,
        r: Math.max(0.22, 4.2 * pxScale),
        fill: '#0e1217',
        stroke: col,
        'stroke-opacity': isSelComb ? '0.95' : '0.6',
        'stroke-width': 1.4 * pxScale,
        'pointer-events': 'none'
      }, rayLayer);
      const distSeg = Math.hypot(tx - curX, ty - curY);
      const spdMs = computeCombatantMoveSpeedMs(c, wp.pace, db);
      const etaTxt = spdMs > 0.05 ? (distSeg / spdMs).toFixed(1) + 's' : 'Blocked';
      const wpLbl = createSvgEl('text', {
        x: tx,
        y: -ty - Math.max(0.32, 6.5 * pxScale),
        fill: col,
        'font-size': 8 * pxScale,
        'font-weight': '700',
        'font-family': 'monospace',
        'text-anchor': 'middle',
        'pointer-events': 'none'
      }, rayLayer);
      wpLbl.textContent = `#${idx + 1} (${etaTxt})`;
      curX = tx;
      curY = ty;
    });
  });

  // Render Combatant Tokens (Posture Footprint + Facing Cone + Rotate Handle)
  const selectedId = mapState.selectedCombatantId;
  const minTokenScale = Math.max(1, viewW / 55);
  const victimMap = new Map(
    (engagement && Array.isArray(engagement.victimSummaries) ? engagement.victimSummaries : [])
      .map((v) => [v.combatantId, v])
  );

  db.combatants.forEach((c) => {
    const pos = c.pos || { xM: 0, yM: 0, facingDeg: 0 };
    const cx = pos.xM;
    const cy = -pos.yM;
    const isShooter = c.id === db.shooterId;
    const isTarget = c.id === db.targetId;
    const isSelected = c.id === selectedId;

    const accentColor = isShooter ? '#d99b38' : isTarget ? '#d9534f' : '#58a6ff';
    const bodyFill = isShooter ? '#46371e' : isTarget ? '#472125' : '#243244';

    const med = c.medical;
    const medCond = med?.consciousness || 'conscious';
    const isDead = medCond === 'dead';
    const isUncon = medCond === 'unconscious';
    const rootG = createSvgEl('g', {
      class: 'map-token',
      'data-combatant-id': c.id,
      transform: 'translate(' + cx + ' ' + cy + ')',
      opacity: isDead ? '0.45' : isUncon ? '0.72' : '1',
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

    // Posture- & species-specific overhead body footprint
    const spSpec = getSpeciesSpec(c);
    const spScale = getCombatantScale(c);
    let handleDist = c.posture === 'Prone' ? 1.15 : 0.95;
    let ringR = c.posture === 'Prone' ? 0.55 : 0.44;
    let lblBaseY = c.posture === 'Prone' ? 1.55 : 0.72;

    if (spSpec.isAnimal) {
      const ts = spSpec.tokenSpec;
      const wM = ts.widthM * spScale;
      const lM = (c.posture === 'Reared' ? ts.lengthM * 0.52 : ts.lengthM) * spScale;
      const hOff = (c.posture === 'Reared' ? ts.headOffsetM * 0.45 : ts.headOffsetM) * spScale;
      const headR = ts.headR * spScale;
      const bodyStroke = isShooter || isTarget ? accentColor : (ts.color || accentColor);

      // Elongated quadruped body capsule
      createSvgEl('ellipse', {
        cx: 0,
        cy: 0.08 * lM,
        rx: wM * 0.5,
        ry: lM * 0.46,
        fill: bodyFill,
        stroke: bodyStroke,
        'stroke-width': 0.065,
        'stroke-dasharray': c.posture === 'Prone' ? '0.12 0.06' : 'none'
      }, rotG);

      // Head + species signature ears/antlers/tusks pointing forward (-Y)
      createSvgEl('ellipse', {
        cx: 0,
        cy: -hOff,
        rx: headR * 0.92,
        ry: headR * 1.15,
        fill: bodyStroke,
        stroke: '#0e1217',
        'stroke-width': 0.04
      }, rotG);

      if (ts.earShape === 'antlers') {
        createSvgEl('path', {
          d: `M ${-headR * 0.4} ${-hOff} L ${-headR * 1.9} ${-hOff - headR * 0.6} M ${headR * 0.4} ${-hOff} L ${headR * 1.9} ${-hOff - headR * 0.6}`,
          stroke: '#cfc5b0',
          'stroke-width': 0.06,
          'stroke-linecap': 'round'
        }, rotG);
      } else if (ts.earShape === 'tusks') {
        createSvgEl('path', {
          d: `M ${-headR * 0.45} ${-hOff - headR * 0.9} L ${-headR * 0.95} ${-hOff - headR * 1.5} M ${headR * 0.45} ${-hOff - headR * 0.9} L ${headR * 0.95} ${-hOff - headR * 1.5}`,
          stroke: '#d8d0be',
          'stroke-width': 0.055,
          'stroke-linecap': 'round'
        }, rotG);
      } else if (ts.earShape === 'pointed' || ts.earShape === 'bear') {
        const er = ts.earShape === 'pointed' ? headR * 0.35 : headR * 0.3;
        createSvgEl('circle', { cx: -headR * 0.65, cy: -hOff + headR * 0.15, r: er, fill: bodyStroke }, rotG);
        createSvgEl('circle', { cx: headR * 0.65, cy: -hOff + headR * 0.15, r: er, fill: bodyStroke }, rotG);
      }

      handleDist = Math.max(0.85, hOff + headR + 0.38);
      ringR = Math.max(0.45, Math.max(wM, lM) * 0.56);
      lblBaseY = Math.max(0.75, lM * 0.58 + 0.2);
    } else if (c.posture === 'Prone') {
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
        r: ringR,
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': 0.055,
        'stroke-dasharray': '0.14 0.10',
        'pointer-events': 'none'
      }, rotG);
    }

    if ((med?.activeBurns || []).length > 0 && !isDead) {
      createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: ringR + 0.10,
        fill: 'rgba(249, 115, 22, 0.22)',
        stroke: '#fb923c',
        'stroke-width': 0.06,
        'stroke-dasharray': '0.14 0.08',
        'pointer-events': 'none'
      }, rotG);
    }

    if (isShooter && engagement?.meleeReachMaxM > 0) {
      createSvgEl('circle', {
        cx: 0,
        cy: 0,
        r: engagement.meleeReachMaxM,
        fill: 'rgba(217, 155, 56, 0.05)',
        stroke: engagement.meleeInReach ? '#3fb950' : '#f0ad4e',
        'stroke-width': 0.05,
        'stroke-dasharray': '0.18 0.12',
        'pointer-events': 'none'
      }, rootG);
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
    const lblY = lblBaseY * bodyScale + 6 * pxScale;
    const roleTag = isShooter ? ' [A]' : isTarget ? ' [T]' : '';
    const postTag = c.posture === 'Prone' ? ' (P)' : c.posture === 'Crouched' ? ' (C)' : c.posture === 'Reared' ? ' (R)' : ' (S)';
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

    let extraLineIdx = 1;
    const activeBurns = !isDead ? (med?.activeBurns || []) : [];
    if (activeBurns.length > 0) {
      const topBurn = activeBurns.reduce((best, b) => ((b.burnTbsaPct || 0) > (best?.burnTbsaPct || 0) ? b : best), activeBurns[0]);
      const burnTxt = createSvgEl('text', {
        x: 0,
        y: lblY + 11 * extraLineIdx * pxScale,
        fill: '#fb923c',
        'font-size': 8.4 * pxScale,
        'font-weight': '700',
        'font-family': 'monospace',
        'text-anchor': 'middle',
        'pointer-events': 'none'
      }, rootG);
      burnTxt.textContent = `ON FIRE (${topBurn.elapsedSec.toFixed(1)}s • ${topBurn.lastDegree || 0}°)`;
      extraLineIdx++;
    }
    const bleedMl = med?.vitals?.bleedRateMlSec || 0;
    if (isDead || isUncon || medCond === 'stunned' || med?.paralyzed || med?.legsDisabled || bleedMl >= 0.4) {
      const medStatus = isDead
        ? 'KIA / DEAD'
        : isUncon
          ? 'UNCONSCIOUS'
          : medCond === 'stunned'
            ? 'STUN ' + (med.stunRemainingSec || 0).toFixed(0) + 's'
            : (med?.paralyzed ? 'PARALYZED' : med?.legsDisabled ? 'DOWNED' : 'IMPAIRED');
      const medSuffix = !isDead && bleedMl >= 0.4 ? ' • -' + bleedMl.toFixed(1) + ' mL/s' : '';
      const medTxt = createSvgEl('text', {
        x: 0,
        y: lblY + 11 * extraLineIdx * pxScale,
        fill: isDead ? '#9ca3af' : isUncon ? '#ff6b6b' : '#fde047',
        'font-size': 8.2 * pxScale,
        'font-weight': '700',
        'font-family': 'monospace',
        'text-anchor': 'middle',
        'pointer-events': 'none'
      }, rootG);
      medTxt.textContent = medStatus + medSuffix;
      extraLineIdx++;
    }

    const vSum = victimMap.get(c.id);
    if (vSum && (vSum.hits.length > 0 || vSum.burn || (vSum.blast && vSum.blast.peakOverpressureKpa >= 18))) {
      const hitTxt = createSvgEl('text', {
        x: 0,
        y: lblY + 11 * extraLineIdx * pxScale,
        fill: vSum.combined.incapacitationPct >= 40 ? '#ff807c' : '#3fb950',
        'font-size': 8.5 * pxScale,
        'font-weight': '700',
        'font-family': 'monospace',
        'text-anchor': 'middle',
        'pointer-events': 'none'
      }, rootG);
      if (vSum.burn) {
        hitTxt.textContent =
          (vSum.burn.burnDegree > 0 ? vSum.burn.burnDegree + '° Burn (' + (vSum.burn.burnTbsaPct || 0).toFixed(0) + '%)' : 'Thermal Shielded') +
          ' • ' + vSum.combined.incapacitationPct + '% Incap';
      } else if (vSum.blast) {
        const fragLbl = vSum.hits.length > 0 ? vSum.hits.length + ' Frag' + (vSum.hits.length > 1 ? 's' : '') + ' + ' : '';
        hitTxt.textContent = fragLbl + Math.round(vSum.blast.peakOverpressureKpa) + ' kPa • ' + vSum.combined.incapacitationPct + '% Incap';
      } else {
        hitTxt.textContent =
          vSum.hits.length + ' Hit' + (vSum.hits.length > 1 ? 's' : '') + ' • ' + vSum.combined.incapacitationPct + '% Incap';
      }
    }
  });

  container.replaceChildren(svg);
  mapViewState.svgEl = svg;
  mapViewState.dbRef = db;

  // Update map header geometry & zoom readout
  const zoomLbl = document.getElementById('map-zoom-label');
  if (zoomLbl) zoomLbl.textContent = Math.round(viewW) + 'm';

  const geoBadge = document.getElementById('map-geometry-badge');
  let losVis = null;
  if (geoBadge && shooter && target && shooter.id !== target.id) {
    const geo = computeShooterTargetGeometry(shooter, target);
    losVis = evaluateSightlineVisibility({
      shooter,
      target,
      rangeM: geo.exactRangeM,
      environment: envState,
      smokeClouds,
      obstacles,
      terrainFeatures,
      useMapEndpoints: true
    });
    let coverSuffix = '';
    if (losSummary.state === 'full' && losSummary.blockedHits.length > 0) {
      coverSuffix = ' • Cover: ' + losSummary.blockedHits.map((h) => h.label.split(' ')[0]).join(' + ');
    } else if (losSummary.state === 'partial') {
      coverSuffix = ' • Partial Cover (' + (losSummary.blockedHits[0]?.coverHeightM.toFixed(1) || '') + 'm)';
    } else if (losSummary.state === 'over') {
      coverSuffix = ' • Clears Low Cover';
    }
    const opticTag = losVis.opticKey && losVis.opticKey !== 'none' ? ' [' + losVis.opticShortLabel + ']' : '';
    const visSuffix = (losVis.contrastPct < 92 || opticTag) ? ' • LOS ' + losVis.contrastPct + '%' + opticTag : '';
    geoBadge.textContent = geo.exactRangeM.toFixed(1) + ' m @ ' + formatDeg(geo.azimuthDeg) + ' • ' + formatAspectLabel(geo.aspect) + coverSuffix + visSuffix;
  } else if (geoBadge) {
    geoBadge.textContent = 'Select Attacker & Target';
  }

  const envBadge = document.getElementById('map-env-badge');
  if (envBadge) {
    const vM = Math.round(Number.isFinite(envState.visibilityM) ? envState.visibilityM : 5000);
    const wS = (Number(envState.windSpeedMs) || 0).toFixed(1);
    const wD = Math.round(Number(envState.windDirDeg) || 0);
    const ambKey = envState.ambientLight || 'daylight';
    const ambTag = ambKey !== 'daylight' ? (AMBIENT_LIGHT_PRESETS[ambKey]?.shortLabel || ambKey) + ' • ' : '';
    const shOptic = shooter?.visionOptic && shooter.visionOptic !== 'none'
      ? ' • ' + (VISION_OPTIC_PRESETS[shooter.visionOptic]?.shortLabel || shooter.visionOptic)
      : '';
    const smokeBadge = losVis && losVis.inSmoke
      ? ' • ' + (losVis.irBlockedHit ? 'IR-SMOKE ' : 'SMOKE ') + 'LOS ' + losVis.contrastPct + '%'
      : (smokeClouds.length > 0 ? ' • ' + smokeClouds.length + ' Smoke' : '');
    const foliageBadge = losVis && losVis.inFoliage
      ? ' • Foliage LOS ' + losVis.contrastPct + '%'
      : (terrainFeatures.length > 0 ? ' • ' + terrainFeatures.length + ' Terrain' : '');
    envBadge.textContent = ambTag + 'Vis ' + vM + 'm • Wind ' + wS + 'm/s @ ' + wD + '°' + shOptic + smokeBadge + foliageBadge;
  }

  const syncBtn = document.getElementById('btn-map-sync');
  if (syncBtn) syncBtn.classList.toggle('active', Boolean(mapState.syncGeometry));

  container.classList.toggle('is-drawing', mapState.tool === 'wall' || mapState.tool === 'smoke' || mapState.tool === 'terrain' || mapState.tool === 'grenade_aim' || mapState.tool === 'move');
  document.getElementById('btn-map-tool-select')?.classList.toggle('active', mapState.tool === 'select');
  document.getElementById('btn-map-tool-move')?.classList.toggle('active', mapState.tool === 'move');
  document.getElementById('btn-map-tool-wall')?.classList.toggle('active', mapState.tool === 'wall');
  document.getElementById('btn-map-tool-smoke')?.classList.toggle('active', mapState.tool === 'smoke');
  document.getElementById('btn-map-tool-terrain')?.classList.toggle('active', mapState.tool === 'terrain');
  document.getElementById('map-move-opts')?.classList.toggle('hidden', mapState.tool !== 'move');
  document.getElementById('map-wall-draw-opts')?.classList.toggle('hidden', mapState.tool !== 'wall');
  document.getElementById('map-smoke-draw-opts')?.classList.toggle('hidden', mapState.tool !== 'smoke');
  document.getElementById('map-terrain-draw-opts')?.classList.toggle('hidden', mapState.tool !== 'terrain');
  document.getElementById('btn-map-clear-smoke')?.classList.toggle('hidden', smokeClouds.length === 0);
  document.getElementById('btn-map-clear-terrain')?.classList.toggle('hidden', terrainFeatures.length === 0);
  document.getElementById('btn-exp-pick-point')?.classList.toggle('active', mapState.tool === 'grenade_aim');

  const terDrawTypeEl = document.getElementById('map-terrain-type');
  const terDrawRadEl = document.getElementById('map-terrain-radius');
  populateTerrainTypeSelect(terDrawTypeEl);
  if (terDrawTypeEl && document.activeElement !== terDrawTypeEl) terDrawTypeEl.value = mapState.terrainDrawDefaults?.type || 'mud';
  if (terDrawRadEl && document.activeElement !== terDrawRadEl) terDrawRadEl.value = mapState.terrainDrawDefaults?.radiusM ?? 2.5;

  const mvComb = db.combatants.find((c) => c.id === mapState.selectedCombatantId) || db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0) || null;
  const mvHintEl = document.getElementById('map-move-target-hint');
  const mvSpdEl = document.getElementById('map-move-speed-info');
  const mvPaceEl = document.getElementById('map-move-pace');
  const mvDecEl = document.getElementById('map-move-decision');
  const mvAutoEl = document.getElementById('map-move-auto-face');
  const mvClrEl = document.getElementById('btn-map-clear-moves');
  const activePace = mapState.movePace || 'tactical';
  if (mvPaceEl && document.activeElement !== mvPaceEl) mvPaceEl.value = activePace;
  if (mvDecEl && document.activeElement !== mvDecEl) mvDecEl.value = mapState.decisionContext || 'replan';
  if (mvAutoEl && document.activeElement !== mvAutoEl) mvAutoEl.checked = mapState.moveAutoFace !== false;
  if (mvComb) {
    if (mvHintEl) mvHintEl.textContent = `Route ${mvComb.name} (${mvComb.posture}):`;
    const mvCaps = computeEffectiveCapabilities(mvComb, db);
    const spdMs = computeCombatantMoveSpeedMs(mvComb, activePace, mvCaps, terrainFeatures);
    const mvTer = mvComb.pos ? evaluateTerrainAtPoint(terrainFeatures, mvComb.pos.xM, mvComb.pos.yM) : null;
    const mvTerTag = mvTer ? ` (${mvTer.shortLabel})` : '';
    const gasTag = activePace === 'sprint' && mvCaps.sprintThrottled ? ' [Gassed — Sprint Throttled]' : '';
    if (mvSpdEl) mvSpdEl.textContent = spdMs > 0 ? `Speed: ${spdMs.toFixed(2)} m/s${mvTerTag}${gasTag}` : 'Immobilized (0.0 m/s)';
    if (mvClrEl) mvClrEl.disabled = !Array.isArray(mvComb.moveQueue) || mvComb.moveQueue.length === 0;
  }

  syncMapSelectionBar(db);
}

export function syncMapSelectionBar(db) {
  const obsId = db.map?.selectedObstacleId;
  const obs = obsId ? (db.map?.obstacles || []).find((o) => o.id === obsId) : null;
  const smkId = db.map?.selectedSmokeId;
  const smk = !obs && smkId ? (db.map?.smokeClouds || []).find((s) => s.id === smkId) : null;
  const terId = db.map?.selectedTerrainId;
  const ter = !obs && !smk && terId ? (db.map?.terrainFeatures || []).find((t) => t.id === terId) : null;
  const combBox = document.getElementById('map-sel-combatant-controls');
  const obsBox = document.getElementById('map-sel-obstacle-controls');
  const smkBox = document.getElementById('map-sel-smoke-controls');
  const terBox = document.getElementById('map-sel-terrain-controls');
  const nameEl = document.getElementById('map-sel-name');

  if (obs) {
    combBox?.classList.add('hidden');
    smkBox?.classList.add('hidden');
    terBox?.classList.add('hidden');
    obsBox?.classList.remove('hidden');
    const tierInfo = COVER_HEIGHT_TIERS[obs.heightTier] || COVER_HEIGHT_TIERS.medium;
    if (nameEl) nameEl.textContent = 'Wall: ' + obs.label + ' (' + tierInfo.heightM.toFixed(2) + 'm)';

    const lblEl = document.getElementById('map-obs-label');
    const matEl = document.getElementById('map-obs-material');
    const thkEl = document.getElementById('map-obs-thickness');
    const hgtEl = document.getElementById('map-obs-height');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = obs.label || '';
    if (matEl && document.activeElement !== matEl) matEl.value = obs.material || 'concrete';
    if (thkEl && document.activeElement !== thkEl) thkEl.value = obs.thicknessMm;
    if (hgtEl && document.activeElement !== hgtEl) hgtEl.value = obs.heightTier || 'medium';
    return;
  }

  if (smk) {
    combBox?.classList.add('hidden');
    obsBox?.classList.add('hidden');
    terBox?.classList.add('hidden');
    smkBox?.classList.remove('hidden');
    if (nameEl) nameEl.textContent = 'Smoke: ' + (smk.label || 'Cloud') + ' (' + (smk.baseRadiusM || 5.5).toFixed(1) + 'm)';
    const lblEl = document.getElementById('map-smk-label');
    const preEl = document.getElementById('map-smk-preset');
    const radEl = document.getElementById('map-smk-radius');
    const durEl = document.getElementById('map-smk-duration');
    const colEl = document.getElementById('map-smk-color');
    const irEl = document.getElementById('map-smk-ir');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = smk.label || '';
    if (preEl && document.activeElement !== preEl) preEl.value = smk.preset || 'tactical';
    if (radEl && document.activeElement !== radEl) radEl.value = smk.baseRadiusM || 5.5;
    if (durEl && document.activeElement !== durEl) durEl.value = smk.durationSec || 0;
    if (colEl && document.activeElement !== colEl) colEl.value = smk.color || '#cbd5e1';
    if (irEl && document.activeElement !== irEl) irEl.checked = Boolean(smk.irBlocking);
    return;
  }

  if (ter) {
    combBox?.classList.add('hidden');
    obsBox?.classList.add('hidden');
    smkBox?.classList.add('hidden');
    terBox?.classList.remove('hidden');
    const preset = TERRAIN_PRESETS[ter.type] || TERRAIN_PRESETS.mud;
    if (nameEl) nameEl.textContent = `Terrain: ${ter.label || preset.label} (${(ter.radiusM || 2.5).toFixed(1)}m • ${preset.moveMult.toFixed(2)}x Spd)`;
    const lblEl = document.getElementById('map-ter-label');
    const typeEl = document.getElementById('map-ter-type');
    const radEl = document.getElementById('map-ter-radius');
    populateTerrainTypeSelect(typeEl);
    if (lblEl && document.activeElement !== lblEl) lblEl.value = ter.label || '';
    if (typeEl && document.activeElement !== typeEl) typeEl.value = ter.type || 'mud';
    if (radEl && document.activeElement !== radEl) radEl.value = ter.radiusM || 2.5;
    return;
  }

  obsBox?.classList.add('hidden');
  smkBox?.classList.add('hidden');
  terBox?.classList.add('hidden');
  combBox?.classList.remove('hidden');

  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  const c = db.combatants.find((x) => x.id === selId) || null;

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
  if (posEl) {
    const spSpec = getSpeciesSpec(c);
    [...posEl.options].forEach((opt) => {
      const ok = spSpec.postures.includes(opt.value);
      opt.hidden = !ok;
      opt.disabled = !ok;
    });
    if (document.activeElement !== posEl) posEl.value = normalizePostureForSpecies(spSpec.key, c.posture);
  }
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

    if (mapViewState.dbRef.map?.tool === 'grenade_aim') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      callbacks.onPickExplosivePoint?.(snap(worldPt.xM), snap(worldPt.yM));
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'wall') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      const sx = snap(worldPt.xM);
      const sy = snap(worldPt.yM);
      mapViewState.drag = { mode: 'draw_wall', x1M: sx, y1M: sy, x2M: sx, y2M: sy };
      renderTacticalMap(mapViewState.dbRef);
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'smoke') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      callbacks.onAddSmoke?.({ xM: snap(worldPt.xM), yM: snap(worldPt.yM) });
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'terrain') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      const sx = snap(worldPt.xM);
      const sy = snap(worldPt.yM);
      const radiusM = Math.max(0.5, Math.min(15, Number(mapViewState.dbRef.map?.terrainDrawDefaults?.radiusM) || 2.5));
      mapViewState.hoverWorldPt = { xM: worldPt.xM, yM: worldPt.yM };
      mapViewState.drag = { mode: 'paint_terrain', pts: [{ xM: sx, yM: sy }], radiusM };
      renderTacticalMap(mapViewState.dbRef);
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'move') {
      e.preventDefault();
      const hitTok = e.target.closest('.map-token');
      if (hitTok) {
        const cid = hitTok.getAttribute('data-combatant-id');
        if (cid) callbacks.onSelectCombatant?.(cid);
        return;
      }
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      callbacks.onAddMoveWaypoint?.(snap(worldPt.xM), snap(worldPt.yM));
      return;
    }

    const obsHandle = e.target.closest('[data-obs-handle]');
    if (obsHandle) {
      e.preventDefault();
      const oid = obsHandle.getAttribute('data-obstacle-id');
      const end = obsHandle.getAttribute('data-obs-handle');
      callbacks.onSelectObstacle?.(oid);
      mapViewState.drag = { mode: 'move_obs_end', obstacleId: oid, end };
      return;
    }

    const obsEl = e.target.closest('.map-obstacle');
    if (obsEl) {
      e.preventDefault();
      const oid = obsEl.getAttribute('data-obstacle-id');
      const obs = (mapViewState.dbRef.map?.obstacles || []).find((o) => o.id === oid);
      callbacks.onSelectObstacle?.(oid);
      if (obs) {
        mapViewState.drag = {
          mode: 'move_obs',
          obstacleId: oid,
          startX: worldPt.xM,
          startY: worldPt.yM,
          origX1: obs.x1M,
          origY1: obs.y1M,
          origX2: obs.x2M,
          origY2: obs.y2M
        };
      }
      return;
    }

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

    const smkEl = e.target.closest('.map-smoke-cloud');
    if (smkEl) {
      e.preventDefault();
      const sid = smkEl.getAttribute('data-smoke-id');
      const smk = (mapViewState.dbRef.map?.smokeClouds || []).find((s) => s.id === sid);
      callbacks.onSelectSmoke?.(sid);
      if (smk) {
        mapViewState.drag = {
          mode: 'move_smoke',
          smokeId: sid,
          offsetX: smk.xM - worldPt.xM,
          offsetY: smk.yM - worldPt.yM
        };
      }
      return;
    }

    const terEl = e.target.closest('.map-terrain-feature');
    if (terEl) {
      e.preventDefault();
      const tid = terEl.getAttribute('data-terrain-id');
      const tf = (mapViewState.dbRef.map?.terrainFeatures || []).find((t) => t.id === tid);
      callbacks.onSelectTerrain?.(tid);
      if (tf) {
        mapViewState.drag = {
          mode: 'move_terrain',
          terrainId: tid,
          startX: worldPt.xM,
          startY: worldPt.yM,
          origPts: (tf.pts || []).map((p) => ({ xM: p.xM, yM: p.yM }))
        };
      }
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
      if (e.target.closest('#tactical-map-container')) {
        const pt = clientToWorldM(svg, e.clientX, e.clientY);
        if (pt) {
          mapViewState.hoverWorldPt = pt;
          if (mapViewState.brushEl && db.map?.tool === 'terrain') {
            mapViewState.brushEl.setAttribute('cx', pt.xM);
            mapViewState.brushEl.setAttribute('cy', -pt.yM);
            mapViewState.brushEl.setAttribute('display', 'inline');
          }
          if (hoverEl) {
            const terHover = evaluateTerrainAtPoint(db.map?.terrainFeatures || [], pt.xM, pt.yM);
            const terSuffix = terHover ? ` • ${terHover.label} (${terHover.moveMult.toFixed(2)}x)` : '';
            hoverEl.textContent = 'Cursor: (' + roundTenth(pt.xM).toFixed(1) + ', ' + roundTenth(pt.yM).toFixed(1) + ') m' + terSuffix;
          }
        }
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

    const step = e.shiftKey ? 0.5 : 0.1;
    const snap = (v) => roundTenth(Math.round(v / step) * step);

    if (d.mode === 'draw_wall') {
      d.x2M = snap(worldPt.xM);
      d.y2M = snap(worldPt.yM);
      renderTacticalMap(db);
    } else if (d.mode === 'paint_terrain') {
      const nx = snap(worldPt.xM);
      const ny = snap(worldPt.yM);
      mapViewState.hoverWorldPt = { xM: worldPt.xM, yM: worldPt.yM };
      const lastPt = d.pts[d.pts.length - 1];
      const minSpacing = Math.max(0.25, (d.radiusM || 2.5) * 0.25);
      if (!lastPt || Math.hypot(nx - lastPt.xM, ny - lastPt.yM) >= minSpacing) {
        d.pts.push({ xM: nx, yM: ny });
        renderTacticalMap(db);
      } else if (mapViewState.brushEl) {
        mapViewState.brushEl.setAttribute('cx', worldPt.xM);
        mapViewState.brushEl.setAttribute('cy', -worldPt.yM);
      }
    } else if (d.mode === 'move_terrain') {
      const dx = snap(worldPt.xM - d.startX);
      const dy = snap(worldPt.yM - d.startY);
      callbacks.onMoveTerrain?.(
        d.terrainId,
        d.origPts.map((p) => ({ xM: roundTenth(p.xM + dx), yM: roundTenth(p.yM + dy) }))
      );
    } else if (d.mode === 'move_obs_end') {
      callbacks.onMoveObstacleEnd?.(d.obstacleId, d.end, snap(worldPt.xM), snap(worldPt.yM));
    } else if (d.mode === 'move_obs') {
      const dx = snap(worldPt.xM - d.startX);
      const dy = snap(worldPt.yM - d.startY);
      callbacks.onMoveObstacle?.(
        d.obstacleId,
        roundTenth(d.origX1 + dx),
        roundTenth(d.origY1 + dy),
        roundTenth(d.origX2 + dx),
        roundTenth(d.origY2 + dy)
      );
    } else if (d.mode === 'move') {
      const nx = snap(worldPt.xM + d.offsetX);
      const ny = snap(worldPt.yM + d.offsetY);
      callbacks.onMoveCombatant?.(d.combatantId, nx, ny);
    } else if (d.mode === 'move_smoke') {
      const nx = snap(worldPt.xM + d.offsetX);
      const ny = snap(worldPt.yM + d.offsetY);
      callbacks.onMoveSmoke?.(d.smokeId, nx, ny);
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
    if (!mapViewState.drag) return;
    const d = mapViewState.drag;
    mapViewState.drag = null;
    container.classList.remove('is-panning');
    if (d.mode === 'draw_wall') {
      const len = Math.hypot(d.x2M - d.x1M, d.y2M - d.y1M);
      if (len >= 0.3) {
        callbacks.onAddObstacle?.({ x1M: d.x1M, y1M: d.y1M, x2M: d.x2M, y2M: d.y2M });
      } else {
        renderTacticalMap(mapViewState.dbRef);
      }
      return;
    }
    if (d.mode === 'paint_terrain') {
      if (Array.isArray(d.pts) && d.pts.length > 0) {
        callbacks.onAddTerrain?.({ pts: d.pts });
      } else {
        renderTacticalMap(mapViewState.dbRef);
      }
      return;
    }
    callbacks.onDragEnd?.();
  });

  container.addEventListener('wheel', (e) => {
    if (!mapViewState.svgEl || !mapViewState.dbRef) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.18 : 1 / 1.18;
    const pivot = clientToWorldM(mapViewState.svgEl, e.clientX, e.clientY);
    callbacks.onZoom?.(factor, pivot);
  }, { passive: false });
}
