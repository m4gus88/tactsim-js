/**
 * TypeScript declarations for `tactsim-engine` Browser-Game Simulation SDK.
 */

export type AnyRecord = Record<string, any>;

// --- Silhouettes & Off-Screen SVG Evaluators ---
export function setAssetBaseUrl(baseUrl?: string | null): void;
export function getAssetBaseUrl(): string;
export function loadSilhouetteSvg(specOrPosture?: string, aspect?: string): Promise<string>;
export function loadVehicleSilhouetteSvg(
  svgClass?: string,
  aspect?: string
): Promise<{ viewBox: string; markup: string; childrenNodes: Node[] }>;
export function mountVehicleSvgSpec(svgEl: SVGElement | null, spec: AnyRecord): void;
export function syncCustomSilhouettesRegistry(
  silMap?: AnyRecord,
  speciesFallbacks?: AnyRecord,
  vehicleFallbacks?: AnyRecord
): void;
export function parseAndSanitizeUploadedSvg(
  rawSvgText: string,
  mode?: 'target' | 'vehicle'
): { viewBox: string; markup: string; tagCount?: number };
export function clearSilhouetteEvaluators(): void;
export function getCachedSilhouetteEvaluator(pathPrefix?: string, aspect?: string): Promise<AnyRecord>;
export function evaluateCachedSilhouetteHit(
  evaluator: AnyRecord,
  combatant: AnyRecord,
  impactXCm: number,
  impactYCm: number
): {
  hitZone: string;
  hitLimb: string | null;
  zoneProfile: AnyRecord | null;
  anatomyHits: AnyRecord[];
  impactXCm: number;
  impactYCm: number;
};
export function getCachedVehicleEvaluator(svgClass?: string, aspect?: string): Promise<AnyRecord>;
export function evaluateCachedVehicleHit(
  evaluatorOrSvg: AnyRecord | SVGElement,
  svgXCm: number,
  svgYCm: number
): {
  hit: boolean;
  armorZone: AnyRecord | null;
  moduleHits: AnyRecord[];
  seatHits: AnyRecord[];
};

// --- Ballistics, Explosives & Terminal ---
export function simulateInternalBallistics(params: {
  weapon: AnyRecord;
  ammo: AnyRecord;
  tempC?: number;
}): AnyRecord;
export function computeAtmosphere(tempC: number, pressureHpa: number, humidityPct: number): AnyRecord;
export function solveExactBallisticHoldover(params: AnyRecord): AnyRecord;
export function simulateExternalBallistics(params: {
  shooter: AnyRecord;
  weapon: AnyRecord;
  ammo: AnyRecord;
  geometry: AnyRecord;
  environment?: AnyRecord;
  shot?: AnyRecord;
  rng?: () => number;
}): AnyRecord;
export function simulateBurstBallistics(params: AnyRecord): AnyRecord;
export function computeBurstShotCount(
  weapon: AnyRecord,
  fireMode?: string,
  customShotCount?: number,
  burstWindowSec?: number
): number;
export function buildTissueStack(params: AnyRecord): AnyRecord[];
export function simulateTerminalBallistics(params: AnyRecord): AnyRecord;
export function combineBurstTerminalResults(
  shotTerminals: AnyRecord[],
  blastOutcome?: AnyRecord | null,
  burnOutcome?: AnyRecord | null
): AnyRecord;
export function simulateGrenadeThrow(params: AnyRecord): AnyRecord;
export function simulateGrenadeLaunch(params: AnyRecord): AnyRecord;
export function evaluateBlastOnCombatant(params: AnyRecord): AnyRecord;
export function evaluateIncendiaryOnCombatant(params: AnyRecord): AnyRecord;
export function evaluateSightlineVisibility(params: AnyRecord): AnyRecord;
export function collectRayMapEvents(params: AnyRecord): AnyRecord[];

// --- Melee & Grappling ---
export const MELEE_GUARDS: AnyRecord;
export const MELEE_GRIP_MODES: AnyRecord;
export function getAvailableGripsForWeapon(weapon: AnyRecord): string[];
export function getStyleGuardLabel(guardKey: string, combatant?: AnyRecord | null, weapon?: AnyRecord | null): string;
export function getStyleGripLabel(gripKey: string, combatant?: AnyRecord | null, weapon?: AnyRecord | null): string;
export function evaluateLineVsGuard(params?: AnyRecord): AnyRecord;
export function setCombatantGuard(char: AnyRecord, opts?: AnyRecord): AnyRecord;
export function establishMeleeContact(opts?: AnyRecord): AnyRecord;
export function clearMeleeContact(charA: AnyRecord, charB?: AnyRecord | null): void;
export function getMeleeModeProfile(meleeWeapon: AnyRecord, attackMode?: string): AnyRecord;
export function computeMeleeKinematics(params: AnyRecord): AnyRecord;
export function computeMeleeProbabilities(params: AnyRecord): AnyRecord;
export function resolveMeleeExchange(params: AnyRecord): AnyRecord;
export function evaluateMeleeTerminal(params: AnyRecord): AnyRecord;

// --- Medical, Burns, Hazards & Physiology ---
export function createDefaultMedicalState(combatant?: AnyRecord | null): AnyRecord;
export function normalizeMedicalState(rawMed: AnyRecord, combatant?: AnyRecord | null): AnyRecord;
export function buildCombinedWoundSpec(params: {
  victimSummary?: AnyRecord | null;
  terminal?: AnyRecord | null;
  hitZone?: string | null;
  label?: string | null;
}): AnyRecord;
export function applyWoundSpecToCombatant(
  combatant: AnyRecord,
  spec: AnyRecord,
  rawRoll?: number | null,
  rng?: () => number,
  clockSec?: number,
  rawKdRoll?: number | null,
  applyOpts?: AnyRecord | null
): AnyRecord;
export function stepCombatantPhysiology(
  combatant: AnyRecord,
  dtSec: number,
  clockSec?: number,
  activityCtx?: AnyRecord | null
): AnyRecord;
export function computeEffectiveCapabilities(combatant: AnyRecord, dbOrCarried?: AnyRecord | null): AnyRecord;
export function buildEffectiveCombatant(combatant: AnyRecord, dbOrCarried?: AnyRecord | null): AnyRecord;
export function applyMedicalTreatment(combatant: AnyRecord, treatmentKey: string, active?: boolean): AnyRecord;
export function resolveSurvivalRoll(
  combatant: AnyRecord,
  careTier?: string,
  rawRoll?: number | null,
  rng?: () => number
): AnyRecord;
export const MAGIC_COST_MODES: AnyRecord;
export function getSpellDifficultyTierLabel(difficulty?: number): string;
export function computeSpellCastProfile(params?: AnyRecord): AnyRecord;
export function resolveMagicCast(params?: AnyRecord): AnyRecord;
export const GENERIC_PACING_MODS: AnyRecord;
export const GENERIC_TOOL_MODS: AnyRecord;
export function getDifficultyTierLabel(difficulty?: number): string;
export function evaluateGenericSkillCheck(params?: AnyRecord): AnyRecord;
export function resolveGenericSkillRoll(params?: AnyRecord, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const OUTFIT_STYLE_PRESETS: AnyRecord;
export const APPEARANCE_TRAIT_PRESETS: AnyRecord;
export const HYGIENE_TIERS: AnyRecord;
export const SCENT_PROFILE_PRESETS: AnyRecord;
export function getHygieneTierFromValues(hygienePct?: number, bloodstained?: boolean): AnyRecord;
export function resolveCombatantAppearance(combatant?: AnyRecord | null): AnyRecord;
export function deriveDeceptionPresentation(combatant?: AnyRecord | null): string;
export function deriveNegotiationPresentation(combatant?: AnyRecord | null): string;
export function deriveCoercionPresence(combatant?: AnyRecord | null): string;
export function deriveScentProfile(combatant?: AnyRecord | null): string;
export function washAndGroomCombatant(combatant?: AnyRecord | null, targetHygienePct?: number): AnyRecord | null;
export function createDefaultHackingState(): AnyRecord;
export function normalizeHackingState(raw?: AnyRecord | null): AnyRecord;
export function computeHashCrackMetrics(params?: AnyRecord): AnyRecord;
export function evaluateHackingScenario(rawState?: AnyRecord | null): AnyRecord;
export function applyHackingAttempt(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const SEC_SENSOR_TYPES: AnyRecord;
export const SEC_SUPERVISION_TIERS: AnyRecord;
export const SEC_BYPASS_METHODS: AnyRecord;
export const SEC_TARGET_PRESETS: AnyRecord;
export function createDefaultSecurityBypassState(): AnyRecord;
export function normalizeSecurityBypassState(raw?: AnyRecord | null): AnyRecord;
export function buildSecurityBypassPullFromScene(prevState: AnyRecord | null, combatant: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateSecurityBypassScenario(rawState?: AnyRecord | null): AnyRecord;
export function applySecurityBypassRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const SLEIGHT_MODES: AnyRecord;
export const SLEIGHT_ITEM_PROFILES: AnyRecord;
export const SLEIGHT_SEARCH_TIERS: AnyRecord;
export const SLEIGHT_SCENARIO_PRESETS: AnyRecord;
export function deriveSleightAppearanceBlend(combatant?: AnyRecord | null): string;
export function createDefaultSleightState(): AnyRecord;
export function normalizeSleightState(raw?: AnyRecord | null): AnyRecord;
export function buildSleightPullFromScene(prevState: AnyRecord | null, actor: AnyRecord | null, target?: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateSleightScenario(rawState?: AnyRecord | null): AnyRecord;
export function applySleightRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const SURV_MODES: AnyRecord;
export const SURV_PLATFORMS: AnyRecord;
export const SURV_TEAM_FORMATIONS: AnyRecord;
export const SURV_SCENARIO_PRESETS: AnyRecord;
export function deriveSurvAppearanceProfile(combatant?: AnyRecord | null): string;
export function createDefaultSurveillanceState(): AnyRecord;
export function normalizeSurveillanceState(raw?: AnyRecord | null): AnyRecord;
export function buildSurveillancePullFromScene(prevState: AnyRecord | null, actor: AnyRecord | null, target?: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateSurveillanceScenario(rawState?: AnyRecord | null): AnyRecord;
export function applySurveillanceDisguiseSwap(rawState?: AnyRecord | null): AnyRecord;
export function applySurveillanceLegRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const DIVING_MODES: AnyRecord;
export const DIVING_GAS_MIXES: AnyRecord;
export const DIVING_TANK_PRESETS: AnyRecord;
export const DIVING_SCENARIO_PRESETS: AnyRecord;
export function computeNdlMinutes(eadM: number): number;
export function createDefaultDivingState(): AnyRecord;
export function normalizeDivingState(raw?: AnyRecord | null): AnyRecord;
export function buildDivingPullFromScene(prevState: AnyRecord | null, combatant: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateDivingScenario(rawState?: AnyRecord | null): AnyRecord;
export function resolveDivingRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export function applyDivingOutcomeToCombatant(combatant: AnyRecord, rawState: AnyRecord, outcome?: AnyRecord | null): AnyRecord | null;
export const AIR_MODES: AnyRecord;
export const AIR_CANOPY_PRESETS: AnyRecord;
export const AIR_SCENARIO_PRESETS: AnyRecord;
export function createDefaultAirborneState(): AnyRecord;
export function normalizeAirborneState(raw?: AnyRecord | null): AnyRecord;
export function buildAirbornePullFromScene(prevState: AnyRecord | null, combatant: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateAirborneScenario(rawState?: AnyRecord | null): AnyRecord;
export function resolveAirborneRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export function applyAirborneOutcomeToCombatant(combatant: AnyRecord, rawState: AnyRecord, outcome?: AnyRecord | null): AnyRecord | null;
export const FORG_MODES: AnyRecord;
export const FORG_DISGUISE_TIERS: AnyRecord;
export const FORG_DOC_TYPES: AnyRecord;
export const FORG_SCENARIO_PRESETS: AnyRecord;
export function createDefaultForgeryState(): AnyRecord;
export function normalizeForgeryState(raw?: AnyRecord | null): AnyRecord;
export function buildForgeryPullFromScene(prevState: AnyRecord | null, actor: AnyRecord | null, inspector?: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateForgeryScenario(rawState?: AnyRecord | null): AnyRecord;
export function rollForgeryCraftPrep(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export function rollForgeryInspection(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const ANIMAL_MODES: AnyRecord;
export const ANIMAL_SPECIES_PROFILES: AnyRecord;
export const ANIMAL_TRAINING_TIERS: AnyRecord;
export const ANIMAL_STIMULI: AnyRecord;
export const ANIMAL_SCENARIO_PRESETS: AnyRecord;
export function createDefaultAnimalHandlingState(): AnyRecord;
export function normalizeAnimalHandlingState(raw?: AnyRecord | null): AnyRecord;
export function buildAnimalPullFromScene(prevState: AnyRecord | null, handler: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateAnimalHandlingScenario(rawState?: AnyRecord | null): AnyRecord;
export function resolveAnimalHandlingRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export function applyAnimalOutcomeToCombatant(combatant: AnyRecord, rawState: AnyRecord, outcome?: AnyRecord | null): AnyRecord | null;
export function evaluateFieldTreatmentCheck(params?: AnyRecord): AnyRecord;
export function resolveFieldTreatmentRoll(params?: AnyRecord, rawRoll?: number | null, rng?: () => number): AnyRecord;
export const CLINICAL_DISEASE_PROFILES: AnyRecord;
export const CLINICAL_THERAPY_TIERS: AnyRecord;
export const CLINICAL_DIAGNOSTIC_TIERS: AnyRecord;
export function createDefaultClinicalState(): AnyRecord;
export function normalizeClinicalState(raw?: AnyRecord | null): AnyRecord;
export function buildClinicalSnapshotFromCombatant(combatant: AnyRecord, prevState?: AnyRecord | null): AnyRecord;
export function evaluateClinicalScenario(rawState?: AnyRecord | null): AnyRecord;
export function resolveClinicalProcedureRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export function applyClinicalOutcomeToCombatant(combatant: AnyRecord, clinicalState: AnyRecord, outcome?: AnyRecord | null): AnyRecord | null;
export const DEMO_MODES: AnyRecord;
export const DEMO_MATERIALS: AnyRecord;
export const DEMO_EXPLOSIVES: AnyRecord;
export const DEMO_TAMPING: AnyRecord;
export const DEMO_FIRING_SYSTEMS: AnyRecord;
export const DEMO_COLLAPSE_PATTERNS: AnyRecord;
export const DEMO_SCENARIO_PRESETS: AnyRecord;
export function createDefaultDemolitionState(): AnyRecord;
export function normalizeDemolitionState(raw?: AnyRecord | null): AnyRecord;
export function buildDemolitionPullFromScene(prevState: AnyRecord | null, engineer: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateDemolitionScenario(rawState?: AnyRecord | null, environment?: AnyRecord | null): AnyRecord;
export function buildDemolitionBlastWoundSpec(rawState?: AnyRecord | null, environment?: AnyRecord | null, isPremature?: boolean): AnyRecord;
export function resolveDemolitionRoll(rawState?: AnyRecord | null, rawRoll?: number | null, environment?: AnyRecord | null, rng?: () => number): AnyRecord;
export function applyDemolitionOutcomeToCombatant(combatant: AnyRecord, rawState: AnyRecord, outcome?: AnyRecord | null, environment?: AnyRecord | null): AnyRecord | null;
export const EVA_MODES: AnyRecord;
export const EVA_SUIT_PRESETS: AnyRecord;
export const EVA_EXERTION_LEVELS: AnyRecord;
export const EVA_REPAIR_TOOLS: AnyRecord;
export const EVA_LIGHT_THERMAL: AnyRecord;
export const EVA_SCENARIO_PRESETS: AnyRecord;
export function createDefaultEvaState(): AnyRecord;
export function normalizeEvaState(raw?: AnyRecord | null): AnyRecord;
export function buildEvaPullFromScene(prevState: AnyRecord | null, astronaut: AnyRecord | null, db?: AnyRecord | null): AnyRecord;
export function evaluateEvaScenario(rawState?: AnyRecord | null): AnyRecord;
export function resolveEvaRoll(rawState?: AnyRecord | null, rawRoll?: number | null, rng?: () => number): AnyRecord;
export function applyEvaOutcomeToCombatant(combatant: AnyRecord, rawState: AnyRecord, outcome?: AnyRecord | null): AnyRecord | null;
export const NON_COMBAT_SKILL_CATALOG: AnyRecord;
export const NON_COMBAT_SKILL_KEYS: readonly string[];
export const CHARACTER_EXP_TIERS: AnyRecord;
export const CHARACTER_PROFESSIONS: AnyRecord;
export function sampleGaussian(rng?: () => number): number;
export function rollGaussianStat(mean?: number, sigma?: number, min?: number, max?: number, rng?: () => number): number;
export function createEmptyNonCombatSkills(): AnyRecord;
export function normalizeNonCombatSkills(raw?: AnyRecord | null): AnyRecord;
export function getEffectiveNonCombatSkill(combatant: AnyRecord | null, skillKey: string, db?: AnyRecord | null, fallbackRaw?: number): number;
export function rollRandomCharacterName(rng?: () => number): string;
export function rollCorrelatedBody(strength: number, endurance: number, rng?: () => number): { heightCm: number; massKg: number };
export function rollAppearanceTrait(rng?: () => number): string;
export function getProfessionsForGenre(genreProfile?: string, showAll?: boolean): AnyRecord[];
export function suggestGearForProfession(professionKey: string, db?: AnyRecord | null): AnyRecord;
export function generateCharacterDraft(opts?: AnyRecord): AnyRecord;
export function rerollCharacterDraftSection(draft: AnyRecord, section: string, db?: AnyRecord | null, rng?: () => number): AnyRecord;
export function buildCombatantFromDraft(draft: AnyRecord, db?: AnyRecord | null): AnyRecord;
export const ECONOMY_ERAS: AnyRecord;
export const ECONOMY_MARKETS: AnyRecord;
export const ECONOMY_QUALITIES: AnyRecord;
export const ECONOMY_CATEGORIES: AnyRecord;
export const ECONOMY_CATALOG: readonly AnyRecord[];
export function resolveEconomyEraFromSettings(settings?: AnyRecord | null): string;
export function formatEraCurrency(amount: number, eraKey?: string, customCurrency?: string): string;
export function formatWageReference(mwRatio: number): string;
export function estimateDbGearWageFraction(kind: string, item: AnyRecord, eraKey?: string): number;
export function buildLiveDbPriceEntries(db: AnyRecord | null, eraKey?: string): AnyRecord[];
export function createDefaultEconomyState(settings?: AnyRecord | null): AnyRecord;
export function normalizeEconomyState(raw?: AnyRecord | null, settings?: AnyRecord | null): AnyRecord;
export function evaluateEconomyCatalog(rawState?: AnyRecord | null, db?: AnyRecord | null, settings?: AnyRecord | null): AnyRecord;

// --- Vehicles, Powertrain, Ordnance & Chase ---
export function getVehicleArchetype(key: string): AnyRecord;
export function getEffectiveVehicleSpec(vehicleOrKey: AnyRecord | string): AnyRecord;
export function normalizeVehicleState(raw: AnyRecord, idx?: number): AnyRecord;
export function inspectVehicleDriveCheck(rawVehicle: AnyRecord, inputOpts?: AnyRecord): AnyRecord;
export function stepVehiclePhysics(
  rawVehicle: AnyRecord,
  inputOpts?: AnyRecord,
  env?: AnyRecord | null,
  dtSec?: number
): AnyRecord;
export function resolveVehicleImpactPhysics(params: AnyRecord): AnyRecord;
export function computeEngineTorqueNm(
  engineSpec: AnyRecord,
  rpm: number,
  throttle?: number,
  engineHealthPct?: number,
  stalled?: boolean,
  dynCtx?: AnyRecord | null
): number;
export function evaluateThermodynamicEngineAtRpm(
  pt: AnyRecord,
  rpm: number,
  opts?: AnyRecord
): AnyRecord;
export function computeEffectivePowertrainSpec(
  baseArch: AnyRecord,
  rawCustomSpec?: AnyRecord | null,
  env?: AnyRecord | null
): AnyRecord;
export function computeQuarterMilePerformance(
  effSpec: AnyRecord,
  curveSampleFn?: (engine: AnyRecord, rpm: number, throttle?: number) => number
): {
  zeroTo100Sec: number;
  zeroTo60MphSec: number;
  quarterMileSec: number;
  quarterMileTrapKmh: number;
  topSpeedKmh: number;
  powerToWeightHpTonne: number;
};
export function buildBallisticsAdapterForVehicleWeapon(weaponKey: string, ammoKey?: string | null): AnyRecord;
export function buildVehicleArmorProjectileFromShot(sourceAmmo: AnyRecord, impactVelocityMs: number): AnyRecord;
export function evaluateVehicleArmorHit(params: AnyRecord): AnyRecord;
export function resolveAndApplyVehicleHit(params: AnyRecord): AnyRecord;
export function queryVehicleSvgHit(
  svgEl: SVGElement | null,
  x: number,
  y: number
): { hit: boolean; armorZone: AnyRecord | null; moduleHits: AnyRecord[]; seatHits: AnyRecord[] };

// --- Data, Settings & Species ---
export const DEFAULT_DATABASE: AnyRecord;
export function normalizeGameSettings(raw: AnyRecord): AnyRecord;
export function syncGameSettings(raw: AnyRecord): AnyRecord;
export function getGameSettings(): AnyRecord;
export function getSpeciesSpec(combatantOrKey: AnyRecord | string): AnyRecord;
export function resolveSilhouetteKey(combatant: AnyRecord, overridePose?: string | null): AnyRecord;

// --- Namespaced Sub-SDKs ---
export const ballistics: AnyRecord;
export const melee: AnyRecord;
export const medical: AnyRecord;
export const vehicles: AnyRecord;
export const skills: AnyRecord;
export const silhouettes: AnyRecord;
export const data: AnyRecord;
