/**
 * Standalone Interrogation & Intelligence Elicitation Solver (zero DOM).
 * Models HIG/PEACE cognitive rapport & Strategic Use of Evidence (SUE) vs. coercive pain/sleep
 * pressure (high talk rate vs. severe false-confession / fabricated-intel distortion).
 */

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export const INTERR_APPROACH_PRESETS = {
  peace_rapport: {
    key: 'peace_rapport',
    label: 'HIG / PEACE Rapport & Cognitive Interviewing (Zero Coercion)',
    hoursPerSession: 2.5,
    breakMod: 6,
    accuracyBonus: 24,
    falseConfMult: 0.25,
    resDropPerRound: 22,
    isCoercive: false,
    note: 'Open narrative recall preserves vivid memory & rejects false suggestions.'
  },
  sue_evidence: {
    key: 'sue_evidence',
    label: 'Strategic Use of Evidence (SUE — Hold Proof, Trap Contradictions)',
    hoursPerSession: 1.5,
    breakMod: 14,
    accuracyBonus: 28,
    falseConfMult: 0.20,
    resDropPerRound: 30,
    isCoercive: false,
    note: 'Let subject commit to false timeline first, then drop contradicting logs cleanly.'
  },
  good_bad_cop: {
    key: 'good_bad_cop',
    label: 'Good-Cop / Bad-Cop Contrast + Legal/Survival Exit Squeeze',
    hoursPerSession: 1.2,
    breakMod: 12,
    accuracyBonus: 4,
    falseConfMult: 0.90,
    resDropPerRound: 26,
    isCoercive: false,
    note: 'Contrasts steep consequence threat with sympathetic plea/safety escape.'
  },
  harsh_coercion: {
    key: 'harsh_coercion',
    label: 'Harsh Physical Coercion / Sleep & Stress Pressure (HIGH FALSE INTEL!)',
    hoursPerSession: 0.8,
    breakMod: 24,
    accuracyBonus: -36,
    falseConfMult: 2.85,
    resDropPerRound: 38,
    isCoercive: true,
    note: 'WARNING: Forces rapid talking yet floods answers with invented lies to stop pain!'
  }
};

export const INTERR_SUBJECT_PROFILES = {
  unwitting_bystander: {
    key: 'unwitting_bystander',
    label: 'Frightened Civilian / Peripheral Courier (Knows Almost Nothing!)',
    resMod: -22,
    maxTrueKnowledgePct: 35,
    uninformedFabricationRisk: 38
  },
  ordinary_fighter: {
    key: 'ordinary_fighter',
    label: 'Captured Regular Trooper / Gang Member (Tactical Knowledge)',
    resMod: 0,
    maxTrueKnowledgePct: 86,
    uninformedFabricationRisk: 14
  },
  trained_operative: {
    key: 'trained_operative',
    label: 'Trained Counter-Interrogation Operative (High-Value Intel)',
    resMod: 26,
    maxTrueKnowledgePct: 96,
    uninformedFabricationRisk: 8
  },
  fanatic_martyr: {
    key: 'fanatic_martyr',
    label: 'Hardened Fanatic / Ideological Officer',
    resMod: 38,
    maxTrueKnowledgePct: 98,
    uninformedFabricationRisk: 10
  }
};

export const INTERR_EVIDENCE_TIERS = {
  zero_evidence: { key: 'zero_evidence', label: 'Zero Hard Evidence (Pure Guessing / Bluff)', modPct: -12, accMod: -12 },
  circumstantial: { key: 'circumstantial', label: 'Circumstantial Photos / Prisoner Statements', modPct: 4, accMod: 4 },
  solid_dossier: { key: 'solid_dossier', label: 'Captured Orders / Intercepted Comms / Physical Proof', modPct: 20, accMod: 18 }
};

export const INTERR_SCENARIO_PRESETS = {
  sue_captured_scout: {
    key: 'sue_captured_scout',
    label: 'HIG / SUE Debrief of Captured Recon Scout with Intercepted Logs',
    sceneName: 'Captured Recon Team SUE Session',
    notes: 'Solid captured radio log + SUE evidence withholding collapses alibi while protecting intel accuracy.',
    approach: 'sue_evidence',
    subject: 'ordinary_fighter',
    evidence: 'solid_dossier',
    interpreterBarrier: false,
    subjectWounded: false,
    timeUrgent: false
  },
  torture_false_confession: {
    key: 'torture_false_confession',
    label: 'Harsh Coercion on Unwitting Bystander (False-Confession Trap!)',
    sceneName: 'Desperate Harsh Questioning',
    notes: 'Subject knows almost nothing yet cries out plausible bogus coordinates under pain!',
    approach: 'harsh_coercion',
    subject: 'unwitting_bystander',
    evidence: 'zero_evidence',
    interpreterBarrier: false,
    subjectWounded: true,
    timeUrgent: true
  },
  rapport_defector: {
    key: 'rapport_defector',
    label: 'PEACE Rapport Interview of Nervous Quartermaster / Defector',
    sceneName: 'Safe-House Rapport Debrief',
    notes: 'Building safety & quiet cognitive recall yields rich accurate supply route & code intel.',
    approach: 'peace_rapport',
    subject: 'ordinary_fighter',
    evidence: 'circumstantial',
    interpreterBarrier: false,
    subjectWounded: false,
    timeUrgent: false
  },
  hardened_officer: {
    key: 'hardened_officer',
    label: 'Good-Cop/Bad-Cop Against Trained Counter-Intel Officer',
    sceneName: 'Captured Signal Officer Session',
    notes: 'Trained subject resists threats well; requires hard evidence & patient multi-session erosion.',
    approach: 'good_bad_cop',
    subject: 'trained_operative',
    evidence: 'circumstantial',
    interpreterBarrier: false,
    subjectWounded: false,
    timeUrgent: true
  }
};

export function createDefaultInterrogationState() {
  const p = INTERR_SCENARIO_PRESETS.sue_captured_scout;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    approach: p.approach,
    subject: p.subject,
    evidence: p.evidence,
    interpreterBarrier: p.interpreterBarrier,
    subjectWounded: p.subjectWounded,
    subjectSoiledDeprived: false,
    timeUrgent: p.timeUrgent,
    interrogatorSkill: 6,
    resistancePct: 100,
    sessionsCount: 0,
    hoursSpent: 0,
    status: 'active', // active | verified_intel | false_confession
    lastRollOutcome: null
  };
}

export function normalizeInterrogationState(raw) {
  const def = createDefaultInterrogationState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const status = ['active', 'verified_intel', 'false_confession'].includes(raw.status) ? raw.status : 'active';
  return {
    preset: (raw.preset === 'custom' || INTERR_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    approach: INTERR_APPROACH_PRESETS[raw.approach] ? raw.approach : def.approach,
    subject: INTERR_SUBJECT_PROFILES[raw.subject] ? raw.subject : def.subject,
    evidence: INTERR_EVIDENCE_TIERS[raw.evidence] ? raw.evidence : def.evidence,
    interpreterBarrier: Boolean(raw.interpreterBarrier),
    subjectWounded: Boolean(raw.subjectWounded),
    subjectSoiledDeprived: Boolean(raw.subjectSoiledDeprived),
    timeUrgent: Boolean(raw.timeUrgent),
    interrogatorSkill: num(raw.interrogatorSkill, def.interrogatorSkill, 1, 10),
    resistancePct: Math.round(num(raw.resistancePct, 100, 0, 100)),
    sessionsCount: Math.max(0, Math.round(Number(raw.sessionsCount) || 0)),
    hoursSpent: Math.max(0, round1(Number(raw.hoursSpent) || 0)),
    status,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateInterrogationScenario(rawState) {
  const st = normalizeInterrogationState(rawState);
  const app = INTERR_APPROACH_PRESETS[st.approach];
  const sub = INTERR_SUBJECT_PROFILES[st.subject];
  const evi = INTERR_EVIDENCE_TIERS[st.evidence];

  const langPen = st.interpreterBarrier ? 12 : 0;
  const woundTalkShift = st.subjectWounded ? (app.isCoercive ? 12 : -6) : 0;
  const hygieneTalkBoost = st.subjectSoiledDeprived ? 8 : 0;
  const hygieneAccPen = st.subjectSoiledDeprived ? 10 : 0;
  const rushPen = st.timeUrgent && !app.isCoercive ? 10 : 0;
  const erosionBonus = Math.round((100 - st.resistancePct) * 0.35);

  const rawBreak = 32 + st.interrogatorSkill * 4.6 + app.breakMod + evi.modPct + erosionBonus + woundTalkShift + hygieneTalkBoost - sub.resMod - langPen - rushPen;
  const breakTalkPct = Math.round(clamp(rawBreak, 5, 96));

  // Intel Accuracy when subject speaks: non-coercive + evidence = high accuracy; harsh pain + bystander = wild fabrication!
  const coercionDistort = Math.round(sub.uninformedFabricationRisk * app.falseConfMult * (st.subjectWounded && app.isCoercive ? 1.25 : 1.0));
  const rawAcc = 56 + st.interrogatorSkill * 2.4 + app.accuracyBonus + evi.accMod - coercionDistort - hygieneAccPen - (st.interpreterBarrier ? 10 : 0);
  const trueIntelPct = Math.round(clamp(rawAcc, 8, Math.min(97, sub.maxTrueKnowledgePct + 10)));
  const falseConfessionRiskPct = 100 - trueIntelPct;
  const netActionablePct = Math.round((breakTalkPct * trueIntelPct) / 100);

  let warningNote = app.note;
  if (app.isCoercive && falseConfessionRiskPct >= 55) {
    warningNote = `FALSE CONFESSION TRAP (${falseConfessionRiskPct}% Lies!): High pain/pressure forces ${st.subject === 'unwitting_bystander' ? 'uninformed victim' : 'subject'} to fabricate intel!`;
  } else if (st.approach === 'sue_evidence' && st.evidence === 'zero_evidence') {
    warningNote = 'SUE WITHOUT EVIDENCE: Strategic Use of Evidence loses punch when you have no real documents/logs to trap lies.';
  } else if (st.interpreterBarrier) {
    warningNote = 'INTERPRETER BARRIER (-12% Break / -10% Accuracy): Subtle idioms & rapport lose nuance through translation.';
  }

  let verdictLabel = 'Probing Subject';
  if (st.status === 'verified_intel') verdictLabel = 'True Intel Secured';
  else if (st.status === 'false_confession') verdictLabel = 'Bogus / False Confession';
  else if (app.isCoercive && falseConfessionRiskPct >= 55) verdictLabel = 'High Fabrication Risk';
  else if (netActionablePct >= 62) verdictLabel = 'High-Reliability Elicitation';
  else if (breakTalkPct < 28) verdictLabel = 'Stonewall Resistance';

  return {
    state: st,
    breakTalkPct,
    trueIntelPct,
    falseConfessionRiskPct,
    netActionablePct,
    warningNote,
    verdictLabel
  };
}

export function applyInterrogationRound(prevState, breakRollInput = null, truthRollInput = null) {
  const st = normalizeInterrogationState(prevState);
  const ev = evaluateInterrogationScenario(st);
  if (st.status !== 'active') {
    return { state: st, evalRes: ev };
  }

  const app = INTERR_APPROACH_PRESETS[st.approach];
  const roll = Number.isFinite(Number(breakRollInput)) && Number(breakRollInput) >= 1 && Number(breakRollInput) <= 100
    ? Math.round(Number(breakRollInput))
    : Math.floor(Math.random() * 100) + 1;
  const truthRoll = Number.isFinite(Number(truthRollInput)) && Number(truthRollInput) >= 1 && Number(truthRollInput) <= 100
    ? Math.round(Number(truthRollInput))
    : Math.floor(Math.random() * 100) + 1;

  const next = Object.assign({}, st, {
    sessionsCount: st.sessionsCount + 1,
    hoursSpent: round1(st.hoursSpent + app.hoursPerSession)
  });

  let summary = '';
  let broke = false;

  if (roll <= ev.breakTalkPct) {
    broke = true;
    next.resistancePct = 0;
    if (truthRoll <= ev.trueIntelPct) {
      next.status = 'verified_intel';
      summary = `Break ${roll} <= ${ev.breakTalkPct}% & Truth ${truthRoll} <= ${ev.trueIntelPct}%: VERIFIED TRUE INTEL! Subject divulges accurate codes/locations (${app.hoursPerSession}h session).`;
    } else {
      next.status = 'false_confession';
      summary = `Break ${roll} <= ${ev.breakTalkPct}% BUT Truth ${truthRoll} > ${ev.trueIntelPct}%: FALSE CONFESSION / BAD INTEL! Subject spilled plausible lies/fabricated details to escape pressure!`;
    }
  } else {
    const drop = Math.round(app.resDropPerRound * (st.evidence === 'solid_dossier' ? 1.2 : 1.0));
    next.resistancePct = Math.max(0, st.resistancePct - drop);
    summary = `Rolled ${roll} > ${ev.breakTalkPct}%: SUBJECT STALLS / HOLDS OUT! Wore resistance -${drop}% -> ${next.resistancePct}% remaining (+${app.hoursPerSession}h).`;
  }

  next.lastRollOutcome = { roll, truthRoll, broke, summary };
  const norm = normalizeInterrogationState(next);
  return { state: norm, evalRes: evaluateInterrogationScenario(norm) };
}
