/**
 * tactsim-engine — Unified Browser-Game SDK Entrypoint.
 * Re-exports all physics, ballistics, melee, medical, vehicle, skill-solver, catalog,
 * and off-screen SVG silhouette hit evaluators without touching `localStorage` or app UI DOM.
 */

export * from './ballistics.js';
export {
  SWING_DIRECTIONS,
  MELEE_PREP_PRESETS,
  getMeleeModeProfile,
  computeMeleeKinematics,
  computeMeleeRecoverySec,
  computeMeleeProbabilities,
  resolveMeleeExchange,
  evaluateMeleeTerminal
} from '../melee.js';
export * from '../martial-arts.js';
export * from '../melee-exchange.js';
export * from '../grappling.js';
export * from '../movement.js';
export * from '../decision.js';
export * from './medical.js';
export * from './vehicles.js';
export * from './skills.js';
export * from './silhouettes.js';
export * from './data.js';

export * as ballistics from './ballistics.js';
export * as melee from './melee.js';
export * as medical from './medical.js';
export * as vehicles from './vehicles.js';
export * as skills from './skills.js';
export * as silhouettes from './silhouettes.js';
export * as data from './data.js';
