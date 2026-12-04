/**
 * Standalone Mechanical, Ballistic & Explosive Breaching Solver (zero DOM).
 * Models battering-ram kinetic impulse, inswing vs. outswing doorstop mechanics,
 * Halligan pry-bar leverage, bolt cutters, 12ga frangible slug vs. FMJ spall/angle physics,
 * water-tamped vs. open linear C4/det-cord blast impulse, structural wall hole punching,
 * cumulative barrier integrity (linked cleanly to db.map.obstacles via cover-damage.js),
 * and spall/stack-blast trauma via medical.js & explosives.js.
 */

import { COVER_MATERIALS } from './terminal.js';
import { computeBlastOverpressureKpa } from './explosives.js';
import { OBS_LOCK_PRESETS } from './cover-damage.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const BREACH_ACTIVITY_MODES = {
  mechanical: { key: 'mechanical', label: 'Mechanical Entry (Ram / Halligan / Cutters)' },
  ballistic: { key: 'ballistic', label: 'Ballistic Shotgun / Firearm Breaching' },
  explosive: { key: 'explosive', label: 'Explosive Linear / Strip Charge' },
  structural_wall: { key: 'structural_wall', label: 'Structural Wall / Mouse-Hole Breach' }
};

export const BREACH_METHOD_PRESETS = {
  foot_kick: { key: 'foot_kick', label: 'Combat Kick / Shoulder Impact', mode: 'mechanical', db1m: 108, secPerTry: 1.8, bypassOutswing: false, spallRisk: 0, energyBaseJ: 190 },
  battering_ram: { key: 'battering_ram', label: '1-Man Battering Ram (18 kg Steel)', mode: 'mechanical', db1m: 118, secPerTry: 2.8, bypassOutswing: false, spallRisk: 0, energyBaseJ: 640 },
  two_man_ram: { key: 'two_man_ram', label: '2-Man Heavy Battering Ram (24 kg)', mode: 'mechanical', db1m: 121, secPerTry: 3.4, bypassOutswing: false, spallRisk: 0, energyBaseJ: 1080 },
  halligan_pry: { key: 'halligan_pry', label: 'Halligan Prybar + Flathead Axe (Pry / Hinge)', mode: 'mechanical', db1m: 104, secPerTry: 6.5, bypassOutswing: true, spallRisk: 0, energyBaseJ: 720 },
  bolt_cutters: { key: 'bolt_cutters', label: '36" Compound Bolt Cutters (Chain / Shackle)', mode: 'mechanical', db1m: 92, secPerTry: 4.0, bypassOutswing: true, cutterOnly: true, spallRisk: 0, energyBaseJ: 900 },
  shotgun_frangible: { key: 'shotgun_frangible', label: '12ga Frangible Lock-Buster Slug (Zinc Powder)', mode: 'ballistic', db1m: 162, secPerTry: 1.4, bypassOutswing: true, frangible: true, spallRisk: 0.14, energyBaseJ: 2450 },
  shotgun_buck_ball: { key: 'shotgun_buck_ball', label: '12ga 00 Buckshot / Rifle FMJ Shot', mode: 'ballistic', db1m: 164, secPerTry: 1.5, bypassOutswing: true, frangible: false, spallRisk: 0.48, energyBaseJ: 1950 },
  det_cord_strip: { key: 'det_cord_strip', label: 'C4 Flex Linear / Det-Cord Silhouette Charge', mode: 'explosive', db1m: 176, secPerTry: 14.0, bypassOutswing: true, spallRisk: 0.18, tampBoost: 1.0 },
  water_impulse_charge: { key: 'water_impulse_charge', label: 'Water-Tamped Gel Slap Charge (~2.1x Impulse)', mode: 'explosive', db1m: 171, secPerTry: 16.0, bypassOutswing: true, spallRisk: 0.08, tampBoost: 2.1 },
  sledge_wall_hole: { key: 'sledge_wall_hole', label: 'Sledgehammer + Halligan Wall Bust (Mouse-Hole)', mode: 'structural_wall', db1m: 122, secPerTry: 5.5, bypassOutswing: true, spallRisk: 0.05, energyBaseJ: 820 }
};

export const BREACH_SWING_PRESETS = {
  inswing: { key: 'inswing', label: 'Inswing Door (Opens Inward — Rams Strike Latch)', ramMult: 1.0 },
  outswing: { key: 'outswing', label: 'Outswing Door (Seated Against Frame Stop!)', ramMult: 0.22 },
  none_wall: { key: 'none_wall', label: 'Fixed Wall / Gate / Partition (No Swing)', ramMult: 1.0 }
};

export const BREACH_SCENARIO_PRESETS = {
  solid_oak_door: {
    key: 'solid_oak_door',
    label: 'Heavy Solid Oak Exterior Door (Inswing + Deadbolt)',
    mode: 'mechanical',
    targetName: 'Solid Oak Exterior Door',
    obsKind: 'door',
    doorSwing: 'inswing',
    material: 'hardwood',
    thicknessMm: 48,
    lockState: 'deadbolt',
    method: 'battering_ram',
    chargeMassG: 180,
    notes: 'Dense 48 mm hardwood leaf with a Grade-1 deadbolt; 1–3 dynamic ram hits shear strike jamb screws.'
  },
  hollow_interior_door: {
    key: 'hollow_interior_door',
    label: 'Hollow-Core Interior Wood Door (Latch)',
    mode: 'mechanical',
    targetName: 'Hollow-Core Room Door',
    obsKind: 'door',
    doorSwing: 'inswing',
    material: 'softwood',
    thicknessMm: 35,
    lockState: 'latch',
    method: 'foot_kick',
    chargeMassG: 80,
    notes: 'Thin hollow-core frame yields to a solid combat kick or single ram strike.'
  },
  outswing_fire_door: {
    key: 'outswing_fire_door',
    label: 'Outswing Steel Commercial Fire Door in Metal Jamb',
    mode: 'mechanical',
    targetName: 'Outswing Steel Fire Door',
    obsKind: 'door',
    doorSwing: 'outswing',
    material: 'mild_steel',
    thicknessMm: 4.5,
    lockState: 'deadbolt',
    method: 'halligan_pry',
    chargeMassG: 260,
    notes: 'Metal rabbet stop blocks battering rams completely; wedge Halligan gap, hinge-pop with shotgun, or detonate linear charge.'
  },
  security_3pt_door: {
    key: 'security_3pt_door',
    label: 'Reinforced 3-Point Steel Security Door',
    mode: 'explosive',
    targetName: '3-Point Armored Security Door',
    obsKind: 'door',
    doorSwing: 'inswing',
    material: 'mild_steel',
    thicknessMm: 8.0,
    lockState: 'security_3pt',
    method: 'water_impulse_charge',
    chargeMassG: 420,
    notes: 'Top/mid/bottom steel locking bolts defeat small mechanical rams; water-tamped C4 strip blows frame cleanly.'
  },
  padlock_chain_gate: {
    key: 'padlock_chain_gate',
    label: 'Hardened Steel Padlock & Chain Gate',
    mode: 'mechanical',
    targetName: 'Chain & Case-Hardened Padlock',
    obsKind: 'door',
    doorSwing: 'none_wall',
    material: 'rha_steel',
    thicknessMm: 14,
    lockState: 'deadbolt',
    method: 'bolt_cutters',
    chargeMassG: 120,
    notes: '14 mm hardened steel shackle requires 36" bolt cutters, breaching slug, or small det-cord wrap.'
  },
  tempered_glass_front: {
    key: 'tempered_glass_front',
    label: 'Tempered / Laminated Storefront Glass Door',
    mode: 'mechanical',
    targetName: 'Laminated Storefront Door',
    obsKind: 'door',
    doorSwing: 'outswing',
    material: 'ballistic_glass',
    thicknessMm: 20,
    lockState: 'latch',
    method: 'halligan_pry',
    chargeMassG: 100,
    notes: 'Laminated interlayer holds shattered glass together until ripped open with Halligan fork/hook.'
  },
  drywall_stud_wall: {
    key: 'drywall_stud_wall',
    label: 'Interior Drywall & Timber Stud Partition (Mouse-Hole)',
    mode: 'structural_wall',
    targetName: 'Drywall Partition Wall',
    obsKind: 'wall',
    doorSwing: 'none_wall',
    material: 'drywall',
    thicknessMm: 100,
    lockState: 'none',
    method: 'sledge_wall_hole',
    chargeMassG: 200,
    notes: 'Bypass fortified hallway doors cleanly by sledgehammering or linear-charging a passable hole right through adjoining drywall.'
  },
  brick_cinder_wall: {
    key: 'brick_cinder_wall',
    label: 'Masonry Brick Exterior Wall (Linear Charge / Sledge)',
    mode: 'explosive',
    targetName: 'Masonry Brick Exterior Wall',
    obsKind: 'wall',
    doorSwing: 'none_wall',
    material: 'brick',
    thicknessMm: 115,
    lockState: 'none',
    method: 'det_cord_strip',
    chargeMassG: 900,
    notes: '115 mm masonry brick resists hand tools; strip/satchel C4 opens a crouch-passable mouse-hole.'
  }
};

export function createDefaultBreachingState() {
  const p = BREACH_SCENARIO_PRESETS.solid_oak_door;
  return {
    preset: p.key,
    mode: p.mode,
    targetName: p.targetName,
    notes: p.notes,
    linkedObstacleId: null,
    obsKind: p.obsKind,
    doorSwing: p.doorSwing,
    material: p.material,
    thicknessMm: p.thicknessMm,
    lockState: p.lockState,
    method: p.method,
    integrityPct: 100,
    elapsedSec: 0,
    attempts: 0,
    tightHallway: false,
    barricadeExtra: false,
    shotgunAngle45: true,
    chargeMassG: p.chargeMassG,
    waterTamped: false,
    stackCoverDistM: 4.5,
    stackBehindWall: true,
    operatorSkill: 5,
    strength: 5,
    agility: 5,
    carriedKg: 14,
    oneArmImpaired: false,
    fatiguePct: 0,
    d100Roll: null,
    lastRollOutcome: null
  };
}

export function normalizeBreachingState(raw) {
  const def = createDefaultBreachingState();
  if (!raw || typeof raw !== 'object') return def;
  const validSwings = ['inswing', 'outswing', 'none_wall'];
  return {
    preset: raw.preset === 'custom' || BREACH_SCENARIO_PRESETS[raw.preset] ? raw.preset : def.preset,
    mode: BREACH_ACTIVITY_MODES[raw.mode] ? raw.mode : def.mode,
    targetName: String(raw.targetName || def.targetName).trim() || def.targetName,
    notes: String(raw.notes || ''),
    linkedObstacleId: raw.linkedObstacleId ? String(raw.linkedObstacleId) : null,
    obsKind: raw.obsKind === 'wall' ? 'wall' : 'door',
    doorSwing: validSwings.includes(raw.doorSwing) ? raw.doorSwing : def.doorSwing,
    material: raw.material && COVER_MATERIALS[raw.material] ? raw.material : def.material,
    thicknessMm: clamp(Number.isFinite(Number(raw.thicknessMm)) ? Number(raw.thicknessMm) : def.thicknessMm, 1, 1500),
    lockState: OBS_LOCK_PRESETS[raw.lockState] ? raw.lockState : def.lockState,
    method: BREACH_METHOD_PRESETS[raw.method] ? raw.method : def.method,
    integrityPct: clamp(Number.isFinite(Number(raw.integrityPct)) ? Number(raw.integrityPct) : 100, 0, 100),
    elapsedSec: Math.max(0, Number.isFinite(Number(raw.elapsedSec)) ? Number(raw.elapsedSec) : 0),
    attempts: Math.max(0, Math.round(Number(raw.attempts) || 0)),
    tightHallway: Boolean(raw.tightHallway),
    barricadeExtra: Boolean(raw.barricadeExtra),
    shotgunAngle45: raw.shotgunAngle45 !== false,
    chargeMassG: clamp(Number.isFinite(Number(raw.chargeMassG)) ? Number(raw.chargeMassG) : def.chargeMassG, 25, 15000),
    waterTamped: Boolean(raw.waterTamped),
    stackCoverDistM: clamp(Number.isFinite(Number(raw.stackCoverDistM)) ? Number(raw.stackCoverDistM) : 4.5, 0.5, 50),
    stackBehindWall: raw.stackBehindWall !== false,
    operatorSkill: clamp(Number.isFinite(Number(raw.operatorSkill)) ? Number(raw.operatorSkill) : 5, 1, 10),
    strength: clamp(Number.isFinite(Number(raw.strength)) ? Number(raw.strength) : 5, 1, 10),
    agility: clamp(Number.isFinite(Number(raw.agility)) ? Number(raw.agility) : 5, 1, 10),
    carriedKg: clamp(Number.isFinite(Number(raw.carriedKg)) ? Number(raw.carriedKg) : 14, 0, 150),
    oneArmImpaired: Boolean(raw.oneArmImpaired),
    fatiguePct: clamp(Number.isFinite(Number(raw.fatiguePct)) ? Number(raw.fatiguePct) : 0, 0, 100),
    d100Roll: Number.isFinite(Number(raw.d100Roll)) && Number(raw.d100Roll) >= 1 && Number(raw.d100Roll) <= 100
      ? Math.round(Number(raw.d100Roll))
      : null,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Compute structural resistance threshold (effective Joules) for door lock/frame or wall section.
 */
export function computeBarrierStrengthJ(state) {
  const s = normalizeBreachingState(state);
  const mat = COVER_MATERIALS[s.material] || COVER_MATERIALS.hardwood;
  const ry = Math.max(12, mat.ryieldMpa || 100);
  const lockSpec = OBS_LOCK_PRESETS[s.lockState] || OBS_LOCK_PRESETS.deadbolt;
  const barMult = s.barricadeExtra ? 1.75 : 1.0;

  if (s.obsKind === 'door') {
    const raw = (450 + Math.sqrt(ry) * Math.pow(s.thicknessMm, 0.92) * 18) * lockSpec.hpMult * barMult;
    return Math.round(clamp(raw, 280, 52000));
  }
  const rawWall = (950 + ry * Math.pow(s.thicknessMm, 1.05) * 1.15) * barMult;
  return Math.round(clamp(rawWall, 650, 280000));
}

/**
 * Build an explosive device spec for linear charges when detonating on the Tactical Map.
 */
export function buildBreachChargeExplosiveSpec(state) {
  const s = normalizeBreachingState(state);
  const meth = BREACH_METHOD_PRESETS[s.method] || BREACH_METHOD_PRESETS.det_cord_strip;
  return {
    id: 'exp_breach_charge',
    name: `${meth.key === 'water_impulse_charge' ? 'Water-Tamped ' : ''}Breach Charge (${s.chargeMassG} g C4)`,
    category: 'frag',
    fillerMassG: s.chargeMassG,
    caseMassG: s.obsKind === 'door' ? 180 : 320, // door/wall spall debris
    totalMassG: Math.max(100, s.chargeMassG + 200),
    tntEquiv: 1.34,
    gurneyConstMs: 2650,
    fragCount: 45,
    fragMassGrains: 12,
    fuseSec: 0,
    restitution: 0.05
  };
}

/**
 * Build back-spall or breaching-charge stack trauma spec for Medical.
 */
export function buildBreachTraumaSpec(state, environment = null) {
  const s = normalizeBreachingState(state);
  const meth = BREACH_METHOD_PRESETS[s.method] || BREACH_METHOD_PRESETS.shotgun_frangible;
  if (meth.mode === 'explosive') {
    const exp = buildBreachChargeExplosiveSpec(s);
    const rawKpa = computeBlastOverpressureKpa(exp, { xM: 0, yM: 0, zM: 1.0 }, s.stackCoverDistM, environment);
    const shieldFac = s.stackBehindWall ? 0.32 : 1.0;
    const effKpa = round1(rawKpa * shieldFac);
    const concAdd = Math.round(clamp(effKpa * 0.65, 8, 90));
    return {
      label: `Breach Stack Blast Overpressure (${effKpa} kPa)`,
      hitZone: 'Head / Ears & Thorax (Blast)',
      bleedExtremityMlSec: effKpa >= 95 ? 4.5 : 0,
      bleedPackableMlSec: 0,
      bleedInternalMlSec: effKpa >= 120 ? 3.5 : 0,
      totalBleedMlSec: effKpa >= 95 ? 4.5 : 0,
      pneumoAdd: effKpa >= 110 ? 0.28 : 0,
      cardiacAdd: 0,
      paralyzed: false,
      legsDisabled: false,
      armsDisabled: false,
      lethalCns: false,
      incapPct: Math.round(clamp(effKpa >= 45 ? 14 + (effKpa - 45) * 0.5 : 5, 4, 92)),
      unconsciousPct: Math.round(clamp(effKpa >= 60 ? 8 + (effKpa - 60) * 0.45 : 1, 1, 80)),
      concussionAdd: concAdd,
      painAdd: Math.round(clamp(16 + effKpa * 0.35, 10, 75)),
      fracture: false,
      incapCategory: 'concussion',
      criticalTimeSec: null,
      criticalTimeLabel: 'Monitor',
      stabilizationNote: 'Tympanic/blast check behind stack corner',
      healingLabel: '1–3 weeks',
      survivalRates: { untreatedPct: 97, firstAidPct: 99, aidStationPct: 99, hospitalPct: 100 },
      flags: [`${effKpa} kPa Stack Pressure`, effKpa >= 35 ? 'Tympanic Ringing' : 'Mild Shockwave']
    };
  }
  return {
    label: `Breach Back-Spall / Ricochet (${s.targetName})`,
    hitZone: 'Face / Forearms (Ricochet Spall)',
    bleedExtremityMlSec: 3.2,
    bleedPackableMlSec: 0,
    bleedInternalMlSec: 0,
    totalBleedMlSec: 3.2,
    pneumoAdd: 0,
    cardiacAdd: 0,
    paralyzed: false,
    legsDisabled: false,
    armsDisabled: false,
    lethalCns: false,
    incapPct: 26,
    unconsciousPct: 4,
    concussionAdd: 8,
    painAdd: 24,
    fracture: false,
    incapCategory: 'pain',
    criticalTimeSec: 420,
    criticalTimeLabel: '7 min',
    stabilizationNote: 'Remove metal/wood splinters & pressure bandage',
    healingLabel: '1–2 weeks',
    survivalRates: { untreatedPct: 94, firstAidPct: 99, aidStationPct: 99, hospitalPct: 100 },
    flags: ['Lock/Steel Ricochet Spall']
  };
}

/**
 * Evaluate single-attempt breach integrity loss %, outswing/tool gates, blast MSD, and odds.
 */
export function evaluateBreachingScenario(rawState, environment = null) {
  const s = normalizeBreachingState(rawState);
  const meth = BREACH_METHOD_PRESETS[s.method] || BREACH_METHOD_PRESETS.battering_ram;
  const mat = COVER_MATERIALS[s.material] || COVER_MATERIALS.hardwood;
  const swing = BREACH_SWING_PRESETS[s.doorSwing] || BREACH_SWING_PRESETS.inswing;
  const barrierStrengthJ = computeBarrierStrengthJ(s);

  const fatFactor = 1 - (s.fatiguePct / 100) * 0.28;
  const armFactor = s.oneArmImpaired ? 0.52 : 1.0;
  const hallMult = s.tightHallway ? 0.72 : 1.0;
  const encPenalty = s.carriedKg > 25 ? clamp(1 - (s.carriedKg - 25) * 0.012, 0.55, 1.0) : 1.0;

  let strikeEnergyJ = 0;
  let integrityDmgPerHitPct = 0;
  let estHitsToBreach = 1;
  let compatBlocked = false;
  let compatReason = '';
  let stackKpa = 0;
  let safeMsdM = 0;
  let successPct = 78;

  if (meth.mode === 'explosive') {
    const exp = buildBreachChargeExplosiveSpec(s);
    const tampMult = (meth.tampBoost || 1.0) * (s.waterTamped ? 1.55 : 1.0);
    // Contact impulse effectiveness on 0.15m contact vs barrier toughness
    const effChargeEnergyJ = s.chargeMassG * 42 * tampMult * exp.tntEquiv;
    strikeEnergyJ = Math.round(effChargeEnergyJ);
    integrityDmgPerHitPct = round1(clamp((effChargeEnergyJ / Math.max(400, barrierStrengthJ)) * 100, 18, 220));
    estHitsToBreach = Math.max(1, Math.ceil(s.integrityPct / Math.max(10, integrityDmgPerHitPct)));

    const rawStackKpa = computeBlastOverpressureKpa(exp, { xM: 0, yM: 0, zM: 1.0 }, s.stackCoverDistM, environment);
    stackKpa = round1(rawStackKpa * (s.stackBehindWall ? 0.32 : 1.0));
    safeMsdM = round1(Math.max(2.5, Math.cbrt((s.chargeMassG * 0.001) * exp.tntEquiv) * (s.stackBehindWall ? 4.2 : 8.5)));

    if (stackKpa >= 35) {
      compatReason = `STACK BLAST HAZARD: ${stackKpa} kPa exceeds 35 kPa safe threshold at ${s.stackCoverDistM} m! Step back >= ${safeMsdM} m or place hard cover.`;
    }
    const diff = 2.8 + (s.barricadeExtra ? 1.0 : 0) + (s.oneArmImpaired ? 2.2 : 0);
    successPct = Math.round(clamp(82 + ((s.operatorSkill * 0.6 + s.agility * 0.4) - diff) * 7.5, 15, 99));
  } else if (meth.mode === 'ballistic') {
    const angleBonus = s.shotgunAngle45 ? 1.0 : 0.62;
    strikeEnergyJ = Math.round(meth.energyBaseJ * angleBonus);
    const steelHard = s.material === 'rha_steel' || s.material === 'concrete';
    if (steelHard && s.obsKind === 'wall') {
      compatReason = 'Small arms / shotgun slugs cannot quickly mouse-hole heavy steel or reinforced concrete; use C4 linear charge.';
    } else if (!s.shotgunAngle45 && !meth.frangible) {
      compatReason = 'WARNING: Perpendicular 90° FMJ/buckshot on metal locks creates high back-spall/ricochet hazard (~48%)!';
    }
    integrityDmgPerHitPct = round1(clamp((strikeEnergyJ / Math.max(400, barrierStrengthJ * 0.55)) * 100, 8, 120));
    estHitsToBreach = Math.max(1, Math.ceil(s.integrityPct / Math.max(6, integrityDmgPerHitPct)));

    const diff = 2.6 + (s.shotgunAngle45 ? -0.4 : 1.5) + (steelHard ? 3.5 : 0) + (s.oneArmImpaired ? 2.4 : 0);
    successPct = Math.round(clamp(78 + ((s.operatorSkill * 0.65 + s.agility * 0.35) - diff) * 8.0, 8, 98));
  } else {
    // Mechanical or structural wall hand tools
    const isOutswingRamBlocked = s.obsKind === 'door' && s.doorSwing === 'outswing' && !meth.bypassOutswing;
    if (isOutswingRamBlocked) {
      compatReason = 'OUTSWING DOORSTOP BLOCKS RAM: Door seats against frame rabbet. Switch to Halligan Pry, 12ga Slug (hinges), or Explosive Charge!';
    }
    if (s.obsKind === 'wall' && meth.key === 'battering_ram' && ['concrete', 'brick', 'rha_steel', 'mild_steel'].includes(s.material)) {
      compatReason = 'Hand rams bounce off solid masonry/steel walls; use Sledgehammer (brick/drywall) or Linear Explosive Charge.';
    }
    const strScale = 0.52 + s.strength * 0.14;
    const ramOutMult = s.obsKind === 'door' && !meth.bypassOutswing ? swing.ramMult : 1.0;
    strikeEnergyJ = Math.round(meth.energyBaseJ * strScale * fatFactor * armFactor * hallMult * encPenalty * ramOutMult);
    integrityDmgPerHitPct = round1(clamp((strikeEnergyJ / Math.max(300, barrierStrengthJ * (meth.bypassOutswing ? 0.45 : 0.72))) * 100, 2, 115));
    estHitsToBreach = Math.max(1, Math.ceil(s.integrityPct / Math.max(2, integrityDmgPerHitPct)));

    const diff = 2.8 + (isOutswingRamBlocked ? 6.2 : 0) + (s.tightHallway ? 1.2 : 0) + (s.barricadeExtra ? 1.8 : 0) + (s.oneArmImpaired ? 2.8 : 0);
    const mechStat = s.strength * 0.48 + s.operatorSkill * 0.34 + s.agility * 0.18;
    successPct = isOutswingRamBlocked
      ? Math.round(clamp(12 + s.strength * 1.5, 4, 24))
      : Math.round(clamp(72 + (mechStat - diff) * 8.0, 6, 98));
  }

  let verdict = 'Clean Breach';
  let verdictTone = 'good';
  if (s.obsKind === 'door' && s.doorSwing === 'outswing' && !meth.bypassOutswing) {
    verdict = 'Blocked by Outswing Frame!';
    verdictTone = 'bad';
  } else if (stackKpa >= 35) {
    verdict = `Stack Blast Hazard (${stackKpa} kPa)`;
    verdictTone = 'bad';
  } else if (integrityDmgPerHitPct < 22 || successPct < 45) {
    verdict = `Heavy Resistance (~${estHitsToBreach} hits)`;
    verdictTone = 'warn';
  } else if (integrityDmgPerHitPct >= 85 && successPct >= 75) {
    verdict = '1-Shot / 1-Hit Breach';
    verdictTone = 'good';
  }

  return {
    state: s,
    meth,
    mat,
    swing,
    barrierStrengthJ,
    strikeEnergyJ,
    integrityDmgPerHitPct,
    estHitsToBreach,
    expectedStepSec: meth.secPerTry,
    noiseDb1m: meth.db1m,
    stackKpa,
    safeMsdM,
    successPct,
    compatBlocked,
    compatReason,
    verdict,
    verdictTone,
    spallRiskPct: Math.round((meth.spallRisk || 0) * (s.shotgunAngle45 ? 0.35 : 1.0) * 100),
    traumaPreview: buildBreachTraumaSpec(s, environment)
  };
}

/**
 * Resolve one breach hit/shot/detonation roll & update cumulative barrier integrity.
 */
export function applyBreachingRoll(rawState, explicitRoll = null, environment = null, rng = Math.random) {
  const prev = normalizeBreachingState(rawState);
  const ev = evaluateBreachingScenario(prev, environment);
  const hasCustom = Number.isFinite(explicitRoll) && explicitRoll >= 1 && explicitRoll <= 100;
  const roll = hasCustom ? Math.round(explicitRoll) : (Math.floor(rng() * 100) + 1);

  const next = Object.assign({}, prev);
  next.attempts = prev.attempts + 1;
  next.elapsedSec = round1(prev.elapsedSec + ev.expectedStepSec);
  next.d100Roll = roll;

  let outcome = 'partial';
  let dmgAppliedPct = 0;
  let spallHit = false;
  let summary = '';

  if (roll <= Math.max(5, Math.round(ev.successPct * 0.40))) {
    dmgAppliedPct = round1(Math.max(ev.integrityDmgPerHitPct * 1.4, Math.min(100, prev.integrityPct)));
    next.integrityPct = Math.max(0, round1(prev.integrityPct - dmgAppliedPct));
    outcome = next.integrityPct <= 0 ? 'breached' : 'heavy_damage';
    summary = next.integrityPct <= 0
      ? `d100=${roll} → DECISIVE BREACH (${ev.expectedStepSec}s, ${ev.noiseDb1m} dB)! ${prev.obsKind === 'door' ? 'Door blown open cleanly.' : 'Passable wall opening punched.'}`
      : `d100=${roll} → Heavy structural hit (-${dmgAppliedPct}% → ${next.integrityPct}% Integrity left).`;
  } else if (roll <= ev.successPct) {
    dmgAppliedPct = ev.integrityDmgPerHitPct;
    next.integrityPct = Math.max(0, round1(prev.integrityPct - dmgAppliedPct));
    outcome = next.integrityPct <= 0 ? 'breached' : 'damaged';
    summary = next.integrityPct <= 0
      ? `d100=${roll} (<= ${ev.successPct}%) → BREACHED! (${prev.targetName} compromised, ${ev.noiseDb1m} dB).`
      : `d100=${roll} (<= ${ev.successPct}%) → Hardware/frame cracked (-${dmgAppliedPct}% → ${next.integrityPct}% left).`;
  } else {
    dmgAppliedPct = round1(ev.integrityDmgPerHitPct * 0.25);
    next.integrityPct = Math.max(0, round1(prev.integrityPct - dmgAppliedPct));
    spallHit = (ev.spallRiskPct > 0 && roll >= 90) || ev.stackKpa >= 45;
    outcome = spallHit ? 'spall_mishap' : 'deflected';
    summary = spallHit
      ? `d100=${roll} (> ${ev.successPct}%) → BREACH DEFLECTED + ${ev.meth.mode === 'explosive' ? 'STACK OVERPRESSURE' : 'RICOCHET SPALL'}! Apply Trauma → Medical!`
      : `d100=${roll} (> ${ev.successPct}%) → Glancing blow / frame held (${next.integrityPct}% Integrity left).`;
  }

  next.lastRollOutcome = {
    roll,
    outcome,
    breachedNow: next.integrityPct <= 0,
    dmgAppliedPct,
    spallHit,
    noiseDb1m: ev.noiseDb1m,
    summary
  };

  return {
    nextState: normalizeBreachingState(next),
    evaluation: evaluateBreachingScenario(next, environment)
  };
}
