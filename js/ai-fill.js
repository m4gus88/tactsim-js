import { PROPELLANT_CLASSES } from './internal-ballistics.js';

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
