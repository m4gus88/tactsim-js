export const TRAIT_WEAKNESS_CATALOG = Object.freeze([
  { key: 'fire', label: 'Fire / Thermal Heat' },
  { key: 'silver', label: 'Silvered Weapons' },
  { key: 'cold_iron', label: 'Cold Iron / Pure Steel' },
  { key: 'emp', label: 'EMP / Ion Surge' },
  { key: 'radiant', label: 'Sunlight / Radiant' },
  { key: 'salt', label: 'Salt / Caustic Chemical' }
]);

export const DEFAULT_PHYSIOLOGY_TRAITS = Object.freeze({
  bloodless: false,
  painless: false,
  nonBreathing: false,
  stunImmune: false,
  regenPerHour: 0,
  weaknesses: []
});

const VALID_WEAKNESS_KEYS = new Set(TRAIT_WEAKNESS_CATALOG.map((w) => w.key));

/**
 * Normalize supernatural/alien/construct physiology traits and weaknesses.
 */
export function normalizePhysiologyTraits(rawTraits, fallback = null) {
  const fb = fallback && typeof fallback === 'object' ? fallback : DEFAULT_PHYSIOLOGY_TRAITS;
  const src = rawTraits && typeof rawTraits === 'object' ? rawTraits : {};
  const regenRaw = Number(src.regenPerHour);
  const weakSrc = Array.isArray(src.weaknesses) ? src.weaknesses : (Array.isArray(fb.weaknesses) ? fb.weaknesses : []);
  return {
    bloodless: src.bloodless !== undefined ? Boolean(src.bloodless) : Boolean(fb.bloodless),
    painless: src.painless !== undefined ? Boolean(src.painless) : Boolean(fb.painless),
    nonBreathing: src.nonBreathing !== undefined ? Boolean(src.nonBreathing) : Boolean(fb.nonBreathing),
    stunImmune: src.stunImmune !== undefined ? Boolean(src.stunImmune) : Boolean(fb.stunImmune),
    regenPerHour: Number.isFinite(regenRaw) ? Math.min(3600, Math.max(0, Math.round(regenRaw * 10) / 10)) : (Number(fb.regenPerHour) || 0),
    weaknesses: [...new Set(weakSrc.map((w) => String(w || '').toLowerCase().trim()).filter((w) => VALID_WEAKNESS_KEYS.has(w)))]
  };
}

export const SPECIES_CATALOG = {
  human: {
    key: 'human',
    label: 'Human',
    shortLabel: 'Human',
    isAnimal: false,
    canShoot: true,
    canParryWeapon: true,
    canUseShield: true,
    refHeightCm: 175,
    defaultHeightCm: 175,
    defaultMassKg: 78,
    defaultSkill: 5,
    defaultMarksmanship: 5,
    defaultArcherySkill: 5,
    defaultMeleeSkill: 5,
    defaultThrowSkill: 5,
    defaultStrength: 5,
    defaultAgility: 5,
    defaultEndurance: 5,
    moveSpeedsMs: { walk: 1.45, tactical: 2.85, sprint: 5.80 },
    postureSpeedMult: { Standing: 1.0, Crouched: 0.58, Prone: 0.22 },
    defaultMeleeWeaponId: 'mwpn_combat_knife',
    postures: ['Standing', 'Crouched', 'Prone'],
    stances: ['auto', 'shooter', 'melee_1h', 'melee_2h', 'melee_shield'],
    groundYByPosture: { Standing: -105, Crouched: -60, Prone: -16 },
    maxHeightByPosture: { Standing: 182, Crouched: 118, Prone: 42 },
    midHeightByPosture: { Standing: 100, Crouched: 65, Prone: 22 },
    defaultAimYByPosture: { Standing: 33, Crouched: 12, Prone: -2 },
    boxWidthByPosture: { Standing: 82, Crouched: 82, Prone: 84 },
    tokenSpec: { widthM: 0.52, lengthM: 0.30, headR: 0.13, headOffsetM: 0.02, earShape: 'human', color: null }
  },
  canine: {
    key: 'canine',
    label: 'Canine (Wolf / Guard Dog)',
    shortLabel: 'Canine',
    isAnimal: true,
    canShoot: false,
    canParryWeapon: false,
    canUseShield: false,
    refHeightCm: 72,
    defaultHeightCm: 72,
    defaultMassKg: 38,
    defaultSkill: 1,
    defaultMarksmanship: 1,
    defaultArcherySkill: 1,
    defaultMeleeSkill: 6,
    defaultThrowSkill: 1,
    defaultStrength: 4.5,
    defaultAgility: 7.5,
    defaultEndurance: 8,
    moveSpeedsMs: { walk: 2.0, tactical: 5.0, sprint: 11.5 },
    postureSpeedMult: { Standing: 1.0, Prone: 0.24 },
    defaultMeleeWeaponId: 'mwpn_nat_canine_bite',
    postures: ['Standing', 'Prone'],
    stances: ['auto'],
    groundYByPosture: { Standing: -48, Prone: -14 },
    maxHeightByPosture: { Standing: 84, Prone: 34 },
    midHeightByPosture: { Standing: 46, Prone: 16 },
    defaultAimYByPosture: { Standing: 0, Prone: -2 },
    boxWidthByPosture: { Standing: 125, Prone: 125 },
    tokenSpec: { widthM: 0.30, lengthM: 1.15, headR: 0.13, headOffsetM: 0.44, earShape: 'pointed', color: '#8b9dc3' }
  },
  feline: {
    key: 'feline',
    label: 'Feline (Cougar / Panther)',
    shortLabel: 'Feline',
    isAnimal: true,
    canShoot: false,
    canParryWeapon: false,
    canUseShield: false,
    refHeightCm: 75,
    defaultHeightCm: 75,
    defaultMassKg: 58,
    defaultSkill: 1,
    defaultMarksmanship: 1,
    defaultArcherySkill: 1,
    defaultMeleeSkill: 7,
    defaultThrowSkill: 1,
    defaultStrength: 6,
    defaultAgility: 8.5,
    defaultEndurance: 4.5,
    moveSpeedsMs: { walk: 1.8, tactical: 4.8, sprint: 13.0 },
    postureSpeedMult: { Standing: 1.0, Prone: 0.24 },
    defaultMeleeWeaponId: 'mwpn_nat_feline_claws',
    postures: ['Standing', 'Prone'],
    stances: ['auto'],
    groundYByPosture: { Standing: -50, Prone: -14 },
    maxHeightByPosture: { Standing: 86, Prone: 32 },
    midHeightByPosture: { Standing: 48, Prone: 16 },
    defaultAimYByPosture: { Standing: 0, Prone: -2 },
    boxWidthByPosture: { Standing: 145, Prone: 145 },
    tokenSpec: { widthM: 0.34, lengthM: 1.35, headR: 0.14, headOffsetM: 0.50, earShape: 'round', color: '#d4a359' }
  },
  boar: {
    key: 'boar',
    label: 'Wild Boar',
    shortLabel: 'Boar',
    isAnimal: true,
    canShoot: false,
    canParryWeapon: false,
    canUseShield: false,
    refHeightCm: 82,
    defaultHeightCm: 82,
    defaultMassKg: 110,
    defaultSkill: 1,
    defaultMarksmanship: 1,
    defaultArcherySkill: 1,
    defaultMeleeSkill: 6,
    defaultThrowSkill: 1,
    defaultStrength: 7.5,
    defaultAgility: 5.5,
    defaultEndurance: 6.5,
    moveSpeedsMs: { walk: 1.6, tactical: 4.2, sprint: 9.5 },
    postureSpeedMult: { Standing: 1.0, Prone: 0.20 },
    defaultMeleeWeaponId: 'mwpn_nat_boar_tusks',
    postures: ['Standing', 'Prone'],
    stances: ['auto'],
    groundYByPosture: { Standing: -52, Prone: -18 },
    maxHeightByPosture: { Standing: 90, Prone: 40 },
    midHeightByPosture: { Standing: 48, Prone: 20 },
    defaultAimYByPosture: { Standing: 0, Prone: -2 },
    boxWidthByPosture: { Standing: 155, Prone: 155 },
    tokenSpec: { widthM: 0.44, lengthM: 1.45, headR: 0.16, headOffsetM: 0.52, earShape: 'tusks', color: '#a17a5b' }
  },
  bear: {
    key: 'bear',
    label: 'Bear (Brown / Grizzly)',
    shortLabel: 'Bear',
    isAnimal: true,
    canShoot: false,
    canParryWeapon: false,
    canUseShield: false,
    refHeightCm: 120,
    defaultHeightCm: 120,
    defaultMassKg: 290,
    defaultSkill: 1,
    defaultMarksmanship: 1,
    defaultArcherySkill: 1,
    defaultMeleeSkill: 6.5,
    defaultThrowSkill: 1,
    defaultStrength: 9.5,
    defaultAgility: 5,
    defaultEndurance: 6,
    moveSpeedsMs: { walk: 1.6, tactical: 4.4, sprint: 10.5 },
    postureSpeedMult: { Standing: 1.0, Reared: 0.25, Prone: 0.22 },
    defaultMeleeWeaponId: 'mwpn_nat_bear_maul',
    postures: ['Standing', 'Reared', 'Prone'],
    stances: ['auto'],
    groundYByPosture: { Standing: -78, Reared: -125, Prone: -26 },
    maxHeightByPosture: { Standing: 135, Reared: 235, Prone: 56 },
    midHeightByPosture: { Standing: 74, Reared: 125, Prone: 28 },
    defaultAimYByPosture: { Standing: 0, Reared: 26, Prone: -2 },
    boxWidthByPosture: { Standing: 205, Reared: 110, Prone: 205 },
    tokenSpec: { widthM: 0.68, lengthM: 1.95, headR: 0.22, headOffsetM: 0.70, earShape: 'bear', color: '#8f5e3c' }
  },
  deer: {
    key: 'deer',
    label: 'Deer / Stag',
    shortLabel: 'Deer',
    isAnimal: true,
    canShoot: false,
    canParryWeapon: false,
    canUseShield: false,
    refHeightCm: 108,
    defaultHeightCm: 108,
    defaultMassKg: 95,
    defaultSkill: 1,
    defaultMarksmanship: 1,
    defaultArcherySkill: 1,
    defaultMeleeSkill: 4.5,
    defaultThrowSkill: 1,
    defaultStrength: 5.5,
    defaultAgility: 8.5,
    defaultEndurance: 7.5,
    moveSpeedsMs: { walk: 2.0, tactical: 5.5, sprint: 13.5 },
    postureSpeedMult: { Standing: 1.0, Prone: 0.20 },
    defaultMeleeWeaponId: 'mwpn_nat_deer_antlers',
    postures: ['Standing', 'Prone'],
    stances: ['auto'],
    groundYByPosture: { Standing: -78, Prone: -18 },
    maxHeightByPosture: { Standing: 162, Prone: 40 },
    midHeightByPosture: { Standing: 78, Prone: 20 },
    defaultAimYByPosture: { Standing: 0, Prone: -2 },
    boxWidthByPosture: { Standing: 165, Prone: 165 },
    tokenSpec: { widthM: 0.40, lengthM: 1.55, headR: 0.14, headOffsetM: 0.58, earShape: 'antlers', color: '#c48f5a' }
  },
  horse: {
    key: 'horse',
    label: 'Horse (Riding / Warhorse)',
    shortLabel: 'Horse',
    isAnimal: true,
    canShoot: false,
    canParryWeapon: false,
    canUseShield: false,
    refHeightCm: 158,
    defaultHeightCm: 158,
    defaultMassKg: 500,
    defaultSkill: 1,
    defaultMarksmanship: 1,
    defaultArcherySkill: 1,
    defaultMeleeSkill: 5,
    defaultThrowSkill: 1,
    defaultStrength: 10,
    defaultAgility: 7,
    defaultEndurance: 8.5,
    moveSpeedsMs: { walk: 2.2, tactical: 6.5, sprint: 14.5 },
    postureSpeedMult: { Standing: 1.0, Prone: 0.16 },
    defaultMeleeWeaponId: 'mwpn_nat_horse_hoof',
    postures: ['Standing', 'Prone'],
    stances: ['auto'],
    groundYByPosture: { Standing: -115, Prone: -26 },
    maxHeightByPosture: { Standing: 205, Prone: 56 },
    midHeightByPosture: { Standing: 112, Prone: 28 },
    defaultAimYByPosture: { Standing: 0, Prone: -2 },
    boxWidthByPosture: { Standing: 245, Prone: 245 },
    tokenSpec: { widthM: 0.66, lengthM: 2.35, headR: 0.19, headOffsetM: 0.88, earShape: 'mane', color: '#9c7352' }
  }
};

export const HUMAN_LIMBS = [
  { key: 'right_arm', label: 'Right Arm', kind: 'arm', side: 'right', short: 'R Arm' },
  { key: 'left_arm', label: 'Left Arm', kind: 'arm', side: 'left', short: 'L Arm' },
  { key: 'right_leg', label: 'Right Leg', kind: 'leg', side: 'right', short: 'R Leg' },
  { key: 'left_leg', label: 'Left Leg', kind: 'leg', side: 'left', short: 'L Leg' }
];

export const ANIMAL_LIMBS = [
  { key: 'front_right', label: 'Front-Right Leg', kind: 'foreleg', side: 'right', short: 'FR Leg' },
  { key: 'front_left', label: 'Front-Left Leg', kind: 'foreleg', side: 'left', short: 'FL Leg' },
  { key: 'rear_right', label: 'Rear-Right Leg', kind: 'hindleg', side: 'right', short: 'RR Leg' },
  { key: 'rear_left', label: 'Rear-Left Leg', kind: 'hindleg', side: 'left', short: 'RL Leg' }
];

export const LIMB_DEF_BY_KEY = Object.fromEntries(
  HUMAN_LIMBS.concat(ANIMAL_LIMBS).map((l) => [l.key, l])
);

export function getSpeciesLimbs(speciesOrCombatant) {
  return getSpeciesSpec(speciesOrCombatant).isAnimal ? ANIMAL_LIMBS : HUMAN_LIMBS;
}

export function getSpeciesLimbKeys(speciesOrCombatant) {
  return getSpeciesLimbs(speciesOrCombatant).map((l) => l.key);
}

export function getLimbLabel(limbKey) {
  return LIMB_DEF_BY_KEY[limbKey]?.label || limbKey || 'Limb';
}

export function isArmLimbKey(limbKey) {
  return limbKey === 'right_arm' || limbKey === 'left_arm';
}

export function isLegLimbKey(limbKey) {
  return limbKey === 'right_leg' || limbKey === 'left_leg' ||
    limbKey === 'front_right' || limbKey === 'front_left' ||
    limbKey === 'rear_right' || limbKey === 'rear_left';
}

export function formatHitZoneLabel(rawZone, limbKey = null) {
  if (limbKey && LIMB_DEF_BY_KEY[limbKey]) {
    return LIMB_DEF_BY_KEY[limbKey].label;
  }
  return rawZone || 'Miss';
}

/**
 * Determine whether a firearm, bow, crossbow, or launcher requires two hands.
 */
export function isTwoHandedWeapon(weapon) {
  if (!weapon) return false;
  if (weapon.hands === 1 || weapon.hands === '1h') return false;
  if (weapon.hands === 2 || weapon.hands === '2h') return true;
  const cat = weapon.weaponCategory || 'firearm';
  if (cat === 'bow' || cat === 'crossbow' || cat === 'launcher') return true;
  const barrel = Number.isFinite(weapon.barrelLengthMm) ? weapon.barrelLengthMm : 400;
  const mass = Number.isFinite(weapon.massKg) ? weapon.massKg : 3.0;
  return barrel >= 220 || mass >= 1.8;
}

export function getLostLimbStats(combatant) {
  const isAnimal = getSpeciesSpec(combatant).isAnimal;
  const valid = new Set(getSpeciesLimbKeys(combatant));
  const raw = Array.isArray(combatant?.medical?.amputatedLimbs) ? combatant.medical.amputatedLimbs : [];
  const amputated = raw.filter((k) => valid.has(k));
  const lostArms = isAnimal ? [] : amputated.filter((k) => k === 'right_arm' || k === 'left_arm');
  const lostLegs = isAnimal ? amputated.slice() : amputated.filter((k) => k === 'right_leg' || k === 'left_leg');
  const lostForelegs = isAnimal ? amputated.filter((k) => k === 'front_right' || k === 'front_left') : [];
  return { isAnimal, amputated, lostArms, lostLegs, lostForelegs };
}

export const HUMAN_STANCE_PRESETS = {
  auto: { key: 'auto', label: 'Auto (Match Active Mode / Gear)' },
  shooter: { key: 'shooter', label: 'Shooter Ready (Rifle / Firearm)' },
  melee_1h: { key: 'melee_1h', label: 'Melee Guard (1H / Unarmed)' },
  melee_2h: { key: 'melee_2h', label: 'Melee Guard (2H / Longsword)' },
  melee_shield: { key: 'melee_shield', label: 'Melee Guard (Shield + 1H)' }
};

let customSpeciesMap = {};

/**
 * Normalize a custom Species / Target Type definition to match built-in `SPECIES_CATALOG` shape.
 */
export function normalizeSpeciesDef(raw, idx = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const baseKey = SPECIES_CATALOG[src.silhouetteBase] ? src.silhouetteBase : (SPECIES_CATALOG[src.baseSpecies] ? src.baseSpecies : (src.isAnimal === false ? 'human' : 'canine'));
  const base = SPECIES_CATALOG[baseKey] || SPECIES_CATALOG.canine;
  const rawId = String(src.id || src.key || `sp_custom_${idx + 1}`).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const label = String(src.name || src.label || `Custom Target ${idx + 1}`).trim() || `Custom Target ${idx + 1}`;
  const shortLabel = String(src.shortLabel || label.split(' (')[0] || label).trim().slice(0, 20);
  const isAnimal = src.isAnimal !== undefined ? Boolean(src.isAnimal) : Boolean(base.isAnimal);
  const canShoot = isAnimal ? false : (src.canShoot !== undefined ? Boolean(src.canShoot) : Boolean(base.canShoot));
  const postures = Array.isArray(src.postures) && src.postures.length > 0
    ? src.postures.filter((p) => ['Standing', 'Crouched', 'Prone', 'Reared'].includes(p))
    : base.postures.slice();
  if (postures.length === 0) postures.push('Standing');

  const nNum = (val, fb, min, max) => {
    const x = Number(val);
    return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : fb;
  };
  const mergePostureNum = (rawObj, baseObj, min, max) => {
    const out = Object.assign({}, baseObj);
    if (rawObj && typeof rawObj === 'object') {
      Object.entries(rawObj).forEach(([k, val]) => {
        if (Number.isFinite(Number(val))) out[k] = Math.min(max, Math.max(min, Number(val)));
      });
    }
    return out;
  };

  return {
    id: rawId,
    key: rawId,
    name: label,
    label,
    shortLabel,
    isCustom: true,
    silhouetteBase: base.key,
    isAnimal,
    canShoot,
    canParryWeapon: isAnimal ? false : (src.canParryWeapon !== undefined ? Boolean(src.canParryWeapon) : Boolean(base.canParryWeapon)),
    canUseShield: isAnimal ? false : (src.canUseShield !== undefined ? Boolean(src.canUseShield) : Boolean(base.canUseShield)),
    refHeightCm: nNum(src.refHeightCm, base.refHeightCm, 15, 600),
    defaultHeightCm: nNum(src.defaultHeightCm, nNum(src.refHeightCm, base.defaultHeightCm, 15, 600), 15, 600),
    defaultMassKg: nNum(src.defaultMassKg, base.defaultMassKg, 0.5, 8000),
    defaultSkill: nNum(src.defaultSkill, base.defaultSkill, 1, 10),
    defaultMarksmanship: nNum(src.defaultMarksmanship, base.defaultMarksmanship ?? 1, 1, 10),
    defaultArcherySkill: nNum(src.defaultArcherySkill, base.defaultArcherySkill ?? 1, 1, 10),
    defaultMeleeSkill: nNum(src.defaultMeleeSkill, base.defaultMeleeSkill, 1, 10),
    defaultThrowSkill: nNum(src.defaultThrowSkill, base.defaultThrowSkill ?? 1, 1, 10),
    defaultStrength: nNum(src.defaultStrength, base.defaultStrength, 0.5, 30),
    defaultAgility: nNum(src.defaultAgility, base.defaultAgility, 1, 15),
    defaultEndurance: nNum(src.defaultEndurance, base.defaultEndurance, 1, 15),
    moveSpeedsMs: {
      walk: nNum(src.moveSpeedsMs?.walk, base.moveSpeedsMs.walk, 0.2, 15),
      tactical: nNum(src.moveSpeedsMs?.tactical, base.moveSpeedsMs.tactical, 0.3, 25),
      sprint: nNum(src.moveSpeedsMs?.sprint, base.moveSpeedsMs.sprint, 0.5, 40)
    },
    postureSpeedMult: mergePostureNum(src.postureSpeedMult, base.postureSpeedMult, 0.05, 1.5),
    defaultMeleeWeaponId: String(src.defaultMeleeWeaponId || base.defaultMeleeWeaponId || 'mwpn_unarmed'),
    postures,
    stances: isAnimal ? ['auto'] : (Array.isArray(src.stances) && src.stances.length ? src.stances.slice() : base.stances.slice()),
    groundYByPosture: mergePostureNum(src.groundYByPosture, base.groundYByPosture, -300, 100),
    maxHeightByPosture: mergePostureNum(src.maxHeightByPosture, base.maxHeightByPosture, 10, 650),
    midHeightByPosture: mergePostureNum(src.midHeightByPosture, base.midHeightByPosture, 5, 450),
    defaultAimYByPosture: mergePostureNum(src.defaultAimYByPosture, base.defaultAimYByPosture, -150, 150),
    boxWidthByPosture: mergePostureNum(src.boxWidthByPosture, base.boxWidthByPosture, 15, 400),
    tokenSpec: {
      widthM: nNum(src.tokenSpec?.widthM, base.tokenSpec.widthM, 0.15, 8.0),
      lengthM: nNum(src.tokenSpec?.lengthM, base.tokenSpec.lengthM, 0.15, 12.0),
      headR: nNum(src.tokenSpec?.headR, base.tokenSpec.headR, 0.05, 2.5),
      headOffsetM: nNum(src.tokenSpec?.headOffsetM, base.tokenSpec.headOffsetM, -2.0, 5.0),
      earShape: ['human', 'pointed', 'round', 'none', 'antler'].includes(src.tokenSpec?.earShape) ? src.tokenSpec.earShape : base.tokenSpec.earShape,
      color: typeof src.tokenSpec?.color === 'string' && src.tokenSpec.color.trim() ? src.tokenSpec.color.trim() : base.tokenSpec.color
    },
    traits: normalizePhysiologyTraits(src.traits, base.traits || DEFAULT_PHYSIOLOGY_TRAITS)
  };
}

export function syncCustomSpeciesCatalog(list = []) {
  const next = {};
  (Array.isArray(list) ? list : []).forEach((item, idx) => {
    const norm = normalizeSpeciesDef(item, idx);
    if (norm.key && !SPECIES_CATALOG[norm.key]) {
      next[norm.key] = norm;
    }
  });
  customSpeciesMap = next;
  return customSpeciesMap;
}

export function getAllSpeciesCatalog() {
  return Object.assign({}, SPECIES_CATALOG, customSpeciesMap);
}

export function getCustomSpeciesFallbackMap() {
  const out = {};
  Object.values(customSpeciesMap).forEach((sp) => {
    out[sp.key] = sp.silhouetteBase || (sp.isAnimal ? 'canine' : 'human');
  });
  return out;
}

export function normalizeSpeciesKey(species) {
  const k = typeof species === 'string' ? species.toLowerCase().trim() : 'human';
  const all = getAllSpeciesCatalog();
  return all[k] ? k : 'human';
}

export function getSpeciesSpec(speciesOrCombatant) {
  const key = typeof speciesOrCombatant === 'object' && speciesOrCombatant !== null
    ? speciesOrCombatant.species
    : speciesOrCombatant;
  const all = getAllSpeciesCatalog();
  return all[normalizeSpeciesKey(key)] || SPECIES_CATALOG.human;
}

/**
 * Merge base/custom species physiology traits with per-combatant trait overrides.
 */
export function resolveCombatantPhysiologyTraits(combatant) {
  const sp = getSpeciesSpec(combatant);
  const spTraits = normalizePhysiologyTraits(sp?.traits, DEFAULT_PHYSIOLOGY_TRAITS);
  if (!combatant || typeof combatant !== 'object' || !combatant.traits || typeof combatant.traits !== 'object') {
    return spTraits;
  }
  return normalizePhysiologyTraits(combatant.traits, spTraits);
}

export function normalizePostureForSpecies(speciesOrCombatant, posture) {
  const spec = getSpeciesSpec(speciesOrCombatant);
  const raw = typeof posture === 'string' ? posture : 'Standing';
  if (spec.postures.includes(raw)) return raw;
  if (raw === 'Crouched' && !spec.postures.includes('Crouched')) return 'Standing';
  if (raw === 'Reared' && !spec.postures.includes('Reared')) return 'Standing';
  return spec.postures[0] || 'Standing';
}

export function getCombatantScale(combatant) {
  const spec = getSpeciesSpec(combatant);
  const hCm = combatant && Number.isFinite(combatant.heightCm) ? combatant.heightCm : spec.refHeightCm;
  return Math.max(0.2, hCm / spec.refHeightCm);
}

export function getCombatantGroundYCm(combatant, postureOverride = null) {
  const spec = getSpeciesSpec(combatant);
  const posture = normalizePostureForSpecies(spec.key, postureOverride || combatant?.posture);
  const scale = getCombatantScale(combatant);
  return (spec.groundYByPosture[posture] ?? spec.groundYByPosture.Standing) * scale;
}

export function getCombatantDefaultAimYCm(combatant, postureOverride = null) {
  const spec = getSpeciesSpec(combatant);
  const posture = normalizePostureForSpecies(spec.key, postureOverride || combatant?.posture);
  const scale = getCombatantScale(combatant);
  return Math.round((spec.defaultAimYByPosture[posture] ?? 0) * scale * 10) / 10;
}

export function getCombatantPostureBoundsFromSpecies(combatant) {
  const spec = getSpeciesSpec(combatant);
  const posture = normalizePostureForSpecies(spec.key, combatant?.posture);
  const scale = getCombatantScale(combatant);
  const gY = (spec.groundYByPosture[posture] ?? -105) * scale;
  const maxH = ((spec.maxHeightByPosture[posture] ?? 182) * 0.01) * scale;
  const midH = ((spec.midHeightByPosture[posture] ?? 100) * 0.01) * scale;
  const boxWidthCm = (spec.boxWidthByPosture[posture] ?? 82) * scale;
  return {
    species: spec.key,
    posture,
    scale,
    groundYCm: gY,
    minHeightM: 0.05,
    maxHeightM: maxH,
    midHeightM: midH,
    boxWidthCm
  };
}

export function isAnimalCombatant(combatant) {
  return getSpeciesSpec(combatant).isAnimal;
}

export function canCombatantShoot(combatant) {
  const spec = getSpeciesSpec(combatant);
  if (!spec.canShoot) return false;
  return combatant?.canShoot !== false;
}

/**
 * Resolve which SVG folder + pose slug corresponds to a combatant under the current mode and gear.
 */
export function resolveSilhouetteKey({
  combatant = null,
  species = null,
  posture = null,
  stance = null,
  simMode = 'full',
  meleeWeapons = null,
  meleeWeapon = null,
  shield = null
} = {}) {
  const spKey = normalizeSpeciesKey(species || combatant?.species || 'human');
  const spec = getSpeciesSpec(spKey);
  let normPosture = normalizePostureForSpecies(spKey, posture || combatant?.posture || 'Standing');
  const limbStats = combatant ? getLostLimbStats(combatant) : { lostArms: [], lostLegs: [] };

  if (spec.isAnimal) {
    if (limbStats.lostLegs.length >= 2 || combatant?.medical?.legsDisabled || combatant?.medical?.paralyzed) {
      normPosture = 'Prone';
    } else if (limbStats.lostLegs.length >= 1 && normPosture === 'Reared') {
      normPosture = 'Standing';
    }
    const poseSlug = normPosture.toLowerCase(); // standing | prone | reared
    return {
      species: spKey,
      posture: normPosture,
      poseSlug,
      stanceKey: 'animal',
      stanceLabel: spec.shortLabel + ' • ' + normPosture,
      pathPrefix: spKey + '/' + poseSlug
    };
  }

  if (limbStats.lostLegs.length >= 1 || combatant?.medical?.legsDisabled || combatant?.medical?.paralyzed) {
    normPosture = 'Prone';
  }

  // Human combatant: decide shooter vs melee stance
  const rawStance = stance || combatant?.stance || 'auto';
  const resolvedWeapon = meleeWeapon || (Array.isArray(meleeWeapons) && combatant?.meleeWeaponId
    ? meleeWeapons.find((w) => w.id === combatant.meleeWeaponId)
    : null);
  const shieldId = shield?.id || combatant?.shieldId || 'shd_none';
  const hasTwoArms = limbStats.lostArms.length === 0;
  const hasShield = Boolean(hasTwoArms && shieldId && shieldId !== 'shd_none' && resolvedWeapon?.grip !== '2h');

  let effectiveStance = rawStance;
  if (effectiveStance === 'auto' || !HUMAN_STANCE_PRESETS[effectiveStance]) {
    if (simMode === 'melee' || combatant?.canShoot === false) {
      effectiveStance = hasShield ? 'melee_shield' : (hasTwoArms && resolvedWeapon?.grip === '2h' ? 'melee_2h' : 'melee_1h');
    } else {
      effectiveStance = 'shooter';
    }
  }
  if (!hasTwoArms && (effectiveStance === 'melee_2h' || effectiveStance === 'melee_shield')) {
    effectiveStance = 'melee_1h';
  }

  let poseSlug = normPosture.toLowerCase();
  let stanceLabel = normPosture;
  if (effectiveStance !== 'shooter') {
    if (normPosture === 'Prone') {
      poseSlug = 'prone';
      stanceLabel = 'Prone';
    } else if (normPosture === 'Crouched') {
      poseSlug = 'crouched-melee';
      stanceLabel = 'Crouched Melee';
    } else {
      poseSlug = effectiveStance === 'melee_shield'
        ? 'melee-shield'
        : effectiveStance === 'melee_2h'
          ? 'melee-2h'
          : 'melee-1h';
      stanceLabel = effectiveStance === 'melee_shield'
        ? 'Melee (Shield)'
        : effectiveStance === 'melee_2h'
          ? 'Melee (2H)'
          : 'Melee (1H)';
    }
  }

  return {
    species: spKey,
    posture: normPosture,
    poseSlug,
    stanceKey: effectiveStance,
    stanceLabel,
    pathPrefix: spKey + '/' + poseSlug
  };
}
