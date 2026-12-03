export {
  getShooterWeaponHeightM,
  getTargetImpactHeightM,
  resolveRelativeAspect,
  intersectObstacleRay,
  traceMapCoversForShot,
  collectRayMapEvents,
  evaluateLosCoverSummary,
  computeShooterTargetGeometry
} from './map/geometry.js';
export { renderTacticalMap } from './map/render.js';
export { syncMapSelectionBar, bindMapInteractions } from './map/interactions.js';
