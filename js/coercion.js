/**
 * Standalone Intimidation, Coercion & Tactical Surrender Solver (zero DOM).
 * Evaluates perceived weapon lethality, numeric disparity, escape-route "Golden Bridge",
 * compliance cost vs. fight-to-the-death escalation risk, and target wounds/morale.
 */

import { COERCION_PRESENCE_PRESETS } from './appearance.js';
export { COERCION_PRESENCE_PRESETS };

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const COERCION_POSTURES = {
  empty_bluff_weapon: {
    key: 'empty_bluff_weapon',
    label: 'Hidden / Unseen Weapon or Bluff ("Hands Up!")',
    credMod: -16,
    lungeOnly: false
  },
  unarmed_imposing: {
    key: 'unarmed_imposing',
    label: 'Unarmed Physical Size / Crowd Menace',
    credMod: -4,
    lungeOnly: true
  },
  bladed_brandish: {
    key: 'bladed_brandish',
    label: 'Drawn Knife / Hatchet / Blunt Club',
    credMod: 10,
    lungeOnly: true
  },
  aimed_firearm: {
    key: 'aimed_firearm',
    label: 'Aimed Rifle / Handgun Trained on Target',
    credMod: 26,
    lungeOnly: false
  },
  overwhelming_crossfire: {
    key: 'overwhelming_crossfire',
    label: 'Heavy Crossfire / Shotgun / Crew-Served Suppressive Aim',
    credMod: 38,
    lungeOnly: false
  }
};

export const COERCION_MORALE_TIERS = {
  panicked_green: { key: 'panicked_green', label: 'Shaken Civilian / Novice / Low Morale', resMod: -22 },
  steady_regular: { key: 'steady_regular', label: 'Steady Guard / Regular Trooper', resMod: 0 },
  veteran_hard: { key: 'veteran_hard', label: 'Hardened Combat Veteran / Enforcer', resMod: 16 },
  fanatic_desperate: { key: 'fanatic_desperate', label: 'Ideological Fanatic / Fight-or-Die', resMod: 32 }
};

export const COERCION_COMPLIANCE_COSTS = {
  low_yield: {
    key: 'low_yield',
    label: 'Low Cost ("Step Aside / Drop Bag / Leave Safe")',
    diffMod: -16,
    fightBackAdd: -10
  },
  moderate_surrender: {
    key: 'moderate_surrender',
    label: 'Moderate Cost ("Drop Weapon, Kneel & Surrender")',
    diffMod: 0,
    fightBackAdd: 2
  },
  high_betrayal: {
    key: 'high_betrayal',
    label: 'High Cost ("Open Safe / Hand Over Critical Key/Hostage")',
    diffMod: 20,
    fightBackAdd: 14
  },
  fatal_no_quarter: {
    key: 'fatal_no_quarter',
    label: 'Fatal Cost ("Target Expects Execution After Surrender!")',
    diffMod: 42,
    fightBackAdd: 38
  }
};

export const COERCION_ESCAPE_ROUTES = {
  clear_exit: {
    key: 'clear_exit',
    label: 'Clear Retreat Exit ("Golden Bridge" Open — Favors Yield/Flee)',
    complyBonus: 10,
    flightAdd: 24,
    fightBackAdd: -14
  },
  partial_cover: {
    key: 'partial_cover',
    label: 'Contested Doorway / Partial Cover Available',
    complyBonus: 0,
    flightAdd: 6,
    fightBackAdd: 6
  },
  cornered_trapped: {
    key: 'cornered_trapped',
    label: 'Completely Cornered / Zero Exit (Cornered Animal!)',
    complyBonus: -8,
    flightAdd: -24,
    fightBackAdd: 28
  }
};

export const COERCION_SCENARIO_PRESETS = {
  checkpoint_surrender: {
    key: 'checkpoint_surrender',
    label: 'Aimed Rifle Team Demanding Guard Surrender (2v1 Clear Exit)',
    sceneName: 'Rear Alley Ambush Surrender Call',
    notes: 'Clear line of fire + clear unarmed surrender protocol makes compliant surrender strongly favored.',
    posture: 'aimed_firearm',
    morale: 'steady_regular',
    complianceCost: 'moderate_surrender',
    escapeRoute: 'clear_exit',
    ourCount: 2,
    theirCount: 1,
    distanceM: 8,
    demonstratedShot: false,
    targetWoundedShock: false,
    targetArmed: true
  },
  cornered_desperate: {
    key: 'cornered_desperate',
    label: 'Cornered Veteran Suspecting No Quarter (High Shootout Backfire!)',
    sceneName: 'Bunker Dead-End Standoff',
    notes: 'Armed veteran backed into dead end fearing execution will almost always shoot rather than kneel.',
    posture: 'aimed_firearm',
    morale: 'veteran_hard',
    complianceCost: 'fatal_no_quarter',
    escapeRoute: 'cornered_trapped',
    ourCount: 2,
    theirCount: 1,
    distanceM: 5,
    demonstratedShot: false,
    targetWoundedShock: false,
    targetArmed: true
  },
  alley_shakedown: {
    key: 'alley_shakedown',
    label: 'Imposing Knife / Intimidation Shakedown of Clerk (Open Exit)',
    sceneName: 'Warehouse Dock Locker Demand',
    notes: 'Stepping close with drawn steel against an unarmed shaken clerk forces compliance or quick flight.',
    posture: 'bladed_brandish',
    morale: 'panicked_green',
    complianceCost: 'high_betrayal',
    escapeRoute: 'clear_exit',
    ourCount: 2,
    theirCount: 1,
    distanceM: 2,
    demonstratedShot: false,
    targetWoundedShock: false,
    targetArmed: false
  },
  overwhelming_ambush: {
    key: 'overwhelming_ambush',
    label: 'Overwhelming Crossfire Over Wounded Militia (4v2)',
    sceneName: 'Exposed Courtyard Crossfire Trap',
    notes: 'Warning shot + superior fire + visible wounds shatter remaining resistance.',
    posture: 'overwhelming_crossfire',
    morale: 'steady_regular',
    complianceCost: 'moderate_surrender',
    escapeRoute: 'partial_cover',
    ourCount: 4,
    theirCount: 2,
    distanceM: 22,
    demonstratedShot: true,
    targetWoundedShock: true,
    targetArmed: true
  }
};

export function createDefaultCoercionState() {
  const p = COERCION_SCENARIO_PRESETS.checkpoint_surrender;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    posture: p.posture,
    morale: p.morale,
    complianceCost: p.complianceCost,
    escapeRoute: p.escapeRoute,
    ourCount: p.ourCount,
    theirCount: p.theirCount,
    distanceM: p.distanceM,
    demonstratedShot: p.demonstratedShot,
    targetWoundedShock: p.targetWoundedShock,
    targetArmed: p.targetArmed,
    enforcerSkill: 6,
    enforcerStrength: 6,
    aggressorPresence: 'unremarkable',
    lastRollOutcome: null
  };
}

export function normalizeCoercionState(raw) {
  const def = createDefaultCoercionState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  return {
    preset: (raw.preset === 'custom' || COERCION_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    posture: COERCION_POSTURES[raw.posture] ? raw.posture : def.posture,
    morale: COERCION_MORALE_TIERS[raw.morale] ? raw.morale : def.morale,
    complianceCost: COERCION_COMPLIANCE_COSTS[raw.complianceCost] ? raw.complianceCost : def.complianceCost,
    escapeRoute: COERCION_ESCAPE_ROUTES[raw.escapeRoute] ? raw.escapeRoute : def.escapeRoute,
    ourCount: Math.round(num(raw.ourCount, def.ourCount, 1, 50)),
    theirCount: Math.round(num(raw.theirCount, def.theirCount, 1, 50)),
    distanceM: num(raw.distanceM, def.distanceM, 0.5, 400),
    demonstratedShot: Boolean(raw.demonstratedShot),
    targetWoundedShock: Boolean(raw.targetWoundedShock),
    targetArmed: raw.targetArmed !== false,
    enforcerSkill: num(raw.enforcerSkill, def.enforcerSkill, 1, 10),
    enforcerStrength: num(raw.enforcerStrength, def.enforcerStrength, 1, 10),
    aggressorPresence: COERCION_PRESENCE_PRESETS[raw.aggressorPresence] ? raw.aggressorPresence : def.aggressorPresence,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateCoercionScenario(rawState) {
  const st = normalizeCoercionState(rawState);
  const pos = COERCION_POSTURES[st.posture];
  const mor = COERCION_MORALE_TIERS[st.morale];
  const cost = COERCION_COMPLIANCE_COSTS[st.complianceCost];
  const esc = COERCION_ESCAPE_ROUTES[st.escapeRoute];

  // Force ratio advantage (log2 scale)
  const ratio = st.ourCount / Math.max(1, st.theirCount);
  const ratioMod = Math.round(clamp(Math.log2(ratio) * 14, -28, 32));

  // Proximity / Physical Presence & Unarmed/Blade range check
  const distPen = pos.lungeOnly && st.distanceM > 5
    ? Math.round(clamp((st.distanceM - 5) * 3.5, 6, 38))
    : st.distanceM > 60
      ? Math.round(clamp((st.distanceM - 60) * 0.15, 0, 22))
      : 0;

  const strMod = (pos.key === 'unarmed_imposing' || pos.key === 'bladed_brandish')
    ? Math.round((st.enforcerStrength - 5) * 3.2)
    : Math.round((st.enforcerStrength - 5) * 0.8);

  const demoMod = st.demonstratedShot ? 12 : 0;
  const targetWoundBonus = st.targetWoundedShock ? 18 : 0;
  const armedResistPen = st.targetArmed ? -10 : 12;

  const pres = COERCION_PRESENCE_PRESETS[st.aggressorPresence] || COERCION_PRESENCE_PRESETS.unremarkable;
  const rawCred = 50 + pos.credMod + demoMod + ratioMod + pres.modPct - distPen;
  const threatCredibilityPct = Math.round(clamp(rawCred, 8, 98));

  // Net compliance vs fight-back resolution
  const rawComply = 38 + st.enforcerSkill * 4.2 + strMod + pos.credMod + pres.modPct + ratioMod + demoMod + targetWoundBonus + armedResistPen + esc.complyBonus - mor.resMod - cost.diffMod - distPen;
  const complyPct = Math.round(clamp(rawComply, 4, 95));

  // Non-compliance splits between Panic Flight vs Violent Escalation Backfire!
  const remaining = Math.max(0, 100 - complyPct);
  const baseEscalationBias = clamp(
    45 + cost.fightBackAdd + esc.fightBackAdd + pres.fightBackAdd + (st.targetArmed ? 18 : -22) + (mor.resMod * 0.6) - (st.targetWoundedShock ? 12 : 0),
    8,
    94
  );
  const fightBackPct = Math.round((remaining * baseEscalationBias) / 100);
  const flightPct = Math.max(0, remaining - fightBackPct);

  let warningNote = 'Coercive posture & leverage aligned cleanly.';
  if (st.complianceCost === 'fatal_no_quarter' && st.escapeRoute === 'cornered_trapped') {
    warningNote = `NO QUARTER + CORNERED TRAP (${fightBackPct}% Fight-Back!): Target expects death & has zero escape — expect desperate shootout!`;
  } else if (pos.lungeOnly && st.distanceM > 8 && st.targetArmed) {
    warningNote = `RANGE DISADVANTAGE: Unarmed/bladed threat at ${st.distanceM} m vs armed target (-${distPen}% credibility)!`;
  } else if (st.posture === 'empty_bluff_weapon') {
    warningNote = 'UNSEEN BLUFF: Without visible firepower, seasoned targets will call the bluff or reach for steel.';
  } else if (st.escapeRoute === 'clear_exit' && flightPct >= 25) {
    warningNote = `Golden Bridge Open: High odds target bolts/flees (${flightPct}%) if reluctant to kneel cleanly.`;
  }

  let verdictLabel = 'Uncertain Standoff';
  if (fightBackPct >= 48) verdictLabel = 'High Shootout Backfire';
  else if (complyPct >= 72) verdictLabel = 'Likely Surrender / Comply';
  else if (complyPct < 28 && flightPct >= 35) verdictLabel = 'Likely Flight / Bolt';

  return {
    state: st,
    ratioMod,
    threatCredibilityPct,
    complyPct,
    flightPct,
    fightBackPct,
    warningNote,
    verdictLabel
  };
}

export function applyCoercionRoll(prevState, rollInput = null) {
  const st = normalizeCoercionState(prevState);
  const ev = evaluateCoercionScenario(st);
  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  let outcomeType = 'comply';
  let summary = '';
  if (roll <= ev.complyPct) {
    outcomeType = 'comply';
    summary = `Rolled ${roll} <= ${ev.complyPct}%: COMPLIED / SURRENDERED! Target obeys demand (${COERCION_COMPLIANCE_COSTS[st.complianceCost].label.split(' (')[0]}).`;
  } else if (roll <= ev.complyPct + ev.flightPct) {
    outcomeType = 'flight';
    summary = `Rolled ${roll} (Comply ${ev.complyPct}%..${ev.complyPct + ev.flightPct}%): PANIC FLIGHT! Target refuses to kneel and bolts via escape route!`;
  } else {
    outcomeType = 'backfire';
    summary = `Rolled ${roll} > ${ev.complyPct + ev.flightPct}%: VIOLENT ESCALATION! Target refuses & lunges / opens fire instead of yielding!`;
  }

  const next = normalizeCoercionState(Object.assign({}, st, {
    lastRollOutcome: { roll, outcomeType, summary }
  }));
  return { state: next, evalRes: evaluateCoercionScenario(next) };
}
