/**
 * Browser SVG Silhouette Asset Loader & Off-Screen Cached Hit Evaluators SDK.
 */

export {
  setAssetBaseUrl,
  getAssetBaseUrl,
  loadSilhouetteSvg,
  loadVehicleSilhouetteSvg,
  mountVehicleSvgSpec,
  parseTargetSilhouetteNodes,
  parseAndSanitizeUploadedSvg,
  normalizeCustomSilhouettesMap,
  syncCustomSilhouettesRegistry,
  onSilhouetteRegistryChange
} from '../loader.js';

export {
  ZONE_PRIORITY,
  silhouetteEvalCache,
  vehicleEvalCache,
  clearSilhouetteEvaluators,
  getCachedSilhouetteEvaluator,
  evaluateCachedSilhouetteHit,
  getCachedVehicleEvaluator,
  evaluateCachedVehicleHit
} from '../silhouette-eval.js';
