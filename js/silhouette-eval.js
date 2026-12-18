/**
 * Off-screen SVG Hit-Zone, Anatomy & Vehicle Armor Evaluators for Browser Games & UI Panels.
 * Uses a single off-screen scratch container (`#svg-hit-scratch`) so `isPointInFill` works
 * reliably in Canvas/WebGL/Three.js/Phaser browser games without mounting visible `<svg>` elements.
 */

import {
  loadSilhouetteSvg,
  loadVehicleSilhouetteSvg,
  mountVehicleSvgSpec,
  parseTargetSilhouetteNodes,
  onSilhouetteRegistryChange
} from './loader.js';
import { getCombatantScale, formatHitZoneLabel } from './species.js';
import { parseZRangesAttr } from './terminal.js';
import { queryVehicleSvgHit } from './vehicle-terminal.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const ZONE_PRIORITY = Object.freeze([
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
]);

export const silhouetteEvalCache = new Map();
export const vehicleEvalCache = new Map();

export function clearSilhouetteEvaluators() {
  silhouetteEvalCache.clear();
  vehicleEvalCache.clear();
}

onSilhouetteRegistryChange(clearSilhouetteEvaluators);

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

/**
 * Load and cache an off-screen evaluator for a combatant/animal silhouette (`pathPrefix`, `aspect`).
 */
export async function getCachedSilhouetteEvaluator(pathPrefix, aspect = 'front') {
  const normPrefix = (pathPrefix || 'human/standing').toLowerCase();
  const normAspect = aspect || 'front';
  const key = normPrefix + '|' + normAspect;
  if (silhouetteEvalCache.has(key)) {
    return silhouetteEvalCache.get(key);
  }

  const innerSvg = await loadSilhouetteSvg(normPrefix, normAspect);
  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.setAttribute('viewBox', '-150 -150 300 300');
  const g = document.createElementNS(SVG_NS, 'g');
  parseTargetSilhouetteNodes(innerSvg).forEach((node) => {
    g.appendChild(document.importNode(node, true));
  });
  svgEl.appendChild(g);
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

/**
 * Evaluate a ballistic or melee strike against a cached target silhouette evaluator at `(impactXCm, impactYCm)`
 * where `+y` is upward and `0,0` is center-of-mass before combatant height scaling.
 */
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

/**
 * Load and cache an off-screen evaluator for a vehicle silhouette (`svgClass`, `aspect`).
 */
export async function getCachedVehicleEvaluator(svgClass = 'sedan', aspect = 'front') {
  const normClass = String(svgClass || 'sedan').toLowerCase().trim();
  const normAspect = String(aspect || 'front').toLowerCase().trim();
  const key = `${normClass}|${normAspect}`;
  if (vehicleEvalCache.has(key)) {
    return vehicleEvalCache.get(key);
  }

  const spec = await loadVehicleSilhouetteSvg(normClass, normAspect);
  const svgEl = document.createElementNS(SVG_NS, 'svg');
  mountVehicleSvgSpec(svgEl, spec);
  ensureHitScratchContainer().appendChild(svgEl);

  const entry = { svgEl, svgClass: normClass, aspect: normAspect, viewBox: spec.viewBox };
  vehicleEvalCache.set(key, entry);
  return entry;
}

/**
 * Query outer armor zone, wheel/track, internal modules, and crew seats at SVG coordinates `(svgXCm, svgYCm)`.
 * Accepts either a cached evaluator from `getCachedVehicleEvaluator` or a mounted `<svg>` element.
 */
export function evaluateCachedVehicleHit(evaluatorOrSvg, svgXCm, svgYCm) {
  const svgEl = evaluatorOrSvg?.svgEl || evaluatorOrSvg;
  return queryVehicleSvgHit(svgEl, svgXCm, svgYCm);
}
