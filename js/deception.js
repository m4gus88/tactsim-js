/**
 * Standalone Deception, Bluffing & Social Engineering Solver (zero DOM).
 * Evaluates Levine Truth-Default vs. Scrutiny tiers, pretext framing, claim plausibility,
 * credential/prop verification clashes, physical contradictions, and cognitive-load questioning decay.
 */

import { DECEP_PRESENTATION_PRESETS } from './appearance.js';
export { DECEP_PRESENTATION_PRESETS };

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export const DECEP_SCRUTINY_TIERS = {
  truth_default: {
    key: 'truth_default',
    label: 'Distracted / Routine Truth-Default (Clerk / Tired Sentry)',
    modPct: 16,
    cogDecayMult: 0.70,
    probeFirstFailSafe: true
  },
  standard_proc: {
    key: 'standard_proc',
    label: 'Standard Checkpoint / Routine Badge Protocol',
    modPct: 0,
    cogDecayMult: 1.0,
    probeFirstFailSafe: true
  },
  bolo_alert: {
    key: 'bolo_alert',
    label: 'Heightened Alert / Post-Incident BOLO Lockdown',
    modPct: -16,
    cogDecayMult: 1.25,
    probeFirstFailSafe: false
  },
  trained_intel: {
    key: 'trained_intel',
    label: 'Trained Counter-Intel / Suspicious Interrogator',
    modPct: -28,
    cogDecayMult: 1.55,
    probeFirstFailSafe: false
  }
};

export const DECEP_PRETEXT_VECTORS = {
  civilian_blend: {
    key: 'civilian_blend',
    label: 'Everyday Civilian / Helpful Repair Cover (Low Ego Threat)',
    modPct: 8,
    cogLoadPerRound: 11,
    blowbackNote: 'Suspicious trespass detain/search'
  },
  omission_true: {
    key: 'omission_true',
    label: '90% True Cover Story / Omission (Built on Real Facts)',
    modPct: 14,
    cogLoadPerRound: 5,
    blowbackNote: 'Minor questioning on missing gap'
  },
  authority_compliance: {
    key: 'authority_compliance',
    label: 'Authority Pretext ("Brass Orders / Compliance Pressure")',
    modPct: 6,
    cogLoadPerRound: 14,
    blowbackNote: 'High-stakes escalation if supervisor called'
  },
  crisis_urgency: {
    key: 'crisis_urgency',
    label: 'Crisis / Emergency Distraction ("Medevac / Hazmat NOW!")',
    modPct: 4,
    cogLoadPerRound: 16,
    blowbackNote: 'Immediate lockdown if crisis proves fake'
  },
  empty_bluff: {
    key: 'empty_bluff',
    label: 'Audacious Empty Bluff / Fake Overwatch Threat',
    modPct: -10,
    cogLoadPerRound: 22,
    blowbackNote: 'Instant violent breakdown if bluff called!'
  }
};

export const DECEP_PLAUSIBILITY_PRESETS = {
  routine_fit: { key: 'routine_fit', label: 'Routine & Fits Time/Place (+6%)', modPct: 6 },
  stretched_coincidence: { key: 'stretched_coincidence', label: 'Stretched Timing / Awkward Excuse (-12%)', modPct: -12 },
  implausible_clash: { key: 'implausible_clash', label: 'Contradicts Known Facts (-32%)', modPct: -32 }
};

export const DECEP_PROP_PRESETS = {
  verbal_only: { key: 'verbal_only', label: 'Pure Verbal Story / Zero Credentials (-8%)', modPct: -8, failsDigitalDb: false },
  forged_paper: { key: 'forged_paper', label: 'Forged Manifest / Cloned Badge (Fails Digital DB!)', modPct: 9, failsDigitalDb: true },
  stolen_authentic: { key: 'stolen_authentic', label: 'Stolen Authentic Uniform & Real ID (+14%)', modPct: 14, failsDigitalDb: false },
  backstopped_comms: { key: 'backstopped_comms', label: 'Backstopped Cover + Live Call-Back Number (+22%)', modPct: 22, failsDigitalDb: false }
};

export const DECEP_VERIFY_PRESETS = {
  none_visual: { key: 'none_visual', label: 'Quick Glance / Verbal Talk Only (+6%)', modPct: 6, checksDb: false },
  manual_logbook: { key: 'manual_logbook', label: 'Paper Logbook / Visual Roster Check (-6%)', modPct: -6, checksDb: false },
  live_radio_db: { key: 'live_radio_db', label: 'Live Radio Dispatch / Biometric Database Lookup (-22%)', modPct: -22, checksDb: true }
};

export const DECEP_SCENARIO_PRESETS = {
  sentry_medic_bluff: {
    key: 'sentry_medic_bluff',
    label: 'Night Sentry Bluff in Stolen Medic Uniform (+Darkness Cover)',
    sceneName: 'North Gate Night Medic Bluff',
    notes: 'Tired sentry under Truth-Default + darkness helps mask mismatched uniform collar.',
    scrutiny: 'truth_default',
    pretext: 'authority_compliance',
    plausibility: 'routine_fit',
    propQuality: 'stolen_authentic',
    verifyChannel: 'none_visual',
    hasPhysicalTell: true,
    poorLightCover: true
  },
  checkpoint_db_trap: {
    key: 'checkpoint_db_trap',
    label: 'Forged Papers vs. Live Dispatch Radio Database Lookup',
    sceneName: 'Main Roadblock Credential Trap',
    notes: 'Cloned/forged paperwork collapses if sentry calls serial numbers into live dispatch!',
    scrutiny: 'standard_proc',
    pretext: 'authority_compliance',
    plausibility: 'stretched_coincidence',
    propQuality: 'forged_paper',
    verifyChannel: 'live_radio_db',
    hasPhysicalTell: false,
    poorLightCover: false
  },
  partial_truth_border: {
    key: 'partial_truth_border',
    label: '90% True Trader Cover Passing Routine Customs Check',
    sceneName: 'Supply Convoy Omission Cover',
    notes: 'Genuine travel history + one concealed cargo item resists prolonged cognitive probing.',
    scrutiny: 'standard_proc',
    pretext: 'omission_true',
    plausibility: 'routine_fit',
    propQuality: 'backstopped_comms',
    verifyChannel: 'manual_logbook',
    hasPhysicalTell: false,
    poorLightCover: false
  },
  court_empty_bluff: {
    key: 'court_empty_bluff',
    label: 'Wounded & Exhausted Empty Bluff Against BOLO Checkpoint',
    sceneName: 'Desperate Sniper-Overwatch Bluff',
    notes: 'Bleeding uniform, BOLO alert & empty bluff carry massive cognitive load & instant blowback.',
    scrutiny: 'bolo_alert',
    pretext: 'empty_bluff',
    plausibility: 'stretched_coincidence',
    propQuality: 'verbal_only',
    verifyChannel: 'none_visual',
    hasPhysicalTell: true,
    poorLightCover: false
  }
};

export function createDefaultDeceptionState() {
  const p = DECEP_SCENARIO_PRESETS.sentry_medic_bluff;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    scrutiny: p.scrutiny,
    pretext: p.pretext,
    plausibility: p.plausibility,
    propQuality: p.propQuality,
    verifyChannel: p.verifyChannel,
    hasPhysicalTell: p.hasPhysicalTell,
    poorLightCover: p.poorLightCover,
    presentation: 'casual_neutral',
    deceiverSkill: 6,
    visiblyImpaired: false,
    sleepDeprived: false,
    roundCount: 0,
    cogLoadPct: 0,
    coverIntegrityPct: 100,
    status: 'active', // active | sold | blown
    lastRollOutcome: null
  };
}

export function normalizeDeceptionState(raw) {
  const def = createDefaultDeceptionState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const status = ['active', 'sold', 'blown'].includes(raw.status) ? raw.status : 'active';
  return {
    preset: (raw.preset === 'custom' || DECEP_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    scrutiny: DECEP_SCRUTINY_TIERS[raw.scrutiny] ? raw.scrutiny : def.scrutiny,
    pretext: DECEP_PRETEXT_VECTORS[raw.pretext] ? raw.pretext : def.pretext,
    plausibility: DECEP_PLAUSIBILITY_PRESETS[raw.plausibility] ? raw.plausibility : def.plausibility,
    propQuality: DECEP_PROP_PRESETS[raw.propQuality] ? raw.propQuality : def.propQuality,
    verifyChannel: DECEP_VERIFY_PRESETS[raw.verifyChannel] ? raw.verifyChannel : def.verifyChannel,
    hasPhysicalTell: Boolean(raw.hasPhysicalTell),
    poorLightCover: Boolean(raw.poorLightCover),
    presentation: DECEP_PRESENTATION_PRESETS[raw.presentation] ? raw.presentation : def.presentation,
    deceiverSkill: num(raw.deceiverSkill, def.deceiverSkill, 1, 10),
    visiblyImpaired: Boolean(raw.visiblyImpaired),
    sleepDeprived: Boolean(raw.sleepDeprived),
    roundCount: Math.max(0, Math.round(Number(raw.roundCount) || 0)),
    cogLoadPct: Math.round(num(raw.cogLoadPct, 0, 0, 100)),
    coverIntegrityPct: Math.round(num(raw.coverIntegrityPct, 100, 0, 100)),
    status,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateDeceptionScenario(rawState) {
  const st = normalizeDeceptionState(rawState);
  const scr = DECEP_SCRUTINY_TIERS[st.scrutiny];
  const pre = DECEP_PRETEXT_VECTORS[st.pretext];
  const pl = DECEP_PLAUSIBILITY_PRESETS[st.plausibility];
  const pr = DECEP_PROP_PRESETS[st.propQuality];
  const ver = DECEP_VERIFY_PRESETS[st.verifyChannel];

  // Prop vs Verification Channel Interaction (Forged badges fail live DB checks!)
  const forgedCaughtFlag = Boolean(pr.failsDigitalDb && ver.checksDb);
  const effectivePropMod = forgedCaughtFlag ? -28 : pr.modPct;

  // Physical Contradiction Tell-Tales softened by poor lighting / fog / rain cover
  const rawTellPen = st.hasPhysicalTell ? 24 : 0;
  const effTellPen = st.poorLightCover ? Math.round(rawTellPen * 0.40) : rawTellPen;
  const impairPen = st.visiblyImpaired ? (st.poorLightCover ? 8 : 16) : 0;
  const presSpec = DECEP_PRESENTATION_PRESETS[st.presentation] || DECEP_PRESENTATION_PRESETS.casual_neutral;
  const presMod = (presSpec.modPct < 0 && st.poorLightCover) ? Math.round(presSpec.modPct * 0.55) : presSpec.modPct;

  // Cognitive-Load Memory Drift Penalty (escalates after > 35% cognitive load!)
  const nextProbeLoad = Math.round(clamp(
    pre.cogLoadPerRound * scr.cogDecayMult * (st.sleepDeprived ? 1.35 : 1.0) * (st.visiblyImpaired ? 1.15 : 1.0),
    4,
    38
  ));
  const cogPenalty = st.cogLoadPct > 35 ? Math.round((st.cogLoadPct - 35) * 0.45) : 0;
  const lightPropHideBonus = (st.poorLightCover && st.propQuality === 'forged_paper' && !ver.checksDb) ? 6 : 0;

  const rawPassPct = 36 + st.deceiverSkill * 4.8 + scr.modPct + pre.modPct + pl.modPct + effectivePropMod + ver.modPct + presMod + lightPropHideBonus - effTellPen - impairPen - cogPenalty;
  const passPct = st.status === 'blown' ? 0 : Math.round(clamp(rawPassPct, 4, 96));

  let hazardWarning = 'Cover story cohesive with physical details and scrutiny level.';
  if (st.status === 'blown') {
    hazardWarning = `COVER BLOWN: ${pre.blowbackNote}! Target rejected story.`;
  } else if (forgedCaughtFlag) {
    hazardWarning = 'CREDENTIAL EXPOSURE TRAP (-28%): Forged badge/paper serial fails live dispatch database check!';
  } else if (st.hasPhysicalTell && !st.poorLightCover) {
    hazardWarning = 'VISIBLE PHYSICAL CONTRADICTION (-24%): Mud, bloodstains or mismatched gear visible under clear light!';
  } else if (st.cogLoadPct >= 55) {
    hazardWarning = `HEAVY COGNITIVE LOAD (${st.cogLoadPct}%): Extended questioning is causing timeline slips (-${cogPenalty}%)!`;
  } else if (st.scrutiny === 'truth_default' && st.roundCount === 0) {
    hazardWarning = 'Truth-Default Active: Target assumes honesty unless odd details or verification trigger suspicion.';
  }

  let verdictLabel = 'Holdable Cover';
  if (st.status === 'blown') verdictLabel = 'Cover Blown / Compromised';
  else if (st.status === 'sold') verdictLabel = 'Cover Accepted / Bluff Sold';
  else if (forgedCaughtFlag || passPct < 28) verdictLabel = 'High Exposure Risk';
  else if (passPct >= 70) verdictLabel = 'Strong Truth-Default Pass';
  else if (st.cogLoadPct >= 50 || st.coverIntegrityPct < 55) verdictLabel = 'Under Heavy Probing';

  return {
    state: st,
    forgedCaughtFlag,
    effTellPen,
    cogPenalty,
    nextProbeLoad,
    passPct,
    hazardWarning,
    verdictLabel
  };
}

export function applyDeceptionRound(prevState, rollInput = null) {
  const st = normalizeDeceptionState(prevState);
  const ev = evaluateDeceptionScenario(st);
  if (st.status !== 'active') {
    return { state: st, evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const scr = DECEP_SCRUTINY_TIERS[st.scrutiny];
  const pre = DECEP_PRETEXT_VECTORS[st.pretext];
  const next = Object.assign({}, st, {
    roundCount: st.roundCount + 1,
    cogLoadPct: Math.min(100, st.cogLoadPct + ev.nextProbeLoad)
  });

  let summary = '';
  let success = false;
  const isStrongSell = roll <= Math.max(12, Math.round(ev.passPct * 0.60));

  if (roll <= ev.passPct) {
    success = true;
    if (isStrongSell || st.roundCount >= 1) {
      // Selling clearly or holding steady past Round 1 closes/passes the gate!
      next.status = 'sold';
      summary = `Rolled ${roll} <= ${ev.passPct}%: BLUFF SOLD / COVER ACCEPTED! Target bought the ${pre.label.split(' (')[0]} pretext cleanly.`;
    } else {
      summary = `Rolled ${roll} <= ${ev.passPct}%: HELD FIRST CHECK! Target glances cautiously — press one more clean turn or pivot away (Cog Load ${next.cogLoadPct}%).`;
    }
  } else {
    const marginMiss = roll - ev.passPct;
    const integrityLoss = Math.round(clamp(28 + marginMiss * 0.75, 28, 85));
    next.coverIntegrityPct = Math.max(0, st.coverIntegrityPct - integrityLoss);

    const softProbeAllowed = scr.probeFirstFailSafe && next.coverIntegrityPct > 0 && marginMiss <= 24 && !ev.forgedCaughtFlag;
    if (softProbeAllowed) {
      summary = `Rolled ${roll} > ${ev.passPct}%: PROBING FOLLOW-UP! Target notices small hesitation (-${integrityLoss}% Cover -> ${next.coverIntegrityPct}%, Cog Load ${next.cogLoadPct}%) — answer deeper or pivot!`;
    } else {
      next.status = 'blown';
      next.coverIntegrityPct = 0;
      summary = `Rolled ${roll} > ${ev.passPct}%: COVER BLOWN! Contradiction caught (${ev.forgedCaughtFlag ? 'Database ID Mismatch' : pre.blowbackNote}).`;
    }
  }

  next.lastRollOutcome = { roll, success, summary };
  const norm = normalizeDeceptionState(next);
  return { state: norm, evalRes: evaluateDeceptionScenario(norm) };
}
