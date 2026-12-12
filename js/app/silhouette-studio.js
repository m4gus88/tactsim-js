/**
 * Controller for the Multi-Angle Interactive Silhouette Studio (`partials/modals/silhouette-studio.html`).
 */

import {
  SVG_NS,
  createStudioSvgEl,
  initSilhouetteStudioDropdowns,
  renderStudioGrid,
  getShapeEditLayerType,
  listEditableShapes,
  renderShapeList,
  parsePolygonPoints,
  setPolygonPoints,
  translateSvgElement,
  renderSelectionHandles,
  renderShapeInspector,
  serializeWorkLayerMarkup
} from '../ui/silhouette-studio.js';
import {
  loadSilhouetteSvg,
  loadVehicleSilhouetteSvg,
  syncCustomSilhouettesRegistry
} from '../loader.js';
import {
  SPECIES_CATALOG,
  getCustomSpeciesFallbackMap,
  normalizePostureForSpecies
} from '../species.js';
import {
  VEHICLE_SILHOUETTE_TYPES,
  getCustomVehicleFallbackMap
} from '../vehicles.js';
import {
  buildTissueStack,
  parseZRangesAttr
} from '../terminal.js';
import { queryVehicleSvgHit } from '../vehicle-terminal.js';
import { appHooks, db, persistAndRefresh } from './state.js';

const TARGET_ASPECTS = ['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left'];
const VEHICLE_ASPECTS = ['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left', 'top'];
const MIRROR_ASPECT_PAIR = {
  'front-right': 'front-left',
  'front-left': 'front-right',
  'side-right': 'side-left',
  'side-left': 'side-right',
  'back-right': 'back-left',
  'back-left': 'back-right'
};

const ssState = {
  open: false,
  mode: 'target',
  itemId: null,
  fallbackPack: 'canine',
  pose: 'standing',
  aspect: 'front',
  viewBox: '-150 -150 300 300',
  tool: 'select',
  activeLayer: 'shell',
  selectedEl: null,
  polyDraftPts: [],
  testHitPt: null,
  dragOp: null,
  dirty: false
};

function getCurrentItem() {
  if (!ssState.itemId) return null;
  if (ssState.mode === 'vehicle') {
    return (db.customVehicleArchetypes || []).find((v) => v.id === ssState.itemId) || null;
  }
  return (db.customSpecies || []).find((s) => s.id === ssState.itemId) || null;
}

function getCurrentPackKey() {
  const item = getCurrentItem();
  if (!item) {
    const fb = String(ssState.fallbackPack || (ssState.mode === 'vehicle' ? 'sedan' : 'canine')).toLowerCase();
    if (ssState.mode === 'vehicle') return `vehicles/${fb}`;
    return `${fb}/${ssState.pose || 'standing'}`;
  }
  if (ssState.mode === 'vehicle') {
    const cls = String(item.svgClass || item.key || item.id).toLowerCase();
    return `vehicles/${cls}`;
  }
  return `${String(item.key || item.id).toLowerCase()}/${ssState.pose || 'standing'}`;
}

function syncDynamicRegistriesSafe() {
  syncCustomSilhouettesRegistry(
    db.customSilhouettes || {},
    getCustomSpeciesFallbackMap(),
    getCustomVehicleFallbackMap()
  );
}

function ensureTargetLayerContainer(workLayer, layerType) {
  if (layerType === 'shell') return workLayer;
  const targetAttr = layerType === 'detail'
    ? 'detail'
    : (ssState.mode === 'vehicle' ? 'internals' : 'anatomy');
  let grp = workLayer.querySelector(`:scope > g[data-layer="${targetAttr}"]`);
  if (!grp) {
    grp = createStudioSvgEl('g', {
      'data-layer': targetAttr,
      stroke: layerType === 'detail' ? '#94a3b8' : 'none',
      ...(layerType === 'detail' ? { fill: 'none', 'stroke-width': '0.9', 'pointer-events': 'none' } : {})
    }, workLayer);
  }
  return grp;
}

function applyDefaultShapeAttributes(el, layerType) {
  if (layerType === 'detail') {
    el.setAttribute('fill', 'none');
    el.setAttribute('stroke', '#94a3b8');
    el.setAttribute('stroke-width', '1.0');
    return;
  }
  if (ssState.mode === 'vehicle') {
    if (layerType === 'internal') {
      el.setAttribute('data-module', 'engine');
      el.setAttribute('data-module-label', 'Engine Block');
      el.setAttribute('data-z-ranges', '0.25-0.75');
      el.setAttribute('fill', '#ef4444');
      el.setAttribute('fill-opacity', '0.72');
      el.setAttribute('stroke', '#ef4444');
      el.setAttribute('stroke-width', '1.1');
    } else {
      el.setAttribute('data-armor-zone', 'Hull Plate');
      el.setAttribute('data-material', 'rha_steel');
      el.setAttribute('data-thickness-mm', '4.0');
      el.setAttribute('data-slope-deg', '15');
      el.setAttribute('fill', '#3b4757');
      el.setAttribute('stroke', '#788ba0');
      el.setAttribute('stroke-width', '1.8');
    }
  } else if (layerType === 'internal') {
    el.setAttribute('data-organ', 'Vital Organ');
    el.setAttribute('data-tissue', 'heart');
    el.setAttribute('data-z-ranges', '4.0-14.0');
    el.setAttribute('fill', '#c93b4b');
    el.setAttribute('fill-opacity', '0.78');
  } else {
    el.setAttribute('data-zone', 'Thorax (Center Mass)');
    el.setAttribute('data-depth-cm', '22');
    el.setAttribute('data-skin-cm', '0.3');
    el.setAttribute('data-fill-tissue', 'muscle');
    el.setAttribute('fill', '#3b4654');
    el.setAttribute('stroke', '#68788c');
    el.setAttribute('stroke-width', '0.9');
  }
}

function clientToCanvasPoint(clientX, clientY) {
  const canvas = document.getElementById('ss-canvas');
  if (!canvas) return { x: 0, y: 0 };
  const ctm = canvas.getScreenCTM?.();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return {
    x: Math.round(p.x * 10) / 10,
    y: Math.round(p.y * 10) / 10
  };
}

function refreshStudioChrome() {
  const canvas = document.getElementById('ss-canvas');
  const gridLayer = document.getElementById('ss-grid-layer');
  const workLayer = document.getElementById('ss-work-layer');
  const handlesLayer = document.getElementById('ss-handles-layer');
  const shapeList = document.getElementById('ss-shape-list');
  const aspBar = document.getElementById('ss-aspect-bar');

  const showXray = document.getElementById('ss-show-xray')?.checked !== false;
  const showGrid = document.getElementById('ss-show-grid')?.checked !== false;
  if (canvas) {
    canvas.setAttribute('viewBox', ssState.viewBox);
    canvas.classList.toggle('hide-xray', !showXray);
  }
  renderStudioGrid(gridLayer, ssState.viewBox, showGrid);

  const shapes = listEditableShapes(workLayer, ssState.mode);
  if (ssState.selectedEl && !shapes.some((s) => s.el === ssState.selectedEl)) {
    ssState.selectedEl = null;
  }
  renderShapeList(shapeList, shapes, ssState.selectedEl, (el) => {
    ssState.selectedEl = el;
    refreshStudioChrome();
  });
  renderSelectionHandles(handlesLayer, canvas, ssState.selectedEl, ssState.polyDraftPts, ssState.testHitPt, ssState.viewBox);
  renderShapeInspector(ssState.selectedEl, ssState.mode);

  // Sync aspect buttons
  const packKey = getCurrentPackKey();
  const customMap = (packKey && db.customSilhouettes?.[packKey]) || {};
  const aspects = ssState.mode === 'vehicle' ? VEHICLE_ASPECTS : TARGET_ASPECTS;
  if (aspBar) {
    aspBar.replaceChildren();
    aspects.forEach((asp) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dm-sil-asp-btn' + (asp === ssState.aspect ? ' active' : '') + (customMap[asp] ? ' has-custom' : '');
      btn.textContent = asp;
      btn.addEventListener('click', () => {
        if (ssState.dirty) saveCurrentAngleToDb(false);
        ssState.aspect = asp;
        loadCurrentAngleIntoCanvas(false);
      });
      aspBar.appendChild(btn);
    });
  }

  document.querySelectorAll('#ss-tool-grid [data-ss-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.ssTool === ssState.tool);
  });
  document.querySelectorAll('#ss-layer-switch [data-ss-layer]').forEach((b) => {
    b.classList.toggle('active', b.dataset.ssLayer === ssState.activeLayer);
  });
  const packLbl = document.getElementById('ss-pack-lbl');
  if (packLbl) packLbl.textContent = packKey ? `Pack: ${packKey} • ${ssState.aspect}` : '';
  const mirrorBtn = document.getElementById('btn-ss-mirror');
  if (mirrorBtn) mirrorBtn.disabled = !MIRROR_ASPECT_PAIR[ssState.aspect];
}

async function loadCurrentAngleIntoCanvas(forceStarter = false) {
  const item = getCurrentItem();
  const workLayer = document.getElementById('ss-work-layer');
  if (!workLayer || (!item && !ssState.fallbackPack)) return;

  ssState.selectedEl = null;
  ssState.polyDraftPts = [];
  ssState.testHitPt = null;
  const packKey = getCurrentPackKey();
  ssState.dirty = Boolean(forceStarter && packKey && db.customSilhouettes?.[packKey]?.[ssState.aspect]);

  try {
    if (forceStarter) {
      const fbCls = item ? (item.silhouetteBase || (ssState.mode === 'vehicle' ? 'sedan' : 'canine')) : ssState.fallbackPack;
      const starterPath = ssState.mode === 'vehicle'
        ? `assets/silhouettes/vehicles/${fbCls}-${ssState.aspect}.svg`
        : `assets/silhouettes/${fbCls}/${ssState.pose === 'reared' && fbCls === 'canine' ? 'standing' : ssState.pose}-${ssState.aspect}.svg`;
      const res = await fetch(starterPath);
      if (!res.ok) throw new Error(`Failed to load ${starterPath}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
      const svg = doc.querySelector('svg');
      const g = doc.querySelector('g');
      ssState.viewBox = svg?.getAttribute('viewBox') || (ssState.mode === 'vehicle' ? '-300 -180 600 260' : '-150 -150 300 300');
      workLayer.replaceChildren();
      if (g) {
        Array.from(g.childNodes).forEach((node) => {
          workLayer.appendChild(document.importNode(node, true));
        });
      }
    } else if (ssState.mode === 'vehicle') {
      const cls = item
        ? (item.svgClass || item.key || item.silhouetteBase || 'sedan')
        : (ssState.fallbackPack || 'sedan');
      const spec = await loadVehicleSilhouetteSvg(cls, ssState.aspect);
      ssState.viewBox = spec.viewBox || '-300 -180 600 260';
      workLayer.replaceChildren();
      (spec.childrenNodes || []).forEach((node) => {
        workLayer.appendChild(document.importNode(node, true));
      });
    } else {
      const prefix = item
        ? `${String(item.key || item.id).toLowerCase()}/${ssState.pose}`
        : `${String(ssState.fallbackPack || 'canine').toLowerCase()}/${ssState.pose}`;
      ssState.viewBox = '-150 -150 300 300';
      const markup = await loadSilhouetteSvg(prefix, ssState.aspect);
      const wrapSvg = `<svg xmlns="${SVG_NS}" viewBox="-150 -150 300 300"><g>${markup}</g></svg>`;
      const doc = new DOMParser().parseFromString(wrapSvg, 'image/svg+xml');
      const g = doc.querySelector('g');
      workLayer.replaceChildren();
      if (g) {
        Array.from(g.childNodes).forEach((node) => {
          workLayer.appendChild(document.importNode(node, true));
        });
      }
    }
  } catch (err) {
    workLayer.replaceChildren();
    const out = document.getElementById('ss-hit-readout');
    if (out) out.textContent = `Starter angle not found (${err.message}). Canvas blank & ready to draw.`;
  }

  refreshStudioChrome();
}

function saveCurrentAngleToDb(refreshCallerUi = true) {
  const workLayer = document.getElementById('ss-work-layer');
  const packKey = getCurrentPackKey();
  if (!workLayer || !packKey) return;

  const markup = serializeWorkLayerMarkup(workLayer);
  if (!db.customSilhouettes || typeof db.customSilhouettes !== 'object') db.customSilhouettes = {};
  if (!db.customSilhouettes[packKey]) db.customSilhouettes[packKey] = {};
  db.customSilhouettes[packKey][ssState.aspect] = {
    viewBox: ssState.viewBox || (ssState.mode === 'vehicle' ? '-300 -180 600 260' : '-150 -150 300 300'),
    markup
  };
  ssState.dirty = false;
  syncDynamicRegistriesSafe();
  persistAndRefresh();
  if (refreshCallerUi) {
    appHooks.refreshDataManager?.();
    appHooks.refreshBallisticsView?.();
    appHooks.refreshVehiclesView?.();
  }
}

function runTestRayAtPoint(pt) {
  const workLayer = document.getElementById('ss-work-layer');
  const out = document.getElementById('ss-hit-readout');
  if (!workLayer || !out) return;
  const domPt = new DOMPoint(pt.x, pt.y);

  if (ssState.mode === 'vehicle') {
    const hit = queryVehicleSvgHit(workLayer, pt.x, pt.y);
    if (!hit.hit) {
      out.textContent = `Ray @ (${pt.x}, ${pt.y}): MISS (off vehicle armor silhouette).`;
    } else {
      const mods = hit.moduleHits.length ? hit.moduleHits.map((m) => m.label).join(', ') : 'None';
      const seats = hit.seatHits.length ? hit.seatHits.map((s) => `${s.label} (${s.role})`).join(', ') : 'None';
      out.textContent =
        `HIT @ (${pt.x}, ${pt.y})\n` +
        `Plate: ${hit.armorZone.name}\n` +
        `Armor: ${hit.armorZone.thicknessMm} mm ${hit.armorZone.material} @ ${hit.armorZone.slopeDeg}°${hit.armorZone.hasEra ? ' + ERA' : ''}` +
        (hit.armorZone.wheelKey ? ` [Wheel: ${hit.armorZone.wheelKey}]` : '') +
        `\nModules: ${mods}\nCrew: ${seats}`;
    }
    return;
  }

  // Target ray test: reverse DOM priority on [data-zone] so top zones match
  const zoneShapes = Array.from(workLayer.querySelectorAll('[data-zone]')).reverse();
  let matched = null;
  for (const sh of zoneShapes) {
    if (typeof sh.isPointInFill === 'function' && sh.isPointInFill(domPt)) {
      matched = sh;
      break;
    }
  }
  if (!matched) {
    out.textContent = `Ray @ (${pt.x}, ${pt.y}) cm: MISS (outside all [data-zone] shapes).`;
    return;
  }

  const zoneName = matched.getAttribute('data-zone') || 'Torso';
  const depthCm = parseFloat(matched.getAttribute('data-depth-cm')) || 22;
  const skinCm = parseFloat(matched.getAttribute('data-skin-cm')) || 0.3;
  const fillTissue = matched.getAttribute('data-fill-tissue') || 'muscle';
  const organShapes = Array.from(workLayer.querySelectorAll('[data-layer="anatomy"] [data-organ]'));
  const anatomyHits = [];
  for (const osh of organShapes) {
    if (typeof osh.isPointInFill === 'function' && osh.isPointInFill(domPt)) {
      const zr = parseZRangesAttr(osh.getAttribute('data-z-ranges'));
      zr.forEach(([z0, z1]) => {
        anatomyHits.push({
          organ: osh.getAttribute('data-organ') || 'Organ',
          tissue: osh.getAttribute('data-tissue') || 'muscle',
          zStart: z0,
          zEnd: z1
        });
      });
    }
  }
  const stack = buildTissueStack({
    hitZone: zoneName,
    zoneProfile: { depthCm, skinCm, fillTissue },
    anatomyHits,
    angleOfFallDeg: 0,
    target: getCurrentItem() || SPECIES_CATALOG[ssState.fallbackPack] || null
  });
  const stackTxt = stack.map((layer) => `${layer.label} (${layer.thicknessCm.toFixed(1)} cm)`).join(' → ');
  out.textContent =
    `HIT @ (${pt.x}, ${pt.y}) cm\n` +
    `Zone: ${zoneName} (${depthCm} cm deep, skin ${skinCm} cm)\n` +
    `Organs Hit: ${anatomyHits.length ? anatomyHits.map((a) => `${a.organ} [${a.zStart}-${a.zEnd}cm]`).join(', ') : 'None (fill only)'}\n` +
    `Tissue Stack: ${stackTxt}`;
}

function mirrorCurrentAngleToOpposite() {
  const oppAsp = MIRROR_ASPECT_PAIR[ssState.aspect];
  const packKey = getCurrentPackKey();
  const workLayer = document.getElementById('ss-work-layer');
  if (!oppAsp || !packKey || !workLayer) return;

  saveCurrentAngleToDb(false);
  const clone = workLayer.cloneNode(true);
  const swapSymAttr = (el, attr, pairs) => {
    const cur = el.getAttribute(attr);
    if (!cur) return;
    if (pairs[cur]) el.setAttribute(attr, pairs[cur]);
  };
  const wheelPairs = { fl: 'fr', fr: 'fl', rl: 'rr', rr: 'rl', left_track: 'right_track', right_track: 'left_track' };
  const limbPairs = { front_left: 'front_right', front_right: 'front_left', rear_left: 'rear_right', rear_right: 'rear_left', left_arm: 'right_arm', right_arm: 'left_arm', left_leg: 'right_leg', right_leg: 'left_leg' };

  clone.querySelectorAll('[data-wheel-key]').forEach((el) => swapSymAttr(el, 'data-wheel-key', wheelPairs));
  clone.querySelectorAll('[data-limb]').forEach((el) => swapSymAttr(el, 'data-limb', limbPairs));

  // Negate simple editable primitives directly so vertex handles stay clean on the opposite angle
  let allDirectFlipped = true;
  const shapes = Array.from(clone.querySelectorAll('path, polygon, rect, ellipse, circle'));
  for (const el of shapes) {
    const tr = (el.getAttribute('transform') || '').trim() || el.closest('g[transform]');
    const tag = el.tagName.toLowerCase();
    if (!tr && tag === 'polygon') {
      const pts = parsePolygonPoints(el).map((p) => ({ x: -p.x, y: p.y }));
      setPolygonPoints(el, pts);
    } else if (!tr && tag === 'rect') {
      const x = parseFloat(el.getAttribute('x')) || 0;
      const w = parseFloat(el.getAttribute('width')) || 0;
      el.setAttribute('x', (-(x + w)).toFixed(1));
    } else if (!tr && (tag === 'ellipse' || tag === 'circle')) {
      const cx = parseFloat(el.getAttribute('cx')) || 0;
      el.setAttribute('cx', (-cx).toFixed(1));
    } else {
      allDirectFlipped = false;
      break;
    }
  }

  let mirroredMarkup = '';
  if (allDirectFlipped) {
    mirroredMarkup = serializeWorkLayerMarkup(clone);
  } else {
    mirroredMarkup = `<g transform="scale(-1, 1)">${serializeWorkLayerMarkup(clone)}</g>`;
  }

  if (!db.customSilhouettes[packKey]) db.customSilhouettes[packKey] = {};
  db.customSilhouettes[packKey][oppAsp] = {
    viewBox: ssState.viewBox || '-150 -150 300 300',
    markup: mirroredMarkup
  };
  syncDynamicRegistriesSafe();
  persistAndRefresh();
  ssState.aspect = oppAsp;
  loadCurrentAngleIntoCanvas(false);
  const out = document.getElementById('ss-hit-readout');
  if (out) out.textContent = `Mirrored layout cleanly onto "${oppAsp}" with left/right limb & wheel tags swapped.`;
}

function autoFitTargetBounds() {
  if (ssState.mode !== 'target') return;
  const item = getCurrentItem();
  const workLayer = document.getElementById('ss-work-layer');
  const canvas = document.getElementById('ss-canvas');
  if (!item || !workLayer || !canvas) return;

  const zoneEls = Array.from(workLayer.querySelectorAll('[data-zone]'));
  if (zoneEls.length === 0) {
    const out = document.getElementById('ss-hit-readout');
    if (out) out.textContent = 'Draw at least one outer Hit Zone shape before Auto-Fit Bounds.';
    return;
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let thoraxBox = null;
  const rootCtmInv = canvas.getCTM()?.inverse();
  zoneEls.forEach((el) => {
    try {
      const b = el.getBBox();
      const ctm = el.getCTM?.();
      let bx0 = b.x, by0 = b.y, bx1 = b.x + b.width, by1 = b.y + b.height;
      if (ctm && rootCtmInv) {
        const rel = rootCtmInv.multiply(ctm);
        const p1 = new DOMPoint(bx0, by0).matrixTransform(rel);
        const p2 = new DOMPoint(bx1, by1).matrixTransform(rel);
        bx0 = Math.min(p1.x, p2.x);
        bx1 = Math.max(p1.x, p2.x);
        by0 = Math.min(p1.y, p2.y);
        by1 = Math.max(p1.y, p2.y);
      }
      minX = Math.min(minX, bx0);
      minY = Math.min(minY, by0);
      maxX = Math.max(maxX, bx1);
      maxY = Math.max(maxY, by1);
      if ((el.getAttribute('data-zone') || '').includes('Thorax')) {
        thoraxBox = { x: bx0, y: by0, w: bx1 - bx0, h: by1 - by0 };
      }
    } catch (_) { /* ignore */ }
  });

  if (!Number.isFinite(minY)) return;
  const poseTitle = ssState.pose === 'prone' ? 'Prone' : (ssState.pose === 'reared' ? 'Reared' : (ssState.pose === 'crouched' ? 'Crouched' : 'Standing'));
  const spanH = Math.max(12, Math.round(maxY - minY));
  const spanW = Math.max(20, Math.round((maxX - minX) * 1.15));
  const gY = Math.round(maxY);
  const aimY = thoraxBox ? Math.round(-(thoraxBox.y + thoraxBox.h * 0.5)) : Math.round(-((minY + maxY) * 0.5));

  item.groundYByPosture[poseTitle] = gY;
  item.maxHeightByPosture[poseTitle] = spanH;
  item.midHeightByPosture[poseTitle] = Math.round(spanH * 0.54);
  item.defaultAimYByPosture[poseTitle] = aimY;
  item.boxWidthByPosture[poseTitle] = spanW;
  if (poseTitle === 'Standing') {
    item.refHeightCm = spanH;
    if (!Number.isFinite(item.defaultHeightCm)) item.defaultHeightCm = spanH;
  }

  persistAndRefresh();
  appHooks.refreshDataManager?.();
  const out = document.getElementById('ss-hit-readout');
  if (out) {
    out.textContent = `Calibrated ${poseTitle} Bounds from SVG:\nGround Y: ${gY} cm • Max Height: ${spanH} cm\nMid Height: ${item.midHeightByPosture[poseTitle]} cm • Aim Y: ${aimY} cm • Box Width: ${spanW} cm`;
  }
}

export function openSilhouetteStudio({ mode = 'target', itemId = null, fallbackPack = null, pose = 'standing', aspect = 'front' } = {}) {
  initSilhouetteStudioDropdowns();
  ssState.mode = mode === 'vehicle' ? 'vehicle' : 'target';
  ssState.itemId = itemId;
  ssState.fallbackPack = String(fallbackPack || (ssState.mode === 'vehicle' ? 'sedan' : 'canine')).toLowerCase();
  ssState.pose = pose === 'shooter' ? 'standing' : (pose || 'standing');
  ssState.aspect = aspect || 'front';
  ssState.tool = 'select';
  ssState.activeLayer = 'shell';
  ssState.selectedEl = null;
  ssState.polyDraftPts = [];
  ssState.testHitPt = null;
  ssState.dirty = false;

  const item = getCurrentItem();
  if (!item && !ssState.fallbackPack) return;

  const titleEl = document.getElementById('ss-modal-title');
  const badgeEl = document.getElementById('ss-type-badge');
  const poseWrap = document.getElementById('ss-pose-wrap');
  const poseSel = document.getElementById('ss-pose-select');
  const autoFitBtn = document.getElementById('btn-ss-autofit');

  const defaultTitle = ssState.mode === 'vehicle'
    ? (VEHICLE_SILHOUETTE_TYPES[ssState.fallbackPack] || ssState.fallbackPack)
    : (SPECIES_CATALOG[ssState.fallbackPack]?.label || ssState.fallbackPack);
  if (titleEl) titleEl.textContent = item ? `Silhouette Studio — ${item.name || item.label}` : `Silhouette Studio — Default: ${defaultTitle}`;
  if (badgeEl) badgeEl.textContent = ssState.mode === 'vehicle' ? 'Vehicle Armor' : 'Target Anatomy';
  if (autoFitBtn) autoFitBtn.classList.toggle('hidden', ssState.mode !== 'target' || !item);

  if (ssState.mode === 'target' && poseWrap && poseSel) {
    poseWrap.classList.remove('hidden');
    poseSel.replaceChildren();
    const builtInSp = SPECIES_CATALOG[ssState.fallbackPack] || SPECIES_CATALOG.canine;
    const isAnim = item ? item.isAnimal !== false : (builtInSp.isAnimal !== false);
    const postures = item ? (item.postures || ['Standing', 'Prone']) : (builtInSp.postures || ['Standing', 'Prone']);
    const opts = isAnim
      ? postures.map((p) => ({ value: p.toLowerCase(), label: p }))
      : [
          { value: 'standing', label: 'Standing (Shooter)' },
          { value: 'crouched', label: 'Crouched' },
          { value: 'crouched-melee', label: 'Crouched Melee' },
          { value: 'melee-1h', label: 'Melee 1H' },
          { value: 'melee-2h', label: 'Melee 2H' },
          { value: 'melee-shield', label: 'Melee Shield' },
          { value: 'prone', label: 'Prone' }
        ];
    opts.forEach((o) => poseSel.add(new Option(o.label, o.value)));
    if (!opts.some((o) => o.value === ssState.pose)) ssState.pose = opts[0]?.value || 'standing';
    poseSel.value = ssState.pose;
  } else if (poseWrap) {
    poseWrap.classList.add('hidden');
  }

  document.getElementById('silhouette-studio-modal')?.classList.remove('hidden');
  ssState.open = true;
  loadCurrentAngleIntoCanvas(false);
}

export function bindSilhouetteStudioEvents() {
  initSilhouetteStudioDropdowns();

  const closeStudio = () => {
    document.getElementById('silhouette-studio-modal')?.classList.add('hidden');
    ssState.open = false;
    ssState.dragOp = null;
    ssState.polyDraftPts = [];
  };

  document.getElementById('btn-ss-close')?.addEventListener('click', closeStudio);
  document.getElementById('btn-ss-save-angle')?.addEventListener('click', () => saveCurrentAngleToDb(true));
  document.getElementById('btn-ss-save-close')?.addEventListener('click', () => {
    saveCurrentAngleToDb(true);
    closeStudio();
  });

  document.getElementById('ss-pose-select')?.addEventListener('change', (e) => {
    if (ssState.dirty) saveCurrentAngleToDb(false);
    ssState.pose = e.target.value;
    loadCurrentAngleIntoCanvas(false);
  });

  document.getElementById('btn-ss-clone-starter')?.addEventListener('click', () => loadCurrentAngleIntoCanvas(true));
  document.getElementById('btn-ss-mirror')?.addEventListener('click', mirrorCurrentAngleToOpposite);
  document.getElementById('btn-ss-autofit')?.addEventListener('click', autoFitTargetBounds);
  document.getElementById('btn-ss-blank')?.addEventListener('click', () => {
    const workLayer = document.getElementById('ss-work-layer');
    if (workLayer) workLayer.replaceChildren();
    ssState.selectedEl = null;
    ssState.polyDraftPts = [];
    ssState.dirty = true;
    refreshStudioChrome();
  });

  document.querySelectorAll('#ss-tool-grid [data-ss-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ssState.tool = btn.dataset.ssTool;
      if (ssState.tool !== 'polygon') ssState.polyDraftPts = [];
      refreshStudioChrome();
    });
  });

  document.querySelectorAll('#ss-layer-switch [data-ss-layer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ssState.activeLayer = btn.dataset.ssLayer;
      refreshStudioChrome();
    });
  });

  document.getElementById('ss-show-xray')?.addEventListener('change', refreshStudioChrome);
  document.getElementById('ss-show-grid')?.addEventListener('change', refreshStudioChrome);

  // Shape ordering & lifecycle buttons
  document.getElementById('btn-ss-bring-fwd')?.addEventListener('click', () => {
    const el = ssState.selectedEl;
    if (el && el.nextElementSibling) {
      el.parentNode.insertBefore(el.nextElementSibling, el);
      ssState.dirty = true;
      refreshStudioChrome();
    }
  });
  document.getElementById('btn-ss-send-back')?.addEventListener('click', () => {
    const el = ssState.selectedEl;
    if (el && el.previousElementSibling) {
      el.parentNode.insertBefore(el, el.previousElementSibling);
      ssState.dirty = true;
      refreshStudioChrome();
    }
  });
  document.getElementById('btn-ss-dup-shape')?.addEventListener('click', () => {
    const el = ssState.selectedEl;
    if (!el || !el.parentNode) return;
    const copy = el.cloneNode(true);
    translateSvgElement(copy, 8, 8);
    el.parentNode.appendChild(copy);
    ssState.selectedEl = copy;
    ssState.dirty = true;
    refreshStudioChrome();
  });
  document.getElementById('btn-ss-del-shape')?.addEventListener('click', () => {
    const el = ssState.selectedEl;
    if (!el) return;
    el.remove();
    ssState.selectedEl = null;
    ssState.dirty = true;
    refreshStudioChrome();
  });

  // Canvas SVG interactive pointer logic
  const canvas = document.getElementById('ss-canvas');
  const workLayer = document.getElementById('ss-work-layer');

  const commitPolygonDraft = () => {
    if (ssState.polyDraftPts.length < 3 || !workLayer) {
      ssState.polyDraftPts = [];
      refreshStudioChrome();
      return;
    }
    const parent = ensureTargetLayerContainer(workLayer, ssState.activeLayer);
    const poly = createStudioSvgEl('polygon', {}, parent);
    setPolygonPoints(poly, ssState.polyDraftPts);
    applyDefaultShapeAttributes(poly, ssState.activeLayer);
    ssState.polyDraftPts = [];
    ssState.selectedEl = poly;
    ssState.tool = 'select';
    ssState.dirty = true;
    refreshStudioChrome();
  };

  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      if (!ssState.open) return;
      const pt = clientToCanvasPoint(e.clientX, e.clientY);

      if (ssState.tool === 'test' || e.shiftKey) {
        ssState.testHitPt = pt;
        runTestRayAtPoint(pt);
        refreshStudioChrome();
        return;
      }

      if (ssState.tool === 'polygon') {
        const pts = ssState.polyDraftPts;
        if (pts.length >= 3 && Math.hypot(pt.x - pts[0].x, pt.y - pts[0].y) < (ssState.mode === 'vehicle' ? 10 : 5)) {
          commitPolygonDraft();
          return;
        }
        pts.push(pt);
        refreshStudioChrome();
        return;
      }

      if (ssState.tool === 'rect' || ssState.tool === 'ellipse') {
        const parent = ensureTargetLayerContainer(workLayer, ssState.activeLayer);
        const tag = ssState.tool === 'rect' ? 'rect' : 'ellipse';
        const el = createStudioSvgEl(tag, tag === 'rect'
          ? { x: pt.x, y: pt.y, width: 2, height: 2 }
          : { cx: pt.x, cy: pt.y, rx: 2, ry: 2 }, parent);
        applyDefaultShapeAttributes(el, ssState.activeLayer);
        ssState.selectedEl = el;
        ssState.dragOp = { kind: 'draw-' + tag, anchor: pt, el };
        canvas.setPointerCapture?.(e.pointerId);
        refreshStudioChrome();
        return;
      }

      // Select / drag / handle manipulation
      const handleEl = e.target.closest?.('[data-ss-handle]');
      if (handleEl && ssState.selectedEl) {
        const hType = handleEl.getAttribute('data-ss-handle');
        if (hType === 'poly-vert') {
          const vIdx = parseInt(handleEl.getAttribute('data-ss-vidx'), 10);
          ssState.dragOp = { kind: 'poly-vert', el: ssState.selectedEl, vIdx };
          canvas.setPointerCapture?.(e.pointerId);
          return;
        }
        if (hType === 'poly-mid') {
          const afterIdx = parseInt(handleEl.getAttribute('data-ss-vidx'), 10);
          const pts = parsePolygonPoints(ssState.selectedEl);
          const next = pts[(afterIdx + 1) % pts.length];
          const midPt = { x: (pts[afterIdx].x + next.x) * 0.5, y: (pts[afterIdx].y + next.y) * 0.5 };
          pts.splice(afterIdx + 1, 0, midPt);
          setPolygonPoints(ssState.selectedEl, pts);
          ssState.dragOp = { kind: 'poly-vert', el: ssState.selectedEl, vIdx: afterIdx + 1 };
          ssState.dirty = true;
          canvas.setPointerCapture?.(e.pointerId);
          refreshStudioChrome();
          return;
        }
        if (hType === 'rect-corner') {
          const corner = handleEl.getAttribute('data-ss-corner');
          const rx = parseFloat(ssState.selectedEl.getAttribute('x')) || 0;
          const ry = parseFloat(ssState.selectedEl.getAttribute('y')) || 0;
          const rw = parseFloat(ssState.selectedEl.getAttribute('width')) || 10;
          const rh = parseFloat(ssState.selectedEl.getAttribute('height')) || 10;
          const anchor = {
            x: corner.includes('w') ? rx + rw : rx,
            y: corner.includes('n') ? ry + rh : ry
          };
          ssState.dragOp = { kind: 'rect-resize', el: ssState.selectedEl, anchor };
          canvas.setPointerCapture?.(e.pointerId);
          return;
        }
        if (hType === 'ellipse-axis') {
          const axis = handleEl.getAttribute('data-ss-axis');
          ssState.dragOp = { kind: 'ellipse-axis', el: ssState.selectedEl, axis };
          canvas.setPointerCapture?.(e.pointerId);
          return;
        }
      }

      const clickedShape = e.target.closest?.('path, polygon, rect, ellipse, circle');
      if (clickedShape && workLayer?.contains(clickedShape)) {
        ssState.selectedEl = clickedShape;
        ssState.dragOp = { kind: 'move', el: clickedShape, prevPt: pt };
        canvas.setPointerCapture?.(e.pointerId);
      } else {
        ssState.selectedEl = null;
      }
      refreshStudioChrome();
    });

    canvas.addEventListener('dblclick', () => {
      if (ssState.open && ssState.tool === 'polygon') commitPolygonDraft();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!ssState.open) return;
      const pt = clientToCanvasPoint(e.clientX, e.clientY);
      const st = document.getElementById('ss-coords-status');
      if (st) st.textContent = `X: ${pt.x.toFixed(1)}, Y: ${pt.y.toFixed(1)}`;
      if (!ssState.dragOp) return;

      const op = ssState.dragOp;
      ssState.dirty = true;
      if (op.kind === 'move') {
        const dx = pt.x - op.prevPt.x;
        const dy = pt.y - op.prevPt.y;
        translateSvgElement(op.el, dx, dy);
        op.prevPt = pt;
      } else if (op.kind === 'poly-vert') {
        const pts = parsePolygonPoints(op.el);
        if (pts[op.vIdx]) {
          pts[op.vIdx] = pt;
          setPolygonPoints(op.el, pts);
        }
      } else if (op.kind === 'rect-resize' || op.kind === 'draw-rect') {
        const x = Math.min(op.anchor.x, pt.x);
        const y = Math.min(op.anchor.y, pt.y);
        const w = Math.max(2, Math.abs(pt.x - op.anchor.x));
        const h = Math.max(2, Math.abs(pt.y - op.anchor.y));
        op.el.setAttribute('x', x.toFixed(1));
        op.el.setAttribute('y', y.toFixed(1));
        op.el.setAttribute('width', w.toFixed(1));
        op.el.setAttribute('height', h.toFixed(1));
      } else if (op.kind === 'draw-ellipse') {
        const cx = (op.anchor.x + pt.x) * 0.5;
        const cy = (op.anchor.y + pt.y) * 0.5;
        const rx = Math.max(1.5, Math.abs(pt.x - op.anchor.x) * 0.5);
        const ry = Math.max(1.5, Math.abs(pt.y - op.anchor.y) * 0.5);
        op.el.setAttribute('cx', cx.toFixed(1));
        op.el.setAttribute('cy', cy.toFixed(1));
        op.el.setAttribute('rx', rx.toFixed(1));
        op.el.setAttribute('ry', ry.toFixed(1));
      } else if (op.kind === 'ellipse-axis') {
        const cx = parseFloat(op.el.getAttribute('cx')) || 0;
        const cy = parseFloat(op.el.getAttribute('cy')) || 0;
        if (op.el.tagName.toLowerCase() === 'circle') {
          op.el.setAttribute('r', Math.max(2, Math.hypot(pt.x - cx, pt.y - cy)).toFixed(1));
        } else if (op.axis === 'rx') {
          op.el.setAttribute('rx', Math.max(2, Math.abs(pt.x - cx)).toFixed(1));
        } else {
          op.el.setAttribute('ry', Math.max(2, Math.abs(pt.y - cy)).toFixed(1));
        }
      }
      renderSelectionHandles(document.getElementById('ss-handles-layer'), canvas, ssState.selectedEl, ssState.polyDraftPts, ssState.testHitPt, ssState.viewBox);
    });

    canvas.addEventListener('pointerup', () => {
      if (!ssState.dragOp) return;
      const wasDraw = ssState.dragOp.kind === 'draw-rect' || ssState.dragOp.kind === 'draw-ellipse';
      ssState.dragOp = null;
      if (wasDraw) ssState.tool = 'select';
      refreshStudioChrome();
    });
  }

  window.addEventListener('keydown', (e) => {
    if (!ssState.open) return;
    if (e.key === 'Enter' && ssState.tool === 'polygon') {
      e.preventDefault();
      commitPolygonDraft();
    } else if (e.key === 'Escape' && ssState.tool === 'polygon') {
      ssState.polyDraftPts = [];
      refreshStudioChrome();
    }
  });

  // Inspector live attribute binding
  const bindAttr = (id, fn) => {
    const el = document.getElementById(id);
    if (!el) return;
    const handler = () => {
      if (!ssState.selectedEl) return;
      fn(ssState.selectedEl, el.value);
      ssState.dirty = true;
      renderShapeList(document.getElementById('ss-shape-list'), listEditableShapes(document.getElementById('ss-work-layer'), ssState.mode), ssState.selectedEl, (sEl) => {
        ssState.selectedEl = sEl;
        refreshStudioChrome();
      });
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  };

  // Target Shell
  bindAttr('ss-ts-zone', (s, v) => s.setAttribute('data-zone', v));
  bindAttr('ss-ts-depth', (s, v) => s.setAttribute('data-depth-cm', String(Math.max(1, parseFloat(v) || 18))));
  bindAttr('ss-ts-skin', (s, v) => s.setAttribute('data-skin-cm', String(Math.max(0, parseFloat(v) || 0.25))));
  bindAttr('ss-ts-tissue', (s, v) => s.setAttribute('data-fill-tissue', v));
  bindAttr('ss-ts-limb', (s, v) => { if (v) s.setAttribute('data-limb', v); else s.removeAttribute('data-limb'); });
  bindAttr('ss-ts-fill', (s, v) => s.setAttribute('fill', v));

  // Target Organ
  bindAttr('ss-to-organ', (s, v) => s.setAttribute('data-organ', v));
  bindAttr('ss-to-tissue', (s, v) => s.setAttribute('data-tissue', v));
  const syncTargetZ = () => {
    if (!ssState.selectedEl) return;
    const z0 = Math.max(0, parseFloat(document.getElementById('ss-to-z0')?.value) || 0);
    const z1 = Math.max(z0 + 0.2, parseFloat(document.getElementById('ss-to-z1')?.value) || 10);
    ssState.selectedEl.setAttribute('data-z-ranges', `${z0.toFixed(1)}-${z1.toFixed(1)}`);
    ssState.dirty = true;
  };
  document.getElementById('ss-to-z0')?.addEventListener('input', syncTargetZ);
  document.getElementById('ss-to-z1')?.addEventListener('input', syncTargetZ);
  bindAttr('ss-to-limb', (s, v) => { if (v.trim()) s.setAttribute('data-limb', v.trim()); else s.removeAttribute('data-limb'); });
  bindAttr('ss-to-fill', (s, v) => s.setAttribute('fill', v));

  // Vehicle Armor
  bindAttr('ss-va-zone', (s, v) => s.setAttribute('data-armor-zone', v));
  bindAttr('ss-va-mat', (s, v) => s.setAttribute('data-material', v));
  bindAttr('ss-va-thick', (s, v) => s.setAttribute('data-thickness-mm', String(Math.max(0.5, parseFloat(v) || 2))));
  bindAttr('ss-va-slope', (s, v) => s.setAttribute('data-slope-deg', String(Math.min(85, Math.max(0, parseFloat(v) || 0)))));
  bindAttr('ss-va-era', (s, v) => { if (v === 'true') s.setAttribute('data-era', 'true'); else s.removeAttribute('data-era'); });
  bindAttr('ss-va-wheel', (s, v) => { if (v) s.setAttribute('data-wheel-key', v); else s.removeAttribute('data-wheel-key'); });
  bindAttr('ss-va-fill', (s, v) => s.setAttribute('fill', v));

  // Vehicle Internals
  const syncVehInternal = () => {
    const s = ssState.selectedEl;
    if (!s || getShapeEditLayerType(s) !== 'internal') return;
    const kind = document.getElementById('ss-vi-kind')?.value || 'module';
    const lbl = document.getElementById('ss-vi-label')?.value || '';
    const z0 = Math.min(0.96, Math.max(0, parseFloat(document.getElementById('ss-vi-z0')?.value) || 0.2));
    const z1 = Math.min(1.0, Math.max(z0 + 0.04, parseFloat(document.getElementById('ss-vi-z1')?.value) || 0.8));
    s.setAttribute('data-z-ranges', `${z0.toFixed(2)}-${z1.toFixed(2)}`);
    if (kind === 'seat') {
      s.removeAttribute('data-module');
      s.removeAttribute('data-module-label');
      s.setAttribute('data-seat-role', document.getElementById('ss-vi-seat')?.value || 'driver');
      s.setAttribute('data-seat-label', lbl || 'Driver');
    } else {
      s.removeAttribute('data-seat-role');
      s.removeAttribute('data-seat-label');
      s.setAttribute('data-module', document.getElementById('ss-vi-mod')?.value || 'engine');
      s.setAttribute('data-module-label', lbl || 'Module');
    }
    ssState.dirty = true;
    renderShapeInspector(s, ssState.mode);
    renderShapeList(document.getElementById('ss-shape-list'), listEditableShapes(document.getElementById('ss-work-layer'), ssState.mode), s, (sel) => {
      ssState.selectedEl = sel;
      refreshStudioChrome();
    });
  };
  ['ss-vi-kind', 'ss-vi-mod', 'ss-vi-seat', 'ss-vi-label', 'ss-vi-z0', 'ss-vi-z1'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', syncVehInternal);
    document.getElementById(id)?.addEventListener('input', syncVehInternal);
  });
  bindAttr('ss-vi-fill', (s, v) => s.setAttribute('fill', v));
}

Object.assign(appHooks, { openSilhouetteStudio });
