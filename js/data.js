const STORAGE_KEY = 'ballistica_ttrpg_db_v1';

export const DEFAULT_DATABASE = {
  schemaVersion: 2,
  clock: 0.0,
  shooterId: 'char_miller',
  targetId: 'char_rashid',
  sightMode: 'zeroed',
  targetAspect: 'front',
  showAnatomy: false,
  simMode: 'full',
  terminalOverrides: {
    coverMaterial: 'none',
    coverThicknessMm: 0,
    bodyArmor: 'character',
    helmet: 'character'
  },
  directShot: {
    placed: false,
    ammoId: 'ammo_m118lr',
    bulletType: 'OTM',
    massGrains: 175,
    diameterMm: 7.82,
    lengthMm: 31.5,
    impactVelocityMs: 750,
    angleOfFallDeg: 0,
    xCm: 0,
    yCm: 33
  },
  aimPoint: { preset: 'center_mass', xCm: 0, yCm: 33 },
  combatants: [
    {
      id: 'char_miller',
      name: 'Sgt. Miller',
      weaponId: 'wpn_m110',
      ammoId: 'ammo_m118lr',
      posture: 'Prone',
      heightCm: 180,
      massKg: 82,
      zeroRangeM: 50,
      skill: 8,
      bodyArmor: 'ceramic_iv',
      helmet: 'uhmwpe_fast',
      actionQueue: [
        { id: 'act_1', label: 'Aim', duration: 1.2, elapsed: 0.0 },
        { id: 'act_2', label: 'Fire Shot', duration: 0.2, elapsed: 0.0 },
        { id: 'act_3', label: 'Reload', duration: 2.5, elapsed: 0.0 }
      ]
    },
    {
      id: 'char_rashid',
      name: 'Insurgent Rashid',
      weaponId: 'wpn_ak74m',
      ammoId: 'ammo_7n6',
      posture: 'Standing',
      heightCm: 175,
      massKg: 74,
      zeroRangeM: 50,
      skill: 4,
      bodyArmor: 'none',
      helmet: 'none',
      actionQueue: [
        { id: 'act_4', label: 'Reload', duration: 0.8, elapsed: 0.0 },
        { id: 'act_5', label: 'Move to Cover', duration: 1.5, elapsed: 0.0 }
      ]
    },
    {
      id: 'char_davis',
      name: 'Cpl. Davis',
      weaponId: 'wpn_benelli_m4',
      ammoId: 'ammo_12ga_00buck',
      posture: 'Crouched',
      heightCm: 178,
      massKg: 80,
      zeroRangeM: 50,
      skill: 6,
      bodyArmor: 'kevlar_iiia',
      helmet: 'kevlar_ach',
      actionQueue: []
    }
  ],
  weapons: [
    {
      id: 'wpn_m110',
      name: 'M110 SASS',
      sightHeightMm: 48,
      barrelLengthMm: 508,
      barrelTwistInches: 11.25,
      twistDirection: 'right',
      accuracyMoa: 1.0,
      massKg: 4.5,
      cyclicRpm: 240,
      muzzleDevice: 'flash_hider',
      choke: 'none'
    },
    {
      id: 'wpn_ak74m',
      name: 'AK-74M',
      sightHeightMm: 52,
      barrelLengthMm: 415,
      barrelTwistInches: 7.87,
      twistDirection: 'right',
      accuracyMoa: 3.0,
      massKg: 3.4,
      cyclicRpm: 650,
      muzzleDevice: 'brake',
      choke: 'none'
    },
    {
      id: 'wpn_benelli_m4',
      name: 'Benelli M4 (12ga Smoothbore)',
      sightHeightMm: 22,
      barrelLengthMm: 470,
      barrelTwistInches: 0,
      twistDirection: 'right',
      accuracyMoa: 4.5,
      massKg: 3.8,
      cyclicRpm: 240,
      muzzleDevice: 'none',
      choke: 'improved_cylinder'
    }
  ],
  ammo: [
    {
      id: 'ammo_m118lr',
      name: '7.62x51mm M118LR (175gr)',
      massGrains: 175,
      diameterMm: 7.82,
      lengthMm: 31.5,
      ballisticCoefficient: 0.505,
      dragModel: 'G1',
      bulletType: 'OTM',
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 44.0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_m80',
      name: '7.62x51mm M80 Ball (147gr)',
      massGrains: 147,
      diameterMm: 7.82,
      lengthMm: 28.9,
      ballisticCoefficient: 0.393,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 46.0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_7n6',
      name: '5.45x39mm 7N6 (53gr)',
      massGrains: 53,
      diameterMm: 5.62,
      lengthMm: 25.4,
      ballisticCoefficient: 0.329,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 30.5,
      propellantMassGrains: 24.5,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_12ga_00buck',
      name: '12ga 00 Buckshot (9-Pellet)',
      massGrains: 53.8,
      diameterMm: 8.38,
      lengthMm: 8.38,
      ballisticCoefficient: 0.048,
      dragModel: 'SPHERE',
      bulletType: 'Pellet',
      caseCapacityGrH2O: 225.0,
      propellantMassGrains: 33.0,
      propellantClass: 'shotgun_flake',
      pelletCount: 9,
      boreDiameterMm: 18.53,
      wadMassGrains: 32.0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_12ga_4buck',
      name: '12ga #4 Buckshot (27-Pellet)',
      massGrains: 20.6,
      diameterMm: 6.10,
      lengthMm: 6.10,
      ballisticCoefficient: 0.035,
      dragModel: 'SPHERE',
      bulletType: 'Pellet',
      caseCapacityGrH2O: 225.0,
      propellantMassGrains: 32.0,
      propellantClass: 'shotgun_flake',
      pelletCount: 27,
      boreDiameterMm: 18.53,
      wadMassGrains: 30.0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_12ga_75bird',
      name: '12ga #7.5 Birdshot (350-Pellet)',
      massGrains: 1.40,
      diameterMm: 2.41,
      lengthMm: 2.41,
      ballisticCoefficient: 0.014,
      dragModel: 'SPHERE',
      bulletType: 'Pellet',
      caseCapacityGrH2O: 225.0,
      propellantMassGrains: 29.0,
      propellantClass: 'shotgun_flake',
      pelletCount: 350,
      boreDiameterMm: 18.53,
      wadMassGrains: 32.0,
      patternModifier: 1.1
    },
    {
      id: 'ammo_12ga_slug',
      name: '12ga 1oz Foster Slug (437.5gr)',
      massGrains: 437.5,
      diameterMm: 18.4,
      lengthMm: 19.5,
      ballisticCoefficient: 0.082,
      dragModel: 'G1',
      bulletType: 'Slug',
      caseCapacityGrH2O: 225.0,
      propellantMassGrains: 37.0,
      propellantClass: 'shotgun_flake',
      pelletCount: 1,
      boreDiameterMm: 18.53,
      wadMassGrains: 25.0,
      patternModifier: 1.0
    }
  ],
  environments: [
    {
      id: 'env_icao',
      name: 'ICAO Standard Sea Level',
      tempC: 15,
      pressureHpa: 1013.25,
      humidityPct: 0,
      windSpeedMs: 0,
      windDirDeg: 0,
      latitudeDeg: 45
    },
    {
      id: 'env_arid',
      name: 'Arid Highland (650m Crosswind)',
      tempC: 18,
      pressureHpa: 1013,
      humidityPct: 55,
      windSpeedMs: 4.2,
      windDirDeg: 270,
      latitudeDeg: 32
    },
    {
      id: 'env_alpine',
      name: 'Cold Alpine (2000m)',
      tempC: -5,
      pressureHpa: 795,
      humidityPct: 35,
      windSpeedMs: 6.5,
      windDirDeg: 45,
      latitudeDeg: 47
    }
  ]
};

function normalizeDatabase(parsed) {
  const merged = Object.assign(structuredClone(DEFAULT_DATABASE), parsed);
  if (!merged.aimPoint || typeof merged.aimPoint !== 'object') {
    merged.aimPoint = structuredClone(DEFAULT_DATABASE.aimPoint);
  } else {
    merged.aimPoint = {
      preset: merged.aimPoint.preset || 'center_mass',
      xCm: Number.isFinite(merged.aimPoint.xCm) ? merged.aimPoint.xCm : 0,
      yCm: Number.isFinite(merged.aimPoint.yCm) ? merged.aimPoint.yCm : 0
    };
  }
  if (!merged.targetAspect) {
    merged.targetAspect = DEFAULT_DATABASE.targetAspect;
  }
  merged.combatants = (merged.combatants || []).map((c) =>
    Object.assign({}, c, {
      skill: Number.isFinite(c.skill) ? c.skill : 5,
      zeroRangeM: Number.isFinite(c.zeroRangeM) ? c.zeroRangeM : 50,
      bodyArmor: c.bodyArmor || 'none',
      helmet: c.helmet || 'none'
    })
  );
  merged.weapons = (merged.weapons || []).map((w) =>
    Object.assign({}, w, {
      accuracyMoa: Number.isFinite(w.accuracyMoa) ? w.accuracyMoa : 2.0,
      barrelLengthMm: Number.isFinite(w.barrelLengthMm) ? w.barrelLengthMm : 508,
      massKg: Number.isFinite(w.massKg) ? w.massKg : 3.8,
      cyclicRpm: Number.isFinite(w.cyclicRpm) ? w.cyclicRpm : 600,
      muzzleDevice: w.muzzleDevice || 'none',
      choke: w.choke || 'none'
    })
  );
  merged.ammo = (merged.ammo || []).map((a) =>
    Object.assign({}, a, {
      bulletType: a.bulletType || 'FMJ',
      caseCapacityGrH2O: Number.isFinite(a.caseCapacityGrH2O) ? a.caseCapacityGrH2O : 54.0,
      propellantMassGrains: Number.isFinite(a.propellantMassGrains) ? a.propellantMassGrains : 44.0,
      propellantClass: a.propellantClass || 'medium_rifle',
      pelletCount: Number.isFinite(a.pelletCount) ? Math.max(1, Math.round(a.pelletCount)) : 1,
      boreDiameterMm: Number.isFinite(a.boreDiameterMm) ? Math.max(0, a.boreDiameterMm) : 0,
      wadMassGrains: Number.isFinite(a.wadMassGrains) ? Math.max(0, a.wadMassGrains) : 0,
      patternModifier: Number.isFinite(a.patternModifier) ? Math.max(0.1, a.patternModifier) : 1.0
    })
  );
  merged.showAnatomy = Boolean(merged.showAnatomy);
  merged.simMode = merged.simMode === 'direct' ? 'direct' : 'full';
  const defDirect = DEFAULT_DATABASE.directShot;
  const ds = merged.directShot && typeof merged.directShot === 'object' ? merged.directShot : {};
  merged.directShot = {
    placed: Boolean(ds.placed),
    ammoId: ds.ammoId !== undefined ? ds.ammoId : defDirect.ammoId,
    bulletType: ds.bulletType || defDirect.bulletType,
    massGrains: Number.isFinite(ds.massGrains) ? ds.massGrains : defDirect.massGrains,
    diameterMm: Number.isFinite(ds.diameterMm) ? ds.diameterMm : defDirect.diameterMm,
    lengthMm: Number.isFinite(ds.lengthMm) ? ds.lengthMm : defDirect.lengthMm,
    impactVelocityMs: Number.isFinite(ds.impactVelocityMs) ? ds.impactVelocityMs : defDirect.impactVelocityMs,
    angleOfFallDeg: Number.isFinite(ds.angleOfFallDeg) ? ds.angleOfFallDeg : defDirect.angleOfFallDeg,
    xCm: Number.isFinite(ds.xCm) ? ds.xCm : defDirect.xCm,
    yCm: Number.isFinite(ds.yCm) ? ds.yCm : defDirect.yCm
  };
  const defOv = DEFAULT_DATABASE.terminalOverrides;
  const ov = merged.terminalOverrides && typeof merged.terminalOverrides === 'object' ? merged.terminalOverrides : {};
  merged.terminalOverrides = {
    coverMaterial: ov.coverMaterial || defOv.coverMaterial,
    coverThicknessMm: Number.isFinite(ov.coverThicknessMm) ? ov.coverThicknessMm : defOv.coverThicknessMm,
    bodyArmor: ov.bodyArmor || defOv.bodyArmor,
    helmet: ov.helmet || defOv.helmet
  };
  const prevVersion = Number(parsed && parsed.schemaVersion) || 1;
  if (prevVersion < 2) {
    const existingWeaponIds = new Set(merged.weapons.map((w) => w.id));
    DEFAULT_DATABASE.weapons.forEach((w) => {
      if (!existingWeaponIds.has(w.id)) merged.weapons.push(structuredClone(w));
    });
    const existingAmmoIds = new Set(merged.ammo.map((a) => a.id));
    DEFAULT_DATABASE.ammo.forEach((a) => {
      if (!existingAmmoIds.has(a.id)) merged.ammo.push(structuredClone(a));
    });
    const davis = merged.combatants.find((c) => c.id === 'char_davis');
    if (davis && davis.weaponId === 'wpn_m110' && davis.ammoId === 'ammo_m80') {
      davis.weaponId = 'wpn_benelli_m4';
      davis.ammoId = 'ammo_12ga_00buck';
    }
  }
  merged.schemaVersion = DEFAULT_DATABASE.schemaVersion;
  return merged;
}

export function loadDatabase() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_DATABASE);
    const parsed = JSON.parse(raw);
    return normalizeDatabase(parsed);
  } catch (err) {
    console.warn('Failed to parse localStorage database, loading defaults:', err);
    return structuredClone(DEFAULT_DATABASE);
  }
}

export function saveDatabase(db) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (err) {
    console.error('Failed to save database to localStorage:', err);
  }
}

export function resetDatabase() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn('Failed to clear localStorage database:', err);
  }
  return structuredClone(DEFAULT_DATABASE);
}

export function exportDatabaseToJson(db) {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ballistica-ttrpg-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
}

export function importDatabaseFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed.combatants || !parsed.weapons || !parsed.ammo) {
          throw new Error('Invalid Ballistica JSON schema.');
        }
        resolve(normalizeDatabase(parsed));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
