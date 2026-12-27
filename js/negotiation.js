/**
 * Standalone Negotiation & Bargaining Solver (zero DOM).
 * Evaluates BATNA/ZOPA overlap & impasse gaps, asymmetric leverage, urgency/deadlines,
 * trust baseline, hardball walk-away risk, and multi-round concession/patience dynamics.
 */

import { NEG_PRESENTATION_PRESETS } from './appearance.js';
export { NEG_PRESENTATION_PRESETS };

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function fmtNum(val) {
  const n = Number(val) || 0;
  return Number.isInteger(n) ? String(n) : String(round1(n));
}

export const NEG_DIRECTIONS = {
  lower_better: { key: 'lower_better', label: 'Lower is Better for Us (Haggle Down Price / Ransom / Demand)' },
  higher_better: { key: 'higher_better', label: 'Higher is Better for Us (Sell Salvage / Pay / Hostage Release)' }
};

export const NEG_BATNA_TIERS = {
  desperate: { key: 'desperate', label: 'Desperate / Zero Backup (Walk Away = Severe Harm)', powerScore: -24 },
  weak: { key: 'weak', label: 'Weak Alternative (Costly / Slow Backup)', powerScore: -10 },
  solid: { key: 'solid', label: 'Solid Alternative (Other Seller / Buyer Available)', powerScore: 6 },
  dominant: { key: 'dominant', label: 'Strong Leverage (Easy Walk-Away / Monopoly)', powerScore: 22 }
};

export const NEG_URGENCY_PRESETS = {
  we_hurry: { key: 'we_hurry', label: 'We Are Under Deadline (-14% Leverage, Fast Drain)', modPct: -14, concedeRatio: 0.22, patienceDrainAdd: 8 },
  mutual_calm: { key: 'mutual_calm', label: 'Symmetric / Unhurried Stakes (Balanced)', modPct: 0, concedeRatio: 0.36, patienceDrainAdd: 0 },
  they_hurry: { key: 'they_hurry', label: 'Counterpart Under Pressure (+14% Leverage, Faster Concessions)', modPct: 14, concedeRatio: 0.52, patienceDrainAdd: -4 }
};

export const NEG_TRUST_PRESETS = {
  hostile: { key: 'hostile', label: 'Hostile / Bad History (-22% Trust, High Walk Risk)', modPct: -22, walkRiskAdd: 18, patienceLossMult: 1.55 },
  wary: { key: 'wary', label: 'Wary Strangers / Wasteland Caution (-6%)', modPct: -6, walkRiskAdd: 6, patienceLossMult: 1.15 },
  professional: { key: 'professional', label: 'Professional / Fair Trade Norm (+8%)', modPct: 8, walkRiskAdd: 0, patienceLossMult: 0.85 },
  allied: { key: 'allied', label: 'Trusted Ally / Repeat Partner (+20%)', modPct: 20, walkRiskAdd: -8, patienceLossMult: 0.55 }
};

export const NEG_TACTIC_PRESETS = {
  firm_anchor: {
    key: 'firm_anchor',
    label: 'Firm Anchoring + Measured Reciprocity',
    modPct: 6,
    concedeShift: 0.08,
    walkRiskAdd: 6,
    patienceLoss: 14,
    note: 'Holds near favorable ZOPA bound; yields slowly only when matched.'
  },
  split_fair: {
    key: 'split_fair',
    label: 'Split-the-Difference / Fair Compromise',
    modPct: 14,
    concedeShift: 0.18,
    walkRiskAdd: -6,
    patienceLoss: 8,
    note: 'Low walk-away risk & high acceptance rate near midpoint of ZOPA.'
  },
  integrative_bundle: {
    key: 'integrative_bundle',
    label: 'Integrative Pie-Expand (+Non-Cash Sweetener / Favor)',
    modPct: 16,
    concedeShift: 0.14,
    walkRiskAdd: -8,
    usesSweetener: true,
    patienceLoss: 7,
    note: 'Adds side-value (intel, repair, escort, goods) to bridge negative ZOPA impasses!'
  },
  hardball_ultimatum: {
    key: 'hardball_ultimatum',
    label: 'Hardball / Take-It-Or-Leave-It Ultimatum',
    modPct: -6,
    concedeShift: 0.24,
    walkRiskAdd: 28,
    patienceLoss: 34,
    note: 'Extracts huge surplus if our BATNA dominates—or blows up the deal fast!'
  }
};

export const NEG_SCENARIO_PRESETS = {
  ammo_dealer_haggle: {
    key: 'ammo_dealer_haggle',
    label: 'Haggle Down Arms Dealer for 5.56mm Case ($650–$950 ZOPA)',
    sceneName: 'Arms Dealer Ammunition Buy',
    notes: 'Buyer ceiling $950, dealer secret floor ~$680. Competing caravan tomorrow weakens dealer leverage.',
    stakeUnit: '$',
    direction: 'lower_better',
    ourOpening: 580,
    ourWalkLimit: 950,
    theirOpening: 1150,
    theirWalkLimit: 680,
    sweetenerValue: 120,
    ourBatna: 'solid',
    theirBatna: 'weak',
    urgency: 'they_hurry',
    trust: 'wary',
    tactic: 'firm_anchor'
  },
  checkpoint_bribe: {
    key: 'checkpoint_bribe',
    label: 'Corrupt Border Checkpoint Passage Bribe (Negative ZOPA Trap!)',
    sceneName: 'Checkpoint Safe-Passage Negotiation',
    notes: 'No cash ZOPA ($400 max vs $600 captain floor); switch to Integrative Bundle + Sweetener (e.g. spare medkit/intel) to close!',
    stakeUnit: '$',
    direction: 'lower_better',
    ourOpening: 250,
    ourWalkLimit: 400,
    theirOpening: 850,
    theirWalkLimit: 600,
    sweetenerValue: 260,
    ourBatna: 'weak',
    theirBatna: 'solid',
    urgency: 'we_hurry',
    trust: 'hostile',
    tactic: 'firm_anchor'
  },
  salvage_contract_sale: {
    key: 'salvage_contract_sale',
    label: 'Sell Rare Medical Gear & Salvage Crate (Seller Wants Higher)',
    sceneName: 'Clinic Quartermaster Salvage Sale',
    notes: 'Selling high-demand antibiotics & tools: minimum $1,100 vs clinic emergency ceiling ~$1,650.',
    stakeUnit: '$',
    direction: 'higher_better',
    ourOpening: 1850,
    ourWalkLimit: 1100,
    theirOpening: 950,
    theirWalkLimit: 1650,
    sweetenerValue: 150,
    ourBatna: 'solid',
    theirBatna: 'desperate',
    urgency: 'they_hurry',
    trust: 'professional',
    tactic: 'firm_anchor'
  },
  hostage_exchange: {
    key: 'hostage_exchange',
    label: 'Tense Raider Hostage Ransom (Hardball Escalation Risk)',
    sceneName: 'Outpost Prisoner Parley',
    notes: 'High hostility + hardball ultimatums drain patience sharply; walk-away ends talks.',
    stakeUnit: 'Ration Packs',
    direction: 'lower_better',
    ourOpening: 12,
    ourWalkLimit: 32,
    theirOpening: 50,
    theirWalkLimit: 24,
    sweetenerValue: 10,
    ourBatna: 'weak',
    theirBatna: 'solid',
    urgency: 'mutual_calm',
    trust: 'hostile',
    tactic: 'hardball_ultimatum'
  }
};

export function createDefaultNegotiationState() {
  const p = NEG_SCENARIO_PRESETS.ammo_dealer_haggle;
  return {
    preset: p.key,
    sceneName: p.sceneName,
    notes: p.notes,
    stakeUnit: p.stakeUnit,
    direction: p.direction,
    ourOpening: p.ourOpening,
    ourWalkLimit: p.ourWalkLimit,
    theirOpening: p.theirOpening,
    theirWalkLimit: p.theirWalkLimit,
    sweetenerValue: p.sweetenerValue,
    ourBatna: p.ourBatna,
    theirBatna: p.theirBatna,
    urgency: p.urgency,
    trust: p.trust,
    tactic: p.tactic,
    negotiatorSkill: 6,
    presentation: 'neat_neutral',
    visiblyImpaired: false,
    ourCurrentOffer: p.ourOpening,
    theirCurrentOffer: p.theirOpening,
    patiencePct: 100,
    roundsCount: 0,
    status: 'active', // active | agreed | walked
    agreedValue: null,
    lastRollOutcome: null
  };
}

export function normalizeNegotiationState(raw) {
  const def = createDefaultNegotiationState();
  if (!raw || typeof raw !== 'object') return def;
  const num = (v, fb, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? clamp(n, min, max) : fb;
  };
  const ourOpen = num(raw.ourOpening, def.ourOpening, 0, 1e7);
  const theirOpen = num(raw.theirOpening, def.theirOpening, 0, 1e7);
  const status = ['active', 'agreed', 'walked'].includes(raw.status) ? raw.status : 'active';
  return {
    preset: (raw.preset === 'custom' || NEG_SCENARIO_PRESETS[raw.preset]) ? raw.preset : def.preset,
    sceneName: String(raw.sceneName || def.sceneName).slice(0, 120),
    notes: String(raw.notes || ''),
    stakeUnit: String(raw.stakeUnit || '$').slice(0, 24),
    direction: NEG_DIRECTIONS[raw.direction] ? raw.direction : def.direction,
    ourOpening: ourOpen,
    ourWalkLimit: num(raw.ourWalkLimit, def.ourWalkLimit, 0, 1e7),
    theirOpening: theirOpen,
    theirWalkLimit: num(raw.theirWalkLimit, def.theirWalkLimit, 0, 1e7),
    sweetenerValue: num(raw.sweetenerValue, def.sweetenerValue, 0, 1e7),
    ourBatna: NEG_BATNA_TIERS[raw.ourBatna] ? raw.ourBatna : def.ourBatna,
    theirBatna: NEG_BATNA_TIERS[raw.theirBatna] ? raw.theirBatna : def.theirBatna,
    urgency: NEG_URGENCY_PRESETS[raw.urgency] ? raw.urgency : def.urgency,
    trust: NEG_TRUST_PRESETS[raw.trust] ? raw.trust : def.trust,
    tactic: NEG_TACTIC_PRESETS[raw.tactic] ? raw.tactic : def.tactic,
    negotiatorSkill: num(raw.negotiatorSkill, def.negotiatorSkill, 1, 10),
    presentation: NEG_PRESENTATION_PRESETS[raw.presentation] ? raw.presentation : def.presentation,
    visiblyImpaired: Boolean(raw.visiblyImpaired),
    ourCurrentOffer: num(raw.ourCurrentOffer, ourOpen, 0, 1e7),
    theirCurrentOffer: num(raw.theirCurrentOffer, theirOpen, 0, 1e7),
    patiencePct: Math.round(num(raw.patiencePct, 100, 0, 100)),
    roundsCount: Math.max(0, Math.round(Number(raw.roundsCount) || 0)),
    status,
    agreedValue: Number.isFinite(Number(raw.agreedValue)) ? Number(raw.agreedValue) : null,
    lastRollOutcome: raw.lastRollOutcome || null
  };
}

export function evaluateNegotiationScenario(rawState) {
  const st = normalizeNegotiationState(rawState);
  const ourB = NEG_BATNA_TIERS[st.ourBatna];
  const theirB = NEG_BATNA_TIERS[st.theirBatna];
  const urg = NEG_URGENCY_PRESETS[st.urgency];
  const tr = NEG_TRUST_PRESETS[st.trust];
  const tac = NEG_TACTIC_PRESETS[st.tactic];

  const isLower = st.direction === 'lower_better';
  const activeSweetener = tac.usesSweetener ? st.sweetenerValue : 0;

  // Effective counterpart walk-away limit shifts favorably if integrative bundle adds side-value
  const effTheirLimit = isLower
    ? Math.max(0, st.theirWalkLimit - activeSweetener)
    : st.theirWalkLimit + activeSweetener;

  const rawZopaSpan = isLower
    ? (st.ourWalkLimit - st.theirWalkLimit)
    : (st.theirWalkLimit - st.ourWalkLimit);

  const zopaSpan = isLower
    ? (st.ourWalkLimit - effTheirLimit)
    : (effTheirLimit - st.ourWalkLimit);

  const hasZopa = zopaSpan >= 0;
  const zopaLow = hasZopa ? round1(Math.min(st.ourWalkLimit, effTheirLimit)) : null;
  const zopaHigh = hasZopa ? round1(Math.max(st.ourWalkLimit, effTheirLimit)) : null;
  const liveGap = round1(Math.abs(st.theirCurrentOffer - st.ourCurrentOffer));

  // Leverage asymmetry & persuasion difficulty
  const netLeverageMod = Math.round((ourB.powerScore - theirB.powerScore) * 0.75);
  const impairPen = st.visiblyImpaired ? 14 : 0;
  const impassePen = !hasZopa ? clamp(Math.round(Math.abs(zopaSpan) / Math.max(10, st.ourWalkLimit || 100) * 45 + 22), 20, 62) : 0;

  // Check if current ask insults beyond 25% outside their limit
  const anchorStretch = isLower
    ? Math.max(0, effTheirLimit - st.ourCurrentOffer) / Math.max(1, effTheirLimit)
    : Math.max(0, st.ourCurrentOffer - effTheirLimit) / Math.max(1, effTheirLimit);
  const extremeAnchorPen = anchorStretch > 0.35 ? Math.round(clamp((anchorStretch - 0.35) * 28, 0, 22)) : 0;

  const pres = NEG_PRESENTATION_PRESETS[st.presentation] || NEG_PRESENTATION_PRESETS.neat_neutral;
  const rawRoundPct = 42 + st.negotiatorSkill * 4.8 + netLeverageMod + urg.modPct + tr.modPct + tac.modPct + pres.modPct - impairPen - impassePen - extremeAnchorPen;
  const roundSuccessPct = (st.status === 'walked' || !hasZopa)
    ? (st.status === 'walked' ? 0 : Math.round(clamp(rawRoundPct, 4, 34)))
    : Math.round(clamp(rawRoundPct, 8, 96));

  // Walk-away snap probability on pushed failure / hardball
  const walkAwayRiskPct = Math.round(clamp(
    8 + tr.walkRiskAdd + tac.walkRiskAdd + pres.walkRiskAdd + (theirB.powerScore > 0 ? 10 : 0) + (extremeAnchorPen * 0.8) + ((100 - st.patiencePct) * 0.35),
    2,
    88
  ));

  // Target equilibrium inside ZOPA if closed by us
  const leverageShare = clamp(0.50 + (netLeverageMod + urg.modPct + (st.negotiatorSkill - 5) * 4) / 140, 0.15, 0.90);
  const estEquilibrium = hasZopa
    ? round1(isLower ? (st.ourWalkLimit - zopaSpan * leverageShare) : (st.ourWalkLimit + zopaSpan * leverageShare))
    : null;

  // Surplus captured if agreed or at current counter
  let surplusCapturedPct = null;
  if (st.status === 'agreed' && st.agreedValue !== null && hasZopa && zopaSpan > 0) {
    const cap = isLower ? (st.ourWalkLimit - st.agreedValue) : (st.agreedValue - st.ourWalkLimit);
    surplusCapturedPct = Math.round(clamp((cap / zopaSpan) * 100, 0, 100));
  }

  let canAcceptTheirOffer = false;
  if (st.status === 'active') {
    canAcceptTheirOffer = isLower ? (st.theirCurrentOffer <= st.ourWalkLimit) : (st.theirCurrentOffer >= st.ourWalkLimit);
  }

  let strategicNote = tac.note;
  if (st.status === 'walked') strategicNote = 'COUNTERPART WALKED AWAY: Bargaining table collapsed — only new leverage or truce mediation reopens talks.';
  else if (!hasZopa) strategicNote = `NEGATIVE ZOPA (-${fmtNum(Math.abs(zopaSpan))} ${st.stakeUnit}): No price overlap! Use Integrative Bundle + Sweetener (${fmtNum(st.sweetenerValue)}) or improve BATNA!`;
  else if (rawZopaSpan < 0 && hasZopa) strategicNote = `SWEETENER BRIDGED IMPASSE (+${fmtNum(activeSweetener)} ${st.stakeUnit} bundle opened positive ZOPA [${fmtNum(zopaLow)}..${fmtNum(zopaHigh)}])!`;
  else if (st.visiblyImpaired) strategicNote = 'VISIBLY WOUNDED / EXHAUSTED: Counterpart reads desperation & stalls toward your walk-away limit!';

  let verdictLabel = 'Open ZOPA Margin';
  if (st.status === 'walked') verdictLabel = 'Talks Collapsed';
  else if (st.status === 'agreed') verdictLabel = 'Deal Closed';
  else if (!hasZopa) verdictLabel = 'Negative ZOPA (Impasse)';
  else if (walkAwayRiskPct >= 52 || st.patiencePct <= 30) verdictLabel = 'Volatile / Walk Risk';
  else if (roundSuccessPct >= 72) verdictLabel = 'Strong Closing Leverage';

  return {
    state: st,
    isLower,
    activeSweetener,
    effTheirLimit: round1(effTheirLimit),
    rawZopaSpan: round1(rawZopaSpan),
    zopaSpan: round1(zopaSpan),
    hasZopa,
    zopaLow,
    zopaHigh,
    liveGap,
    netLeverageMod,
    roundSuccessPct,
    walkAwayRiskPct,
    estEquilibrium,
    surplusCapturedPct,
    canAcceptTheirOffer,
    strategicNote,
    verdictLabel
  };
}

export function applyNegotiationRound(prevState, rollInput = null) {
  const st = normalizeNegotiationState(prevState);
  const ev = evaluateNegotiationScenario(st);
  if (st.status !== 'active') {
    return { state: st, evalRes: ev };
  }

  const roll = Number.isFinite(Number(rollInput)) && Number(rollInput) >= 1 && Number(rollInput) <= 100
    ? Math.round(Number(rollInput))
    : Math.floor(Math.random() * 100) + 1;

  const tac = NEG_TACTIC_PRESETS[st.tactic];
  const tr = NEG_TRUST_PRESETS[st.trust];
  const urg = NEG_URGENCY_PRESETS[st.urgency];
  const isLower = ev.isLower;

  const baseDrain = Math.round(clamp((tac.patienceLoss + urg.patienceDrainAdd) * tr.patienceLossMult, 5, 65));
  const next = Object.assign({}, st, { roundsCount: st.roundsCount + 1 });

  if (!ev.hasZopa) {
    // Without ZOPA overlap, pushing only slightly edges closer and drains patience rapidly
    next.patiencePct = Math.max(0, st.patiencePct - Math.round(baseDrain * 1.45));
    let summary = '';
    if (next.patiencePct === 0 || (roll > 85 && ev.walkAwayRiskPct >= 45)) {
      next.status = 'walked';
      summary = `Rolled ${roll} (No ZOPA): DEADLOCK SNAP! Counterpart walked away (-${Math.abs(ev.zopaSpan)} ${st.stakeUnit} impasse unbridgeable without sweetener/BATNA shift).`;
    } else {
      summary = `Rolled ${roll} (Negative ZOPA -${fmtNum(Math.abs(ev.zopaSpan))} ${st.stakeUnit}): Refused price — add a Package Sweetener or concede limit! Patience ${next.patiencePct}%.`;
    }
    next.lastRollOutcome = { roll, success: false, summary };
    const norm = normalizeNegotiationState(next);
    return { state: norm, evalRes: evaluateNegotiationScenario(norm) };
  }

  let summary = '';
  let success = false;
  const distLeft = Math.abs(st.theirCurrentOffer - ev.effTheirLimit);
  const isCloseGap = ev.liveGap <= Math.max(2, ev.zopaSpan * 0.22);

  if (roll <= ev.roundSuccessPct) {
    success = true;
    const isCrit = roll <= Math.max(8, Math.round(ev.roundSuccessPct * 0.22));
    // Strong win closes directly if gap small or crit inside ZOPA; else moves their offer substantially
    if (isCrit || isCloseGap || st.tactic === 'split_fair') {
      const targetVal = isCloseGap
        ? round1((st.ourCurrentOffer + st.theirCurrentOffer) / 2)
        : (ev.estEquilibrium ?? ev.effTheirLimit);
      // Respect hard limits on both sides
      const bounded = clamp(targetVal, ev.zopaLow, ev.zopaHigh);
      next.ourCurrentOffer = bounded;
      next.theirCurrentOffer = bounded;
      next.status = 'agreed';
      next.agreedValue = bounded;
      next.patiencePct = Math.max(10, st.patiencePct - Math.round(baseDrain * 0.3));
      const resAfter = evaluateNegotiationScenario(next);
      summary = `Rolled ${roll} <= ${ev.roundSuccessPct}%: DEAL STRUCK @ ${fmtNum(bounded)} ${st.stakeUnit}! (Captured ${resAfter.surplusCapturedPct ?? 50}% of ZOPA surplus${ev.activeSweetener > 0 ? `, incl. ${fmtNum(ev.activeSweetener)} bundle` : ''}).`;
    } else {
      const stepFrac = clamp(urg.concedeRatio + tac.concedeShift + (st.negotiatorSkill - 5) * 0.03, 0.22, 0.72);
      const concedeAmt = Math.max(1, round1(distLeft * stepFrac));
      next.theirCurrentOffer = isLower
        ? Math.max(ev.effTheirLimit, round1(st.theirCurrentOffer - concedeAmt))
        : Math.min(ev.effTheirLimit, round1(st.theirCurrentOffer + concedeAmt));
      // Mild reciprocal step on our side (1/3 of theirs) unless hardball
      if (st.tactic !== 'hardball_ultimatum') {
        const ourStep = round1(concedeAmt * 0.30);
        next.ourCurrentOffer = isLower
          ? Math.min(st.ourWalkLimit, round1(st.ourCurrentOffer + ourStep))
          : Math.max(st.ourWalkLimit, round1(st.ourCurrentOffer - ourStep));
      }
      next.patiencePct = Math.max(5, st.patiencePct - Math.round(baseDrain * 0.65));
      summary = `Rolled ${roll} <= ${ev.roundSuccessPct}%: CONCESSION GAINED! Counterpart moved to ${fmtNum(next.theirCurrentOffer)} ${st.stakeUnit} (Our offer ${fmtNum(next.ourCurrentOffer)}, Patience ${next.patiencePct}%).`;
    }
  } else {
    next.patiencePct = Math.max(0, st.patiencePct - baseDrain);
    const snapRoll = roll >= (100 - Math.round(ev.walkAwayRiskPct * 0.35));
    if (next.patiencePct === 0 || (snapRoll && st.tactic === 'hardball_ultimatum')) {
      next.status = 'walked';
      summary = `Rolled ${roll} > ${ev.roundSuccessPct}%: COUNTERPART WALKED AWAY! Exhausted patience (${next.patiencePct}%) on hardball/stalled talks.`;
    } else {
      // Failed press forces small concession from us or stalls completely
      const smallGive = round1(Math.max(1, ev.liveGap * 0.10));
      next.theirCurrentOffer = st.theirCurrentOffer;
      summary = `Rolled ${roll} > ${ev.roundSuccessPct}%: COUNTERPART HOLDS FIRM at ${fmtNum(st.theirCurrentOffer)} ${st.stakeUnit}! Demands ~${fmtNum(smallGive)} movement from us next turn (Patience ${next.patiencePct}%).`;
    }
  }

  next.lastRollOutcome = { roll, success, summary };
  const norm = normalizeNegotiationState(next);
  return { state: norm, evalRes: evaluateNegotiationScenario(norm) };
}

export function acceptTheirCurrentOffer(prevState) {
  const st = normalizeNegotiationState(prevState);
  const ev = evaluateNegotiationScenario(st);
  if (st.status !== 'active') return { state: st, evalRes: ev };

  const closedVal = st.theirCurrentOffer;
  const insideOurLimit = ev.isLower ? (closedVal <= st.ourWalkLimit) : (closedVal >= st.ourWalkLimit);
  const next = normalizeNegotiationState(Object.assign({}, st, {
    ourCurrentOffer: closedVal,
    status: 'agreed',
    agreedValue: closedVal,
    lastRollOutcome: {
      roll: 0,
      success: insideOurLimit,
      summary: insideOurLimit
        ? `ACCEPTED COUNTER-OFFER @ ${fmtNum(closedVal)} ${st.stakeUnit} (Clean close inside our ${fmtNum(st.ourWalkLimit)} BATNA limit).`
        : `DESPERATION DEAL @ ${fmtNum(closedVal)} ${st.stakeUnit} — EXCEEDS our ${fmtNum(st.ourWalkLimit)} walk-away limit!`
    }
  }));
  return { state: next, evalRes: evaluateNegotiationScenario(next) };
}
