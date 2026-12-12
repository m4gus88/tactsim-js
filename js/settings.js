/**
 * Global Realism, Genre Profile, Medical Era & Difficulty Settings (pure zero-DOM module).
 * Every multiplier defaults to 1.00 (realistic simulation baseline) and Genre defaults to `modern_realistic`.
 */

export const DEFAULT_ENABLED_FEATURES = Object.freeze({
  vehicles: true,
  modernTechSolvers: true,
  explosiveOrdnance: true,
  woundInfection: true,
  scifiRules: false,
  horrorRules: false,
  fantasyRules: false
});

export const MEDICAL_ERA_SPECS = Object.freeze({
  medieval: {
    key: 'medieval',
    rank: 0,
    label: 'Ancient / Medieval (Herbal & Barber-Surgeon)',
    aidStationLabel: 'Apothecary / Surgeon Tent',
    hospitalLabel: 'Barber-Surgeon / Abbey',
    careGapScale: 0.42,
    hospitalCeilingPct: 72,
    aidCeilingPct: 60,
    sepsisRiskMult: 1.0,
    sepsisCureEfficiency: 0.35
  },
  era_19th: {
    key: 'era_19th',
    rank: 1,
    label: '19th Century (Field Amputation & Ether)',
    aidStationLabel: 'Field Dressing Station',
    hospitalLabel: '19th-C Field Hospital',
    careGapScale: 0.60,
    hospitalCeilingPct: 82,
    aidCeilingPct: 70,
    sepsisRiskMult: 0.72,
    sepsisCureEfficiency: 0.50
  },
  ww2_1920s: {
    key: 'ww2_1920s',
    rank: 2,
    label: '1920s–WW2 (Plasma, Sulfa & Early Penicillin)',
    aidStationLabel: 'Regimental Aid Station',
    hospitalLabel: '1920s–WW2 Surgical Hospital',
    careGapScale: 0.82,
    hospitalCeilingPct: 92,
    aidCeilingPct: 84,
    sepsisRiskMult: 0.36,
    sepsisCureEfficiency: 0.78
  },
  modern: {
    key: 'modern',
    rank: 3,
    label: 'Modern Trauma & TCCC (Default)',
    aidStationLabel: 'Aid Station',
    hospitalLabel: 'Hospital / Surgery',
    careGapScale: 1.0,
    hospitalCeilingPct: 99,
    aidCeilingPct: 99,
    sepsisRiskMult: 0.12,
    sepsisCureEfficiency: 0.94
  },
  scifi: {
    key: 'scifi',
    rank: 4,
    label: 'Sci-Fi / Biotech (Biogel, Nanites & AutoDoc)',
    aidStationLabel: 'Field Med-Bay',
    hospitalLabel: 'AutoDoc / Bio-Tank',
    careGapScale: 1.25,
    hospitalCeilingPct: 99,
    aidCeilingPct: 99,
    sepsisRiskMult: 0.03,
    sepsisCureEfficiency: 0.99
  }
});

export const FEATURE_TOGGLE_META = [
  { key: 'vehicles', label: 'Vehicles & Chase Screen', hint: 'Show the top-bar Vehicles mode and Hotwiring solver.' },
  { key: 'modernTechSolvers', label: 'Modern Radio / EW & Drone Links', hint: 'Show Comms / EW & drone jamming solver.' },
  { key: 'explosiveOrdnance', label: 'Explosives, Grenades & EOD', hint: 'Show Explosive / Grenade workbench mode & EOD solver.' },
  { key: 'woundInfection', label: 'Delayed Wound Infection / Sepsis', hint: 'Unwashed/untreated wounds risk developing fever & sepsis across multi-hour Survival ticks (strongest pre-antibiotics).' },
  { key: 'scifiRules', label: 'Sci-Fi / Biotech & Low-G Mode', hint: 'Enable Sci-Fi Biogel / Stasis medical care, variable gravity presets & vacuum/EVA indicators.' },
  { key: 'horrorRules', label: 'Horror / Sanity & Cosmic Dread', hint: 'Show Sanity / Composure meters, Horror Shock rolls & Acute Panic / Catatonia.' },
  { key: 'fantasyRules', label: 'Fantasy / Supernatural Mode', hint: 'Enable Fantasy genre cues & future Creature/Magic hooks.' }
];

export const GENRE_PROFILES = Object.freeze({
  modern_realistic: {
    key: 'modern_realistic',
    label: 'Modern Realistic (Default)',
    summary: 'Full modern ballistics, vehicles, TCCC trauma care, electronics, and realistic 1.00× simulation.',
    medicalEra: 'modern',
    recommendedPack: 'data/modern-default.json',
    recommendedPackLabel: 'Modern Default Pack',
    enabledFeatures: {
      vehicles: true,
      modernTechSolvers: true,
      explosiveOrdnance: true,
      woundInfection: true,
      scifiRules: false,
      horrorRules: false,
      fantasyRules: false
    }
  },
  modern_survival: {
    key: 'modern_survival',
    label: 'Modern Realistic Survival',
    summary: 'Modern realism focused on wilderness endurance, delayed wound infection, shelter, and resource scarcity.',
    medicalEra: 'modern',
    recommendedPack: 'data/modern-default.json',
    recommendedPackLabel: 'Modern Default Pack',
    enabledFeatures: {
      vehicles: true,
      modernTechSolvers: true,
      explosiveOrdnance: true,
      woundInfection: true,
      scifiRules: false,
      horrorRules: false,
      fantasyRules: false
    }
  },
  ww2: {
    key: 'ww2',
    label: 'World War II Tactical',
    summary: '1940s vehicles, field radios & ordnance with WW2 plasma/sulfa medical ceiling and pre-modern sepsis risk.',
    medicalEra: 'ww2_1920s',
    recommendedPack: 'data/ww2.json',
    recommendedPackLabel: 'WW2 Equipment Pack',
    enabledFeatures: {
      vehicles: true,
      modernTechSolvers: true,
      explosiveOrdnance: true,
      woundInfection: true,
      scifiRules: false,
      horrorRules: false,
      fantasyRules: false
    }
  },
  noir_pulp: {
    key: 'noir_pulp',
    label: '1920s Noir / Pulp Action',
    summary: 'Interwar vehicles, hotwiring, forensics & social intrigue without modern EW/drones; 1920s surgical care.',
    medicalEra: 'ww2_1920s',
    recommendedPack: 'data/1920s-noir.json',
    recommendedPackLabel: '1920s Noir & Horror Pack',
    enabledFeatures: {
      vehicles: true,
      modernTechSolvers: false,
      explosiveOrdnance: true,
      woundInfection: true,
      scifiRules: false,
      horrorRules: false,
      fantasyRules: false
    }
  },
  lovecraft: {
    key: 'lovecraft',
    label: '1920s Lovecraftian Horror',
    summary: '1920s Noir realism + pre-modern trauma limits, Sanity / Composure & Acute Terror cues.',
    medicalEra: 'ww2_1920s',
    recommendedPack: 'data/1920s-noir.json',
    recommendedPackLabel: '1920s Noir & Horror Pack',
    enabledFeatures: {
      vehicles: true,
      modernTechSolvers: false,
      explosiveOrdnance: true,
      woundInfection: true,
      scifiRules: false,
      horrorRules: true,
      fantasyRules: false
    }
  },
  medieval: {
    key: 'medieval',
    label: 'Historical Medieval',
    summary: 'Hides vehicles, EW/hotwiring & explosives; switches medicine to Barber-Surgeon/Apothecary & high sepsis risk.',
    medicalEra: 'medieval',
    recommendedPack: 'data/historical-medieval.json',
    recommendedPackLabel: 'Historical Medieval Pack',
    enabledFeatures: {
      vehicles: false,
      modernTechSolvers: false,
      explosiveOrdnance: false,
      woundInfection: true,
      scifiRules: false,
      horrorRules: false,
      fantasyRules: false
    }
  },
  fantasy: {
    key: 'fantasy',
    label: 'Fantasy / Low-Magic',
    summary: 'Streamlined pre-modern UI with Medieval trauma/apothecary ceilings, Magic & Alchemy, and Fantasy pack.',
    medicalEra: 'medieval',
    recommendedPack: 'data/fantasy.json',
    recommendedPackLabel: 'Fantasy & Arcana Pack',
    enabledFeatures: {
      vehicles: false,
      modernTechSolvers: false,
      explosiveOrdnance: false,
      woundInfection: true,
      scifiRules: false,
      horrorRules: false,
      fantasyRules: true
    }
  },
  scifi: {
    key: 'scifi',
    label: 'Sci-Fi / Cyberpunk / Space',
    summary: 'Full tactical suite + Sci-Fi Biotech care (Biogel/Stasis/AutoDoc), variable gravity & EVA vacuum rules.',
    medicalEra: 'scifi',
    recommendedPack: 'data/sci-fi.json',
    recommendedPackLabel: 'Sci-Fi & Orbital Pack',
    enabledFeatures: {
      vehicles: true,
      modernTechSolvers: true,
      explosiveOrdnance: true,
      woundInfection: true,
      scifiRules: true,
      horrorRules: false,
      fantasyRules: false
    }
  }
});

export const DEFAULT_GAME_SETTINGS = Object.freeze({
  genreProfile: 'modern_realistic',
  medicalEra: 'modern',
  enabledFeatures: Object.assign({}, DEFAULT_ENABLED_FEATURES),
  skillEffectiveness: 1.0,
  aimDispersionScale: 1.0,
  actionPaceScale: 1.0,
  woundDeadliness: 1.0,
  bleedRateScale: 1.0,
  woundEffectsScale: 1.0,
  knockdownScale: 1.0,
  medicalCareScale: 1.0,
  hazardSeverityScale: 1.0
});

export const GAME_SETTINGS_META = [
  {
    key: 'skillEffectiveness',
    group: 'skills',
    label: 'Skill Effectiveness',
    min: 0.4,
    max: 2.0,
    step: 0.05,
    unit: '×',
    hint: 'Scales effective combat, marksmanship, melee, driving & skill levels (< 1.0 makes checks harder, > 1.0 sharpens skilled performance).'
  },
  {
    key: 'aimDispersionScale',
    group: 'skills',
    label: 'Firearm / Bow Dispersion & Sway',
    min: 0.4,
    max: 2.0,
    step: 0.05,
    unit: '×',
    hint: 'Scales breathing sway, trigger handling, movement dispersion & recoil climb (< 1.0 tighter groups, > 1.0 wider spread).'
  },
  {
    key: 'actionPaceScale',
    group: 'skills',
    label: 'Action & Reaction Speed',
    min: 0.5,
    max: 2.0,
    step: 0.05,
    unit: '×',
    hint: 'Scales combat action speed, dope calculation & OODA decision pace (> 1.0 faster heroic actions, < 1.0 slower tactical pace).'
  },
  {
    key: 'woundDeadliness',
    group: 'deadliness',
    label: 'Wound Deadliness & Mortality',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales organ/tissue mortality odds, critical survival windows & fatal blood-loss thresholds (< 1.0 more forgiving, > 1.0 deadlier).'
  },
  {
    key: 'bleedRateScale',
    group: 'deadliness',
    label: 'Bleeding & Exsanguination Rate',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales external, packable, internal arterial & burn plasma loss rates (mL/sec).'
  },
  {
    key: 'woundEffectsScale',
    group: 'effects',
    label: 'Pain, Shock, Stun & Penalties',
    min: 0.0,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales acute stun/incapacitation chances, pain/concussion accumulation, and ongoing stat/aim penalties (0.00 disables wound penalties).'
  },
  {
    key: 'knockdownScale',
    group: 'effects',
    label: 'Knockdown Chance',
    min: 0.0,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales physical knockdown probability from ballistic impulse, armor slam, and melee strikes.'
  },
  {
    key: 'medicalCareScale',
    group: 'care',
    label: 'First Aid & Trauma Care Effectiveness',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales IV resuscitation, clot stabilization, pain/concussion recovery & survival care benefits.'
  },
  {
    key: 'hazardSeverityScale',
    group: 'care',
    label: 'Burns, Hazards & Thermal Stress',
    min: 0.25,
    max: 2.5,
    step: 0.05,
    unit: '×',
    hint: 'Scales thermal burns, chemical/electric/radiation hazard load & environmental temperature stress.'
  }
];

export const GAME_SETTING_PRESETS = {
  realistic: {
    label: 'Realistic Baseline (Default)',
    summary: 'Pure physics & physiological simulation (all sliders at 1.00×).',
    values: {
      skillEffectiveness: 1.0,
      aimDispersionScale: 1.0,
      actionPaceScale: 1.0,
      woundDeadliness: 1.0,
      bleedRateScale: 1.0,
      woundEffectsScale: 1.0,
      knockdownScale: 1.0,
      medicalCareScale: 1.0,
      hazardSeverityScale: 1.0
    }
  },
  cinematic: {
    label: 'Cinematic Action (Forgiving)',
    summary: 'Sharper aim, faster actions, lower mortality & slower bleedout.',
    values: {
      skillEffectiveness: 1.25,
      aimDispersionScale: 0.75,
      actionPaceScale: 1.20,
      woundDeadliness: 0.55,
      bleedRateScale: 0.55,
      woundEffectsScale: 0.65,
      knockdownScale: 0.70,
      medicalCareScale: 1.40,
      hazardSeverityScale: 0.75
    }
  },
  heroic: {
    label: 'Heroic Pulp (Low Lethality)',
    summary: 'High skill competence, minimal wound penalties, forgiving survival.',
    values: {
      skillEffectiveness: 1.35,
      aimDispersionScale: 0.65,
      actionPaceScale: 1.25,
      woundDeadliness: 0.35,
      bleedRateScale: 0.40,
      woundEffectsScale: 0.40,
      knockdownScale: 0.50,
      medicalCareScale: 1.65,
      hazardSeverityScale: 0.50
    }
  },
  hardcore: {
    label: 'Gritty / Hardcore (Brutal)',
    summary: 'Harsher sway, punishing shock/bleeding, and unforgiving trauma mortality.',
    values: {
      skillEffectiveness: 0.90,
      aimDispersionScale: 1.25,
      actionPaceScale: 0.90,
      woundDeadliness: 1.45,
      bleedRateScale: 1.50,
      woundEffectsScale: 1.40,
      knockdownScale: 1.35,
      medicalCareScale: 0.80,
      hazardSeverityScale: 1.35
    }
  }
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function normalizeEnabledFeatures(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  Object.keys(DEFAULT_ENABLED_FEATURES).forEach((k) => {
    out[k] = src[k] === undefined ? DEFAULT_ENABLED_FEATURES[k] : Boolean(src[k]);
  });
  return out;
}

export function normalizeGameSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {
    genreProfile: GENRE_PROFILES[src.genreProfile] ? src.genreProfile : (src.genreProfile === 'custom' ? 'custom' : DEFAULT_GAME_SETTINGS.genreProfile),
    medicalEra: MEDICAL_ERA_SPECS[src.medicalEra] ? src.medicalEra : DEFAULT_GAME_SETTINGS.medicalEra,
    enabledFeatures: normalizeEnabledFeatures(src.enabledFeatures)
  };
  GAME_SETTINGS_META.forEach((m) => {
    const num = Number(src[m.key]);
    const val = Number.isFinite(num) ? clamp(num, m.min, m.max) : DEFAULT_GAME_SETTINGS[m.key];
    out[m.key] = Math.round(val * 100) / 100;
  });
  return out;
}

let activeGameSettings = normalizeGameSettings(DEFAULT_GAME_SETTINGS);

export function syncGameSettings(raw) {
  activeGameSettings = normalizeGameSettings(raw);
  return activeGameSettings;
}

export function getGameSettings() {
  return activeGameSettings;
}

export function getMedicalEraSpec(settings = activeGameSettings) {
  const key = settings?.medicalEra;
  return MEDICAL_ERA_SPECS[key] || MEDICAL_ERA_SPECS.modern;
}

export function isTreatmentAvailableInEra(treatmentSpec, medicalEra = activeGameSettings?.medicalEra) {
  if (!treatmentSpec) return true;
  const eraSpec = MEDICAL_ERA_SPECS[medicalEra] || MEDICAL_ERA_SPECS.modern;
  const minSpec = MEDICAL_ERA_SPECS[treatmentSpec.minEra || 'medieval'] || MEDICAL_ERA_SPECS.medieval;
  const maxSpec = treatmentSpec.maxEra ? (MEDICAL_ERA_SPECS[treatmentSpec.maxEra] || MEDICAL_ERA_SPECS.scifi) : null;
  if (eraSpec.rank < minSpec.rank) return false;
  if (maxSpec && eraSpec.rank > maxSpec.rank) return false;
  return true;
}

export function areGameSettingsDefault(settings = activeGameSettings) {
  const s = settings || DEFAULT_GAME_SETTINGS;
  const slidersDefault = GAME_SETTINGS_META.every(
    (m) => Math.abs((Number(s[m.key]) ?? 1) - DEFAULT_GAME_SETTINGS[m.key]) < 0.005
  );
  const featDefault = Object.keys(DEFAULT_ENABLED_FEATURES).every(
    (k) => Boolean(s.enabledFeatures?.[k] ?? DEFAULT_ENABLED_FEATURES[k]) === DEFAULT_ENABLED_FEATURES[k]
  );
  return slidersDefault && featDefault && (s.genreProfile || 'modern_realistic') === 'modern_realistic' && (s.medicalEra || 'modern') === 'modern';
}

/** Scale a 1-10 skill rating cleanly by `skillEffectiveness` (identity at 1.00). */
export function scaleSkillValue(rawSkill, settings = activeGameSettings) {
  const base = clamp(Number.isFinite(rawSkill) ? rawSkill : 5, 1, 10);
  const mult = Number.isFinite(settings?.skillEffectiveness) ? settings.skillEffectiveness : 1.0;
  if (Math.abs(mult - 1.0) < 0.001) return base;
  return Math.round(clamp(base * mult, 1, 10) * 10) / 10;
}

/** Proportional-hazard survival probability scaling (`p^mult`, exact identity at 1.00). */
export function scaleSurvivalProb(prob01, mult = 1.0) {
  const p = clamp(Number.isFinite(prob01) ? prob01 : 0.99, 0.005, 0.999);
  const m = Number.isFinite(mult) ? Math.max(0.05, mult) : 1.0;
  if (Math.abs(m - 1.0) < 0.001) return p;
  return clamp(Math.pow(p, m), 0.005, 0.999);
}

/** Complement-hazard event probability scaling (`1 - (1 - p)^mult`, exact 0 at 0, exact p at 1.00). */
export function scaleEventProb(prob01, mult = 1.0) {
  const p = clamp(Number.isFinite(prob01) ? prob01 : 0, 0, 0.995);
  const m = Number.isFinite(mult) ? Math.max(0, mult) : 1.0;
  if (m <= 0.0001) return 0;
  if (Math.abs(m - 1.0) < 0.001) return p;
  return clamp(1 - Math.pow(1 - p, m), 0, 0.995);
}

/**
 * Apply Medical Era Ceiling to [Aid Station, Hospital] survival probabilities relative to Untreated.
 * Exact identity when `medicalEra === 'modern'`.
 */
export function applyMedicalEraSurvivalCap(sUntreated01, sTier01, tier = 'hospital', settings = activeGameSettings) {
  const era = getMedicalEraSpec(settings);
  if (era.key === 'modern') return clamp(sTier01, 0.005, 0.999);
  const base = clamp(sUntreated01, 0.005, 0.999);
  const target = clamp(sTier01, base, 0.999);
  const ceiling = (tier === 'aid' ? era.aidCeilingPct : era.hospitalCeilingPct) / 100;
  const scaled = era.careGapScale >= 1.0
    ? Math.min(ceiling, target + (0.99 - target) * (era.careGapScale - 1.0) * 0.55)
    : Math.min(ceiling, base + (target - base) * era.careGapScale);
  return clamp(scaled, base, 0.999);
}
