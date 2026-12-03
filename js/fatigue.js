import { getSpeciesSpec } from './species.js';

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const FATIGUE_PRESETS = {
  rested: {
    key: 'rested',
    label: 'Rested / Calm',
    aerobicFatiguePct: 0,
    anaerobicReservePct: 100,
    oxygenDebtPct: 0,
    adrenalinePct: 0,
    adrenalineCrashPct: 0,
    intensityTag: 'Rested'
  },
  march: {
    key: 'march',
    label: 'Route-Marched (Moderate Aerobic)',
    aerobicFatiguePct: 35,
    anaerobicReservePct: 88,
    oxygenDebtPct: 6,
    adrenalinePct: 10,
    adrenalineCrashPct: 0,
    intensityTag: 'Fatigued'
  },
  winded: {
    key: 'winded',
    label: 'Winded / Heavy Exertion',
    aerobicFatiguePct: 52,
    anaerobicReservePct: 22,
    oxygenDebtPct: 48,
    adrenalinePct: 48,
    adrenalineCrashPct: 0,
    intensityTag: 'Winded'
  },
  gassed: {
    key: 'gassed',
    label: 'Gassed / Exhausted',
    aerobicFatiguePct: 78,
    anaerobicReservePct: 6,
    oxygenDebtPct: 68,
    adrenalinePct: 24,
    adrenalineCrashPct: 22,
    intensityTag: 'Gassed'
  },
  surge: {
    key: 'surge',
    label: 'Combat Adrenaline Surge',
    aerobicFatiguePct: 14,
    anaerobicReservePct: 92,
    oxygenDebtPct: 12,
    adrenalinePct: 78,
    adrenalineCrashPct: 0,
    intensityTag: 'Adrenaline Surge'
  }
};

export function createDefaultFatigueState() {
  return {
    aerobicFatiguePct: 0,
    anaerobicReservePct: 100,
    oxygenDebtPct: 0,
    adrenalinePct: 0,
    adrenalineCrashPct: 0,
    intensityTag: 'Rested'
  };
}

export function normalizeFatigueState(raw) {
  const def = createDefaultFatigueState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    aerobicFatiguePct: Number.isFinite(raw.aerobicFatiguePct) ? clamp(Math.round(raw.aerobicFatiguePct * 100) / 100, 0, 100) : 0,
    anaerobicReservePct: Number.isFinite(raw.anaerobicReservePct) ? clamp(Math.round(raw.anaerobicReservePct * 100) / 100, 0, 100) : 100,
    oxygenDebtPct: Number.isFinite(raw.oxygenDebtPct) ? clamp(Math.round(raw.oxygenDebtPct * 100) / 100, 0, 100) : 0,
    adrenalinePct: Number.isFinite(raw.adrenalinePct) ? clamp(Math.round(raw.adrenalinePct * 100) / 100, 0, 100) : 0,
    adrenalineCrashPct: Number.isFinite(raw.adrenalineCrashPct) ? clamp(Math.round(raw.adrenalineCrashPct * 100) / 100, 0, 100) : 0,
    intensityTag: String(raw.intensityTag || 'Rested')
  };
}

export function applyFatiguePresetToState(targetMed, presetKey) {
  const preset = FATIGUE_PRESETS[presetKey] || FATIGUE_PRESETS.rested;
  if (!targetMed || typeof targetMed !== 'object') return normalizeFatigueState(preset);
  targetMed.fatigue = normalizeFatigueState(preset);
  return targetMed.fatigue;
}

export function setFatigueValuesOnState(targetMed, patch = {}) {
  if (!targetMed || typeof targetMed !== 'object') return createDefaultFatigueState();
  const cur = normalizeFatigueState(targetMed.fatigue);
  const next = Object.assign({}, cur, patch);
  targetMed.fatigue = normalizeFatigueState(next);
  return targetMed.fatigue;
}

export function triggerAdrenalineOnState(targetMed, addPct = 35, capPct = 100) {
  if (!targetMed || typeof targetMed !== 'object' || addPct <= 0) return;
  const f = normalizeFatigueState(targetMed.fatigue);
  const headRoom = Math.max(0, capPct - f.adrenalinePct) / 100;
  const gain = addPct * (0.45 + 0.55 * headRoom);
  f.adrenalinePct = clamp(Math.round((f.adrenalinePct + gain) * 10) / 10, 0, capPct);
  if (gain >= 8 && f.adrenalineCrashPct > 0) {
    f.adrenalineCrashPct = Math.max(0, Math.round((f.adrenalineCrashPct - gain * 0.65) * 10) / 10);
  }
  f.intensityTag = f.adrenalinePct >= 65 ? 'Adrenaline Surge' : f.adrenalinePct >= 25 ? 'Combat Alert' : f.intensityTag;
  targetMed.fatigue = f;
}

/**
 * Apply a discrete anaerobic + aerobic exertion impulse from an instant strike,
 * bow draw, crossbow span, throw, defense, or posture rise.
 */
export function computeExertionImpulseCost(combatant, spec = {}, encumbrance = null) {
  const spSpec = getSpeciesSpec(combatant);
  const end = clamp(Number.isFinite(combatant?.endurance) ? combatant.endurance : (spSpec.defaultEndurance ?? 5), 1, 10);
  const endScale = 0.72 + end * 0.056;
  const str = clamp(Number.isFinite(combatant?.strength) ? combatant.strength : (spSpec.defaultStrength ?? 5), 1, 10);
  const loadRatio = Number.isFinite(encumbrance?.loadRatio) ? encumbrance.loadRatio : 0.3;
  const loadMult = 1 + Math.max(0, loadRatio - 0.35) * 0.55;

  let anaerobicCost = 0;
  let aerobicCost = 0;
  let adrGain = 0;

  const kind = spec.kind || 'melee_strike';
  if (kind === 'melee_strike') {
    const wpnMass = Math.max(0.1, Number(spec.weaponMassKg) || 0.5);
    const gripMult = spec.grip === '2h' ? 1.28 : 1.0;
    const tel = clamp(Number.isFinite(spec.telegraph) ? spec.telegraph : 0.35, 0, 1);
    const base = (3.8 + wpnMass * 1.45) * gripMult * (0.75 + 0.55 * tel);
    anaerobicCost = (base * loadMult) / endScale;
    aerobicCost = anaerobicCost * 0.24;
    adrGain = 8;
  } else if (kind === 'melee_defend') {
    const mode = spec.defenseMode || 'parry';
    const base = mode === 'dodge' ? 4.8 : mode === 'shield' ? 3.2 : 2.2;
    anaerobicCost = (base * loadMult) / endScale;
    aerobicCost = anaerobicCost * 0.22;
    adrGain = 10;
  } else if (kind === 'bow_draw') {
    const drawLbs = Math.max(15, Number(spec.drawWeightLbs) || 65);
    const comfortLbs = 28 + str * 14;
    const ratio = drawLbs / comfortLbs;
    anaerobicCost = clamp(2.2 * Math.pow(ratio, 1.35) / endScale, 1.2, 16.0);
    aerobicCost = anaerobicCost * 0.28;
    adrGain = 2;
  } else if (kind === 'crossbow_span') {
    const drawLbs = Math.max(40, Number(spec.drawWeightLbs) || 185);
    const factor = drawLbs / (85 + str * 28);
    anaerobicCost = clamp(5.5 * Math.pow(factor, 1.15) / endScale, 2.5, 22.0);
    aerobicCost = anaerobicCost * 0.36;
  } else if (kind === 'throw') {
    const massG = Math.max(80, Number(spec.massG) || 400);
    anaerobicCost = clamp(((2.4 + massG / 450) * loadMult) / endScale, 1.5, 8.0);
    aerobicCost = anaerobicCost * 0.20;
    adrGain = 5;
  } else if (kind === 'gl_fire') {
    const imp = Math.max(5, Number(spec.impulseNs) || 20);
    anaerobicCost = clamp(((1.2 + imp / 16) * loadMult) / endScale, 0.8, 6.0);
    aerobicCost = anaerobicCost * 0.22;
    adrGain = 6;
  } else if (kind === 'posture_change') {
    const fromP = spec.fromPosture || 'Standing';
    const toP = spec.toPosture || 'Standing';
    const rank = { Prone: 0, Crouched: 1, Standing: 2, Reared: 3 };
    const deltaUp = Math.max(0, (rank[toP] ?? 2) - (rank[fromP] ?? 2));
    if (deltaUp > 0) {
      anaerobicCost = clamp(((1.8 * deltaUp) * loadMult) / endScale, 1.0, 9.0);
      aerobicCost = anaerobicCost * 0.25;
    } else {
      anaerobicCost = 0.4;
      aerobicCost = 0.1;
    }
  }

  return { anaerobicCost, aerobicCost, adrGain };
}

export function applyExertionToMedicalState(combatant, targetMed, spec = {}, encumbrance = null) {
  if (!targetMed || typeof targetMed !== 'object' || targetMed.consciousness === 'dead') return;
  const f = normalizeFatigueState(targetMed.fatigue);
  const { anaerobicCost, aerobicCost, adrGain } = computeExertionImpulseCost(combatant, spec, encumbrance);
  const prevAna = f.anaerobicReservePct;
  f.anaerobicReservePct = clamp(f.anaerobicReservePct - anaerobicCost, 0, 100);
  const actualBurn = Math.max(0, prevAna - f.anaerobicReservePct);
  const shortfall = Math.max(0, anaerobicCost - actualBurn);
  f.oxygenDebtPct = clamp(f.oxygenDebtPct + actualBurn * 0.72 + shortfall * 0.85, 0, 100);
  f.aerobicFatiguePct = clamp(f.aerobicFatiguePct + aerobicCost + shortfall * 0.45, 0, 100);
  targetMed.fatigue = f;
  if (adrGain > 0) {
    triggerAdrenalineOnState(targetMed, adrGain, 88);
  }
}

/**
 * Step anaerobic reserve, aerobic fatigue, O2 debt, and adrenaline continuously
 * over `dtSec` based on locomotion, terrain, carry weight, O2 supply, and actions.
 */
export function stepFatigueAndAdrenaline({
  combatant,
  med,
  dtSec,
  spSpec,
  encumbrance = null,
  spO2Pct = 98,
  lossFrac = 0,
  activityCtx = null
}) {
  const f = normalizeFatigueState(med.fatigue);
  if (!combatant || dtSec <= 0 || med.consciousness === 'dead') {
    med.fatigue = f;
    return f;
  }

  const end = clamp(Number.isFinite(combatant.endurance) ? combatant.endurance : (spSpec?.defaultEndurance ?? 5), 1, 10);
  const str = clamp(Number.isFinite(combatant.strength) ? combatant.strength : (spSpec?.defaultStrength ?? 5), 1, 10);
  const endScale = 0.72 + end * 0.056;
  const o2Supply = clamp((spO2Pct / 98) * (1 - lossFrac * 0.85), 0.25, 1.06);
  const loadRatio = Number.isFinite(encumbrance?.loadRatio) ? encumbrance.loadRatio : 0.3;
  const loadStress = 1 + Math.max(0, loadRatio - 0.35) * 0.85;

  const isConscious = med.consciousness === 'conscious';
  const moving = Boolean(isConscious && activityCtx?.moving);
  const movePace = moving ? (activityCtx.movePace || 'tactical') : 'none';
  const terrainMoveMult = moving && Number.isFinite(activityCtx?.terrainMoveMult) ? activityCtx.terrainMoveMult : 1.0;
  const terrainStrain = moving ? clamp(1.0 / Math.max(0.35, terrainMoveMult), 0.88, 2.35) : 1.0;

  let demand = 0.03;
  let tag = 'Rested';
  const posture = combatant.posture || 'Standing';

  if (!isConscious) {
    demand = 0.0;
    tag = med.consciousness === 'stunned' ? 'Shocked' : 'Unconscious';
  } else if (moving) {
    if (movePace === 'sprint') {
      demand = 1.62 * loadStress * terrainStrain;
      tag = terrainMoveMult < 0.7 ? 'Sprint (Heavy Ground)' : 'Sprint';
    } else if (movePace === 'walk') {
      demand = 0.18 * loadStress * terrainStrain;
      tag = 'Walking';
    } else {
      demand = 0.54 * loadStress * terrainStrain;
      tag = terrainMoveMult < 0.7 ? 'Jog (Heavy Ground)' : 'Tactical Jog';
    }
  } else {
    demand = posture === 'Prone' ? 0.0 : posture === 'Crouched' ? 0.02 : 0.04;
    tag = 'Resting';
  }

  // Action-specific exertion (bow draw hold, crossbow spanning, medical/drop&roll)
  const act = isConscious ? activityCtx?.currentAction : null;
  const wpn = activityCtx?.equippedWeapon || null;
  if (act && isConscious) {
    const lbl = String(act.label || '').toLowerCase();
    const isBow = wpn && wpn.weaponCategory === 'bow';
    const isXbow = wpn && wpn.weaponCategory === 'crossbow';
    if (isBow && (lbl.startsWith('aim') || lbl.includes('draw'))) {
      const comfortLbs = 28 + str * 14;
      const drawRatio = (wpn.drawWeightLbs || 70) / comfortLbs;
      demand += clamp(Math.pow(drawRatio, 1.25) * 0.92, 0.35, 1.85);
      tag = 'Holding Bow Draw';
    } else if (isXbow && (lbl.includes('span') || lbl.startsWith('reload'))) {
      const spanFactor = (wpn.drawWeightLbs || 185) / (85 + str * 28);
      demand += clamp(spanFactor * 0.78, 0.35, 1.55);
      tag = 'Spanning Crossbow';
    } else if (lbl.includes('drop & roll') || act.extinguishTargetId) {
      demand += 0.95;
      tag = 'Drop & Roll';
    } else if (lbl.includes('reload') || act.treatmentKey) {
      demand += 0.12;
    }
  }

  const aeroCeiling = 0.64 * endScale * o2Supply;
  const speciesSprintBias = spSpec?.key === 'feline' ? 1.25 : spSpec?.key === 'canine' || spSpec?.key === 'horse' ? 0.80 : 1.0;

  if (demand > aeroCeiling) {
    const overload = (demand - aeroCeiling) * speciesSprintBias;
    const adrMetabolicTax = 1 + (f.adrenalinePct / 100) * 0.18;
    const anaDrainRate = ((overload * 6.4) / endScale) * adrMetabolicTax;
    const prevAna = f.anaerobicReservePct;
    f.anaerobicReservePct = clamp(f.anaerobicReservePct - anaDrainRate * dtSec, 0, 100);
    const burned = Math.max(0, prevAna - f.anaerobicReservePct);
    const emptyPenalty = f.anaerobicReservePct < 10 ? anaDrainRate * 0.45 * dtSec : 0;
    f.oxygenDebtPct = clamp(f.oxygenDebtPct + burned * 0.72 + emptyPenalty * 0.6, 0, 100);
    const aeroBuild = ((demand * 0.24 + overload * 0.52) / (endScale * o2Supply)) * dtSec;
    f.aerobicFatiguePct = clamp(f.aerobicFatiguePct + aeroBuild + emptyPenalty * 0.35, 0, 100);
  } else {
    const margin = Math.max(0.05, aeroCeiling - demand) * o2Supply * endScale;
    const aerobicRecPenalty = 1 - (f.aerobicFatiguePct / 100) * 0.55;
    const anaRecRate = 4.6 * margin * aerobicRecPenalty;
    const debtClearRate = 3.2 * margin;
    const prevDebt = f.oxygenDebtPct;
    f.oxygenDebtPct = clamp(f.oxygenDebtPct - debtClearRate * dtSec, 0, 100);
    const clearedDebt = Math.max(0, prevDebt - f.oxygenDebtPct);
    f.anaerobicReservePct = clamp(f.anaerobicReservePct + anaRecRate * dtSec, 0, 100);
    // Clearing heavy O2 debt leaves slight lasting aerobic fatigue; true rest slowly clears aerobic fatigue
    const trueRestMult = !moving ? (posture === 'Prone' ? 1.35 : posture === 'Crouched' ? 1.15 : 1.0) : 0.25;
    const aeroRecRate = (0.34 * margin * trueRestMult) - clearedDebt * 0.04;
    f.aerobicFatiguePct = clamp(f.aerobicFatiguePct - Math.max(-0.5, aeroRecRate * dtSec), 0, 100);
  }

  // Adrenaline dynamics: active sprinting sustains mild fight/flight arousal, otherwise catecholamines decay
  const floorAdr = moving && movePace === 'sprint' && isConscious ? 24 : 0;
  const prevAdr = f.adrenalinePct;
  if (f.adrenalinePct > floorAdr) {
    const decayRate = 0.55 + f.adrenalinePct * 0.016;
    f.adrenalinePct = clamp(f.adrenalinePct - decayRate * dtSec, floorAdr, 100);
    const adrDrop = Math.max(0, prevAdr - f.adrenalinePct);
    if (prevAdr >= 40 && demand < 0.45) {
      f.adrenalineCrashPct = clamp(f.adrenalineCrashPct + adrDrop * 0.42, 0, 65);
    }
  } else if (f.adrenalinePct < floorAdr) {
    f.adrenalinePct = clamp(f.adrenalinePct + 6.5 * dtSec, 0, 100);
  }

  // Adrenaline crash fades gradually with rest
  if (f.adrenalineCrashPct > 0 && f.adrenalinePct < 45) {
    const crashClear = (moving ? 0.15 : 0.45) * o2Supply * dtSec;
    f.adrenalineCrashPct = Math.max(0, f.adrenalineCrashPct - crashClear);
  }

  if (f.anaerobicReservePct < 12) tag = 'Gassed';
  else if (f.adrenalinePct >= 65) tag = 'Adrenaline Surge';
  else if (f.adrenalineCrashPct >= 18) tag = 'Adrenaline Crash';
  else if (f.aerobicFatiguePct >= 65) tag = 'Exhausted';
  else if (f.anaerobicReservePct < 35) tag = 'Winded';
  else if (f.aerobicFatiguePct >= 30) tag = 'Fatigued';
  f.intensityTag = tag;

  med.fatigue = normalizeFatigueState(f);
  return med.fatigue;
}

/**
 * Compute continuous capability multipliers, heart rate drive, sprint gating, and human-readable
 * physiological drivers for `computeEffectiveCapabilities()`.
 */
export function computeFatigueCapabilities(combatant, med, spSpec = null, encumbrance = null) {
  const f = normalizeFatigueState(med?.fatigue);
  const aero = f.aerobicFatiguePct;
  const ana = f.anaerobicReservePct;
  const debt = f.oxygenDebtPct;
  const adr = f.adrenalinePct;
  const crash = f.adrenalineCrashPct;

  const aeroFrac = aero / 100;
  const anaFrac = ana / 100;
  const debtFrac = debt / 100;
  const crashFrac = crash / 100;

  // Sympathetic masking: moderate/high adrenaline temporarily overrides mild-moderate pain & aerobic lethargy
  const sympMask = clamp((adr - 15) / 65, 0, 0.72);
  const painMaskMult = clamp(1 - sympMask * 0.45, 0.55, 1.0);

  // HR boost from oxygen debt + fatigue + sympathetic arousal (feeds medical Tachycardia sway & skill curve)
  const hrAddBpm = Math.round(debt * 0.58 + (100 - ana) * 0.22 + aero * 0.20 + adr * 0.50);

  // Capabilities
  const isGassed = ana < 12 || aero >= 92;
  const canSprint = ana >= 10 && aero < 92;
  const sprintThrottled = !canSprint;

  const strMult = clamp(
    1 - Math.max(0, 0.40 - anaFrac) * 0.36 - aeroFrac * (0.28 * (1 - sympMask * 0.45)) - crashFrac * 0.16 + sympMask * 0.05,
    0.42,
    1.04
  );
  const agiMult = clamp(
    1 - Math.max(0, 0.40 - anaFrac) * 0.44 - aeroFrac * (0.30 * (1 - sympMask * 0.42)) - crashFrac * 0.18,
    0.35,
    1.0
  );
  const actionSpeedMult = clamp(
    1 - Math.max(0, 0.45 - anaFrac) * 0.42 - aeroFrac * (0.30 * (1 - sympMask * 0.45)) - crashFrac * 0.18,
    0.44,
    1.0
  );
  const moveSpeedMult = clamp(
    1 - Math.max(0, 0.35 - anaFrac) * 0.50 - aeroFrac * (0.34 * (1 - sympMask * 0.50)) - crashFrac * 0.20,
    0.38,
    1.05
  );

  // Breathlessness & tremor sway (additive on top of HR tachycardia curve)
  const swayMultAdd = Math.round(
    (debtFrac * 0.55 + Math.max(0, 35 - ana) * 0.008 + aeroFrac * 0.22 + Math.max(0, adr - 55) * 0.0065) * 100
  ) / 100;
  const recoilMult = clamp(1 - Math.max(0, 0.45 - anaFrac) * 0.28 - aeroFrac * 0.20 - Math.max(0, adr - 65) * 0.0025, 0.45, 1.0);
  const bowDrawForceMult = clamp(1 - Math.max(0, 45 - ana) * 0.006 - aeroFrac * 0.22 + sympMask * 0.04, 0.52, 1.04);

  // Reaction delay: alert adrenaline sharpens slightly (-0.05s), extreme panic >75% or heavy exhaustion slows (+0.04..+0.16s)
  const alertFocusBonus = adr >= 20 ? -clamp((Math.min(adr, 65) - 20) / 45, 0, 1) * 0.05 : 0;
  const panicTunnelAdd = adr > 72 ? ((adr - 72) / 28) * 0.12 : 0;
  const exhaustReactAdd = aeroFrac * 0.09 + (isGassed ? 0.06 : 0) + crashFrac * 0.06;
  const reactDelayAddSec = Math.round((alertFocusBonus + panicTunnelAdd + exhaustReactAdd) * 100) / 100;

  // Melee combat effectiveness impacts
  const meleeHitModPct = Math.round(-(Math.max(0, 35 - ana) * 0.35 + aero * 0.14 + Math.max(0, adr - 75) * 0.20 + crash * 0.16));
  const meleeDefModPct = Math.round(-(Math.max(0, 35 - ana) * 0.52 + aero * 0.18 + Math.max(0, adr - 75) * 0.24 + crash * 0.20));
  const meleePowerMult = clamp(1 - Math.max(0, 35 - ana) * 0.0055 - aeroFrac * (0.24 * (1 - sympMask * 0.4)) - crashFrac * 0.12 + sympMask * 0.04, 0.55, 1.04);
  const meleeRecovMult = clamp(1 + Math.max(0, 40 - ana) * 0.011 + aeroFrac * 0.35 + crashFrac * 0.20, 1.0, 1.85);

  const drivers = [];
  if (ana < 35) {
    const anaParts = [];
    if (isGassed) anaParts.push('Sprint Throttled');
    anaParts.push(`${Math.round(moveSpeedMult * 100)}% Move`, `${Math.round(actionSpeedMult * 100)}% Spd`);
    if (meleeDefModPct < 0) anaParts.push(`${meleeDefModPct}% Melee Def`);
    drivers.push({
      label: isGassed ? 'Anaerobic Depleted (Gassed)' : 'Anaerobic Low (Winded)',
      valueText: `${Math.round(ana)}% Burst`,
      detail: anaParts.join(', ')
    });
  }
  if (aero >= 20) {
    drivers.push({
      label: aero >= 65 ? 'Aerobic Exhaustion' : 'Aerobic Fatigue',
      valueText: `${Math.round(aero)}%`,
      detail: `-${Math.round((1 - strMult) * 100)}% Str, -${Math.round((1 - moveSpeedMult) * 100)}% Move`
    });
  }
  if (adr >= 25) {
    const adrDetail = [];
    if (sympMask > 0.1) adrDetail.push(`Masks ${Math.round(sympMask * 45)}% Pain`);
    if (hrAddBpm >= 15) adrDetail.push(`+${Math.round(adr * 0.5)} HR`);
    if (adr >= 70) adrDetail.push('Fine-Motor / Tunnel Penalty');
    drivers.push({
      label: adr >= 70 ? 'Adrenaline Surge (Over-Arousal)' : 'Adrenaline Arousal',
      valueText: `${Math.round(adr)}%`,
      detail: adrDetail.join(', ')
    });
  }
  if (crash >= 12) {
    drivers.push({
      label: 'Adrenaline Crash',
      valueText: `${Math.round(crash)}%`,
      detail: `Rebound sluggishness (-${Math.round(crash * 0.2)}% Move/Spd)`
    });
  }

  return {
    fatigue: f,
    isGassed,
    canSprint,
    sprintThrottled,
    sympMask,
    painMaskMult,
    hrAddBpm,
    strMult,
    agiMult,
    actionSpeedMult,
    moveSpeedMult,
    swayMultAdd,
    recoilMult,
    bowDrawForceMult,
    reactDelayAddSec,
    meleeHitModPct,
    meleeDefModPct,
    meleePowerMult,
    meleeRecovMult,
    drivers
  };
}
