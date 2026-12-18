/**
 * Medical Trauma, Vitals/ATLS, Burns, Conditions, Hazards, Stress, Survival & Magic SDK.
 */

export * from '../medical.js';
export {
  normalizeConditionEntry,
  normalizeConditionsList,
  addOrUpdateCondition,
  removeConditionById,
  stepConditionsOverHours,
  computeConditionsAggregate
} from '../conditions.js';
export {
  createDefaultFatigueState,
  normalizeFatigueState,
  applyFatiguePresetToState,
  setFatigueValuesOnState,
  triggerAdrenalineOnState,
  computeExertionImpulseCost,
  applyExertionToMedicalState,
  stepFatigueAndAdrenaline,
  computeFatigueCapabilities
} from '../fatigue.js';
export * from '../burns.js';
export * from '../hazards.js';
export * from '../stress.js';
export * from '../survival.js';
export * from '../physique.js';
export * from '../inventory.js';
export * from '../magic.js';
