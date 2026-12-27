/**
 * AI Full Encounter & Scene Setup Engine (zero DOM).
 * Uses Gemini structured JSON output to build complete combat or vehicle chase scenes
 * tailored to active Campaign Genre & Realism Settings: atmosphere, 2D map obstacles/terrain/objects,
 * NPC combatants with gear/armor/skills/conditions/positions, custom gear, custom monsters (with SVGs),
 * and custom vehicles (with SVGs) — while strictly preserving selected Player Characters and all of their gear.
 */

import { DEFAULT_AI_MODEL, sanitizeAiEntry } from './ai-fill.js';
import { getGameSettings, GENRE_PROFILES, MEDICAL_ERA_SPECS } from './settings.js';
import { PROPELLANT_CLASSES } from './internal-ballistics.js';
import { COVER_MATERIALS, BODY_ARMOR_PRESETS, HELMET_PRESETS, syncArmorCatalog } from './terminal.js';
import { TERRAIN_PRESETS } from './terrain.js';
import { normalizeObstacleObject } from './cover-damage.js';
import {
  MAP_OBJECT_PRESETS,
  CHASE_OBJECT_PRESETS,
  TRAFFIC_DENSITY_PRESETS,
  TRAFFIC_FLOW_MODES,
  normalizeMapObject,
  normalizeChaseObject,
  populateTrafficPack
} from './map-objects.js';
import {
  ROAD_PRESETS,
  CHASE_OBSTACLE_PRESETS,
  normalizeChaseObstacle,
  normalizeChaseTerrain,
  sampleRoadPoseAtY
} from './vehicle-map.js';
import {
  SURFACE_TYPES,
  VEHICLE_ARCHETYPES,
  VEHICLE_MANEUVER_MODES,
  normalizeAngleDeg,
  normalizeVehicleArchetypeDef,
  normalizeVehicleState,
  setVehicleInstantSpeed,
  syncCustomVehicleArchetypes,
  getCustomVehicleFallbackMap,
  getAllVehicleArchetypes
} from './vehicles.js';
import {
  SPECIES_CATALOG,
  getAllSpeciesCatalog,
  normalizeSpeciesDef,
  normalizePostureForSpecies,
  normalizePhysiologyTraits,
  syncCustomSpeciesCatalog,
  getCustomSpeciesFallbackMap
} from './species.js';
import {
  MARTIAL_ARTS_CATALOG,
  MELEE_GUARDS,
  MELEE_GRIP_MODES,
  normalizeMartialArtsList
} from './martial-arts.js';
import { CONDITION_CATALOG, addOrUpdateCondition } from './conditions.js';
import { createDefaultMedicalState, recomputeVitalsSnapshot } from './medical.js';
import { normalizeEnergyShield } from './scifi.js';
import {
  parseAndSanitizeUploadedSvg,
  syncCustomSilhouettesRegistry
} from './loader.js';
import { normalizeNotesList } from './notebook.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function cleanNum(val, min, max, fallback, digits = null) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const c = clamp(n, min, max);
  if (digits === null) return c;
  const p = 10 ** digits;
  return Math.round(c * p) / p;
}

function cleanEnum(val, allowed, fallback) {
  return allowed.includes(val) ? val : fallback;
}

function slugKey(raw, prefix = 'custom', idx = 0) {
  const clean = String(raw || `${prefix}_${idx + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean || `${prefix}_${idx + 1}`;
}

const COVER_KEYS = Object.keys(COVER_MATERIALS);
const TERRAIN_KEYS = Object.keys(TERRAIN_PRESETS);
const MAP_OBJ_KEYS = Object.keys(MAP_OBJECT_PRESETS);
const CHASE_OBJ_KEYS = Object.keys(CHASE_OBJECT_PRESETS);
const CHASE_OBS_KEYS = Object.keys(CHASE_OBSTACLE_PRESETS);
const ROAD_KEYS = Object.keys(ROAD_PRESETS);
const SURFACE_KEYS = Object.keys(SURFACE_TYPES);
const TRAFFIC_DENS_KEYS = Object.keys(TRAFFIC_DENSITY_PRESETS);
const TRAFFIC_FLOW_KEYS = Object.keys(TRAFFIC_FLOW_MODES);
const MARTIAL_KEYS = Object.keys(MARTIAL_ARTS_CATALOG);
const GUARD_KEYS = Object.keys(MELEE_GUARDS);
const GRIP_KEYS = Object.keys(MELEE_GRIP_MODES);
const CONDITION_KEYS = Object.keys(CONDITION_CATALOG);
const PROPELLANT_KEYS = Object.keys(PROPELLANT_CLASSES);
const LIGHT_KEYS = ['daylight', 'overcast', 'twilight', 'moonlight', 'pitch_dark'];
const SPECIES_BASES = Object.keys(SPECIES_CATALOG);
const VEH_SIL_BASES = ['sedan', 'suv', 'truck', 'moto', 'humvee', 'mrap', 'apc', 'ifv', 'tank', 'hover', 'walker'];
const MANEUVER_KEYS = Object.keys(VEHICLE_MANEUVER_MODES);
const ALL_TARGET_ASPECTS = ['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left'];
const ALL_VEHICLE_ASPECTS = ['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left', 'top'];

/**
 * Sanitize an AI-generated inline SVG string safely in browser (`DOMParser`) or headless Node fallback.
 */
export function sanitizeAiSilhouetteSvg(rawSvg, mode = 'target') {
  const text = String(rawSvg || '').trim();
  if (!text || !text.includes('<svg')) return null;
  if (typeof DOMParser !== 'undefined') {
    try {
      return parseAndSanitizeUploadedSvg(text, mode);
    } catch {
      return null;
    }
  }
  // Headless Node fallback: strip script/foreignObject/event handlers and extract inner markup safely
  const cleaned = text
    .replace(/<(script|foreignObject|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
  const m = cleaned.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  if (!m || !m[1].trim()) return null;
  return {
    viewBox: mode === 'vehicle' ? '-300 -180 600 260' : '-150 -150 300 300',
    markup: m[1].trim()
  };
}

/**
 * Build a concise structured summary of current Campaign Settings, protected PCs, and existing catalogs
 * to guide Gemini so generated scenes respect genre rules and reuse existing database entries cleanly.
 */
export function buildAiEncounterContext(db, {
  playerCharacterIds = [],
  allowPositionPcs = true,
  allowCustomEntities = true
} = {}) {
  const gs = getGameSettings();
  const genreSpec = GENRE_PROFILES[gs.genreProfile] || GENRE_PROFILES.modern_realistic;
  const medEraSpec = MEDICAL_ERA_SPECS[gs.medicalEra] || MEDICAL_ERA_SPECS.modern;
  const pcIdSet = new Set(Array.isArray(playerCharacterIds) ? playerCharacterIds : []);

  const pcs = (db?.combatants || [])
    .filter((c) => pcIdSet.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      species: c.species || 'human',
      weaponId: c.weaponId || null,
      meleeWeaponId: c.meleeWeaponId || null,
      bodyArmor: c.bodyArmor || 'none',
      helmet: c.helmet || 'none',
      pos: c.pos ? { xM: c.pos.xM, yM: c.pos.yM, facingDeg: c.pos.facingDeg } : null,
      posture: c.posture || 'Standing'
    }));

  const summarize = (arr, limit = 30) => (Array.isArray(arr) ? arr.slice(0, limit).map((x) => `${x.id}:${x.name || x.label || x.id}`) : []);
  const allSpecies = Object.values(getAllSpeciesCatalog()).map((s) => `${s.key}:${s.shortLabel || s.label}`);
  const allVehArch = Object.values(getAllVehicleArchetypes()).map((v) => `${v.key}:${v.label}`);
  const bodyArmors = Object.entries(BODY_ARMOR_PRESETS).map(([k, a]) => `${k}:${a.label}`);
  const helmets = Object.entries(HELMET_PRESETS).map(([k, h]) => `${k}:${h.label}`);

  return {
    settings: {
      genreProfile: genreSpec.key,
      genreLabel: genreSpec.label,
      genreSummary: genreSpec.summary,
      medicalEra: medEraSpec.key,
      medicalEraLabel: medEraSpec.label,
      enabledFeatures: Object.assign({}, gs.enabledFeatures),
      multipliers: Object.assign({}, gs.multipliers)
    },
    protectedPlayerCharacters: pcs,
    allowPositionPcs: Boolean(allowPositionPcs),
    allowCustomEntities: Boolean(allowCustomEntities),
    catalogs: {
      weapons: summarize(db?.weapons, 35),
      ammo: summarize(db?.ammo, 45),
      meleeWeapons: summarize(db?.meleeWeapons, 35),
      shields: summarize(db?.shields, 20),
      bodyArmors: bodyArmors.slice(0, 25),
      helmets: helmets.slice(0, 20),
      species: allSpecies.slice(0, 25),
      vehicleArchetypes: allVehArch.slice(0, 25)
    }
  };
}

function buildEncounterJsonContractPrompt(allowCustomEntities = true) {
  const lines = [
    'OUTPUT FORMAT: Return ONE raw JSON object (no markdown fences, no commentary) with this exact structure:',
    '{',
    '  "sceneTitle": "Short 3-8 word title",',
    '  "sceneMode": "combat" | "vehicle_chase" (use "vehicle_chase" ONLY when user asks for a chase/convoy AND vehicles are enabled),',
    '  "briefing": "2-4 sentence GM tactical briefing",',
    '  "suggestedViewSpanM": 12..180,',
    `  "atmosphere": { "tempC": number, "pressureHpa": number, "humidityPct": 0..100, "windSpeedMs": number, "windFromDeg": 0..359, "ambientLight": one of [${LIGHT_KEYS.join(', ')}], "visibilityM": number, "rainIntensity": 0..1, "gravityG": 1.0 },`,
    '  "tacticalMap": {',
    `    "obstacles": [{ "label", "x1M", "y1M", "x2M", "y2M", "material": one of [${COVER_KEYS.join(', ')}], "thicknessMm", "heightTier": "low"|"medium"|"high", "obsKind": "wall"|"door" }],`,
    `    "terrainFeatures": [{ "label", "type": one of [${TERRAIN_KEYS.join(', ')}], "radiusM": 1.5..12, "pts": [{ "xM", "yM" }] }],`,
    `    "objects": [{ "label", "preset": one of [${MAP_OBJ_KEYS.join(', ')}], "xM", "yM", "rotationDeg", "scale" }],`,
    '    "smokeClouds": [{ "label", "xM", "yM", "baseRadiusM", "peakDensity" }]',
    '  },',
    '  "vehicleChase": null OR (ONLY if sceneMode === "vehicle_chase") {',
    `    "roadPreset": one of [${ROAD_KEYS.join(', ')}], "surfaceKey": one of [${SURFACE_KEYS.join(', ')}], "trafficDensity": one of [${TRAFFIC_DENS_KEYS.join(', ')}], "trafficFlow": one of [${TRAFFIC_FLOW_KEYS.join(', ')}], "trafficSpeedKmh": number,`,
    `    "obstacles": [{ "label", "preset": one of [${CHASE_OBS_KEYS.join(', ')}], "alongRoadYM", "lateralOffsetM", "lengthM", "angleRelRoadDeg" }],`,
    `    "terrainZones": [{ "label", "surfaceKey": one of [${SURFACE_KEYS.join(', ')}], "alongRoadYM", "lateralOffsetM", "radiusM" }],`,
    `    "objects": [{ "label", "preset": one of [${CHASE_OBJ_KEYS.join(', ')}], "alongRoadYM", "lateralOffsetM", "rotationDeg", "scale" }]`,
    '  },',
    '  "npcs": [{',
    `    "name", "species": existing species key or customMonsters[].refKey, "isMook": bool, "posture": "Standing"|"Crouched"|"Prone"|"Reared",`,
    '    "xM", "yM", "facingDeg", "heightCm", "massKg", "skill": 1..10, "marksmanship": 1..10, "archerySkill": 1..10, "meleeSkill": 1..10, "throwSkill": 1..10, "magicSkill": 1..10, "strength": 1..25, "agility": 1..14, "endurance": 1..14,',
    `    "martialArts": subset of [${MARTIAL_KEYS.join(', ')}], "guard": one of [${GUARD_KEYS.join(', ')}], "gripMode": one of [${GRIP_KEYS.join(', ')}],`,
    '    "weaponRef": existing weapon id or customWeapons[].refKey or "", "ammoRef": existing ammo id or customAmmo[].refKey or "",',
    '    "meleeWeaponRef": existing melee id or customMeleeWeapons[].refKey, "shieldRef": existing shield id or customShields[].refKey or "shd_none",',
    '    "bodyArmorRef": existing bodyArmor key or customArmors[].refKey or "none", "helmetRef": existing helmet key or customArmors[].refKey or "none",',
    '    "visionOptic": "none"|"nvg_gen3"|"thermal_mono"|"white_light", "energyShieldPreset": "none"|"light_personal"|"combat_rig"|"heavy_powered",',
    `    "conditions": [{ "conditionKey": one of [${CONDITION_KEYS.join(', ')}], "severity": "mild"|"moderate"|"severe" }],`,
    '    "traits": { "bloodless": bool, "painless": bool, "nonBreathing": bool, "stunImmune": bool, "regenPerHour": number },',
    '    "mountNpcName": optional exact name of a quadruped NPC in npcs[]',
    '  }],',
    `  "vehicles": [{ "name", "archetypeRef": existing vehicle archetype key or customVehicleArchetypes[].refKey, "faction": "friendly"|"hostile"|"neutral", "driverSkill": 1..10, "alongRoadYM", "lateralOffsetM", "speedKmh", "controlMode": one of [${MANEUVER_KEYS.join(', ')}], "driverNpcName": optional, "gunnerNpcName": optional }],`,
    '  "pcPositions": [{ "id": exact protected PC id, "xM", "yM", "facingDeg", "posture": "Standing"|"Crouched"|"Prone" }] (ONLY if allowPositionPcs is true; otherwise [])'
  ];

  if (allowCustomEntities) {
    lines.push(
      '  ,"customWeapons": [{ "refKey", "name", "weaponCategory": "firearm"|"bow"|"crossbow"|"launcher", "bowProfile": "longbow"|"recurve"|"compound"|"crossbow", "drawWeightLbs", "drawLengthIn", "braceHeightIn", "bowEfficiency", "virtualMassGrains", "sightHeightMm", "barrelLengthMm", "barrelTwistInches", "twistDirection": "right"|"left", "accuracyMoa", "massKg", "cyclicRpm", "magCapacity" }] (ONLY when missing from catalog),',
      `  "customAmmo": [{ "refKey", "name", "massGrains", "diameterMm", "lengthMm", "pelletCount", "boreDiameterMm", "wadMassGrains", "patternModifier", "ballisticCoefficient", "dragModel": "G1"|"G7"|"SPHERE"|"ARROW", "bulletType": "FMJ"|"OTM"|"JHP"|"AP"|"Pellet"|"Slug"|"Broadhead"|"Bodkin"|"FieldPoint", "tipAreaMm2", "bladeWidthMm", "caseCapacityGrH2O", "propellantMassGrains", "propellantClass": one of [${PROPELLANT_KEYS.join(', ')}] }],`,
      '  "customMeleeWeapons": [{ "refKey", "name", "era": "modern"|"ww2"|"1800s"|"historical"|"natural", "grip": "1h"|"2h", "massKg", "lengthM", "balancePct", "reachMinM", "reachMaxM", "parryRating", "swingDamageType": "none"|"cut"|"blunt", "swingContactLenCm", "thrustDamageType": "none"|"pierce"|"blunt", "thrustTipAreaMm2" }],',
      '  "customShields": [{ "refKey", "name", "era", "widthCm", "heightCm", "massKg", "parryBonus", "passiveCoverFrac", "cutDefeatJ", "pierceDefeatJ", "bluntDamping" }],',
      '  "customArmors": [{ "refKey", "name", "slot": "body"|"helmet", "era", "coversMode": "thorax"|"thorax_abd"|"thorax_abd_arms"|"full_body"|"head", "massKg", "thicknessMm", "rho", "ryieldMpa", "apFactor", "spitzerCut", "bfdScale", "cutDefeatJ", "pierceDefeatJ", "pierceTipFactor", "bluntDamping", "flashAtten", "sustainedFactor" }],',
      `  "customMonsters": [{ "refKey", "name", "shortLabel", "isAnimal": bool, "canShoot": bool, "silhouetteBase": one of [${SPECIES_BASES.join(', ')}], "heightCm", "massKg", "defaultStrength", "defaultAgility", "defaultEndurance", "defaultMeleeSkill", "walkSpeedMs", "tacticalSpeedMs", "sprintSpeedMs", "tokenColor", "defaultMeleeWeaponRef", "svgFront": "<svg viewBox=\\"-150 -150 300 300\\">...</svg>", "svgSide": "<svg viewBox=\\"-150 -150 300 300\\">...</svg>" }],`,
      `  "customVehicleArchetypes": [{ "refKey", "name", "category": "civilian"|"military", "silhouetteBase": one of [${VEH_SIL_BASES.join(', ')}], "massKg", "lengthM", "widthM", "heightM", "driveType": "fwd"|"rwd"|"awd"|"4wd"|"tracked"|"moto", "propulsionType": "wheeled"|"tracked"|"hover"|"walker", "fuelType": "gasoline"|"diesel"|"turbine"|"electric", "peakPowerKw", "peakTorqueNm", "frontArmorMm", "sideArmorMm", "rearArmorMm", "roofArmorMm", "svgSide": "<svg viewBox=\\"-300 -180 600 260\\">...</svg>", "svgFront": "<svg viewBox=\\"-300 -180 600 260\\">...</svg>" }]`
    );
  }
  lines.push('}');
  return lines.join('\n');
}

function stripJsonCodeFences(rawText) {
  const s = String(rawText || '').trim();
  if (s.startsWith('```')) {
    return s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  return s;
}

/**
 * Call Gemini REST API to generate a complete, settings-aware encounter/scene setup plan.
 * Uses `responseMimeType: 'application/json'` without an oversized constrained-decoding `responseSchema`
 * so complex scenes with custom gear, monsters, vehicles, and SVGs never hit Gemini's FSM state limit.
 */
export async function queryGeminiForEncounterSetup({
  apiKey,
  model = DEFAULT_AI_MODEL,
  prompt,
  db,
  playerCharacterIds = [],
  options = {},
  signal = null,
  timeoutMs = 75000,
  fetchImpl = fetch
}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanModel = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanKey) throw new Error('Enter and save a Gemini API key first.');
  if (!cleanPrompt) throw new Error('Describe the encounter or scene you want to set up.');

  const allowPositionPcs = options.allowPositionPcs !== false;
  const allowCustomEntities = options.allowCustomEntities !== false;
  const ctx = buildAiEncounterContext(db, {
    playerCharacterIds,
    allowPositionPcs,
    allowCustomEntities
  });
  const jsonContract = buildEncounterJsonContractPrompt(allowCustomEntities);

  const systemInstruction = [
    'You are a master tactical tabletop RPG encounter designer and physics modeler for tactsim-js.',
    'Coordinate frame for 2D Tactical Map: meters (xM East/West, yM North/South), facingDeg 0=+Y North, 90=+X East, 180=-Y South, 270=-X West.',
    'STRICT GENRE & SETTINGS COMPLIANCE: Obey the active Genre Profile, Medical Era, and enabledFeatures! For example, in Medieval/Fantasy mode do NOT give NPCs modern firearms, NVGs, or vehicles unless the user explicitly asks; in Modern Realistic mode do NOT invent energy shields or monsters unless requested; in Sci-Fi mode allow energy shields/sci-fi gear.',
    'STRICT PLAYER CHARACTER PROTECTION: Protected Player Characters are listed in context. NEVER recreate them in npcs[], NEVER alter their gear or stats. Position NPCs at tactically coherent distances/cover relative to the PCs. If allowPositionPcs is true, you may suggest clean starting coordinates for each protected PC id in pcPositions[]; otherwise leave pcPositions empty.',
    'CATALOG REUSE FIRST: Prefer existing weapon/ammo/melee/armor/species/vehicle IDs from the provided catalogs whenever they match the prompt. Only populate customWeapons, customAmmo, customMeleeWeapons, customShields, customArmors, customMonsters, or customVehicleArchetypes when the scene genuinely needs something missing; omit unused custom arrays to keep output compact and fast.',
    'SVG SILHOUETTE CONTRACT (only when creating customMonsters or customVehicleArchetypes):',
    '  - Monster SVGs: compact valid <svg viewBox="-150 -150 300 300"> with 4-8 primitive shapes. External shapes carry data-zone, data-depth-cm, data-skin-cm, data-fill-tissue ("muscle"). Internal organs live in <g data-layer="anatomy"> with data-organ, data-tissue, data-z-ranges.',
    '  - Vehicle SVGs: compact valid <svg viewBox="-300 -180 600 260"> with 4-8 shapes carrying data-armor-zone, data-material, data-thickness-mm, data-slope-deg, plus <g data-layer="internals"> with data-module ("engine"|"fuel"|"ammo"|"crew").',
    'Ensure obstacles/walls do not overlap combatant coordinates, leave doorways/corridors navigable, match ambientLight/weather to the prompt, and return strictly valid compact JSON.',
    '',
    jsonContract
  ].join('\n');

  const userText = [
    `USER SCENE REQUEST:\n${cleanPrompt}`,
    `\nACTIVE CAMPAIGN CONTEXT (JSON):\n${JSON.stringify(ctx)}`
  ].join('\n');

  const generationConfig = {
    temperature: 0.3,
    maxOutputTokens: 8192,
    responseMimeType: 'application/json'
  };
  // Disable lengthy default chain-of-thought on Gemini 2.5 Flash so full scenes return in ~5-15s instead of stalling
  const lowModel = cleanModel.toLowerCase();
  if (lowModel.includes('2.5-flash')) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  } else if (lowModel.includes('2.5-pro')) {
    generationConfig.thinkingConfig = { thinkingBudget: 1024 };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  let onExternalAbort = null;
  if (controller && signal) {
    if (signal.aborted) controller.abort();
    else {
      onExternalAbort = () => controller.abort();
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timerId = (controller && Number.isFinite(timeoutMs) && timeoutMs > 0)
    ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs)
    : null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;
  let resp;
  try {
    resp = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cleanKey
      },
      signal: controller ? controller.signal : undefined,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig
      })
    });
  } catch (err) {
    if (timedOut) {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s. Try a shorter prompt, uncheck custom SVGs, or verify your Gemini API key/model.`);
    }
    if (err?.name === 'AbortError') {
      throw new Error('Generation cancelled.');
    }
    throw new Error(`Network error contacting Gemini API: ${err?.message || err}`);
  } finally {
    if (timerId) clearTimeout(timerId);
    if (signal && onExternalAbort) signal.removeEventListener('abort', onExternalAbort);
  }

  let data = null;
  try {
    data = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }

  if (!resp.ok) {
    const errText = data?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API request failed: ${errText}`);
  }

  const cand = data?.candidates?.[0];
  const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
  const rawText = parts
    .filter((p) => p && !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  if (!rawText) {
    const fr = cand?.finishReason ? ` (finishReason: ${cand.finishReason})` : '';
    throw new Error(`Gemini returned an empty encounter setup response${fr}.`);
  }

  let parsed;
  try {
    parsed = JSON.parse(stripJsonCodeFences(rawText));
  } catch {
    const fr = cand?.finishReason === 'MAX_TOKENS' ? ' (output truncated at token limit — try fewer custom SVGs/NPCs)' : '';
    throw new Error(`Gemini returned malformed JSON for encounter setup${fr}.`);
  }

  return normalizeAiEncounterPlan(parsed, { allowCustomEntities });
}

/**
 * Normalize & bound a parsed AI encounter plan before previewing or applying to `db`.
 */
export function normalizeAiEncounterPlan(raw, { allowCustomEntities = true } = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const sceneMode = src.sceneMode === 'vehicle_chase' ? 'vehicle_chase' : 'combat';
  const sceneTitle = String(src.sceneTitle || 'AI Tactical Encounter').trim().slice(0, 80);
  const briefing = String(src.briefing || '').trim().slice(0, 800);
  const suggestedViewSpanM = cleanNum(src.suggestedViewSpanM, 10, 220, 36, 0);

  const envSrc = src.atmosphere && typeof src.atmosphere === 'object' ? src.atmosphere : {};
  const atmosphere = {
    tempC: cleanNum(envSrc.tempC, -50, 55, 18, 1),
    pressureHpa: cleanNum(envSrc.pressureHpa, 0, 1100, 1013.25, 1),
    humidityPct: cleanNum(envSrc.humidityPct, 0, 100, 50, 0),
    windSpeedMs: cleanNum(envSrc.windSpeedMs, 0, 45, 2.0, 1),
    windFromDeg: cleanNum(envSrc.windFromDeg, 0, 359, 90, 0),
    ambientLight: cleanEnum(envSrc.ambientLight, LIGHT_KEYS, 'daylight'),
    visibilityM: cleanNum(envSrc.visibilityM, 15, 20000, 5000, 0),
    rainIntensity: cleanNum(envSrc.rainIntensity, 0, 1, 0, 2),
    gravityG: cleanNum(envSrc.gravityG, 0.05, 3.0, 1.0, 2)
  };

  const tm = src.tacticalMap && typeof src.tacticalMap === 'object' ? src.tacticalMap : {};
  const obstacles = (Array.isArray(tm.obstacles) ? tm.obstacles.slice(0, 36) : [])
    .map((o, idx) => normalizeObstacleObject({
      id: `obs_ai_${Date.now()}_${idx}`,
      label: String(o?.label || `Cover ${idx + 1}`).slice(0, 40),
      x1M: cleanNum(o?.x1M, -150, 150, -3, 2),
      y1M: cleanNum(o?.y1M, -150, 150, 0, 2),
      x2M: cleanNum(o?.x2M, -150, 150, 3, 2),
      y2M: cleanNum(o?.y2M, -150, 150, 0, 2),
      material: cleanEnum(o?.material, COVER_KEYS, 'concrete'),
      thicknessMm: cleanNum(o?.thicknessMm, 8, 1200, 150, 0),
      heightTier: cleanEnum(o?.heightTier, ['low', 'medium', 'high'], (Number(o?.heightM) >= 2.0 ? 'high' : Number(o?.heightM) <= 1.0 ? 'low' : 'medium')),
      obsKind: (o?.obsKind === 'door' || o?.isDoor) ? 'door' : 'wall'
    }, idx))
    .filter((o) => Math.hypot(o.x2M - o.x1M, o.y2M - o.y1M) >= 0.4);

  const terrainFeatures = (Array.isArray(tm.terrainFeatures) ? tm.terrainFeatures.slice(0, 24) : [])
    .map((t, idx) => {
      const tType = cleanEnum(t?.type || t?.preset, TERRAIN_KEYS, 'mud_shallow');
      const rawPts = Array.isArray(t?.pts) && t.pts.length > 0
        ? t.pts.slice(0, 8).map((p) => ({
            xM: cleanNum(p?.xM, -150, 150, 0, 2),
            yM: cleanNum(p?.yM, -150, 150, 0, 2)
          }))
        : [{ xM: cleanNum(t?.xM, -150, 150, 0, 2), yM: cleanNum(t?.yM, -150, 150, 0, 2) }];
      return {
        id: `ter_ai_${Date.now()}_${idx}`,
        type: tType,
        label: String(t?.label || TERRAIN_PRESETS[tType]?.label || `Terrain ${idx + 1}`).slice(0, 40),
        radiusM: cleanNum(t?.radiusM, 1.0, 40, 4.0, 2),
        pts: rawPts
      };
    });

  const objects = (Array.isArray(tm.objects) ? tm.objects.slice(0, 40) : [])
    .map((o, idx) => normalizeMapObject({
      id: `obj_ai_${Date.now()}_${idx}`,
      label: String(o?.label || '').slice(0, 40) || undefined,
      preset: cleanEnum(o?.preset, MAP_OBJ_KEYS, 'crate_wood'),
      xM: cleanNum(o?.xM, -150, 150, 0, 2),
      yM: cleanNum(o?.yM, -150, 150, 0, 2),
      rotationDeg: cleanNum(o?.rotationDeg, 0, 359, 0, 0),
      scale: cleanNum(o?.scale, 0.5, 3.0, 1.0, 2)
    }, idx));

  const smokeClouds = (Array.isArray(tm.smokeClouds) ? tm.smokeClouds.slice(0, 8) : [])
    .map((s, idx) => ({
      id: `smk_ai_${Date.now()}_${idx}`,
      label: String(s?.label || 'Smoke Plume').slice(0, 32),
      xM: cleanNum(s?.xM, -150, 150, 0, 2),
      yM: cleanNum(s?.yM, -150, 150, 0, 2),
      zM: 0,
      preset: 'tactical',
      baseRadiusM: cleanNum(s?.baseRadiusM, 2.0, 25, 5.5, 1),
      peakDensity: cleanNum(s?.peakDensity, 0.25, 1.0, 0.75, 2),
      durationSec: 60,
      ageSec: 5,
      fadeOutSec: 12,
      rampUpSec: 5,
      color: '#cbd5e1',
      irBlocking: false,
      isGmManual: true
    }));

  const vcSrc = src.vehicleChase && typeof src.vehicleChase === 'object' ? src.vehicleChase : null;
  const vehicleChase = vcSrc
    ? {
        roadPreset: cleanEnum(vcSrc.roadPreset, ROAD_KEYS, 'highway_sweep'),
        surfaceKey: cleanEnum(vcSrc.surfaceKey, SURFACE_KEYS, 'dry_asphalt'),
        trafficDensity: cleanEnum(vcSrc.trafficDensity, TRAFFIC_DENS_KEYS, 'off'),
        trafficFlow: cleanEnum(vcSrc.trafficFlow, TRAFFIC_FLOW_KEYS, 'two_way'),
        trafficSpeedKmh: cleanNum(vcSrc.trafficSpeedKmh, 20, 140, 75, 0),
        obstacles: Array.isArray(vcSrc.obstacles) ? vcSrc.obstacles.slice(0, 16) : [],
        terrainZones: Array.isArray(vcSrc.terrainZones) ? vcSrc.terrainZones.slice(0, 12) : [],
        objects: Array.isArray(vcSrc.objects) ? vcSrc.objects.slice(0, 28) : []
      }
    : null;

  const customWeapons = allowCustomEntities && Array.isArray(src.customWeapons) ? src.customWeapons.slice(0, 12) : [];
  const customAmmo = allowCustomEntities && Array.isArray(src.customAmmo) ? src.customAmmo.slice(0, 16) : [];
  const customMeleeWeapons = allowCustomEntities && Array.isArray(src.customMeleeWeapons) ? src.customMeleeWeapons.slice(0, 12) : [];
  const customShields = allowCustomEntities && Array.isArray(src.customShields) ? src.customShields.slice(0, 8) : [];
  const customArmors = allowCustomEntities && Array.isArray(src.customArmors) ? src.customArmors.slice(0, 12) : [];
  const customMonsters = allowCustomEntities && Array.isArray(src.customMonsters) ? src.customMonsters.slice(0, 8) : [];
  const customVehicleArchetypes = allowCustomEntities && Array.isArray(src.customVehicleArchetypes) ? src.customVehicleArchetypes.slice(0, 6) : [];

  const npcs = Array.isArray(src.npcs) ? src.npcs.slice(0, 24) : [];
  const vehicles = Array.isArray(src.vehicles) ? src.vehicles.slice(0, 10) : [];
  const pcPositions = Array.isArray(src.pcPositions) ? src.pcPositions.slice(0, 16) : [];

  return {
    sceneTitle,
    sceneMode,
    briefing,
    suggestedViewSpanM,
    atmosphere,
    tacticalMap: { obstacles, terrainFeatures, objects, smokeClouds },
    vehicleChase,
    customWeapons,
    customAmmo,
    customMeleeWeapons,
    customShields,
    customArmors,
    customMonsters,
    customVehicleArchetypes,
    npcs,
    vehicles,
    pcPositions
  };
}

function coversModeToArray(mode, slot) {
  if (slot === 'helmet' || mode === 'head') return ['Head / Cranium'];
  if (mode === 'thorax') return ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'];
  if (mode === 'thorax_abd') return ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders', 'Abdomen / Pelvis'];
  if (mode === 'thorax_abd_arms') return ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders', 'Abdomen / Pelvis', 'Arms / Weapon'];
  return ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders', 'Abdomen / Pelvis', 'Arms / Weapon', 'Legs', 'Legs (Crouched)', 'Pelvis / Legs'];
}

/**
 * Apply a normalized AI Encounter Setup plan onto `db` while STRICTLY protecting selected Player Characters.
 */
export function applyAiEncounterSetup(db, plan, {
  playerCharacterIds = [],
  replaceNpcs = true,
  allowPositionPcs = true,
  applyAtmosphere = true,
  replaceMap = true,
  resetClock = true,
  addBriefingNote = true
} = {}) {
  if (!db || !plan) throw new Error('Missing database or encounter plan.');
  const ts = Date.now();
  const warnings = [];
  const pcIdSet = new Set(Array.isArray(playerCharacterIds) ? playerCharacterIds : []);

  if (!Array.isArray(db.weapons)) db.weapons = [];
  if (!Array.isArray(db.ammo)) db.ammo = [];
  if (!Array.isArray(db.meleeWeapons)) db.meleeWeapons = [];
  if (!Array.isArray(db.shields)) db.shields = [];
  if (!Array.isArray(db.armors)) db.armors = [];
  if (!Array.isArray(db.customSpecies)) db.customSpecies = [];
  if (!Array.isArray(db.customVehicleArchetypes)) db.customVehicleArchetypes = [];
  if (!db.customSilhouettes || typeof db.customSilhouettes !== 'object') db.customSilhouettes = {};
  if (!Array.isArray(db.vehicles)) db.vehicles = [];

  const refMap = {
    weapon: {},
    ammo: {},
    melee: {},
    shield: {},
    armor: {},
    species: {},
    vehArch: {}
  };

  let customGearCount = 0;
  let customMonstersCount = 0;
  let customVehiclesCount = 0;
  let customSvgCount = 0;

  // 1. Register Custom Weapons, Ammo, Melee Weapons, Shields, Armors
  (plan.customWeapons || []).forEach((w, idx) => {
    const clean = sanitizeAiEntry('weapons', w);
    const id = `wpn_ai_${slugKey(w.refKey || clean.name, 'wpn', idx)}_${ts % 10000}`;
    const entry = Object.assign({ id }, clean);
    db.weapons.push(entry);
    if (w.refKey) refMap.weapon[w.refKey] = id;
    refMap.weapon[clean.name] = id;
    customGearCount++;
  });

  (plan.customAmmo || []).forEach((a, idx) => {
    const clean = sanitizeAiEntry('ammo', a);
    const id = `ammo_ai_${slugKey(a.refKey || clean.name, 'ammo', idx)}_${ts % 10000}`;
    const entry = Object.assign({ id }, clean);
    db.ammo.push(entry);
    if (a.refKey) refMap.ammo[a.refKey] = id;
    refMap.ammo[clean.name] = id;
    customGearCount++;
  });

  (plan.customMeleeWeapons || []).forEach((mw, idx) => {
    const clean = sanitizeAiEntry('meleeWeapons', mw);
    const id = `mwpn_ai_${slugKey(mw.refKey || clean.name, 'mwpn', idx)}_${ts % 10000}`;
    const swType = clean.swingDamageType || 'none';
    const thType = clean.thrustDamageType || 'none';
    const entry = {
      id,
      name: clean.name,
      era: clean.era || 'historical',
      category: clean.era === 'natural' ? 'custom_natural' : (clean.grip === '2h' ? 'blade_long' : 'blade_short'),
      grip: clean.grip || '1h',
      massKg: clean.massKg,
      lengthM: clean.lengthM,
      balancePct: clean.balancePct,
      reachMinM: clean.reachMinM,
      reachMaxM: clean.reachMaxM,
      parryRating: clean.parryRating,
      swing: swType === 'none' ? null : {
        damageType: swType,
        edgeWidthMm: swType === 'blunt' ? 24 : 0.45,
        contactLenCm: clean.swingContactLenCm || 10,
        bevelDeg: swType === 'blunt' ? 150 : 24,
        effMassRatio: 0.86,
        extraBodyKg: clean.grip === '2h' ? 2.4 : 1.4
      },
      thrust: thType === 'none' ? null : {
        damageType: thType,
        tipAreaMm2: clean.thrustTipAreaMm2 || (thType === 'blunt' ? 300 : 5.0),
        taperDeg: thType === 'blunt' ? 180 : 18,
        effMassRatio: 0.92,
        extraBodyKg: clean.grip === '2h' ? 3.8 : 2.6
      }
    };
    db.meleeWeapons.push(entry);
    if (mw.refKey) refMap.melee[mw.refKey] = id;
    refMap.melee[entry.name] = id;
    customGearCount++;
  });

  (plan.customShields || []).forEach((sh, idx) => {
    const clean = sanitizeAiEntry('shields', sh);
    const id = `shd_ai_${slugKey(sh.refKey || clean.name, 'shd', idx)}_${ts % 10000}`;
    const entry = Object.assign({ id }, clean);
    db.shields.push(entry);
    if (sh.refKey) refMap.shield[sh.refKey] = id;
    refMap.shield[entry.name] = id;
    customGearCount++;
  });

  (plan.customArmors || []).forEach((ar, idx) => {
    const clean = sanitizeAiEntry('armors', ar);
    const id = `arm_ai_${slugKey(ar.refKey || clean.name, 'arm', idx)}_${ts % 10000}`;
    const slot = clean.slot === 'helmet' ? 'helmet' : 'body';
    const entry = Object.assign({}, clean, {
      id,
      label: clean.name,
      slot,
      covers: coversModeToArray(clean.coversMode, slot),
      meltRisk: clean.meltRisk === 'true' || clean.meltRisk === true
    });
    delete entry.coversMode;
    db.armors.push(entry);
    if (ar.refKey) refMap.armor[ar.refKey] = id;
    refMap.armor[entry.name] = id;
    customGearCount++;
  });
  if ((plan.customArmors || []).length > 0) {
    syncArmorCatalog(db.armors);
  }

  // 2. Register Custom Monsters / Species (+ Sanitized SVG Silhouettes)
  (plan.customMonsters || []).forEach((m, idx) => {
    const spKey = `sp_ai_${slugKey(m.refKey || m.name, 'monster', idx)}`;
    const resolvedNatWpn = m.defaultMeleeWeaponRef
      ? (refMap.melee[m.defaultMeleeWeaponRef] || (db.meleeWeapons.find((w) => w.id === m.defaultMeleeWeaponRef)?.id) || null)
      : null;
    const normSp = normalizeSpeciesDef({
      id: spKey,
      key: spKey,
      name: m.name,
      shortLabel: m.shortLabel || m.name,
      isAnimal: m.isAnimal !== false,
      canShoot: Boolean(m.canShoot),
      silhouetteBase: cleanEnum(m.silhouetteBase, SPECIES_BASES, m.isAnimal === false ? 'human' : 'canine'),
      refHeightCm: cleanNum(m.heightCm, 25, 550, 140, 0),
      defaultHeightCm: cleanNum(m.heightCm, 25, 550, 140, 0),
      defaultMassKg: cleanNum(m.massKg, 2, 6000, 120, 0),
      defaultStrength: cleanNum(m.defaultStrength, 1, 25, 7, 1),
      defaultAgility: cleanNum(m.defaultAgility, 1, 14, 6, 1),
      defaultEndurance: cleanNum(m.defaultEndurance, 1, 14, 7, 1),
      defaultMeleeSkill: cleanNum(m.defaultMeleeSkill, 1, 10, 6, 1),
      defaultMeleeWeaponId: resolvedNatWpn || undefined,
      moveSpeedsMs: {
        walk: cleanNum(m.walkSpeedMs, 0.5, 10, 1.8, 1),
        tactical: cleanNum(m.tacticalSpeedMs, 1.0, 18, 4.5, 1),
        sprint: cleanNum(m.sprintSpeedMs, 1.5, 30, 9.5, 1)
      },
      tokenSpec: m.tokenColor ? { color: String(m.tokenColor).slice(0, 20) } : undefined
    }, db.customSpecies.length + idx);

    const existingIdx = db.customSpecies.findIndex((s) => s.key === normSp.key);
    if (existingIdx >= 0) db.customSpecies[existingIdx] = normSp;
    else db.customSpecies.push(normSp);

    if (m.refKey) refMap.species[m.refKey] = normSp.key;
    refMap.species[normSp.name] = normSp.key;
    customMonstersCount++;

    // Sanitize & register AI-generated SVG silhouettes across canonical poses/aspects
    const parsedFront = sanitizeAiSilhouetteSvg(m.svgFront, 'target');
    const parsedSide = sanitizeAiSilhouetteSvg(m.svgSide, 'target') || parsedFront;
    if (parsedFront || parsedSide) {
      const packKey = `${normSp.key}/standing`;
      const aspectMap = {};
      ALL_TARGET_ASPECTS.forEach((asp) => {
        const useSpec = (asp === 'front' || asp === 'back') ? (parsedFront || parsedSide) : (parsedSide || parsedFront);
        if (useSpec) aspectMap[asp] = Object.assign({}, useSpec);
      });
      db.customSilhouettes[packKey] = aspectMap;
      customSvgCount++;
    }
  });

  // 3. Register Custom Vehicle Archetypes (+ Sanitized SVG Armor/Internals Silhouettes)
  (plan.customVehicleArchetypes || []).forEach((va, idx) => {
    const vKey = `veh_ai_${slugKey(va.refKey || va.name, 'veh', idx)}`;
    const silBase = cleanEnum(va.silhouetteBase, VEH_SIL_BASES, 'suv');
    const normArch = normalizeVehicleArchetypeDef({
      key: vKey,
      label: va.name,
      category: va.category === 'military' ? 'military' : 'civilian',
      svgClass: vKey,
      silhouetteBase: silBase,
      massKg: cleanNum(va.massKg, 150, 95000, 2400, 0),
      lengthM: cleanNum(va.lengthM, 1.8, 18, 4.8, 2),
      widthM: cleanNum(va.widthM, 0.7, 5.0, 2.0, 2),
      heightM: cleanNum(va.heightM, 1.0, 5.0, 1.8, 2),
      driveType: va.driveType || 'awd',
      propulsionType: va.propulsionType || 'wheeled',
      engine: {
        label: `${va.name} Powerplant`,
        fuelType: va.fuelType || 'gasoline',
        peakPowerKw: cleanNum(va.peakPowerKw, 25, 2500, 220, 0),
        peakTorqueNm: cleanNum(va.peakTorqueNm, 60, 6000, 420, 0)
      },
      armorSummary: {
        frontMm: cleanNum(va.frontArmorMm, 0.5, 900, 2, 1),
        sideMm: cleanNum(va.sideArmorMm, 0.5, 600, 1.5, 1),
        rearMm: cleanNum(va.rearArmorMm, 0.5, 400, 1.5, 1),
        roofMm: cleanNum(va.roofArmorMm, 0.5, 300, 1.0, 1)
      }
    }, db.customVehicleArchetypes.length + idx);

    const exIdx = db.customVehicleArchetypes.findIndex((x) => x.key === normArch.key);
    if (exIdx >= 0) db.customVehicleArchetypes[exIdx] = normArch;
    else db.customVehicleArchetypes.push(normArch);

    if (va.refKey) refMap.vehArch[va.refKey] = normArch.key;
    refMap.vehArch[normArch.label] = normArch.key;
    customVehiclesCount++;

    const parsedSide = sanitizeAiSilhouetteSvg(va.svgSide, 'vehicle');
    const parsedFront = sanitizeAiSilhouetteSvg(va.svgFront, 'vehicle') || parsedSide;
    if (parsedSide || parsedFront) {
      const packKey = `vehicles/${normArch.svgClass}`;
      const aspectMap = {};
      ALL_VEHICLE_ASPECTS.forEach((asp) => {
        const useSpec = (asp === 'front' || asp === 'back') ? (parsedFront || parsedSide) : (parsedSide || parsedFront);
        if (useSpec) aspectMap[asp] = Object.assign({}, useSpec);
      });
      db.customSilhouettes[packKey] = aspectMap;
      customSvgCount++;
    }
  });

  // Sync dynamic registries immediately so new species, vehicles & SVGs are live right now
  syncCustomSpeciesCatalog(db.customSpecies);
  syncCustomVehicleArchetypes(db.customVehicleArchetypes);
  syncCustomSilhouettesRegistry(
    db.customSilhouettes,
    getCustomSpeciesFallbackMap(),
    getCustomVehicleFallbackMap()
  );

  // 4. Apply Atmosphere
  if (applyAtmosphere && plan.atmosphere) {
    if (!db.environment) db.environment = {};
    Object.assign(db.environment, plan.atmosphere);
  }

  // 5. Apply 2D Tactical Map
  if (!db.map) db.map = {};
  if (replaceMap && plan.tacticalMap) {
    db.map.obstacles = plan.tacticalMap.obstacles || [];
    db.map.terrainFeatures = plan.tacticalMap.terrainFeatures || [];
    db.map.objects = plan.tacticalMap.objects || [];
    db.map.smokeClouds = plan.tacticalMap.smokeClouds || [];
    db.map.selectedObstacleId = null;
    db.map.selectedTerrainId = null;
    db.map.selectedObjectId = null;
    db.map.selectedSmokeId = null;
    if (Number.isFinite(plan.suggestedViewSpanM)) {
      db.map.viewWidthM = clamp(plan.suggestedViewSpanM, 10, 220);
    }
  } else if (plan.tacticalMap) {
    db.map.obstacles = [...(db.map.obstacles || []), ...(plan.tacticalMap.obstacles || [])];
    db.map.terrainFeatures = [...(db.map.terrainFeatures || []), ...(plan.tacticalMap.terrainFeatures || [])];
    db.map.objects = [...(db.map.objects || []), ...(plan.tacticalMap.objects || [])];
    db.map.smokeClouds = [...(db.map.smokeClouds || []), ...(plan.tacticalMap.smokeClouds || [])];
  }

  // 6. Protect Player Characters & Build NPCs
  const existingCombatants = Array.isArray(db.combatants) ? db.combatants : [];
  const keptCombatants = replaceNpcs
    ? existingCombatants.filter((c) => pcIdSet.has(c.id))
    : existingCombatants.slice();

  // Only reposition protected PCs if explicitly opted in — NEVER touch PC gear, weapons, armor, or stats!
  if (allowPositionPcs && Array.isArray(plan.pcPositions)) {
    plan.pcPositions.forEach((pp) => {
      if (!pp || !pcIdSet.has(pp.id)) return;
      const pc = keptCombatants.find((c) => c.id === pp.id);
      if (!pc) return;
      pc.pos = {
        xM: cleanNum(pp.xM, -150, 150, pc.pos?.xM || 0, 2),
        yM: cleanNum(pp.yM, -150, 150, pc.pos?.yM || 0, 2),
        zM: pc.pos?.zM || 0,
        facingDeg: cleanNum(pp.facingDeg, 0, 359, pc.pos?.facingDeg || 0, 0)
      };
      if (pp.posture) {
        pc.posture = normalizePostureForSpecies(pc.species || 'human', pp.posture);
      }
    });
  }

  const allSpeciesMap = getAllSpeciesCatalog();
  const resolveRef = (rawVal, mapObj, list, fallback = null) => {
    if (!rawVal) return fallback;
    if (mapObj[rawVal]) return mapObj[rawVal];
    if (Array.isArray(list)) {
      const byId = list.find((x) => x.id === rawVal);
      if (byId) return byId.id;
      const lower = String(rawVal).toLowerCase();
      const byName = list.find((x) => String(x.name || x.label || '').toLowerCase() === lower);
      if (byName) return byName.id;
    } else if (list && typeof list === 'object' && list[rawVal]) {
      return rawVal;
    }
    return fallback;
  };

  const createdNpcByName = {};
  const createdNpcs = (plan.npcs || []).map((n, idx) => {
    const spKey = refMap.species[n.species]
      || (allSpeciesMap[n.species] ? n.species : 'human');
    const spSpec = allSpeciesMap[spKey] || SPECIES_CATALOG.human;
    const wId = spSpec.canShoot ? resolveRef(n.weaponRef, refMap.weapon, db.weapons, null) : null;
    const wObj = wId ? db.weapons.find((w) => w.id === wId) : null;
    const aId = wId ? resolveRef(n.ammoRef, refMap.ammo, db.ammo, db.ammo[0]?.id || null) : null;
    const mwId = resolveRef(n.meleeWeaponRef, refMap.melee, db.meleeWeapons, spSpec.defaultMeleeWeaponId || 'mwpn_unarmed');
    const shId = spSpec.canUseShield ? resolveRef(n.shieldRef, refMap.shield, db.shields, 'shd_none') : 'shd_none';
    const bArmor = resolveRef(n.bodyArmorRef, refMap.armor, BODY_ARMOR_PRESETS, 'none');
    const hArmor = resolveRef(n.helmetRef, refMap.armor, HELMET_PRESETS, 'none');

    const npc = {
      id: `char_ai_${slugKey(n.name, 'npc', idx)}_${ts % 10000}_${idx}`,
      name: String(n.name || `NPC ${idx + 1}`).trim().slice(0, 42),
      species: spKey,
      stance: 'auto',
      canShoot: spSpec.canShoot && Boolean(wId),
      posture: normalizePostureForSpecies(spKey, n.posture || 'Standing'),
      isMook: Boolean(n.isMook),
      heightCm: cleanNum(n.heightCm, 25, 550, spSpec.defaultHeightCm, 0),
      massKg: cleanNum(n.massKg, 2, 6000, spSpec.defaultMassKg, 0),
      skill: cleanNum(n.skill, 1, 10, spSpec.defaultSkill, 1),
      marksmanship: cleanNum(n.marksmanship, 1, 10, n.skill ?? spSpec.defaultMarksmanship ?? 5, 1),
      archerySkill: cleanNum(n.archerySkill, 1, 10, n.skill ?? spSpec.defaultArcherySkill ?? 5, 1),
      meleeSkill: cleanNum(n.meleeSkill, 1, 10, spSpec.defaultMeleeSkill, 1),
      throwSkill: cleanNum(n.throwSkill, 1, 10, spSpec.defaultThrowSkill ?? 5, 1),
      magicSkill: cleanNum(n.magicSkill, 1, 10, 5, 1),
      strength: cleanNum(n.strength, 1, 25, spSpec.defaultStrength, 1),
      agility: cleanNum(n.agility, 1, 14, spSpec.defaultAgility ?? 5, 1),
      endurance: cleanNum(n.endurance, 1, 14, spSpec.defaultEndurance ?? 5, 1),
      martialArts: spSpec.isAnimal ? [] : normalizeMartialArtsList(n.martialArts || []),
      zeroRangeM: 50,
      weaponId: wId,
      ammoId: aId,
      ammoInMag: wObj && Number.isFinite(wObj.magCapacity) ? wObj.magCapacity : (wId ? 30 : null),
      meleeWeaponId: mwId,
      shieldId: shId,
      bodyArmor: bArmor,
      helmet: hArmor,
      visionOptic: cleanEnum(n.visionOptic, ['none', 'nvg_gen3', 'thermal_mono', 'white_light'], 'none'),
      muzzleDevice: 'none',
      weaponOptic: 'standard',
      stockMod: 'standard',
      gripMod: 'standard',
      underbarrel: 'none',
      choke: 'none',
      traits: normalizePhysiologyTraits(n.traits || {}),
      energyShield: n.energyShieldPreset && n.energyShieldPreset !== 'none'
        ? normalizeEnergyShield({ presetKey: n.energyShieldPreset, enabled: true })
        : normalizeEnergyShield({ presetKey: 'none', enabled: false }),
      pos: {
        xM: cleanNum(n.xM, -150, 150, 6 + idx * 2, 2),
        yM: cleanNum(n.yM, -150, 150, 6, 2),
        zM: 0,
        facingDeg: cleanNum(n.facingDeg, 0, 359, 180, 0)
      },
      meleeState: {
        guard: cleanEnum(n.guard, GUARD_KEYS, 'neutral'),
        gripMode: cleanEnum(n.gripMode, GRIP_KEYS, 'standard')
      },
      actionQueue: [],
      moveQueue: [],
      decision: null,
      aimState: null,
      meleePrep: null,
      mountId: null
    };
    npc.medical = createDefaultMedicalState(npc);
    if (Array.isArray(n.conditions) && n.conditions.length > 0) {
      let cList = [];
      n.conditions.forEach((co) => {
        cList = addOrUpdateCondition(cList, {
          type: co.conditionKey || co.type,
          severity: co.severity || 'moderate'
        });
      });
      npc.medical.conditions = cList;
      recomputeVitalsSnapshot(npc.medical);
    }
    createdNpcByName[npc.name.toLowerCase()] = npc;
    return npc;
  });

  // Resolve mounted rider -> mount NPC pairings
  (plan.npcs || []).forEach((n, idx) => {
    if (!n.mountNpcName) return;
    const rider = createdNpcs[idx];
    const mount = createdNpcByName[String(n.mountNpcName).trim().toLowerCase()];
    if (rider && mount && rider.id !== mount.id) {
      rider.mountId = mount.id;
      rider.pos = Object.assign({}, mount.pos);
    }
  });

  db.combatants = [...keptCombatants, ...createdNpcs];
  if (db.combatants.length > 0) {
    const firstPc = keptCombatants.find((c) => pcIdSet.has(c.id)) || db.combatants[0];
    const firstNpc = createdNpcs[0] || db.combatants.find((c) => c.id !== firstPc.id) || firstPc;
    db.shooterId = firstPc.id;
    db.targetId = firstNpc.id;
  }

  // 7. Apply Vehicle Chase Map & Vehicles (when present and Vehicles feature is enabled)
  const gs = getGameSettings();
  let vehiclesSpawned = 0;
  if (gs.enabledFeatures?.vehicles !== false && (plan.sceneMode === 'vehicle_chase' || (plan.vehicles || []).length > 0)) {
    if (!db.vehicleMap) db.vehicleMap = {};
    const vc = plan.vehicleChase;
    const roadKey = vc?.roadPreset || db.vehicleMap.roadPreset || 'highway_sweep';
    const mapSeed = db.vehicleMap.mapSeed || 'sector-01';
    if (vc) {
      db.vehicleMap.roadPreset = roadKey;
      db.vehicleMap.surfaceKey = vc.surfaceKey || 'dry_asphalt';
      db.vehicleMap.obstacles = (vc.obstacles || []).map((o, i) => {
        const pose = sampleRoadPoseAtY(roadKey, cleanNum(o.alongRoadYM, -600, 600, 60, 1), mapSeed);
        const cx = pose.xM + pose.rightX * cleanNum(o.lateralOffsetM, -35, 35, 0, 1);
        const cy = pose.yM + pose.rightY * cleanNum(o.lateralOffsetM, -35, 35, 0, 1);
        const angRad = normalizeAngleDeg(pose.headingDeg + cleanNum(o.angleRelRoadDeg, -180, 180, 90, 0)) * (Math.PI / 180);
        const halfL = cleanNum(o.lengthM, 2.5, 22, 7.5, 1) * 0.5;
        return normalizeChaseObstacle({
          id: `vobs_ai_${ts}_${i}`,
          label: String(o.label || `Roadblock ${i + 1}`).slice(0, 40),
          preset: cleanEnum(o.preset, CHASE_OBS_KEYS, 'jersey_barrier'),
          x1M: Math.round((cx - Math.sin(angRad) * halfL) * 10) / 10,
          y1M: Math.round((cy - Math.cos(angRad) * halfL) * 10) / 10,
          x2M: Math.round((cx + Math.sin(angRad) * halfL) * 10) / 10,
          y2M: Math.round((cy + Math.cos(angRad) * halfL) * 10) / 10
        }, i);
      });
      db.vehicleMap.terrainZones = (vc.terrainZones || []).map((t, i) => {
        const pose = sampleRoadPoseAtY(roadKey, cleanNum(t.alongRoadYM, -600, 600, 40, 1), mapSeed);
        return normalizeChaseTerrain({
          id: `vter_ai_${ts}_${i}`,
          label: String(t.label || `Hazard ${i + 1}`).slice(0, 36),
          surfaceKey: cleanEnum(t.surfaceKey, SURFACE_KEYS, 'ice_snow'),
          xM: Math.round((pose.xM + pose.rightX * cleanNum(t.lateralOffsetM, -35, 35, 0, 1)) * 10) / 10,
          yM: Math.round((pose.yM + pose.rightY * cleanNum(t.lateralOffsetM, -35, 35, 0, 1)) * 10) / 10,
          radiusM: cleanNum(t.radiusM, 4, 80, 16, 1)
        }, i);
      });
      db.vehicleMap.objects = (vc.objects || []).map((o, i) => {
        const pose = sampleRoadPoseAtY(roadKey, cleanNum(o.alongRoadYM, -600, 600, 20, 1), mapSeed);
        return normalizeChaseObject({
          id: `vobj_ai_${ts}_${i}`,
          label: String(o.label || '').slice(0, 36) || undefined,
          preset: cleanEnum(o.preset, CHASE_OBJ_KEYS, 'pine_tree'),
          xM: Math.round((pose.xM + pose.rightX * cleanNum(o.lateralOffsetM, -60, 60, 14, 1)) * 10) / 10,
          yM: Math.round((pose.yM + pose.rightY * cleanNum(o.lateralOffsetM, -60, 60, 14, 1)) * 10) / 10,
          rotationDeg: cleanNum(o.rotationDeg, 0, 359, 0, 0),
          scale: cleanNum(o.scale, 0.5, 3.0, 1.0, 2)
        }, i);
      });
      db.vehicleMap.trafficConfig = {
        density: vc.trafficDensity || 'off',
        flow: vc.trafficFlow || 'two_way',
        speedKmh: vc.trafficSpeedKmh || 75
      };
      db.vehicleMap.traffic = vc.trafficDensity && vc.trafficDensity !== 'off'
        ? populateTrafficPack({
            roadKey,
            densityKey: vc.trafficDensity,
            flowMode: vc.trafficFlow || 'two_way',
            cruiseKmh: vc.trafficSpeedKmh || 75,
            centerXM: 0,
            centerYM: 0,
            mapSeed
          })
        : [];
    }

    if ((plan.vehicles || []).length > 0) {
      const allArch = getAllVehicleArchetypes();
      const spawned = plan.vehicles.map((vs, idx) => {
        const archKey = refMap.vehArch[vs.archetypeRef]
          || (allArch[vs.archetypeRef] ? vs.archetypeRef : 'civ_sedan');
        const pose = sampleRoadPoseAtY(roadKey, cleanNum(vs.alongRoadYM, -600, 600, idx * 25, 1), mapSeed);
        const lat = cleanNum(vs.lateralOffsetM, -30, 30, idx % 2 === 0 ? 2.5 : -2.5, 1);
        let vObj = normalizeVehicleState({
          id: `veh_ai_${slugKey(vs.name, 'veh', idx)}_${ts % 10000}_${idx}`,
          name: String(vs.name || `Vehicle ${idx + 1}`).slice(0, 42),
          archetypeKey: archKey,
          faction: cleanEnum(vs.faction, ['friendly', 'hostile', 'neutral'], 'hostile'),
          driverSkill: cleanNum(vs.driverSkill, 1, 10, 6, 1),
          pos: {
            xM: Math.round((pose.xM + pose.rightX * lat) * 10) / 10,
            yM: Math.round((pose.yM + pose.rightY * lat) * 10) / 10,
            facingDeg: Math.round(pose.headingDeg)
          },
          control: {
            mode: cleanEnum(vs.controlMode, MANEUVER_KEYS, 'cruise'),
            targetSpeedKmh: cleanNum(vs.speedKmh, 0, 220, 75, 0)
          }
        }, idx);
        vObj = setVehicleInstantSpeed(vObj, cleanNum(vs.speedKmh, 0, 220, 75, 0));
        if (vs.driverNpcName) {
          const drv = createdNpcByName[String(vs.driverNpcName).trim().toLowerCase()];
          const seat = (vObj.seats || []).find((s) => s.role === 'driver');
          if (drv && seat) seat.combatantId = drv.id;
        }
        if (vs.gunnerNpcName) {
          const gun = createdNpcByName[String(vs.gunnerNpcName).trim().toLowerCase()];
          const seat = (vObj.seats || []).find((s) => s.role === 'gunner' || s.role === 'passenger');
          if (gun && seat && !seat.combatantId) seat.combatantId = gun.id;
        }
        return vObj;
      });
      db.vehicles = replaceNpcs ? spawned : [...(db.vehicles || []), ...spawned];
      vehiclesSpawned = spawned.length;
      if (db.vehicles.length > 0) {
        db.vehicleMap.selectedVehicleId = db.vehicles[0].id;
        db.vehicleMap.targetVehicleId = db.vehicles[1]?.id || db.vehicles[0].id;
      }
    }
    if (plan.sceneMode === 'vehicle_chase') {
      if (!db.uiPanels) db.uiPanels = {};
      db.uiPanels.vehicles = true;
    }
  }

  // 8. Optional Encounter Clock Reset & GM Briefing Note
  if (resetClock) {
    db.clock = 0.0;
    if (db.map) {
      db.map.activeBullets = [];
      db.map.activeExplosives = [];
      db.map.meleeClinches = [];
    }
  }
  if (addBriefingNote && plan.briefing) {
    db.notes = normalizeNotesList(db.notes || []);
    db.notes.unshift({
      id: `note_ai_${ts}`,
      title: `AI Setup: ${plan.sceneTitle}`,
      category: 'encounter',
      pinned: true,
      clockLabel: 'T+ 00:00.0s',
      body: plan.briefing,
      updatedAt: new Date(ts).toISOString()
    });
  }

  return {
    sceneTitle: plan.sceneTitle,
    sceneMode: plan.sceneMode,
    pcsProtected: keptCombatants.filter((c) => pcIdSet.has(c.id)).length,
    npcsAdded: createdNpcs.length,
    customGearCount,
    customMonstersCount,
    customVehiclesCount,
    customSvgCount,
    vehiclesSpawned,
    mapCounts: {
      obstacles: plan.tacticalMap?.obstacles?.length || 0,
      terrain: plan.tacticalMap?.terrainFeatures?.length || 0,
      objects: plan.tacticalMap?.objects?.length || 0,
      smoke: plan.tacticalMap?.smokeClouds?.length || 0
    },
    warnings
  };
}
