import { getLimbLabel, isArmLimbKey, isLegLimbKey } from './species.js';
import { getGameSettings, applyMedicalEraSurvivalCap, scaleSurvivalProb, scaleEventProb } from './settings.js';
import { interceptEnergyShield, computeCombatantCyberwareBonuses } from './scifi.js';

const GRAINS_TO_KG = 0.00006479891;
const DEG_TO_RAD = Math.PI / 180;

export const TISSUE_PROPERTIES = {
  skin: { label: 'Skin', rho: 1100.0, ryieldMpa: 2.5, elasticity: 1.0, color: '#8d6e63' },
  muscle: { label: 'Skeletal Muscle', rho: 1060.0, ryieldMpa: 0.40, elasticity: 0.85, color: '#7f3b43' },
  lung: { label: 'Lung (Aerated)', rho: 420.0, ryieldMpa: 0.22, elasticity: 0.90, color: '#9e5c70' },
  heart: { label: 'Heart / Vessels', rho: 1060.0, ryieldMpa: 0.38, elasticity: 0.25, color: '#b83244' },
  liver: { label: 'Liver / Spleen', rho: 1060.0, ryieldMpa: 0.34, elasticity: 0.20, color: '#7a2b3d' },
  brain: { label: 'Brain Tissue', rho: 1040.0, ryieldMpa: 0.18, elasticity: 0.12, color: '#c46b8e' },
  viscera: { label: 'Abdominal Viscera', rho: 1020.0, ryieldMpa: 0.28, elasticity: 0.55, color: '#8e5a4f' },
  artery: { label: 'Major Artery', rho: 1060.0, ryieldMpa: 0.45, elasticity: 0.35, color: '#cf3838' },
  rib_bone: { label: 'Rib / Sternum', rho: 1400.0, ryieldMpa: 40.0, elasticity: 0.08, color: '#cfc5b0' },
  bone: { label: 'Cortical Bone', rho: 1850.0, ryieldMpa: 100.0, elasticity: 0.05, color: '#ded5c3' }
};

export const BULLET_TERMINAL_TYPES = {
  FMJ: { label: 'FMJ (Full Metal Jacket)', cdPoint: 0.24, cdYaw: 1.05, maxExpand: 1.02, neckFactor: 1.10, fragThresholdMs: 950.0 },
  OTM: { label: 'OTM / Match HPBT', cdPoint: 0.25, cdYaw: 1.15, maxExpand: 1.12, neckFactor: 0.72, fragThresholdMs: 640.0 },
  JHP: { label: 'JHP / Soft Point', cdPoint: 0.30, cdYaw: 1.05, maxExpand: 1.72, neckFactor: 0.35, fragThresholdMs: 500.0 },
  AP: { label: 'AP (Armor-Piercing)', cdPoint: 0.22, cdYaw: 0.98, maxExpand: 1.00, neckFactor: 1.45, fragThresholdMs: 1250.0 },
  Pellet: { label: 'Buckshot / Birdshot Pellet', cdPoint: 0.48, cdYaw: 0.52, maxExpand: 1.08, neckFactor: 2.00, fragThresholdMs: 2000.0 },
  Slug: { label: 'Shotgun Lead Slug', cdPoint: 0.36, cdYaw: 0.65, maxExpand: 1.28, neckFactor: 0.60, fragThresholdMs: 650.0 },
  Fragment: { label: 'Explosive Fragment / Shrapnel', cdPoint: 0.72, cdYaw: 0.85, maxExpand: 1.00, neckFactor: 0.90, fragThresholdMs: 2500.0 },
  Broadhead: { label: 'Broadhead Arrow / Bolt', cdPoint: 0.28, cdYaw: 0.90, maxExpand: 1.00, neckFactor: 2.00, fragThresholdMs: 2500.0, isArrow: true, defaultTipMm2: 14.0, defaultCutWidthMm: 26.0 },
  Bodkin: { label: 'Bodkin AP Arrow / Quarrel', cdPoint: 0.22, cdYaw: 0.85, maxExpand: 1.00, neckFactor: 2.50, fragThresholdMs: 2500.0, isArrow: true, defaultTipMm2: 2.2, defaultCutWidthMm: 5.5 },
  FieldPoint: { label: 'Field / Target Arrow', cdPoint: 0.30, cdYaw: 0.85, maxExpand: 1.00, neckFactor: 2.00, fragThresholdMs: 2500.0, isArrow: true, defaultTipMm2: 7.5, defaultCutWidthMm: 9.0 }
};

export function isArrowProjectile(ammoOrType) {
  const key = typeof ammoOrType === 'string' ? ammoOrType : ammoOrType?.bulletType;
  return Boolean(key && BULLET_TERMINAL_TYPES[key]?.isArrow);
}

export const COVER_MATERIALS = {
  none: { label: 'None (No Cover)', defaultMm: 0, rho: 0, ryieldMpa: 0, apFactor: 1.0, hard: false, color: '#3b4654' },
  drywall: { label: 'Drywall / Gypsum', defaultMm: 13, rho: 800.0, ryieldMpa: 18.0, apFactor: 0.9, hard: false, color: '#9ca3af' },
  softwood: { label: 'Pine / Softwood', defaultMm: 50, rho: 520.0, ryieldMpa: 55.0, apFactor: 0.75, hard: false, color: '#a17a4d' },
  hardwood: { label: 'Oak / Hardwood', defaultMm: 50, rho: 750.0, ryieldMpa: 110.0, apFactor: 0.72, hard: true, color: '#7c5832' },
  sandbag: { label: 'Sandbag / Packed Earth', defaultMm: 200, rho: 1650.0, ryieldMpa: 140.0, apFactor: 0.75, hard: true, color: '#b59f6b' },
  brick: { label: 'Masonry Brick', defaultMm: 100, rho: 1950.0, ryieldMpa: 380.0, apFactor: 0.65, hard: true, color: '#a64d3d' },
  concrete: { label: 'Concrete', defaultMm: 100, rho: 2350.0, ryieldMpa: 680.0, apFactor: 0.60, hard: true, color: '#6b7280' },
  car_door: { label: 'Auto Door Steel', defaultMm: 2.0, rho: 7850.0, ryieldMpa: 1500.0, apFactor: 0.50, hard: true, color: '#64748b' },
  mild_steel: { label: 'Mild Steel', defaultMm: 6.0, rho: 7850.0, ryieldMpa: 2400.0, apFactor: 0.45, hard: true, color: '#475569' },
  rha_steel: { label: 'RHA Armor Steel', defaultMm: 8.0, rho: 7850.0, ryieldMpa: 7600.0, apFactor: 0.28, hard: true, color: '#334155' },
  ballistic_glass: { label: 'Laminated Glass', defaultMm: 35, rho: 2500.0, ryieldMpa: 480.0, apFactor: 0.65, hard: true, color: '#38bdf8' }
};

export const COVER_HEIGHT_TIERS = {
  low: { label: 'Prone Cover (0.45 m)', heightM: 0.45 },
  medium: { label: 'Crouching Cover (1.10 m)', heightM: 1.10 },
  high: { label: 'Standing Wall (2.40 m)', heightM: 2.40 }
};

const DEFAULT_BODY_ARMORS = {
  none: { label: 'None (Unarmored)', slot: 'body', era: 'all', massKg: 0.0, thicknessMm: 0, rho: 0, ryieldMpa: 0, spitzerCut: 1.0, apFactor: 1.0, bfdScale: 0, cutDefeatJ: 0, pierceDefeatJ: 0, pierceTipFactor: 1.0, bluntDamping: 0.0, flashAtten: 0.0, sustainedFactor: 1.0, meltRisk: false, covers: [], color: '#3b4654' },
  stab_vest: { label: 'KR2/SP2 Anti-Stab Vest', slot: 'body', era: 'modern', massKg: 2.4, thicknessMm: 6.5, rho: 1280.0, ryieldMpa: 420.0, spitzerCut: 0.35, apFactor: 0.70, bfdScale: 0.95, cutDefeatJ: 175, pierceDefeatJ: 145, pierceTipFactor: 0.95, bluntDamping: 0.22, flashAtten: 0.74, sustainedFactor: 0.42, meltRisk: true, covers: ['Thorax', 'Abdomen'], color: '#475569' },
  kevlar_iiia: { label: 'NIJ IIIA Soft Kevlar', slot: 'body', era: 'modern', massKg: 2.8, thicknessMm: 8.0, rho: 1440.0, ryieldMpa: 1350.0, spitzerCut: 0.18, apFactor: 0.45, bfdScale: 1.10, cutDefeatJ: 115, pierceDefeatJ: 28, pierceTipFactor: 0.32, bluntDamping: 0.15, flashAtten: 0.80, sustainedFactor: 0.36, meltRisk: false, covers: ['Thorax', 'Abdomen'], color: '#5b7083' },
  uhmwpe_iii: { label: 'NIJ III UHMWPE Plate', slot: 'body', era: 'modern', massKg: 4.2, thicknessMm: 22.0, rho: 970.0, ryieldMpa: 3250.0, spitzerCut: 1.0, apFactor: 0.26, bfdScale: 0.55, cutDefeatJ: 450, pierceDefeatJ: 340, pierceTipFactor: 0.95, bluntDamping: 0.68, flashAtten: 0.86, sustainedFactor: 0.28, meltRisk: true, covers: ['Thorax'], color: '#4b6378' },
  steel_iii: { label: 'NIJ III AR500 Steel', slot: 'body', era: 'modern', massKg: 8.6, thicknessMm: 7.0, rho: 7850.0, ryieldMpa: 9200.0, spitzerCut: 1.0, apFactor: 0.22, bfdScale: 0.08, cutDefeatJ: 800, pierceDefeatJ: 700, pierceTipFactor: 1.0, bluntDamping: 0.75, flashAtten: 0.94, sustainedFactor: 0.22, meltRisk: false, covers: ['Thorax'], color: '#64748b' },
  ceramic_iv: { label: 'NIJ IV Ceramic Plate', slot: 'body', era: 'modern', massKg: 7.4, thicknessMm: 24.0, rho: 2550.0, ryieldMpa: 3600.0, spitzerCut: 1.0, apFactor: 0.85, bfdScale: 0.25, cutDefeatJ: 550, pierceDefeatJ: 420, pierceTipFactor: 0.95, bluntDamping: 0.72, flashAtten: 0.95, sustainedFactor: 0.20, meltRisk: false, covers: ['Thorax'], color: '#3f5163' }
};

const DEFAULT_HELMETS = {
  none: { label: 'None (No Helmet)', slot: 'helmet', era: 'all', massKg: 0.0, thicknessMm: 0, rho: 0, ryieldMpa: 0, spitzerCut: 1.0, apFactor: 1.0, bfdScale: 0, cutDefeatJ: 0, pierceDefeatJ: 0, pierceTipFactor: 1.0, bluntDamping: 0.0, flashAtten: 0.0, sustainedFactor: 1.0, meltRisk: false, covers: [], color: '#3b4654' },
  riot_helmet: { label: 'Lexan Riot Helmet + Visor', slot: 'helmet', era: 'modern', massKg: 1.9, thicknessMm: 4.5, rho: 1200.0, ryieldMpa: 260.0, spitzerCut: 0.85, apFactor: 0.8, bfdScale: 0.40, cutDefeatJ: 190, pierceDefeatJ: 115, pierceTipFactor: 0.85, bluntDamping: 0.58, flashAtten: 0.72, sustainedFactor: 0.48, meltRisk: true, covers: ['Head'], color: '#334155' },
  kevlar_ach: { label: 'ACH Kevlar (IIIA)', slot: 'helmet', era: 'modern', massKg: 1.5, thicknessMm: 9.0, rho: 1440.0, ryieldMpa: 1250.0, spitzerCut: 0.18, apFactor: 0.45, bfdScale: 0.95, cutDefeatJ: 260, pierceDefeatJ: 185, pierceTipFactor: 0.80, bluntDamping: 0.62, flashAtten: 0.86, sustainedFactor: 0.30, meltRisk: false, covers: ['Head'], color: '#5b7083' },
  uhmwpe_fast: { label: 'High-Cut UHMWPE (IIIA+)', slot: 'helmet', era: 'modern', massKg: 1.3, thicknessMm: 10.0, rho: 970.0, ryieldMpa: 1450.0, spitzerCut: 0.24, apFactor: 0.42, bfdScale: 0.85, cutDefeatJ: 280, pierceDefeatJ: 210, pierceTipFactor: 0.85, bluntDamping: 0.64, flashAtten: 0.84, sustainedFactor: 0.32, meltRisk: true, covers: ['Head'], color: '#4b6378' },
  steel_ssh68: { label: 'Steel Helmet (SSh-68)', slot: 'helmet', era: 'modern', massKg: 1.5, thicknessMm: 1.5, rho: 7850.0, ryieldMpa: 2600.0, spitzerCut: 1.0, apFactor: 0.45, bfdScale: 0.35, cutDefeatJ: 420, pierceDefeatJ: 280, pierceTipFactor: 0.90, bluntDamping: 0.56, flashAtten: 0.92, sustainedFactor: 0.26, meltRisk: false, covers: ['Head'], color: '#64748b' },
  titanium_altyn: { label: 'Titanium Assault (Altyn)', slot: 'helmet', era: 'modern', massKg: 3.6, thicknessMm: 4.0, rho: 4430.0, ryieldMpa: 4200.0, spitzerCut: 1.0, apFactor: 0.48, bfdScale: 0.32, cutDefeatJ: 600, pierceDefeatJ: 440, pierceTipFactor: 0.95, bluntDamping: 0.72, flashAtten: 0.95, sustainedFactor: 0.22, meltRisk: false, covers: ['Head'], color: '#6b7280' }
};

export const BODY_ARMOR_PRESETS = Object.fromEntries(
  Object.entries(DEFAULT_BODY_ARMORS).map(([k, v]) => [k, Object.assign({}, v)])
);

export const HELMET_PRESETS = Object.fromEntries(
  Object.entries(DEFAULT_HELMETS).map(([k, v]) => [k, Object.assign({}, v)])
);

export const ARMOR_COVERAGE_MODES = {
  thorax: { label: 'Chest Plate (Thorax)', covers: ['Thorax'] },
  thorax_abd: { label: 'Vest / Cuirass (Thorax + Abdomen)', covers: ['Thorax', 'Abdomen'] },
  thorax_abd_arms: { label: 'Torso + Arms Armor (Thorax + Abdomen + Arms)', covers: ['Thorax', 'Abdomen', 'Arms'] },
  full_body: { label: 'Full Suit / Hide (Torso + Limbs)', covers: ['Thorax', 'Abdomen', 'Arms', 'Legs'] },
  head: { label: 'Head / Cranium (Helmet)', covers: ['Head'] }
};

export function coversModeToArray(mode, slot = 'body') {
  if (slot === 'helmet') return ['Head'];
  return (ARMOR_COVERAGE_MODES[mode] || ARMOR_COVERAGE_MODES.thorax_abd).covers.slice();
}

export function coversArrayToMode(covers, slot = 'body') {
  if (slot === 'helmet') return 'head';
  const arr = Array.isArray(covers) ? covers : [];
  if (arr.includes('Legs')) return 'full_body';
  if (arr.includes('Arms')) return 'thorax_abd_arms';
  if (arr.includes('Abdomen')) return 'thorax_abd';
  return 'thorax';
}

export function hitZoneMatchesArmorCover(hitZone, covers = []) {
  if (!hitZone || !Array.isArray(covers) || covers.length === 0) return false;
  if (covers.some((prefix) => hitZone.includes(prefix))) return true;
  if (covers.includes('Arms') && hitZone.includes('Arm')) return true;
  if (covers.includes('Legs') && hitZone.includes('Leg')) return true;
  return false;
}

export function inferLimbKeyFromHitZone(hitZone) {
  if (!hitZone || typeof hitZone !== 'string') return null;
  if (hitZone.includes('Front-Right')) return 'front_right';
  if (hitZone.includes('Front-Left')) return 'front_left';
  if (hitZone.includes('Rear-Right')) return 'rear_right';
  if (hitZone.includes('Rear-Left')) return 'rear_left';
  if (hitZone.includes('Right Arm')) return 'right_arm';
  if (hitZone.includes('Left Arm')) return 'left_arm';
  if (hitZone.includes('Right Leg')) return 'right_leg';
  if (hitZone.includes('Left Leg')) return 'left_leg';
  return null;
}

export function resolveDefaultArmorMassKg(id, slot = 'body') {
  if (!id || id === 'none') return 0;
  const map = slot === 'helmet' ? DEFAULT_HELMETS : DEFAULT_BODY_ARMORS;
  if (map[id] && Number.isFinite(map[id].massKg)) return map[id].massKg;
  return slot === 'helmet' ? 1.5 : 4.5;
}

/**
 * Synchronize the live BODY_ARMOR_PRESETS and HELMET_PRESETS lookup maps
 * from the user-editable `db.armors` array while preserving baseline `none`.
 */
export function syncArmorCatalog(armors = []) {
  Object.keys(BODY_ARMOR_PRESETS).forEach((k) => {
    if (k !== 'none') delete BODY_ARMOR_PRESETS[k];
  });
  Object.keys(HELMET_PRESETS).forEach((k) => {
    if (k !== 'none') delete HELMET_PRESETS[k];
  });
  BODY_ARMOR_PRESETS.none = Object.assign({}, DEFAULT_BODY_ARMORS.none);
  HELMET_PRESETS.none = Object.assign({}, DEFAULT_HELMETS.none);

  if (!Array.isArray(armors)) return;
  armors.forEach((a) => {
    if (!a || !a.id || a.id === 'none') return;
    const isHelm = a.slot === 'helmet';
    const targetMap = isHelm ? HELMET_PRESETS : BODY_ARMOR_PRESETS;
    targetMap[a.id] = {
      id: a.id,
      label: a.label || a.name || a.id,
      slot: isHelm ? 'helmet' : 'body',
      era: a.era || 'modern',
      massKg: Number.isFinite(a.massKg) ? Math.max(0, a.massKg) : resolveDefaultArmorMassKg(a.id, isHelm ? 'helmet' : 'body'),
      thicknessMm: Number.isFinite(a.thicknessMm) ? Math.max(0, a.thicknessMm) : 5,
      rho: Number.isFinite(a.rho) ? Math.max(100, a.rho) : 1440,
      ryieldMpa: Number.isFinite(a.ryieldMpa) ? Math.max(10, a.ryieldMpa) : 500,
      spitzerCut: Number.isFinite(a.spitzerCut) ? Math.min(1, Math.max(0.05, a.spitzerCut)) : 0.85,
      apFactor: Number.isFinite(a.apFactor) ? Math.min(1.2, Math.max(0.1, a.apFactor)) : 0.5,
      bfdScale: Number.isFinite(a.bfdScale) ? Math.max(0, a.bfdScale) : 0.4,
      cutDefeatJ: Number.isFinite(a.cutDefeatJ) ? Math.max(0, a.cutDefeatJ) : 150,
      pierceDefeatJ: Number.isFinite(a.pierceDefeatJ) ? Math.max(0, a.pierceDefeatJ) : 100,
      pierceTipFactor: Number.isFinite(a.pierceTipFactor) ? Math.min(1, Math.max(0.1, a.pierceTipFactor)) : 0.85,
      bluntDamping: Number.isFinite(a.bluntDamping) ? Math.min(0.95, Math.max(0, a.bluntDamping)) : 0.35,
      flashAtten: Number.isFinite(a.flashAtten) ? Math.min(0.98, Math.max(0, a.flashAtten)) : 0.75,
      sustainedFactor: Number.isFinite(a.sustainedFactor) ? Math.min(1, Math.max(0.05, a.sustainedFactor)) : 0.35,
      meltRisk: Boolean(a.meltRisk),
      covers: Array.isArray(a.covers) && a.covers.length > 0 ? a.covers.slice() : (isHelm ? ['Head'] : ['Thorax']),
      color: a.color || '#5b7083'
    };
  });
}

export function buildDefaultArmorArray() {
  const list = [];
  Object.entries(DEFAULT_BODY_ARMORS).forEach(([id, a]) => {
    if (id !== 'none') list.push(Object.assign({ id }, a, { name: a.label }));
  });
  Object.entries(DEFAULT_HELMETS).forEach(([id, h]) => {
    if (id !== 'none') list.push(Object.assign({ id }, h, { name: h.label }));
  });
  return list;
}

const TISSUE_PRIORITY = {
  muscle: 1,
  viscera: 2,
  lung: 2,
  liver: 3,
  heart: 3,
  brain: 3,
  artery: 4,
  rib_bone: 4,
  bone: 5,
  skin: 6
};

export function parseZRangesAttr(attr) {
  if (!attr) return [];
  return attr
    .split(',')
    .map((part) => part.trim().split('-').map(Number))
    .filter((pair) => pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]) && pair[1] > pair[0]);
}

export function buildTissueStack({
  hitZone,
  zoneProfile = null,
  anatomyHits = [],
  angleOfFallDeg = 0,
  target = null
}) {
  if (!hitZone || hitZone === 'Miss' || !zoneProfile) return [];

  const depthCm = Number.isFinite(zoneProfile.depthCm) && zoneProfile.depthCm > 0 ? zoneProfile.depthCm : 18.0;
  const skinCm = Number.isFinite(zoneProfile.skinCm) && zoneProfile.skinCm >= 0 ? Math.min(depthCm * 0.2, zoneProfile.skinCm) : 0.25;
  const fillTissue = TISSUE_PROPERTIES[zoneProfile.fillTissue] ? zoneProfile.fillTissue : 'muscle';
  const fillLabel = (TISSUE_PROPERTIES[fillTissue] && TISSUE_PROPERTIES[fillTissue].label) || 'Soft Tissue';

  const intervals = [
    { start: 0, end: depthCm, type: fillTissue, label: fillLabel, prio: TISSUE_PRIORITY[fillTissue] || 1 }
  ];

  if (skinCm > 0) {
    intervals.push({ start: 0, end: skinCm, type: 'skin', label: 'Skin', prio: TISSUE_PRIORITY.skin });
    intervals.push({ start: depthCm - skinCm, end: depthCm, type: 'skin', label: 'Skin', prio: TISSUE_PRIORITY.skin });
  }

  anatomyHits.forEach((hit) => {
    const tType = TISSUE_PROPERTIES[hit.tissue] ? hit.tissue : 'muscle';
    const prio = Number.isFinite(hit.priority) ? hit.priority : (TISSUE_PRIORITY[tType] || 2);
    (hit.zRanges || []).forEach(([rawStart, rawEnd]) => {
      const start = Math.max(skinCm, rawStart);
      const end = Math.min(depthCm - skinCm, rawEnd);
      if (end - start > 0.05) {
        intervals.push({
          start,
          end,
          type: tType,
          label: hit.organ || TISSUE_PROPERTIES[tType].label,
          prio
        });
      }
    });
  });

  const boundsSet = new Set([0, depthCm]);
  intervals.forEach((iv) => {
    boundsSet.add(Math.round(iv.start * 100) / 100);
    boundsSet.add(Math.round(iv.end * 100) / 100);
  });
  const bounds = Array.from(boundsSet).sort((a, b) => a - b);

  const merged = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const a = bounds[i];
    const b = bounds[i + 1];
    if (b - a < 0.05) continue;
    const mid = (a + b) * 0.5;

    let winner = intervals[0];
    for (const iv of intervals) {
      if (mid >= iv.start - 1e-6 && mid <= iv.end + 1e-6 && iv.prio >= winner.prio) {
        winner = iv;
      }
    }

    const prev = merged.at(-1);
    if (prev && prev.type === winner.type && prev.label === winner.label) {
      prev.rawCm += b - a;
    } else {
      merged.push({ type: winner.type, label: winner.label, rawCm: b - a });
    }
  }

  const hScale = (target && Number.isFinite(target.heightCm) ? target.heightCm : 175) / 175;
  const mScale = (target && Number.isFinite(target.massKg) ? target.massKg : 78) / 78;
  const bodyScale = Math.min(1.45, Math.max(0.75, Math.sqrt(hScale * mScale)));
  const obliq = 1.0 / Math.max(0.55, Math.cos(Math.min(55, Math.abs(angleOfFallDeg || 0)) * DEG_TO_RAD));

  return merged.map((l) => ({
    type: l.type,
    label: l.label,
    thicknessCm: Math.max(0.15, Math.round(l.rawCm * bodyScale * obliq * 10) / 10)
  }));
}

function classifyLayerDamage(layerType, energyDepositedJ, crushVolCm3, tempCavityPeakCm) {
  if (layerType === 'bone' || layerType === 'rib_bone') {
    const shatterThreshold = layerType === 'rib_bone' ? 25 : 55;
    if (energyDepositedJ >= shatterThreshold) return 'Fractured / Shattered';
    if (energyDepositedJ >= 10) return 'Chipped / Cracked';
    return 'Intact';
  }
  if (layerType === 'artery') {
    if (crushVolCm3 >= 0.35 || energyDepositedJ >= 8) return 'Severed (Massive Bleed)';
    return 'Grazed';
  }
  if (layerType === 'brain' || layerType === 'heart' || layerType === 'liver') {
    if (tempCavityPeakCm >= 7.5 || crushVolCm3 >= 4.5) return 'Cavitation Rupture';
    if (energyDepositedJ >= 30) return 'Severe Laceration';
    return 'Penetrated';
  }
  if (tempCavityPeakCm >= 13.0) return 'Severe Cavitation';
  if (energyDepositedJ >= 20) return 'Wound Channel';
  return 'Minor Laceration';
}

export function summarizeTrauma(layerResults, totalEnergyJ, totalCrushCm3, hitZone, exited = true, isMelee = false, isArrow = false) {
  const flags = [];
  let bleedRate = 'Minimal';
  let incapacitation = 'Light / Pain';

  const brokenBone = layerResults.some((l) => (l.type === 'bone' || l.type === 'rib_bone') && (l.status.includes('Fractured') || l.status.includes('Cleft')));
  const orgMin = isArrow ? 3.5 : null;
  const hitBrain = layerResults.some((l) => l.type === 'brain' && l.energyDepositedJ > (orgMin ?? 10));
  const hitHeart = layerResults.some((l) => l.type === 'heart' && l.energyDepositedJ > (orgMin ?? 15));
  const hitLiver = layerResults.some((l) => l.type === 'liver' && l.energyDepositedJ > (orgMin ?? 20));
  const hitLung = layerResults.some((l) => l.type === 'lung' && l.energyDepositedJ > (orgMin ?? 15));
  const hitArtery = layerResults.some((l) => l.type === 'artery' && l.status.includes('Severed'));
  const hitSpine = layerResults.some((l) => l.label.includes('Spine') && (l.status.includes('Fractured') || l.status.includes('Cleft')));

  if (hitBrain) {
    flags.push('CNS Destruction');
    incapacitation = 'Immediate Incapacitation';
    bleedRate = 'Critical';
  }
  if (hitSpine) {
    flags.push('Spinal Cord Trauma');
    incapacitation = 'Immediate Paralysis / Incap.';
  }
  if (hitHeart) {
    flags.push('Cardiac Rupture');
    bleedRate = 'Catastrophic (Seconds)';
    if (incapacitation === 'Light / Pain') incapacitation = 'Rapid Collapse (5–15s)';
  }
  if (hitArtery) {
    flags.push('Arterial Hemorrhage');
    if (bleedRate === 'Minimal') bleedRate = 'Severe (30–90s)';
    if (incapacitation === 'Light / Pain') incapacitation = 'Severe Hemorrhage / Shock';
  }
  if (hitLiver) {
    flags.push('Hepatic / Splenic Rupture');
    if (bleedRate === 'Minimal') bleedRate = 'Heavy Internal';
    if (incapacitation === 'Light / Pain') incapacitation = 'Severe Shock';
  }
  if (hitLung) {
    flags.push('Pneumothorax');
    if (bleedRate === 'Minimal') bleedRate = 'Moderate Internal';
    if (incapacitation === 'Light / Pain') incapacitation = 'Impaired / Shock';
  }
  if (brokenBone) {
    flags.push('Bone Fracture');
    if (hitZone.includes('Leg') && incapacitation === 'Light / Pain') {
      incapacitation = 'Mobility Loss';
    } else if (incapacitation === 'Light / Pain') {
      incapacitation = 'Moderate Shock';
    }
  }

  if (incapacitation === 'Light / Pain') {
    if (totalEnergyJ >= 350 || totalCrushCm3 >= 25) {
      incapacitation = 'Severe Soft-Tissue Shock';
      if (bleedRate === 'Minimal') bleedRate = 'Moderate';
    } else if (totalEnergyJ >= 100) {
      incapacitation = 'Pain / Impairment';
      if (bleedRate === 'Minimal') bleedRate = 'Low-Moderate';
    }
  }

  if (!exited && !isMelee) {
    flags.push(isArrow ? 'Arrow / Bolt Lodged' : 'Bullet Retained / Lodged');
  }

  return { flags, bleedRate, incapacitation };
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

/**
 * Evaluate physical structural limb amputation risk from extreme ballistic cavitation/energy
 * or bone-cleaving melee cut strikes on a resolved extremity (`hitLimb`).
 */
export function evaluateLimbAmputation({
  hitZone = '',
  hitLimb = null,
  zoneProfile = null,
  layerResults = [],
  totalEnergyDepositedJ = 0,
  totalCrushCm3 = 0,
  maxTempCavityCm = 0,
  rawPeakTempCavityCm = null,
  target = null,
  isMelee = false,
  damageType = 'ballistic',
  armorStopped = false,
  coverStopped = false
} = {}) {
  if (armorStopped || coverStopped) return null;
  const limbKey = hitLimb || inferLimbKeyFromHitZone(hitZone);
  if (!limbKey) return null;
  if (isMelee && damageType !== 'cut') return null;

  const isArm = isArmLimbKey(limbKey);
  const isLeg = isLegLimbKey(limbKey);
  if (!isArm && !isLeg) return null;

  const massKg = target && Number.isFinite(target.massKg) ? Math.max(4, target.massKg) : 78;
  const bodyMassScale = clamp(massKg / 78, 0.35, 6.5);
  const depthCm = Math.max(5.5, Number.isFinite(zoneProfile?.depthCm) ? zoneProfile.depthCm : (isArm ? 10.0 : 15.0));
  const depthScale = clamp(depthCm / 10.0, 0.72, 3.2);

  const hasFemur = layerResults.some((l) => l.label === 'Femur');
  const hasTibia = layerResults.some((l) => l.label === 'Tibia');
  const boneFrac = layerResults.some((l) => (l.type === 'bone' || l.type === 'rib_bone') && (l.status.includes('Fractured') || l.status.includes('Cleft')));
  const distalMult = hasFemur ? 1.24 : (hasTibia ? 0.80 : 1.0);
  const crossVolCm3 = Math.max(220, Math.PI * Math.pow(depthCm * 0.5, 2) * (depthCm * 1.15));
  const peakCavRaw = Math.max(maxTempCavityCm || 0, rawPeakTempCavityCm || 0);
  const cavToWidth = peakCavRaw / depthCm;

  let riskPct = 0;
  let mechanism = 'ballistic';

  if (isMelee) {
    if (!boneFrac) return null;
    // Heavy chopping cleave: must exceed structural bone+tendon cleave threshold
    const cutCritJ = 115.0 * Math.pow(depthScale, 1.42) * distalMult * Math.pow(bodyMassScale, 0.35);
    const ratio = (totalEnergyDepositedJ || 0) / cutCritJ;
    if (ratio < 0.85) return null;
    riskPct = ratio < 1.25
      ? Math.round(10 + ((ratio - 0.85) / 0.40) * 48)
      : Math.round(clamp(58 + (ratio - 1.25) * 48, 58, 96));
    mechanism = 'melee_cleave';
  } else {
    // Ballistic avulsion requires shattered structural bone or catastrophic full-width cavitation/crush
    if (!boneFrac && cavToWidth < 1.38) return null;
    const eCritJ = 1350.0 * Math.pow(depthScale, 1.55) * distalMult * Math.pow(bodyMassScale, 0.32);
    const eRatio = (totalEnergyDepositedJ || 0) / eCritJ;
    const crushRatio = (totalCrushCm3 || 0) / (crossVolCm3 * 0.24);
    const cavRatio = cavToWidth / 1.48;
    const severity = 0.54 * eRatio + 0.30 * cavRatio + 0.16 * crushRatio + (boneFrac ? 0.08 : -0.10);
    if (severity < 0.76) return null;
    if (severity < 1.05) {
      riskPct = Math.round(5 + ((severity - 0.76) / 0.29) * 50);
    } else {
      riskPct = Math.round(clamp(55 + ((severity - 1.05) / 0.50) * 43, 55, 99));
    }
    mechanism = 'ballistic';
  }

  if (riskPct <= 0) return null;
  const stumpBase = hasFemur ? 24.0 : (isArm ? 17.5 : 18.0);
  const stumpBleedMlSec = Math.round(clamp(stumpBase * Math.pow(bodyMassScale, 0.65), 5.0, 65.0) * 10) / 10;

  return {
    limbKey,
    limbLabel: getLimbLabel(limbKey),
    riskPct: Math.min(99, Math.max(1, riskPct)),
    guaranteed: riskPct >= 90,
    stumpBleedMlSec,
    mechanism
  };
}

export function formatMedicalDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Non-Critical';
  if (seconds < 90) return Math.round(seconds) + ' s';
  if (seconds < 5400) return (seconds / 60).toFixed(1) + ' min';
  if (seconds < 172800) return (seconds / 3600).toFixed(1) + ' hr';
  return (seconds / 86400).toFixed(1) + ' days';
}

export function formatHealingRange(minDays, maxDays) {
  if (maxDays < 21) {
    return Math.round(minDays) + '–' + Math.round(maxDays) + ' days';
  }
  if (maxDays < 180) {
    return Math.round(minDays / 7) + '–' + Math.round(maxDays / 7) + ' weeks';
  }
  return Math.round(minDays / 30) + '–' + Math.round(maxDays / 30) + ' months';
}

export function computeKnockdownMetrics({
  target = null,
  hitZone = '',
  totalEnergyDepositedJ = 0,
  totalCrushCm3 = 0,
  maxTempCavityCm = 0,
  momentumNs = 0,
  impactVelocityMs = 0,
  armorResult = null,
  isArmorStop = false,
  layerResults = [],
  isMelee = false,
  isArrow = false
}) {
  const posture = target?.posture || 'Standing';
  if (posture === 'Prone') {
    return { knockdownPct: 0, knockdownDriver: 'Already Prone' };
  }
  const postureMult = posture === 'Reared' ? 1.35 : posture === 'Crouched' ? 0.68 : 1.0;
  const targetMassKg = target && Number.isFinite(target.massKg) ? target.massKg : 78;
  const massNorm = clamp(78 / Math.max(30, targetMassKg), 0.65, 1.35);

  let stayUpProb = 1.0;
  let knockdownDriver = 'Kinetic Impulse';
  let topKdTerm = 0;
  const addKd = (prob, reason) => {
    const p = clamp(prob, 0, 0.99);
    stayUpProb *= 1 - p;
    if (p > topKdTerm) {
      topKdTerm = p;
      knockdownDriver = reason;
    }
  };

  const zStr = String(hitZone || '');
  const isLegOrPelvis = zStr.includes('Leg') || zStr.includes('Pelvis');
  const isHeadOrNeck = zStr.includes('Head') || zStr.includes('Neck');
  const isArm = zStr.includes('Arm');

  if (isArmorStop) {
    const absJ = armorResult?.energyAbsorbedJ || 0;
    const bfd = armorResult?.bfdMm || 0;
    const mom = momentumNs > 0 ? momentumNs : Math.sqrt(Math.max(0, absJ)) * 0.14;
    const velShock = Math.max(0, (impactVelocityMs || 0) - 320) * 0.04;
    const rawPlate = (mom * 5.8 + absJ * 0.015 + bfd * 0.95 + velShock) * massNorm * (isHeadOrNeck ? 1.25 : 1.0);
    addKd(
      clamp(1 - Math.exp(-rawPlate / 105), 0.02, 0.78),
      impactVelocityMs >= 480 ? 'High-Velocity Armor Slam' : 'Armor Kinetic Impulse'
    );
  } else if (!isMelee && !isArrow) {
    const mom = momentumNs > 0 ? momentumNs : Math.sqrt(Math.max(0, totalEnergyDepositedJ)) * 0.12;
    const velFactor = impactVelocityMs > 380 ? Math.min(36, (impactVelocityMs - 380) * 0.065) : 0;
    const zoneMult = isLegOrPelvis ? 1.32 : isHeadOrNeck ? 1.25 : isArm ? 0.68 : 1.0;
    const rawBullet = (
      mom * 5.4
      + Math.pow(Math.max(0, totalEnergyDepositedJ), 0.72) * 0.16
      + velFactor
      + maxTempCavityCm * 1.45
    ) * massNorm * zoneMult;
    addKd(
      clamp(1 - Math.exp(-rawBullet / 95), 0.03, 0.88),
      impactVelocityMs >= 500 ? 'High-Velocity Hydrostatic Knockdown' : 'Ballistic Momentum Impulse'
    );
  } else {
    const mom = momentumNs > 0 ? momentumNs : Math.sqrt(Math.max(0, totalEnergyDepositedJ)) * 1.1;
    const zoneMult = isLegOrPelvis ? 1.45 : isHeadOrNeck ? 1.25 : isArm ? 0.65 : 0.9;
    const rawLowVel = (mom * 1.35 + totalEnergyDepositedJ * 0.12) * massNorm * zoneMult;
    addKd(
      clamp(1 - Math.exp(-rawLowVel / 120), 0.02, 0.72),
      isLegOrPelvis ? 'Leg Sweep / Balance Loss' : 'Kinetic Strike Impulse'
    );
  }

  const layers = Array.isArray(layerResults) ? layerResults : [];
  const hasL = (pred) => layers.some(pred);
  if (hasL((l) => l.type === 'brain' && (l.energyDepositedJ || 0) > 8)) {
    addKd(0.94, 'CNS Collapse');
  }
  if (hasL((l) => l.label?.includes('Spine') && l.status?.includes('Fractured'))) {
    addKd(0.95, 'Spinal Collapse');
  }
  if (hasL((l) => l.type === 'heart' && (l.energyDepositedJ || 0) > 12)) {
    addKd(0.78, 'Hemodynamic Collapse');
  }
  if (hasL((l) => ['Femur', 'Tibia', 'Pelvic Bone'].some((b) => l.label?.includes(b)) && l.status?.includes('Fractured'))) {
    addKd(0.88, 'Weight-Bearing Skeletal Collapse');
  } else if (zStr.includes('Leg') && !isArmorStop && (totalEnergyDepositedJ >= 60 || totalCrushCm3 >= 3)) {
    addKd(0.32, 'Lower-Limb Neuromuscular Buckling');
  }

  const gs = getGameSettings();
  const kdProb = scaleEventProb(clamp((1 - stayUpProb) * postureMult, 0, 0.995), gs.knockdownScale);
  const knockdownPct = Math.round(clamp(kdProb * 100, 0, 99));
  return { knockdownPct, knockdownDriver };
}

export function computeMedicalPrognosis({
  layerResults,
  totalEnergyDepositedJ,
  totalCrushCm3,
  maxTempCavityCm = 0,
  trauma,
  target = null,
  isArrow = false,
  isMelee = false,
  damageType = null,
  amputation = null,
  hitZone = '',
  momentumNs = 0,
  impactVelocityMs = 0
}) {
  // Survival probability multipliers across [Untreated, First Aid, Aid Station, Hospital/Surgery]
  const surv = [0.99, 0.995, 0.998, 0.999];
  const applyHazard = (rates) => {
    for (let i = 0; i < 4; i++) surv[i] *= rates[i];
  };

  // Independent incapacitation survival complement: P(conscious/able) = prod(1 - p_i)
  let ableProb = 1.0;
  let incapDriver = 'Pain / Hydrostatic Shock';
  let topIncapTerm = 0;
  const addIncap = (prob, reason) => {
    const p = clamp(prob, 0, 0.995);
    ableProb *= 1 - p;
    if (p > topIncapTerm) {
      topIncapTerm = p;
      incapDriver = reason;
    }
  };

  const targetMassKg = target && Number.isFinite(target.massKg) ? target.massKg : 78;
  const massNorm = clamp(78 / Math.max(30, targetMassKg), 0.7, 1.3);
  const rawSystemicDrive = (
    Math.pow(Math.max(0, totalEnergyDepositedJ), 0.78) * 0.24
    + totalCrushCm3 * 1.15
    + Math.pow(Math.max(0, maxTempCavityCm), 1.18) * 1.35
  ) * massNorm;
  const systemicShock = clamp(1 - Math.exp(-rawSystemicDrive / 88), 0.03, 0.94);
  addIncap(systemicShock, totalEnergyDepositedJ >= 250 ? 'Hydrostatic / Pain Shock' : 'Soft-Tissue Trauma');

  let criticalSec = Infinity;
  let stabilizationNote = 'Routine wound care';
  const noteCritical = (sec, note) => {
    if (sec < criticalSec) {
      criticalSec = sec;
      stabilizationNote = note;
    }
  };

  const load = clamp((totalEnergyDepositedJ / 2200) * 0.6 + (totalCrushCm3 / 45) * 0.4, 0, 1.3);
  applyHazard([
    1 - 0.28 * load,
    1 - 0.14 * load,
    1 - 0.04 * load,
    1 - 0.015 * load
  ]);

  let minHealDays = 4 + Math.round(totalCrushCm3 * 0.65 + totalEnergyDepositedJ * 0.008);
  let maxHealDays = Math.round(minHealDays * 1.55) + 3;
  const raiseHealing = (lo, hi) => {
    minHealDays = Math.max(minHealDays, lo);
    maxHealDays = Math.max(maxHealDays, hi, Math.round(lo * 1.4));
  };

  const sumEnergy = (pred) => layerResults.filter(pred).reduce((acc, l) => acc + l.energyDepositedJ, 0);
  const hasLayer = (pred) => layerResults.some(pred);
  const isLowVelPen = Boolean(isArrow || (isMelee && damageType !== 'blunt'));
  const orgThresh = (def) => (isLowVelPen ? 3.5 : def);

  // 1. Brain / CNS
  const brainE = sumEnergy((l) => l.type === 'brain');
  if (brainE > orgThresh(10)) {
    const sev = clamp(brainE / (isLowVelPen ? 40 : 150), 0.35, 1.0);
    applyHazard([
      0.03 * (1 - 0.85 * sev),
      0.04 * (1 - 0.80 * sev),
      0.08 * (1 - 0.70 * sev),
      0.28 * (1 - 0.72 * sev)
    ]);
    const isRupture = hasLayer((l) => l.type === 'brain' && (l.status === 'Cavitation Rupture' || l.status === 'Severe Laceration'));
    noteCritical(isRupture || brainE > 60 ? 2 : 180, 'Immediate neurosurgery required');
    raiseHealing(120, 270);
    addIncap(0.94 + 0.05 * sev, 'CNS Neural Disruption');
  }

  // 2. Heart / Great Vessels
  const heartE = sumEnergy((l) => l.type === 'heart');
  if (heartE > orgThresh(15)) {
    const sev = clamp(heartE / (isLowVelPen ? 45 : 200), 0.35, 1.0);
    applyHazard([
      0.02 * (1 - 0.80 * sev),
      0.04 * (1 - 0.70 * sev),
      0.14 * (1 - 0.60 * sev),
      0.48 * (1 - 0.65 * sev)
    ]);
    const isRupture = hasLayer((l) => l.type === 'heart' && (l.status === 'Cavitation Rupture' || l.status === 'Severe Laceration'));
    const sec = isRupture || heartE > 80 ? clamp(45 - heartE / 15, 10, 40) : 150;
    noteCritical(sec, 'Emergent thoracotomy required');
    raiseHealing(60, 112);
    addIncap(isRupture ? 0.88 : 0.70 + 0.18 * sev, 'Cardiac / Hemodynamic Collapse');
  }

  // 3. Major Arteries (Carotid junctional vs Femoral/extremity tourniquetable)
  const severedArteries = layerResults.filter((l) => l.type === 'artery' && l.status.includes('Severed'));
  if (severedArteries.length > 0) {
    const isJunctional = severedArteries.some((l) => l.label.includes('Carotid'));
    if (isJunctional) {
      applyHazard([0.05, 0.28, 0.58, 0.84]);
      noteCritical(60, 'Direct hemostatic pressure (non-tourniquetable)');
      addIncap(0.75, 'Cerebral Perfusion Drop');
    } else {
      applyHazard([0.12, 0.80, 0.92, 0.97]);
      const sec = clamp(240 - totalEnergyDepositedJ * 0.05, 120, 240);
      noteCritical(sec, 'Tourniquet / hemostatic dressing stabilizes');
      addIncap(0.65, 'Vascular Hemorrhagic Shock');
    }
    raiseHealing(42, 70);
  }

  // 4. Liver / Spleen
  const liverE = sumEnergy((l) => l.type === 'liver');
  if (liverE > orgThresh(20)) {
    const sev = clamp(liverE / (isLowVelPen ? 55 : 350), 0.35, 1.0);
    applyHazard([
      0.22 * (1 - 0.60 * sev),
      0.28 * (1 - 0.55 * sev),
      0.50 * (1 - 0.40 * sev),
      0.88 * (1 - 0.25 * sev)
    ]);
    noteCritical(clamp(1500 - liverE * 1.8, 360, 1500), 'Non-compressible internal bleed; surgery needed');
    raiseHealing(35 + Math.round(liverE * 0.04), 70 + Math.round(liverE * 0.05));
    addIncap(0.46 + 0.34 * sev, 'Visceral / Vagal Shock');
  }

  // 5. Lungs (Pneumothorax)
  const lungE = sumEnergy((l) => l.type === 'lung');
  if (lungE > orgThresh(15)) {
    const sev = clamp(lungE / (isLowVelPen ? 45 : 400), 0.3, 1.0);
    applyHazard([
      0.55 * (1 - 0.45 * sev),
      0.74 * (1 - 0.30 * sev),
      0.90 * (1 - 0.15 * sev),
      0.97 * (1 - 0.06 * sev)
    ]);
    noteCritical(clamp(2700 - lungE * 2.5, 600, 2700), 'Chest seal / needle decompression extends window');
    raiseHealing(28 + Math.round(lungE * 0.02), 56 + Math.round(lungE * 0.03));
    addIncap(0.38 + 0.34 * sev, 'Thoracic / Respiratory Shock');
  }

  // 6. Abdominal Viscera (GI perforation / sepsis risk)
  const visceraE = sumEnergy((l) => l.type === 'viscera');
  if (visceraE > orgThresh(20)) {
    const sev = clamp(visceraE / (isLowVelPen ? 60 : 400), 0.3, 1.0);
    applyHazard([
      0.28 * (1 - 0.45 * sev),
      0.36 * (1 - 0.40 * sev),
      0.68 * (1 - 0.25 * sev),
      0.94 * (1 - 0.10 * sev)
    ]);
    noteCritical(clamp(28800 - visceraE * 15, 7200, 28800), 'Antibiotics + laparotomy prevent sepsis');
    raiseHealing(28 + Math.round(visceraE * 0.03), 63);
    addIncap(0.34 + 0.30 * sev, 'Abdominal Shock');
  }

  // 7. Spine & Structural Bone Fractures
  const fracturedSpines = layerResults.filter((l) => l.label.includes('Spine') && l.status.includes('Fractured'));
  if (fracturedSpines.length > 0) {
    const isCervical = fracturedSpines.some((l) => l.label.includes('Cervical'));
    if (isCervical) {
      applyHazard([0.20, 0.32, 0.62, 0.85]);
      noteCritical(180, 'Airway & cervical immobilization critical');
      addIncap(0.95, 'Spinal Cord Transection');
    } else {
      applyHazard([0.65, 0.76, 0.88, 0.96]);
      noteCritical(7200, 'Spinal immobilization required');
      addIncap(0.82, 'Spinal Trauma / Paralysis');
    }
    raiseHealing(112, 240);
  }

  const brokenDenseBone = hasLayer((l) => l.type === 'bone' && !l.label.includes('Spine') && l.status.includes('Fractured'));
  const chippedDenseBone = hasLayer((l) => l.type === 'bone' && !l.label.includes('Spine') && l.status.includes('Chipped'));
  const brokenRib = hasLayer((l) => l.type === 'rib_bone' && l.status.includes('Fractured'));
  if (brokenDenseBone) {
    applyHazard([0.82, 0.91, 0.97, 0.99]);
    noteCritical(86400, 'Splint + surgical fixation prevent infection/embolism');
    raiseHealing(70, 140);
    const isWeightBearing = hasLayer((l) => ['Femur', 'Tibia', 'Pelvic Bone'].some((b) => l.label.includes(b)) && l.status.includes('Fractured'));
    addIncap(isWeightBearing ? 0.86 : 0.58, isWeightBearing ? 'Skeletal Collapse / Pain' : 'Limb Bone Fracture');
  } else if (chippedDenseBone || brokenRib) {
    raiseHealing(28, 56);
    if (brokenRib) addIncap(0.32, 'Rib Fracture Pain Spasm');
  }

  if (criticalSec === Infinity && (totalEnergyDepositedJ >= 200 || totalCrushCm3 >= 15)) {
    noteCritical(86400, 'Debridement & wound dressing');
  }

  if (amputation && amputation.riskPct >= 15) {
    const pAmp = clamp(amputation.riskPct / 100, 0.15, 0.99);
    const shockProb = clamp(0.45 + 0.45 * pAmp, 0.45, 0.96);
    if (amputation.riskPct >= 50) {
      applyHazard([
        1 - 0.88 * pAmp,
        1 - 0.35 * pAmp,
        1 - 0.10 * pAmp,
        1 - 0.03 * pAmp
      ]);
      noteCritical(clamp(Math.round(180 - 70 * pAmp), 90, 180), 'Immediate tourniquet + surgical stump closure');
      raiseHealing(90, 180);
      addIncap(shockProb, `Traumatic Amputation Risk (${amputation.limbLabel})`);
    } else {
      addIncap(shockProb * 0.45, `Severe Limb Avulsion Risk (${amputation.limbLabel})`);
    }
  }

  const gs = getGameSettings();
  const scaledIncapProb = scaleEventProb(clamp(1 - ableProb, 0, 0.995), gs.woundEffectsScale);
  const toIncapPct = (p) => Math.max(gs.woundEffectsScale <= 0 ? 0 : 1, Math.min(99, Math.round(p * 100)));
  const toPct = (p) => Math.max(1, Math.min(99, Math.round(p * 100)));
  const scaledCriticalSec = Number.isFinite(criticalSec)
    ? Math.max(1, Math.round(criticalSec / clamp(gs.woundDeadliness, 0.25, 2.5)))
    : null;
  const isCritical = Number.isFinite(scaledCriticalSec);
  const kd = computeKnockdownMetrics({
    target,
    hitZone,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm,
    momentumNs,
    impactVelocityMs,
    layerResults,
    isMelee,
    isArrow
  });

  const sUn = scaleSurvivalProb(surv[0], gs.woundDeadliness);
  const sFa = scaleSurvivalProb(surv[1], gs.woundDeadliness);
  const sAid = applyMedicalEraSurvivalCap(sUn, scaleSurvivalProb(surv[2], gs.woundDeadliness), 'aid', gs);
  const sHosp = applyMedicalEraSurvivalCap(sUn, scaleSurvivalProb(surv[3], gs.woundDeadliness), 'hospital', gs);

  return {
    incapacitationPct: toIncapPct(scaledIncapProb),
    incapacitationDriver: incapDriver,
    knockdownPct: kd.knockdownPct,
    knockdownDriver: kd.knockdownDriver,
    criticalTimeSec: isCritical ? scaledCriticalSec : null,
    criticalTimeLabel: isCritical ? formatMedicalDuration(scaledCriticalSec) : 'Non-Critical',
    stabilizationNote,
    healingDaysMin: minHealDays,
    healingDaysMax: maxHealDays,
    healingLabel: formatHealingRange(minHealDays, maxHealDays),
    survivalRates: {
      untreatedPct: toPct(sUn),
      firstAidPct: toPct(sFa),
      aidStationPct: toPct(sAid),
      hospitalPct: toPct(sHosp)
    },
    flags: trauma.flags
  };
}

function penetrateBarrier({
  mKg,
  areaM2,
  isSpitzer,
  bulletType,
  velocityMs,
  material,
  nominalThicknessMm,
  angleOfFallDeg,
  isArmor
}) {
  const obliq = 1.0 / Math.max(0.45, Math.cos(Math.min(62, Math.abs(angleOfFallDeg || 0)) * DEG_TO_RAD));
  const effThicknessMm = Math.max(0.1, nominalThicknessMm * obliq);

  let rMpa = material.ryieldMpa;
  if (isArmor && isSpitzer && velocityMs > 480) {
    rMpa *= material.spitzerCut ?? 1.0;
  }
  if (bulletType === 'AP' || bulletType === 'Bodkin') {
    rMpa *= material.apFactor ?? 0.55;
  } else if (bulletType === 'JHP' || bulletType === 'Broadhead') {
    rMpa *= 1.15;
  }

  const rPa = rMpa * 1.0e6;
  const cd = bulletType === 'JHP' ? 0.85 : ((bulletType === 'AP' || bulletType === 'Bodkin') ? 0.55 : 0.72);
  const ds = 0.00025;
  const steps = Math.max(1, Math.round((effThicknessMm * 0.001) / ds));
  const eIn = 0.5 * mKg * velocityMs * velocityMs;
  let v = velocityMs;
  let stepsDone = 0;

  for (let i = 0; i < steps; i++) {
    if (v <= 5.0) {
      v = 0.0;
      break;
    }
    stepsDone++;
    const f = 0.5 * material.rho * cd * areaM2 * v * v + areaM2 * rPa;
    const eNew = Math.max(0.0, 0.5 * mKg * v * v - f * ds);
    v = Math.sqrt((2.0 * eNew) / mKg);
  }

  const eOut = 0.5 * mKg * v * v;
  return {
    label: material.label,
    color: material.color,
    nominalThicknessMm,
    effectiveThicknessMm: Math.round(effThicknessMm * 10) / 10,
    penetratedMm: Math.round(stepsDone * ds * 1000 * 10) / 10,
    entryVelMs: velocityMs,
    exitVelMs: v,
    energyAbsorbedJ: Math.max(0, eIn - eOut),
    penetrated: v > 0,
    destabilized: (material.hard || isArmor) && bulletType !== 'AP'
  };
}

function buildBluntTraumaResult({ btypeKey, hitZone, armorResult, armorPreset, coverResult, coverResults = [], layers, target = null, impactVelocityMs = 0, momentumNs = 0 }) {
  const absorbedJ = armorResult?.energyAbsorbedJ || 0;
  const bfdMm = Math.round(clamp(Math.sqrt(absorbedJ) * (armorPreset.bfdScale || 0.2), 1, 55));
  const isHead = hitZone === 'Head / Cranium';
  let status = 'Armor Defeat (No Penetration)';
  let incapPct = isHead
    ? Math.round(clamp(8 + absorbedJ * 0.012 + bfdMm * 0.65, 8, 35))
    : Math.round(clamp(4 + absorbedJ * 0.0045 + bfdMm * 0.35, 4, 22));
  let incapDriver = absorbedJ >= 1200 || bfdMm >= 14 ? 'Kinetic Blunt Transfer' : 'Minor Blunt Impact';
  let healLabel = '1–4 days';
  let surv = [99, 99, 99, 99];
  let critLabel = 'Non-Critical';
  let critSec = null;
  let stabNote = 'Bruising / mild contusion only';
  const flags = ['Stopped by Armor'];

  if (bfdMm >= 38) {
    status = isHead ? 'Severe Concussion / Skull Trauma (BFD)' : 'Severe Blunt Trauma / Rib Fracture (BFD)';
    incapPct = isHead ? 68 : 48;
    incapDriver = isHead ? 'Behind-Armor Cranial Impulse' : 'Backface Deformation Shock';
    healLabel = isHead ? '3–6 weeks' : '2–4 weeks';
    surv = isHead ? [82, 88, 94, 98] : [92, 95, 98, 99];
    critSec = isHead ? 3600 : 86400;
    critLabel = formatMedicalDuration(critSec);
    stabNote = 'Monitor for internal bruising / concussion';
    flags.push('Behind-Armor Blunt Trauma');
  } else if (bfdMm >= 22) {
    status = isHead ? 'Mild Concussion (BFD)' : 'Chest Wall Contusion (BFD)';
    incapPct = Math.max(incapPct, isHead ? 40 : 26);
    incapDriver = 'Backface Deformation Impulse';
    healLabel = '5–12 days';
    surv = [97, 98, 99, 99];
    flags.push('Behind-Armor Blunt Trauma');
  }

  const kd = computeKnockdownMetrics({
    target,
    hitZone,
    totalEnergyDepositedJ: 0,
    totalCrushCm3: 0,
    maxTempCavityCm: 0,
    momentumNs,
    impactVelocityMs: impactVelocityMs || armorResult?.entryVelMs || 0,
    armorResult,
    isArmorStop: true
  });
  if (kd.knockdownPct >= 30 && !flags.includes('Knockdown Risk')) {
    flags.push(`Knockdown Risk (${kd.knockdownPct}%)`);
  }

  return {
    bulletType: btypeKey,
    hitZone,
    organs: [],
    stoppedBy: 'armor',
    coverResult,
    coverResults,
    armorResult: Object.assign({}, armorResult, { bfdMm }),
    totalDepthCm: Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10,
    penetrationCm: 0,
    exited: false,
    exitVelocityMs: 0,
    exitEnergyJ: 0,
    totalEnergyDepositedJ: 0,
    totalCrushCm3: 0,
    maxTempCavityCm: 0,
    layers,
    layerResults: [],
    profile: [],
    trauma: {
      flags,
      bleedRate: 'None',
      incapacitation: status
    },
    prognosis: {
      incapacitationPct: incapPct,
      incapacitationDriver: incapDriver,
      knockdownPct: kd.knockdownPct,
      knockdownDriver: kd.knockdownDriver,
      criticalTimeSec: critSec,
      criticalTimeLabel: critLabel,
      stabilizationNote: stabNote,
      healingDaysMin: bfdMm >= 38 ? 14 : 2,
      healingDaysMax: bfdMm >= 38 ? 28 : 10,
      healingLabel: healLabel,
      survivalRates: {
        untreatedPct: surv[0],
        firstAidPct: surv[1],
        aidStationPct: surv[2],
        hospitalPct: surv[3]
      },
      flags
    }
  };
}

function resolveProjectileProps(ammo) {
  const btypeKey = ammo && BULLET_TERMINAL_TYPES[ammo.bulletType] ? ammo.bulletType : 'FMJ';
  const bt = BULLET_TERMINAL_TYPES[btypeKey];
  const mKg = ((ammo && Number.isFinite(ammo.massGrains) ? ammo.massGrains : 175) * GRAINS_TO_KG);
  const dM = ((ammo && Number.isFinite(ammo.diameterMm) ? ammo.diameterMm : 7.82) * 0.001);
  const lM = ((ammo && Number.isFinite(ammo.lengthMm) ? ammo.lengthMm : 31.5) * 0.001);
  const aFront = Math.PI * Math.pow(dM * 0.5, 2);
  const aSide = Math.max(aFront, dM * lM);
  const isSpitzer = lM / dM >= 2.2;
  const neckM = Math.max(0.03, lM * 3.8 * bt.neckFactor);
  return { btypeKey, bt, mKg, dM, lM, aFront, aSide, isSpitzer, neckM };
}

export function evaluateSingleCoverBarrier({
  ammo,
  velocityMs,
  angleOfFallDeg = 0,
  cover,
  preDestabilized = false
}) {
  if (!cover || !cover.material || cover.material === 'none' || Number(cover.thicknessMm) <= 0) {
    return null;
  }
  const coverMat = COVER_MATERIALS[cover.material];
  if (!coverMat || coverMat.ryieldMpa <= 0) return null;

  const { btypeKey, mKg, aFront, isSpitzer } = resolveProjectileProps(ammo);
  const totalObliqDeg = Math.min(62, Math.hypot(angleOfFallDeg || 0, cover.obliquityDeg || 0));
  const cRes = penetrateBarrier({
    mKg,
    areaM2: aFront,
    isSpitzer,
    bulletType: btypeKey,
    velocityMs: Math.max(0, Number.isFinite(velocityMs) ? velocityMs : 0),
    material: coverMat,
    nominalThicknessMm: Number(cover.thicknessMm),
    angleOfFallDeg: totalObliqDeg,
    isArmor: false
  });
  if (cover.label) cRes.sourceLabel = cover.label;
  if (cover.obstacleId) cRes.obstacleId = cover.obstacleId;
  if (Number.isFinite(cover.hitT)) cRes.hitT = cover.hitT;
  cRes.caliberMm = ammo?.diameterMm || ammo?.boreDiameterMm || 7.62;
  return {
    coverResult: cRes,
    exitVelMs: cRes.exitVelMs,
    penetrated: cRes.penetrated,
    destabilized: Boolean(preDestabilized || cRes.destabilized)
  };
}

export function buildCoverStopResult({
  ammo,
  hitZone,
  zoneProfile = null,
  anatomyHits = [],
  angleOfFallDeg = 0,
  target = null,
  coverResults = []
}) {
  const btypeKey = ammo && BULLET_TERMINAL_TYPES[ammo.bulletType] ? ammo.bulletType : 'FMJ';
  const layers = hitZone && hitZone !== 'Miss' && zoneProfile
    ? buildTissueStack({ hitZone, zoneProfile, anatomyHits, angleOfFallDeg, target })
    : [];
  return {
    bulletType: btypeKey,
    hitZone: hitZone || 'Thorax (Center Mass)',
    organs: [],
    stoppedBy: 'cover',
    coverResult: coverResults[0] || null,
    coverResults,
    armorResult: null,
    totalDepthCm: Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10,
    penetrationCm: 0,
    exited: false,
    exitVelocityMs: 0,
    exitEnergyJ: 0,
    totalEnergyDepositedJ: 0,
    totalCrushCm3: 0,
    maxTempCavityCm: 0,
    layers,
    layerResults: [],
    profile: [],
    trauma: {
      flags: ['Stopped by Cover'],
      bleedRate: 'None',
      incapacitation: 'Uninjured (Cover Stopped)'
    },
    prognosis: null
  };
}

function evaluateArrowTerminal({
  ammo,
  btypeKey,
  bt,
  mKg,
  currentVel,
  angleOfFallDeg,
  activeArmor,
  hitZone,
  anatomyHits,
  layers,
  totalDepthCm,
  coverResult,
  coverResults,
  target
}) {
  let v = currentVel;
  let armorResult = null;
  const tipMm2 = Math.max(1.5, Number.isFinite(ammo?.tipAreaMm2) ? ammo.tipAreaMm2 : (bt.defaultTipMm2 || 7.5));
  const cutWidthMm = Math.max(4.0, Number.isFinite(ammo?.bladeWidthMm) ? ammo.bladeWidthMm : (bt.defaultCutWidthMm || 8.0));
  const isBroadhead = btypeKey === 'Broadhead';
  const isBodkin = btypeKey === 'Bodkin';

  if (activeArmor) {
    const eIn = 0.5 * mKg * v * v;
    const obliq = 1.0 / Math.max(0.45, Math.cos(Math.min(62, Math.abs(angleOfFallDeg || 0)) * DEG_TO_RAD));
    const isSoftFiber = (activeArmor.pierceTipFactor ?? 1.0) <= 0.46
      && (activeArmor.ryieldMpa || 0) < 2000
      && (activeArmor.rho || 0) < 3000;

    let tipFactor;
    if (isSoftFiber) {
      tipFactor = clamp(tipMm2 / 7.5, 0.35, 1.5) * (activeArmor.pierceTipFactor ?? 1.0);
    } else if (isBroadhead) {
      tipFactor = Math.max(1.85, clamp(tipMm2 / 7.5, 0.35, 2.6)) * (activeArmor.pierceTipFactor ?? 1.0) * 1.45;
    } else if (isBodkin) {
      tipFactor = Math.max(0.62, clamp(tipMm2 / 7.5, 0.35, 1.45) * (activeArmor.pierceTipFactor ?? 1.0));
    } else {
      tipFactor = Math.max(0.95, clamp(tipMm2 / 7.5, 0.35, 1.8) * (activeArmor.pierceTipFactor ?? 1.0));
    }

    const pierceThreshold = (activeArmor.pierceDefeatJ ?? 50) * tipFactor * obliq;
    if (eIn <= pierceThreshold) {
      armorResult = {
        label: activeArmor.label,
        nominalThicknessMm: activeArmor.thicknessMm,
        effectiveThicknessMm: Math.round(activeArmor.thicknessMm * obliq * 10) / 10,
        penetratedMm: 0,
        entryVelMs: v,
        exitVelMs: 0,
        energyAbsorbedJ: eIn,
        penetrated: false,
        destabilized: false
      };
      return buildBluntTraumaResult({
        btypeKey,
        hitZone,
        armorResult,
        armorPreset: activeArmor,
        coverResult,
        coverResults,
        layers,
        target,
        impactVelocityMs: armorResult.entryVelMs,
        momentumNs: mKg * armorResult.entryVelMs
      });
    }

    const eLoss = pierceThreshold * 0.60;
    const vExitArmor = Math.sqrt(Math.max(0, (2.0 * (eIn - eLoss)) / mKg));
    armorResult = {
      label: activeArmor.label,
      nominalThicknessMm: activeArmor.thicknessMm,
      effectiveThicknessMm: Math.round(activeArmor.thicknessMm * obliq * 10) / 10,
      penetratedMm: Math.round(activeArmor.thicknessMm * obliq * 10) / 10,
      entryVelMs: v,
      exitVelMs: vExitArmor,
      energyAbsorbedJ: eLoss,
      penetrated: true,
      destabilized: false
    };
    v = vExitArmor;
  }

  // Sharp-edge slicing / narrow bodkin tissue penetration (no ballistic temporary cavitation)
  const vImpact = v;
  let eAvail = 0.5 * mKg * v * v;
  let sCm = 0;
  const shaftDiamMm = Number.isFinite(ammo?.diameterMm) && ammo.diameterMm > 0 ? ammo.diameterMm : 8.5;
  const channelRadCm = clamp(
    isBroadhead ? cutWidthMm * 0.045 : Math.max(shaftDiamMm * 0.05, Math.sqrt(tipMm2 / Math.PI) * 0.12),
    0.22,
    1.5
  );
  const profile = [{ depthCm: 0, permRadiusCm: channelRadCm, tempRadiusCm: 0 }];
  const layerResults = [];

  for (const layer of layers) {
    if (eAvail <= 0.6) {
      v = 0;
      break;
    }
    const startDepthCm = Math.round(sCm * 10) / 10;
    const tInfo = TISSUE_PROPERTIES[layer.type] || TISSUE_PROPERTIES.muscle;
    const isBone = layer.type === 'bone' || layer.type === 'rib_bone';

    let resistJPerCm = 2.6;
    if (layer.type === 'skin') resistJPerCm = isBroadhead ? (8.5 + cutWidthMm * 0.14) : (6.0 + tipMm2 * 0.45);
    else if (layer.type === 'muscle' || layer.type === 'viscera') resistJPerCm = isBroadhead ? (3.2 + cutWidthMm * 0.06) : (2.1 + tipMm2 * 0.12);
    else if (layer.type === 'lung') resistJPerCm = isBroadhead ? 2.0 : 1.5;
    else if (layer.type === 'heart' || layer.type === 'liver' || layer.type === 'brain' || layer.type === 'artery') resistJPerCm = isBroadhead ? 2.8 : 2.0;
    else if (layer.type === 'rib_bone') resistJPerCm = isBroadhead ? 16.0 : 11.0;
    else if (layer.type === 'bone') resistJPerCm = isBroadhead ? 44.0 : 32.0;

    const fullCostJ = resistJPerCm * layer.thicknessCm;
    const penFrac = clamp(eAvail / Math.max(0.4, fullCostJ), 0, 1);
    const penCm = Math.round(layer.thicknessCm * penFrac * 10) / 10;
    const depJ = Math.round(Math.min(eAvail, fullCostJ) * 10) / 10;
    eAvail = Math.max(0, eAvail - depJ);
    v = eAvail > 0.6 ? Math.sqrt((2.0 * eAvail) / mKg) : 0;
    sCm = Math.round((startDepthCm + penCm) * 10) / 10;

    const crushVolCm3 = Math.round(
      penCm * (isBroadhead ? cutWidthMm * 0.042 : Math.PI * channelRadCm * channelRadCm) * 10
    ) / 10;

    let status = isBroadhead ? 'Broadhead Laceration' : 'Sharp Channel';
    if (isBone) {
      const shatterThresh = layer.type === 'rib_bone' ? 16 : 38;
      if (depJ >= shatterThresh || penFrac >= 0.85) status = 'Fractured / Shattered';
      else if (depJ >= 8) status = 'Chipped / Cracked';
      else status = 'Intact';
    } else if (layer.type === 'artery') {
      status = penCm >= layer.thicknessCm * 0.25 ? 'Severed (Massive Bleed)' : 'Grazed';
    } else if (layer.type === 'brain' || layer.type === 'heart' || layer.type === 'liver') {
      status = (isBroadhead && penFrac >= 0.5) || depJ >= 18 ? 'Severe Laceration' : 'Penetrated';
    } else if (layer.type === 'skin') {
      status = isBroadhead ? `Broadhead Cut (${cutWidthMm.toFixed(0)} mm)` : 'Entry / Exit Puncture';
    } else if (!isBroadhead && depJ < 12) {
      status = 'Penetrated';
    }

    layerResults.push({
      type: layer.type,
      label: layer.label,
      color: tInfo.color,
      startDepthCm,
      endDepthCm: sCm,
      thicknessCm: layer.thicknessCm,
      energyDepositedJ: depJ,
      crushVolCm3,
      tempCavityPeakCm: 0,
      exitVelMs: v,
      status
    });

    profile.push({
      depthCm: sCm,
      permRadiusCm: Math.max(0.18, channelRadCm * (1 - 0.15 * (sCm / Math.max(1, totalDepthCm)))),
      tempRadiusCm: 0
    });

    if (isBone && !status.includes('Fractured')) {
      v = 0;
      eAvail = 0;
      break;
    }
  }

  const impactEnergyJ = 0.5 * mKg * vImpact * vImpact;
  const exitEnergyJ = 0.5 * mKg * v * v;
  const totalEnergyDepositedJ = Math.max(0, impactEnergyJ - exitEnergyJ);
  const totalCrushCm3 = Math.round(layerResults.reduce((acc, l) => acc + l.crushVolCm3, 0) * 10) / 10;
  const penetrationCm = Math.round(sCm * 10) / 10;
  const exited = v > 0 && penetrationCm >= totalDepthCm - 0.15;
  const trauma = summarizeTrauma(layerResults, totalEnergyDepositedJ, totalCrushCm3, hitZone, exited, false, true);
  if (isBroadhead && totalCrushCm3 >= 5.0 && !trauma.flags.includes('Broadhead Laceration')) {
    trauma.flags.push('Broadhead Laceration');
    if (trauma.bleedRate === 'Minimal' || trauma.bleedRate === 'Low-Moderate') trauma.bleedRate = 'Moderate Internal';
  }
  const prognosis = computeMedicalPrognosis({
    layerResults,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm: 0,
    trauma,
    target,
    isArrow: true
  });

  return {
    bulletType: btypeKey,
    hitZone,
    organs: anatomyHits.map((h) => h.organ),
    stoppedBy: null,
    shieldResult,
    shieldDrainKj: shieldResult?.absorbedKj || 0,
    materialTag: ammo?.materialTag || null,
    coverResult,
    coverResults,
    armorResult,
    totalDepthCm: Math.round(totalDepthCm * 10) / 10,
    penetrationCm,
    exited,
    exitVelocityMs: v,
    exitEnergyJ,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm: 0,
    layers,
    layerResults,
    profile,
    trauma,
    prognosis
  };
}

export function simulateTerminalBallistics({
  ammo,
  impactVelocityMs,
  hitZone,
  hitLimb = null,
  zoneProfile = null,
  anatomyHits = [],
  angleOfFallDeg = 0,
  target = null,
  cover = null,
  covers = null,
  preCoverResults = null,
  preDestabilized: initialDestabilized = false,
  bodyArmorId = 'none',
  helmetId = 'none'
}) {
  if (!hitZone || hitZone === 'Miss') return null;
  const resolvedHitLimb = hitLimb || inferLimbKeyFromHitZone(hitZone);

  const layers = buildTissueStack({ hitZone, zoneProfile, anatomyHits, angleOfFallDeg, target });
  if (layers.length === 0) return null;

  const { btypeKey, bt, mKg, dM, lM, aFront, aSide, isSpitzer, neckM } = resolveProjectileProps(ammo);

  let currentVel = Math.max(0, Number.isFinite(impactVelocityMs) ? impactVelocityMs : 0);
  let preDestabilized = Boolean(initialDestabilized);

  // Step 1: Sequential Cover Penetration (supports pre-evaluated map covers + explicit override/obstacles)
  const coverInputs = Array.isArray(covers) ? covers : (cover ? [cover] : []);
  const coverResults = Array.isArray(preCoverResults) ? [...preCoverResults] : [];
  for (const cov of coverInputs) {
    const step = evaluateSingleCoverBarrier({
      ammo,
      velocityMs: currentVel,
      angleOfFallDeg,
      cover: cov,
      preDestabilized
    });
    if (!step) continue;
    coverResults.push(step.coverResult);
    currentVel = step.exitVelMs;
    preDestabilized = step.destabilized;

    if (!step.penetrated) {
      return buildCoverStopResult({
        ammo,
        hitZone,
        zoneProfile,
        anatomyHits,
        angleOfFallDeg,
        target,
        coverResults
      });
    }
  }
  const coverResult = coverResults.at(0) || null;

  // Step 1.5: Personal Energy Shield Interception (when Sci-Fi deflector/forcefield is active)
  let shieldResult = null;
  if (target?.energyShield?.enabled && target.energyShield.capacityKj > 0 && target.energyShield.currentKj > 0 && !(target.energyShield.overloadedSec > 0)) {
    const incomingKj = (0.5 * mKg * currentVel * currentVel) / 1000;
    shieldResult = interceptEnergyShield({
      shield: target.energyShield,
      incomingKj,
      empYieldKj: Number(ammo?.empYieldKj) || 0,
      damageKind: ammo?.energyWeaponType === 'emp' ? 'emp' : (ammo?.energyWeaponType === 'plasma' ? 'plasma' : 'kinetic'),
      applyToState: false
    });
    if (shieldResult.intercepted) {
      if (shieldResult.blocked) {
        const totalDepthCmShield = Math.round(layers.reduce((acc, l) => acc + l.thicknessCm, 0) * 10) / 10;
        const gsShield = getGameSettings();
        return {
          bulletType: btypeKey,
          hitZone,
          hitLimb: resolvedHitLimb,
          zoneProfile,
          target,
          stoppedBy: 'Energy Shield',
          shieldResult,
          shieldDrainKj: shieldResult.absorbedKj,
          materialTag: ammo?.materialTag || null,
          coverResult,
          coverResults,
          armorResult: {
            label: shieldResult.note || 'Personal Energy Shield',
            penetrated: false,
            entryVelMs: currentVel,
            exitVelMs: 0,
            energyAbsorbedJ: Math.round(incomingKj * 1000),
            note: shieldResult.note
          },
          totalDepthCm: totalDepthCmShield,
          penetrationCm: 0,
          exited: false,
          exitVelocityMs: 0,
          exitEnergyJ: 0,
          totalEnergyDepositedJ: 0,
          totalCrushCm3: 0,
          maxTempCavityCm: 0,
          layers,
          layerResults: layers.map((l) => ({
            type: l.type,
            label: l.label,
            thicknessCm: l.thicknessCm,
            penetrationCm: 0,
            energyDepositedJ: 0,
            crushVolCm3: 0,
            tempCavityPeakCm: 0,
            status: 'Shielded (Deflected)'
          })),
          profile: [{ depthCm: 0, permRadiusCm: 0, tempRadiusCm: 0 }],
          trauma: {
            severity: 'Minimal / None',
            bleedRate: 'None',
            incapacitation: 'Deflected by Energy Shield',
            flags: [shieldResult.note || 'Blocked by Energy Shield']
          },
          prognosis: {
            incapPct: 1,
            unconsciousPct: 0,
            knockdownPct: 3,
            criticalTimeSec: null,
            criticalTimeLabel: 'Non-Critical',
            healingLabel: '0 days (Uninjured)',
            stabilizationNote: 'Shield capacitor took impact load',
            survivalRates: {
              untreatedPct: scaleSurvivalProb(100, gsShield),
              firstAidPct: 100,
              aidStationPct: 100,
              hospitalPct: 100
            }
          }
        };
      }
      currentVel = currentVel * Math.sqrt(Math.max(0, shieldResult.leakedFraction));
      preDestabilized = true;
    }
  }

  if (isArrowProjectile(btypeKey)) {
    let activeArrowArmor = null;
    if (hitZone === 'Head / Cranium') {
      const hPreset = HELMET_PRESETS[helmetId];
      if (hPreset && hPreset.thicknessMm > 0) activeArrowArmor = hPreset;
    } else {
      const bPreset = BODY_ARMOR_PRESETS[bodyArmorId];
      if (bPreset && bPreset.thicknessMm > 0 && hitZoneMatchesArmorCover(hitZone, bPreset.covers)) {
        activeArrowArmor = bPreset;
      }
    }
    const arrowRes = evaluateArrowTerminal({
      ammo,
      btypeKey,
      bt,
      mKg,
      currentVel,
      angleOfFallDeg,
      activeArmor: activeArrowArmor,
      hitZone,
      anatomyHits,
      layers,
      totalDepthCm: layers.reduce((acc, l) => acc + l.thicknessCm, 0),
      coverResult,
      coverResults,
      target
    });
    if (arrowRes) arrowRes.hitLimb = resolvedHitLimb;
    return arrowRes;
  }

  // Step 2: Armor Penetration (Helmet or Body Armor based on hitZone)
  let armorResult = null;
  let activeArmor = null;
  if (hitZone === 'Head / Cranium') {
    const hPreset = HELMET_PRESETS[helmetId];
    if (hPreset && hPreset.thicknessMm > 0) activeArmor = hPreset;
  } else {
    const bPreset = BODY_ARMOR_PRESETS[bodyArmorId];
    if (bPreset && bPreset.thicknessMm > 0 && hitZoneMatchesArmorCover(hitZone, bPreset.covers)) {
      activeArmor = bPreset;
    }
  }

  if (activeArmor) {
    armorResult = penetrateBarrier({
      mKg,
      areaM2: aFront,
      isSpitzer,
      bulletType: btypeKey,
      velocityMs: currentVel,
      material: activeArmor,
      nominalThicknessMm: activeArmor.thicknessMm,
      angleOfFallDeg,
      isArmor: true
    });
    currentVel = armorResult.exitVelMs;
    if (armorResult.destabilized) preDestabilized = true;

    if (!armorResult.penetrated) {
      const armorStopRes = buildBluntTraumaResult({
        btypeKey,
        hitZone,
        armorResult,
        armorPreset: activeArmor,
        coverResult,
        coverResults,
        layers,
        target,
        impactVelocityMs: armorResult.entryVelMs,
        momentumNs: mKg * armorResult.entryVelMs
      });
      if (armorStopRes && shieldResult) {
        armorStopRes.shieldResult = shieldResult;
        armorStopRes.shieldDrainKj = shieldResult.absorbedKj;
      }
      return armorStopRes;
    }
  }

  // Step 2.5: Subdermal Weave Cyberware dermal plate check (for torso/limb impacts when not already defeated)
  const cwBonuses = computeCombatantCyberwareBonuses(target);
  if (cwBonuses.subdermalArmorMm > 0 && currentVel > 0 && hitZone !== 'Head / Cranium') {
    const subdermalArmorSpec = { label: 'Subdermal Ceramic/Aramid Weave', material: 'aramid_ceramic', thicknessMm: cwBonuses.subdermalArmorMm };
    const subRes = penetrateBarrier({
      mKg,
      areaM2: aFront,
      isSpitzer,
      bulletType: btypeKey,
      velocityMs: currentVel,
      material: subdermalArmorSpec,
      nominalThicknessMm: cwBonuses.subdermalArmorMm,
      angleOfFallDeg,
      isArmor: true
    });
    currentVel = subRes.exitVelMs;
    if (!subRes.penetrated) {
      const subStop = buildBluntTraumaResult({
        btypeKey,
        hitZone,
        armorResult: subRes,
        armorPreset: subdermalArmorSpec,
        coverResult,
        coverResults,
        layers,
        target,
        impactVelocityMs: subRes.entryVelMs,
        momentumNs: mKg * subRes.entryVelMs
      });
      if (subStop) {
        subStop.stoppedBy = 'Subdermal Cyberware';
        if (shieldResult) {
          subStop.shieldResult = shieldResult;
          subStop.shieldDrainKj = shieldResult.absorbedKj;
        }
      }
      return subStop;
    }
  }

  // Step 3: Body Tissue Penetration
  const vImpact = currentVel;
  const expFactor =
    btypeKey === 'JHP'
      ? 1.0 + (bt.maxExpand - 1.0) * Math.max(0.0, Math.min(1.0, (vImpact - 250.0) / 140.0))
      : bt.maxExpand;
  const fragMult =
    vImpact > bt.fragThresholdMs
      ? 1.0 + Math.min(0.55, (vImpact - bt.fragThresholdMs) / 380.0)
      : 1.0;

  const ds = 0.001;
  let s = 0.0;
  let v = vImpact;
  let boneHitBoost = preDestabilized ? 0.35 : 0.0;
  const totalDepthCm = layers.reduce((acc, l) => acc + l.thicknessCm, 0);

  const profile = [{ depthCm: 0, permRadiusCm: Math.sqrt(aFront / Math.PI) * 100, tempRadiusCm: 0 }];
  const layerResults = [];
  let rawPeakTempCavityCm = 0;

  for (const layer of layers) {
    const tInfo = TISSUE_PROPERTIES[layer.type];
    const startDepthCm = Math.round(s * 1000) / 10;
    const steps = Math.max(1, Math.round((layer.thicknessCm * 0.01) / ds));
    const eIn = 0.5 * mKg * v * v;
    let crushVolM3 = 0.0;
    let maxDedx = 0.0;
    const isBone = layer.type === 'bone' || layer.type === 'rib_bone';
    let stepsRun = 0;

    for (let i = 0; i < steps; i++) {
      if (v <= 5.0) {
        v = 0.0;
        break;
      }
      stepsRun++;
      s += ds;

      let aEff = aFront;
      let cd = bt.cdPoint;
      if (btypeKey === 'JHP') {
        const grow = Math.min(1.0, s / 0.045);
        const curDiam = dM * (1.0 + (expFactor - 1.0) * grow);
        aEff = Math.PI * Math.pow(curDiam * 0.5, 2);
        cd = bt.cdPoint + 0.52 * grow;
      } else if (isSpitzer) {
        let yawSin2 = 0.0;
        if (s > neckM || boneHitBoost > 0) {
          const u = Math.max(boneHitBoost, (s - neckM) / Math.max(0.07, lM * 3.2));
          const angle = Math.min(Math.PI * 0.82, u * Math.PI * 0.5);
          yawSin2 = Math.pow(Math.sin(angle), 2);
        }
        aEff = aFront * (1.0 - yawSin2) + aSide * yawSin2 * fragMult;
        cd = bt.cdPoint * (1.0 - yawSin2) + bt.cdYaw * yawSin2;
      } else {
        aEff = aFront * (bt.maxExpand * bt.maxExpand);
        cd = bt.cdPoint + (boneHitBoost > 0 ? 0.08 : 0.0);
      }

      if (isBone && boneHitBoost < 0.45) {
        boneHitBoost = 0.45;
      }

      let rYieldPa = tInfo.ryieldMpa * 1.0e6;
      if (isBone && btypeKey === 'AP') {
        rYieldPa *= 0.45;
      }

      const dragForce = 0.5 * tInfo.rho * cd * aEff * v * v;
      const yieldForce = aEff * rYieldPa;
      const fTotal = dragForce + yieldForce;
      const de = Math.min(0.5 * mKg * v * v, fTotal * ds);
      maxDedx = Math.max(maxDedx, fTotal);
      crushVolM3 += aEff * ds;
      const eNew = Math.max(0.0, 0.5 * mKg * v * v - de);
      v = Math.sqrt((2.0 * eNew) / mKg);

      if (i % 2 === 0 || i === steps - 1 || v <= 0) {
        const permRadiusCm = Math.sqrt(aEff / Math.PI) * 100;
        const tempDiamCm = isBone ? permRadiusCm * 2 : Math.min(22.0, 0.17 * Math.sqrt(fTotal));
        profile.push({
          depthCm: Math.round(s * 1000) / 10,
          permRadiusCm,
          tempRadiusCm: tempDiamCm * 0.5
        });
      }
    }

    if (stepsRun === 0 && v <= 0) break;

    const eOut = 0.5 * mKg * v * v;
    const energyDepositedJ = Math.max(0, eIn - eOut);
    const crushVolCm3 = crushVolM3 * 1.0e6;
    const rawCavCm = isBone ? 0.0 : 0.17 * Math.sqrt(maxDedx);
    if (rawCavCm > rawPeakTempCavityCm) rawPeakTempCavityCm = rawCavCm;
    const tempCavityPeakCm = isBone ? 0.0 : Math.min(22.0, rawCavCm);
    const endDepthCm = Math.round(s * 1000) / 10;

    layerResults.push({
      type: layer.type,
      label: layer.label,
      color: tInfo.color,
      startDepthCm,
      endDepthCm,
      thicknessCm: layer.thicknessCm,
      energyDepositedJ,
      crushVolCm3,
      tempCavityPeakCm,
      exitVelMs: v,
      status: classifyLayerDamage(layer.type, energyDepositedJ, crushVolCm3, tempCavityPeakCm)
    });

    if (v <= 0) break;
  }

  const impactEnergyJ = 0.5 * mKg * vImpact * vImpact;
  const exitEnergyJ = 0.5 * mKg * v * v;
  const totalEnergyDepositedJ = Math.max(0, impactEnergyJ - exitEnergyJ);
  const totalCrushCm3 = layerResults.reduce((acc, l) => acc + l.crushVolCm3, 0);
  const maxTempCavityCm = layerResults.reduce((acc, l) => Math.max(acc, l.tempCavityPeakCm), 0);
  const penetrationCm = Math.round(s * 1000) / 10;
  const exited = v > 0 && penetrationCm >= totalDepthCm - 0.15;
  const trauma = summarizeTrauma(layerResults, totalEnergyDepositedJ, totalCrushCm3, hitZone, exited);
  const amputation = evaluateLimbAmputation({
    hitZone,
    hitLimb: resolvedHitLimb,
    zoneProfile,
    layerResults,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm,
    rawPeakTempCavityCm,
    target,
    isMelee: false
  });
  if (amputation && amputation.riskPct >= 15) {
    trauma.flags.push(`Traumatic Amputation Risk (${amputation.riskPct}%)`);
    if (amputation.riskPct >= 50) {
      trauma.bleedRate = 'Severe (Arterial)';
      trauma.incapacitation = amputation.riskPct >= 80 ? 'Traumatic Limb Avulsion / Shock' : 'Severe Limb Avulsion Risk';
    }
  }
  const momentumDepositedNs = mKg * Math.max(0, vImpact - v);
  const prognosis = computeMedicalPrognosis({
    layerResults,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm,
    trauma,
    target,
    amputation,
    hitZone,
    momentumNs: momentumDepositedNs,
    impactVelocityMs: vImpact
  });
  if ((prognosis?.knockdownPct || 0) >= 35 && !trauma.flags.some((f) => f.includes('Knockdown'))) {
    trauma.flags.push(`Knockdown Risk (${prognosis.knockdownPct}%)`);
  }

  return {
    bulletType: btypeKey,
    hitZone,
    hitLimb: resolvedHitLimb,
    zoneProfile,
    target,
    rawPeakTempCavityCm,
    amputation,
    organs: anatomyHits.map((h) => h.organ),
    stoppedBy: null,
    shieldResult,
    shieldDrainKj: shieldResult?.absorbedKj || 0,
    materialTag: ammo?.materialTag || null,
    coverResult,
    coverResults,
    armorResult,
    totalDepthCm: Math.round(totalDepthCm * 10) / 10,
    penetrationCm,
    exited,
    exitVelocityMs: v,
    exitEnergyJ,
    totalEnergyDepositedJ,
    totalCrushCm3,
    maxTempCavityCm,
    layers,
    layerResults,
    profile,
    trauma,
    prognosis
  };
}

const BLEED_SEVERITY_ORDER = [
  'None',
  'Minimal',
  'Low-Moderate',
  'Moderate',
  'Moderate Internal',
  'Severe Internal',
  'Severe (Arterial)',
  'Severe Junctional',
  'Catastrophic (Seconds)'
];

/**
 * Aggregate medical prognosis across multiple rounds in a burst so the GM
 * sees combined incapacitation, cumulative survival across 4 care tiers,
 * shortened critical intervention time, and unioned trauma flags.
 */
export function combineBurstTerminalResults(shotTerminals, blastOutcome = null, burnOutcome = null) {
  const hits = (shotTerminals || []).filter(Boolean);
  const coverStops = hits.filter((t) => t.stoppedBy === 'cover').length;
  const armorStops = hits.filter((t) => t.stoppedBy === 'armor').length;
  const wounds = hits.filter((t) => t.stoppedBy !== 'cover');
  const penetratingHits = wounds.filter((t) => !t.stoppedBy).length;
  const hasBlastInjury = Boolean(blastOutcome && (blastOutcome.concussionIncapProb > 0 || (blastOutcome.flags && blastOutcome.flags.length > 0)));
  const hasBurnInjury = Boolean(burnOutcome && burnOutcome.burnDegree > 0);

  if (wounds.length === 0 && !hasBlastInjury && !hasBurnInjury) {
    return {
      totalHits: hits.length,
      penetratingHits: 0,
      armorStops,
      coverStops,
      totalEnergyDepositedJ: 0,
      totalCrushCm3: 0,
      flags: coverStops > 0 ? ['Stopped by Cover'] : ['No Target Hits'],
      bleedRate: 'None',
      incapacitationPct: 0,
      criticalTimeSec: null,
      criticalTimeLabel: 'Non-Critical',
      stabilizationNote: coverStops > 0 ? 'All hits defeated by cover' : 'Target uninjured',
      healingLabel: '0 days',
      survivalRates: {
        untreatedPct: 100,
        firstAidPct: 100,
        aidStationPct: 100,
        hospitalPct: 100
      }
    };
  }

  let ableProb = 1.0;
  let stayUpProb = 1.0;
  let survUntreated = 1.0;
  let survFirstAid = 1.0;
  let survAid = 1.0;
  let survHospital = 1.0;

  let minCriticalSec = Infinity;
  let stabilizationNote = 'Routine wound care';
  let activeBleedCount = 0;
  let bestBleedIdx = 0;
  let totalEnergyJ = 0;
  let totalCrushCm3 = 0;
  const flagsSet = new Set();
  const minDaysList = [];
  const maxDaysList = [];
  let minorEnergyJ = 0;
  let minorCrushCm3 = 0;
  let minorCount = 0;
  let majorCount = 0;

  wounds.forEach((t) => {
    totalEnergyJ += t.totalEnergyDepositedJ || 0;
    totalCrushCm3 += t.totalCrushCm3 || 0;
    (t.trauma?.flags || []).forEach((f) => {
      if (f !== 'Stopped by Cover') flagsSet.add(f);
    });

    const bIdx = BLEED_SEVERITY_ORDER.indexOf(t.trauma?.bleedRate || 'None');
    if (bIdx > bestBleedIdx) bestBleedIdx = bIdx;
    if (bIdx >= 2) activeBleedCount++;

    const layers = t.layerResults || [];
    const hasVitalOrBone = layers.some((l) => ['brain', 'heart', 'artery', 'liver', 'lung', 'viscera', 'bone', 'rib_bone'].includes(l.type) && !l.status.includes('Minor'));
    const isMinorSuperficial = !t.stoppedBy && !hasVitalOrBone && (t.totalEnergyDepositedJ || 0) < 35;

    if (isMinorSuperficial) {
      minorEnergyJ += t.totalEnergyDepositedJ || 0;
      minorCrushCm3 += t.totalCrushCm3 || 0;
      minorCount++;
    } else if (t.prognosis) {
      majorCount++;
      const p = t.prognosis;
      ableProb *= 1 - clamp((p.incapacitationPct || 0) / 100, 0, 0.99);
      stayUpProb *= 1 - clamp((p.knockdownPct || 0) / 100, 0, 0.99);
      survUntreated *= clamp((p.survivalRates?.untreatedPct ?? 99) / 100, 0.01, 0.995);
      survFirstAid *= clamp((p.survivalRates?.firstAidPct ?? 99) / 100, 0.01, 0.995);
      survAid *= clamp((p.survivalRates?.aidStationPct ?? 99) / 100, 0.01, 0.998);
      survHospital *= clamp((p.survivalRates?.hospitalPct ?? 99) / 100, 0.01, 0.999);

      if (Number.isFinite(p.criticalTimeSec) && p.criticalTimeSec < minCriticalSec) {
        minCriticalSec = p.criticalTimeSec;
        stabilizationNote = p.stabilizationNote || stabilizationNote;
      }
      if (Number.isFinite(p.healingDaysMin)) minDaysList.push(p.healingDaysMin);
      if (Number.isFinite(p.healingDaysMax)) maxDaysList.push(p.healingDaysMax);
    }
  });

  // Aggregate superficial low-energy pellets (e.g. birdshot) by cumulative trauma load
  if (minorCount > 0) {
    const load = clamp((minorEnergyJ / 2000) * 0.6 + (minorCrushCm3 / 42) * 0.4, 0, 1.2);
    const minorShock = clamp((minorEnergyJ * 0.04 + minorCrushCm3 * 0.9 + minorCount * 0.18) / 100, 0.02, 0.68);
    ableProb *= 1 - minorShock;
    const minorKd = clamp((minorEnergyJ * 0.032 + minorCount * 0.35) / 100, 0.01, 0.55);
    stayUpProb *= 1 - minorKd;
    survUntreated *= clamp(0.99 - 0.25 * load, 0.35, 0.99);
    survFirstAid *= clamp(0.995 - 0.12 * load, 0.60, 0.995);
    survAid *= clamp(0.998 - 0.04 * load, 0.85, 0.998);
    survHospital *= clamp(0.999 - 0.012 * load, 0.94, 0.999);
    if (minorEnergyJ >= 150 && !Number.isFinite(minCriticalSec)) {
      minCriticalSec = 86400;
      stabilizationNote = 'Pellet extraction & infection prophylaxis';
    }
    const baseHeal = 5 + Math.round(minorCrushCm3 * 0.55 + minorEnergyJ * 0.008);
    minDaysList.push(baseHeal);
    maxDaysList.push(Math.round(baseHeal * 1.5) + 3);
    if (majorCount === 0 && minorEnergyJ >= 250 && bestBleedIdx < 3) {
      bestBleedIdx = 3;
    }
  }

  if (hasBlastInjury) {
    ableProb *= 1 - clamp(blastOutcome.concussionIncapProb || 0, 0, 0.99);
    const blastKd = blastOutcome.peakOverpressureKpa >= 45
      ? clamp(1 - Math.exp(-(blastOutcome.peakOverpressureKpa - 35) / 85), 0.10, 0.92)
      : 0;
    stayUpProb *= 1 - blastKd;
    const haz = blastOutcome.survivalMultipliers || [1, 1, 1, 1];
    survUntreated *= haz[0];
    survFirstAid *= haz[1];
    survAid *= haz[2];
    survHospital *= haz[3];
    (blastOutcome.flags || []).forEach((f) => flagsSet.add(f));
    if (Number.isFinite(blastOutcome.criticalTimeSec) && blastOutcome.criticalTimeSec < minCriticalSec) {
      minCriticalSec = blastOutcome.criticalTimeSec;
      stabilizationNote = blastOutcome.stabilizationNote || stabilizationNote;
    }
    if (Number.isFinite(blastOutcome.healingDaysMin)) minDaysList.push(blastOutcome.healingDaysMin);
    if (Number.isFinite(blastOutcome.healingDaysMax)) maxDaysList.push(blastOutcome.healingDaysMax);
    if (Number.isFinite(blastOutcome.bleedOrderIdx) && blastOutcome.bleedOrderIdx > bestBleedIdx) {
      bestBleedIdx = blastOutcome.bleedOrderIdx;
    }
  }

  if (hasBurnInjury && burnOutcome.prognosis) {
    const bp = burnOutcome.prognosis;
    ableProb *= 1 - clamp((bp.incapacitationPct || 0) / 100, 0, 0.99);
    survUntreated *= clamp((bp.survivalRates?.untreatedPct ?? 99) / 100, 0.01, 0.995);
    survFirstAid *= clamp((bp.survivalRates?.firstAidPct ?? 99) / 100, 0.01, 0.995);
    survAid *= clamp((bp.survivalRates?.aidStationPct ?? 99) / 100, 0.01, 0.998);
    survHospital *= clamp((bp.survivalRates?.hospitalPct ?? 99) / 100, 0.01, 0.999);
    (burnOutcome.trauma?.flags || []).forEach((f) => flagsSet.add(f));
    if (Number.isFinite(bp.criticalTimeSec) && bp.criticalTimeSec < minCriticalSec) {
      minCriticalSec = bp.criticalTimeSec;
      stabilizationNote = bp.stabilizationNote || stabilizationNote;
    }
    if (Number.isFinite(bp.healingDaysMin)) minDaysList.push(bp.healingDaysMin);
    if (Number.isFinite(bp.healingDaysMax)) maxDaysList.push(bp.healingDaysMax);
  }

  // Aggregate cumulative per-limb trauma across multiple hits / pellets / fragments on the same limb
  const limbAgg = new Map();
  wounds.forEach((t) => {
    if (t.stoppedBy) return;
    const lKey = t.hitLimb || inferLimbKeyFromHitZone(t.hitZone);
    if (!lKey) return;
    let rec = limbAgg.get(lKey);
    if (!rec) {
      rec = {
        limbKey: lKey,
        hitZone: t.hitZone,
        zoneProfile: t.zoneProfile || null,
        target: t.target || null,
        layerResults: [],
        totalEnergyDepositedJ: 0,
        totalCrushCm3: 0,
        maxTempCavityCm: 0,
        rawPeakTempCavityCm: 0,
        singleMaxAmp: null
      };
      limbAgg.set(lKey, rec);
    }
    rec.totalEnergyDepositedJ += t.totalEnergyDepositedJ || 0;
    rec.totalCrushCm3 += t.totalCrushCm3 || 0;
    rec.maxTempCavityCm = Math.max(rec.maxTempCavityCm, t.maxTempCavityCm || 0);
    rec.rawPeakTempCavityCm = Math.max(rec.rawPeakTempCavityCm, t.rawPeakTempCavityCm || t.maxTempCavityCm || 0);
    if (Array.isArray(t.layerResults)) rec.layerResults.push(...t.layerResults);
    if (t.amputation && (!rec.singleMaxAmp || t.amputation.riskPct > rec.singleMaxAmp.riskPct)) {
      rec.singleMaxAmp = t.amputation;
    }
  });

  const ampByLimb = new Map();
  limbAgg.forEach((rec, lKey) => {
    const cumAmp = evaluateLimbAmputation({
      hitZone: rec.hitZone,
      hitLimb: lKey,
      zoneProfile: rec.zoneProfile,
      layerResults: rec.layerResults,
      totalEnergyDepositedJ: rec.totalEnergyDepositedJ,
      totalCrushCm3: rec.totalCrushCm3,
      maxTempCavityCm: rec.maxTempCavityCm,
      rawPeakTempCavityCm: rec.rawPeakTempCavityCm,
      target: rec.target,
      isMelee: false
    });
    const best = cumAmp && (!rec.singleMaxAmp || cumAmp.riskPct >= rec.singleMaxAmp.riskPct)
      ? cumAmp
      : rec.singleMaxAmp;
    if (best && best.riskPct >= 15) ampByLimb.set(lKey, best);
  });

  if (blastOutcome && Array.isArray(blastOutcome.limbAmputations)) {
    blastOutcome.limbAmputations.forEach((ba) => {
      if (!ba?.limbKey || ba.riskPct < 15) return;
      const existing = ampByLimb.get(ba.limbKey);
      if (!existing) {
        ampByLimb.set(ba.limbKey, Object.assign({}, ba));
      } else {
        const combRisk = Math.min(99, Math.round((1 - (1 - existing.riskPct / 100) * (1 - ba.riskPct / 100)) * 100));
        ampByLimb.set(ba.limbKey, Object.assign({}, existing.riskPct >= ba.riskPct ? existing : ba, {
          riskPct: combRisk,
          guaranteed: combRisk >= 90,
          stumpBleedMlSec: Math.max(existing.stumpBleedMlSec || 18, ba.stumpBleedMlSec || 18)
        }));
      }
    });
  }

  const amputations = [...ampByLimb.values()].sort((a, b) => b.riskPct - a.riskPct);
  amputations.forEach((amp) => {
    flagsSet.add(`Traumatic Amputation Risk (${amp.limbLabel}: ${amp.riskPct}%)`);
    if (amp.riskPct >= 50) {
      const pAmp = amp.riskPct / 100;
      bestBleedIdx = Math.max(bestBleedIdx, BLEED_SEVERITY_ORDER.indexOf('Severe (Arterial)'));
      ableProb *= 1 - clamp(0.35 + 0.45 * pAmp, 0.35, 0.92);
      survUntreated *= clamp(1 - 0.85 * pAmp, 0.08, 0.95);
      survFirstAid *= clamp(1 - 0.25 * pAmp, 0.55, 0.98);
      minCriticalSec = Math.min(minCriticalSec, Math.round(180 - 70 * pAmp));
      stabilizationNote = 'Immediate tourniquet + surgical stump closure';
      minDaysList.push(90);
      maxDaysList.push(180);
    }
  });

  // Multiple concurrent bleeding wounds tighten the window before critical decompensation
  if (Number.isFinite(minCriticalSec) && activeBleedCount > 1) {
    minCriticalSec = minCriticalSec / (1 + 0.25 * (activeBleedCount - 1));
  }

  minDaysList.sort((a, b) => b - a);
  maxDaysList.sort((a, b) => b - a);
  const combinedMinDays = minDaysList.reduce((acc, d, idx) => acc + (idx === 0 ? d : d * 0.2), 0);
  const combinedMaxDays = Math.max(
    combinedMinDays + 3,
    maxDaysList.reduce((acc, d, idx) => acc + (idx === 0 ? d : d * 0.22), 0)
  );

  const toPct = (v) => Math.max(1, Math.min(99, Math.round(v * 100)));
  const isCritical = Number.isFinite(minCriticalSec);

  return {
    totalHits: hits.length,
    penetratingHits,
    armorStops,
    coverStops,
    totalEnergyDepositedJ: totalEnergyJ,
    totalCrushCm3,
    amputations,
    flags: [...flagsSet],
    bleedRate: BLEED_SEVERITY_ORDER[bestBleedIdx] || 'Minimal',
    incapacitationPct: toPct(1 - ableProb),
    knockdownPct: Math.min(99, Math.max(0, Math.round((1 - stayUpProb) * 100))),
    criticalTimeSec: isCritical ? minCriticalSec : null,
    criticalTimeLabel: isCritical ? formatMedicalDuration(minCriticalSec) : 'Non-Critical',
    stabilizationNote,
    healingLabel: formatHealingRange(combinedMinDays, combinedMaxDays),
    survivalRates: {
      untreatedPct: toPct(survUntreated),
      firstAidPct: toPct(survFirstAid),
      aidStationPct: toPct(survAid),
      hospitalPct: toPct(survHospital)
    }
  };
}
