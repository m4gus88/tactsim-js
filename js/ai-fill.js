import { PROPELLANT_CLASSES } from './internal-ballistics.js';
import { COVER_MATERIALS } from './terminal.js';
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
  CHASE_OBSTACLE_PRESETS,
  ROAD_PRESETS,
  sampleRoadPoseAtY,
  normalizeChaseObstacle,
  normalizeChaseTerrain
} from './vehicle-map.js';
import { SURFACE_TYPES, normalizeAngleDeg } from './vehicles.js';

export const AI_CFG_STORAGE_KEY = 'tactsim_gemini_cfg_v1';
export const DEFAULT_AI_MODEL = 'gemini-2.5-flash';

const PROPELLANT_KEYS = Object.keys(PROPELLANT_CLASSES);

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function cleanNum(val, min, max, fallback, roundDigits = null) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  const c = clamp(n, min, max);
  if (roundDigits === null) return c;
  const p = Math.pow(10, roundDigits);
  return Math.round(c * p) / p;
}

function cleanEnum(val, allowed, fallback) {
  return allowed.includes(val) ? val : fallback;
}

export function loadAiConfig() {
  try {
    const raw = localStorage.getItem(AI_CFG_STORAGE_KEY);
    if (!raw) return { apiKey: '', model: DEFAULT_AI_MODEL };
    const parsed = JSON.parse(raw);
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_AI_MODEL
    };
  } catch {
    return { apiKey: '', model: DEFAULT_AI_MODEL };
  }
}

export function saveAiConfig({ apiKey, model }) {
  const cfg = {
    apiKey: typeof apiKey === 'string' ? apiKey.trim() : '',
    model: typeof model === 'string' && model.trim() ? model.trim() : DEFAULT_AI_MODEL
  };
  try {
    localStorage.setItem(AI_CFG_STORAGE_KEY, JSON.stringify(cfg));
  } catch (e) {
    console.warn('Could not persist Gemini AI config:', e);
  }
  return cfg;
}

export function clearAiKey() {
  const cur = loadAiConfig();
  return saveAiConfig({ apiKey: '', model: cur.model });
}

function buildWeaponSchema() {
  return {
    type: 'OBJECT',
    required: ['name', 'weaponCategory', 'sightHeightMm', 'barrelLengthMm', 'barrelTwistInches', 'twistDirection', 'accuracyMoa', 'massKg', 'cyclicRpm', 'magCapacity'],
    properties: {
      name: { type: 'STRING', description: 'Concise weapon name including caliber/draw/action, e.g. M1918A2 BAR or English Longbow (120 lb)' },
      weaponCategory: { type: 'STRING', enum: ['firearm', 'bow', 'crossbow', 'launcher'] },
      bowProfile: { type: 'STRING', enum: ['longbow', 'recurve', 'compound', 'crossbow'], description: 'Required for bow/crossbow' },
      drawWeightLbs: { type: 'NUMBER', description: 'Peak draw weight in pounds for bow/crossbow (e.g. 45-160 bow, 150-1000 crossbow)' },
      drawLengthIn: { type: 'NUMBER', description: 'Draw length in inches for bow/crossbow (28-32 bow, 10-19 crossbow)' },
      braceHeightIn: { type: 'NUMBER', description: 'Brace height in inches for bow/crossbow (5-8 bow, 3.5-5.5 crossbow)' },
      bowEfficiency: { type: 'NUMBER', description: 'Limb stored-energy conversion efficiency 0.65-0.88' },
      virtualMassGrains: { type: 'NUMBER', description: 'Virtual limb/string mass in grains (150-280 bow, 240-900 crossbow)' },
      sightHeightMm: { type: 'NUMBER', description: 'Height of sights above bore/arrow centerline in mm (iron sights 12-30mm, AR/optic 45-70mm, bow sight 35-95mm)' },
      barrelLengthMm: { type: 'NUMBER', description: 'Barrel length in millimeters (40 to 2500)' },
      barrelTwistInches: { type: 'NUMBER', description: 'Rifling twist rate in inches per turn; 0 for smoothbore shotguns/muskets/bows' },
      twistDirection: { type: 'STRING', enum: ['right', 'left'] },
      accuracyMoa: { type: 'NUMBER', description: 'Mechanical dispersion in MOA (0.5 match rifle, 1.5-3.5 service rifle, 3-9 bow/crossbow, 15-20 musket)' },
      massKg: { type: 'NUMBER', description: 'Loaded/fighting weapon mass in kilograms (0.4 to 50)' },
      cyclicRpm: { type: 'NUMBER', description: 'Cyclic rate in RPM (2-26 bow/crossbow, 30-60 bolt/musket, 180-240 semi-auto, 450-1200 full-auto)' },
      magCapacity: { type: 'INTEGER', description: 'Standard magazine/cylinder capacity in rounds (1 for single-shot/musket/bow/crossbow)' }
    }
  };
}

function buildAmmoSchema() {
  return {
    type: 'OBJECT',
    required: [
      'name', 'massGrains', 'diameterMm', 'lengthMm', 'pelletCount',
      'boreDiameterMm', 'wadMassGrains', 'patternModifier', 'ballisticCoefficient',
      'dragModel', 'bulletType', 'caseCapacityGrH2O', 'propellantMassGrains', 'propellantClass'
    ],
    properties: {
      name: { type: 'STRING', description: 'Distinct real cartridge/arrow/bolt name with grain weight and point type' },
      massGrains: { type: 'NUMBER', description: 'Total projectile/arrow/bolt mass in grains (or one pellet mass for shotshells)' },
      diameterMm: { type: 'NUMBER', description: 'Projectile/shaft diameter in mm' },
      lengthMm: { type: 'NUMBER', description: 'Projectile/arrow length in mm' },
      pelletCount: { type: 'INTEGER', description: '1 for single bullet/arrow/bolt; N for shotshells' },
      boreDiameterMm: { type: 'NUMBER', description: 'Bore diameter in mm when different from projectile diameter, else 0' },
      wadMassGrains: { type: 'NUMBER', description: 'Wad/patch mass in grains (0 for modern metallic or arrows/bolts)' },
      patternModifier: { type: 'NUMBER', description: 'Choke/pattern multiplier (1.0 default)' },
      ballisticCoefficient: { type: 'NUMBER', description: 'G1/G7 BC, ~0.04-0.10 if SPHERE, or ~0.85-1.30 aero factor if ARROW' },
      dragModel: { type: 'STRING', enum: ['G1', 'G7', 'SPHERE', 'ARROW'] },
      bulletType: { type: 'STRING', enum: ['FMJ', 'OTM', 'JHP', 'AP', 'Pellet', 'Slug', 'Broadhead', 'Bodkin', 'FieldPoint'] },
      tipAreaMm2: { type: 'NUMBER', description: 'Point contact area in mm2 for Broadhead/Bodkin/FieldPoint (e.g. 2.2 bodkin, 14 broadhead)' },
      bladeWidthMm: { type: 'NUMBER', description: 'Broadhead cutting blade width in mm (e.g. 26-30 broadhead, 6 bodkin)' },
      caseCapacityGrH2O: { type: 'NUMBER', description: 'Case volume in gr H2O (use 54 if ARROW)' },
      propellantMassGrains: { type: 'NUMBER', description: 'Propellant charge mass in grains (use 0 if ARROW)' },
      propellantClass: { type: 'STRING', enum: PROPELLANT_KEYS }
    }
  };
}

export function buildAiTabSchemaSpec(tab, { includeAmmo = true, ammoCount = 3, db = null } = {}) {
  const existingAmmoNames = Array.isArray(db?.ammo) ? db.ammo.slice(0, 40).map((a) => a.name) : [];
  const ammoCtx = existingAmmoNames.length > 0
    ? ` Existing ammo in database (avoid exact duplicates when inventing variants, though distinct real loads are welcome): ${existingAmmoNames.join('; ')}.`
    : '';

  if (tab === 'weapons') {
    if (includeAmmo) {
      return {
        schema: {
          type: 'OBJECT',
          required: ['entry', 'matchingAmmo', 'notes'],
          properties: {
            entry: buildWeaponSchema(),
            matchingAmmo: {
              type: 'ARRAY',
              description: `List of ${ammoCount} distinct real-world cartridges/loads chambered by this firearm (e.g. standard Ball/FMJ, AP, JHP/SP, match OTM, or shotshell/black-powder loads).`,
              items: buildAmmoSchema()
            },
            notes: { type: 'STRING', description: 'Brief 1-sentence summary of caliber, muzzle velocity check, and ammo loads.' }
          }
        },
        promptHint: `Return the real-world firearm specs in "entry" AND ${ammoCount} distinct real-world ammunition loads in "matchingAmmo" that fit this firearm.${ammoCtx}`
      };
    }
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: buildWeaponSchema(),
          notes: { type: 'STRING' }
        }
      },
      promptHint: 'Return accurate real-world firearm specifications in "entry".'
    };
  }

  if (tab === 'ammo') {
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: buildAmmoSchema(),
          additionalAmmo: {
            type: 'ARRAY',
            description: 'Optional extra real ammunition loads ONLY if the user asked for multiple cartridges or a family of loads.',
            items: buildAmmoSchema()
          },
          notes: { type: 'STRING' }
        }
      },
      promptHint: `Return the primary real-world ammunition specification in "entry". If the user requested multiple loads/variants, put the extra ones in "additionalAmmo" (otherwise omit or return []).${ammoCtx}`
    };
  }

  if (tab === 'meleeWeapons') {
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: {
            type: 'OBJECT',
            required: ['name', 'era', 'grip', 'massKg', 'lengthM', 'balancePct', 'reachMinM', 'reachMaxM', 'parryRating', 'swingDamageType', 'swingContactLenCm', 'thrustDamageType', 'thrustTipAreaMm2'],
            properties: {
              name: { type: 'STRING' },
              era: { type: 'STRING', enum: ['modern', 'ww2', '1800s', 'historical', 'natural'] },
              grip: { type: 'STRING', enum: ['1h', '2h'] },
              massKg: { type: 'NUMBER' },
              lengthM: { type: 'NUMBER' },
              balancePct: { type: 'NUMBER', description: 'Center of mass along weapon length (0.25 hilt-heavy rapier to 0.80 head-heavy axe/maul)' },
              reachMinM: { type: 'NUMBER' },
              reachMaxM: { type: 'NUMBER' },
              parryRating: { type: 'NUMBER', description: '0.25-1.30 defensive parry leverage factor' },
              swingDamageType: { type: 'STRING', enum: ['none', 'cut', 'blunt'] },
              swingContactLenCm: { type: 'NUMBER' },
              thrustDamageType: { type: 'STRING', enum: ['none', 'pierce', 'blunt'] },
              thrustTipAreaMm2: { type: 'NUMBER', description: 'Point contact area in mm^2 (2-5 sharp stiletto/sword, 10-30 broad spear, 200-1800 blunt)' }
            }
          },
          notes: { type: 'STRING' }
        }
      },
      promptHint: 'Return realistic melee weapon dimensions, mass, balance, reach, and cut/pierce/blunt geometry.'
    };
  }

  if (tab === 'shields') {
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: {
            type: 'OBJECT',
            required: ['name', 'era', 'widthCm', 'heightCm', 'massKg', 'parryBonus', 'passiveCoverFrac', 'cutDefeatJ', 'pierceDefeatJ', 'bluntDamping'],
            properties: {
              name: { type: 'STRING' },
              era: { type: 'STRING', enum: ['modern', 'ww2', '1800s', 'historical', 'all'] },
              widthCm: { type: 'NUMBER' },
              heightCm: { type: 'NUMBER' },
              massKg: { type: 'NUMBER' },
              parryBonus: { type: 'NUMBER', description: 'Active block probability bonus (0.15-0.40)' },
              passiveCoverFrac: { type: 'NUMBER', description: 'Fraction of torso covered passively (0.10-0.65)' },
              cutDefeatJ: { type: 'NUMBER', description: 'Energy threshold (J) defeating cuts (300-2000)' },
              pierceDefeatJ: { type: 'NUMBER', description: 'Energy threshold (J) defeating thrusts (200-1500)' },
              bluntDamping: { type: 'NUMBER', description: 'Blunt shock damping fraction (0.20-0.88)' }
            }
          },
          notes: { type: 'STRING' }
        }
      },
      promptHint: 'Return realistic shield dimensions, weight, and structural defeat ratings.'
    };
  }

  if (tab === 'armors') {
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: {
            type: 'OBJECT',
            required: ['name', 'slot', 'era', 'coversMode', 'massKg', 'thicknessMm', 'rho', 'ryieldMpa', 'apFactor', 'spitzerCut', 'bfdScale', 'cutDefeatJ', 'pierceDefeatJ', 'pierceTipFactor', 'bluntDamping', 'flashAtten', 'sustainedFactor', 'meltRisk'],
            properties: {
              name: { type: 'STRING' },
              slot: { type: 'STRING', enum: ['body', 'helmet'] },
              era: { type: 'STRING', enum: ['modern', 'ww2', '1800s', 'historical', 'all'] },
              coversMode: { type: 'STRING', enum: ['thorax', 'thorax_abd', 'thorax_abd_arms', 'full_body', 'head'] },
              massKg: { type: 'NUMBER' },
              thicknessMm: { type: 'NUMBER' },
              rho: { type: 'NUMBER', description: 'Material density kg/m3 (e.g. 1440 aramid, 970 UHMWPE, 2550 ceramic, 7850 steel)' },
              ryieldMpa: { type: 'NUMBER', description: 'Poncelet penetration resistance MPa (e.g. 420-1350 soft kevlar, 2400-9200 steel/plate)' },
              apFactor: { type: 'NUMBER', description: 'AP projectile defeat multiplier (0.20-1.0)' },
              spitzerCut: { type: 'NUMBER', description: 'Soft-fiber cut-through factor (0.18 woven kevlar stops slow rounds, 1.0 rigid plate)' },
              bfdScale: { type: 'NUMBER', description: 'Behind-armor blunt trauma scale (0.08 rigid steel, 0.25 ceramic, 1.0 soft armor)' },
              cutDefeatJ: { type: 'NUMBER' },
              pierceDefeatJ: { type: 'NUMBER' },
              pierceTipFactor: { type: 'NUMBER' },
              bluntDamping: { type: 'NUMBER' },
              flashAtten: { type: 'NUMBER' },
              sustainedFactor: { type: 'NUMBER' },
              meltRisk: { type: 'STRING', enum: ['false', 'true'] }
            }
          },
          notes: { type: 'STRING' }
        }
      },
      promptHint: 'Return realistic ballistic (Poncelet rho/ryieldMpa), stab/cut, and thermal armor properties. Ensure coversMode="head" when slot="helmet".'
    };
  }

  if (tab === 'explosives') {
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: {
            type: 'OBJECT',
            required: ['name', 'category', 'totalMassG', 'fillerMassG', 'tntEquiv', 'caseMassG', 'fragCount', 'fragMeanGrains', 'gurneyConstMs', 'fuseSec', 'diameterMm', 'restitution', 'smokeRadiusM', 'smokeDurationSec', 'smokeDensity'],
            properties: {
              name: { type: 'STRING' },
              category: { type: 'STRING', enum: ['frag', 'concussion', 'incendiary', 'smoke'] },
              delivery: { type: 'STRING', enum: ['thrown', 'launcher'] },
              launcherCaliber: { type: 'STRING', enum: ['40x46', 'vog25', '40x53'] },
              muzzleVelMs: { type: 'NUMBER' },
              projMassG: { type: 'NUMBER' },
              armingDistM: { type: 'NUMBER' },
              detonateOnImpact: { type: 'BOOLEAN' },
              bounceAirburstHeightM: { type: 'NUMBER' },
              shapedChargePenMm: { type: 'NUMBER' },
              totalMassG: { type: 'NUMBER' },
              fillerMassG: { type: 'NUMBER' },
              tntEquiv: { type: 'NUMBER', description: 'TNT Relative Effectiveness factor (0.55 black powder, 1.0 TNT, 1.35 Comp B, 0.25 pyrotechnic)' },
              caseMassG: { type: 'NUMBER' },
              fragCount: { type: 'INTEGER' },
              fragMeanGrains: { type: 'NUMBER' },
              gurneyConstMs: { type: 'NUMBER', description: 'Gurney velocity constant m/s (0 for blast-only/smoke/incendiary, ~2400-2800 HE)' },
              fuseSec: { type: 'NUMBER' },
              diameterMm: { type: 'NUMBER' },
              restitution: { type: 'NUMBER', description: 'Bounce coefficient (0.15-0.45)' },
              smokeRadiusM: { type: 'NUMBER' },
              smokeDurationSec: { type: 'NUMBER' },
              smokeDensity: { type: 'NUMBER' }
            }
          },
          notes: { type: 'STRING' }
        }
      },
      promptHint: 'Return realistic grenade / explosive mass, filler, TNT equivalence, Gurney fragmentation, fuse, and smoke parameters.'
    };
  }

  if (tab === 'environments') {
    return {
      schema: {
        type: 'OBJECT',
        required: ['entry', 'notes'],
        properties: {
          entry: {
            type: 'OBJECT',
            required: ['name', 'tempC', 'pressureHpa', 'humidityPct', 'windSpeedMs', 'windDirDeg', 'latitudeDeg', 'visibilityM', 'ambientLight'],
            properties: {
              name: { type: 'STRING' },
              tempC: { type: 'NUMBER' },
              pressureHpa: { type: 'NUMBER' },
              humidityPct: { type: 'NUMBER' },
              windSpeedMs: { type: 'NUMBER' },
              windDirDeg: { type: 'NUMBER' },
              latitudeDeg: { type: 'NUMBER' },
              visibilityM: { type: 'NUMBER' },
              ambientLight: { type: 'STRING', enum: ['daylight', 'twilight', 'starlight', 'pitch_dark'] }
            }
          },
          notes: { type: 'STRING' }
        }
      },
      promptHint: 'Return realistic atmospheric weather, altitude pressure, wind, visibility, and ambient light values.'
    };
  }

  // characters
  const weaponIds = ['', ...(db?.weapons || []).map((w) => w.id)];
  const ammoIds = ['', ...(db?.ammo || []).map((a) => a.id)];
  const meleeIds = (db?.meleeWeapons || []).map((m) => m.id);
  const shieldIds = (db?.shields || []).map((s) => s.id);
  const armorIds = ['none', ...(db?.armors || []).filter((a) => a.slot !== 'helmet').map((a) => a.id)];
  const helmIds = ['none', ...(db?.armors || []).filter((a) => a.slot === 'helmet').map((a) => a.id)];

  const catalogLines = [
    `Available weaponId choices: ${(db?.weapons || []).map((w) => `${w.id} (${w.name})`).join(', ') || 'none'}.`,
    `Available ammoId choices: ${(db?.ammo || []).map((a) => `${a.id} (${a.name})`).join(', ') || 'none'}.`,
    `Available meleeWeaponId choices: ${(db?.meleeWeapons || []).map((m) => `${m.id} (${m.name})`).join(', ') || 'mwpn_unarmed'}.`,
    `Available shieldId choices: ${(db?.shields || []).map((s) => `${s.id} (${s.name})`).join(', ') || 'shd_none'}.`,
    `Available bodyArmor choices: none, ${(db?.armors || []).filter((a) => a.slot !== 'helmet').map((a) => `${a.id} (${a.label})`).join(', ')}.`,
    `Available helmet choices: none, ${(db?.armors || []).filter((a) => a.slot === 'helmet').map((a) => `${a.id} (${a.label})`).join(', ')}.`
  ].join('\n');

  return {
    schema: {
      type: 'OBJECT',
      required: ['entry', 'notes'],
      properties: {
        entry: {
          type: 'OBJECT',
          required: ['name', 'species', 'posture', 'heightCm', 'massKg', 'zeroRangeM', 'skill', 'marksmanship', 'archerySkill', 'meleeSkill', 'throwSkill', 'strength', 'agility', 'endurance', 'muzzleDevice', 'choke', 'weaponId', 'ammoId', 'meleeWeaponId', 'shieldId', 'bodyArmor', 'helmet', 'visionOptic'],
          properties: {
            name: { type: 'STRING' },
            species: { type: 'STRING', enum: ['human', 'canine', 'feline', 'boar', 'bear', 'deer', 'horse'] },
            stance: { type: 'STRING', enum: ['auto', 'shooter', 'melee_1h', 'melee_2h', 'melee_shield'] },
            posture: { type: 'STRING', enum: ['Standing', 'Crouched', 'Reared', 'Prone'] },
            heightCm: { type: 'NUMBER' },
            massKg: { type: 'NUMBER' },
            zeroRangeM: { type: 'NUMBER' },
            skill: { type: 'NUMBER', description: 'Firearm shooting skill 1-10 (1=untrained, 4=militia/conscript, 6=regular soldier, 8=marksman/SOF)' },
            marksmanship: { type: 'NUMBER', description: 'Long-range precision ballistics / dope / wind-reading skill 1-10' },
            archerySkill: { type: 'NUMBER', description: 'Bow/crossbow archery skill 1-10' },
            meleeSkill: { type: 'NUMBER', description: 'Melee combat skill 1-10' },
            throwSkill: { type: 'NUMBER', description: 'Grenade/object throwing skill 1-10' },
            strength: { type: 'NUMBER', description: 'Physical strength 1-10' },
            agility: { type: 'NUMBER', description: 'Physical agility/speed 1-10' },
            endurance: { type: 'NUMBER', description: 'Cardiorespiratory stamina & anaerobic conditioning 1-10' },
            muzzleDevice: { type: 'STRING', enum: ['none', 'flash_hider', 'brake', 'suppressor'] },
            weaponOptic: { type: 'STRING', enum: ['standard', 'irons', 'red_dot', 'holo_mag', 'acog_4x', 'lpvo_1_6x', 'scope_mr', 'scope_elr'] },
            stockMod: { type: 'STRING', enum: ['standard', 'prs_precision', 'light_carbine', 'folded_none'] },
            gripMod: { type: 'STRING', enum: ['standard', 'vertical_foregrip', 'angled_foregrip', 'ergo_pistol_grip', 'ergo_vfg_combo'] },
            underbarrel: { type: 'STRING', enum: ['none', 'bipod', 'heavy_bipod', 'rail_laser', 'ubgl_m203', 'ubgl_gp25'] },
            choke: { type: 'STRING', enum: ['none', 'cylinder', 'improved_cylinder', 'modified', 'full'] },
            weaponId: { type: 'STRING', enum: weaponIds },
            ammoId: { type: 'STRING', enum: ammoIds },
            meleeWeaponId: { type: 'STRING', enum: meleeIds.length > 0 ? meleeIds : ['mwpn_unarmed'] },
            shieldId: { type: 'STRING', enum: shieldIds.length > 0 ? shieldIds : ['shd_none'] },
            bodyArmor: { type: 'STRING', enum: armorIds },
            helmet: { type: 'STRING', enum: helmIds },
            visionOptic: { type: 'STRING', enum: ['none', 'gen3_nvg', 'thermal_ti', 'flashlight'] }
          }
        },
        notes: { type: 'STRING' }
      }
    },
    promptHint: `Create a grounded combatant using ONLY valid IDs from the current catalog below (or "" / "none" if no fitting gear exists):\n${catalogLines}`
  };
}

export function sanitizeAiEntry(tab, raw) {
  if (!raw || typeof raw !== 'object') return {};
  if (tab === 'weapons') {
    const weaponCategory = cleanEnum(raw.weaponCategory, ['firearm', 'bow', 'crossbow'], 'firearm');
    const isArch = weaponCategory === 'bow' || weaponCategory === 'crossbow';
    const out = {
      name: String(raw.name || (isArch ? 'Custom Bow' : 'Custom Firearm')).trim(),
      weaponCategory,
      sightHeightMm: cleanNum(raw.sightHeightMm, 5, 160, isArch ? 40 : 40, 1),
      barrelLengthMm: cleanNum(raw.barrelLengthMm, 40, 2500, isArch ? 800 : 508, 0),
      barrelTwistInches: isArch ? 0 : cleanNum(raw.barrelTwistInches, 0, 120, 10, 2),
      twistDirection: cleanEnum(raw.twistDirection, ['right', 'left'], 'right'),
      accuracyMoa: cleanNum(raw.accuracyMoa, 0.1, 30, isArch ? 5.0 : 2.0, 2),
      massKg: cleanNum(raw.massKg, 0.3, 50, isArch ? 1.8 : 3.5, 2),
      cyclicRpm: cleanNum(raw.cyclicRpm, 1, 2000, isArch ? 16 : 600, 0),
      magCapacity: cleanNum(raw.magCapacity, 0, 1000, isArch ? 1 : 30, 0)
    };
    if (isArch) {
      out.bowProfile = cleanEnum(raw.bowProfile, ['longbow', 'recurve', 'compound', 'crossbow'], weaponCategory === 'crossbow' ? 'crossbow' : 'recurve');
      out.drawWeightLbs = cleanNum(raw.drawWeightLbs, 10, 1600, weaponCategory === 'crossbow' ? 185 : 70, 0);
      out.drawLengthIn = cleanNum(raw.drawLengthIn, 6, 42, weaponCategory === 'crossbow' ? 15 : 29, 1);
      out.braceHeightIn = cleanNum(raw.braceHeightIn, 1.5, 12, weaponCategory === 'crossbow' ? 4.5 : 6.5, 1);
      out.bowEfficiency = cleanNum(raw.bowEfficiency, 0.45, 0.94, 0.78, 2);
      out.virtualMassGrains = cleanNum(raw.virtualMassGrains, 30, 2500, weaponCategory === 'crossbow' ? 360 : 220, 0);
    }
    return out;
  }
  if (tab === 'ammo') {
    const dragModel = cleanEnum(raw.dragModel, ['G1', 'G7', 'SPHERE', 'ARROW'], 'G1');
    const isArrow = dragModel === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(raw.bulletType);
    const out = {
      name: String(raw.name || (isArrow ? 'Custom Arrow / Bolt' : 'Custom Cartridge')).trim(),
      massGrains: cleanNum(raw.massGrains, 0.1, 3000, isArrow ? 480 : 150, 2),
      diameterMm: cleanNum(raw.diameterMm, 0.5, 50, isArrow ? 8.5 : 7.82, 2),
      lengthMm: cleanNum(raw.lengthMm, 0.5, 1200, isArrow ? 760 : 28, 1),
      pelletCount: cleanNum(raw.pelletCount, 1, 600, 1, 0),
      boreDiameterMm: isArrow ? 0 : cleanNum(raw.boreDiameterMm, 0, 50, 0, 2),
      wadMassGrains: isArrow ? 0 : cleanNum(raw.wadMassGrains, 0, 200, 0, 1),
      patternModifier: cleanNum(raw.patternModifier, 0.2, 3, 1.0, 2),
      ballisticCoefficient: cleanNum(raw.ballisticCoefficient, 0.01, 2.5, dragModel === 'SPHERE' ? 0.06 : dragModel === 'ARROW' ? 1.0 : 0.35, 3),
      dragModel,
      bulletType: cleanEnum(raw.bulletType, ['FMJ', 'OTM', 'JHP', 'AP', 'Pellet', 'Slug', 'Broadhead', 'Bodkin', 'FieldPoint'], isArrow ? 'Broadhead' : 'FMJ'),
      caseCapacityGrH2O: isArrow ? 54 : cleanNum(raw.caseCapacityGrH2O, 2, 400, 54, 1),
      propellantMassGrains: isArrow ? 0 : cleanNum(raw.propellantMassGrains, 0, 250, 44, 1),
      propellantClass: cleanEnum(raw.propellantClass, PROPELLANT_KEYS, 'medium_rifle')
    };
    if (isArrow) {
      out.tipAreaMm2 = cleanNum(raw.tipAreaMm2, 1, 60, out.bulletType === 'Bodkin' ? 2.4 : out.bulletType === 'FieldPoint' ? 7.5 : 14.0, 1);
      out.bladeWidthMm = cleanNum(raw.bladeWidthMm, 2, 60, out.bulletType === 'Broadhead' ? 26.0 : 7.5, 1);
    }
    return out;
  }
  if (tab === 'armors') {
    const slot = cleanEnum(raw.slot, ['body', 'helmet'], 'body');
    return {
      name: String(raw.name || 'Custom Armor').trim(),
      slot,
      era: cleanEnum(raw.era, ['modern', 'ww2', '1800s', 'historical', 'all'], 'modern'),
      coversMode: slot === 'helmet'
        ? 'head'
        : cleanEnum(raw.coversMode, ['thorax', 'thorax_abd', 'thorax_abd_arms', 'full_body'], 'thorax_abd'),
      massKg: cleanNum(raw.massKg, 0, 80, slot === 'helmet' ? 1.5 : 4.5, 2),
      thicknessMm: cleanNum(raw.thicknessMm, 0.1, 100, 8, 2),
      rho: cleanNum(raw.rho, 100, 20000, 1440, 0),
      ryieldMpa: cleanNum(raw.ryieldMpa, 1, 20000, 1350, 0),
      apFactor: cleanNum(raw.apFactor, 0.1, 1.2, 0.45, 2),
      spitzerCut: cleanNum(raw.spitzerCut, 0.05, 1.0, 0.5, 2),
      bfdScale: cleanNum(raw.bfdScale, 0, 1.5, 0.6, 2),
      cutDefeatJ: cleanNum(raw.cutDefeatJ, 0, 5000, 200, 0),
      pierceDefeatJ: cleanNum(raw.pierceDefeatJ, 0, 5000, 120, 0),
      pierceTipFactor: cleanNum(raw.pierceTipFactor, 0.1, 1.0, 0.7, 2),
      bluntDamping: cleanNum(raw.bluntDamping, 0, 0.95, 0.4, 2),
      flashAtten: cleanNum(raw.flashAtten, 0, 0.98, 0.8, 2),
      sustainedFactor: cleanNum(raw.sustainedFactor, 0.05, 1.0, 0.35, 2),
      meltRisk: raw.meltRisk === 'true' || raw.meltRisk === true ? 'true' : 'false'
    };
  }
  return Object.assign({}, raw);
}

/**
 * Call Gemini generateContent REST API with strict JSON schema for the active Data Manager tab.
 */
export async function queryGeminiForTab({
  apiKey,
  model = DEFAULT_AI_MODEL,
  tab = 'weapons',
  query = '',
  includeAmmo = true,
  ammoCount = 3,
  db = null,
  fetchImpl = fetch
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  if (!cleanKey) {
    throw new Error('Gemini API key is required.');
  }
  if (!cleanQuery) {
    throw new Error('Enter a description of the item you want to generate.');
  }

  const chosenModel = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
  const spec = buildAiTabSchemaSpec(tab, { includeAmmo, ammoCount, db });

  const propellantDoc = Object.entries(PROPELLANT_CLASSES)
    .map(([k, p]) => `${k}: ${p.label} (impetus ${Math.round(p.impetusJkg / 1000)} kJ/kg, start ${p.shotStartMpa} MPa)`)
    .join('; ');

  const systemText = [
    'You are an ordinance, ballistics, armor, and tactical equipment engineer populating a physics-driven tabletop simulation database.',
    'Use accurate real-world physical dimensions, masses, materials, ballistic coefficients, and propellant classes.',
    `Propellant classes available in this engine: ${propellantDoc}.`,
    'Return ONLY valid JSON matching the requested schema. Do not invent impossible values.',
    spec.promptHint
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: cleanQuery }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: spec.schema
      }
    })
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }

  if (!resp.ok) {
    const apiMsg = payload?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API error: ${apiMsg}`);
  }

  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  }

  const entry = sanitizeAiEntry(tab, parsed?.entry || parsed);
  const rawAmmoList = tab === 'weapons'
    ? (Array.isArray(parsed?.matchingAmmo) ? parsed.matchingAmmo : [])
    : tab === 'ammo'
      ? (Array.isArray(parsed?.additionalAmmo) ? parsed.additionalAmmo : [])
      : [];
  const matchingAmmo = rawAmmoList
    .filter((a) => a && typeof a === 'object')
    .map((a) => Object.assign(sanitizeAiEntry('ammo', a), { _checked: true }));

  return {
    tab,
    entry,
    matchingAmmo,
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Call Gemini generateContent REST API with strict JSON schema to populate vehicle
 * ignition, steering lock, immobilizer, alarm, and telematics specs for Hotwiring.
 */
export async function queryGeminiForVehicle({
  apiKey,
  model = DEFAULT_AI_MODEL,
  query = '',
  fetchImpl = fetch
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  if (!cleanKey) {
    throw new Error('Gemini API key is required.');
  }
  if (!cleanQuery) {
    throw new Error('Enter a vehicle make, model, and year/trim (e.g. "2004 Toyota Corolla" or "2022 Ford F-150").');
  }

  const chosenModel = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
  const schema = {
    type: 'OBJECT',
    required: [
      'vehicleName', 'immobilizer', 'steeringLock', 'shroudAccess',
      'wiringCondition', 'alarmType', 'hiddenKillSwitch', 'telematicsGps', 'notes'
    ],
    properties: {
      vehicleName: { type: 'STRING', description: 'Concise year, make, model, and trim (e.g. "2015 Kia Optima LX (Base Key-Turn)")' },
      immobilizer: {
        type: 'STRING',
        enum: ['none', 'resistor_vats', 'rf_transponder', 'smart_can', 'hardened_uwb_sgw'],
        description: 'none=pre-1995/military/tractors/unprotected non-immo trims; resistor_vats=late 80s-90s GM VATS/PassKey; rf_transponder=1996-2012 passive RFID chip key; smart_can=2012-2019 push-to-start rolling crypto / unsegmented CAN; hardened_uwb_sgw=2020+ SGW firewall, authenticated CAN-FD, or UWB key'
      },
      steeringLock: {
        type: 'STRING',
        enum: ['none', 'mech_pin', 'mech_club', 'escl_elec'],
        description: 'none=pre-1969/tractor/HMMWV; mech_pin=mechanical ignition steering pin; escl_elec=electronic steering column lock (push-to-start); mech_club=only if user mentions a steering wheel bar/club'
      },
      shroudAccess: {
        type: 'STRING',
        enum: ['exposed', 'plastic', 'armored'],
        description: 'exposed=old tractor/HMMWV/open under-dash; plastic=standard plastic column shroud; armored=recessed/armored column or shear-head bolts on modern/luxury/armored vehicles'
      },
      wiringCondition: {
        type: 'STRING',
        enum: ['color_coded', 'monochrome', 'corroded'],
        description: 'color_coded=classic/older direct looms; monochrome=modern multiplexed/unmarked harness; corroded=only if user mentions rust, beat-up, or derelict condition'
      },
      alarmType: {
        type: 'STRING',
        enum: ['none', 'factory_horn', 'tilt_backup'],
        description: 'none=old/utility/base without alarm; factory_horn=standard factory perimeter/ignition horn alarm; tilt_backup=luxury/modern/aftermarket tilt/glass/backup-battery siren'
      },
      hiddenKillSwitch: { type: 'BOOLEAN', description: 'True ONLY if user mentions an aftermarket/hidden kill switch or custom security.' },
      telematicsGps: { type: 'BOOLEAN', description: 'True for modern connected/fleet/EV/luxury vehicles with factory cellular telematics or GPS tracking (OnStar, FordPass, Tesla, etc.).' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence factual engineering summary of this exact vehicle\'s ignition, steering lock, and immobilizer architecture.' }
    }
  };

  const systemText = [
    'You are an automotive electrical and physical-security historian populating a tabletop RPG vehicle-security simulation.',
    'Given a vehicle year, make, model, trim, or condition, classify its real-world factory ignition immobilizer generation, steering column lock, column shroud access, wiring architecture, alarm, and factory telematics.',
    'Be historically accurate about regional/model exceptions (e.g., pre-1969 cars lacking steering locks, 1986-2002 GM VATS resistor keys, US-market 2011-2021 base key-turn Kia/Hyundai lacking immobilizers, 2018+ FCA/Stellantis SGW, 2020+ UWB smart keys, military HMMWV toggle-start).',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: cleanQuery }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: schema
      }
    })
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }
  if (!resp.ok) {
    const apiMsg = payload?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API error: ${apiMsg}`);
  }

  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  }

  return {
    vehicle: {
      vehiclePreset: 'custom',
      vehicleName: String(parsed?.vehicleName || cleanQuery).trim(),
      immobilizer: cleanEnum(parsed?.immobilizer, ['none', 'resistor_vats', 'rf_transponder', 'smart_can', 'hardened_uwb_sgw'], 'rf_transponder'),
      steeringLock: cleanEnum(parsed?.steeringLock, ['none', 'mech_pin', 'mech_club', 'escl_elec'], 'mech_pin'),
      shroudAccess: cleanEnum(parsed?.shroudAccess, ['exposed', 'plastic', 'armored'], 'plastic'),
      wiringCondition: cleanEnum(parsed?.wiringCondition, ['color_coded', 'monochrome', 'corroded'], 'monochrome'),
      alarmType: cleanEnum(parsed?.alarmType, ['none', 'factory_horn', 'tilt_backup'], 'factory_horn'),
      hiddenKillSwitch: Boolean(parsed?.hiddenKillSwitch),
      telematicsGps: Boolean(parsed?.telematicsGps),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Call Gemini generateContent REST API with strict JSON schema to populate lock
 * mechanism, pin count, security pins, tolerances, keyway, condition, and housing armor.
 */
export async function queryGeminiForLock({
  apiKey,
  model = DEFAULT_AI_MODEL,
  query = '',
  fetchImpl = fetch
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  if (!cleanKey) {
    throw new Error('Gemini API key is required.');
  }
  if (!cleanQuery) {
    throw new Error('Enter a lock make, model, or description (e.g. "Master Lock No. 3", "Abloy Protec2", "1880s Chubb safe").');
  }

  const chosenModel = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
  const schema = {
    type: 'OBJECT',
    required: [
      'lockName', 'mechanism', 'pinCount', 'securityPins',
      'tolerance', 'keyway', 'bitting', 'condition', 'shielding', 'notes'
    ],
    properties: {
      lockName: { type: 'STRING', description: 'Concise real-world lock name/model (e.g. "ABUS Granit 37/55", "Master Lock No. 3", "Schlage B60 Deadbolt")' },
      mechanism: {
        type: 'STRING',
        enum: ['warded', 'lever_tumbler', 'pin_tumbler', 'wafer', 'dimple', 'disc_detainer', 'tubular', 'safe_dial'],
        description: 'Core locking mechanism family'
      },
      pinCount: { type: 'INTEGER', description: 'Number of pins, levers, wafers, discs, wards, or safe wheels (1-11, e.g. 4-6 pin-tumbler, 5-7 lever, 9-11 Abloy discs, 3-4 safe wheels)' },
      securityPins: {
        type: 'STRING',
        enum: ['none', 'spools', 'serrated', 'serrated_spool', 'sidebar'],
        description: 'none=standard/tapered only; spools=spool pins/false gates; serrated=serrated/anti-pick notches; serrated_spool=spools+serrated+trap pins; sidebar=active sidebar/interactive element (Medeco, Mul-T-Lock interactive, Abloy, ASSA Twin, Schlage Primus)'
      },
      tolerance: {
        type: 'STRING',
        enum: ['loose', 'commercial', 'tight', 'high_sec'],
        description: 'loose=cheap/crude hardware (Master Lock #3, medieval iron); commercial=standard residential/commercial; tight=precision/master core (American 1100, ABUS); high_sec=high-security/anti-drill precision (Abloy, Medeco, Mul-T-Lock, S&G Group 2M/1)'
      },
      keyway: {
        type: 'STRING',
        enum: ['open_kw', 'medium_kw', 'paracentric'],
        description: 'open_kw=wide open keyway; medium_kw=standard warded profile; paracentric=tight paracentric/curtain shield'
      },
      bitting: {
        type: 'STRING',
        enum: ['mild', 'varied', 'extreme'],
        description: 'Typical key bitting complexity for this lock class (mild, varied, extreme)'
      },
      condition: {
        type: 'STRING',
        enum: ['clean', 'dusty', 'corroded', 'bound_frame'],
        description: 'clean by default; dusty/corroded/bound_frame only if user mentions age, outdoor weathering, rust, or warped door'
      },
      shielding: {
        type: 'STRING',
        enum: ['unshielded', 'deadbolt', 'shrouded_armor', 'vault_relocker'],
        description: 'unshielded=spring latch or unshielded/shimmable padlock shackle; deadbolt=standard deadbolt/guarded shackle; shrouded_armor=shrouded hardened steel + anti-drill plates; vault_relocker=safe hardplate + thermal/drill relocker'
      },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence factual locksport/security summary of this lock\'s internals and vulnerabilities.' }
    }
  };

  const systemText = [
    'You are a physical-security engineer and locksport historian populating a realistic tabletop RPG lockpicking simulation.',
    'Given a lock make, model, era, or description, classify its real-world locking mechanism, pin/disc/lever/wheel count, security pins/sidebars, machining tolerance, keyway, typical bitting, condition, and housing shielding.',
    'Be accurate about real locks (e.g., Master Lock No. 3 = 4-pin loose no security pins unshielded; American Lock 1100 = 5-pin serrated_spool tight deadbolt; Abloy Protec2 = 11-disc sidebar high_sec shrouded_armor; Medeco = 6-pin sidebar high_sec; Chubb detector = lever_tumbler; Sargent & Greenleaf 6730 = 3-wheel safe_dial).',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: cleanQuery }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: schema
      }
    })
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }
  if (!resp.ok) {
    const apiMsg = payload?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API error: ${apiMsg}`);
  }

  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  }

  const mechanism = cleanEnum(
    parsed?.mechanism,
    ['warded', 'lever_tumbler', 'pin_tumbler', 'wafer', 'dimple', 'disc_detainer', 'tubular', 'safe_dial'],
    'pin_tumbler'
  );
  const maxByMech = {
    warded: 5,
    lever_tumbler: 8,
    pin_tumbler: 7,
    wafer: 6,
    dimple: 8,
    disc_detainer: 11,
    tubular: 8,
    safe_dial: 4
  };
  const pinCount = cleanNum(parsed?.pinCount, 1, maxByMech[mechanism] || 8, mechanism === 'safe_dial' ? 3 : 5, 0);

  return {
    lock: {
      lockPreset: 'custom',
      lockName: String(parsed?.lockName || cleanQuery).trim(),
      mechanism,
      pinCount,
      securityPins: cleanEnum(parsed?.securityPins, ['none', 'spools', 'serrated', 'serrated_spool', 'sidebar'], 'none'),
      tolerance: cleanEnum(parsed?.tolerance, ['loose', 'commercial', 'tight', 'high_sec'], 'commercial'),
      keyway: cleanEnum(parsed?.keyway, ['open_kw', 'medium_kw', 'paracentric'], 'medium_kw'),
      bitting: cleanEnum(parsed?.bitting, ['mild', 'varied', 'extreme'], 'varied'),
      condition: cleanEnum(parsed?.condition, ['clean', 'dusty', 'corroded', 'bound_frame'], 'clean'),
      shielding: cleanEnum(parsed?.shielding, ['unshielded', 'deadbolt', 'shrouded_armor', 'vault_relocker'], 'deadbolt'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Call Gemini generateContent REST API with strict JSON schema to populate
 * radio transceiver or drone RF link architecture (band, TX power, antenna, modulation, drone mode).
 */
export async function queryGeminiForComms({
  apiKey,
  model = DEFAULT_AI_MODEL,
  query = '',
  fetchImpl = fetch
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  if (!cleanKey) {
    throw new Error('Gemini API key is required.');
  }
  if (!cleanQuery) {
    throw new Error('Enter a radio or drone make/model (e.g. "AN/PRC-148 MBITR", "DJI Mavic 3", "WWII SCR-300", "Motorola XTS 5000").');
  }

  const chosenModel = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
  const schema = {
    type: 'OBJECT',
    required: [
      'systemName', 'band', 'txPowerW', 'antenna', 'modulation',
      'isDrone', 'droneHasGpsRth', 'txHeightM', 'rxHeightM', 'notes'
    ],
    properties: {
      systemName: { type: 'STRING', description: 'Concise real-world radio or drone system name (e.g., "AN/PRC-148 MBITR", "DJI Mavic 3 Pro", "Motorola XTS 5000")' },
      band: {
        type: 'STRING',
        enum: ['hf_15', 'vhf_low_50', 'vhf_high_150', 'uhf_450', 'uhf_900', 'ghz_24', 'ghz_58'],
        description: 'Primary operating frequency band (hf_15=3-30MHz NVIS/Skywave, vhf_low_50=30-88MHz military SINCGARS/WW2 FM, vhf_high_150=136-174MHz tactical/marine/civ, uhf_450=400-512MHz urban/police/FRS, uhf_900=868-928MHz ELRS/mesh, ghz_24=2.4GHz OcuSync/WiFi, ghz_58=5.8GHz FPV/short LOS)'
      },
      txPowerW: { type: 'NUMBER', description: 'Typical transmitter output power in Watts (0.05-1000, e.g., 0.5W FRS/DJI, 1W ELRS, 5W handheld tactical, 20W HF manpack, 50W vehicle rig)' },
      antenna: {
        type: 'STRING',
        enum: ['stubby', 'whip', 'long_whip', 'vehicle_mast', 'directional_patch', 'yagi_high_gain'],
        description: 'Typical primary antenna type for this system'
      },
      modulation: {
        type: 'STRING',
        enum: ['analog_fm', 'digital_clear', 'digital_enc', 'fhss_enc', 'drone_ctrl_vid'],
        description: 'analog_fm=unencrypted FM voice; digital_clear=DMR/P25 clear; digital_enc=AES encrypted digital; fhss_enc=frequency-hopping anti-jam encrypted (SINCGARS, HaveQuick, MANET); drone_ctrl_vid=UAV dual control+video+GNSS link'
      },
      isDrone: { type: 'BOOLEAN', description: 'True if this is an unmanned aerial vehicle / quadcopter / FPV drone link' },
      droneHasGpsRth: { type: 'BOOLEAN', description: 'True for GPS-assisted drones with Return-to-Home failsafe (DJI, recon UAVs); false for pure manual FPV drones or non-drones' },
      txHeightM: { type: 'NUMBER', description: 'Typical operator/transmitter antenna height in meters (e.g., 1.6-2.2 handheld/manpack, 3.5 vehicle mast)' },
      rxHeightM: { type: 'NUMBER', description: 'Typical receiver height in meters (e.g., 1.7 handheld, 60-300 drone operating altitude)' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence factual RF/EW summary covering frequency, encryption/anti-jamming, and practical tactical range.' }
    }
  };

  const systemText = [
    'You are a military RF communications and electronic warfare (EW) engineer populating a realistic tabletop RPG radio/drone link simulator.',
    'Given a radio transceiver, tactical handset, historical field radio, or drone/UAV model, classify its real-world frequency band, TX power (W), antenna, modulation/encryption/FHSS, drone dual-link status, GPS RTH capability, and typical antenna/flight heights.',
    'Be historically and technically accurate (e.g. Baofeng UV-5R = vhf_high_150 4W stubby analog_fm; AN/PRC-152/148 = vhf_low_50 5W long_whip fhss_enc; DJI Mavic 3 = ghz_24 0.5W directional_patch drone_ctrl_vid isDrone=true droneHasGpsRth=true rxHeightM=120; FPV ELRS = uhf_900 1W yagi_high_gain drone_ctrl_vid isDrone=true droneHasGpsRth=false; SCR-300 = vhf_low_50 0.3W long_whip analog_fm).',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: cleanQuery }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: schema
      }
    })
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }
  if (!resp.ok) {
    const apiMsg = payload?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API error: ${apiMsg}`);
  }

  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  }

  const isDrone = Boolean(parsed?.isDrone);
  const modulation = isDrone
    ? 'drone_ctrl_vid'
    : cleanEnum(parsed?.modulation, ['analog_fm', 'digital_clear', 'digital_enc', 'fhss_enc', 'drone_ctrl_vid'], 'digital_enc');

  return {
    comms: {
      systemPreset: 'custom',
      systemName: String(parsed?.systemName || cleanQuery).trim(),
      band: cleanEnum(parsed?.band, ['hf_15', 'vhf_low_50', 'vhf_high_150', 'uhf_450', 'uhf_900', 'ghz_24', 'ghz_58'], 'vhf_high_150'),
      txPowerW: cleanNum(parsed?.txPowerW, 0.05, 2000, 5, 2),
      antenna: cleanEnum(parsed?.antenna, ['stubby', 'whip', 'long_whip', 'vehicle_mast', 'directional_patch', 'yagi_high_gain'], 'whip'),
      modulation,
      isDrone: isDrone || modulation === 'drone_ctrl_vid',
      droneHasGpsRth: isDrone ? Boolean(parsed?.droneHasGpsRth) : false,
      txHeightM: cleanNum(parsed?.txHeightM, 0.5, 5000, 1.7, 1),
      rxHeightM: cleanNum(parsed?.rxHeightM, 0.5, 10000, isDrone ? 100 : 1.7, 1),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


export async function queryGeminiForClimbing({
  apiKey,
  model = DEFAULT_AI_MODEL,
  query,
  fetchImpl = fetch
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  if (!cleanKey) {
    throw new Error('Gemini API key is required.');
  }
  if (!cleanQuery) {
    throw new Error('Enter a cliff, building facade, or drop scenario (e.g. "El Capitan Granite", "5-story brick building", "15m bridge over river").');
  }

  const chosenModel = String(model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
  const schema = {
    type: 'OBJECT',
    required: [
      'routeName', 'heightM', 'angleDeg', 'surface', 'condition',
      'holdQuality', 'anchorType', 'landingSurface', 'notes'
    ],
    properties: {
      routeName: { type: 'STRING', description: 'Concise cliff, building wall, bridge, or drop description' },
      heightM: { type: 'NUMBER', description: 'Vertical pitch, wall height, or drop height in meters (1 to 400)' },
      angleDeg: { type: 'NUMBER', description: 'Wall angle in degrees (45=slab, 90=vertical, 105-120=overhang)' },
      surface: {
        type: 'STRING',
        enum: ['granite_rough', 'brick_masonry', 'tree_bark', 'smooth_limestone', 'smooth_concrete', 'loose_scree', 'glacier_ice'],
        description: 'Dominant rock, building, or structural surface friction category'
      },
      condition: {
        type: 'STRING',
        enum: ['dry', 'dusty_mud', 'wet_rain', 'icy'],
        description: 'Surface moisture/traction state'
      },
      holdQuality: {
        type: 'STRING',
        enum: ['ladder_jugs', 'good', 'moderate', 'poor', 'blank'],
        description: 'Available handholds/footholds or window/ledge features'
      },
      anchorType: {
        type: 'STRING',
        enum: ['massive_beam', 'two_bolt_eq', 'solid_cam_rock', 'ice_screw', 'rooftop_structure', 'hasty_marginal'],
        description: 'Typical realistic anchor option available at the top or belay ledge'
      },
      landingSurface: {
        type: 'STRING',
        enum: ['concrete_rock', 'soil_turf', 'mud_gravel', 'deep_snow_brush', 'shallow_water', 'deep_water'],
        description: 'Landing surface directly beneath the wall or drop'
      },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence climbing/fall hazard note covering holds, protection, and landing below.' }
    }
  };

  const systemText = [
    'You are a mountaineering, tactical vertical entry, and structural safety expert populating a physics-driven climbing & fall calculator.',
    'Given a cliff face, building facade, industrial structure, tree, or fall drop description, return accurate physical route height (m), wall angle (deg), surface friction type, moisture condition, hold quality, typical top anchor option, and landing surface below.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: cleanQuery }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: schema
      }
    })
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }
  if (!resp.ok) {
    const apiMsg = payload?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API error: ${apiMsg}`);
  }

  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    parsed = JSON.parse(cleaned);
  }

  const cleanHeight = cleanNum(parsed?.heightM, 1, 400, 15, 1);
  return {
    climbing: {
      preset: 'custom',
      routeName: String(parsed?.routeName || cleanQuery).trim(),
      heightM: cleanHeight,
      fallDistanceM: cleanHeight,
      angleDeg: cleanNum(parsed?.angleDeg, 35, 130, 88, 0),
      surface: cleanEnum(parsed?.surface, ['granite_rough', 'brick_masonry', 'tree_bark', 'smooth_limestone', 'smooth_concrete', 'loose_scree', 'glacier_ice'], 'granite_rough'),
      condition: cleanEnum(parsed?.condition, ['dry', 'dusty_mud', 'wet_rain', 'icy'], 'dry'),
      holdQuality: cleanEnum(parsed?.holdQuality, ['ladder_jugs', 'good', 'moderate', 'poor', 'blank'], 'moderate'),
      anchorType: cleanEnum(parsed?.anchorType, ['massive_beam', 'two_bolt_eq', 'solid_cam_rock', 'ice_screw', 'rooftop_structure', 'hasty_marginal'], 'rooftop_structure'),
      landingSurface: cleanEnum(parsed?.landingSurface, ['concrete_rock', 'soil_turf', 'mud_gravel', 'deep_snow_brush', 'shallow_water', 'deep_water'], 'concrete_rock'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


async function requestGeminiJson({ apiKey, model, query, systemText, schema, fetchImpl = fetch }) {
  const cleanKey = String(apiKey || '').trim();
  const cleanQuery = String(query || '').trim();
  const chosenModel = String(model || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  if (!cleanKey) throw new Error('Gemini API key is empty. Open API Settings and paste your key.');
  if (!cleanQuery) throw new Error('Enter a description first.');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`;
  const resp = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts: [{ text: cleanQuery }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseSchema: schema
      }
    })
  });

  let payload = null;
  try {
    payload = await resp.json();
  } catch {
    throw new Error(`Gemini API HTTP ${resp.status} (non-JSON response)`);
  }
  if (!resp.ok) {
    const apiMsg = payload?.error?.message || `HTTP ${resp.status}`;
    throw new Error(`Gemini API error: ${apiMsg}`);
  }

  const rawText = payload?.candidates?.[0]?.content?.parts
    ?.map((p) => p?.text || '')
    .join('')
    .trim();
  if (!rawText) throw new Error('Gemini returned an empty response.');

  try {
    return { parsed: JSON.parse(rawText), chosenModel, cleanQuery };
  } catch {
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
    return { parsed: JSON.parse(cleaned), chosenModel, cleanQuery };
  }
}

/**
 * Query Gemini to estimate water temperature, current, width, depth, sea state, and substrate
 * for any described river, lake, strait, canal, or open ocean scenario.
 */
export async function queryGeminiForWater({ apiKey, model = DEFAULT_GEMINI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: ['waterName', 'crossingWidthM', 'waterDepthM', 'waterTempC', 'currentSpeedMs', 'seaState', 'bedSubstrate', 'notes'],
    properties: {
      waterName: { type: 'STRING', description: 'Concise waterway, river, sea, or immersion description' },
      crossingWidthM: { type: 'NUMBER', description: 'Typical crossing width or open swim distance in meters (2 to 5000)' },
      waterDepthM: { type: 'NUMBER', description: 'Typical channel or ford depth in meters (0.4 to 100)' },
      waterTempC: { type: 'NUMBER', description: 'Realistic seasonal water temperature in Celsius (-1.5 to 35)' },
      currentSpeedMs: { type: 'NUMBER', description: 'Typical river or tidal current velocity in m/s (0 to 5)' },
      seaState: {
        type: 'STRING',
        enum: ['glass_calm', 'light_chop', 'rough_swell', 'whitewater_rapids'],
        description: 'Surface chop, swell, or whitewater rapids state'
      },
      bedSubstrate: {
        type: 'STRING',
        enum: ['sand_firm', 'cobble_rock', 'silt_mud', 'slick_boulders'],
        description: 'Streambed or bank footing surface'
      },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence hydrological & cold-water hazard note.' }
    }
  };

  const systemText = [
    'You are an oceanographer, swiftwater rescue instructor, and cold-water physiologist populating a tactical swimming & hypothermia solver.',
    'Given a river, canal, sea, alpine meltwater, or weather/season waterway description, return realistic width (m), depth (m), water temperature (°C), current speed (m/s), surface wave/chop state, and bed footing.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    swimming: {
      preset: 'custom',
      waterName: String(parsed?.waterName || cleanQuery).trim(),
      crossingWidthM: cleanNum(parsed?.crossingWidthM, 2, 5000, 35, 1),
      waterDepthM: cleanNum(parsed?.waterDepthM, 0.3, 200, 2.5, 1),
      waterTempC: cleanNum(parsed?.waterTempC, -2, 38, 10, 1),
      currentSpeedMs: cleanNum(parsed?.currentSpeedMs, 0, 6, 1.0, 2),
      seaState: cleanEnum(parsed?.seaState, ['glass_calm', 'light_chop', 'rough_swell', 'whitewater_rapids'], 'light_chop'),
      bedSubstrate: cleanEnum(parsed?.bedSubstrate, ['sand_firm', 'cobble_rock', 'silt_mud', 'slick_boulders'], 'cobble_rock'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Query Gemini to populate realistic weather, atmosphere, wind, visibility, and latitude
 * for the Atmosphere & Environment modal (e.g., "Mediterranean Fall day weather").
 */
export async function queryGeminiForAtmosphere({ apiKey, model = DEFAULT_GEMINI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: ['tempC', 'pressureHpa', 'humidityPct', 'windSpeedMs', 'windDirDeg', 'visibilityM', 'ambientLight', 'latitudeDeg', 'notes'],
    properties: {
      tempC: { type: 'NUMBER', description: 'Air temperature in Celsius (-55 to 55)' },
      pressureHpa: { type: 'NUMBER', description: 'Barometric station pressure in hPa (500 to 1050; lower at high mountain altitude)' },
      humidityPct: { type: 'NUMBER', description: 'Relative humidity percentage (0 to 100)' },
      windSpeedMs: { type: 'NUMBER', description: 'Mean surface wind speed in m/s (0 to 50)' },
      windDirDeg: { type: 'NUMBER', description: 'Wind direction from true North in degrees (0 to 359)' },
      visibilityM: { type: 'NUMBER', description: 'Atmospheric horizontal visibility in meters (15 in dense fog/blizzard to 10000 in clear air)' },
      ambientLight: {
        type: 'STRING',
        enum: ['daylight', 'twilight', 'starlight', 'pitch_dark'],
        description: 'Time-of-day ambient lighting tier matching the prompt'
      },
      latitudeDeg: { type: 'NUMBER', description: 'Representative latitude in degrees (-90 to 90)' },
      notes: { type: 'STRING', description: 'Brief 1-sentence weather summary.' }
    }
  };

  const systemText = [
    'You are a field meteorologist & ballistics weather officer populating an atmospheric environment panel.',
    'Given a region, season, altitude, time of day, or storm description, return accurate realistic air temperature (°C), station barometric pressure (hPa — remember high altitude lowers hPa significantly!), relative humidity (%), wind speed (m/s), wind direction (°), optical visibility (m, capped 10000), ambientLight tier, and latitude (°).',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    environment: {
      tempC: cleanNum(parsed?.tempC, -60, 60, 18, 1),
      pressureHpa: cleanNum(parsed?.pressureHpa, 500, 1100, 1013, 0),
      humidityPct: cleanNum(parsed?.humidityPct, 0, 100, 55, 0),
      windSpeedMs: cleanNum(parsed?.windSpeedMs, 0, 60, 4.2, 1),
      windDirDeg: cleanNum(parsed?.windDirDeg, 0, 359, 270, 0),
      visibilityM: cleanNum(parsed?.visibilityM, 1, 10000, 5000, 0),
      ambientLight: cleanEnum(parsed?.ambientLight, ['daylight', 'twilight', 'starlight', 'pitch_dark'], 'daylight'),
      latitudeDeg: cleanNum(parsed?.latitudeDeg, -90, 90, 35, 1)
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Query Gemini to populate realistic ordnance mass, casing weight, fuzing category,
 * and blast/Gurney specs for historical UXO, military mines, or tactical traps.
 */
export async function queryGeminiForEod({ apiKey, model = DEFAULT_GEMINI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: ['deviceName', 'triggerType', 'wiring', 'hasAntiHandling', 'fillerMassG', 'caseMassG', 'tntEquiv', 'gurneyConstMs', 'triggerToleranceMm', 'concealedCamo', 'notes'],
    properties: {
      deviceName: { type: 'STRING', description: 'Concise historical ordnance, mine, or tactical munition name' },
      triggerType: {
        type: 'STRING',
        enum: ['pull_tripwire', 'tension_release', 'pressure_plate', 'pressure_release', 'mercury_tilt', 'rcied_rf', 'timer_chemical', 'command_demolition'],
        description: 'Dominant fuzing or trigger switch category'
      },
      wiring: {
        type: 'STRING',
        enum: ['clean_single', 'dual_color', 'monocolor_ratsnest'],
        description: 'Wiring / mechanical lead complexity'
      },
      hasAntiHandling: { type: 'BOOLEAN', description: 'True if ordnance commonly includes an auxiliary anti-lift or secondary booby trap' },
      fillerMassG: { type: 'NUMBER', description: 'Explosive filler charge mass in grams (10 to 50000)' },
      caseMassG: { type: 'NUMBER', description: 'Fragmentation steel/metal casing mass in grams (0 to 120000)' },
      tntEquiv: { type: 'NUMBER', description: 'TNT relative effectiveness factor (0.5 to 1.8)' },
      gurneyConstMs: { type: 'NUMBER', description: 'Gurney fragment characteristic velocity in m/s (1500 to 3100)' },
      triggerToleranceMm: { type: 'NUMBER', description: 'Typical trigger actuation travel in mm (0.5 to 15)' },
      concealedCamo: { type: 'NUMBER', description: 'Concealment difficulty tier 0 to 10' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence EOD hazard & render-safe consideration note (no assembly instructions).' }
    }
  };

  const systemText = [
    'You are a military explosive ordnance disposal (EOD) encyclopedia assistant populating a tabletop ballistics & UXO simulator.',
    'Given a named military mine, artillery shell UXO, breaching charge, or tactical scenario archetype, return high-level reference parameters: munition name, fuze/trigger category, lead complexity, whether anti-handling features are typical, explosive filler mass (g), casing mass (g), TNT relative effectiveness, Gurney constant (m/s), trigger travel tolerance (mm), concealment (0-10), and a brief hazard note.',
    'Do NOT include operational assembly or fabrication steps. Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    eod: {
      preset: 'custom',
      deviceName: String(parsed?.deviceName || cleanQuery).trim(),
      triggerType: cleanEnum(parsed?.triggerType, ['pull_tripwire', 'tension_release', 'pressure_plate', 'pressure_release', 'mercury_tilt', 'rcied_rf', 'timer_chemical', 'command_demolition'], 'pull_tripwire'),
      wiring: cleanEnum(parsed?.wiring, ['clean_single', 'dual_color', 'monocolor_ratsnest'], 'clean_single'),
      hasAntiHandling: Boolean(parsed?.hasAntiHandling),
      fillerMassG: cleanNum(parsed?.fillerMassG, 10, 50000, 180, 0),
      caseMassG: cleanNum(parsed?.caseMassG, 0, 120000, 210, 0),
      tntEquiv: cleanNum(parsed?.tntEquiv, 0.3, 2.0, 1.25, 2),
      gurneyConstMs: cleanNum(parsed?.gurneyConstMs, 1000, 3500, 2600, 0),
      triggerToleranceMm: cleanNum(parsed?.triggerToleranceMm, 0.3, 25, 3.0, 1),
      concealedCamo: cleanNum(parsed?.concealedCamo, 0, 10, 4, 0),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Query Gemini to estimate door/wall material, thickness, swing direction, and locking hardware
 * for any described tactical barrier (e.g., "Heavy steel hospital fire door").
 */
export async function queryGeminiForBreaching({ apiKey, model = DEFAULT_GEMINI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: ['targetName', 'obsKind', 'doorSwing', 'material', 'thicknessMm', 'lockState', 'notes'],
    properties: {
      targetName: { type: 'STRING', description: 'Concise door, gate, partition, or structural barrier description' },
      obsKind: { type: 'STRING', enum: ['door', 'wall'], description: 'Whether the barrier is a hinged/latched door or solid wall/partition' },
      doorSwing: { type: 'STRING', enum: ['inswing', 'outswing', 'none_wall'], description: 'Door swing direction or none_wall for walls/gates' },
      material: {
        type: 'STRING',
        enum: ['drywall', 'softwood', 'hardwood', 'sandbag', 'brick', 'concrete', 'car_door', 'mild_steel', 'rha_steel', 'ballistic_glass'],
        description: 'Dominant structural barrier material'
      },
      thicknessMm: { type: 'NUMBER', description: 'Structural core thickness in mm (2 to 1000)' },
      lockState: {
        type: 'STRING',
        enum: ['none', 'latch', 'deadbolt', 'security_3pt', 'barricaded'],
        description: 'Hardware locking or bracing tier'
      },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence tactical entry / frame construction note.' }
    }
  };

  const systemText = [
    'You are a tactical entry instructor & structural engineer populating a breaching calculator.',
    'Given any building door, security hatch, chain, or wall description, return realistic barrier kind (door/wall), swing direction, dominant structural material, thickness in mm, locking hardware tier, and a brief entry note.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const kind = cleanEnum(parsed?.obsKind, ['door', 'wall'], 'door');
  return {
    breaching: {
      preset: 'custom',
      targetName: String(parsed?.targetName || cleanQuery).trim(),
      obsKind: kind,
      mode: kind === 'wall' ? 'structural_wall' : 'mechanical',
      doorSwing: cleanEnum(parsed?.doorSwing, ['inswing', 'outswing', 'none_wall'], kind === 'wall' ? 'none_wall' : 'inswing'),
      material: cleanEnum(parsed?.material, ['drywall', 'softwood', 'hardwood', 'sandbag', 'brick', 'concrete', 'car_door', 'mild_steel', 'rha_steel', 'ballistic_glass'], 'hardwood'),
      thicknessMm: cleanNum(parsed?.thicknessMm, 1, 1500, 48, 1),
      lockState: cleanEnum(parsed?.lockState, ['none', 'latch', 'deadbolt', 'security_3pt', 'barricaded'], kind === 'wall' ? 'none' : 'deadbolt'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Use Gemini API to look up realistic portion nutrition (kcal, water content in mL, warm/hot drink status)
 * for any described food ration, meal, fruit, soup, or beverage.
 */
export async function queryGeminiForNutrition({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['itemName', 'kcal', 'waterMl', 'isWarmDrink', 'notes'],
    properties: {
      itemName: { type: 'STRING', description: 'Clean short portion name including weight/volume (e.g., "Chicken MRE Entree (340 g)" or "Hot Mug of Sweet Tea (350 mL)")' },
      kcal: { type: 'NUMBER', description: 'Total metabolizable energy in kilocalories (kcal) for this exact portion (0-6000)' },
      waterMl: { type: 'NUMBER', description: 'Total free + moisture water content in milliliters (mL) delivered by this portion (0-4000)' },
      isWarmDrink: { type: 'BOOLEAN', description: 'True ONLY if this portion is a hot beverage, hot broth, or steaming hot meal that provides minor warming' },
      notes: { type: 'STRING', description: 'Brief 1-sentence breakdown of portion size, macros/hydration, or electrolyte note.' }
    }
  };

  const systemText = [
    'You are a field nutritionist and military rations analyst populating a survival metabolism tracker.',
    'Given ANY food item, ration pack, cooked meal, wild forage, or drink with an optional quantity/portion size, estimate realistic total kilocalories (kcal) and total water/moisture content (mL) for the WHOLE described portion.',
    'Respect specified sizes (e.g., "1 L canteen", "half an apple", "2 MREs", "bowl of chicken soup 400g"). If no size is specified, assume 1 realistic single serving.',
    'Remember high-moisture foods (stews, fruits, melons, soups, wet vegetables) carry meaningful waterMl; dry crackers/jerky carry near-zero waterMl.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    nutrition: {
      itemName: String(parsed?.itemName || cleanQuery).trim(),
      kcal: cleanNum(parsed?.kcal, 0, 8000, 350, 0),
      waterMl: cleanNum(parsed?.waterMl, 0, 5000, 150, 0),
      isWarmDrink: Boolean(parsed?.isWarmDrink),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Use Gemini API to populate a Field Tracking & Sign Reading scenario from a natural description.
 */
export async function queryGeminiForTracking({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['trailName', 'mode', 'substrate', 'totalMassKg', 'contactAreaM2', 'gait', 'groupCount', 'bleedRateMlSec', 'elapsedHours', 'windSpeedMs', 'precip', 'disturbance', 'lightCondition', 'counterTracking', 'notes'],
    properties: {
      trailName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['follow_trail', 'locate_sign', 'blood_follow', 'counter_track'] },
      substrate: { type: 'STRING', enum: ['wet_mud', 'fresh_snow', 'crusted_snow', 'soft_sand', 'forest_duff', 'tall_grass', 'dry_hardpack', 'gravel_scree', 'asphalt_rock'] },
      totalMassKg: { type: 'NUMBER' },
      contactAreaM2: { type: 'NUMBER' },
      gait: { type: 'STRING', enum: ['walk', 'jog_run', 'sprint', 'sneak', 'limp', 'crawl_drag'] },
      groupCount: { type: 'INTEGER' },
      bleedRateMlSec: { type: 'NUMBER' },
      elapsedHours: { type: 'NUMBER' },
      windSpeedMs: { type: 'NUMBER' },
      precip: { type: 'STRING', enum: ['none', 'dew_fog', 'light_rain', 'heavy_rain', 'snowfall'] },
      disturbance: { type: 'STRING', enum: ['isolated', 'wildlife', 'moderate_foot', 'heavy_traffic'] },
      lightCondition: { type: 'STRING', enum: ['daylight', 'low_raking_sun', 'twilight', 'starlight_flashlight', 'pitch_dark_unaided', 'nvg', 'thermal_optic'] },
      counterTracking: { type: 'STRING', enum: ['none', 'walk_hard_rock', 'stream_wade', 'indian_file', 'brush_sweep', 'false_spoor'] },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an experienced wilderness man-tracker & reconnaissance scout populating a field tracking physics calculator.',
    'Given any trail scenario (terrain, weather, elapsed time, quarry count/load, animal or human footwear, bleeding or counter-tracking), output realistic physical parameters.',
    'Boot sole area is ~0.024-0.026 m2; wolf paw ~0.0045 m2; deer hoof ~0.0028 m2; bear paw ~0.022 m2.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    tracking: {
      preset: 'custom',
      quarryPreset: 'custom',
      trailName: String(parsed?.trailName || cleanQuery).trim(),
      mode: cleanEnum(parsed?.mode, ['follow_trail', 'locate_sign', 'blood_follow', 'counter_track'], 'follow_trail'),
      substrate: cleanEnum(parsed?.substrate, ['wet_mud', 'fresh_snow', 'crusted_snow', 'soft_sand', 'forest_duff', 'tall_grass', 'dry_hardpack', 'gravel_scree', 'asphalt_rock'], 'wet_mud'),
      totalMassKg: cleanNum(parsed?.totalMassKg, 5, 2500, 95, 1),
      contactAreaM2: cleanNum(parsed?.contactAreaM2, 0.001, 0.4, 0.025, 4),
      gait: cleanEnum(parsed?.gait, ['walk', 'jog_run', 'sprint', 'sneak', 'limp', 'crawl_drag'], 'walk'),
      groupCount: Math.round(cleanNum(parsed?.groupCount, 1, 50, 1, 0)),
      bleedRateMlSec: cleanNum(parsed?.bleedRateMlSec, 0, 50, 0, 2),
      elapsedHours: cleanNum(parsed?.elapsedHours, 0, 336, 2.0, 2),
      windSpeedMs: cleanNum(parsed?.windSpeedMs, 0, 50, 3.0, 1),
      precip: cleanEnum(parsed?.precip, ['none', 'dew_fog', 'light_rain', 'heavy_rain', 'snowfall'], 'none'),
      disturbance: cleanEnum(parsed?.disturbance, ['isolated', 'wildlife', 'moderate_foot', 'heavy_traffic'], 'isolated'),
      lightCondition: cleanEnum(parsed?.lightCondition, ['daylight', 'low_raking_sun', 'twilight', 'starlight_flashlight', 'pitch_dark_unaided', 'nvg', 'thermal_optic'], 'daylight'),
      counterTracking: cleanEnum(parsed?.counterTracking, ['none', 'walk_hard_rock', 'stream_wade', 'indian_file', 'brush_sweep', 'false_spoor'], 'none'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Use Gemini API to populate a Crime-Scene Forensics reconstruction scenario.
 */
export async function queryGeminiForForensics({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'mode', 'woundClass', 'gsrStipple', 'brassPattern', 'spatterType', 'impactAngleDeg', 'bulletCaliberMm', 'actualHoursDead', 'envTempC', 'bodyClothing', 'sceneContam', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['ballistic_scene', 'blood_spatter', 'body_tod', 'melee_toolmark'] },
      woundClass: { type: 'STRING', enum: ['rifle_hv_cavitation', 'small_caliber_fmj', 'shotgun_wad_pellets', 'edged_blade', 'heavy_blunt', 'blast_frag'] },
      gsrStipple: { type: 'STRING', enum: ['none', 'contact_soot_star', 'close_tattoo_lt60cm', 'intermediate_60_120cm', 'distant_gt120cm'] },
      brassPattern: { type: 'STRING', enum: ['none_absent', 'tight_extractor', 'scattered_auto', 'policed_missing'] },
      spatterType: { type: 'STRING', enum: ['none', 'passive_drip', 'arterial_spurt', 'medium_blunt_swing', 'high_vel_gunshot'] },
      impactAngleDeg: { type: 'NUMBER' },
      bulletCaliberMm: { type: 'NUMBER' },
      actualHoursDead: { type: 'NUMBER' },
      envTempC: { type: 'NUMBER' },
      bodyClothing: { type: 'STRING', enum: ['nude', 'light_shirt', 'heavy_jacket'] },
      sceneContam: { type: 'STRING', enum: ['untouched', 'first_responder_walked', 'rain_fire_hose', 'deliberately_staged'] },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are a forensic pathologist & crime-scene reconstructionist populating a tactical crime-scene solver.',
    'Given a scene description (shootout, execution, stabbing, blunt assault, cold outdoor body dump, etc.), return realistic wound class, GSR range evidence, brass casing dispersion, bloodspatter type/angle, caliber in mm (0 if non-firearm), time since death in hours, ambient temp C, clothing, and contamination tier.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    forensics: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      mode: cleanEnum(parsed?.mode, ['ballistic_scene', 'blood_spatter', 'body_tod', 'melee_toolmark'], 'ballistic_scene'),
      woundClass: cleanEnum(parsed?.woundClass, ['rifle_hv_cavitation', 'small_caliber_fmj', 'shotgun_wad_pellets', 'edged_blade', 'heavy_blunt', 'blast_frag'], 'small_caliber_fmj'),
      gsrStipple: cleanEnum(parsed?.gsrStipple, ['none', 'contact_soot_star', 'close_tattoo_lt60cm', 'intermediate_60_120cm', 'distant_gt120cm'], 'none'),
      brassPattern: cleanEnum(parsed?.brassPattern, ['none_absent', 'tight_extractor', 'scattered_auto', 'policed_missing'], 'none_absent'),
      spatterType: cleanEnum(parsed?.spatterType, ['none', 'passive_drip', 'arterial_spurt', 'medium_blunt_swing', 'high_vel_gunshot'], 'passive_drip'),
      impactAngleDeg: cleanNum(parsed?.impactAngleDeg, 5, 90, 40, 0),
      bulletCaliberMm: cleanNum(parsed?.bulletCaliberMm, 0, 45, 9, 2),
      actualHoursDead: cleanNum(parsed?.actualHoursDead, 0.1, 168, 4.0, 1),
      envTempC: cleanNum(parsed?.envTempC, -30, 50, 20, 1),
      bodyClothing: cleanEnum(parsed?.bodyClothing, ['nude', 'light_shirt', 'heavy_jacket'], 'light_shirt'),
      sceneContam: cleanEnum(parsed?.sceneContam, ['untouched', 'first_responder_walked', 'rain_fire_hose', 'deliberately_staged'], 'untouched'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Use Gemini API to populate Fire-Starting & Smoke Signaling site/fuel conditions.
 */
export async function queryGeminiForFirestarting({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'mode', 'structure', 'fuelPreset', 'fuelMoisturePct', 'canopy', 'airTempC', 'humidityPct', 'windSpeedMs', 'pressureHpa', 'ambientLight', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['build_warmth', 'stealth_heat', 'smoke_signal', 'sustain_dry'] },
      structure: { type: 'STRING', enum: ['dakota_hole', 'standard_tepee', 'log_cabin_platform', 'signal_pyre'] },
      fuelPreset: { type: 'STRING', enum: ['dry_pine_deadwood', 'hardwood_oak', 'damp_forest', 'soaked_woodland', 'sparse_desert', 'green_signal_boughs', 'rubber_oil_signal'] },
      fuelMoisturePct: { type: 'NUMBER' },
      canopy: { type: 'STRING', enum: ['open_sky', 'sparse_woods', 'dense_canopy'] },
      airTempC: { type: 'NUMBER' },
      humidityPct: { type: 'NUMBER' },
      windSpeedMs: { type: 'NUMBER' },
      pressureHpa: { type: 'NUMBER' },
      ambientLight: { type: 'STRING', enum: ['daylight', 'twilight', 'starlight', 'pitch_dark'] },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are a wilderness survival & SERE instructor populating a fire-starting & smoke-signaling calculator.',
    'Given any campsite, mountain altitude, sleet/storm, desert scrub, stealth bivouac, or rescue smoke signal prompt, estimate realistic fuel type, fuel moisture % (8-65%), canopy, ambient temperature C, humidity %, wind m/s, barometric pressure hPa, and ambient light.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    fire: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      mode: cleanEnum(parsed?.mode, ['build_warmth', 'stealth_heat', 'smoke_signal', 'sustain_dry'], 'build_warmth'),
      structure: cleanEnum(parsed?.structure, ['dakota_hole', 'standard_tepee', 'log_cabin_platform', 'signal_pyre'], 'standard_tepee'),
      fuelPreset: cleanEnum(parsed?.fuelPreset, ['dry_pine_deadwood', 'hardwood_oak', 'damp_forest', 'soaked_woodland', 'sparse_desert', 'green_signal_boughs', 'rubber_oil_signal'], 'dry_pine_deadwood'),
      fuelMoisturePct: cleanNum(parsed?.fuelMoisturePct, 3, 75, 16, 0),
      canopy: cleanEnum(parsed?.canopy, ['open_sky', 'sparse_woods', 'dense_canopy'], 'sparse_woods'),
      airTempC: cleanNum(parsed?.airTempC, -50, 55, 12, 1),
      humidityPct: cleanNum(parsed?.humidityPct, 0, 100, 60, 0),
      windSpeedMs: cleanNum(parsed?.windSpeedMs, 0, 45, 3.0, 1),
      pressureHpa: cleanNum(parsed?.pressureHpa, 480, 1080, 1013, 0),
      ambientLight: cleanEnum(parsed?.ambientLight, ['daylight', 'twilight', 'starlight', 'pitch_dark'], 'daylight'),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}


/**
 * Use Gemini API to populate a Hunting, Snaring & Trapping scenario from a natural biome/quarry description.
 */
export async function queryGeminiForHunting({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'mode', 'quarry', 'biome', 'timeWindow', 'windAngle', 'groundNoise', 'shotDistanceM', 'airTempC', 'humidityPct', 'windSpeedMs', 'trapType', 'trapCount', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['stalk_hunt', 'blind_ambush', 'snare_trap'] },
      quarry: { type: 'STRING', enum: ['small_rabbit', 'waterfowl_flock', 'medium_fox', 'large_deer', 'wild_boar', 'black_bear'] },
      biome: { type: 'STRING', enum: ['abundant_game', 'temperate_woods', 'hunted_sparse', 'arctic_barren'] },
      timeWindow: { type: 'STRING', enum: ['dawn_dusk', 'morning_late', 'midday_bedded', 'night_nocturnal'] },
      windAngle: { type: 'STRING', enum: ['headwind', 'crosswind', 'calm_swirl', 'tailwind'] },
      groundNoise: { type: 'STRING', enum: ['damp_moss', 'grass_dirt', 'dry_leaves', 'crusted_snow'] },
      shotDistanceM: { type: 'NUMBER' },
      airTempC: { type: 'NUMBER' },
      humidityPct: { type: 'NUMBER' },
      windSpeedMs: { type: 'NUMBER' },
      trapType: { type: 'STRING', enum: ['wire_snare', 'figure4_deadfall', 'conibear_jaw', 'pitfall_stake'] },
      trapCount: { type: 'INTEGER' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are a wilderness tracker, bowhunter & trapper populating a realistic hunting/trapping physics calculator.',
    'Given any terrain, weather, quarry species, stalking/stand/trapline description, estimate quarry class, habitat density, active window, wind orientation, ground cover noise, shot range m, temperature C, humidity %, wind speed m/s, trap type and trap count.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    hunt: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      mode: cleanEnum(parsed?.mode, ['stalk_hunt', 'blind_ambush', 'snare_trap'], 'stalk_hunt'),
      quarry: cleanEnum(parsed?.quarry, ['small_rabbit', 'waterfowl_flock', 'medium_fox', 'large_deer', 'wild_boar', 'black_bear'], 'large_deer'),
      biome: cleanEnum(parsed?.biome, ['abundant_game', 'temperate_woods', 'hunted_sparse', 'arctic_barren'], 'temperate_woods'),
      timeWindow: cleanEnum(parsed?.timeWindow, ['dawn_dusk', 'morning_late', 'midday_bedded', 'night_nocturnal'], 'dawn_dusk'),
      windAngle: cleanEnum(parsed?.windAngle, ['headwind', 'crosswind', 'calm_swirl', 'tailwind'], 'crosswind'),
      groundNoise: cleanEnum(parsed?.groundNoise, ['damp_moss', 'grass_dirt', 'dry_leaves', 'crusted_snow'], 'grass_dirt'),
      shotDistanceM: cleanNum(parsed?.shotDistanceM, 3, 600, 65, 0),
      airTempC: cleanNum(parsed?.airTempC, -45, 50, 10, 1),
      humidityPct: cleanNum(parsed?.humidityPct, 0, 100, 65, 0),
      windSpeedMs: cleanNum(parsed?.windSpeedMs, 0, 35, 3.0, 1),
      trapType: cleanEnum(parsed?.trapType, ['wire_snare', 'figure4_deadfall', 'conibear_jaw', 'pitfall_stake'], 'wire_snare'),
      trapCount: Math.round(cleanNum(parsed?.trapCount, 1, 24, 6, 0)),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Fishing & Aquatic Trapping scenario from a natural waterway description.
 */
export async function queryGeminiForFishing({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'mode', 'method', 'species', 'waterBody', 'turbidity', 'timeWindow', 'bait', 'waterTempC', 'airTempC', 'pressureHpa', 'currentSpeedMs', 'lineRatingKg', 'gearCount', 'soakHours', 'keepLiveStringer', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['active_angling', 'passive_traps'] },
      method: { type: 'STRING', enum: ['hook_line', 'improvised_gorge', 'hand_spear', 'funnel_trap', 'trotline', 'gill_net', 'stone_weir'] },
      species: { type: 'STRING', enum: ['crayfish_minnow', 'stream_trout', 'bass_catfish', 'pike_salmon', 'sturgeon_marine'] },
      waterBody: { type: 'STRING', enum: ['mountain_stream', 'temperate_river', 'freshwater_lake', 'coastal_estuary', 'stagnant_pond'] },
      turbidity: { type: 'STRING', enum: ['clear_glass', 'tea_stained', 'murky_silt', 'flood_mud'] },
      timeWindow: { type: 'STRING', enum: ['dawn_dusk', 'morning_overcast', 'midday_glare', 'night_nocturnal'] },
      bait: { type: 'STRING', enum: ['none_bare', 'worms_insects', 'cut_fish_offal', 'shiny_spoon_lure'] },
      waterTempC: { type: 'NUMBER' },
      airTempC: { type: 'NUMBER' },
      pressureHpa: { type: 'NUMBER' },
      currentSpeedMs: { type: 'NUMBER' },
      lineRatingKg: { type: 'NUMBER' },
      gearCount: { type: 'INTEGER' },
      soakHours: { type: 'NUMBER' },
      keepLiveStringer: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an experienced wilderness angler, fisheries biologist & subsistence trapper populating a realistic fishing & aquatic trapping physics calculator.',
    'Given any river, lake, pond, estuary, weather, target fish/crustacean species, gear or trap description, estimate mode, method, species tier, waterway type, water turbidity, time window, bait/lure, water temp C, air temp C, barometric pressure hPa, current speed m/s, line breaking test kg, trap/hook count, soak hours, and whether a live stringer/keep-net can hold the catch.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const method = cleanEnum(parsed?.method, ['hook_line', 'improvised_gorge', 'hand_spear', 'funnel_trap', 'trotline', 'gill_net', 'stone_weir'], 'hook_line');
  const passiveMethods = new Set(['funnel_trap', 'trotline', 'gill_net', 'stone_weir']);
  const mode = cleanEnum(parsed?.mode, ['active_angling', 'passive_traps'], passiveMethods.has(method) ? 'passive_traps' : 'active_angling');

  return {
    fish: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      mode,
      method,
      species: cleanEnum(parsed?.species, ['crayfish_minnow', 'stream_trout', 'bass_catfish', 'pike_salmon', 'sturgeon_marine'], 'stream_trout'),
      waterBody: cleanEnum(parsed?.waterBody, ['mountain_stream', 'temperate_river', 'freshwater_lake', 'coastal_estuary', 'stagnant_pond'], 'temperate_river'),
      turbidity: cleanEnum(parsed?.turbidity, ['clear_glass', 'tea_stained', 'murky_silt', 'flood_mud'], 'tea_stained'),
      timeWindow: cleanEnum(parsed?.timeWindow, ['dawn_dusk', 'morning_overcast', 'midday_glare', 'night_nocturnal'], 'dawn_dusk'),
      bait: cleanEnum(parsed?.bait, ['none_bare', 'worms_insects', 'cut_fish_offal', 'shiny_spoon_lure'], 'worms_insects'),
      waterTempC: cleanNum(parsed?.waterTempC, 0, 36, 12, 1),
      airTempC: cleanNum(parsed?.airTempC, -35, 50, 14, 1),
      pressureHpa: cleanNum(parsed?.pressureHpa, 940, 1055, 1013, 0),
      currentSpeedMs: cleanNum(parsed?.currentSpeedMs, 0, 6.0, 0.7, 2),
      lineRatingKg: cleanNum(parsed?.lineRatingKg, 1, 120, 6, 1),
      gearCount: Math.round(cleanNum(parsed?.gearCount, 1, 24, 3, 0)),
      soakHours: cleanNum(parsed?.soakHours, 0.5, 72, 10, 1),
      keepLiveStringer: Boolean(parsed?.keepLiveStringer),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Gathering, Foraging & Food Preservation scenario from a biome or curing description.
 */
export async function queryGeminiForGathering({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'mode', 'biome', 'season', 'crop', 'light', 'forageHours', 'hasDiggingTool', 'willDetoxCook', 'airTempC', 'humidityPct', 'windSpeedMs', 'preserveMethod', 'preserveStock', 'rawBatchKg', 'fireTended', 'flyMeshScreen', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['forage_gather', 'preserve_food'] },
      biome: { type: 'STRING', enum: ['deciduous_forest', 'riparian_marsh', 'conifer_taiga', 'arid_scrub', 'alpine_tundra'] },
      season: { type: 'STRING', enum: ['spring', 'summer', 'autumn', 'winter'] },
      crop: { type: 'STRING', enum: ['greens_herbs', 'berries_fruit', 'tubers_roots', 'mushrooms', 'acorns_nuts', 'bark_lichen'] },
      light: { type: 'STRING', enum: ['daylight', 'overcast', 'twilight'] },
      forageHours: { type: 'NUMBER' },
      hasDiggingTool: { type: 'BOOLEAN' },
      willDetoxCook: { type: 'BOOLEAN' },
      airTempC: { type: 'NUMBER' },
      humidityPct: { type: 'NUMBER' },
      windSpeedMs: { type: 'NUMBER' },
      preserveMethod: { type: 'STRING', enum: ['sun_air_dry', 'cold_smoke', 'dry_salt_cure', 'wet_brine', 'snow_stream_cache'] },
      preserveStock: { type: 'STRING', enum: ['lean_meat', 'fatty_fish', 'mushrooms_veg', 'berries_fruit', 'roots_nuts'] },
      rawBatchKg: { type: 'NUMBER' },
      fireTended: { type: 'BOOLEAN' },
      flyMeshScreen: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an experienced wilderness botanist, ethnobotanist & survival food-preservation expert.',
    'Given any season, biome, wild plant/fungus foraging goal OR meat/fish/plant drying, smoking, salting, or snow-caching setup, return realistic parameters for mode, biome, season, target crop, light, hours, weather (temp C, RH %, wind m/s), preservation method, stock type, batch weight kg, fire tended, and mesh protection.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    gather: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      mode: cleanEnum(parsed?.mode, ['forage_gather', 'preserve_food'], 'forage_gather'),
      biome: cleanEnum(parsed?.biome, ['deciduous_forest', 'riparian_marsh', 'conifer_taiga', 'arid_scrub', 'alpine_tundra'], 'deciduous_forest'),
      season: cleanEnum(parsed?.season, ['spring', 'summer', 'autumn', 'winter'], 'autumn'),
      crop: cleanEnum(parsed?.crop, ['greens_herbs', 'berries_fruit', 'tubers_roots', 'mushrooms', 'acorns_nuts', 'bark_lichen'], 'acorns_nuts'),
      light: cleanEnum(parsed?.light, ['daylight', 'overcast', 'twilight'], 'daylight'),
      forageHours: cleanNum(parsed?.forageHours, 0.5, 16, 2.5, 1),
      hasDiggingTool: Boolean(parsed?.hasDiggingTool),
      willDetoxCook: parsed?.willDetoxCook !== false,
      airTempC: cleanNum(parsed?.airTempC, -45, 50, 12, 1),
      humidityPct: cleanNum(parsed?.humidityPct, 5, 100, 62, 0),
      windSpeedMs: cleanNum(parsed?.windSpeedMs, 0, 35, 2.5, 1),
      preserveMethod: cleanEnum(parsed?.preserveMethod, ['sun_air_dry', 'cold_smoke', 'dry_salt_cure', 'wet_brine', 'snow_stream_cache'], 'sun_air_dry'),
      preserveStock: cleanEnum(parsed?.preserveStock, ['lean_meat', 'fatty_fish', 'mushrooms_veg', 'berries_fruit', 'roots_nuts'], 'lean_meat'),
      rawBatchKg: cleanNum(parsed?.rawBatchKg, 0.2, 50, 4.0, 1),
      fireTended: Boolean(parsed?.fireTended),
      flyMeshScreen: Boolean(parsed?.flyMeshScreen),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Water Sourcing & Purification scenario from a terrain/weather description.
 */
export async function queryGeminiForWaterSourcing({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'source', 'turbidity', 'method', 'sunlight', 'targetLitres', 'waterTempC', 'airTempC', 'pressureHpa', 'rainMmHr', 'catchmentAreaM2', 'dwellHours', 'fireReady', 'preFilterCloth', 'freezeDamagedFilter', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      source: { type: 'STRING', enum: ['clear_stream', 'turbid_river', 'flood_runoff', 'rain_tarp', 'snow_ice', 'solar_still', 'seep_well', 'brackish_sea'] },
      turbidity: { type: 'STRING', enum: ['clear', 'silty', 'muddy'] },
      method: { type: 'STRING', enum: ['raw_untreated', 'rolling_boil', 'microfilter', 'chlorine_tabs', 'sodis_uv', 'condenser_still'] },
      sunlight: { type: 'STRING', enum: ['full_sun', 'overcast', 'night_shade'] },
      targetLitres: { type: 'NUMBER' },
      waterTempC: { type: 'NUMBER' },
      airTempC: { type: 'NUMBER' },
      pressureHpa: { type: 'NUMBER' },
      rainMmHr: { type: 'NUMBER' },
      catchmentAreaM2: { type: 'NUMBER' },
      dwellHours: { type: 'NUMBER' },
      fireReady: { type: 'BOOLEAN' },
      preFilterCloth: { type: 'BOOLEAN' },
      freezeDamagedFilter: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are a field hydrologist, wilderness survival instructor & public health specialist.',
    'Given any water source (stream, muddy river, urban flood, rainstorm tarp, snowbank, desert solar still, brackish estuary), altitude/weather & purification gear description, populate source, turbidity, purification method, sunlight, batch litres, water/air temp C, pressure hPa, rainfall mm/h, collector area m2, dwell hours, fire status, cloth pre-filter, and freeze-damaged filter flag.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    water: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      source: cleanEnum(parsed?.source, ['clear_stream', 'turbid_river', 'flood_runoff', 'rain_tarp', 'snow_ice', 'solar_still', 'seep_well', 'brackish_sea'], 'clear_stream'),
      turbidity: cleanEnum(parsed?.turbidity, ['clear', 'silty', 'muddy'], 'clear'),
      method: cleanEnum(parsed?.method, ['raw_untreated', 'rolling_boil', 'microfilter', 'chlorine_tabs', 'sodis_uv', 'condenser_still'], 'rolling_boil'),
      sunlight: cleanEnum(parsed?.sunlight, ['full_sun', 'overcast', 'night_shade'], 'full_sun'),
      targetLitres: cleanNum(parsed?.targetLitres, 0.2, 20, 2.0, 1),
      waterTempC: cleanNum(parsed?.waterTempC, 0, 40, 10, 1),
      airTempC: cleanNum(parsed?.airTempC, -45, 55, 14, 1),
      pressureHpa: cleanNum(parsed?.pressureHpa, 480, 1080, 1013, 0),
      rainMmHr: cleanNum(parsed?.rainMmHr, 0, 80, 0, 1),
      catchmentAreaM2: cleanNum(parsed?.catchmentAreaM2, 0.2, 30, 3.0, 1),
      dwellHours: cleanNum(parsed?.dwellHours, 0.2, 48, 2.0, 1),
      fireReady: Boolean(parsed?.fireReady),
      preFilterCloth: Boolean(parsed?.preFilterCloth),
      freezeDamagedFilter: Boolean(parsed?.freezeDamagedFilter),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Shelter Construction & Thermoregulation scenario from a campsite/weather description.
 */
export async function queryGeminiForShelter({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'shelterType', 'groundIns', 'clothing', 'airTempC', 'humidityPct', 'windSpeedMs', 'rainMmHr', 'clearNightSky', 'hasTarpKit', 'hasCuttingTool', 'fireWarmed', 'ventHoleOpen', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      shelterType: { type: 'STRING', enum: ['open_bivy', 'tarp_leanto', 'debris_hut', 'brush_wickiup', 'snow_cave', 'alpine_tent'] },
      groundIns: { type: 'STRING', enum: ['bare_earth', 'bough_mattress', 'foam_pad', 'insulated_air'] },
      clothing: { type: 'STRING', enum: ['light_base', 'combat_bdu', 'winter_bivy', 'arctic_bag'] },
      airTempC: { type: 'NUMBER' },
      humidityPct: { type: 'NUMBER' },
      windSpeedMs: { type: 'NUMBER' },
      rainMmHr: { type: 'NUMBER' },
      clearNightSky: { type: 'BOOLEAN' },
      hasTarpKit: { type: 'BOOLEAN' },
      hasCuttingTool: { type: 'BOOLEAN' },
      fireWarmed: { type: 'BOOLEAN' },
      ventHoleOpen: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an arctic mountaineer, wilderness survival instructor & thermal physicist populating a shelter construction & thermoregulation calculator.',
    'Given any shelter site, climate/storm, bedding/pad, clothing/sleeping bag, fire, and tools, estimate shelterType, groundIns, clothing, airTempC, humidityPct, windSpeedMs, rainMmHr, clearNightSky, hasTarpKit, hasCuttingTool, fireWarmed, and ventHoleOpen.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    shelter: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      shelterType: cleanEnum(parsed?.shelterType, ['open_bivy', 'tarp_leanto', 'debris_hut', 'brush_wickiup', 'snow_cave', 'alpine_tent'], 'tarp_leanto'),
      groundIns: cleanEnum(parsed?.groundIns, ['bare_earth', 'bough_mattress', 'foam_pad', 'insulated_air'], 'bough_mattress'),
      clothing: cleanEnum(parsed?.clothing, ['light_base', 'combat_bdu', 'winter_bivy', 'arctic_bag'], 'combat_bdu'),
      airTempC: cleanNum(parsed?.airTempC, -55, 55, 5, 1),
      humidityPct: cleanNum(parsed?.humidityPct, 5, 100, 70, 0),
      windSpeedMs: cleanNum(parsed?.windSpeedMs, 0, 45, 4.0, 1),
      rainMmHr: cleanNum(parsed?.rainMmHr, 0, 80, 0, 1),
      clearNightSky: Boolean(parsed?.clearNightSky),
      hasTarpKit: Boolean(parsed?.hasTarpKit),
      hasCuttingTool: Boolean(parsed?.hasCuttingTool),
      fireWarmed: Boolean(parsed?.fireWarmed),
      ventHoleOpen: parsed?.ventHoleOpen !== false,
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Land Navigation & Orienteering scenario from a route/weather description.
 */
export async function queryGeminiForNavigation({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'gear', 'terrain', 'visibility', 'objective', 'legDistanceKm', 'elevationGainM', 'targetBearingDeg', 'declinationDeg', 'declinationApplied', 'ironAnomalyNear', 'celestialCheckUsed', 'aimingOff', 'gpsJammed', 'airTempC', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      gear: { type: 'STRING', enum: ['dead_reckoning_bare', 'lensatic_topo', 'pace_altimeter', 'handheld_gnss'] },
      terrain: { type: 'STRING', enum: ['open_trail', 'temperate_woods', 'alpine_talus', 'deep_jungle_bog'] },
      visibility: { type: 'STRING', enum: ['daylight_clear', 'overcast_canopy', 'fog_whiteout', 'clear_night', 'moonless_storm'] },
      objective: { type: 'STRING', enum: ['pinpoint_cache', 'camp_clearing', 'linear_handrail'] },
      legDistanceKm: { type: 'NUMBER' },
      elevationGainM: { type: 'NUMBER' },
      targetBearingDeg: { type: 'NUMBER' },
      declinationDeg: { type: 'NUMBER' },
      declinationApplied: { type: 'BOOLEAN' },
      ironAnomalyNear: { type: 'BOOLEAN' },
      celestialCheckUsed: { type: 'BOOLEAN' },
      aimingOff: { type: 'BOOLEAN' },
      gpsJammed: { type: 'BOOLEAN' },
      airTempC: { type: 'NUMBER' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an experienced military pathfinder, mountaineering guide & orienteering navigator.',
    'Given any overland route leg, visibility, terrain/slope, magnetic declination, compass/GPS/map loadout, or EW conditions, return gear, terrain, visibility, objective catch width, legDistanceKm, elevationGainM, targetBearingDeg, declinationDeg, declinationApplied, ironAnomalyNear, celestialCheckUsed, aimingOff, gpsJammed, and airTempC.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    nav: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      gear: cleanEnum(parsed?.gear, ['dead_reckoning_bare', 'lensatic_topo', 'pace_altimeter', 'handheld_gnss'], 'lensatic_topo'),
      terrain: cleanEnum(parsed?.terrain, ['open_trail', 'temperate_woods', 'alpine_talus', 'deep_jungle_bog'], 'temperate_woods'),
      visibility: cleanEnum(parsed?.visibility, ['daylight_clear', 'overcast_canopy', 'fog_whiteout', 'clear_night', 'moonless_storm'], 'daylight_clear'),
      objective: cleanEnum(parsed?.objective, ['pinpoint_cache', 'camp_clearing', 'linear_handrail'], 'camp_clearing'),
      legDistanceKm: cleanNum(parsed?.legDistanceKm, 0.2, 80, 6.0, 1),
      elevationGainM: cleanNum(parsed?.elevationGainM, 0, 4000, 200, 0),
      targetBearingDeg: Math.round(cleanNum(parsed?.targetBearingDeg, 0, 359, 45, 0)),
      declinationDeg: cleanNum(parsed?.declinationDeg, -30, 30, 8, 1),
      declinationApplied: parsed?.declinationApplied !== false,
      ironAnomalyNear: Boolean(parsed?.ironAnomalyNear),
      celestialCheckUsed: Boolean(parsed?.celestialCheckUsed),
      aimingOff: Boolean(parsed?.aimingOff),
      gpsJammed: Boolean(parsed?.gpsJammed),
      airTempC: cleanNum(parsed?.airTempC, -50, 55, 12, 1),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Salvage, Butchery Materials, Cooking, Repair or Crafting scenario.
 */
export async function queryGeminiForCrafting({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'mode', 'toolTier', 'salvageSource', 'cookRecipe', 'repairTarget', 'repairSeverity', 'craftBlueprint', 'workHours', 'batchKg', 'isJuryRig', 'fireReady', 'porosityRisk', 'greenWood', 'airTempC', 'humidityPct', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      mode: { type: 'STRING', enum: ['salvage_butcher', 'field_cooking', 'gear_repair', 'craft_project'] },
      toolTier: { type: 'STRING', enum: ['bare_improvised', 'knife_multitool', 'field_kit', 'workshop_bench'] },
      salvageSource: { type: 'STRING', enum: ['wrecked_vehicle', 'urban_ruin', 'tactical_gear', 'carcass_small', 'carcass_deer', 'carcass_heavy'] },
      cookRecipe: { type: 'STRING', enum: ['game_stew_broth', 'open_spit_roast', 'hot_rock_pit', 'starch_porridge', 'pemmican_cake'] },
      repairTarget: { type: 'STRING', enum: ['firearm_mech', 'wood_haft_stock', 'pack_armor_boots', 'tarp_bladder', 'optics_radio'] },
      repairSeverity: { type: 'STRING', enum: ['minor_foul', 'structural_tear', 'broken_critical'] },
      craftBlueprint: { type: 'STRING', enum: ['cordage_lashing', 'bone_spear', 'self_bow_sinew', 'tanned_hide_gear', 'leaf_spring_blade', 'filter_smoke_rack', 'ordnance_reload'] },
      workHours: { type: 'NUMBER' },
      batchKg: { type: 'NUMBER' },
      isJuryRig: { type: 'BOOLEAN' },
      fireReady: { type: 'BOOLEAN' },
      porosityRisk: { type: 'BOOLEAN' },
      greenWood: { type: 'BOOLEAN' },
      airTempC: { type: 'NUMBER' },
      humidityPct: { type: 'NUMBER' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an experienced bushcraft instructor, blacksmith, field armorer & trail chef populating a realistic crafting/salvaging/cooking/repair physics workbench.',
    'Given any carcass breakdown, vehicle/urban wreck salvage, wilderness cooking/pemmican, gear repair/jury-rigging, or crafting request, select mode, toolTier, appropriate target enum, realistic hours/kg, fire readiness, material hazards (river rock porosity, green wood), airTempC and humidityPct.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    craft: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      mode: cleanEnum(parsed?.mode, ['salvage_butcher', 'field_cooking', 'gear_repair', 'craft_project'], 'salvage_butcher'),
      toolTier: cleanEnum(parsed?.toolTier, ['bare_improvised', 'knife_multitool', 'field_kit', 'workshop_bench'], 'knife_multitool'),
      salvageSource: cleanEnum(parsed?.salvageSource, ['wrecked_vehicle', 'urban_ruin', 'tactical_gear', 'carcass_small', 'carcass_deer', 'carcass_heavy'], 'wrecked_vehicle'),
      cookRecipe: cleanEnum(parsed?.cookRecipe, ['game_stew_broth', 'open_spit_roast', 'hot_rock_pit', 'starch_porridge', 'pemmican_cake'], 'game_stew_broth'),
      repairTarget: cleanEnum(parsed?.repairTarget, ['firearm_mech', 'wood_haft_stock', 'pack_armor_boots', 'tarp_bladder', 'optics_radio'], 'pack_armor_boots'),
      repairSeverity: cleanEnum(parsed?.repairSeverity, ['minor_foul', 'structural_tear', 'broken_critical'], 'structural_tear'),
      craftBlueprint: cleanEnum(parsed?.craftBlueprint, ['cordage_lashing', 'bone_spear', 'self_bow_sinew', 'tanned_hide_gear', 'leaf_spring_blade', 'filter_smoke_rack', 'ordnance_reload'], 'cordage_lashing'),
      workHours: cleanNum(parsed?.workHours, 0.3, 24, 2.0, 1),
      batchKg: cleanNum(parsed?.batchKg, 0.3, 25, 3.0, 1),
      isJuryRig: Boolean(parsed?.isJuryRig),
      fireReady: Boolean(parsed?.fireReady),
      porosityRisk: Boolean(parsed?.porosityRisk),
      greenWood: Boolean(parsed?.greenWood),
      airTempC: cleanNum(parsed?.airTempC, -45, 55, 14, 1),
      humidityPct: cleanNum(parsed?.humidityPct, 5, 100, 60, 0),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a BATNA/ZOPA Negotiation & Bargaining scenario from a natural description.
 */
export async function queryGeminiForNegotiation({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'stakeUnit', 'direction', 'ourOpening', 'ourWalkLimit', 'theirOpening', 'theirWalkLimit', 'sweetenerValue', 'ourBatna', 'theirBatna', 'urgency', 'trust', 'tactic', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      stakeUnit: { type: 'STRING' },
      direction: { type: 'STRING', enum: ['lower_better', 'higher_better'] },
      ourOpening: { type: 'NUMBER' },
      ourWalkLimit: { type: 'NUMBER' },
      theirOpening: { type: 'NUMBER' },
      theirWalkLimit: { type: 'NUMBER' },
      sweetenerValue: { type: 'NUMBER' },
      ourBatna: { type: 'STRING', enum: ['desperate', 'weak', 'solid', 'dominant'] },
      theirBatna: { type: 'STRING', enum: ['desperate', 'weak', 'solid', 'dominant'] },
      urgency: { type: 'STRING', enum: ['we_hurry', 'mutual_calm', 'they_hurry'] },
      trust: { type: 'STRING', enum: ['hostile', 'wary', 'professional', 'allied'] },
      tactic: { type: 'STRING', enum: ['firm_anchor', 'split_fair', 'integrative_bundle', 'hardball_ultimatum'] },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an expert conflict mediator, intelligence negotiator & behavioral economist populating a BATNA/ZOPA bargaining model.',
    'Given any trade deal, bribe, ransom, hostage release, contractor fee, or ceasefire parley, estimate stakeUnit (e.g. $, Crates, Prisoners, Days), direction (lower_better or higher_better for us), realistic ourOpening, ourWalkLimit (our BATNA), theirOpening, estimated theirWalkLimit (their BATNA), optional non-cash sweetenerValue, BATNA power tiers, urgency, trust baseline, and tactic.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const ourOpen = cleanNum(parsed?.ourOpening, 0, 1e7, 500, 1);
  const theirOpen = cleanNum(parsed?.theirOpening, 0, 1e7, 1000, 1);

  return {
    neg: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      stakeUnit: String(parsed?.stakeUnit || '$').slice(0, 24),
      direction: cleanEnum(parsed?.direction, ['lower_better', 'higher_better'], 'lower_better'),
      ourOpening: ourOpen,
      ourWalkLimit: cleanNum(parsed?.ourWalkLimit, 0, 1e7, 850, 1),
      theirOpening: theirOpen,
      theirWalkLimit: cleanNum(parsed?.theirWalkLimit, 0, 1e7, 650, 1),
      sweetenerValue: cleanNum(parsed?.sweetenerValue, 0, 1e7, 100, 1),
      ourBatna: cleanEnum(parsed?.ourBatna, ['desperate', 'weak', 'solid', 'dominant'], 'solid'),
      theirBatna: cleanEnum(parsed?.theirBatna, ['desperate', 'weak', 'solid', 'dominant'], 'weak'),
      urgency: cleanEnum(parsed?.urgency, ['we_hurry', 'mutual_calm', 'they_hurry'], 'mutual_calm'),
      trust: cleanEnum(parsed?.trust, ['hostile', 'wary', 'professional', 'allied'], 'wary'),
      tactic: cleanEnum(parsed?.tactic, ['firm_anchor', 'split_fair', 'integrative_bundle', 'hardball_ultimatum'], 'firm_anchor'),
      ourCurrentOffer: ourOpen,
      theirCurrentOffer: theirOpen,
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate a Deception, Bluffing & Social Engineering scenario.
 */
export async function queryGeminiForDeception({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'scrutiny', 'pretext', 'plausibility', 'propQuality', 'verifyChannel', 'hasPhysicalTell', 'poorLightCover', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      scrutiny: { type: 'STRING', enum: ['truth_default', 'standard_proc', 'bolo_alert', 'trained_intel'] },
      pretext: { type: 'STRING', enum: ['civilian_blend', 'omission_true', 'authority_compliance', 'crisis_urgency', 'empty_bluff'] },
      plausibility: { type: 'STRING', enum: ['routine_fit', 'stretched_coincidence', 'implausible_clash'] },
      propQuality: { type: 'STRING', enum: ['verbal_only', 'forged_paper', 'stolen_authentic', 'backstopped_comms'] },
      verifyChannel: { type: 'STRING', enum: ['none_visual', 'manual_logbook', 'live_radio_db'] },
      hasPhysicalTell: { type: 'BOOLEAN' },
      poorLightCover: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are a counter-intelligence case officer & red-team social engineer populating a realistic deception/bluffing solver.',
    'Given any bluff, infiltration cover, badge pretext, checkpoint confrontation, or interrogation lie, select target scrutiny tier, pretext vector, story plausibility, physical prop/credential tier, verification channel, physical tell-tales (mud/blood/weapon bulge), and poor lighting cover.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    decep: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      scrutiny: cleanEnum(parsed?.scrutiny, ['truth_default', 'standard_proc', 'bolo_alert', 'trained_intel'], 'standard_proc'),
      pretext: cleanEnum(parsed?.pretext, ['civilian_blend', 'omission_true', 'authority_compliance', 'crisis_urgency', 'empty_bluff'], 'civilian_blend'),
      plausibility: cleanEnum(parsed?.plausibility, ['routine_fit', 'stretched_coincidence', 'implausible_clash'], 'routine_fit'),
      propQuality: cleanEnum(parsed?.propQuality, ['verbal_only', 'forged_paper', 'stolen_authentic', 'backstopped_comms'], 'forged_paper'),
      verifyChannel: cleanEnum(parsed?.verifyChannel, ['none_visual', 'manual_logbook', 'live_radio_db'], 'none_visual'),
      hasPhysicalTell: Boolean(parsed?.hasPhysicalTell),
      poorLightCover: Boolean(parsed?.poorLightCover),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate an Intimidation, Coercion & Surrender scenario.
 */
export async function queryGeminiForCoercion({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'posture', 'morale', 'complianceCost', 'escapeRoute', 'ourCount', 'theirCount', 'distanceM', 'demonstratedShot', 'targetWoundedShock', 'targetArmed', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      posture: { type: 'STRING', enum: ['empty_bluff_weapon', 'unarmed_imposing', 'bladed_brandish', 'aimed_firearm', 'overwhelming_crossfire'] },
      morale: { type: 'STRING', enum: ['panicked_green', 'steady_regular', 'veteran_hard', 'fanatic_desperate'] },
      complianceCost: { type: 'STRING', enum: ['low_yield', 'moderate_surrender', 'high_betrayal', 'fatal_no_quarter'] },
      escapeRoute: { type: 'STRING', enum: ['clear_exit', 'partial_cover', 'cornered_trapped'] },
      ourCount: { type: 'INTEGER' },
      theirCount: { type: 'INTEGER' },
      distanceM: { type: 'NUMBER' },
      demonstratedShot: { type: 'BOOLEAN' },
      targetWoundedShock: { type: 'BOOLEAN' },
      targetArmed: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are a tactical SWAT negotiator & combat behavioral analyst populating a coercion/intimidation/surrender solver.',
    'Given any standoff, ambush surrender demand, hold-up, or extortion confrontation, estimate weapon posture, target morale, cost of compliance, escape route ("Golden Bridge"), force counts, range m, warning shot, target wounded/shock status, and target armed status.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    coercion: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      posture: cleanEnum(parsed?.posture, ['empty_bluff_weapon', 'unarmed_imposing', 'bladed_brandish', 'aimed_firearm', 'overwhelming_crossfire'], 'aimed_firearm'),
      morale: cleanEnum(parsed?.morale, ['panicked_green', 'steady_regular', 'veteran_hard', 'fanatic_desperate'], 'steady_regular'),
      complianceCost: cleanEnum(parsed?.complianceCost, ['low_yield', 'moderate_surrender', 'high_betrayal', 'fatal_no_quarter'], 'moderate_surrender'),
      escapeRoute: cleanEnum(parsed?.escapeRoute, ['clear_exit', 'partial_cover', 'cornered_trapped'], 'clear_exit'),
      ourCount: Math.round(cleanNum(parsed?.ourCount, 1, 50, 2, 0)),
      theirCount: Math.round(cleanNum(parsed?.theirCount, 1, 50, 1, 0)),
      distanceM: cleanNum(parsed?.distanceM, 0.5, 400, 10, 1),
      demonstratedShot: Boolean(parsed?.demonstratedShot),
      targetWoundedShock: Boolean(parsed?.targetWoundedShock),
      targetArmed: parsed?.targetArmed !== false,
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to populate an Interrogation & Elicitation scenario.
 */
export async function queryGeminiForInterrogation({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'approach', 'subject', 'evidence', 'interpreterBarrier', 'subjectWounded', 'timeUrgent', 'notes'],
    properties: {
      sceneName: { type: 'STRING' },
      approach: { type: 'STRING', enum: ['peace_rapport', 'sue_evidence', 'good_bad_cop', 'harsh_coercion'] },
      subject: { type: 'STRING', enum: ['unwitting_bystander', 'ordinary_fighter', 'trained_operative', 'fanatic_martyr'] },
      evidence: { type: 'STRING', enum: ['zero_evidence', 'circumstantial', 'solid_dossier'] },
      interpreterBarrier: { type: 'BOOLEAN' },
      subjectWounded: { type: 'BOOLEAN' },
      timeUrgent: { type: 'BOOLEAN' },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an experienced High-Value Detainee Interrogation Group (HIG) & PEACE methodology advisor.',
    'Given any prisoner interrogation, suspect interview, or field elicitation scenario, classify approach (PEACE rapport, Strategic Use of Evidence, good/bad cop, harsh coercion), subject resistance/knowledge profile, evidence tier, interpreter barrier, subject injury/trauma, and urgency pressure.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    interr: {
      preset: 'custom',
      sceneName: String(parsed?.sceneName || cleanQuery).trim(),
      approach: cleanEnum(parsed?.approach, ['peace_rapport', 'sue_evidence', 'good_bad_cop', 'harsh_coercion'], 'sue_evidence'),
      subject: cleanEnum(parsed?.subject, ['unwitting_bystander', 'ordinary_fighter', 'trained_operative', 'fanatic_martyr'], 'ordinary_fighter'),
      evidence: cleanEnum(parsed?.evidence, ['zero_evidence', 'circumstantial', 'solid_dossier'], 'circumstantial'),
      interpreterBarrier: Boolean(parsed?.interpreterBarrier),
      subjectWounded: Boolean(parsed?.subjectWounded),
      timeUrgent: Boolean(parsed?.timeUrgent),
      notes: String(parsed?.notes || '').trim()
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to classify and spawn any real-world civilian or military vehicle into TactSim Vehicles Mode.
 */
export async function queryGeminiForVehicleUnit({ apiKey, model, query, fetchImpl }) {
  const archetypes = [
    'civ_sedan', 'civ_wagon', 'civ_sports_coupe', 'civ_pickup_4x4', 'civ_suv_armored', 'civ_semi_truck', 'civ_moto_sport',
    'mil_humvee_uparmored', 'mil_mrap', 'mil_apc_wheeled', 'mil_ifv_tracked', 'mil_mbt'
  ];
  const weaponChoices = [
    'none', 'vw_coax_762', 'vw_m2hb_50', 'vw_kpvt_145', 'vw_mk19_40', 'vw_bushmaster_25',
    'vw_2a42_30', 'vw_tank_105', 'vw_tank_120', 'vw_tank_125', 'vw_artillery_155', 'vw_tow2a_atgm'
  ];
  const schema = {
    type: 'OBJECT',
    required: ['name', 'archetypeKey', 'faction', 'driverSkill', 'weaponId', 'notes'],
    properties: {
      name: { type: 'STRING' },
      archetypeKey: { type: 'STRING', enum: archetypes },
      faction: { type: 'STRING', enum: ['friendly', 'hostile', 'neutral'] },
      driverSkill: { type: 'INTEGER' },
      weaponId: { type: 'STRING', enum: weaponChoices },
      notes: { type: 'STRING' }
    }
  };

  const systemText = [
    'You are an automotive and armored-warfare technical analyst for a physics-based tabletop wargame.',
    'Given any real-world car, truck, motorcycle, technical, MRAP, APC, IFV, or tank description, map it to the closest vehicle archetype and mounted ordnance.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  return {
    unit: {
      name: String(parsed?.name || cleanQuery).trim(),
      archetypeKey: cleanEnum(parsed?.archetypeKey, archetypes, 'civ_sedan'),
      faction: cleanEnum(parsed?.faction, ['friendly', 'hostile', 'neutral'], 'neutral'),
      driverSkill: Math.min(10, Math.max(1, Math.round(Number(parsed?.driverSkill) || 6))),
      weaponId: cleanEnum(parsed?.weaponId, weaponChoices, 'none')
    },
    notes: String(parsed?.notes || '').trim(),
    model: chosenModel
  };
}

/**
 * Use Gemini API to generate a complete 2D Tactical Combat Map scene (walls, doors, terrain, objects, smoke)
 * scaled around existing combatant positions.
 */
export async function queryGeminiForCombatMap({
  apiKey,
  model,
  query,
  combatantPositions = [],
  viewCenter = { xM: 0, yM: 0 },
  viewWidthM = 32,
  fetchImpl
}) {
  const matKeys = Object.keys(COVER_MATERIALS).filter((k) => k !== 'none');
  const terKeys = Object.keys(TERRAIN_PRESETS);
  const objKeys = Object.keys(MAP_OBJECT_PRESETS);
  const lightKeys = ['daylight', 'twilight', 'starlight', 'pitch_dark'];
  const agentKeys = ['none', 'riot_cs', 'choking_cl2', 'asphyx_co', 'nerve_sarin', 'nerve_vx'];

  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'summary', 'obstacles', 'terrainFeatures', 'objects'],
    properties: {
      sceneName: { type: 'STRING' },
      summary: { type: 'STRING' },
      suggestedSpanM: { type: 'NUMBER', description: 'Camera width in meters (18 to 80)' },
      applyEnvironment: { type: 'BOOLEAN', description: 'Set true ONLY when prompt describes darkness, fog, dusk, rain, or wind' },
      ambientLight: { type: 'STRING', enum: lightKeys },
      visibilityM: { type: 'NUMBER' },
      windSpeedMs: { type: 'NUMBER' },
      obstacles: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['label', 'x1M', 'y1M', 'x2M', 'y2M', 'material', 'thicknessMm', 'heightTier', 'obsKind'],
          properties: {
            label: { type: 'STRING' },
            x1M: { type: 'NUMBER' },
            y1M: { type: 'NUMBER' },
            x2M: { type: 'NUMBER' },
            y2M: { type: 'NUMBER' },
            material: { type: 'STRING', enum: matKeys },
            thicknessMm: { type: 'NUMBER' },
            heightTier: { type: 'STRING', enum: ['low', 'medium', 'high'] },
            obsKind: { type: 'STRING', enum: ['wall', 'door'] },
            doorSwing: { type: 'STRING', enum: ['inswing', 'outswing'] },
            lockState: { type: 'STRING', enum: ['none', 'latch', 'deadbolt', 'security_3pt', 'barricaded'] },
            doorOpen: { type: 'BOOLEAN' }
          }
        }
      },
      terrainFeatures: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['type', 'label', 'radiusM', 'pts'],
          properties: {
            type: { type: 'STRING', enum: terKeys },
            label: { type: 'STRING' },
            radiusM: { type: 'NUMBER' },
            pts: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                required: ['xM', 'yM'],
                properties: {
                  xM: { type: 'NUMBER' },
                  yM: { type: 'NUMBER' }
                }
              }
            }
          }
        }
      },
      objects: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['preset', 'label', 'xM', 'yM'],
          properties: {
            preset: { type: 'STRING', enum: objKeys },
            label: { type: 'STRING' },
            xM: { type: 'NUMBER' },
            yM: { type: 'NUMBER' },
            rotationDeg: { type: 'NUMBER' },
            scale: { type: 'NUMBER' },
            lit: { type: 'BOOLEAN' },
            flipped: { type: 'BOOLEAN' }
          }
        }
      },
      smokeClouds: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['label', 'xM', 'yM', 'preset', 'baseRadiusM'],
          properties: {
            label: { type: 'STRING' },
            xM: { type: 'NUMBER' },
            yM: { type: 'NUMBER' },
            preset: { type: 'STRING', enum: ['light', 'tactical', 'dense'] },
            baseRadiusM: { type: 'NUMBER' },
            color: { type: 'STRING' },
            irBlocking: { type: 'BOOLEAN' },
            toxicAgent: { type: 'STRING', enum: agentKeys }
          }
        }
      }
    }
  };

  const posSummary = (combatantPositions || []).length > 0
    ? combatantPositions.map((c) => `${c.name} (${c.xM.toFixed(1)}, ${c.yM.toFixed(1)})`).join('; ')
    : 'None';

  const systemText = [
    'You are an expert tactical tabletop RPG level designer using metric coordinates (+X East, +Y North in meters).',
    'Build realistic, spatially coherent tactical battlemaps from the GM prompt.',
    `Available wall materials: ${matKeys.join(', ')}.`,
    `Available terrain types: ${terKeys.join(', ')} (use 2-5 polyline points for roads/streams/ditches, or 1-3 points for mud/foliage/hazard patches).`,
    `Available object presets: ${objKeys.join(', ')}.`,
    'Design guidelines:',
    '- Anchor the scene centered cleanly around the active combatants/viewCenter so features are immediately useful in combat!',
    '- For buildings/rooms, enclose rectangular walls with high heightTier (brick/concrete/hardwood) leaving doorway segments marked obsKind="door", and furnish interiors with table_wood, desk_steel, sofa_couch, bookshelf, bed_frame, chest_wood, crate_metal.',
    '- For outdoor/camp scenes, scatter tree_oak, tree_pine, bush_dense, boulder, log_fallen, campfire (lit=true), tent_field, dirt/gravel roads, and tall_grass patches.',
    '- Keep individual walls >= 1.2m long and avoid stacking unrelated objects on identical coordinates.',
    'Return ONLY valid JSON matching the schema.'
  ].join('\n');

  const enrichedQuery = [
    `Scene request: ${String(query || '').trim()}`,
    `Map context: center ~ (${(viewCenter.xM || 0).toFixed(1)}, ${(viewCenter.yM || 0).toFixed(1)})m, span ~${Math.round(viewWidthM || 32)}m.`,
    `Active combatants: ${posSummary}.`
  ].join('\n');

  const { parsed, chosenModel } = await requestGeminiJson({
    apiKey,
    model,
    query: enrichedQuery,
    systemText,
    schema,
    fetchImpl
  });

  const ts = Date.now().toString(36).slice(-4);
  const rawObs = Array.isArray(parsed?.obstacles) ? parsed.obstacles.slice(0, 28) : [];
  const obstacles = rawObs
    .filter((o) => o && Math.hypot((Number(o.x2M) || 0) - (Number(o.x1M) || 0), (Number(o.y2M) || 0) - (Number(o.y1M) || 0)) >= 0.4)
    .map((o, idx) => normalizeObstacleObject({
      id: `obs_ai_${ts}_${idx + 1}`,
      label: String(o.label || 'Cover').slice(0, 48),
      x1M: cleanNum(o.x1M, -200, 200, 0, 1),
      y1M: cleanNum(o.y1M, -200, 200, 0, 1),
      x2M: cleanNum(o.x2M, -200, 200, 2, 1),
      y2M: cleanNum(o.y2M, -200, 200, 0, 1),
      material: cleanEnum(o.material, matKeys, 'concrete'),
      thicknessMm: cleanNum(o.thicknessMm, 2, 1500, COVER_MATERIALS[o.material]?.defaultMm || 100, 0),
      heightTier: cleanEnum(o.heightTier, ['low', 'medium', 'high'], 'medium'),
      obsKind: o.obsKind === 'door' ? 'door' : 'wall',
      doorSwing: o.doorSwing === 'outswing' ? 'outswing' : 'inswing',
      lockState: cleanEnum(o.lockState, ['none', 'latch', 'deadbolt', 'security_3pt', 'barricaded'], o.obsKind === 'door' ? 'deadbolt' : 'none'),
      doorOpen: Boolean(o.doorOpen)
    }, idx));

  const rawTer = Array.isArray(parsed?.terrainFeatures) ? parsed.terrainFeatures.slice(0, 18) : [];
  const terrainFeatures = rawTer
    .filter((t) => t && Array.isArray(t.pts) && t.pts.length > 0)
    .map((t, idx) => {
      const tKey = cleanEnum(t.type, terKeys, 'mud');
      const preset = TERRAIN_PRESETS[tKey];
      return {
        id: `ter_ai_${ts}_${idx + 1}`,
        type: tKey,
        label: String(t.label || preset.label).slice(0, 48),
        radiusM: cleanNum(t.radiusM, 0.5, 14, preset.defaultRadiusM || 2.5, 1),
        pts: t.pts.slice(0, 12).map((p) => ({
          xM: cleanNum(p?.xM, -200, 200, 0, 1),
          yM: cleanNum(p?.yM, -200, 200, 0, 1)
        }))
      };
    });

  const rawObjs = Array.isArray(parsed?.objects) ? parsed.objects.slice(0, 40) : [];
  const objects = rawObjs.map((o, idx) => normalizeMapObject({
    id: `mobj_ai_${ts}_${idx + 1}`,
    preset: cleanEnum(o?.preset, objKeys, 'crate_metal'),
    label: String(o?.label || MAP_OBJECT_PRESETS[o?.preset]?.shortLabel || 'Object').slice(0, 44),
    xM: cleanNum(o?.xM, -200, 200, 0, 1),
    yM: cleanNum(o?.yM, -200, 200, 0, 1),
    rotationDeg: normalizeAngleDeg(cleanNum(o?.rotationDeg, -360, 720, 0, 0)),
    scale: cleanNum(o?.scale, 0.5, 2.5, 1.0, 1),
    lit: o?.lit !== undefined ? Boolean(o.lit) : undefined,
    flipped: Boolean(o?.flipped)
  }, idx));

  const rawSmk = Array.isArray(parsed?.smokeClouds) ? parsed.smokeClouds.slice(0, 6) : [];
  const smokeClouds = rawSmk.map((s, idx) => ({
    id: `smk_ai_${ts}_${idx + 1}`,
    label: String(s?.label || 'Smoke').slice(0, 40),
    xM: cleanNum(s?.xM, -200, 200, 0, 1),
    yM: cleanNum(s?.yM, -200, 200, 0, 1),
    zM: 0,
    preset: cleanEnum(s?.preset, ['light', 'tactical', 'dense'], 'tactical'),
    baseRadiusM: cleanNum(s?.baseRadiusM, 1.5, 20, 5.0, 1),
    peakDensity: s?.preset === 'dense' ? 1.15 : (s?.preset === 'light' ? 0.36 : 0.72),
    durationSec: 0,
    ageSec: 0,
    fadeOutSec: 12,
    rampUpSec: 7.0,
    color: typeof s?.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#cbd5e1',
    irBlocking: Boolean(s?.irBlocking),
    toxicAgent: cleanEnum(s?.toxicAgent, agentKeys, 'none'),
    isGmManual: true
  }));

  return {
    sceneName: String(parsed?.sceneName || 'AI Tactical Scene').trim(),
    summary: String(parsed?.summary || '').trim(),
    suggestedSpanM: parsed?.suggestedSpanM ? cleanNum(parsed.suggestedSpanM, 14, 90, viewWidthM, 0) : null,
    environmentPatch: parsed?.applyEnvironment
      ? {
          ambientLight: cleanEnum(parsed.ambientLight, lightKeys, 'daylight'),
          visibilityM: parsed.visibilityM ? cleanNum(parsed.visibilityM, 5, 10000, 5000, 0) : null,
          windSpeedMs: parsed.windSpeedMs !== undefined ? cleanNum(parsed.windSpeedMs, 0, 35, 3, 1) : null
        }
      : null,
    obstacles,
    terrainFeatures,
    objects,
    smokeClouds,
    model: chosenModel
  };
}

/**
 * Use Gemini API to generate a complete Vehicle Chase Map scene (road geometry, surface,
 * roadblocks/barriers, terrain hazards, roadside props/buildings, and live traffic)
 * aligned accurately to the road curve via road-relative coordinates.
 */
export async function queryGeminiForVehicleMap({
  apiKey,
  model,
  query,
  centerYM = 0,
  roadKey = 'highway_sweep',
  fetchImpl
}) {
  const roadKeys = Object.keys(ROAD_PRESETS);
  const surfKeys = Object.keys(SURFACE_TYPES);
  const obsKeys = Object.keys(CHASE_OBSTACLE_PRESETS);
  const objKeys = Object.keys(CHASE_OBJECT_PRESETS);
  const denKeys = Object.keys(TRAFFIC_DENSITY_PRESETS);
  const flowKeys = Object.keys(TRAFFIC_FLOW_MODES);

  const schema = {
    type: 'OBJECT',
    required: ['sceneName', 'summary', 'roadPreset', 'surfaceKey', 'trafficConfig', 'obstacles', 'terrainZones', 'objects'],
    properties: {
      sceneName: { type: 'STRING' },
      summary: { type: 'STRING' },
      roadPreset: { type: 'STRING', enum: roadKeys },
      surfaceKey: { type: 'STRING', enum: surfKeys },
      trafficConfig: {
        type: 'OBJECT',
        required: ['density', 'flow', 'speedKmh'],
        properties: {
          density: { type: 'STRING', enum: denKeys },
          flow: { type: 'STRING', enum: flowKeys },
          speedKmh: { type: 'NUMBER' }
        }
      },
      obstacles: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['preset', 'label', 'alongRoadM', 'lateralOffsetM', 'spanM', 'acrossRoad'],
          properties: {
            preset: { type: 'STRING', enum: obsKeys },
            label: { type: 'STRING' },
            alongRoadM: { type: 'NUMBER', description: 'Distance forward (+) or behind (-) along the road in meters (-80 to +450)' },
            lateralOffsetM: { type: 'NUMBER', description: 'Lateral offset from road centerline in meters (-25 left to +25 right; 0=center of road)' },
            spanM: { type: 'NUMBER', description: 'Barrier length in meters (2 to 24)' },
            acrossRoad: { type: 'BOOLEAN', description: 'true = spans perpendicular across lane/road; false = runs parallel along shoulder' }
          }
        }
      },
      terrainZones: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['surfaceKey', 'label', 'alongRoadM', 'lateralOffsetM', 'radiusM'],
          properties: {
            surfaceKey: { type: 'STRING', enum: surfKeys },
            label: { type: 'STRING' },
            alongRoadM: { type: 'NUMBER' },
            lateralOffsetM: { type: 'NUMBER' },
            radiusM: { type: 'NUMBER' }
          }
        }
      },
      objects: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          required: ['preset', 'label', 'alongRoadM', 'lateralOffsetM'],
          properties: {
            preset: { type: 'STRING', enum: objKeys },
            label: { type: 'STRING' },
            alongRoadM: { type: 'NUMBER' },
            lateralOffsetM: { type: 'NUMBER' },
            rotationDeg: { type: 'NUMBER' },
            scale: { type: 'NUMBER' }
          }
        }
      }
    }
  };

  const systemText = [
    'You are a high-speed vehicle chase & tactical convoy encounter designer.',
    `Road presets: ${roadKeys.join(', ')}.`,
    `Road surfaces: ${surfKeys.join(', ')}.`,
    `Barriers: ${obsKeys.join(', ')}.`,
    `Roadside/scene objects: ${objKeys.join(', ')}.`,
    `Traffic densities: ${denKeys.join(', ')}; flows: ${flowKeys.join(', ')}.`,
    'All coordinates use ROAD-RELATIVE positions: alongRoadM (meters ahead/behind center, typically -40 to +280) and lateralOffsetM (meters left/right of road centerline; road width is ~12-14m so +-2.5m is on the lanes, +-10..24m is roadside trees/buildings).',
    'Match traffic, roadblocks, wrecks, buildings, trees, ice/mud patches, and barriers naturally to the requested setting.',
    'Return ONLY valid JSON matching the schema.'
  ].join('\n');

  const { parsed, chosenModel } = await requestGeminiJson({
    apiKey,
    model,
    query: `Chase scene request: ${String(query || '').trim()} (current road: ${roadKey}, active focus Y=${Math.round(centerYM)}m).`,
    systemText,
    schema,
    fetchImpl
  });

  const ts = Date.now().toString(36).slice(-4);
  const chosenRoad = cleanEnum(parsed?.roadPreset, roadKeys, roadKey || 'highway_sweep');
  const chosenSurface = cleanEnum(parsed?.surfaceKey, surfKeys, 'dry_asphalt');

  const roadPointAt = (alongM, latM) => {
    const yAbs = centerYM + alongM;
    const pose = sampleRoadPoseAtY(chosenRoad, yAbs);
    const rad = (pose.tangentDeg || 0) * (Math.PI / 180);
    return {
      xM: cleanNum(pose.xM + Math.cos(rad) * latM, -3000, 3000, 0, 1),
      yM: cleanNum(yAbs - Math.sin(rad) * latM, -3000, 6000, 0, 1),
      tangentDeg: pose.tangentDeg || 0
    };
  };

  const rawObs = Array.isArray(parsed?.obstacles) ? parsed.obstacles.slice(0, 16) : [];
  const obstacles = rawObs.map((o, idx) => {
    const along = cleanNum(o?.alongRoadM, -120, 500, 60, 1);
    const lat = cleanNum(o?.lateralOffsetM, -45, 45, 0, 1);
    const span = cleanNum(o?.spanM, 2, 26, 7, 1);
    const pt = roadPointAt(along, lat);
    const dirDeg = pt.tangentDeg + (o?.acrossRoad !== false ? 90 : 0);
    const dirRad = dirDeg * (Math.PI / 180);
    const dx = Math.sin(dirRad) * span * 0.5;
    const dy = Math.cos(dirRad) * span * 0.5;
    return normalizeChaseObstacle({
      id: `vobs_ai_${ts}_${idx + 1}`,
      preset: cleanEnum(o?.preset, obsKeys, 'jersey_barrier'),
      label: String(o?.label || 'Road Barrier').slice(0, 44),
      x1M: Math.round((pt.xM - dx) * 10) / 10,
      y1M: Math.round((pt.yM - dy) * 10) / 10,
      x2M: Math.round((pt.xM + dx) * 10) / 10,
      y2M: Math.round((pt.yM + dy) * 10) / 10
    }, idx);
  });

  const rawTer = Array.isArray(parsed?.terrainZones) ? parsed.terrainZones.slice(0, 12) : [];
  const terrainZones = rawTer.map((t, idx) => {
    const along = cleanNum(t?.alongRoadM, -120, 500, 80, 1);
    const lat = cleanNum(t?.lateralOffsetM, -45, 45, 0, 1);
    const pt = roadPointAt(along, lat);
    return normalizeChaseTerrain({
      id: `vter_ai_${ts}_${idx + 1}`,
      surfaceKey: cleanEnum(t?.surfaceKey, surfKeys, 'ice_snow'),
      label: String(t?.label || 'Hazard Patch').slice(0, 44),
      xM: pt.xM,
      yM: pt.yM,
      radiusM: cleanNum(t?.radiusM, 4, 80, 14, 0)
    }, idx);
  });

  const rawObjs = Array.isArray(parsed?.objects) ? parsed.objects.slice(0, 32) : [];
  const objects = rawObjs.map((o, idx) => {
    const along = cleanNum(o?.alongRoadM, -140, 500, 40, 1);
    const lat = cleanNum(o?.lateralOffsetM, -60, 60, 12, 1);
    const pt = roadPointAt(along, lat);
    const pKey = cleanEnum(o?.preset, objKeys, 'vobj_tree_clump');
    return normalizeChaseObject({
      id: `vcobj_ai_${ts}_${idx + 1}`,
      preset: pKey,
      label: String(o?.label || CHASE_OBJECT_PRESETS[pKey]?.shortLabel || 'Object').slice(0, 44),
      xM: pt.xM,
      yM: pt.yM,
      rotationDeg: normalizeAngleDeg(cleanNum(o?.rotationDeg, -360, 720, pt.tangentDeg, 0)),
      scale: cleanNum(o?.scale, 0.5, 3.0, 1.0, 1)
    }, idx);
  });

  const rawCfg = parsed?.trafficConfig || {};
  const trafficConfig = {
    density: cleanEnum(rawCfg.density, denKeys, 'moderate'),
    flow: cleanEnum(rawCfg.flow, flowKeys, 'two_way'),
    speedKmh: cleanNum(rawCfg.speedKmh, 10, 140, 75, 0)
  };
  const traffic = trafficConfig.density !== 'off'
    ? populateTrafficPack({
        roadKey: chosenRoad,
        densityKey: trafficConfig.density,
        flowMode: trafficConfig.flow,
        cruiseKmh: trafficConfig.speedKmh,
        centerYM
      })
    : [];

  return {
    sceneName: String(parsed?.sceneName || 'AI Chase Scene').trim(),
    summary: String(parsed?.summary || '').trim(),
    roadPreset: chosenRoad,
    surfaceKey: chosenSurface,
    trafficConfig,
    traffic,
    obstacles,
    terrainZones,
    objects,
    model: chosenModel
  };
}


/**
 * Query Gemini to estimate real-world cybersecurity architecture, network isolation,
 * patch posture, MFA/auth defense, SOC monitoring tier, and password/KDF hashing
 * for any described target system (e.g., "1998 hospital MRI workstation", "2024 AWS prod Kubernetes cluster", "HID Prox badge controller").
 */
export async function queryGeminiForHacking({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'targetName',
      'networkIsolation',
      'patchLevel',
      'authDefense',
      'monitoringTier',
      'passwordPolicy',
      'hashKdf',
      'accessVector',
      'method',
      'notes'
    ],
    properties: {
      targetName: { type: 'STRING', description: 'Concise descriptive name of the target system or network' },
      networkIsolation: {
        type: 'STRING',
        enum: ['internet_exposed', 'wireless_local', 'segmented_lan', 'air_gapped'],
        description: 'Physical/logical network exposure tier'
      },
      patchLevel: {
        type: 'STRING',
        enum: ['legacy_eol', 'unpatched', 'standard_patched', 'hardened_zt'],
        description: 'Operating system / firmware patching and hardening posture'
      },
      authDefense: {
        type: 'STRING',
        enum: ['none_default', 'password_only', 'sms_push_mfa', 'totp_app', 'fido2_hw_key'],
        description: 'Authentication and multi-factor defense tier'
      },
      monitoringTier: {
        type: 'STRING',
        enum: ['none', 'basic_av_logs', 'edr_ids', 'soc_24x7', 'active_counter_trace'],
        description: 'Telemetry, EDR/IDS, and SOC monitoring posture'
      },
      passwordPolicy: {
        type: 'STRING',
        enum: ['pin_4_6', 'common_dict', 'mixed_8', 'passphrase_12', 'random_high'],
        description: 'Typical credential complexity and entropy tier'
      },
      hashKdf: {
        type: 'STRING',
        enum: ['fast_md5_ntlm', 'wpa2_pbkdf2', 'bcrypt_argon2', 'hw_secure_enclave'],
        description: 'Password hash or hardware key derivation function'
      },
      accessVector: {
        type: 'STRING',
        enum: ['remote_wan', 'proximal_wireless', 'internal_lan', 'physical_console'],
        description: 'Most realistic initial intrusion access vector'
      },
      method: {
        type: 'STRING',
        enum: ['cred_crack', 'exploit_cve', 'rfid_badge_clone', 'phish_social', 'usb_implant'],
        description: 'Most realistic primary intrusion method for this target'
      },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence infosec assessment noting key vulnerabilities or hard gates.' }
    }
  };

  const systemText = [
    'You are a senior penetration tester and cybersecurity architect populating a realistic tactical hacking & electronic access calculator.',
    'Given any described computer, router, IoT device, access controller, smartphone, industrial PLC, corporate network, government SCIF, or sci-fi terminal, estimate realistic network isolation, patch posture, MFA/auth defense, SOC/EDR monitoring, password policy, KDF/hashing, and recommended access vector & method.',
    'Ensure accessVector is physically compatible with networkIsolation (air_gapped must use physical_console; wireless_local must not use remote_wan).',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const iso = cleanEnum(parsed?.networkIsolation, ['internet_exposed', 'wireless_local', 'segmented_lan', 'air_gapped'], 'segmented_lan');
  let vec = cleanEnum(parsed?.accessVector, ['remote_wan', 'proximal_wireless', 'internal_lan', 'physical_console'], 'remote_wan');
  if (iso === 'air_gapped') vec = 'physical_console';
  else if (iso === 'wireless_local' && vec === 'remote_wan') vec = 'proximal_wireless';

  let meth = cleanEnum(parsed?.method, ['cred_crack', 'exploit_cve', 'rfid_badge_clone', 'phish_social', 'usb_implant'], 'exploit_cve');
  if (meth === 'usb_implant' && vec !== 'physical_console') meth = 'exploit_cve';
  if (meth === 'rfid_badge_clone' && vec === 'remote_wan') meth = 'cred_crack';

  const notes = String(parsed?.notes || '').trim();
  return {
    hacking: {
      targetPreset: 'custom',
      targetName: String(parsed?.targetName || cleanQuery).trim(),
      networkIsolation: iso,
      patchLevel: cleanEnum(parsed?.patchLevel, ['legacy_eol', 'unpatched', 'standard_patched', 'hardened_zt'], 'standard_patched'),
      authDefense: cleanEnum(parsed?.authDefense, ['none_default', 'password_only', 'sms_push_mfa', 'totp_app', 'fido2_hw_key'], 'password_only'),
      monitoringTier: cleanEnum(parsed?.monitoringTier, ['none', 'basic_av_logs', 'edr_ids', 'soc_24x7', 'active_counter_trace'], 'basic_av_logs'),
      passwordPolicy: cleanEnum(parsed?.passwordPolicy, ['pin_4_6', 'common_dict', 'mixed_8', 'passphrase_12', 'random_high'], 'mixed_8'),
      hashKdf: cleanEnum(parsed?.hashKdf, ['fast_md5_ntlm', 'wpa2_pbkdf2', 'bcrypt_argon2', 'hw_secure_enclave'], 'wpa2_pbkdf2'),
      accessVector: vec,
      method: meth,
      notes
    },
    notes,
    model: chosenModel
  };
}


/**
 * Query Gemini to estimate realistic Aid Station / Hospital trauma surgery OR
 * disease / toxicology / internal medicine parameters for any described clinical case.
 */
export async function queryGeminiForClinical({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'mode',
      'patientName',
      'facilityTier',
      'notes'
    ],
    properties: {
      mode: { type: 'STRING', enum: ['trauma', 'disease'], description: 'Use "trauma" for injuries/bleeding/surgery, "disease" for illnesses, infections, poisons, overdoses, radiation, dehydration, asthma, or psych crises' },
      patientName: { type: 'STRING', description: 'Short case title (e.g., "1890s Cholera Outbreak" or "Shrapnel Splenic Rupture")' },
      facilityTier: {
        type: 'STRING',
        enum: ['field_improvised', 'aid_station', 'combat_hospital', 'level1_trauma_or', 'scifi_medbay']
      },
      teamSize: {
        type: 'STRING',
        enum: ['solo', 'assisted', 'trauma_team']
      },
      patientCoreTempC: { type: 'NUMBER', description: 'Patient core temp in C (28 to 41.5)' },
      procedure: {
        type: 'STRING',
        enum: [
          'damage_control_laparotomy',
          'projectile_extraction',
          'chest_tube_thoracostomy',
          'vascular_repair_ligation',
          'fracture_fixation',
          'burn_debridement_parkland',
          'trauma_resuscitation_blood',
          'sepsis_abscess_debridement',
          'emergency_amputation',
          'neuro_craniotomy'
        ]
      },
      anesthesia: {
        type: 'STRING',
        enum: ['none_restraint', 'medieval_opiate', 'local_block', 'ketamine_tiva', 'general_intubated']
      },
      bloodSupport: {
        type: 'STRING',
        enum: ['none', 'crystalloid_iv', 'whole_blood', 'massive_transfusion']
      },
      antibiotics: {
        type: 'STRING',
        enum: ['none', 'antiseptic_wash', 'broad_spectrum_iv', 'scifi_nanite_scrub']
      },
      patientShockClass: { type: 'INTEGER', description: 'ATLS shock class 0 to 4' },
      internalBleedMlSec: { type: 'NUMBER' },
      externalBleedMlSec: { type: 'NUMBER' },
      pneumoSeverity: { type: 'NUMBER' },
      burnTbsaPct: { type: 'NUMBER' },
      hasRetainedProjectile: { type: 'BOOLEAN' },
      hasWoundSepsis: { type: 'BOOLEAN' },
      hasCardiacDamage: { type: 'BOOLEAN' },
      diseaseKey: {
        type: 'STRING',
        enum: [
          'bacterial_sepsis', 'viral_febrile', 'gi_dysentery', 'parasitic_malaria',
          'toxin_envenomation', 'opioid_overdose', 'alcohol_withdrawal', 'nerve_chem_poison',
          'co_cyanide_poison', 'ars_radiation', 'respiratory_asthma', 'decompression_sickness',
          'frostbite_hypothermia', 'dehydration_starvation', 'neuro_migraine_chronic', 'psych_acute_crisis'
        ]
      },
      diseaseSeverity: { type: 'STRING', enum: ['mild', 'moderate', 'severe', 'critical'] },
      diagnosticTier: { type: 'STRING', enum: ['symptom_guess', 'clinical_exam', 'lab_imaging', 'molecular_scanner'] },
      therapyTier: {
        type: 'STRING',
        enum: ['supportive_only', 'herbal_historical', 'iv_fluids_o2', 'broad_antibiotics', 'antiviral_antiparasitic', 'antidote_antivenom', 'hyperbaric_icu', 'scifi_panacea']
      },
      onsetDelayHours: { type: 'NUMBER' },
      patientDehydrationPct: { type: 'NUMBER' },
      patientRadiationGy: { type: 'NUMBER' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence clinical triage and treatment priority note.' }
    }
  };

  const systemText = [
    'You are a board-certified trauma surgeon and infectious-disease / internal medicine specialist populating a clinical solver.',
    'If the query describes physical wounds, bullets, shrapnel, fractures, burns, or surgery, set mode="trauma".',
    'If the query describes infections, fever, cholera/dysentery, malaria, snake/spider venom, drug overdose, alcohol withdrawal, radiation sickness, CO/cyanide/nerve gas, asthma/anaphylaxis, decompression sickness, frostbite/heatstroke, dehydration, migraine, or panic, set mode="disease" and pick the matching diseaseKey and realistic therapyTier for the described era/facility.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim();
  return {
    clinical: {
      mode: parsed?.mode === 'disease' ? 'disease' : 'trauma',
      patientName: String(parsed?.patientName || cleanQuery).trim(),
      procedure: cleanEnum(parsed?.procedure, [
        'damage_control_laparotomy', 'projectile_extraction', 'chest_tube_thoracostomy',
        'vascular_repair_ligation', 'fracture_fixation', 'burn_debridement_parkland',
        'trauma_resuscitation_blood', 'sepsis_abscess_debridement', 'emergency_amputation', 'neuro_craniotomy'
      ], 'damage_control_laparotomy'),
      facilityTier: cleanEnum(parsed?.facilityTier, ['field_improvised', 'aid_station', 'combat_hospital', 'level1_trauma_or', 'scifi_medbay'], 'aid_station'),
      anesthesia: cleanEnum(parsed?.anesthesia, ['none_restraint', 'medieval_opiate', 'local_block', 'ketamine_tiva', 'general_intubated'], 'ketamine_tiva'),
      bloodSupport: cleanEnum(parsed?.bloodSupport, ['none', 'crystalloid_iv', 'whole_blood', 'massive_transfusion'], 'whole_blood'),
      antibiotics: cleanEnum(parsed?.antibiotics, ['none', 'antiseptic_wash', 'broad_spectrum_iv', 'scifi_nanite_scrub'], 'broad_spectrum_iv'),
      teamSize: cleanEnum(parsed?.teamSize, ['solo', 'assisted', 'trauma_team'], 'assisted'),
      patientShockClass: Math.round(cleanNum(parsed?.patientShockClass, 0, 4, 2, 0)),
      patientCoreTempC: cleanNum(parsed?.patientCoreTempC, 26, 42.0, 36.8, 1),
      internalBleedMlSec: cleanNum(parsed?.internalBleedMlSec, 0, 50, 0, 1),
      externalBleedMlSec: cleanNum(parsed?.externalBleedMlSec, 0, 40, 0, 1),
      pneumoSeverity: cleanNum(parsed?.pneumoSeverity, 0, 1, 0, 2),
      burnTbsaPct: cleanNum(parsed?.burnTbsaPct, 0, 95, 0, 1),
      hasRetainedProjectile: Boolean(parsed?.hasRetainedProjectile),
      hasWoundSepsis: Boolean(parsed?.hasWoundSepsis),
      hasCardiacDamage: Boolean(parsed?.hasCardiacDamage),
      diseaseKey: cleanEnum(parsed?.diseaseKey, [
        'bacterial_sepsis', 'viral_febrile', 'gi_dysentery', 'parasitic_malaria',
        'toxin_envenomation', 'opioid_overdose', 'alcohol_withdrawal', 'nerve_chem_poison',
        'co_cyanide_poison', 'ars_radiation', 'respiratory_asthma', 'decompression_sickness',
        'frostbite_hypothermia', 'dehydration_starvation', 'neuro_migraine_chronic', 'psych_acute_crisis'
      ], 'bacterial_sepsis'),
      diseaseSeverity: cleanEnum(parsed?.diseaseSeverity, ['mild', 'moderate', 'severe', 'critical'], 'moderate'),
      diagnosticTier: cleanEnum(parsed?.diagnosticTier, ['symptom_guess', 'clinical_exam', 'lab_imaging', 'molecular_scanner'], 'clinical_exam'),
      therapyTier: cleanEnum(parsed?.therapyTier, ['supportive_only', 'herbal_historical', 'iv_fluids_o2', 'broad_antibiotics', 'antiviral_antiparasitic', 'antidote_antivenom', 'hyperbaric_icu', 'scifi_panacea'], 'supportive_only'),
      onsetDelayHours: cleanNum(parsed?.onsetDelayHours, 0, 720, 8, 1),
      patientDehydrationPct: cleanNum(parsed?.patientDehydrationPct, 0, 15, 0, 1),
      patientRadiationGy: cleanNum(parsed?.patientRadiationGy, 0, 30, 0, 2),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate real-world electronic security sensor type, circuit supervision,
 * battery backup, alarm response mode, physical geometry/temperature, and recommended bypass
 * method for any described alarm, motion sensor, camera, laser grid, or pressure/seismic detector.
 */
export async function queryGeminiForSecurityBypass({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'targetName',
      'sensorType',
      'supervision',
      'backupPower',
      'alarmMode',
      'method',
      'ambientTempC',
      'rangeM',
      'crossingWidthM',
      'crossingSpeedMs',
      'sweepWindowSec',
      'weightThresholdKg',
      'lightCondition',
      'notes'
    ],
    properties: {
      targetName: { type: 'STRING', description: 'Concise descriptive name of the security sensor, camera, or alarm zone' },
      sensorType: {
        type: 'STRING',
        enum: ['pir_motion', 'dual_tech_mw', 'cctv_optical', 'cctv_thermal', 'mag_reed_contact', 'glass_break', 'laser_ir_beam', 'pressure_seismic'],
        description: 'Primary physical sensing mechanism'
      },
      supervision: {
        type: 'STRING',
        enum: ['unsupervised_nc', 'single_eol', 'dual_eol_tamper', 'wireless_supervised', 'encrypted_bus'],
        description: 'Wiring supervision, RF heartbeat, or encrypted bus tier'
      },
      backupPower: {
        type: 'STRING',
        enum: ['mains_only', 'battery_ups'],
        description: 'Whether the alarm/sensor survives a mains power breaker cut'
      },
      alarmMode: {
        type: 'STRING',
        enum: ['local_siren', 'silent_dispatch', 'mantrap_lockdown'],
        description: 'Alarm response behavior when triggered'
      },
      method: {
        type: 'STRING',
        enum: ['recon_probe', 'stealth_traverse', 'sensor_mask_spoof', 'wiring_eol_bridge', 'video_loop_inject', 'jam_power_cut'],
        description: 'Most realistic primary bypass approach'
      },
      ambientTempC: { type: 'NUMBER', description: 'Typical ambient temperature in Celsius (-40 to 55)' },
      rangeM: { type: 'NUMBER', description: 'Typical sensor detection range or distance to operator in meters (0.5 to 250)' },
      crossingWidthM: { type: 'NUMBER', description: 'Width of the covered zone to cross in meters (0.5 to 80)' },
      crossingSpeedMs: { type: 'NUMBER', description: 'Typical operator crossing speed in m/s (0.05 to 8.0)' },
      sweepWindowSec: { type: 'NUMBER', description: 'PTZ sweep blind window in seconds (0 if fixed sensor/camera)' },
      weightThresholdKg: { type: 'NUMBER', description: 'Pressure mat load threshold in kg (1 to 150)' },
      lightCondition: {
        type: 'STRING',
        enum: ['daylight_clear', 'dim_ir_led', 'bright_backlit_glare', 'pitch_dark_no_ir'],
        description: 'Typical ambient lighting / glare state at the sensor zone'
      },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence technical security assessment noting blind spots or tamper traps.' }
    }
  };

  const systemText = [
    'You are a physical security engineer and red-team penetration specialist populating an electronic security bypass calculator.',
    'Given any described alarm sensor, CCTV camera, magnetic door contact, glass-break detector, laser tripgrid, or vault pressure/seismic sensor, estimate realistic physical parameters, wiring/bus supervision, battery UPS, alarm response, and recommended bypass approach.',
    'Keep video_loop_inject strictly for cctv_optical or cctv_thermal; keep stealth_traverse away from mag_reed_contact and glass_break.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const sensorType = cleanEnum(parsed?.sensorType, [
    'pir_motion', 'dual_tech_mw', 'cctv_optical', 'cctv_thermal',
    'mag_reed_contact', 'glass_break', 'laser_ir_beam', 'pressure_seismic'
  ], 'pir_motion');
  let method = cleanEnum(parsed?.method, [
    'recon_probe', 'stealth_traverse', 'sensor_mask_spoof',
    'wiring_eol_bridge', 'video_loop_inject', 'jam_power_cut'
  ], 'recon_probe');
  if (method === 'video_loop_inject' && sensorType !== 'cctv_optical' && sensorType !== 'cctv_thermal') {
    method = 'sensor_mask_spoof';
  }
  if (method === 'stealth_traverse' && (sensorType === 'mag_reed_contact' || sensorType === 'glass_break')) {
    method = 'sensor_mask_spoof';
  }
  const notes = String(parsed?.notes || '').trim().slice(0, 320);

  return {
    securityBypass: {
      targetName: String(parsed?.targetName || cleanQuery).trim().slice(0, 96),
      sensorType,
      supervision: cleanEnum(parsed?.supervision, ['unsupervised_nc', 'single_eol', 'dual_eol_tamper', 'wireless_supervised', 'encrypted_bus'], 'single_eol'),
      backupPower: cleanEnum(parsed?.backupPower, ['mains_only', 'battery_ups'], 'battery_ups'),
      alarmMode: cleanEnum(parsed?.alarmMode, ['local_siren', 'silent_dispatch', 'mantrap_lockdown'], 'silent_dispatch'),
      method,
      ambientTempC: cleanNum(parsed?.ambientTempC, -40, 55, 20, 1),
      rangeM: cleanNum(parsed?.rangeM, 0.5, 250, 8, 1),
      crossingWidthM: cleanNum(parsed?.crossingWidthM, 0.5, 80, 4, 1),
      crossingSpeedMs: cleanNum(parsed?.crossingSpeedMs, 0.05, 8.0, 0.4, 2),
      sweepWindowSec: cleanNum(parsed?.sweepWindowSec, 0, 60, 0, 1),
      weightThresholdKg: cleanNum(parsed?.weightThresholdKg, 1, 150, 20, 1),
      lightCondition: cleanEnum(parsed?.lightCondition, ['daylight_clear', 'dim_ir_led', 'bright_backlit_glare', 'pitch_dark_no_ir'], 'dim_ir_led'),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate real-world Pickpocketing, Sleight of Hand, or Concealment / Frisk
 * parameters (item geometry & metal content, pocket depth, target gaze window, clothing bulk,
 * and search tier) from any described scene.
 */
export async function queryGeminiForSleight({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'itemProfile',
      'pocketLoc',
      'attention',
      'garmentLayer',
      'searchTier',
      'hasBumpDistraction',
      'hasAccomplice',
      'poorLightCover',
      'decoyShielding',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short descriptive label for the sleight or smuggling scenario' },
      mode: {
        type: 'STRING',
        enum: ['pickpocket', 'plant_item', 'palm_switch', 'conceal_search'],
        description: 'Primary sleight or concealment mode'
      },
      itemProfile: {
        type: 'STRING',
        enum: ['tiny_coin_ring', 'nonmetal_tiny', 'small_wallet_keys', 'slim_metal_blade', 'ceramic_polymer_blade', 'compact_pistol', 'bulky_ledger_smg'],
        description: 'Physical size, rigidity, and metallic content of the item'
      },
      pocketLoc: {
        type: 'STRING',
        enum: ['open_table_tray', 'loose_outer_pocket', 'snug_trouser_pocket', 'zippered_buttoned', 'inside_breast_pocket', 'strapped_holster_watch'],
        description: 'Pocket depth, closure, or tabletop placement'
      },
      attention: {
        type: 'STRING',
        enum: ['distracted_crowd', 'engaged_talk', 'casual_walk', 'alert_suspicious', 'watching_hands'],
        description: 'Target gaze diversion and attentional vigilance tier'
      },
      garmentLayer: {
        type: 'STRING',
        enum: ['light_summer', 'everyday_casual', 'jacket_cloak', 'heavy_overcoat_armor', 'deep_conceal_rig'],
        description: 'Clothing bulk, tactile masking, or deep concealment rig'
      },
      searchTier: {
        type: 'STRING',
        enum: ['visual_glance', 'cursory_pat', 'thorough_frisk', 'metal_wand_arch', 'xray_millimeter', 'strip_cavity'],
        description: 'Screening or search method (for conceal_search mode)'
      },
      hasBumpDistraction: { type: 'BOOLEAN', description: 'Whether a deliberate bump/jostle tactile distraction is used' },
      hasAccomplice: { type: 'BOOLEAN', description: 'Whether an accomplice is diverting gaze or screening attention' },
      poorLightCover: { type: 'BOOLEAN', description: 'Whether dim/low lighting helps mask hand motion or visual printing' },
      decoyShielding: { type: 'BOOLEAN', description: 'Whether dense decoy electronics/clutter is used to mask X-ray/wand' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence psychophysics or screening note.' }
    }
  };

  const systemText = [
    'You are a stage magician, physical security red-teamer, and tabletop RPG tactical advisor populating a realistic Pickpocketing, Sleight of Hand & Concealment/Frisk solver.',
    'Given any described theft, planting, palming/drink-spiking, or weapon/contraband smuggling scene across any era (medieval, noir, modern, sci-fi), estimate the closest item profile (distinguishing metallic vs non-metallic/ceramic!), pocket depth, target attention window, clothing drape/tactile masking, and screening tier.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    sleight: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['pickpocket', 'plant_item', 'palm_switch', 'conceal_search'], 'pickpocket'),
      itemProfile: cleanEnum(parsed?.itemProfile, ['tiny_coin_ring', 'nonmetal_tiny', 'small_wallet_keys', 'slim_metal_blade', 'ceramic_polymer_blade', 'compact_pistol', 'bulky_ledger_smg'], 'small_wallet_keys'),
      pocketLoc: cleanEnum(parsed?.pocketLoc, ['open_table_tray', 'loose_outer_pocket', 'snug_trouser_pocket', 'zippered_buttoned', 'inside_breast_pocket', 'strapped_holster_watch'], 'loose_outer_pocket'),
      attention: cleanEnum(parsed?.attention, ['distracted_crowd', 'engaged_talk', 'casual_walk', 'alert_suspicious', 'watching_hands'], 'casual_walk'),
      garmentLayer: cleanEnum(parsed?.garmentLayer, ['light_summer', 'everyday_casual', 'jacket_cloak', 'heavy_overcoat_armor', 'deep_conceal_rig'], 'everyday_casual'),
      searchTier: cleanEnum(parsed?.searchTier, ['visual_glance', 'cursory_pat', 'thorough_frisk', 'metal_wand_arch', 'xray_millimeter', 'strip_cavity'], 'cursory_pat'),
      hasBumpDistraction: Boolean(parsed?.hasBumpDistraction),
      hasAccomplice: Boolean(parsed?.hasAccomplice),
      poorLightCover: Boolean(parsed?.poorLightCover),
      decoyShielding: Boolean(parsed?.decoyShielding),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate realistic SCUBA, Free-Diving, Rebreather, or Emergency Ascent
 * parameters (depth, bottom time, gas mix, cylinder rig, suit, water temp, ascent rate, deco stops).
 */
export async function queryGeminiForDiving({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'gasMix',
      'tankPreset',
      'suitPreset',
      'exertion',
      'depthM',
      'bottomTimeMin',
      'ascentRateMMin',
      'decoDoneMin',
      'waterTempC',
      'isSaltwater',
      'breathHoldOnAscent',
      'hyperventilated',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the underwater operation or dive' },
      mode: {
        type: 'STRING',
        enum: ['scuba_open', 'combat_ccr', 'free_dive', 'emergency_ascent'],
        description: 'Primary diving mode'
      },
      gasMix: {
        type: 'STRING',
        enum: ['air_21', 'ean32_nitrox', 'ean36_nitrox', 'trimix_21_35', 'trimix_12_60', 'pure_o2_ccr'],
        description: 'Breathing gas mixture'
      },
      tankPreset: {
        type: 'STRING',
        enum: ['pony_3l', 'al80_single', 'steel_15l', 'doubles_2x12', 'ccr_rig_3h', 'surface_umbilical'],
        description: 'Cylinder, rebreather rig, or surface-supplied umbilical'
      },
      suitPreset: {
        type: 'STRING',
        enum: ['bare_rashguard', 'wetsuit_3mm', 'wetsuit_7mm', 'drysuit_thermal'],
        description: 'Thermal exposure suit'
      },
      exertion: {
        type: 'STRING',
        enum: ['drift_calm', 'steady_swim', 'heavy_work', 'panic_sprint'],
        description: 'Underwater swimming/work exertion level'
      },
      depthM: { type: 'NUMBER', description: 'Target depth in meters (1 to 180)' },
      bottomTimeMin: { type: 'NUMBER', description: 'Bottom or apnea time in minutes (0.2 to 360)' },
      ascentRateMMin: { type: 'NUMBER', description: 'Ascent rate in m/min (2 to 45, safe <= 10)' },
      decoDoneMin: { type: 'NUMBER', description: 'Decompression / safety stop time taken in minutes (0 to 180)' },
      waterTempC: { type: 'NUMBER', description: 'Water temperature in Celsius (-2 to 35)' },
      isSaltwater: { type: 'BOOLEAN', description: 'True for ocean/sea saltwater, false for freshwater lake/river' },
      breathHoldOnAscent: { type: 'BOOLEAN', description: 'True only if diver panics and holds breath during compressed-gas ascent' },
      hyperventilated: { type: 'BOOLEAN', description: 'True only if free-diver hyperventilated before apnea dive' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence diving physics assessment (gas MOD, narcosis, deco, or cold).' }
    }
  };

  const systemText = [
    'You are a commercial/military diving medical officer and technical diving instructor populating a physics-based SCUBA & Free-Diving calculator.',
    'Given any described dive, harbor frogman raid, wreck penetration, hard-hat salvage, or free-dive, estimate realistic depth, bottom time, gas mix, rig, exposure suit, water temperature, ascent rate, and decompression stops.',
    'Keep pure_o2_ccr shallow (~6-9 m) unless the user specifically describes exceeding oxygen depth limits.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    diving: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['scuba_open', 'combat_ccr', 'free_dive', 'emergency_ascent'], 'scuba_open'),
      gasMix: cleanEnum(parsed?.gasMix, ['air_21', 'ean32_nitrox', 'ean36_nitrox', 'trimix_21_35', 'trimix_12_60', 'pure_o2_ccr'], 'air_21'),
      tankPreset: cleanEnum(parsed?.tankPreset, ['pony_3l', 'al80_single', 'steel_15l', 'doubles_2x12', 'ccr_rig_3h', 'surface_umbilical'], 'al80_single'),
      suitPreset: cleanEnum(parsed?.suitPreset, ['bare_rashguard', 'wetsuit_3mm', 'wetsuit_7mm', 'drysuit_thermal'], 'wetsuit_7mm'),
      exertion: cleanEnum(parsed?.exertion, ['drift_calm', 'steady_swim', 'heavy_work', 'panic_sprint'], 'steady_swim'),
      depthM: cleanNum(parsed?.depthM, 1, 180, 18, 1),
      bottomTimeMin: cleanNum(parsed?.bottomTimeMin, 0.2, 360, 25, 1),
      ascentRateMMin: cleanNum(parsed?.ascentRateMMin, 2, 45, 9, 1),
      decoDoneMin: cleanNum(parsed?.decoDoneMin, 0, 180, 3, 1),
      waterTempC: cleanNum(parsed?.waterTempC, -2, 35, 15, 1),
      isSaltwater: parsed?.isSaltwater !== false,
      breathHoldOnAscent: Boolean(parsed?.breathHoldOnAscent),
      hyperventilated: Boolean(parsed?.hyperventilated),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate realistic urban Tailing, Mobile Surveillance, or Counter-Surveillance (SDR)
 * route parameters (platform, crowd density, team formation, quarry vigilance, leg maneuver, stand-off).
 */
export async function queryGeminiForSurveillance({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'platform',
      'crowdTier',
      'formation',
      'targetPosture',
      'legManeuver',
      'standoffM',
      'poorLightCover',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the tailing or SDR route' },
      mode: {
        type: 'STRING',
        enum: ['tail_target', 'run_sdr'],
        description: 'tail_target if following a mark; run_sdr if checking for or shaking a tail'
      },
      platform: {
        type: 'STRING',
        enum: ['foot_urban', 'vehicle_city', 'mixed_transit'],
        description: 'Primary transport mode of the route'
      },
      crowdTier: {
        type: 'STRING',
        enum: ['empty_night', 'light_residential', 'moderate_street', 'dense_rush'],
        description: 'Pedestrian or vehicle traffic density'
      },
      formation: {
        type: 'STRING',
        enum: ['solo_tail', 'two_man_abc', 'box_team_4', 'tech_tracker_assist'],
        description: 'Surveillance team size and coordination formation'
      },
      targetPosture: {
        type: 'STRING',
        enum: ['oblivious_routine', 'cautious_streetwise', 'trained_intel_sdr', 'actively_spooked'],
        description: 'Quarry vigilance and counter-surveillance awareness'
      },
      legManeuver: {
        type: 'STRING',
        enum: ['straight_boulevard', 'corner_blind_turn', 'cafe_store_stop', 'sudden_uturn_backtrack', 'transit_choke_jump'],
        description: 'Primary maneuver or SDR trap on this route leg'
      },
      standoffM: { type: 'NUMBER', description: 'Following stand-off distance in meters (3 to 400)' },
      poorLightCover: { type: 'BOOLEAN', description: 'True if night, rain, or fog reduces visual recognition' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence tradecraft assessment of cover, choke points, or burn risk.' }
    }
  };

  const systemText = [
    'You are an intelligence surveillance instructor and private investigator populating a realistic Tailing & Counter-Surveillance (SDR) solver.',
    'Given any described foot tail, vehicle box tail, medieval alley pursuit, or metro SDR check, estimate platform, crowd density, team formation, quarry vigilance, leg maneuver, stand-off distance, and low-light cover.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    surveillance: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['tail_target', 'run_sdr'], 'tail_target'),
      platform: cleanEnum(parsed?.platform, ['foot_urban', 'vehicle_city', 'mixed_transit'], 'foot_urban'),
      crowdTier: cleanEnum(parsed?.crowdTier, ['empty_night', 'light_residential', 'moderate_street', 'dense_rush'], 'moderate_street'),
      formation: cleanEnum(parsed?.formation, ['solo_tail', 'two_man_abc', 'box_team_4', 'tech_tracker_assist'], 'solo_tail'),
      targetPosture: cleanEnum(parsed?.targetPosture, ['oblivious_routine', 'cautious_streetwise', 'trained_intel_sdr', 'actively_spooked'], 'cautious_streetwise'),
      legManeuver: cleanEnum(parsed?.legManeuver, ['straight_boulevard', 'corner_blind_turn', 'cafe_store_stop', 'sudden_uturn_backtrack', 'transit_choke_jump'], 'corner_blind_turn'),
      standoffM: cleanNum(parsed?.standoffM, 3, 400, 28, 0),
      poorLightCover: Boolean(parsed?.poorLightCover),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate realistic Parachuting, HALO/HAHO, Static-Line, BASE, or Paragliding
 * drop parameters (mode, canopy, exit/opening altitude, wind, DZ size, O2, landing surface).
 */
export async function queryGeminiForAirborne({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'canopy',
      'exitAltM',
      'openAltM',
      'surfaceWindMs',
      'windRel',
      'groundTempC',
      'dzSize',
      'landingSurface',
      'hasOxygenMask',
      'nightJump',
      'turbulentGusts',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the airborne jump or flight' },
      mode: {
        type: 'STRING',
        enum: ['static_line', 'halo_freefall', 'haho_infil', 'base_low_jump', 'paraglider_wing'],
        description: 'Primary airborne jump or flight mode'
      },
      canopy: {
        type: 'STRING',
        enum: ['round_t10_ww2', 'round_t11_modern', 'ramair_mil_mc4', 'ramair_sport_fast', 'paraglider_wing_26', 'wingsuit_ramair'],
        description: 'Canopy or wing architecture'
      },
      exitAltM: { type: 'NUMBER', description: 'Exit or launch altitude AGL in meters (40 to 12000)' },
      openAltM: { type: 'NUMBER', description: 'Canopy deployment altitude AGL in meters (30 to exitAltM)' },
      surfaceWindMs: { type: 'NUMBER', description: 'Surface wind speed in m/s (0 to 35)' },
      windRel: {
        type: 'STRING',
        enum: ['tailwind', 'crosswind', 'headwind'],
        description: 'Wind direction relative to flight path'
      },
      groundTempC: { type: 'NUMBER', description: 'Ground ambient temperature in Celsius (-40 to 50)' },
      dzSize: {
        type: 'STRING',
        enum: ['open_field', 'clearing_tight', 'urban_rooftop', 'water_dz'],
        description: 'Drop zone size and hazard category'
      },
      landingSurface: {
        type: 'STRING',
        enum: ['concrete_rock', 'soil_turf', 'mud_gravel', 'deep_snow_brush', 'shallow_water', 'deep_water'],
        description: 'Ground impact substrate'
      },
      hasOxygenMask: { type: 'BOOLEAN', description: 'True if supplemental O2 mask is worn (typical above 4000 m)' },
      nightJump: { type: 'BOOLEAN', description: 'True if jump takes place at night or low visibility' },
      turbulentGusts: { type: 'BOOLEAN', description: 'True if gusty urban/mountain rotor turbulence is present' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence jump-master assessment of wind drift, O2, or PLF hazards.' }
    }
  };

  const systemText = [
    'You are a military freefall jumpmaster and paragliding aerodynamics specialist populating a physics-based Airborne / Parachuting calculator.',
    'Given any described paratrooper static-line drop, HALO/HAHO infiltration, wingsuit glide, skyscraper BASE jump, or mountain paraglider flight, estimate realistic exit/opening altitudes, canopy type, wind speed/direction, DZ size, landing surface, O2 mask, and turbulence.',
    'Ensure openAltM <= exitAltM.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const exitAltM = cleanNum(parsed?.exitAltM, 40, 12000, 3000, 0);
  const openAltM = Math.min(exitAltM, cleanNum(parsed?.openAltM, 30, 12000, 900, 0));
  const notes = String(parsed?.notes || '').trim().slice(0, 320);

  return {
    airborne: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['static_line', 'halo_freefall', 'haho_infil', 'base_low_jump', 'paraglider_wing'], 'halo_freefall'),
      canopy: cleanEnum(parsed?.canopy, ['round_t10_ww2', 'round_t11_modern', 'ramair_mil_mc4', 'ramair_sport_fast', 'paraglider_wing_26', 'wingsuit_ramair'], 'ramair_mil_mc4'),
      exitAltM,
      openAltM,
      surfaceWindMs: cleanNum(parsed?.surfaceWindMs, 0, 35, 5.5, 1),
      windRel: cleanEnum(parsed?.windRel, ['tailwind', 'crosswind', 'headwind'], 'headwind'),
      groundTempC: cleanNum(parsed?.groundTempC, -40, 50, 16, 1),
      dzSize: cleanEnum(parsed?.dzSize, ['open_field', 'clearing_tight', 'urban_rooftop', 'water_dz'], 'open_field'),
      landingSurface: cleanEnum(parsed?.landingSurface, ['concrete_rock', 'soil_turf', 'mud_gravel', 'deep_snow_brush', 'shallow_water', 'deep_water'], 'soil_turf'),
      hasOxygenMask: Boolean(parsed?.hasOxygenMask),
      nightJump: Boolean(parsed?.nightJump),
      turbulentGusts: Boolean(parsed?.turbulentGusts),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate realistic Disguise, Impersonation, or Document Forgery parameters
 * (mode, disguise/document complexity, workshop/kit tier, inspection rigor, viewing distance/light, dialogue duration).
 */
export async function queryGeminiForForgery({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'disguiseTier',
      'familiarity',
      'viewLight',
      'viewDistM',
      'dialogueMin',
      'docType',
      'workshopTier',
      'inspectionTier',
      'hasReferenceSample',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the disguise or forged document' },
      mode: {
        type: 'STRING',
        enum: ['disguise', 'document_forgery'],
        description: 'disguise for physical/vocal impersonation, document_forgery for counterfeit seals/IDs/money'
      },
      disguiseTier: {
        type: 'STRING',
        enum: ['quick_wardrobe', 'character_makeup', 'prosthetic_sfx', 'specific_impersonation'],
        description: 'Disguise complexity tier'
      },
      familiarity: {
        type: 'STRING',
        enum: ['stranger_glance', 'photo_bolo', 'coworker_acquaintance', 'close_friend_family'],
        description: 'How well the inspector knows the impersonated target'
      },
      viewLight: {
        type: 'STRING',
        enum: ['harsh_bright', 'normal_day', 'dim_tavern_dusk', 'dark_rain_fog'],
        description: 'Lighting affecting visual acuity'
      },
      viewDistM: { type: 'NUMBER', description: 'Viewing distance in meters (0.4 to 80)' },
      dialogueMin: { type: 'NUMBER', description: 'Sustained spoken dialogue length in minutes (0 to 120)' },
      docType: {
        type: 'STRING',
        enum: ['medieval_wax_parchment', 'typed_paper_permit', 'banknote_currency', 'modern_id_passport', 'chip_rfid_biometric'],
        description: 'Document era and physical security tier'
      },
      workshopTier: {
        type: 'STRING',
        enum: ['field_improvised', 'artisan_print_kit', 'pro_counterfeit_lab', 'insider_authentic_blank'],
        description: 'Tools, makeup kit, print shop, or authentic blank stock'
      },
      inspectionTier: {
        type: 'STRING',
        enum: ['cursory_visual', 'uv_loupe_tactile', 'forensic_lab_exam', 'rfid_live_database'],
        description: 'Inspection rigor at the checkpoint'
      },
      hasReferenceSample: { type: 'BOOLEAN', description: 'True if actor has an authentic specimen/seal/recording to copy' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence forensic/disguise assessment.' }
    }
  };

  const systemText = [
    'You are a forensic document examiner and intelligence disguise specialist populating a realistic Disguise & Forgery calculator across all historical and sci-fi eras.',
    'Given any described disguise, impersonation, medieval wax seal, period visa, counterfeit currency, or biometric passport, estimate realistic mode, complexity, kit/workshop tier, inspection rigor, viewing distance, lighting, and dialogue duration.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    forgery: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['disguise', 'document_forgery'], 'document_forgery'),
      disguiseTier: cleanEnum(parsed?.disguiseTier, ['quick_wardrobe', 'character_makeup', 'prosthetic_sfx', 'specific_impersonation'], 'character_makeup'),
      familiarity: cleanEnum(parsed?.familiarity, ['stranger_glance', 'photo_bolo', 'coworker_acquaintance', 'close_friend_family'], 'photo_bolo'),
      viewLight: cleanEnum(parsed?.viewLight, ['harsh_bright', 'normal_day', 'dim_tavern_dusk', 'dark_rain_fog'], 'normal_day'),
      viewDistM: cleanNum(parsed?.viewDistM, 0.4, 80, 2.0, 1),
      dialogueMin: cleanNum(parsed?.dialogueMin, 0, 120, 2, 1),
      docType: cleanEnum(parsed?.docType, ['medieval_wax_parchment', 'typed_paper_permit', 'banknote_currency', 'modern_id_passport', 'chip_rfid_biometric'], 'modern_id_passport'),
      workshopTier: cleanEnum(parsed?.workshopTier, ['field_improvised', 'artisan_print_kit', 'pro_counterfeit_lab', 'insider_authentic_blank'], 'artisan_print_kit'),
      inspectionTier: cleanEnum(parsed?.inspectionTier, ['cursory_visual', 'uv_loupe_tactile', 'forensic_lab_exam', 'rfid_live_database'], 'uv_loupe_tactile'),
      hasReferenceSample: Boolean(parsed?.hasReferenceSample),
      notes
    },
    notes,
    model: chosenModel
  };
}

/**
 * Query Gemini to estimate realistic Animal Handling, Horsemanship, K9 Command, or Wild Beast
 * encounter parameters (mode, species, training tier, startle stimulus, tack, footing, speed, jump height).
 */
export async function queryGeminiForAnimalHandling({ apiKey, model = DEFAULT_AI_MODEL, query, fetchImpl = fetch }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'species',
      'training',
      'stimulus',
      'tack',
      'footing',
      'speedMs',
      'jumpHeightM',
      'animalWounded',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the riding or animal handling encounter' },
      mode: {
        type: 'STRING',
        enum: ['mounted_control', 'mounted_jump_terrain', 'working_k9_command', 'calm_tame_encounter'],
        description: 'Primary animal handling or riding mode'
      },
      species: {
        type: 'STRING',
        enum: ['riding_horse', 'destrier_warhorse', 'pack_mule_pony', 'working_k9', 'guard_hound', 'wild_beast'],
        description: 'Closest animal species archetype'
      },
      training: {
        type: 'STRING',
        enum: ['unbroken_wild', 'green_skittish', 'trail_domestic', 'cavalry_warhorse', 'elite_working_k9'],
        description: 'Conditioning and obedience tier'
      },
      stimulus: {
        type: 'STRING',
        enum: ['none_calm', 'sudden_spook', 'crowd_shouts', 'fire_smoke_blood', 'predator_close', 'gunfire_close', 'blast_explosion'],
        description: 'Primary acoustic or sensory startle stimulus'
      },
      tack: {
        type: 'STRING',
        enum: ['bareback_none', 'english_light', 'western_cavalry', 'knight_war_saddle'],
        description: 'Saddle and harness security tier'
      },
      footing: {
        type: 'STRING',
        enum: ['firm_turf_dirt', 'paved_cobble', 'deep_mud_brush', 'steep_rocky', 'ice_snow'],
        description: 'Ground surface traction'
      },
      speedMs: { type: 'NUMBER', description: 'Mount speed in m/s (0 to 20, gallop ~12)' },
      jumpHeightM: { type: 'NUMBER', description: 'Obstacle jump height in meters (0 to 2.5)' },
      animalWounded: { type: 'BOOLEAN', description: 'True if the animal is wounded or in acute pain' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence ethology or horsemanship assessment.' }
    }
  };

  const systemText = [
    'You are an equestrian cavalry instructor, working-K9 trainer, and wildlife ethologist populating a realistic Animal Handling & Mounted Control solver.',
    'Given any described mounted gunfire, obstacle jump, K9 recall, or wild animal encounter, estimate realistic mode, species, training tier, startle stimulus, tack, footing, speed, and jump height.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    animalHandling: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['mounted_control', 'mounted_jump_terrain', 'working_k9_command', 'calm_tame_encounter'], 'mounted_control'),
      species: cleanEnum(parsed?.species, ['riding_horse', 'destrier_warhorse', 'pack_mule_pony', 'working_k9', 'guard_hound', 'wild_beast'], 'riding_horse'),
      training: cleanEnum(parsed?.training, ['unbroken_wild', 'green_skittish', 'trail_domestic', 'cavalry_warhorse', 'elite_working_k9'], 'trail_domestic'),
      stimulus: cleanEnum(parsed?.stimulus, ['none_calm', 'sudden_spook', 'crowd_shouts', 'fire_smoke_blood', 'predator_close', 'gunfire_close', 'blast_explosion'], 'sudden_spook'),
      tack: cleanEnum(parsed?.tack, ['bareback_none', 'english_light', 'western_cavalry', 'knight_war_saddle'], 'western_cavalry'),
      footing: cleanEnum(parsed?.footing, ['firm_turf_dirt', 'paved_cobble', 'deep_mud_brush', 'steep_rocky', 'ice_snow'], 'firm_turf_dirt'),
      speedMs: cleanNum(parsed?.speedMs, 0, 20, 6.0, 1),
      jumpHeightM: cleanNum(parsed?.jumpHeightM, 0, 2.5, 0, 2),
      animalWounded: Boolean(parsed?.animalWounded),
      notes
    },
    notes,
    model: chosenModel
  };
}

export async function queryGeminiForDemolition({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'material',
      'explosive',
      'tamping',
      'firingSystem',
      'collapsePattern',
      'breachRadiusM',
      'steelAreaCm2',
      'timberDiamM',
      'structureHeightM',
      'numPoints',
      'availableChargeKg',
      'standoffM',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the target structure' },
      mode: {
        type: 'STRING',
        enum: ['concrete_breaching', 'steel_cutting', 'timber_tower', 'building_collapse'],
        description: 'Primary FM 5-250 demolition formula mode'
      },
      material: {
        type: 'STRING',
        enum: ['masonry_brick', 'ordinary_concrete', 'reinforced_concrete', 'bunker_heavy_rc', 'structural_steel', 'high_alloy_cable', 'hardwood_timber'],
        description: 'Primary structural material'
      },
      explosive: {
        type: 'STRING',
        enum: ['c4_m112', 'semtex_petn', 'lsc_copper', 'tnt_block', 'dynamite_60', 'anfo_bulk', 'black_powder'],
        description: 'Recommended explosive charge type'
      },
      tamping: {
        type: 'STRING',
        enum: ['borehole_stemmed', 'water_gel_tamped', 'sandbag_earth_tamped', 'untamped_surface'],
        description: 'Placement and tamping method'
      },
      firingSystem: {
        type: 'STRING',
        enum: ['dual_nonel_shocktube', 'det_cord_ring_main', 'electric_blasting_cap', 'rf_remote_detonator', 'time_fuse_crimped'],
        description: 'Firing / initiation system'
      },
      collapsePattern: {
        type: 'STRING',
        enum: ['implosion_sequenced', 'directional_topple', 'simple_sever'],
        description: 'Intended structural collapse pattern'
      },
      breachRadiusM: { type: 'NUMBER', description: 'Concrete/masonry breaching radius or pier thickness in meters (0.15 to 4.0)' },
      steelAreaCm2: { type: 'NUMBER', description: 'Steel beam/girder/cable cross-section area in cm² (5 to 2500)' },
      timberDiamM: { type: 'NUMBER', description: 'Timber piling diameter in meters (0.1 to 2.0)' },
      structureHeightM: { type: 'NUMBER', description: 'Overall structure height in meters (2 to 250)' },
      numPoints: { type: 'INTEGER', description: 'Number of structural charge points (1 to 48)' },
      availableChargeKg: { type: 'NUMBER', description: 'Realistic starting charge loadout in kg (0.2 to 5000)' },
      standoffM: { type: 'NUMBER', description: 'Firing team standoff distance in meters (2 to 1500)' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence combat-engineering assessment.' }
    }
  };

  const systemText = [
    'You are a military combat demolition engineer (US Army FM 5-250 / ATP 3-34.82) populating a Large-Scale Structural Demolition solver.',
    'Given any described bridge, tower, building, dam, or fortified bunker, estimate realistic structural material, breaching radius (m) or steel cross-section (cm²), structure height, number of load-bearing charge points, explosive type, tamping, and firing system.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    demolition: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['concrete_breaching', 'steel_cutting', 'timber_tower', 'building_collapse'], 'concrete_breaching'),
      material: cleanEnum(parsed?.material, ['masonry_brick', 'ordinary_concrete', 'reinforced_concrete', 'bunker_heavy_rc', 'structural_steel', 'high_alloy_cable', 'hardwood_timber'], 'reinforced_concrete'),
      explosive: cleanEnum(parsed?.explosive, ['c4_m112', 'semtex_petn', 'lsc_copper', 'tnt_block', 'dynamite_60', 'anfo_bulk', 'black_powder'], 'c4_m112'),
      tamping: cleanEnum(parsed?.tamping, ['borehole_stemmed', 'water_gel_tamped', 'sandbag_earth_tamped', 'untamped_surface'], 'sandbag_earth_tamped'),
      firingSystem: cleanEnum(parsed?.firingSystem, ['dual_nonel_shocktube', 'det_cord_ring_main', 'electric_blasting_cap', 'rf_remote_detonator', 'time_fuse_crimped'], 'dual_nonel_shocktube'),
      collapsePattern: cleanEnum(parsed?.collapsePattern, ['implosion_sequenced', 'directional_topple', 'simple_sever'], 'simple_sever'),
      breachRadiusM: cleanNum(parsed?.breachRadiusM, 0.15, 4.0, 1.0, 2),
      steelAreaCm2: cleanNum(parsed?.steelAreaCm2, 5, 2500, 180, 1),
      timberDiamM: cleanNum(parsed?.timberDiamM, 0.10, 2.0, 0.45, 2),
      structureHeightM: cleanNum(parsed?.structureHeightM, 2, 250, 12, 1),
      numPoints: Math.round(cleanNum(parsed?.numPoints, 1, 48, 2, 0)),
      availableChargeKg: cleanNum(parsed?.availableChargeKg, 0.2, 5000, 40, 1),
      standoffM: cleanNum(parsed?.standoffM, 2, 1500, 250, 0),
      notes
    },
    notes,
    model: chosenModel
  };
}

export async function queryGeminiForEva({ apiKey, model, query, fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: [
      'sceneName',
      'mode',
      'suit',
      'exertion',
      'toolKit',
      'environmentKey',
      'cabinVolumeM3',
      'breachAreaCm2',
      'startPressureHpa',
      'taskDurationSec',
      'transferDistM',
      'transferTimeSec',
      'relDriftMs',
      'tumbleRpm',
      'deltaVBudgetMs',
      'tethered',
      'notes'
    ],
    properties: {
      sceneName: { type: 'STRING', description: 'Short label for the orbital EVA or decompression incident' },
      mode: {
        type: 'STRING',
        enum: ['hull_breach_repair', 'eva_maneuver', 'suit_breach_survival', 'external_docking_ops'],
        description: 'Primary EVA mode'
      },
      suit: {
        type: 'STRING',
        enum: ['unsuited_shirt_sleeve', 'iva_pressure_suit', 'modern_emu_eva', 'scifi_mcp_biosuit', 'heavy_power_eva'],
        description: 'Spacesuit / life-support architecture'
      },
      exertion: {
        type: 'STRING',
        enum: ['rest_drift', 'moderate_work', 'heavy_wrenching', 'panic_sprint'],
        description: 'Astronaut exertion level'
      },
      toolKit: {
        type: 'STRING',
        enum: ['improvised_tape', 'standard_eva_kit', 'quick_foam_patch', 'plasma_weld_rig'],
        description: 'Available EVA repair tool kit'
      },
      environmentKey: {
        type: 'STRING',
        enum: ['nominal_lit', 'harsh_solar_glare', 'orbital_eclipse_dark', 'micrometeor_debris'],
        description: 'Orbital lighting, thermal, and debris condition'
      },
      cabinVolumeM3: { type: 'NUMBER', description: 'Pressurized compartment or suit volume in m³ (0.05 to 5000)' },
      breachAreaCm2: { type: 'NUMBER', description: 'Hull or suit puncture area in cm² (0 to 20000)' },
      startPressureHpa: { type: 'NUMBER', description: 'Initial cabin/suit pressure in hPa (0 to 1500, sea level 1013)' },
      taskDurationSec: { type: 'NUMBER', description: 'Base patch or EVA work duration in seconds (2 to 3600)' },
      transferDistM: { type: 'NUMBER', description: 'Zero-G transfer distance in meters (0 to 2000)' },
      transferTimeSec: { type: 'NUMBER', description: 'Transfer time window in seconds (2 to 1800)' },
      relDriftMs: { type: 'NUMBER', description: 'Initial relative drift speed in m/s (0 to 40)' },
      tumbleRpm: { type: 'NUMBER', description: 'Uncontrolled spin / tumble rate in RPM (0 to 120)' },
      deltaVBudgetMs: { type: 'NUMBER', description: 'Available thruster Δv budget in m/s (0 to 200)' },
      tethered: { type: 'BOOLEAN', description: 'True if safety tether or mag-boots are attached' },
      notes: { type: 'STRING', description: 'Brief 1-2 sentence orbital flight-dynamics or decompression summary.' }
    }
  };

  const systemText = [
    'You are an orbital flight director and spacecraft life-support engineer populating a realistic Zero-G EVA & Hull Breach Repair solver.',
    'Given any described hull puncture, untethered thruster transfer, tumbling astronaut rescue, or exterior repair, estimate realistic compartment volume, breach area (cm²), cabin pressure, thruster Δv, tumble RPM, suit class, and orbital conditions.',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query,
    systemText,
    schema,
    fetchImpl
  });

  const notes = String(parsed?.notes || '').trim().slice(0, 320);
  return {
    eva: {
      sceneName: String(parsed?.sceneName || cleanQuery).trim().slice(0, 96),
      mode: cleanEnum(parsed?.mode, ['hull_breach_repair', 'eva_maneuver', 'suit_breach_survival', 'external_docking_ops'], 'hull_breach_repair'),
      suit: cleanEnum(parsed?.suit, ['unsuited_shirt_sleeve', 'iva_pressure_suit', 'modern_emu_eva', 'scifi_mcp_biosuit', 'heavy_power_eva'], 'modern_emu_eva'),
      exertion: cleanEnum(parsed?.exertion, ['rest_drift', 'moderate_work', 'heavy_wrenching', 'panic_sprint'], 'moderate_work'),
      toolKit: cleanEnum(parsed?.toolKit, ['improvised_tape', 'standard_eva_kit', 'quick_foam_patch', 'plasma_weld_rig'], 'standard_eva_kit'),
      environmentKey: cleanEnum(parsed?.environmentKey, ['nominal_lit', 'harsh_solar_glare', 'orbital_eclipse_dark', 'micrometeor_debris'], 'nominal_lit'),
      cabinVolumeM3: cleanNum(parsed?.cabinVolumeM3, 0.05, 5000, 48, 2),
      breachAreaCm2: cleanNum(parsed?.breachAreaCm2, 0, 20000, 30, 2),
      startPressureHpa: cleanNum(parsed?.startPressureHpa, 0, 1500, 1013, 1),
      taskDurationSec: cleanNum(parsed?.taskDurationSec, 2, 3600, 35, 1),
      transferDistM: cleanNum(parsed?.transferDistM, 0, 2000, 20, 1),
      transferTimeSec: cleanNum(parsed?.transferTimeSec, 2, 1800, 25, 1),
      relDriftMs: cleanNum(parsed?.relDriftMs, 0, 40, 0.5, 2),
      tumbleRpm: cleanNum(parsed?.tumbleRpm, 0, 120, 0, 1),
      deltaVBudgetMs: cleanNum(parsed?.deltaVBudgetMs, 0, 200, 12, 1),
      tethered: Boolean(parsed?.tethered),
      notes
    },
    notes,
    model: chosenModel
  };
}

export async function queryGeminiForEconomyItem({ apiKey, model, query, eraLabel = 'Modern', fetchImpl }) {
  const schema = {
    type: 'OBJECT',
    required: ['name', 'category', 'unit', 'weightKg', 'mwVal', 'note'],
    properties: {
      name: { type: 'STRING', description: 'Concise item or service name' },
      category: {
        type: 'STRING',
        enum: ['food_lodging', 'clothing_hygiene', 'weapons_armor', 'medical', 'tools_gear', 'transport', 'services_wages'],
        description: 'Best matching economy category'
      },
      unit: { type: 'STRING', description: 'Pricing unit (e.g., unit, day, meal, bottle, vehicle, week)' },
      weightKg: { type: 'NUMBER', description: 'Physical weight in kg (0 for services/lodging/vehicles)' },
      mwVal: {
        type: 'NUMBER',
        description: 'Realistic cost expressed as a fraction/multiple of an average common worker\'s Monthly Wage in this era (e.g., 0.005 = half a percent of monthly wage, 0.25 = 1 week of wages, 3.0 = 3 months of wages).'
      },
      note: { type: 'STRING', description: 'Brief 1-sentence economic context for this era.' }
    }
  };

  const systemText = [
    `You are an economic historian and TTRPG quartermaster estimating realistic prices for the era: ${eraLabel}.`,
    'Return the cost strictly as `mwVal`: the fraction or multiple of an average common unskilled worker\'s Monthly Wage in that era (1.0 = one full month\'s pay).',
    'Be historically realistic (e.g., pre-industrial metal goods, glass, horses, and fine cloth cost many months of wages; modern factory goods cost tiny fractions of a month).',
    'Return ONLY valid JSON matching the requested schema.'
  ].join('\n');

  const { parsed, chosenModel, cleanQuery } = await requestGeminiJson({
    apiKey,
    model,
    query: `Era: ${eraLabel}. Item/Service: ${query}`,
    systemText,
    schema,
    fetchImpl
  });

  const note = String(parsed?.note || '').trim().slice(0, 180);
  return {
    item: {
      name: String(parsed?.name || cleanQuery).trim().slice(0, 96),
      category: cleanEnum(parsed?.category, ['food_lodging', 'clothing_hygiene', 'weapons_armor', 'medical', 'tools_gear', 'transport', 'services_wages'], 'tools_gear'),
      unit: String(parsed?.unit || 'unit').trim().slice(0, 24),
      weightKg: cleanNum(parsed?.weightKg, 0, 5000, 0, 2),
      mwVal: cleanNum(parsed?.mwVal, 0.0001, 500, 0.10, 4),
      note: note || `Estimated for ${eraLabel}`
    },
    model: chosenModel
  };
}











