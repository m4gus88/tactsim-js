/**
 * Tailing, Urban Surveillance & Counter-Surveillance (SDR) Engine (zero DOM).
 * Universal across all eras & genres (medieval city alleys, 1920s noir, modern vehicle box tails).
 *
 * Models:
 * 1. Stand-Off Geometry Tradeoff:
 *    - Too close (< optimal band) spikes visual recognition / burn risk;
 *    - Too far (> optimal band) spikes line-of-sight occlusion & lost-contact on turns.
 * 2. Multi-Leg Bayesian Suspicion ("Heat %"):
 *    - Repeated sightings of the same face/jacket/car across independent turns compound
 *      suspicion monotonically; A/B leapfrog (2-man) and 4-man Box formations slash heat gain,
 *      while quick reversible jacket/hat swaps shed accumulated familiarity.
 * 3. Active Tail (`tail_target`) vs. Surveillance Detection Route (`run_sdr`):
 *    - Evaluates crowd/traffic density, platform (Foot, Vehicle, Mixed Transit), leg maneuvers
 *      (straight, blind corner, shop-window pause, sudden U-turn trap, transit jump), and
 *      crowd-blend appearance (`js/appearance.js`).
 */

import { getGameSettings, scaleSkillValue } from './settings.js';
import { computeEffectiveCapabilities } from './medical.js';
import { resolveCombatantAppearance } from './appearance.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

export const SURV_MODES = Object.freeze({
  tail_target: {
    key: 'tail_target',
    label: 'Active Tail / Mobile Surveillance (Follow Target)',
    shortLabel: 'Active Tail',
    desc: 'Maintain continuous contact across urban legs without letting cumulative suspicion ("Heat") burn your cover.'
  },
  run_sdr: {
    key: 'run_sdr',
    label: 'Counter-Surveillance / SDR (Spot or Shake a Tail)',
    shortLabel: 'Run SDR',
    desc: 'Execute deliberate loops, reflections, pauses, and choke-point reversals to detect hostile surveillance or lose them.'
  }
});

export const SURV_PLATFORMS = Object.freeze({
  foot_urban: {
    key: 'foot_urban',
    label: 'On Foot — Urban Streets / Alleys / Bazaars',
    optMinM: 18,
    optMaxM: 42,
    legMin: 8,
    legKm: 0.6,
    loseBaseMod: 0,
    burnBaseMod: 0
  },
  vehicle_city: {
    key: 'vehicle_city',
    label: 'Vehicle Tail — City Traffic / Highway',
    optMinM: 35,
    optMaxM: 110,
    legMin: 10,
    legKm: 4.5,
    loseBaseMod: -4,
    burnBaseMod: 4
  },
  mixed_transit: {
    key: 'mixed_transit',
    label: 'Mixed Foot + Subway / Bus / Cab Choke Points',
    optMinM: 12,
    optMaxM: 30,
    legMin: 12,
    legKm: 2.2,
    loseBaseMod: -12,
    burnBaseMod: 6
  }
});

export const SURV_CROWD_TIERS = Object.freeze({
  empty_night: {
    key: 'empty_night',
    label: 'Deserted Street / Empty Late-Night Road (Zero Cover!)',
    contactModPct: 16,
    burnModPct: 30,
    heatGainMult: 1.75
  },
  light_residential: {
    key: 'light_residential',
    label: 'Light Residential / Quiet Side Streets',
    contactModPct: 6,
    burnModPct: 12,
    heatGainMult: 1.25
  },
  moderate_street: {
    key: 'moderate_street',
    label: 'Moderate Urban Foot / Traffic Flow (Balanced)',
    contactModPct: 0,
    burnModPct: 0,
    heatGainMult: 1.0
  },
  dense_rush: {
    key: 'dense_rush',
    label: 'Dense Rush-Hour Crowd / Heavy Market / Gridlock',
    contactModPct: -14,
    burnModPct: -14,
    heatGainMult: 0.68
  }
});

export const SURV_TEAM_FORMATIONS = Object.freeze({
  solo_tail: {
    key: 'solo_tail',
    label: 'Solo Operator (1 Tail — High Familiarity Heat)',
    contactBonusPct: 0,
    burnReducePct: 0,
    heatGainMult: 1.15,
    uturnTrapPen: 22
  },
  two_man_abc: {
    key: 'two_man_abc',
    label: '2-Operator A/B Leapfrog (Alternating Point)',
    contactBonusPct: 10,
    burnReducePct: 10,
    heatGainMult: 0.58,
    uturnTrapPen: 10
  },
  box_team_4: {
    key: 'box_team_4',
    label: '4-Operator Urban Box / Progressive Surveillance',
    contactBonusPct: 20,
    burnReducePct: 20,
    heatGainMult: 0.30,
    uturnTrapPen: 2
  },
  tech_tracker_assist: {
    key: 'tech_tracker_assist',
    label: 'GPS Beacon / AirTag / Drone Over-Watch Assist',
    contactBonusPct: 28,
    burnReducePct: 18,
    heatGainMult: 0.35,
    uturnTrapPen: 0
  }
});

export const SURV_TARGET_POSTURES = Object.freeze({
  oblivious_routine: {
    key: 'oblivious_routine',
    label: 'Oblivious / Routine Commute (Low Vigilance)',
    burnModPct: -14,
    sdrModPct: -12
  },
  cautious_streetwise: {
    key: 'cautious_streetwise',
    label: 'Cautious / Streetwise (Checks Mirrors & Reflections)',
    burnModPct: 4,
    sdrModPct: 4
  },
  trained_intel_sdr: {
    key: 'trained_intel_sdr',
    label: 'Trained Counter-Surveillance / Intel Officer',
    burnModPct: 18,
    sdrModPct: 16
  },
  actively_spooked: {
    key: 'actively_spooked',
    label: 'Actively Spooked / Expecting Pursuit',
    burnModPct: 28,
    sdrModPct: 22
  }
});

export const SURV_LEG_MANEUVERS = Object.freeze({
  straight_boulevard: {
    key: 'straight_boulevard',
    label: 'Straight Boulevard / Steady Avenue',
    contactModPct: 10,
    burnModPct: -4,
    heatAdd: 7
  },
  corner_blind_turn: {
    key: 'corner_blind_turn',
    label: 'Blind Corner / Multi-Intersection Turn',
    contactModPct: -10,
    burnModPct: 4,
    heatAdd: 11
  },
  cafe_store_stop: {
    key: 'cafe_store_stop',
    label: 'Shop-Window Reflection / Café Pause Check',
    contactModPct: 4,
    burnModPct: 12,
    heatAdd: 16
  },
  sudden_uturn_backtrack: {
    key: 'sudden_uturn_backtrack',
    label: 'Sudden U-Turn / Dead-End Backtrack (SDR Trap!)',
    contactModPct: -14,
    burnModPct: 20,
    heatAdd: 24,
    isUturnTrap: true
  },
  transit_choke_jump: {
    key: 'transit_choke_jump',
    label: 'Last-Second Subway / Cab / Elevator Door Jump',
    contactModPct: -24,
    burnModPct: 14,
    heatAdd: 18
  }
});

export const SURV_APPEARANCE_PROFILES = Object.freeze({
  gray_man_clean: {
    key: 'gray_man_clean',
    label: 'Gray-Man / Unremarkable Street Attire (-8% Burn)',
    burnModPct: -8
  },
  ordinary_blend: {
    key: 'ordinary_blend',
    label: 'Ordinary Everyday Appearance (+0%)',
    burnModPct: 0
  },
  distinctive_scruffy: {
    key: 'distinctive_scruffy',
    label: 'Distinctive Coat, Scars or Out-of-Place Attire (+12% Burn)',
    burnModPct: 12
  },
  bloodied_uniformed: {
    key: 'bloodied_uniformed',
    label: 'Bloodstained, Filthy or High-Profile Uniform (+24% Burn!)',
    burnModPct: 24
  }
});

export const SURV_SCENARIO_PRESETS = Object.freeze({
  noir_foot_tail: {
    key: 'noir_foot_tail',
    label: 'Noir Solo Foot Tail — Rainy Downtown Streets',
    sceneName: 'Downtown Solo Foot Tail',
    mode: 'tail_target',
    platform: 'foot_urban',
    crowdTier: 'moderate_street',
    formation: 'solo_tail',
    targetPosture: 'cautious_streetwise',
    legManeuver: 'corner_blind_turn',
    standoffM: 28,
    poorLightCover: true,
    hasDisguiseSwap: false,
    notes: 'Solo gumshoe holding 28 m stand-off in dim streetlamp rain; watch out for café pauses or sudden U-turns.'
  },
  cartel_vehicle_box: {
    key: 'cartel_vehicle_box',
    label: 'Modern 4-Car Urban Box Tail in City Traffic',
    sceneName: '4-Vehicle Progressive Box Tail',
    mode: 'tail_target',
    platform: 'vehicle_city',
    crowdTier: 'moderate_street',
    formation: 'box_team_4',
    targetPosture: 'cautious_streetwise',
    legManeuver: 'straight_boulevard',
    standoffM: 65,
    poorLightCover: false,
    hasDisguiseSwap: false,
    notes: 'Four cars rotating lead across parallel avenues cut familiarity heat dramatically even against mirror-checking drivers.'
  },
  metro_sdr_check: {
    key: 'metro_sdr_check',
    label: 'Counter-Surveillance SDR — Subway & Backtrack Loop',
    sceneName: 'Vienna Metro SDR Route',
    mode: 'run_sdr',
    platform: 'mixed_transit',
    crowdTier: 'dense_rush',
    formation: 'two_man_abc',
    targetPosture: 'trained_intel_sdr',
    legManeuver: 'sudden_uturn_backtrack',
    standoffM: 18,
    poorLightCover: false,
    hasDisguiseSwap: true,
    notes: 'Running a disciplined choke-point backtrack to force any 2-man tail to cross your line of sight twice.'
  },
  empty_alley_risk: {
    key: 'empty_alley_risk',
    label: 'Deserted Late-Night Alley Tail (Extreme Burn Risk)',
    sceneName: 'Late-Night Quiet District Tail',
    mode: 'tail_target',
    platform: 'foot_urban',
    crowdTier: 'empty_night',
    formation: 'solo_tail',
    targetPosture: 'actively_spooked',
    legManeuver: 'cafe_store_stop',
    standoffM: 45,
    poorLightCover: true,
    hasDisguiseSwap: false,
    notes: 'Empty street leaves zero crowd cover — footsteps echo and any pause exposes a lone follower unless using a beacon or wider box.'
  },
  custom: {
    key: 'custom',
    label: 'Custom Surveillance / SDR Route',
    sceneName: 'Custom Surveillance Leg',
    mode: 'tail_target',
    platform: 'foot_urban',
    crowdTier: 'moderate_street',
    formation: 'solo_tail',
    targetPosture: 'cautious_streetwise',
    legManeuver: 'straight_boulevard',
    standoffM: 28,
    poorLightCover: false,
    hasDisguiseSwap: false,
    notes: 'Custom urban surveillance or counter-surveillance leg.'
  }
});

export function deriveSurvAppearanceProfile(combatant) {
  const ap = resolveCombatantAppearance(combatant);
  if (ap.bloodstained || ap.hygienePct < 25 || ap.outfitStyle === 'official_uniform') return 'bloodied_uniformed';
  if (ap.hygienePct < 55 || ap.outfitStyle === 'rags_tattered' || ap.outfitStyle === 'formal_tailored' || ap.appearanceTrait === 'scarred_imposing') {
    return 'distinctive_scruffy';
  }
  if (ap.appearanceTrait === 'unremarkable' && ap.hygienePct >= 65) return 'gray_man_clean';
  return 'ordinary_blend';
}

export function createDefaultSurveillanceState() {
  const p = SURV_SCENARIO_PRESETS.noir_foot_tail;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    mode: p.mode,
    platform: p.platform,
    crowdTier: p.crowdTier,
    formation: p.formation,
    targetPosture: p.targetPosture,
    legManeuver: p.legManeuver,
    appearanceProfile: 'ordinary_blend',
    operatorSkill: 5,
    opponentSkill: 5,
    standoffM: p.standoffM,
    poorLightCover: p.poorLightCover,
    hasDisguiseSwap: p.hasDisguiseSwap,
    disguiseUsed: false,
    heatPct: 0,
    legCount: 0,
    elapsedMin: 0,
    distanceKm: 0,
    contactStatus: 'locked', // locked | slipping | lost | burned | spotted_tail | shook_tail
    notes: p.notes,
    lastRollOutcome: null
  };
}

export function normalizeSurveillanceState(raw) {
  const def = createDefaultSurveillanceState();
  if (!raw || typeof raw !== 'object') return def;
  const pick = (k, map, fb) => (map[k] ? k : fb);
  const num = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const validStatus = ['locked', 'slipping', 'lost', 'burned', 'spotted_tail', 'shook_tail'];
  return {
    preset: pick(raw.preset, SURV_SCENARIO_PRESETS, def.preset),
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 96),
    mode: pick(raw.mode, SURV_MODES, def.mode),
    platform: pick(raw.platform, SURV_PLATFORMS, def.platform),
    crowdTier: pick(raw.crowdTier, SURV_CROWD_TIERS, def.crowdTier),
    formation: pick(raw.formation, SURV_TEAM_FORMATIONS, def.formation),
    targetPosture: pick(raw.targetPosture, SURV_TARGET_POSTURES, def.targetPosture),
    legManeuver: pick(raw.legManeuver, SURV_LEG_MANEUVERS, def.legManeuver),
    appearanceProfile: pick(raw.appearanceProfile, SURV_APPEARANCE_PROFILES, def.appearanceProfile),
    operatorSkill: round1(num(raw.operatorSkill, 1, 10, def.operatorSkill)),
    opponentSkill: round1(num(raw.opponentSkill, 1, 10, def.opponentSkill)),
    standoffM: Math.round(num(raw.standoffM, 3, 400, def.standoffM)),
    poorLightCover: Boolean(raw.poorLightCover),
    hasDisguiseSwap: Boolean(raw.hasDisguiseSwap),
    disguiseUsed: Boolean(raw.disguiseUsed),
    heatPct: Math.round(num(raw.heatPct, 0, 100, 0)),
    legCount: Math.max(0, Math.round(Number(raw.legCount) || 0)),
    elapsedMin: Math.max(0, Math.round(Number(raw.elapsedMin) || 0)),
    distanceKm: round1(Math.max(0, Number(raw.distanceKm) || 0)),
    contactStatus: validStatus.includes(raw.contactStatus) ? raw.contactStatus : 'locked',
    notes: String(raw.notes || '').slice(0, 320),
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

/**
 * Pull Operator Skill & Crowd-Blend Appearance, Opponent Skill, and Live Atmosphere Light.
 */
export function buildSurveillancePullFromScene(prevState, actor, target, db) {
  const cur = normalizeSurveillanceState(prevState);
  if (actor) {
    const caps = computeEffectiveCapabilities(actor, db);
    cur.operatorSkill = clamp(Math.round((caps.effectiveSkill || actor.skill || 5) * 2) / 2, 1, 10);
    cur.appearanceProfile = deriveSurvAppearanceProfile(actor);
  }
  if (target) {
    const tCaps = computeEffectiveCapabilities(target, db);
    cur.opponentSkill = clamp(Math.round((tCaps.effectiveSkill || target.skill || 5) * 2) / 2, 1, 10);
  }
  const light = db?.environment?.ambientLight;
  if (light) {
    cur.poorLightCover = light === 'twilight' || light === 'starlight' || light === 'pitch_dark';
  }
  return normalizeSurveillanceState(cur);
}

/**
 * Evaluate per-leg Contact %, Burn Risk % (Active Tail) or Spot/Shake % (SDR),
 * stand-off geometry balance, and Bayesian heat increment.
 */
export function evaluateSurveillanceScenario(rawState) {
  const s = normalizeSurveillanceState(rawState);
  const plat = SURV_PLATFORMS[s.platform];
  const crowd = SURV_CROWD_TIERS[s.crowdTier];
  const form = SURV_TEAM_FORMATIONS[s.formation];
  const posture = SURV_TARGET_POSTURES[s.targetPosture];
  const leg = SURV_LEG_MANEUVERS[s.legManeuver];
  const app = SURV_APPEARANCE_PROFILES[s.appearanceProfile];

  const effOpSkill = clamp(scaleSkillValue(s.operatorSkill, getGameSettings()), 1, 10);
  const effOppSkill = clamp(s.opponentSkill, 1, 10);
  const warnings = [];
  const factors = [`Op ${effOpSkill.toFixed(1)} vs Opp ${effOppSkill.toFixed(1)}`];

  // Stand-Off Geometry Tradeoff
  let standoffContactMod = 0;
  let standoffBurnMod = 0;
  let standoffLabel = `Optimal Stand-Off (${plat.optMinM}–${plat.optMaxM} m)`;
  if (s.standoffM < plat.optMinM) {
    const frac = (plat.optMinM - s.standoffM) / Math.max(1, plat.optMinM);
    standoffContactMod = Math.round(clamp(frac * 14, 2, 14));
    standoffBurnMod = Math.round(clamp(frac * 34, 4, 34));
    standoffLabel = `Tight Stand-Off (${s.standoffM} m < ${plat.optMinM} m: +${standoffContactMod}% Contact, +${standoffBurnMod}% Burn!)`;
    warnings.push(`Following too closely (${s.standoffM} m) sharply elevates recognition & burn risk!`);
  } else if (s.standoffM > plat.optMaxM) {
    const excessRatio = (s.standoffM - plat.optMaxM) / Math.max(10, plat.optMaxM);
    standoffContactMod = -Math.round(clamp(excessRatio * 28, 4, 38));
    standoffBurnMod = -Math.round(clamp(excessRatio * 18, 2, 18));
    standoffLabel = `Wide Stand-Off (${s.standoffM} m > ${plat.optMaxM} m: ${standoffContactMod}% Contact, ${standoffBurnMod}% Burn)`;
    if (s.formation !== 'tech_tracker_assist' && standoffContactMod <= -14) {
      warnings.push(`Wide gap (${s.standoffM} m) risks losing visual contact around blind turns or traffic lights!`);
    }
  }

  const lightContactPen = s.poorLightCover ? -6 : 0;
  const lightBurnReduce = s.poorLightCover ? -10 : 0;
  const uturnPen = leg.isUturnTrap ? form.uturnTrapPen : 0;
  const slipPen = s.contactStatus === 'slipping' ? -14 : 0;

  // Expected Bayesian Heat accumulation for this leg
  const baseHeatInc = leg.heatAdd * crowd.heatGainMult * form.heatGainMult * (s.standoffM < plat.optMinM ? 1.35 : 1.0);
  const legHeatGain = Math.max(2, Math.round(baseHeatInc));

  if (s.mode === 'run_sdr') {
    // Counter-Surveillance (Operator is the QUARRY running an SDR against a hostile tail!)
    const rawSpot = 44 + (effOpSkill - effOppSkill) * 6.0 + posture.sdrModPct + leg.burnModPct + uturnPen
      + crowd.burnModPct * 0.55 - form.burnReducePct + Math.round(s.heatPct * 0.35) + standoffBurnMod * 0.6;
    const spotTailPct = Math.round(clamp(rawSpot, 5, 96));

    const rawShake = 42 + (effOpSkill - effOppSkill) * 5.5 - leg.contactModPct - crowd.contactModPct * 0.6
      - form.contactBonusPct - standoffContactMod * 0.6 + (s.hasDisguiseSwap && !s.disguiseUsed ? 12 : 0) + (s.poorLightCover ? 8 : 0);
    const shakeTailPct = Math.round(clamp(rawShake, 5, 96));

    if (s.formation === 'box_team_4' || s.formation === 'tech_tracker_assist') {
      warnings.push('Hostile 4-man Box or Tech Tracker resists casual turns — use transit choke-jumps or extended multi-leg SDR loops.');
    }

    let verdict = 'Active SDR Route';
    let verdictTone = 'warn';
    if (s.contactStatus === 'spotted_tail') { verdict = 'TAIL SPOTTED COVERTLY'; verdictTone = 'ok'; }
    else if (s.contactStatus === 'shook_tail') { verdict = 'TAIL SHAKEN CLEANLY'; verdictTone = 'ok'; }
    else if (spotTailPct >= 68 || shakeTailPct >= 68) { verdict = 'Strong SDR Edge'; verdictTone = 'ok'; }
    else if (spotTailPct < 35 && shakeTailPct < 35) { verdict = 'Tight Hostile Box'; verdictTone = 'danger'; }

    return {
      mode: 'run_sdr',
      state: s,
      effOpSkill: round1(effOpSkill),
      primaryPct: spotTailPct,
      secondaryPct: shakeTailPct,
      legHeatGain,
      legMin: plat.legMin,
      legKm: plat.legKm,
      standoffLabel,
      factors,
      warnings,
      verdict,
      verdictTone
    };
  }

  // Active Tail mode (`tail_target`): Contact % vs Burn Risk %
  const rawContact = 66 + (effOpSkill - effOppSkill) * 5.2 + plat.loseBaseMod + crowd.contactModPct
    + form.contactBonusPct + leg.contactModPct + standoffContactMod + lightContactPen + slipPen;
  const contactPct = Math.round(clamp(rawContact, 6, 98));

  // Bayesian familiarity heat pushes burn probability steeply above 50%
  const heatBurnAdd = Math.round(s.heatPct * 0.45 + (s.heatPct >= 65 ? (s.heatPct - 65) * 0.55 : 0));
  const rawBurn = 20 + (effOppSkill - effOpSkill) * 4.8 + plat.burnBaseMod + crowd.burnModPct
    + posture.burnModPct + leg.burnModPct + uturnPen + standoffBurnMod + app.burnModPct + lightBurnReduce
    - form.burnReducePct + heatBurnAdd;
  const burnPct = Math.round(clamp(rawBurn, 3, 97));

  if (form.contactBonusPct > 0) factors.push(`Formation +${form.contactBonusPct}% / -${form.burnReducePct}% Burn`);
  if (app.burnModPct !== 0) factors.push(`Appearance ${app.burnModPct > 0 ? '+' : ''}${app.burnModPct}% Burn`);
  if (s.heatPct >= 50) {
    warnings.push(`High Familiarity Heat (${s.heatPct}%) — target is recognizing your silhouette! Swap lead, change jacket/hat, or break off.`);
  }
  if (leg.isUturnTrap && s.formation === 'solo_tail') {
    warnings.push('SOLO U-TURN TRAP (+22% Burn): Stopping or reversing immediately exposes a lone tail — walk past and risk losing contact!');
  }

  let verdict = 'Clean Surveillance Tail';
  let verdictTone = 'ok';
  if (s.contactStatus === 'burned') { verdict = 'COVER BURNED (MADE!)'; verdictTone = 'danger'; }
  else if (s.contactStatus === 'lost') { verdict = 'LOST QUARRY'; verdictTone = 'danger'; }
  else if (burnPct >= 55 || contactPct < 45) { verdict = 'High Burn / Drop Hazard'; verdictTone = 'danger'; }
  else if (burnPct >= 30 || contactPct < 70 || s.contactStatus === 'slipping') { verdict = 'Tight Tail — Watch Heat'; verdictTone = 'warn'; }

  return {
    mode: 'tail_target',
    state: s,
    effOpSkill: round1(effOpSkill),
    primaryPct: contactPct,
    secondaryPct: burnPct,
    legHeatGain,
    legMin: plat.legMin,
    legKm: plat.legKm,
    standoffLabel,
    factors,
    warnings,
    verdict,
    verdictTone
  };
}

/**
 * Use quick reversible coat/hat/glasses swap to shed accumulated familiarity heat (-18%).
 */
export function applySurveillanceDisguiseSwap(rawState) {
  const s = normalizeSurveillanceState(rawState);
  if (s.disguiseUsed) return s;
  s.disguiseUsed = true;
  s.hasDisguiseSwap = true;
  s.heatPct = Math.max(0, s.heatPct - 18);
  return normalizeSurveillanceState(s);
}

/**
 * Resolve one Surveillance / SDR Route Leg (d100), updating cumulative heat, distance, time & contact state.
 */
export function applySurveillanceLegRoll(rawState, rawRoll = null, rng = Math.random) {
  const ev = evaluateSurveillanceScenario(rawState);
  const next = Object.assign({}, ev.state);
  const hasCustom = rawRoll !== null && rawRoll !== '' && Number.isFinite(Number(rawRoll)) && Number(rawRoll) >= 1 && Number(rawRoll) <= 100;
  const roll = hasCustom ? Math.round(Number(rawRoll)) : (Math.floor((rng || Math.random)() * 100) + 1);
  const roll2 = Math.floor((rng || Math.random)() * 100) + 1;

  next.legCount += 1;
  next.elapsedMin += ev.legMin;
  next.distanceKm = round1(next.distanceKm + ev.legKm);

  if (ev.mode === 'run_sdr') {
    const spotted = roll <= ev.primaryPct;
    const shook = roll2 <= ev.secondaryPct;
    next.heatPct = clamp(next.heatPct + ev.legHeatGain, 0, 100);
    let tier = 'tail_holds';
    let detail = '';
    if (spotted && shook) {
      tier = 'spot_and_shake';
      next.contactStatus = 'shook_tail';
      detail = `Identified hostile surveillance on Leg ${next.legCount} and cleanly slipped away through the choke point!`;
    } else if (spotted) {
      tier = 'spotted_tail';
      next.contactStatus = 'spotted_tail';
      detail = `Covertly made the tail on Leg ${next.legCount} without tipping your hand (you know who is following you).`;
    } else if (shook) {
      tier = 'shook_tail';
      next.contactStatus = 'shook_tail';
      detail = `Shook any pursuing tail cleanly on Leg ${next.legCount}, though you cannot confirm if you were originally followed.`;
    } else {
      tier = 'tail_holds';
      next.contactStatus = 'locked';
      detail = `Leg ${next.legCount} inconclusive — hostile box stayed hidden and maintained contact (+${ev.legHeatGain}% Heat).`;
    }
    const outcome = {
      mode: 'run_sdr',
      tier,
      success: spotted || shook,
      roll,
      roll2,
      isAuto: !hasCustom,
      summary: `${tier === 'spot_and_shake' ? 'SPOTTED & SHOOK' : tier === 'spotted_tail' ? 'TAIL SPOTTED' : tier === 'shook_tail' ? 'SHOOK TAIL' : 'TAIL HOLDS'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} vs ${ev.primaryPct}% Spot, ${roll2} vs ${ev.secondaryPct}% Shake) — ${detail}`
    };
    next.lastRollOutcome = outcome;
    return { state: normalizeSurveillanceState(next), evalRes: ev, outcome };
  }

  // Active Tail leg resolution: Contact check (roll) + Independent Burn check (roll2)
  const keptContact = roll <= ev.primaryPct;
  const softSlip = !keptContact && roll <= Math.min(97, ev.primaryPct + 16);
  const burned = roll2 <= ev.secondaryPct || roll >= 97;

  next.heatPct = clamp(next.heatPct + (keptContact ? ev.legHeatGain : Math.round(ev.legHeatGain * 0.6)) + (burned ? 25 : 0), 0, 100);

  let tier = 'clean_leg';
  let detail = '';
  if (burned) {
    tier = 'burned';
    next.contactStatus = 'burned';
    detail = `COVER BURNED on Leg ${next.legCount}! Target spotted your silhouette/vehicle (Heat ${next.heatPct}%) — expect flight, confrontation, or counter-ambush.`;
  } else if (keptContact) {
    tier = 'clean_leg';
    next.contactStatus = 'locked';
    detail = `Clean Leg ${next.legCount} (+${ev.legKm} km, ${ev.legMin} min) — visual contact held smoothly; Heat now ${next.heatPct}%.`;
  } else if (softSlip) {
    tier = 'slipping';
    next.contactStatus = 'slipping';
    detail = `Contact slipping on Leg ${next.legCount} (traffic/turn occlusion) — close stand-off gap on next leg (-14% Contact) or lose quarry!`;
  } else {
    tier = 'lost';
    next.contactStatus = 'lost';
    detail = `LOST QUARRY on Leg ${next.legCount}! Target vanished cleanly around the maneuver without making your cover.`;
  }

  const outcome = {
    mode: 'tail_target',
    tier,
    success: keptContact && !burned,
    burned,
    roll,
    roll2,
    isAuto: !hasCustom,
    summary: `${tier === 'burned' ? 'BURNED!' : tier === 'clean_leg' ? 'CONTACT HELD' : tier === 'slipping' ? 'SLIPPING' : 'LOST TARGET'} (${hasCustom ? 'Roll' : 'Auto'} ${roll} vs ${ev.primaryPct}% Contact, Burn ${roll2} vs ${ev.secondaryPct}%) — ${detail}`
  };
  next.lastRollOutcome = outcome;
  return { state: normalizeSurveillanceState(next), evalRes: ev, outcome };
}
