import { classifyActionDomain } from './inventory.js';
import { computeEffectiveCapabilities } from './medical.js';
import { getGameSettings } from './settings.js';

export const DECISION_CONTEXT_PRESETS = {
  replan: {
    key: 'replan',
    label: 'Combat Re-Plan (Standard)',
    shortLabel: 'Re-Plan',
    baseSec: 0.40
  },
  continuation: {
    key: 'continuation',
    label: 'Drill / Continuation (Reflex)',
    shortLabel: 'Drill',
    baseSec: 0.15
  },
  surprise: {
    key: 'surprise',
    label: 'Sudden Contact / Surprise',
    shortLabel: 'Surprise',
    baseSec: 1.15
  },
  none: {
    key: 'none',
    label: 'Instant (Skip Decision Time)',
    shortLabel: 'Instant',
    baseSec: 0.0
  }
};

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

/**
 * Normalize a combatant's active OODA decision gate object (or null).
 */
export function normalizeDecisionState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const dur = Number.isFinite(raw.duration) && raw.duration > 0 ? raw.duration : 0;
  const elp = Number.isFinite(raw.elapsed) && raw.elapsed >= 0 ? raw.elapsed : 0;
  if (dur <= 0 || elp >= dur - 0.0005) return null;
  const ctx = DECISION_CONTEXT_PRESETS[raw.context] ? raw.context : 'replan';
  return {
    id: raw.id || ('dec_' + Math.random().toString(36).slice(2, 8)),
    context: ctx,
    label: String(raw.label || ('Decide (' + (DECISION_CONTEXT_PRESETS[ctx]?.shortLabel || 'Re-Plan') + ')')),
    duration: Math.round(dur * 100) / 100,
    elapsed: Math.round(elp * 1000) / 1000,
    complexity: Number.isFinite(raw.complexity) ? raw.complexity : 1.0,
    skillUsed: Number.isFinite(raw.skillUsed) ? raw.skillUsed : 5.0,
    domainLabel: String(raw.domainLabel || 'Tactical'),
    isDualTrack: Boolean(raw.isDualTrack)
  };
}

/**
 * Evaluate Hick-Hyman sequence complexity and action-appropriate skill
 * across both primary (`actionQueue`) and locomotion (`moveQueue`) tracks.
 */
export function computePlanComplexityAndSkill(combatant, actionQueue = [], moveQueue = [], caps = null) {
  const actList = Array.isArray(actionQueue) ? actionQueue : [];
  const mvList = Array.isArray(moveQueue) ? moveQueue : [];
  const c = caps || computeEffectiveCapabilities(combatant);

  const shootSkill = clamp(c.effectiveSkill ?? 5, 1, 10);
  const marksmanshipSkill = clamp(c.effectiveMarksmanship ?? c.effectiveSkill ?? 5, 1, 10);
  const archerySkill = clamp(c.effectiveArcherySkill ?? c.effectiveSkill ?? 5, 1, 10);
  const throwSkill = clamp(c.effectiveThrowSkill ?? c.effectiveSkill ?? 5, 1, 10);
  const meleeSkill = clamp(c.effectiveMeleeSkill ?? 5, 1, 10);
  const agi = clamp(c.effectiveAgility ?? 5, 1, 10);
  const tacticalSkill = Math.max(shootSkill, marksmanshipSkill, archerySkill, meleeSkill, throwSkill);
  const moveSkill = Math.round((tacticalSkill * 0.70 + agi * 0.30) * 10) / 10;

  let complexity = 0;
  let skillWeightSum = 0;
  let totalWeights = 0;
  const domainsSeen = new Set();

  let prevDom = null;
  actList.forEach((act, idx) => {
    const dom = classifyActionDomain(act);
    domainsSeen.add(dom);
    const sameRepeat = idx > 0 && dom === prevDom;
    let chunkMult = sameRepeat ? 0.50 : 1.0;
    const itemSkill = dom === 'shooting'
      ? shootSkill
      : dom === 'marksmanship'
        ? marksmanshipSkill
        : dom === 'archery'
          ? archerySkill
          : dom === 'throwing'
            ? throwSkill
            : dom === 'melee'
              ? meleeSkill
              : tacticalSkill;
    if (sameRepeat && itemSkill >= 7) chunkMult *= 0.80;
    const w = (dom === 'medical' ? 1.15 : 1.0) * chunkMult;
    complexity += w;
    skillWeightSum += itemSkill * w;
    totalWeights += w;
    prevDom = dom;
  });

  let hasSprint = false;
  mvList.forEach((mv, idx) => {
    domainsSeen.add('movement');
    if (mv?.type === 'waypoint' && mv.pace === 'sprint') hasSprint = true;
    const baseW = mv?.type === 'waypoint' ? (idx === 0 ? 0.85 : 0.45) : 0.45;
    complexity += baseW;
    skillWeightSum += moveSkill * baseW;
    totalWeights += baseW;
  });

  const isDualTrack = actList.length > 0 && mvList.length > 0;
  const relevantSkill = totalWeights > 0
    ? Math.round(clamp(skillWeightSum / totalWeights, 1, 10) * 10) / 10
    : tacticalSkill;

  if (isDualTrack) {
    // Moving and acting concurrently increases cognitive coordination load
    const baseCoord = hasSprint ? 1.85 : 1.35;
    const expMitigation = clamp(1.22 - 0.045 * relevantSkill, 0.75, 1.18);
    complexity += baseCoord * expMitigation;
  }

  const labelParts = [];
  if (domainsSeen.has('shooting')) labelParts.push('Shoot');
  if (domainsSeen.has('marksmanship')) labelParts.push('Marks');
  if (domainsSeen.has('archery')) labelParts.push('Archery');
  if (domainsSeen.has('throwing')) labelParts.push('Throw');
  if (domainsSeen.has('melee')) labelParts.push('Melee');
  if (domainsSeen.has('medical')) labelParts.push('Medical');
  if (domainsSeen.has('general')) labelParts.push('Action');
  if (domainsSeen.has('movement')) labelParts.push('Move');

  return {
    complexity: Math.round(complexity * 100) / 100,
    relevantSkill,
    isDualTrack,
    domainLabel: labelParts.join(' + ') || 'Tactical'
  };
}

/**
 * Compute an OODA / Hick-Hyman decision duration and state object for a queued plan.
 */
export function computeDecisionTimeSpec({
  combatant,
  actionQueue = null,
  moveQueue = null,
  context = 'replan',
  environment = null,
  db = null
} = {}) {
  const ctxKey = DECISION_CONTEXT_PRESETS[context] ? context : 'replan';
  const preset = DECISION_CONTEXT_PRESETS[ctxKey];
  if (!combatant || ctxKey === 'none' || preset.baseSec <= 0) return null;

  const rawActs = Array.isArray(actionQueue) ? actionQueue : (combatant.actionQueue || []);
  const acts = rawActs.filter((a) => !a?.meleeReaction);
  const moves = Array.isArray(moveQueue) ? moveQueue : (combatant.moveQueue || []);
  if (acts.length === 0 && moves.length === 0) return null;

  const caps = computeEffectiveCapabilities(combatant, db);
  if (!caps.canAct) return null;

  const { complexity, relevantSkill, isDualTrack, domainLabel } = computePlanComplexityAndSkill(combatant, acts, moves, caps);

  // Hick-Hyman slope (s/bit) shrinks smoothly with higher skill in the queued actions
  const slopeSec = 1.05 * Math.pow(0.84, relevantSkill - 1);
  const hickSec = slopeSec * Math.log2(1 + Math.max(0.25, complexity));

  // Poor ambient visibility/fog lengthens Observe/Orient before acting (reduced if wearing optic)
  let visMult = 1.0;
  if (environment) {
    const amb = environment.ambientLight || 'daylight';
    const hasOptic = Boolean(combatant.visionOptic && combatant.visionOptic !== 'none');
    let ambPen = amb === 'pitch_dark' ? 0.45 : amb === 'starlight' ? 0.30 : amb === 'twilight' ? 0.14 : 0;
    if (hasOptic) ambPen *= 0.25;
    const visM = Number.isFinite(environment.visibilityM) ? environment.visibilityM : 5000;
    const fogPen = visM < 100 ? clamp((100 - visM) / 100, 0, 1) * 0.28 : 0;
    visMult = 1 + ambPen + fogPen;
  }

  const spO2 = combatant.medical?.vitals?.spO2Pct ?? 98;
  const hypoxiaAdd = spO2 < 90 ? clamp((90 - spO2) * 0.025, 0, 0.35) : 0;
  const medAddSec = (caps.reactDelayAddSec || 0) + hypoxiaAdd;

  const gs = getGameSettings();
  const pace = Math.max(0.25, gs?.actionPaceScale ?? 1.0);
  const duration = Math.round(clamp(((preset.baseSec + hickSec) * visMult + medAddSec) / pace, 0.15, 8.0) * 100) / 100;

  return {
    id: 'dec_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    context: ctxKey,
    label: 'Decide (' + preset.shortLabel + ')',
    duration,
    elapsed: 0.0,
    complexity,
    skillUsed: relevantSkill,
    domainLabel,
    isDualTrack
  };
}
