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

export const HUMAN_STANCE_PRESETS = {
  auto: { key: 'auto', label: 'Auto (Match Active Mode / Gear)' },
  shooter: { key: 'shooter', label: 'Shooter Ready (Rifle / Firearm)' },
  melee_1h: { key: 'melee_1h', label: 'Melee Guard (1H / Unarmed)' },
  melee_2h: { key: 'melee_2h', label: 'Melee Guard (2H / Longsword)' },
  melee_shield: { key: 'melee_shield', label: 'Melee Guard (Shield + 1H)' }
};

export function normalizeSpeciesKey(species) {
  const k = typeof species === 'string' ? species.toLowerCase().trim() : 'human';
  return SPECIES_CATALOG[k] ? k : 'human';
}

export function getSpeciesSpec(speciesOrCombatant) {
  const key = typeof speciesOrCombatant === 'object' && speciesOrCombatant !== null
    ? speciesOrCombatant.species
    : speciesOrCombatant;
  return SPECIES_CATALOG[normalizeSpeciesKey(key)];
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
  const spec = SPECIES_CATALOG[spKey];
  const normPosture = normalizePostureForSpecies(spKey, posture || combatant?.posture || 'Standing');

  if (spec.isAnimal) {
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

  // Human combatant: decide shooter vs melee stance
  const rawStance = stance || combatant?.stance || 'auto';
  const resolvedWeapon = meleeWeapon || (Array.isArray(meleeWeapons) && combatant?.meleeWeaponId
    ? meleeWeapons.find((w) => w.id === combatant.meleeWeaponId)
    : null);
  const shieldId = shield?.id || combatant?.shieldId || 'shd_none';
  const hasShield = Boolean(shieldId && shieldId !== 'shd_none' && resolvedWeapon?.grip !== '2h');

  let effectiveStance = rawStance;
  if (effectiveStance === 'auto' || !HUMAN_STANCE_PRESETS[effectiveStance]) {
    if (simMode === 'melee' || combatant?.canShoot === false) {
      effectiveStance = hasShield ? 'melee_shield' : (resolvedWeapon?.grip === '2h' ? 'melee_2h' : 'melee_1h');
    } else {
      effectiveStance = 'shooter';
    }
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
    species: 'human',
    posture: normPosture,
    poseSlug,
    stanceKey: effectiveStance,
    stanceLabel,
    pathPrefix: 'human/' + poseSlug
  };
}
