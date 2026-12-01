import { normalizeMedicalState } from './medical.js';

const STORAGE_KEY = 'ballistica_ttrpg_db_v1';

export const DEFAULT_DATABASE = {
  schemaVersion: 9,
  clock: 0.0,
  shooterId: 'char_miller',
  targetId: 'char_rashid',
  sightMode: 'zeroed',
  targetAspect: 'front',
  showAnatomy: false,
  simMode: 'full',
  uiPanels: {
    tracker: true,
    ballistics: true
  },
  map: {
    viewCenterX: 0,
    viewCenterY: 0,
    viewWidthM: 32,
    syncGeometry: true,
    selectedCombatantId: 'char_miller',
    selectedObstacleId: null,
    tool: 'select',
    drawDefaults: {
      material: 'concrete',
      thicknessMm: 100,
      heightTier: 'medium'
    },
    activeExplosives: [],
    activeBullets: [],
    obstacles: [
      {
        id: 'obs_sandbag_1',
        label: 'Sandbag Firing Pit',
        x1M: -9.0,
        y1M: -5.5,
        x2M: -5.5,
        y2M: -5.5,
        material: 'sandbag',
        thicknessMm: 200,
        heightTier: 'low'
      },
      {
        id: 'obs_brick_wall_1',
        label: 'Masonry Building Wall',
        x1M: 2.0,
        y1M: 6.5,
        x2M: 12.0,
        y2M: 6.5,
        material: 'brick',
        thicknessMm: 100,
        heightTier: 'high'
      }
    ]
  },
  terminalOverrides: {
    coverMaterial: 'auto',
    coverThicknessMm: 0,
    bodyArmor: 'character',
    helmet: 'character'
  },
  terminalOverridesByCombatant: {},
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
  explosiveShot: {
    subMode: 'throw',
    explosiveId: 'exp_m67',
    targetX: 10.0,
    targetY: 0.0,
    placeZ: 0.0,
    d100Roll: null,
    clockHour: 'random'
  },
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
      strength: 6,
      muzzleDevice: 'flash_hider',
      choke: 'none',
      bodyArmor: 'ceramic_iv',
      helmet: 'uhmwpe_fast',
      pos: { xM: -10.0, yM: 0.0, facingDeg: 90 },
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
      strength: 5,
      muzzleDevice: 'brake',
      choke: 'none',
      bodyArmor: 'none',
      helmet: 'none',
      pos: { xM: 10.0, yM: 0.0, facingDeg: 270 },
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
      strength: 7,
      muzzleDevice: 'none',
      choke: 'improved_cylinder',
      bodyArmor: 'kevlar_iiia',
      helmet: 'kevlar_ach',
      pos: { xM: -4.0, yM: -6.0, facingDeg: 35 },
      actionQueue: []
    }
  ],
  weapons: [
    // --- Military Service Rifles (NATO & Eastern) ---
    {
      id: 'wpn_m4a1',
      name: 'M4A1 Carbine (NATO 5.56x45mm)',
      sightHeightMm: 66,
      barrelLengthMm: 368,
      barrelTwistInches: 7.0,
      twistDirection: 'right',
      accuracyMoa: 2.0,
      massKg: 3.1,
      cyclicRpm: 800
    },
    {
      id: 'wpn_ak74m',
      name: 'AK-74M (Eastern 5.45x39mm)',
      sightHeightMm: 52,
      barrelLengthMm: 415,
      barrelTwistInches: 7.87,
      twistDirection: 'right',
      accuracyMoa: 3.0,
      massKg: 3.4,
      cyclicRpm: 650
    },
    {
      id: 'wpn_akm',
      name: 'AKM (Eastern 7.62x39mm)',
      sightHeightMm: 52,
      barrelLengthMm: 415,
      barrelTwistInches: 9.45,
      twistDirection: 'right',
      accuracyMoa: 3.8,
      massKg: 3.3,
      cyclicRpm: 600
    },
    // --- Sniper & DMR Rifles (NATO & Eastern) ---
    {
      id: 'wpn_m110',
      name: 'M110 SASS (NATO 7.62x51mm DMR)',
      sightHeightMm: 48,
      barrelLengthMm: 508,
      barrelTwistInches: 11.25,
      twistDirection: 'right',
      accuracyMoa: 1.0,
      massKg: 4.5,
      cyclicRpm: 240
    },
    {
      id: 'wpn_m2010',
      name: 'M2010 ESR (NATO .300 WM Sniper)',
      sightHeightMm: 48,
      barrelLengthMm: 610,
      barrelTwistInches: 10.0,
      twistDirection: 'right',
      accuracyMoa: 0.5,
      massKg: 5.5,
      cyclicRpm: 45
    },
    {
      id: 'wpn_svd',
      name: 'SVD Dragunov (Eastern 7.62x54mmR DMR)',
      sightHeightMm: 62,
      barrelLengthMm: 620,
      barrelTwistInches: 9.45,
      twistDirection: 'right',
      accuracyMoa: 1.5,
      massKg: 4.3,
      cyclicRpm: 180
    },
    // --- Military Sidearms (NATO & Eastern) ---
    {
      id: 'wpn_m17',
      name: 'SIG M17 (NATO 9x19mm Sidearm)',
      sightHeightMm: 18,
      barrelLengthMm: 119,
      barrelTwistInches: 9.84,
      twistDirection: 'right',
      accuracyMoa: 5.5,
      massKg: 0.84,
      cyclicRpm: 300
    },
    {
      id: 'wpn_makarov',
      name: 'Makarov PM (Eastern 9x18mm Sidearm)',
      sightHeightMm: 16,
      barrelLengthMm: 93.5,
      barrelTwistInches: 9.45,
      twistDirection: 'right',
      accuracyMoa: 7.5,
      massKg: 0.73,
      cyclicRpm: 240
    },
    {
      id: 'wpn_1911',
      name: 'Colt M1911A1 (US .45 ACP Sidearm)',
      sightHeightMm: 18,
      barrelLengthMm: 127,
      barrelTwistInches: 16.0,
      twistDirection: 'left',
      accuracyMoa: 5.5,
      massKg: 1.1,
      cyclicRpm: 240
    },
    // --- Civilian Rifles & Handguns ---
    {
      id: 'wpn_ar15_civ',
      name: 'AR-15 Sporter (Civ .223 Rem)',
      sightHeightMm: 60,
      barrelLengthMm: 406,
      barrelTwistInches: 8.0,
      twistDirection: 'right',
      accuracyMoa: 1.5,
      massKg: 3.0,
      cyclicRpm: 240
    },
    {
      id: 'wpn_rem700',
      name: 'Remington 700 SPS (Civ .308 Win)',
      sightHeightMm: 45,
      barrelLengthMm: 610,
      barrelTwistInches: 10.0,
      twistDirection: 'right',
      accuracyMoa: 0.8,
      massKg: 3.7,
      cyclicRpm: 45
    },
    {
      id: 'wpn_ruger1022',
      name: 'Ruger 10/22 (Civ .22 LR)',
      sightHeightMm: 32,
      barrelLengthMm: 470,
      barrelTwistInches: 16.0,
      twistDirection: 'right',
      accuracyMoa: 2.5,
      massKg: 2.3,
      cyclicRpm: 240
    },
    {
      id: 'wpn_sw686',
      name: 'S&W Model 686 (Civ .357 Mag Revolver)',
      sightHeightMm: 18,
      barrelLengthMm: 102,
      barrelTwistInches: 18.75,
      twistDirection: 'right',
      accuracyMoa: 5.0,
      massKg: 1.13,
      cyclicRpm: 180
    },
    // --- Shotguns (NATO, Eastern & Civilian) ---
    {
      id: 'wpn_benelli_m4',
      name: 'Benelli M4 (NATO 12ga Tactical)',
      sightHeightMm: 22,
      barrelLengthMm: 470,
      barrelTwistInches: 0,
      twistDirection: 'right',
      accuracyMoa: 4.5,
      massKg: 3.8,
      cyclicRpm: 240
    },
    {
      id: 'wpn_saiga12',
      name: 'Saiga-12K (Eastern 12ga Tactical)',
      sightHeightMm: 30,
      barrelLengthMm: 430,
      barrelTwistInches: 0,
      twistDirection: 'right',
      accuracyMoa: 5.0,
      massKg: 3.6,
      cyclicRpm: 300
    },
    {
      id: 'wpn_rem870_field',
      name: 'Remington 870 Wingmaster (Civ 12ga Pump)',
      sightHeightMm: 14,
      barrelLengthMm: 711,
      barrelTwistInches: 0,
      twistDirection: 'right',
      accuracyMoa: 4.0,
      massKg: 3.4,
      cyclicRpm: 120
    }
  ],
  ammo: [
    // --- 5.56x45mm NATO / .223 Rem ---
    {
      id: 'ammo_m855',
      name: '5.56x45mm M855 Ball (62gr Mil FMJ)',
      massGrains: 62,
      diameterMm: 5.70,
      lengthMm: 23.0,
      ballisticCoefficient: 0.304,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 30.2,
      propellantMassGrains: 25.0,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_m855a1',
      name: '5.56x45mm M855A1 EPR (62gr Mil AP)',
      massGrains: 62,
      diameterMm: 5.70,
      lengthMm: 23.4,
      ballisticCoefficient: 0.312,
      dragModel: 'G1',
      bulletType: 'AP',
      caseCapacityGrH2O: 30.2,
      propellantMassGrains: 25.8,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_mk262',
      name: '5.56x45mm Mk 262 Mod 1 (77gr Mil OTM)',
      massGrains: 77,
      diameterMm: 5.70,
      lengthMm: 25.2,
      ballisticCoefficient: 0.372,
      dragModel: 'G1',
      bulletType: 'OTM',
      caseCapacityGrH2O: 30.2,
      propellantMassGrains: 23.8,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_223_sp',
      name: '.223 Rem Power-Shok (55gr Civ JHP)',
      massGrains: 55,
      diameterMm: 5.70,
      lengthMm: 18.8,
      ballisticCoefficient: 0.243,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 30.2,
      propellantMassGrains: 24.5,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 5.45x39mm (Eastern) ---
    {
      id: 'ammo_7n6',
      name: '5.45x39mm 7N6 (53gr Mil FMJ)',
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
      id: 'ammo_7n22',
      name: '5.45x39mm 7N22 (57gr Mil AP)',
      massGrains: 57,
      diameterMm: 5.62,
      lengthMm: 26.2,
      ballisticCoefficient: 0.350,
      dragModel: 'G1',
      bulletType: 'AP',
      caseCapacityGrH2O: 30.5,
      propellantMassGrains: 24.8,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_545_civ',
      name: '5.45x39mm Hornady V-MAX (60gr Civ JHP)',
      massGrains: 60,
      diameterMm: 5.62,
      lengthMm: 22.8,
      ballisticCoefficient: 0.285,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 30.5,
      propellantMassGrains: 23.8,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 7.62x39mm (Eastern) ---
    {
      id: 'ammo_m43_ps',
      name: '7.62x39mm 57-N-231 PS (123gr Mil FMJ)',
      massGrains: 123,
      diameterMm: 7.92,
      lengthMm: 26.8,
      ballisticCoefficient: 0.275,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 35.6,
      propellantMassGrains: 28.2,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_7n23_bz',
      name: '7.62x39mm 7N23 / BZ (122gr Mil AP)',
      massGrains: 122,
      diameterMm: 7.92,
      lengthMm: 27.6,
      ballisticCoefficient: 0.285,
      dragModel: 'G1',
      bulletType: 'AP',
      caseCapacityGrH2O: 35.6,
      propellantMassGrains: 28.6,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_762x39_sp',
      name: '7.62x39mm Hunting Soft Point (123gr Civ JHP)',
      massGrains: 123,
      diameterMm: 7.92,
      lengthMm: 24.5,
      ballisticCoefficient: 0.255,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 35.6,
      propellantMassGrains: 27.6,
      propellantClass: 'intermediate_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 7.62x51mm NATO / .308 Win ---
    {
      id: 'ammo_m80',
      name: '7.62x51mm M80 Ball (147gr Mil FMJ)',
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
      id: 'ammo_m118lr',
      name: '7.62x51mm M118LR (175gr Mil OTM)',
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
      id: 'ammo_m993',
      name: '7.62x51mm M993 WC (126gr Mil AP)',
      massGrains: 126,
      diameterMm: 7.82,
      lengthMm: 31.8,
      ballisticCoefficient: 0.375,
      dragModel: 'G1',
      bulletType: 'AP',
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 47.0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_308_sp',
      name: '.308 Win Core-Lokt (150gr Civ JHP)',
      massGrains: 150,
      diameterMm: 7.82,
      lengthMm: 27.5,
      ballisticCoefficient: 0.380,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 44.5,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 7.62x54mmR (Eastern) ---
    {
      id: 'ammo_7n1',
      name: '7.62x54mmR 7N1 Sniper (151gr Mil FMJ)',
      massGrains: 151,
      diameterMm: 7.92,
      lengthMm: 32.0,
      ballisticCoefficient: 0.415,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 64.0,
      propellantMassGrains: 48.0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_7n13',
      name: '7.62x54mmR 7N13 PP (145gr Mil AP)',
      massGrains: 145,
      diameterMm: 7.92,
      lengthMm: 33.4,
      ballisticCoefficient: 0.405,
      dragModel: 'G1',
      bulletType: 'AP',
      caseCapacityGrH2O: 64.0,
      propellantMassGrains: 49.0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_54r_sp',
      name: '7.62x54mmR Hunting SP (180gr Civ JHP)',
      massGrains: 180,
      diameterMm: 7.92,
      lengthMm: 31.0,
      ballisticCoefficient: 0.435,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 64.0,
      propellantMassGrains: 46.5,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- .300 Winchester Magnum ---
    {
      id: 'ammo_mk248',
      name: '.300 Win Mag Mk 248 Mod 1 (220gr Mil OTM)',
      massGrains: 220,
      diameterMm: 7.82,
      lengthMm: 38.6,
      ballisticCoefficient: 0.310,
      dragModel: 'G7',
      bulletType: 'OTM',
      caseCapacityGrH2O: 92.5,
      propellantMassGrains: 71.0,
      propellantClass: 'slow_magnum',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_300wm_ap',
      name: '.300 Win Mag M948 / AP (196gr Mil AP)',
      massGrains: 196,
      diameterMm: 7.82,
      lengthMm: 37.5,
      ballisticCoefficient: 0.295,
      dragModel: 'G7',
      bulletType: 'AP',
      caseCapacityGrH2O: 92.5,
      propellantMassGrains: 73.0,
      propellantClass: 'slow_magnum',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_300wm_hunt',
      name: '.300 Win Mag Nosler Partition (180gr Civ JHP)',
      massGrains: 180,
      diameterMm: 7.82,
      lengthMm: 33.2,
      ballisticCoefficient: 0.474,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 92.5,
      propellantMassGrains: 70.0,
      propellantClass: 'slow_magnum',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 9x19mm NATO / Parabellum ---
    {
      id: 'ammo_m882',
      name: '9x19mm M882 NATO (124gr Mil FMJ)',
      massGrains: 124,
      diameterMm: 9.02,
      lengthMm: 15.6,
      ballisticCoefficient: 0.145,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 13.3,
      propellantMassGrains: 5.8,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_7n21',
      name: '9x19mm 7N21 +P+ (80gr Eastern AP)',
      massGrains: 80,
      diameterMm: 9.02,
      lengthMm: 16.5,
      ballisticCoefficient: 0.115,
      dragModel: 'G1',
      bulletType: 'AP',
      caseCapacityGrH2O: 13.3,
      propellantMassGrains: 7.0,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_9mm_hst',
      name: '9x19mm Federal HST +P (124gr Civ/LE JHP)',
      massGrains: 124,
      diameterMm: 9.02,
      lengthMm: 14.8,
      ballisticCoefficient: 0.140,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 13.3,
      propellantMassGrains: 6.2,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 9x18mm Makarov (Eastern) ---
    {
      id: 'ammo_9x18_pst',
      name: '9x18mm 57-N-181S Pst (93gr Mil FMJ)',
      massGrains: 93,
      diameterMm: 9.27,
      lengthMm: 12.1,
      ballisticCoefficient: 0.110,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 10.2,
      propellantMassGrains: 4.1,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_9x18_jhp',
      name: '9x18mm Critical Defense (95gr Civ JHP)',
      massGrains: 95,
      diameterMm: 9.27,
      lengthMm: 11.8,
      ballisticCoefficient: 0.105,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 10.2,
      propellantMassGrains: 4.3,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- .45 ACP ---
    {
      id: 'ammo_m1911_ball',
      name: '.45 ACP M1911 Ball (230gr Mil FMJ)',
      massGrains: 230,
      diameterMm: 11.48,
      lengthMm: 16.8,
      ballisticCoefficient: 0.195,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 26.5,
      propellantMassGrains: 6.3,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_45acp_jhp',
      name: '.45 ACP Federal HST +P (230gr Civ JHP)',
      massGrains: 230,
      diameterMm: 11.48,
      lengthMm: 16.2,
      ballisticCoefficient: 0.188,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 26.5,
      propellantMassGrains: 6.9,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- .357 Magnum ---
    {
      id: 'ammo_357_fmj',
      name: '.357 Mag Hardcast JSP (158gr Civ FMJ)',
      massGrains: 158,
      diameterMm: 9.07,
      lengthMm: 18.0,
      ballisticCoefficient: 0.206,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 26.2,
      propellantMassGrains: 9.6,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_357_jhp',
      name: '.357 Mag Golden Saber (125gr Civ JHP)',
      massGrains: 125,
      diameterMm: 9.07,
      lengthMm: 15.2,
      ballisticCoefficient: 0.151,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 26.2,
      propellantMassGrains: 10.4,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- .22 LR ---
    {
      id: 'ammo_22lr_hv',
      name: '.22 LR CCI Mini-Mag (40gr Civ FMJ)',
      massGrains: 40,
      diameterMm: 5.66,
      lengthMm: 11.5,
      ballisticCoefficient: 0.125,
      dragModel: 'G1',
      bulletType: 'FMJ',
      caseCapacityGrH2O: 5.4,
      propellantMassGrains: 1.5,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_22lr_hp',
      name: '.22 LR CCI Stinger (32gr Civ JHP)',
      massGrains: 32,
      diameterMm: 5.66,
      lengthMm: 10.2,
      ballisticCoefficient: 0.088,
      dragModel: 'G1',
      bulletType: 'JHP',
      caseCapacityGrH2O: 5.4,
      propellantMassGrains: 1.8,
      propellantClass: 'fast_pistol',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    // --- 12-Gauge Shotgun ---
    {
      id: 'ammo_12ga_00buck',
      name: '12ga 00 Buckshot (9-Pellet, Mil M162)',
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
      id: 'ammo_12ga_00_fc',
      name: '12ga FliteControl 00 Buck (9-Pellet, Tight Wad)',
      massGrains: 53.8,
      diameterMm: 8.38,
      lengthMm: 8.38,
      ballisticCoefficient: 0.048,
      dragModel: 'SPHERE',
      bulletType: 'Pellet',
      caseCapacityGrH2O: 225.0,
      propellantMassGrains: 33.5,
      propellantClass: 'shotgun_flake',
      pelletCount: 9,
      boreDiameterMm: 18.53,
      wadMassGrains: 34.0,
      patternModifier: 0.55
    },
    {
      id: 'ammo_12ga_4buck',
      name: '12ga #4 Buckshot (27-Pellet, Civ Defense)',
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
      name: '12ga #7.5 Birdshot (350-Pellet, Civ Target)',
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
      name: '12ga 1oz Foster Slug (437.5gr, Civ/LE)',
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
  ],
  explosives: [
    {
      id: 'exp_m67',
      name: 'M67 Fragmentation Grenade (US/NATO)',
      category: 'frag',
      totalMassG: 400,
      fillerMassG: 180,
      tntEquiv: 1.35,
      caseMassG: 205,
      fragCount: 1150,
      fragMeanGrains: 2.2,
      gurneyConstMs: 2770,
      fuseSec: 4.5,
      diameterMm: 64,
      restitution: 0.35
    },
    {
      id: 'exp_rgd5',
      name: 'RGD-5 Offensive Grenade (Eastern)',
      category: 'frag',
      totalMassG: 310,
      fillerMassG: 110,
      tntEquiv: 1.0,
      caseMassG: 185,
      fragCount: 650,
      fragMeanGrains: 2.5,
      gurneyConstMs: 2370,
      fuseSec: 3.8,
      diameterMm: 57,
      restitution: 0.35
    },
    {
      id: 'exp_f1',
      name: 'F-1 Defensive Cast-Iron Grenade',
      category: 'frag',
      totalMassG: 600,
      fillerMassG: 60,
      tntEquiv: 1.0,
      caseMassG: 520,
      fragCount: 290,
      fragMeanGrains: 9.0,
      gurneyConstMs: 2370,
      fuseSec: 3.8,
      diameterMm: 55,
      restitution: 0.32
    },
    {
      id: 'exp_mk3a2',
      name: 'MK3A2 Offensive Concussion Grenade',
      category: 'concussion',
      totalMassG: 440,
      fillerMassG: 227,
      tntEquiv: 1.0,
      caseMassG: 30,
      fragCount: 0,
      fragMeanGrains: 0,
      gurneyConstMs: 2370,
      fuseSec: 4.5,
      diameterMm: 54,
      restitution: 0.32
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
  const aspectMap = {
    oblique: 'front-right',
    side: 'side-right'
  };
  const validAspects = new Set(['front', 'front-right', 'side-right', 'back-right', 'back', 'back-left', 'side-left', 'front-left']);
  const rawAspect = merged.targetAspect ? (aspectMap[merged.targetAspect] || merged.targetAspect) : DEFAULT_DATABASE.targetAspect;
  merged.targetAspect = validAspects.has(rawAspect) ? rawAspect : 'front';
  merged.combatants = (merged.combatants || []).map((c, idx) => {
    const defPos = DEFAULT_DATABASE.combatants[idx]?.pos || { xM: (idx - 1) * 4, yM: -4, facingDeg: 0 };
    const p = c.pos && typeof c.pos === 'object' ? c.pos : defPos;
    return Object.assign({}, c, {
      skill: Number.isFinite(c.skill) ? c.skill : 5,
      strength: Number.isFinite(c.strength) ? c.strength : 5,
      zeroRangeM: Number.isFinite(c.zeroRangeM) ? c.zeroRangeM : 50,
      muzzleDevice: c.muzzleDevice || 'none',
      choke: c.choke || 'none',
      bodyArmor: c.bodyArmor || 'none',
      helmet: c.helmet || 'none',
      medical: normalizeMedicalState(c.medical, c),
      pos: {
        xM: Number.isFinite(p.xM) ? p.xM : defPos.xM,
        yM: Number.isFinite(p.yM) ? p.yM : defPos.yM,
        facingDeg: Number.isFinite(p.facingDeg) ? ((p.facingDeg % 360) + 360) % 360 : defPos.facingDeg
      }
    });
  });
  const defUi = DEFAULT_DATABASE.uiPanels;
  const ui = merged.uiPanels && typeof merged.uiPanels === 'object' ? merged.uiPanels : {};
  merged.uiPanels = {
    tracker: ui.tracker !== undefined ? Boolean(ui.tracker) : defUi.tracker,
    ballistics: ui.ballistics !== undefined ? Boolean(ui.ballistics) : defUi.ballistics
  };
  const defMap = DEFAULT_DATABASE.map;
  const mp = merged.map && typeof merged.map === 'object' ? merged.map : {};
  const rawObs = Array.isArray(mp.obstacles) ? mp.obstacles : defMap.obstacles;
  const normObstacles = rawObs.map((o, idx) => ({
    id: o.id || ('obs_' + (idx + 1)),
    label: o.label || 'Cover Wall',
    x1M: Number.isFinite(o.x1M) ? o.x1M : 0,
    y1M: Number.isFinite(o.y1M) ? o.y1M : 0,
    x2M: Number.isFinite(o.x2M) ? o.x2M : 2,
    y2M: Number.isFinite(o.y2M) ? o.y2M : 0,
    material: o.material || 'concrete',
    thicknessMm: Number.isFinite(o.thicknessMm) ? Math.max(0.5, o.thicknessMm) : 100,
    heightTier: ['low', 'medium', 'high'].includes(o.heightTier) ? o.heightTier : 'medium'
  }));
  const drawDef = mp.drawDefaults && typeof mp.drawDefaults === 'object' ? mp.drawDefaults : {};
  merged.map = {
    viewCenterX: Number.isFinite(mp.viewCenterX) ? mp.viewCenterX : defMap.viewCenterX,
    viewCenterY: Number.isFinite(mp.viewCenterY) ? mp.viewCenterY : defMap.viewCenterY,
    viewWidthM: Number.isFinite(mp.viewWidthM) ? Math.min(300, Math.max(6, mp.viewWidthM)) : defMap.viewWidthM,
    syncGeometry: mp.syncGeometry !== undefined ? Boolean(mp.syncGeometry) : defMap.syncGeometry,
    selectedCombatantId: mp.selectedCombatantId !== undefined ? mp.selectedCombatantId : (merged.combatants.at(0)?.id || null),
    selectedObstacleId: mp.selectedObstacleId || null,
    tool: ['wall', 'grenade_aim'].includes(mp.tool) ? mp.tool : 'select',
    drawDefaults: {
      material: drawDef.material || defMap.drawDefaults.material,
      thicknessMm: Number.isFinite(drawDef.thicknessMm) ? drawDef.thicknessMm : defMap.drawDefaults.thicknessMm,
      heightTier: ['low', 'medium', 'high'].includes(drawDef.heightTier) ? drawDef.heightTier : defMap.drawDefaults.heightTier
    },
    activeExplosives: Array.isArray(mp.activeExplosives) ? mp.activeExplosives : [],
    activeBullets: Array.isArray(mp.activeBullets) ? mp.activeBullets : [],
    obstacles: normObstacles
  };
  merged.weapons = (merged.weapons || []).map((w) => {
    const clean = Object.assign({}, w, {
      accuracyMoa: Number.isFinite(w.accuracyMoa) ? w.accuracyMoa : 2.0,
      barrelLengthMm: Number.isFinite(w.barrelLengthMm) ? w.barrelLengthMm : 508,
      massKg: Number.isFinite(w.massKg) ? w.massKg : 3.8,
      cyclicRpm: Number.isFinite(w.cyclicRpm) ? w.cyclicRpm : 600
    });
    delete clean.muzzleDevice;
    delete clean.choke;
    return clean;
  });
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
  merged.explosives = (Array.isArray(merged.explosives) && merged.explosives.length > 0
    ? merged.explosives
    : structuredClone(DEFAULT_DATABASE.explosives)
  ).map((ex) => Object.assign({}, ex, {
    category: ex.category || 'frag',
    totalMassG: Number.isFinite(ex.totalMassG) ? ex.totalMassG : 400,
    fillerMassG: Number.isFinite(ex.fillerMassG) ? ex.fillerMassG : 180,
    tntEquiv: Number.isFinite(ex.tntEquiv) ? ex.tntEquiv : 1.0,
    caseMassG: Number.isFinite(ex.caseMassG) ? ex.caseMassG : 200,
    fragCount: Number.isFinite(ex.fragCount) ? Math.max(0, Math.round(ex.fragCount)) : 0,
    fragMeanGrains: Number.isFinite(ex.fragMeanGrains) ? Math.max(0, ex.fragMeanGrains) : 2.0,
    gurneyConstMs: Number.isFinite(ex.gurneyConstMs) ? ex.gurneyConstMs : 2500,
    fuseSec: Number.isFinite(ex.fuseSec) ? Math.max(0.1, ex.fuseSec) : 4.0,
    diameterMm: Number.isFinite(ex.diameterMm) ? Math.max(10, ex.diameterMm) : 60,
    restitution: Number.isFinite(ex.restitution) ? Math.min(0.8, Math.max(0.05, ex.restitution)) : 0.35
  }));
  merged.showAnatomy = Boolean(merged.showAnatomy);
  merged.simMode = ['direct', 'explosive'].includes(merged.simMode) ? merged.simMode : 'full';
  const defExp = DEFAULT_DATABASE.explosiveShot;
  const es = merged.explosiveShot && typeof merged.explosiveShot === 'object' ? merged.explosiveShot : {};
  merged.explosiveShot = {
    subMode: es.subMode === 'place' ? 'place' : 'throw',
    explosiveId: es.explosiveId || defExp.explosiveId,
    targetX: Number.isFinite(es.targetX) ? es.targetX : defExp.targetX,
    targetY: Number.isFinite(es.targetY) ? es.targetY : defExp.targetY,
    placeZ: Number.isFinite(es.placeZ) ? Math.max(0, es.placeZ) : defExp.placeZ,
    d100Roll: Number.isFinite(es.d100Roll) ? es.d100Roll : null,
    clockHour: es.clockHour || 'random'
  };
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
  const rawOvMap = merged.terminalOverridesByCombatant && typeof merged.terminalOverridesByCombatant === 'object'
    ? merged.terminalOverridesByCombatant
    : {};
  const normOvMap = {};
  Object.entries(rawOvMap).forEach(([cid, cOv]) => {
    if (!cOv || typeof cOv !== 'object') return;
    normOvMap[cid] = {
      coverMaterial: cOv.coverMaterial || 'auto',
      coverThicknessMm: Number.isFinite(cOv.coverThicknessMm) ? cOv.coverThicknessMm : 0,
      bodyArmor: cOv.bodyArmor || 'character',
      helmet: cOv.helmet || 'character'
    };
  });
  if (merged.targetId && !normOvMap[merged.targetId]) {
    const tOv = merged.terminalOverrides;
    if (tOv.coverMaterial !== 'auto' || tOv.bodyArmor !== 'character' || tOv.helmet !== 'character') {
      normOvMap[merged.targetId] = Object.assign({}, tOv);
    }
  }
  merged.terminalOverridesByCombatant = normOvMap;
  const prevVersion = Number(parsed && parsed.schemaVersion) || 1;
  if (prevVersion < 2) {
    const davis = merged.combatants.find((c) => c.id === 'char_davis');
    if (davis && davis.weaponId === 'wpn_m110' && davis.ammoId === 'ammo_m80') {
      davis.weaponId = 'wpn_benelli_m4';
      davis.ammoId = 'ammo_12ga_00buck';
    }
  }
  if (prevVersion < 3) {
    const sortWithCatalogOrder = (existingList, defaultList) => {
      const orderIndex = new Map(defaultList.map((item, idx) => [item.id, idx]));
      const byId = new Map(existingList.map((item) => [item.id, item]));
      const result = [];
      defaultList.forEach((defItem) => {
        const cur = byId.get(defItem.id);
        result.push(cur ? Object.assign({}, cur, { name: defItem.name }) : structuredClone(defItem));
      });
      existingList.forEach((item) => {
        if (!orderIndex.has(item.id)) result.push(item);
      });
      return result;
    };
    merged.weapons = sortWithCatalogOrder(merged.weapons, DEFAULT_DATABASE.weapons);
    merged.ammo = sortWithCatalogOrder(merged.ammo, DEFAULT_DATABASE.ammo);
  }
  if (prevVersion < 4) {
    const legacyWpnAttachments = {
      wpn_m4a1: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_ak74m: { muzzleDevice: 'brake', choke: 'none' },
      wpn_akm: { muzzleDevice: 'brake', choke: 'none' },
      wpn_m110: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_m2010: { muzzleDevice: 'brake', choke: 'none' },
      wpn_svd: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_ar15_civ: { muzzleDevice: 'flash_hider', choke: 'none' },
      wpn_benelli_m4: { muzzleDevice: 'none', choke: 'improved_cylinder' },
      wpn_saiga12: { muzzleDevice: 'none', choke: 'cylinder' },
      wpn_rem870_field: { muzzleDevice: 'none', choke: 'modified' }
    };
    merged.combatants.forEach((c) => {
      const legacy = legacyWpnAttachments[c.weaponId];
      if (legacy) {
        if (c.muzzleDevice === 'none' && legacy.muzzleDevice !== 'none') c.muzzleDevice = legacy.muzzleDevice;
        if (c.choke === 'none' && legacy.choke !== 'none') c.choke = legacy.choke;
      }
    });
  }
  if (prevVersion < 6) {
    if (merged.terminalOverrides.coverMaterial === 'none') {
      merged.terminalOverrides.coverMaterial = 'auto';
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
