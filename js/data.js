import { normalizeMedicalState } from './medical.js';
import { getSpeciesSpec, normalizeSpeciesKey, normalizePostureForSpecies, HUMAN_STANCE_PRESETS } from './species.js';
import {
  buildDefaultArmorArray,
  syncArmorCatalog,
  resolveDefaultArmorMassKg
} from './terminal.js';
import { normalizeInventoryList, computeCombatantInventorySummary } from './inventory.js';
import { normalizeMoveQueue } from './movement.js';
import { normalizeDecisionState } from './decision.js';
import { normalizeFiringSolution } from './marksmanship.js';
import {
  MUZZLE_DEVICE_PRESETS,
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS
} from './attachments.js';
import { normalizeTerrainFeaturesList, TERRAIN_PRESETS } from './terrain.js';
import { createDefaultDetectionState, normalizeDetectionState } from './detection.js';
import { createDefaultLockpickingState, normalizeLockpickingState } from './lockpicking.js';

export { normalizeInventoryList, computeCombatantInventorySummary, normalizeMoveQueue, normalizeDecisionState };

const STORAGE_KEY = 'ballistica_ttrpg_db_v1';

export const DEFAULT_DATABASE = {
  schemaVersion: 31,
  clock: 0.0,
  shooterId: 'char_miller',
  targetId: 'char_rashid',
  sightMode: 'zeroed',
  targetAspect: 'front',
  showAnatomy: false,
  simMode: 'full',
  environment: {
    tempC: 18,
    pressureHpa: 1013,
    humidityPct: 55,
    windSpeedMs: 4.2,
    windDirDeg: 270,
    latitudeDeg: 32,
    visibilityM: 5000,
    ambientLight: 'daylight'
  },
  uiPanels: {
    tracker: true,
    ballistics: false,
    cardMode: 'selected',
    cardDetailsOpen: false,
    workbenchAdvanced: false,
    timelineCollapsed: false
  },
  map: {
    viewCenterX: 0,
    viewCenterY: 0,
    viewWidthM: 32,
    syncGeometry: true,
    selectedCombatantId: 'char_miller',
    selectedObstacleId: null,
    selectedSmokeId: null,
    selectedTerrainId: null,
    tool: 'select',
    movePace: 'tactical',
    moveAutoFace: true,
    decisionContext: 'replan',
    drawDefaults: {
      material: 'concrete',
      thicknessMm: 100,
      heightTier: 'medium'
    },
    smokeDrawDefaults: {
      preset: 'tactical',
      radiusM: 5.5,
      durationSec: 0,
      color: '#cbd5e1',
      irBlocking: false
    },
    terrainDrawDefaults: {
      type: 'mud',
      radiusM: 2.5
    },
    activeExplosives: [],
    activeBullets: [],
    smokeClouds: [],
    terrainFeatures: [],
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
    hitKind: 'ballistic',
    ammoId: 'ammo_m118lr',
    bulletType: 'OTM',
    massGrains: 175,
    diameterMm: 7.82,
    lengthMm: 31.5,
    impactVelocityMs: 750,
    angleOfFallDeg: 0,
    meleePresetId: '',
    meleeEnergyJ: 120,
    meleeImpulseNs: 28,
    contactLenCm: 10.0,
    bevelDeg: 24,
    tipAreaMm2: 6.0,
    taperDeg: 20,
    contactAreaCm2: 12.0,
    swingClock: '1:30',
    burnPresetId: '',
    burnHeatFluxKwM2: 75,
    burnExposureSec: 4.0,
    burnCoverage: 'region',
    burnCustomTbsaPct: 6.0,
    xCm: 0,
    yCm: 33
  },
  aimPoint: { preset: 'center_mass', xCm: 0, yCm: 33 },
  explosiveShot: {
    subMode: 'throw',
    arcMode: 'direct',
    glShots: 1,
    explosiveId: 'exp_m67',
    targetX: 10.0,
    targetY: 0.0,
    placeZ: 0.0,
    d100Roll: null,
    clockHour: 'random'
  },
  meleeStrike: {
    attackMode: 'thrust',
    swingClock: '1:30',
    xCm: 0,
    yCm: 33,
    telegraph: 0.35,
    feint: false,
    prepType: 'seme',
    defenseMode: 'parry',
    d100Atk: null,
    d100Def: null
  },
  combatants: [
    {
      id: 'char_miller',
      name: 'Sgt. Miller',
      species: 'human',
      stance: 'auto',
      canShoot: true,
      weaponId: 'wpn_m110',
      ammoId: 'ammo_m118lr',
      ammoInMag: 20,
      meleeWeaponId: 'mwpn_combat_knife',
      shieldId: 'shd_none',
      posture: 'Prone',
      heightCm: 180,
      massKg: 82,
      zeroRangeM: 50,
      skill: 8,
      marksmanship: 8,
      archerySkill: 6,
      meleeSkill: 7,
      throwSkill: 6,
      strength: 6,
      agility: 6,
      endurance: 7,
      muzzleDevice: 'flash_hider',
      choke: 'none',
      bodyArmor: 'ceramic_iv',
      helmet: 'uhmwpe_fast',
      pos: { xM: -10.0, yM: 0.0, facingDeg: 90 },
      inventory: [
        { id: 'inv_m1', name: '20rd 7.62x51mm Magazine', qty: 4, weightKg: 0.65 },
        { id: 'inv_m2', name: 'M67 Frag Grenade', qty: 2, weightKg: 0.40 },
        { id: 'inv_m3', name: 'M18 Smoke Grenade', qty: 1, weightKg: 0.54 },
        { id: 'inv_m4', name: 'IFAK Trauma Kit', qty: 1, weightKg: 0.85 },
        { id: 'inv_m5', name: 'Field Radio & 1L Canteen', qty: 1, weightKg: 1.60 }
      ],
      actionQueue: [
        { id: 'act_1', label: 'Aim', duration: 1.2, elapsed: 0.0 },
        { id: 'act_2', label: 'Fire Shot', duration: 0.2, elapsed: 0.0 },
        { id: 'act_3', label: 'Reload', duration: 2.5, elapsed: 0.0 }
      ],
      moveQueue: []
    },
    {
      id: 'char_rashid',
      name: 'Insurgent Rashid',
      species: 'human',
      stance: 'auto',
      canShoot: true,
      weaponId: 'wpn_ak74m',
      ammoId: 'ammo_7n6',
      ammoInMag: 30,
      meleeWeaponId: 'mwpn_machete',
      shieldId: 'shd_none',
      posture: 'Standing',
      heightCm: 175,
      massKg: 74,
      zeroRangeM: 50,
      skill: 4,
      marksmanship: 4,
      archerySkill: 5,
      meleeSkill: 5,
      throwSkill: 5,
      strength: 5,
      agility: 5,
      endurance: 5,
      muzzleDevice: 'brake',
      choke: 'none',
      bodyArmor: 'none',
      helmet: 'none',
      pos: { xM: 10.0, yM: 0.0, facingDeg: 270 },
      inventory: [
        { id: 'inv_r1', name: '30rd 5.45x39mm Bakelite Mag', qty: 4, weightKg: 0.48 },
        { id: 'inv_r2', name: 'F-1 Hand Grenade', qty: 2, weightKg: 0.60 },
        { id: 'inv_r3', name: 'RDG-2B Smoke Grenade', qty: 1, weightKg: 0.50 },
        { id: 'inv_r4', name: 'Chest Rig & Bandage Roll', qty: 1, weightKg: 0.90 }
      ],
      actionQueue: [
        { id: 'act_4', label: 'Reload', duration: 0.8, elapsed: 0.0 },
        { id: 'act_5', label: 'Move to Cover', duration: 1.5, elapsed: 0.0 }
      ],
      moveQueue: []
    },
    {
      id: 'char_davis',
      name: 'Cpl. Davis',
      species: 'human',
      stance: 'auto',
      canShoot: true,
      weaponId: 'wpn_benelli_m4',
      ammoId: 'ammo_12ga_00buck',
      ammoInMag: 7,
      meleeWeaponId: 'mwpn_tomahawk',
      shieldId: 'shd_none',
      posture: 'Crouched',
      heightCm: 178,
      massKg: 80,
      zeroRangeM: 50,
      skill: 6,
      marksmanship: 5,
      archerySkill: 5,
      meleeSkill: 7,
      throwSkill: 7,
      strength: 7,
      agility: 6.5,
      endurance: 6.5,
      muzzleDevice: 'none',
      choke: 'improved_cylinder',
      bodyArmor: 'kevlar_iiia',
      helmet: 'kevlar_ach',
      pos: { xM: -4.0, yM: -6.0, facingDeg: 35 },
      inventory: [
        { id: 'inv_d1', name: '12ga 00 Buck Pouch (12 shells)', qty: 2, weightKg: 0.58 },
        { id: 'inv_d2', name: 'M67 Frag Grenade', qty: 2, weightKg: 0.40 },
        { id: 'inv_d3', name: 'M18 Smoke Grenade', qty: 1, weightKg: 0.54 },
        { id: 'inv_d4', name: 'Breacher Assault Pack', qty: 1, weightKg: 4.50 }
      ],
      actionQueue: [],
      moveQueue: []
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
      cyclicRpm: 800,
      magCapacity: 30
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
      cyclicRpm: 650,
      magCapacity: 30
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
      cyclicRpm: 600,
      magCapacity: 30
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
      cyclicRpm: 240,
      magCapacity: 20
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
      cyclicRpm: 45,
      magCapacity: 5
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
      cyclicRpm: 180,
      magCapacity: 10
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
      cyclicRpm: 300,
      magCapacity: 17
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
      cyclicRpm: 240,
      magCapacity: 8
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
      cyclicRpm: 240,
      magCapacity: 7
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
      cyclicRpm: 240,
      magCapacity: 30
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
      cyclicRpm: 45,
      magCapacity: 4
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
      cyclicRpm: 240,
      magCapacity: 10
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
      cyclicRpm: 180,
      magCapacity: 6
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
      cyclicRpm: 240,
      magCapacity: 7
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
      cyclicRpm: 300,
      magCapacity: 8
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
      cyclicRpm: 120,
      magCapacity: 4
    },
    // --- Modern Bows & Crossbows ---
    {
      id: 'wpn_compound_bow',
      name: 'Modern Compound Bow (70 lb, Cam)',
      weaponCategory: 'bow',
      bowProfile: 'compound',
      drawWeightLbs: 70,
      drawLengthIn: 29.0,
      braceHeightIn: 7.0,
      bowEfficiency: 0.85,
      virtualMassGrains: 165,
      sightHeightMm: 95,
      barrelLengthMm: 800,
      barrelTwistInches: 0,
      twistDirection: 'right',
      accuracyMoa: 3.5,
      massKg: 1.9,
      cyclicRpm: 20,
      magCapacity: 1
    },
    {
      id: 'wpn_tactical_crossbow',
      name: 'Tactical Compound Crossbow (185 lb)',
      weaponCategory: 'crossbow',
      bowProfile: 'compound',
      drawWeightLbs: 185,
      drawLengthIn: 18.5,
      braceHeightIn: 4.0,
      bowEfficiency: 0.86,
      virtualMassGrains: 240,
      sightHeightMm: 52,
      barrelLengthMm: 420,
      barrelTwistInches: 0,
      twistDirection: 'right',
      accuracyMoa: 2.2,
      massKg: 3.4,
      cyclicRpm: 12,
      magCapacity: 1
    },
    {
      id: 'wpn_m79',
      name: 'M79 40mm Grenade Launcher (Single-Shot)',
      weaponCategory: 'launcher',
      launcherCaliber: '40x46',
      sightHeightMm: 46,
      barrelLengthMm: 356,
      barrelTwistInches: 48,
      twistDirection: 'right',
      accuracyMoa: 9.0,
      massKg: 2.93,
      cyclicRpm: 25,
      magCapacity: 1
    },
    {
      id: 'wpn_mgl140',
      name: 'Milkor MGL-140 (6-Rd 40mm Rotary GL)',
      weaponCategory: 'launcher',
      launcherCaliber: '40x46',
      sightHeightMm: 58,
      barrelLengthMm: 300,
      barrelTwistInches: 48,
      twistDirection: 'right',
      accuracyMoa: 10.5,
      massKg: 5.30,
      cyclicRpm: 120,
      magCapacity: 6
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
    },
    // --- Modern Arrows & Crossbow Bolts ---
    {
      id: 'ammo_arrow_carbon_bh',
      name: 'Carbon Arrow — 125gr Broadhead (430gr)',
      massGrains: 430,
      diameterMm: 6.8,
      lengthMm: 760,
      ballisticCoefficient: 1.15,
      dragModel: 'ARROW',
      bulletType: 'Broadhead',
      tipAreaMm2: 14.0,
      bladeWidthMm: 28.0,
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_arrow_carbon_fp',
      name: 'Carbon Arrow — 100gr Field Point (405gr)',
      massGrains: 405,
      diameterMm: 6.5,
      lengthMm: 760,
      ballisticCoefficient: 1.30,
      dragModel: 'ARROW',
      bulletType: 'FieldPoint',
      tipAreaMm2: 7.5,
      bladeWidthMm: 8.5,
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    },
    {
      id: 'ammo_bolt_carbon_bh',
      name: 'Carbon Crossbow Bolt — 125gr Broadhead (425gr)',
      massGrains: 425,
      diameterMm: 8.8,
      lengthMm: 508,
      ballisticCoefficient: 1.20,
      dragModel: 'ARROW',
      bulletType: 'Broadhead',
      tipAreaMm2: 15.0,
      bladeWidthMm: 27.0,
      caseCapacityGrH2O: 54.0,
      propellantMassGrains: 0,
      propellantClass: 'medium_rifle',
      pelletCount: 1,
      boreDiameterMm: 0,
      wadMassGrains: 0,
      patternModifier: 1.0
    }
  ],
  environments: [
    {
      id: 'env_icao',
      name: 'ICAO Standard Sea Level (Clear 5 km)',
      tempC: 15,
      pressureHpa: 1013.25,
      humidityPct: 0,
      windSpeedMs: 0,
      windDirDeg: 0,
      latitudeDeg: 45,
      visibilityM: 5000,
      ambientLight: 'daylight'
    },
    {
      id: 'env_arid',
      name: 'Arid Highland (Crosswind • 2.5 km)',
      tempC: 18,
      pressureHpa: 1013,
      humidityPct: 55,
      windSpeedMs: 4.2,
      windDirDeg: 270,
      latitudeDeg: 32,
      visibilityM: 2500,
      ambientLight: 'daylight'
    },
    {
      id: 'env_alpine',
      name: 'Cold Alpine (2000m • Light Mist 800m)',
      tempC: -5,
      pressureHpa: 795,
      humidityPct: 35,
      windSpeedMs: 6.5,
      windDirDeg: 45,
      latitudeDeg: 47,
      visibilityM: 800,
      ambientLight: 'daylight'
    },
    {
      id: 'env_light_fog',
      name: 'Dusk / Light Fog (Twilight • 120m Fog)',
      tempC: 11,
      pressureHpa: 1009,
      humidityPct: 92,
      windSpeedMs: 1.8,
      windDirDeg: 210,
      latitudeDeg: 48,
      visibilityM: 120,
      ambientLight: 'twilight'
    },
    {
      id: 'env_dense_fog',
      name: 'Dense Fog / Downpour (Twilight • 35m Fog)',
      tempC: 9,
      pressureHpa: 1002,
      humidityPct: 99,
      windSpeedMs: 3.0,
      windDirDeg: 240,
      latitudeDeg: 50,
      visibilityM: 35,
      ambientLight: 'twilight'
    },
    {
      id: 'env_starlight',
      name: 'Clear Night / Starlight (Moonlit)',
      tempC: 11,
      pressureHpa: 1015,
      humidityPct: 60,
      windSpeedMs: 1.5,
      windDirDeg: 200,
      latitudeDeg: 45,
      visibilityM: 3000,
      ambientLight: 'starlight'
    },
    {
      id: 'env_night_dark',
      name: 'Moonless Night / Pitch Dark (Clear Air)',
      tempC: 12,
      pressureHpa: 1014,
      humidityPct: 68,
      windSpeedMs: 1.2,
      windDirDeg: 180,
      latitudeDeg: 45,
      visibilityM: 2500,
      ambientLight: 'pitch_dark'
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
    },
    {
      id: 'exp_molotov',
      name: 'Molotov Cocktail (Glass Incendiary Bottle)',
      category: 'incendiary',
      totalMassG: 650,
      fillerMassG: 450,
      tntEquiv: 0.0,
      caseMassG: 200,
      fragCount: 0,
      fragMeanGrains: 0,
      gurneyConstMs: 0,
      fuseSec: 3.5,
      diameterMm: 78,
      restitution: 0.05,
      splashRadiusM: 2.8,
      burnDurationSec: 45,
      heatFluxKwM2: 75
    },
    {
      id: 'exp_m18_smoke',
      name: 'M18 Colored Smoke Grenade (US/NATO)',
      category: 'smoke',
      totalMassG: 538,
      fillerMassG: 325,
      tntEquiv: 0.0,
      caseMassG: 213,
      fragCount: 0,
      fragMeanGrains: 0,
      gurneyConstMs: 0,
      fuseSec: 2.0,
      diameterMm: 60,
      restitution: 0.30,
      smokeRadiusM: 5.5,
      smokeDurationSec: 60,
      smokeDensity: 0.82,
      smokeColor: '#a3e635'
    },
    {
      id: 'exp_rdg2_smoke',
      name: 'RDG-2B White Smoke Grenade (Eastern)',
      category: 'smoke',
      totalMassG: 500,
      fillerMassG: 350,
      tntEquiv: 0.0,
      caseMassG: 150,
      fragCount: 0,
      fragMeanGrains: 0,
      gurneyConstMs: 0,
      fuseSec: 1.5,
      diameterMm: 56,
      restitution: 0.25,
      smokeRadiusM: 6.5,
      smokeDurationSec: 75,
      smokeDensity: 1.10,
      smokeColor: '#cbd5e1'
    },
    {
      id: 'exp_40mm_he',
      name: 'M406 40×46mm HE-Frag (US/NATO)',
      category: 'frag',
      delivery: 'launcher',
      launcherCaliber: '40x46',
      muzzleVelMs: 76,
      projMassG: 180,
      armingDistM: 14,
      detonateOnImpact: true,
      bounceAirburstHeightM: 0,
      shapedChargePenMm: 0,
      totalMassG: 230,
      fillerMassG: 32,
      tntEquiv: 1.35,
      caseMassG: 140,
      fragCount: 420,
      fragMeanGrains: 2.0,
      gurneyConstMs: 2680,
      fuseSec: 14.0,
      diameterMm: 40,
      restitution: 0.28
    },
    {
      id: 'exp_40mm_hedp',
      name: 'M433 40×46mm HEDP (Shaped Charge + Frag)',
      category: 'frag',
      delivery: 'launcher',
      launcherCaliber: '40x46',
      muzzleVelMs: 76,
      projMassG: 185,
      armingDistM: 14,
      detonateOnImpact: true,
      bounceAirburstHeightM: 0,
      shapedChargePenMm: 50,
      totalMassG: 230,
      fillerMassG: 45,
      tntEquiv: 1.35,
      caseMassG: 115,
      fragCount: 280,
      fragMeanGrains: 1.8,
      gurneyConstMs: 2740,
      fuseSec: 14.0,
      diameterMm: 40,
      restitution: 0.25
    },
    {
      id: 'exp_40mm_smoke',
      name: 'M713 40×46mm Smoke Marker (Impact)',
      category: 'smoke',
      delivery: 'launcher',
      launcherCaliber: '40x46',
      muzzleVelMs: 75,
      projMassG: 170,
      armingDistM: 14,
      detonateOnImpact: true,
      bounceAirburstHeightM: 0,
      shapedChargePenMm: 0,
      totalMassG: 225,
      fillerMassG: 80,
      tntEquiv: 0.0,
      caseMassG: 90,
      fragCount: 0,
      fragMeanGrains: 0,
      gurneyConstMs: 0,
      fuseSec: 12.0,
      diameterMm: 40,
      restitution: 0.30,
      smokeRadiusM: 4.5,
      smokeDurationSec: 50,
      smokeDensity: 0.80,
      smokeColor: '#f87171'
    },
    {
      id: 'exp_40mm_airburst',
      name: 'M397 40×46mm Jumping Airburst (Bounce)',
      category: 'frag',
      delivery: 'launcher',
      launcherCaliber: '40x46',
      muzzleVelMs: 76,
      projMassG: 185,
      armingDistM: 15,
      detonateOnImpact: false,
      bounceAirburstHeightM: 1.3,
      shapedChargePenMm: 0,
      totalMassG: 235,
      fillerMassG: 32,
      tntEquiv: 1.35,
      caseMassG: 145,
      fragCount: 460,
      fragMeanGrains: 2.0,
      gurneyConstMs: 2680,
      fuseSec: 14.0,
      diameterMm: 40,
      restitution: 0.55
    },
    {
      id: 'exp_vog25',
      name: 'VOG-25 40mm Caseless HE (GP-25)',
      category: 'frag',
      delivery: 'launcher',
      launcherCaliber: 'vog25',
      muzzleVelMs: 76,
      projMassG: 250,
      armingDistM: 15,
      detonateOnImpact: true,
      bounceAirburstHeightM: 0,
      shapedChargePenMm: 0,
      totalMassG: 250,
      fillerMassG: 48,
      tntEquiv: 1.30,
      caseMassG: 180,
      fragCount: 500,
      fragMeanGrains: 2.2,
      gurneyConstMs: 2620,
      fuseSec: 14.0,
      diameterMm: 40,
      restitution: 0.25
    }
  ],
  meleeWeapons: [
    // --- Unarmed & Modern Tactical ---
    {
      id: 'mwpn_unarmed',
      name: 'Unarmed (Fist / Elbow / Knee)',
      era: 'modern',
      category: 'unarmed',
      grip: '1h',
      massKg: 0.1,
      lengthM: 0.05,
      balancePct: 0.5,
      reachMinM: 0.2,
      reachMaxM: 0.9,
      parryRating: 0.28,
      swing: { damageType: 'blunt', edgeWidthMm: 45, contactLenCm: 7.0, bevelDeg: 180, effMassRatio: 1.0, extraBodyKg: 3.2 },
      thrust: { damageType: 'blunt', tipAreaMm2: 1800, taperDeg: 180, effMassRatio: 1.0, extraBodyKg: 3.8 }
    },
    {
      id: 'mwpn_combat_knife',
      name: 'Combat Knife (Ka-Bar / Fairbairn)',
      era: 'modern',
      category: 'blade_short',
      grip: '1h',
      massKg: 0.32,
      lengthM: 0.30,
      balancePct: 0.42,
      reachMinM: 0.2,
      reachMaxM: 1.10,
      parryRating: 0.48,
      swing: { damageType: 'cut', edgeWidthMm: 0.4, contactLenCm: 7.5, bevelDeg: 22, effMassRatio: 0.85, extraBodyKg: 1.1 },
      thrust: { damageType: 'pierce', tipAreaMm2: 4.5, taperDeg: 18, effMassRatio: 0.95, extraBodyKg: 2.8 }
    },
    {
      id: 'mwpn_bayonet_rifle',
      name: 'Rifle-Mounted Bayonet (M9 / 6H5)',
      era: 'modern',
      category: 'spear_polearm',
      grip: '2h',
      massKg: 3.6,
      lengthM: 1.18,
      balancePct: 0.46,
      reachMinM: 0.7,
      reachMaxM: 1.85,
      parryRating: 0.88,
      swing: { damageType: 'blunt', edgeWidthMm: 35, contactLenCm: 9.0, bevelDeg: 160, effMassRatio: 0.72, extraBodyKg: 2.2 },
      thrust: { damageType: 'pierce', tipAreaMm2: 6.0, taperDeg: 22, effMassRatio: 0.92, extraBodyKg: 4.5 }
    },
    {
      id: 'mwpn_machete',
      name: 'Heavy Machete / Kukri (Modern)',
      era: 'modern',
      category: 'blade_long',
      grip: '1h',
      massKg: 0.65,
      lengthM: 0.58,
      balancePct: 0.62,
      reachMinM: 0.35,
      reachMaxM: 1.38,
      parryRating: 0.72,
      swing: { damageType: 'cut', edgeWidthMm: 0.55, contactLenCm: 10.5, bevelDeg: 26, effMassRatio: 0.88, extraBodyKg: 1.25 },
      thrust: { damageType: 'pierce', tipAreaMm2: 14.0, taperDeg: 36, effMassRatio: 0.80, extraBodyKg: 2.4 }
    },
    {
      id: 'mwpn_tomahawk',
      name: 'Tactical Breaching Tomahawk',
      era: 'modern',
      category: 'axe_chopper',
      grip: '1h',
      massKg: 0.78,
      lengthM: 0.44,
      balancePct: 0.74,
      reachMinM: 0.3,
      reachMaxM: 1.25,
      parryRating: 0.68,
      swing: { damageType: 'cut', edgeWidthMm: 0.8, contactLenCm: 7.2, bevelDeg: 30, effMassRatio: 0.92, extraBodyKg: 1.35 },
      thrust: { damageType: 'pierce', tipAreaMm2: 10.0, taperDeg: 28, effMassRatio: 0.88, extraBodyKg: 2.4 }
    },
    {
      id: 'mwpn_baton',
      name: 'Steel Expandable Baton',
      era: 'modern',
      category: 'blunt_1h',
      grip: '1h',
      massKg: 0.56,
      lengthM: 0.64,
      balancePct: 0.58,
      reachMinM: 0.35,
      reachMaxM: 1.42,
      parryRating: 0.78,
      swing: { damageType: 'blunt', edgeWidthMm: 18, contactLenCm: 6.5, bevelDeg: 180, effMassRatio: 0.82, extraBodyKg: 1.2 },
      thrust: { damageType: 'blunt', tipAreaMm2: 240, taperDeg: 180, effMassRatio: 0.78, extraBodyKg: 2.6 }
    },
    {
      id: 'mwpn_sledge',
      name: 'Breaching Sledgehammer (2H)',
      era: 'modern',
      category: 'blunt_2h',
      grip: '2h',
      massKg: 3.8,
      lengthM: 0.88,
      balancePct: 0.82,
      reachMinM: 0.65,
      reachMaxM: 1.65,
      parryRating: 0.64,
      swing: { damageType: 'blunt', edgeWidthMm: 52, contactLenCm: 7.5, bevelDeg: 180, effMassRatio: 0.96, extraBodyKg: 3.4 },
      thrust: null
    },
    // --- Natural Animal Weapons ---
    {
      id: 'mwpn_nat_canine_bite',
      name: 'Canine Jaws & Bite (Natural)',
      era: 'natural',
      category: 'natural',
      grip: '1h',
      massKg: 1.8,
      lengthM: 0.25,
      balancePct: 0.5,
      reachMinM: 0.15,
      reachMaxM: 1.10,
      parryRating: 0.25,
      swing: { damageType: 'cut', edgeWidthMm: 1.8, contactLenCm: 4.5, bevelDeg: 35, effMassRatio: 0.95, extraBodyKg: 8.5 },
      thrust: { damageType: 'pierce', tipAreaMm2: 11.0, taperDeg: 28, effMassRatio: 0.95, extraBodyKg: 10.5 }
    },
    {
      id: 'mwpn_nat_feline_claws',
      name: 'Feline Claws & Throat Bite (Natural)',
      era: 'natural',
      category: 'natural',
      grip: '1h',
      massKg: 2.2,
      lengthM: 0.35,
      balancePct: 0.5,
      reachMinM: 0.15,
      reachMaxM: 1.30,
      parryRating: 0.30,
      swing: { damageType: 'cut', edgeWidthMm: 0.8, contactLenCm: 8.5, bevelDeg: 24, effMassRatio: 0.92, extraBodyKg: 11.0 },
      thrust: { damageType: 'pierce', tipAreaMm2: 8.0, taperDeg: 22, effMassRatio: 0.96, extraBodyKg: 14.0 }
    },
    {
      id: 'mwpn_nat_boar_tusks',
      name: 'Wild Boar Tusk Gore (Natural)',
      era: 'natural',
      category: 'natural',
      grip: '1h',
      massKg: 4.5,
      lengthM: 0.30,
      balancePct: 0.5,
      reachMinM: 0.15,
      reachMaxM: 1.15,
      parryRating: 0.20,
      swing: { damageType: 'cut', edgeWidthMm: 1.4, contactLenCm: 7.5, bevelDeg: 28, effMassRatio: 0.95, extraBodyKg: 22.0 },
      thrust: { damageType: 'pierce', tipAreaMm2: 9.5, taperDeg: 26, effMassRatio: 0.95, extraBodyKg: 26.0 }
    },
    {
      id: 'mwpn_nat_bear_maul',
      name: 'Bear Claw Swipe & Maul (Natural)',
      era: 'natural',
      category: 'natural',
      grip: '2h',
      massKg: 8.5,
      lengthM: 0.55,
      balancePct: 0.55,
      reachMinM: 0.25,
      reachMaxM: 1.65,
      parryRating: 0.35,
      swing: { damageType: 'cut', edgeWidthMm: 2.2, contactLenCm: 14.0, bevelDeg: 34, effMassRatio: 0.96, extraBodyKg: 36.0 },
      thrust: { damageType: 'pierce', tipAreaMm2: 18.0, taperDeg: 34, effMassRatio: 0.96, extraBodyKg: 42.0 }
    },
    {
      id: 'mwpn_nat_deer_antlers',
      name: 'Stag Antlers & Forehoof (Natural)',
      era: 'natural',
      category: 'natural',
      grip: '2h',
      massKg: 3.6,
      lengthM: 0.70,
      balancePct: 0.55,
      reachMinM: 0.30,
      reachMaxM: 1.55,
      parryRating: 0.42,
      swing: { damageType: 'blunt', edgeWidthMm: 26, contactLenCm: 7.0, bevelDeg: 135, effMassRatio: 0.95, extraBodyKg: 14.0 },
      thrust: { damageType: 'pierce', tipAreaMm2: 12.0, taperDeg: 26, effMassRatio: 0.95, extraBodyKg: 20.0 }
    },
    {
      id: 'mwpn_nat_horse_hoof',
      name: 'Heavy Hoof Kick (Natural)',
      era: 'natural',
      category: 'natural',
      grip: '2h',
      massKg: 10.5,
      lengthM: 0.75,
      balancePct: 0.65,
      reachMinM: 0.35,
      reachMaxM: 1.75,
      parryRating: 0.20,
      swing: { damageType: 'blunt', edgeWidthMm: 42, contactLenCm: 11.0, bevelDeg: 165, effMassRatio: 0.98, extraBodyKg: 48.0 },
      thrust: { damageType: 'blunt', tipAreaMm2: 3200, taperDeg: 170, effMassRatio: 0.98, extraBodyKg: 58.0 }
    }
  ],
  shields: [
    {
      id: 'shd_none',
      name: 'None (No Shield)',
      era: 'all',
      widthCm: 0,
      heightCm: 0,
      massKg: 0,
      thicknessMm: 0,
      material: 'none',
      parryBonus: 0,
      passiveCoverFrac: 0,
      cutDefeatJ: 0,
      pierceDefeatJ: 0,
      bluntDamping: 0
    },
    {
      id: 'shd_riot',
      name: 'Polycarbonate Riot Shield (Modern)',
      era: 'modern',
      widthCm: 52,
      heightCm: 92,
      massKg: 3.2,
      thicknessMm: 4.5,
      material: 'ballistic_glass',
      parryBonus: 0.30,
      passiveCoverFrac: 0.46,
      cutDefeatJ: 600,
      pierceDefeatJ: 400,
      bluntDamping: 0.65
    },
    {
      id: 'shd_ballistic',
      name: 'NIJ IIIA Entry Ballistic Shield (Modern)',
      era: 'modern',
      widthCm: 50,
      heightCm: 86,
      massKg: 9.5,
      thicknessMm: 16,
      material: 'mild_steel',
      parryBonus: 0.24,
      passiveCoverFrac: 0.44,
      cutDefeatJ: 1200,
      pierceDefeatJ: 900,
      bluntDamping: 0.82
    }
  ],
  armors: buildDefaultArmorArray()
};

export function isProtectedDataEntry(targetKey, item) {
  if (!item) return false;
  if (targetKey === 'meleeWeapons') {
    return (
      item.id === 'mwpn_unarmed' ||
      item.category === 'unarmed' ||
      item.category === 'natural' ||
      item.era === 'natural' ||
      String(item.id || '').startsWith('mwpn_nat_')
    );
  }
  if (targetKey === 'shields') {
    return item.id === 'shd_none';
  }
  return false;
}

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
    const species = normalizeSpeciesKey(c.species);
    const spSpec = getSpeciesSpec(species);
    const posture = normalizePostureForSpecies(species, c.posture || 'Standing');
    const stance = spSpec.isAnimal
      ? 'auto'
      : (HUMAN_STANCE_PRESETS[c.stance] ? c.stance : 'auto');
    const canShoot = spSpec.canShoot && c.canShoot !== false;
    return Object.assign({}, c, {
      species,
      stance,
      canShoot,
      posture,
      heightCm: Number.isFinite(c.heightCm) && c.heightCm > 0 ? c.heightCm : spSpec.defaultHeightCm,
      massKg: Number.isFinite(c.massKg) && c.massKg > 0 ? c.massKg : spSpec.defaultMassKg,
      skill: Number.isFinite(c.skill) ? c.skill : spSpec.defaultSkill,
      marksmanship: Number.isFinite(c.marksmanship) ? Math.min(10, Math.max(1, c.marksmanship)) : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.marksmanship ?? (spSpec.isAnimal ? (spSpec.defaultMarksmanship ?? 1) : (Number.isFinite(c.skill) ? c.skill : (spSpec.defaultMarksmanship ?? 5)))),
      archerySkill: Number.isFinite(c.archerySkill) ? c.archerySkill : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.archerySkill ?? (spSpec.isAnimal ? (spSpec.defaultArcherySkill ?? 1) : (Number.isFinite(c.skill) ? c.skill : (spSpec.defaultArcherySkill ?? 5)))),
      meleeSkill: Number.isFinite(c.meleeSkill) ? c.meleeSkill : (Number.isFinite(c.skill) ? c.skill : spSpec.defaultMeleeSkill),
      throwSkill: Number.isFinite(c.throwSkill) ? c.throwSkill : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.throwSkill ?? (spSpec.isAnimal ? (spSpec.defaultThrowSkill ?? 1) : (Number.isFinite(c.skill) ? c.skill : (spSpec.defaultThrowSkill ?? 5)))),
      strength: Number.isFinite(c.strength) ? c.strength : spSpec.defaultStrength,
      agility: Number.isFinite(c.agility) ? c.agility : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.agility ?? spSpec.defaultAgility ?? 5),
      endurance: Number.isFinite(c.endurance) ? Math.min(10, Math.max(1, c.endurance)) : (DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id)?.endurance ?? spSpec.defaultEndurance ?? 5),
      zeroRangeM: Number.isFinite(c.zeroRangeM) ? c.zeroRangeM : 50,
      weaponId: canShoot ? (c.weaponId || null) : null,
      ammoId: canShoot ? (c.ammoId || null) : null,
      ammoInMag: (() => {
        const wId = canShoot ? (c.weaponId || null) : null;
        if (!canShoot || !wId) return null;
        if (Number.isFinite(c.ammoInMag)) return Math.max(0, Math.round(c.ammoInMag));
        const wpn = (merged.weapons || []).find((w) => w.id === wId);
        if (wpn && Number.isFinite(wpn.magCapacity)) return Math.max(0, Math.round(wpn.magCapacity));
        const defChar = DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id);
        return defChar && Number.isFinite(defChar.ammoInMag) ? defChar.ammoInMag : 30;
      })(),
      meleeWeaponId: c.meleeWeaponId || spSpec.defaultMeleeWeaponId || 'mwpn_combat_knife',
      shieldId: spSpec.canUseShield ? (c.shieldId || 'shd_none') : 'shd_none',
      muzzleDevice: canShoot ? (MUZZLE_DEVICE_PRESETS[c.muzzleDevice] ? c.muzzleDevice : 'none') : 'none',
      weaponOptic: canShoot ? (WEAPON_OPTIC_PRESETS[c.weaponOptic] ? c.weaponOptic : 'standard') : 'standard',
      stockMod: canShoot ? (STOCK_PRESETS[c.stockMod] ? c.stockMod : 'standard') : 'standard',
      gripMod: canShoot ? (GRIP_PRESETS[c.gripMod] ? c.gripMod : 'standard') : 'standard',
      underbarrel: canShoot ? (UNDERBARREL_PRESETS[c.underbarrel] ? c.underbarrel : 'none') : 'none',
      glAmmoId: (() => {
        if (!canShoot) return null;
        if (c.glAmmoId && (merged.explosives || DEFAULT_DATABASE.explosives).some((e) => e.id === c.glAmmoId)) {
          return c.glAmmoId;
        }
        if (c.underbarrel === 'ubgl_gp25') return 'exp_vog25';
        if (c.underbarrel === 'ubgl_m203') return 'exp_40mm_he';
        const wpn = (merged.weapons || []).find((w) => w.id === c.weaponId);
        if (wpn && wpn.weaponCategory === 'launcher') {
          return wpn.launcherCaliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
        }
        return null;
      })(),
      glRoundsLeft: (() => {
        if (!canShoot) return 0;
        const ub = UNDERBARREL_PRESETS[c.underbarrel];
        if (ub && ub.glSpec) {
          return Number.isFinite(c.glRoundsLeft) ? Math.max(0, Math.round(c.glRoundsLeft)) : (ub.glSpec.magCapacity || 1);
        }
        return Number.isFinite(c.glRoundsLeft) ? Math.max(0, Math.round(c.glRoundsLeft)) : 0;
      })(),
      bipodDeployed: typeof c.bipodDeployed === 'boolean' ? c.bipodDeployed : null,
      choke: canShoot ? (c.choke || 'none') : 'none',
      bodyArmor: spSpec.isAnimal ? (c.bodyArmor || 'none') : (c.bodyArmor || 'none'),
      helmet: spSpec.isAnimal ? 'none' : (c.helmet || 'none'),
      visionOptic: spSpec.isAnimal ? 'none' : (c.visionOptic || 'none'),
      inventory: normalizeInventoryList(c.inventory),
      actionQueue: Array.isArray(c.actionQueue) ? c.actionQueue : [],
      moveQueue: normalizeMoveQueue(c.moveQueue),
      decision: normalizeDecisionState(c.decision),
      firingSolution: canShoot ? normalizeFiringSolution(c.firingSolution) : null,
      medical: normalizeMedicalState(c.medical, c),
      meleePrep: c.meleePrep && typeof c.meleePrep === 'object' && ['seme', 'tame', 'bind', 'step'].includes(c.meleePrep.type)
        ? {
            type: c.meleePrep.type,
            targetId: c.meleePrep.targetId || null,
            expiresAtClockSec: Number.isFinite(c.meleePrep.expiresAtClockSec) ? c.meleePrep.expiresAtClockSec : 999999
          }
        : null,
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
    ballistics: ui.ballistics !== undefined ? Boolean(ui.ballistics) : defUi.ballistics,
    cardMode: ui.cardMode === 'all' ? 'all' : 'selected',
    cardDetailsOpen: ui.cardDetailsOpen !== undefined ? Boolean(ui.cardDetailsOpen) : defUi.cardDetailsOpen,
    workbenchAdvanced: ui.workbenchAdvanced !== undefined ? Boolean(ui.workbenchAdvanced) : defUi.workbenchAdvanced,
    timelineCollapsed: ui.timelineCollapsed !== undefined ? Boolean(ui.timelineCollapsed) : defUi.timelineCollapsed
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
  const defEnv = DEFAULT_DATABASE.environment;
  const rawEnv = merged.environment && typeof merged.environment === 'object' ? merged.environment : {};
  const validLights = ['daylight', 'twilight', 'starlight', 'pitch_dark'];
  merged.environment = {
    tempC: Number.isFinite(rawEnv.tempC) ? rawEnv.tempC : defEnv.tempC,
    pressureHpa: Number.isFinite(rawEnv.pressureHpa) ? rawEnv.pressureHpa : defEnv.pressureHpa,
    humidityPct: Number.isFinite(rawEnv.humidityPct) ? rawEnv.humidityPct : defEnv.humidityPct,
    windSpeedMs: Number.isFinite(rawEnv.windSpeedMs) ? Math.max(0, rawEnv.windSpeedMs) : defEnv.windSpeedMs,
    windDirDeg: Number.isFinite(rawEnv.windDirDeg) ? rawEnv.windDirDeg : defEnv.windDirDeg,
    latitudeDeg: Number.isFinite(rawEnv.latitudeDeg) ? rawEnv.latitudeDeg : defEnv.latitudeDeg,
    visibilityM: Number.isFinite(rawEnv.visibilityM) ? Math.min(10000, Math.max(1, rawEnv.visibilityM)) : defEnv.visibilityM,
    ambientLight: validLights.includes(rawEnv.ambientLight) ? rawEnv.ambientLight : defEnv.ambientLight
  };
  merged.environments = (Array.isArray(merged.environments) && merged.environments.length > 0
    ? merged.environments
    : structuredClone(DEFAULT_DATABASE.environments)
  ).map((en) => Object.assign({}, en, {
    visibilityM: Number.isFinite(en.visibilityM) ? Math.min(10000, Math.max(1, en.visibilityM)) : 5000,
    ambientLight: validLights.includes(en.ambientLight) ? en.ambientLight : 'daylight'
  }));

  const drawDef = mp.drawDefaults && typeof mp.drawDefaults === 'object' ? mp.drawDefaults : {};
  const smokeDrawDef = mp.smokeDrawDefaults && typeof mp.smokeDrawDefaults === 'object' ? mp.smokeDrawDefaults : {};
  const terrainDrawDef = mp.terrainDrawDefaults && typeof mp.terrainDrawDefaults === 'object' ? mp.terrainDrawDefaults : {};
  const rawSmoke = Array.isArray(mp.smokeClouds) ? mp.smokeClouds : [];
  const normSmoke = rawSmoke.map((sc, idx) => ({
    id: sc.id || ('smk_' + (idx + 1)),
    label: sc.label || 'Smoke Cloud',
    xM: Number.isFinite(sc.xM) ? sc.xM : 0,
    yM: Number.isFinite(sc.yM) ? sc.yM : 0,
    zM: Number.isFinite(sc.zM) ? sc.zM : 0,
    preset: ['light', 'tactical', 'dense'].includes(sc.preset) ? sc.preset : 'tactical',
    baseRadiusM: Number.isFinite(sc.baseRadiusM) ? Math.min(28, Math.max(1.5, sc.baseRadiusM)) : 5.5,
    peakDensity: Number.isFinite(sc.peakDensity) && sc.peakDensity > 0 ? sc.peakDensity : 0.72,
    durationSec: Number.isFinite(sc.durationSec) && sc.durationSec > 0 ? sc.durationSec : 0,
    ageSec: Number.isFinite(sc.ageSec) ? Math.max(0, sc.ageSec) : 0,
    fadeOutSec: Number.isFinite(sc.fadeOutSec) ? Math.max(2, sc.fadeOutSec) : 12,
    rampUpSec: Number.isFinite(sc.rampUpSec) ? Math.max(0.1, sc.rampUpSec) : 7.0,
    color: sc.color || '#cbd5e1',
    irBlocking: Boolean(sc.irBlocking),
    isGmManual: Boolean(sc.isGmManual),
    sourceExplosiveId: sc.sourceExplosiveId || null,
    dissipated: Boolean(sc.dissipated)
  }));
  merged.map = {
    viewCenterX: Number.isFinite(mp.viewCenterX) ? mp.viewCenterX : defMap.viewCenterX,
    viewCenterY: Number.isFinite(mp.viewCenterY) ? mp.viewCenterY : defMap.viewCenterY,
    viewWidthM: Number.isFinite(mp.viewWidthM) ? Math.min(300, Math.max(6, mp.viewWidthM)) : defMap.viewWidthM,
    syncGeometry: mp.syncGeometry !== undefined ? Boolean(mp.syncGeometry) : defMap.syncGeometry,
    selectedCombatantId: mp.selectedCombatantId !== undefined ? mp.selectedCombatantId : (merged.combatants.at(0)?.id || null),
    selectedObstacleId: mp.selectedObstacleId || null,
    selectedSmokeId: mp.selectedSmokeId || null,
    selectedTerrainId: mp.selectedTerrainId || null,
    tool: ['wall', 'smoke', 'terrain', 'grenade_aim', 'move'].includes(mp.tool) ? mp.tool : 'select',
    movePace: ['walk', 'tactical', 'sprint'].includes(mp.movePace) ? mp.movePace : 'tactical',
    moveAutoFace: mp.moveAutoFace !== undefined ? Boolean(mp.moveAutoFace) : true,
    decisionContext: ['replan', 'continuation', 'surprise', 'none'].includes(mp.decisionContext) ? mp.decisionContext : 'replan',
    drawDefaults: {
      material: drawDef.material || defMap.drawDefaults.material,
      thicknessMm: Number.isFinite(drawDef.thicknessMm) ? drawDef.thicknessMm : defMap.drawDefaults.thicknessMm,
      heightTier: ['low', 'medium', 'high'].includes(drawDef.heightTier) ? drawDef.heightTier : defMap.drawDefaults.heightTier
    },
    smokeDrawDefaults: {
      preset: ['light', 'tactical', 'dense'].includes(smokeDrawDef.preset) ? smokeDrawDef.preset : 'tactical',
      radiusM: Number.isFinite(smokeDrawDef.radiusM) ? Math.min(25, Math.max(1.5, smokeDrawDef.radiusM)) : 5.5,
      durationSec: Number.isFinite(smokeDrawDef.durationSec) ? Math.max(0, smokeDrawDef.durationSec) : 0,
      color: smokeDrawDef.color || '#cbd5e1',
      irBlocking: Boolean(smokeDrawDef.irBlocking)
    },
    terrainDrawDefaults: {
      type: TERRAIN_PRESETS[terrainDrawDef.type] ? terrainDrawDef.type : 'mud',
      radiusM: Number.isFinite(terrainDrawDef.radiusM) ? Math.min(15, Math.max(0.5, terrainDrawDef.radiusM)) : 2.5
    },
    activeExplosives: Array.isArray(mp.activeExplosives) ? mp.activeExplosives : [],
    activeBullets: Array.isArray(mp.activeBullets) ? mp.activeBullets : [],
    smokeClouds: normSmoke,
    terrainFeatures: normalizeTerrainFeaturesList(mp.terrainFeatures),
    obstacles: normObstacles
  };
  merged.weapons = (merged.weapons || []).map((w) => {
    const cat = ['firearm', 'bow', 'crossbow', 'launcher'].includes(w.weaponCategory) ? w.weaponCategory : 'firearm';
    const isArch = cat === 'bow' || cat === 'crossbow';
    const isLauncher = cat === 'launcher';
    const clean = Object.assign({}, w, {
      weaponCategory: cat,
      hands: (w.hands === 1 || w.hands === 2) ? w.hands : undefined,
      accuracyMoa: Number.isFinite(w.accuracyMoa) ? w.accuracyMoa : (isLauncher ? 9.5 : isArch ? 4.5 : 2.0),
      barrelLengthMm: Number.isFinite(w.barrelLengthMm) ? w.barrelLengthMm : (isLauncher ? 356 : isArch ? 800 : 508),
      massKg: Number.isFinite(w.massKg) ? w.massKg : (isLauncher ? 2.93 : isArch ? 1.8 : 3.8),
      cyclicRpm: Number.isFinite(w.cyclicRpm) ? w.cyclicRpm : (isLauncher ? 25 : isArch ? 20 : 600),
      magCapacity: Number.isFinite(w.magCapacity) && w.magCapacity >= 0 ? Math.round(w.magCapacity) : (isLauncher || isArch ? 1 : 30)
    });
    if (isLauncher) {
      clean.launcherCaliber = ['40x46', 'vog25', '40x53'].includes(w.launcherCaliber) ? w.launcherCaliber : '40x46';
    }
    if (isArch) {
      clean.bowProfile = ['longbow', 'recurve', 'compound', 'crossbow'].includes(w.bowProfile)
        ? w.bowProfile
        : (cat === 'crossbow' ? 'crossbow' : 'recurve');
      clean.drawWeightLbs = Number.isFinite(w.drawWeightLbs) && w.drawWeightLbs > 0 ? w.drawWeightLbs : (cat === 'crossbow' ? 185 : 70);
      clean.drawLengthIn = Number.isFinite(w.drawLengthIn) && w.drawLengthIn > 0 ? w.drawLengthIn : (cat === 'crossbow' ? 15.0 : 29.0);
      clean.braceHeightIn = Number.isFinite(w.braceHeightIn) && w.braceHeightIn > 0 ? w.braceHeightIn : (cat === 'crossbow' ? 4.5 : 6.5);
      clean.bowEfficiency = Number.isFinite(w.bowEfficiency) ? Math.min(0.94, Math.max(0.45, w.bowEfficiency)) : 0.78;
      clean.virtualMassGrains = Number.isFinite(w.virtualMassGrains) && w.virtualMassGrains >= 20 ? w.virtualMassGrains : (cat === 'crossbow' ? 380 : 220);
    }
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
      patternModifier: Number.isFinite(a.patternModifier) ? Math.max(0.1, a.patternModifier) : 1.0,
      tipAreaMm2: Number.isFinite(a.tipAreaMm2) ? Math.max(1.0, a.tipAreaMm2) : undefined,
      bladeWidthMm: Number.isFinite(a.bladeWidthMm) ? Math.max(2.0, a.bladeWidthMm) : undefined
    })
  );
  merged.explosives = (Array.isArray(parsed?.explosives)
    ? merged.explosives
    : structuredClone(DEFAULT_DATABASE.explosives)
  ).map((ex) => Object.assign({}, ex, {
    category: ex.category || 'frag',
    delivery: ex.delivery === 'launcher' ? 'launcher' : 'thrown',
    launcherCaliber: ex.delivery === 'launcher'
      ? (['40x46', 'vog25', '40x53'].includes(ex.launcherCaliber) ? ex.launcherCaliber : '40x46')
      : '40x46',
    muzzleVelMs: Number.isFinite(ex.muzzleVelMs) ? Math.max(20, ex.muzzleVelMs) : 76,
    projMassG: Number.isFinite(ex.projMassG) ? Math.max(40, ex.projMassG) : (Number.isFinite(ex.totalMassG) ? Math.max(40, ex.totalMassG * 0.78) : 180),
    armingDistM: Number.isFinite(ex.armingDistM) ? Math.max(0, ex.armingDistM) : 14,
    detonateOnImpact: ex.detonateOnImpact !== undefined ? Boolean(ex.detonateOnImpact) : ex.delivery === 'launcher',
    bounceAirburstHeightM: Number.isFinite(ex.bounceAirburstHeightM) ? Math.max(0, ex.bounceAirburstHeightM) : 0,
    shapedChargePenMm: Number.isFinite(ex.shapedChargePenMm) ? Math.max(0, ex.shapedChargePenMm) : 0,
    totalMassG: Number.isFinite(ex.totalMassG) ? ex.totalMassG : 400,
    fillerMassG: Number.isFinite(ex.fillerMassG) ? ex.fillerMassG : 180,
    tntEquiv: Number.isFinite(ex.tntEquiv) ? ex.tntEquiv : 1.0,
    caseMassG: Number.isFinite(ex.caseMassG) ? ex.caseMassG : 200,
    fragCount: Number.isFinite(ex.fragCount) ? Math.max(0, Math.round(ex.fragCount)) : 0,
    fragMeanGrains: Number.isFinite(ex.fragMeanGrains) ? Math.max(0, ex.fragMeanGrains) : 2.0,
    gurneyConstMs: Number.isFinite(ex.gurneyConstMs) ? ex.gurneyConstMs : 2500,
    fuseSec: Number.isFinite(ex.fuseSec) ? Math.max(0.1, ex.fuseSec) : 4.0,
    diameterMm: Number.isFinite(ex.diameterMm) ? Math.max(10, ex.diameterMm) : 60,
    restitution: Number.isFinite(ex.restitution) ? Math.min(0.8, Math.max(0.05, ex.restitution)) : 0.35,
    splashRadiusM: Number.isFinite(ex.splashRadiusM) ? Math.max(0.5, ex.splashRadiusM) : 2.8,
    burnDurationSec: Number.isFinite(ex.burnDurationSec) ? Math.max(1, ex.burnDurationSec) : 45,
    heatFluxKwM2: Number.isFinite(ex.heatFluxKwM2) ? Math.max(5, ex.heatFluxKwM2) : 75,
    smokeRadiusM: Number.isFinite(ex.smokeRadiusM) ? Math.max(1.5, ex.smokeRadiusM) : 5.5,
    smokeDurationSec: Number.isFinite(ex.smokeDurationSec) ? Math.max(5, ex.smokeDurationSec) : 60,
    smokeDensity: Number.isFinite(ex.smokeDensity) ? Math.max(0.1, ex.smokeDensity) : 0.82,
    smokeColor: ex.smokeColor || '#cbd5e1'
  }));
  merged.showAnatomy = Boolean(merged.showAnatomy);
  merged.simMode = ['direct', 'explosive', 'melee'].includes(merged.simMode) ? merged.simMode : 'full';
  merged.meleeWeapons = (Array.isArray(merged.meleeWeapons) && merged.meleeWeapons.length > 0
    ? merged.meleeWeapons
    : structuredClone(DEFAULT_DATABASE.meleeWeapons)
  ).map((mw) => Object.assign({}, mw, {
    era: mw.era || 'modern',
    category: mw.category || 'blade_short',
    grip: ['1h', '2h', '1h_2h'].includes(mw.grip) ? mw.grip : '1h',
    massKg: Number.isFinite(mw.massKg) ? Math.max(0.05, mw.massKg) : 0.6,
    lengthM: Number.isFinite(mw.lengthM) ? Math.max(0.05, mw.lengthM) : 0.4,
    balancePct: Number.isFinite(mw.balancePct) ? Math.min(0.95, Math.max(0.1, mw.balancePct)) : 0.5,
    reachMinM: Number.isFinite(mw.reachMinM) ? Math.max(0.1, mw.reachMinM) : 0.2,
    reachMaxM: Number.isFinite(mw.reachMaxM) ? Math.max(0.4, mw.reachMaxM) : 1.2,
    parryRating: Number.isFinite(mw.parryRating) ? Math.max(0.1, mw.parryRating) : 0.6,
    swing: mw.swing && typeof mw.swing === 'object' ? Object.assign({}, mw.swing) : null,
    thrust: mw.thrust && typeof mw.thrust === 'object' ? Object.assign({}, mw.thrust) : null
  }));
  merged.shields = (Array.isArray(merged.shields) && merged.shields.length > 0
    ? merged.shields
    : structuredClone(DEFAULT_DATABASE.shields)
  ).map((sh) => Object.assign({}, sh, {
    era: sh.era || 'modern',
    widthCm: Number.isFinite(sh.widthCm) ? Math.max(0, sh.widthCm) : 0,
    heightCm: Number.isFinite(sh.heightCm) ? Math.max(0, sh.heightCm) : 0,
    massKg: Number.isFinite(sh.massKg) ? Math.max(0, sh.massKg) : 0,
    thicknessMm: Number.isFinite(sh.thicknessMm) ? Math.max(0, sh.thicknessMm) : 0,
    material: sh.material || 'none',
    parryBonus: Number.isFinite(sh.parryBonus) ? Math.max(0, sh.parryBonus) : 0,
    passiveCoverFrac: Number.isFinite(sh.passiveCoverFrac) ? Math.min(0.85, Math.max(0, sh.passiveCoverFrac)) : 0,
    cutDefeatJ: Number.isFinite(sh.cutDefeatJ) ? Math.max(0, sh.cutDefeatJ) : 0,
    pierceDefeatJ: Number.isFinite(sh.pierceDefeatJ) ? Math.max(0, sh.pierceDefeatJ) : 0,
    bluntDamping: Number.isFinite(sh.bluntDamping) ? Math.min(0.95, Math.max(0, sh.bluntDamping)) : 0
  }));
  const defMelee = DEFAULT_DATABASE.meleeStrike;
  const ms = merged.meleeStrike && typeof merged.meleeStrike === 'object' ? merged.meleeStrike : {};
  merged.meleeStrike = {
    attackMode: ['swing', 'thrust'].includes(ms.attackMode) ? ms.attackMode : defMelee.attackMode,
    swingClock: ms.swingClock || defMelee.swingClock,
    xCm: Number.isFinite(ms.xCm) ? ms.xCm : defMelee.xCm,
    yCm: Number.isFinite(ms.yCm) ? ms.yCm : defMelee.yCm,
    telegraph: Number.isFinite(ms.telegraph) ? Math.min(1, Math.max(0, ms.telegraph)) : defMelee.telegraph,
    feint: Boolean(ms.feint),
    prepType: ['seme', 'tame', 'bind', 'step'].includes(ms.prepType) ? ms.prepType : defMelee.prepType,
    defenseMode: ['parry', 'shield', 'dodge', 'none'].includes(ms.defenseMode) ? ms.defenseMode : defMelee.defenseMode,
    d100Atk: Number.isFinite(ms.d100Atk) ? ms.d100Atk : null,
    d100Def: Number.isFinite(ms.d100Def) ? ms.d100Def : null
  };
  const defExp = DEFAULT_DATABASE.explosiveShot;
  const es = merged.explosiveShot && typeof merged.explosiveShot === 'object' ? merged.explosiveShot : {};
  merged.explosiveShot = {
    subMode: ['throw', 'launch', 'place'].includes(es.subMode) ? es.subMode : 'throw',
    arcMode: es.arcMode === 'high' ? 'high' : 'direct',
    glShots: Number.isFinite(es.glShots) ? Math.min(6, Math.max(1, Math.round(es.glShots))) : 1,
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
    hitKind: ['ballistic', 'cut', 'pierce', 'blunt', 'burn'].includes(ds.hitKind) ? ds.hitKind : defDirect.hitKind,
    ammoId: ds.ammoId !== undefined ? ds.ammoId : defDirect.ammoId,
    bulletType: ds.bulletType || defDirect.bulletType,
    massGrains: Number.isFinite(ds.massGrains) ? ds.massGrains : defDirect.massGrains,
    diameterMm: Number.isFinite(ds.diameterMm) ? ds.diameterMm : defDirect.diameterMm,
    lengthMm: Number.isFinite(ds.lengthMm) ? ds.lengthMm : defDirect.lengthMm,
    impactVelocityMs: Number.isFinite(ds.impactVelocityMs) ? ds.impactVelocityMs : defDirect.impactVelocityMs,
    angleOfFallDeg: Number.isFinite(ds.angleOfFallDeg) ? ds.angleOfFallDeg : defDirect.angleOfFallDeg,
    meleePresetId: ds.meleePresetId || '',
    meleeEnergyJ: Number.isFinite(ds.meleeEnergyJ) ? Math.max(1, ds.meleeEnergyJ) : defDirect.meleeEnergyJ,
    meleeImpulseNs: Number.isFinite(ds.meleeImpulseNs) ? Math.max(0.5, ds.meleeImpulseNs) : defDirect.meleeImpulseNs,
    contactLenCm: Number.isFinite(ds.contactLenCm) ? Math.max(1, ds.contactLenCm) : defDirect.contactLenCm,
    bevelDeg: Number.isFinite(ds.bevelDeg) ? Math.max(10, ds.bevelDeg) : defDirect.bevelDeg,
    tipAreaMm2: Number.isFinite(ds.tipAreaMm2) ? Math.max(1, ds.tipAreaMm2) : defDirect.tipAreaMm2,
    taperDeg: Number.isFinite(ds.taperDeg) ? Math.max(8, ds.taperDeg) : defDirect.taperDeg,
    contactAreaCm2: Number.isFinite(ds.contactAreaCm2) ? Math.max(1, ds.contactAreaCm2) : defDirect.contactAreaCm2,
    swingClock: ds.swingClock || defDirect.swingClock,
    burnPresetId: ds.burnPresetId || '',
    burnHeatFluxKwM2: Number.isFinite(ds.burnHeatFluxKwM2) ? Math.max(1, ds.burnHeatFluxKwM2) : defDirect.burnHeatFluxKwM2,
    burnExposureSec: Number.isFinite(ds.burnExposureSec) ? Math.max(0.1, ds.burnExposureSec) : defDirect.burnExposureSec,
    burnCoverage: ['spot', 'region', 'aspect', 'whole_facing', 'custom'].includes(ds.burnCoverage) ? ds.burnCoverage : defDirect.burnCoverage,
    burnCustomTbsaPct: Number.isFinite(ds.burnCustomTbsaPct) ? Math.max(0.5, Math.min(95, ds.burnCustomTbsaPct)) : defDirect.burnCustomTbsaPct,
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
  merged.detectionCalc = normalizeDetectionState(merged.detectionCalc);
  merged.lockpickingCalc = normalizeLockpickingState(merged.lockpickingCalc);
  const prevVersion = Number(parsed && parsed.schemaVersion) || 1;
  if (prevVersion < 27) {
    merged.uiPanels = structuredClone(defUi);
  }
  if (prevVersion < 30) {
    ['wpn_m79', 'wpn_mgl140'].forEach((id) => {
      const defW = DEFAULT_DATABASE.weapons.find((w) => w.id === id);
      if (defW && !merged.weapons.some((w) => w.id === id)) {
        merged.weapons.push(structuredClone(defW));
      }
    });
    ['exp_40mm_he', 'exp_40mm_hedp', 'exp_40mm_smoke', 'exp_40mm_airburst', 'exp_vog25'].forEach((id) => {
      const defEx = DEFAULT_DATABASE.explosives.find((ex) => ex.id === id);
      if (defEx && !merged.explosives.some((ex) => ex.id === id)) {
        merged.explosives.push(structuredClone(defEx));
      }
    });
  }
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
  if (prevVersion < 11) {
    const defMolotov = DEFAULT_DATABASE.explosives.find((e) => e.id === 'exp_molotov');
    if (defMolotov && !merged.explosives.some((e) => e.id === 'exp_molotov')) {
      merged.explosives.push(structuredClone(defMolotov));
    }
  }
  if (prevVersion < 12) {
    ['exp_m18_smoke', 'exp_rdg2_smoke'].forEach((id) => {
      const defSmk = DEFAULT_DATABASE.explosives.find((e) => e.id === id);
      if (defSmk && !merged.explosives.some((e) => e.id === id)) {
        merged.explosives.push(structuredClone(defSmk));
      }
    });
    const envVisDefaults = { env_icao: 5000, env_arid: 2500, env_alpine: 800 };
    merged.environments.forEach((en) => {
      if (envVisDefaults[en.id] && en.visibilityM === 5000) {
        en.visibilityM = envVisDefaults[en.id];
      }
    });
    ['env_light_fog', 'env_dense_fog', 'env_night_dark'].forEach((id) => {
      const defEn = DEFAULT_DATABASE.environments.find((e) => e.id === id);
      if (defEn && !merged.environments.some((e) => e.id === id)) {
        merged.environments.push(structuredClone(defEn));
      }
    });
  }
  if (prevVersion < 13) {
    merged.environments.forEach((en) => {
      if (en.id === 'env_light_fog' || en.id === 'env_dense_fog') {
        en.ambientLight = 'twilight';
      } else if (en.id === 'env_night_dark') {
        const defNight = DEFAULT_DATABASE.environments.find((e) => e.id === 'env_night_dark');
        if (defNight) Object.assign(en, structuredClone(defNight));
      }
    });
    const defStar = DEFAULT_DATABASE.environments.find((e) => e.id === 'env_starlight');
    if (defStar && !merged.environments.some((e) => e.id === 'env_starlight')) {
      merged.environments.push(structuredClone(defStar));
    }
  }
  if (prevVersion < 14) {
    DEFAULT_DATABASE.meleeWeapons
      .filter((mw) => mw.era === 'natural')
      .forEach((natWpn) => {
        if (!merged.meleeWeapons.some((w) => w.id === natWpn.id)) {
          merged.meleeWeapons.push(structuredClone(natWpn));
        }
      });
  }
  if (prevVersion < 17) {
    merged.combatants.forEach((c) => {
      if (!Array.isArray(c.inventory) || c.inventory.length === 0) {
        const defChar = DEFAULT_DATABASE.combatants.find((dc) => dc.id === c.id);
        if (defChar && Array.isArray(defChar.inventory) && defChar.inventory.length > 0) {
          c.inventory = structuredClone(defChar.inventory);
        }
      }
    });
  }
  merged.armors = (Array.isArray(parsed?.armors)
    ? merged.armors
    : buildDefaultArmorArray()
  ).filter((a) => a && a.id && a.id !== 'none').map((a) => Object.assign({}, a, {
    label: a.label || a.name || a.id,
    name: a.name || a.label || a.id,
    slot: a.slot === 'helmet' ? 'helmet' : 'body',
    era: a.era || 'modern',
    massKg: Number.isFinite(a.massKg) ? Math.max(0, a.massKg) : resolveDefaultArmorMassKg(a.id, a.slot === 'helmet' ? 'helmet' : 'body'),
    thicknessMm: Number.isFinite(a.thicknessMm) ? Math.max(0, a.thicknessMm) : 5,
    rho: Number.isFinite(a.rho) ? Math.max(100, a.rho) : 1440,
    ryieldMpa: Number.isFinite(a.ryieldMpa) ? Math.max(10, a.ryieldMpa) : 500,
    spitzerCut: Number.isFinite(a.spitzerCut) ? Math.min(1, Math.max(0.05, a.spitzerCut)) : 0.85,
    apFactor: Number.isFinite(a.apFactor) ? Math.min(1.2, Math.max(0.1, a.apFactor)) : 0.5,
    bfdScale: Number.isFinite(a.bfdScale) ? Math.max(0, a.bfdScale) : 0.4,
    cutDefeatJ: Number.isFinite(a.cutDefeatJ) ? Math.max(0, a.cutDefeatJ) : 150,
    pierceDefeatJ: Number.isFinite(a.pierceDefeatJ) ? Math.max(0, a.pierceDefeatJ) : 100,
    pierceTipFactor: Number.isFinite(a.pierceTipFactor) ? Math.min(1, Math.max(0.1, a.pierceTipFactor)) : 0.85,
    bluntDamping: Number.isFinite(a.bluntDamping) ? Math.min(0.95, Math.max(0, a.bluntDamping)) : 0.35,
    flashAtten: Number.isFinite(a.flashAtten) ? Math.min(0.98, Math.max(0, a.flashAtten)) : 0.75,
    sustainedFactor: Number.isFinite(a.sustainedFactor) ? Math.min(1, Math.max(0.05, a.sustainedFactor)) : 0.35,
    meltRisk: Boolean(a.meltRisk),
    covers: Array.isArray(a.covers) && a.covers.length > 0 ? a.covers.slice() : (a.slot === 'helmet' ? ['Head'] : ['Thorax']),
    color: a.color || '#5b7083'
  }));
  syncArmorCatalog(merged.armors);

  merged.schemaVersion = DEFAULT_DATABASE.schemaVersion;
  return merged;
}

export function loadDatabase() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const def = structuredClone(DEFAULT_DATABASE);
      syncArmorCatalog(def.armors);
      return def;
    }
    const parsed = JSON.parse(raw);
    return normalizeDatabase(parsed);
  } catch (err) {
    console.warn('Failed to parse localStorage database, loading defaults:', err);
    const def = structuredClone(DEFAULT_DATABASE);
    syncArmorCatalog(def.armors);
    return def;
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
  const def = structuredClone(DEFAULT_DATABASE);
  syncArmorCatalog(def.armors);
  return def;
}

export const TRANSFER_CATEGORIES = [
  { key: 'combatants', label: 'Combatants & Animals', defaultLabel: 'No combatants' },
  { key: 'weapons', label: 'Firearms', defaultLabel: 'No firearms' },
  { key: 'ammo', label: 'Ammunition', defaultLabel: 'No ammo' },
  { key: 'meleeWeapons', label: 'Melee & Natural Weapons', defaultLabel: 'No melee weapons' },
  { key: 'shields', label: 'Shields', defaultLabel: 'No shields' },
  { key: 'armors', label: 'Body Armor & Helmets', defaultLabel: 'No armors' },
  { key: 'explosives', label: 'Explosives, Molotov & Smoke', defaultLabel: 'No explosives' },
  { key: 'environments', label: 'Environment Presets', defaultLabel: 'No environment presets' }
];

const SCENE_FIELDS = [
  'clock', 'shooterId', 'targetId', 'sightMode', 'targetAspect', 'showAnatomy',
  'simMode', 'environment', 'uiPanels', 'map', 'meleeStrike', 'explosiveShot',
  'directShot', 'aimPoint', 'terminalOverrides', 'terminalOverridesByCombatant'
];

export function buildFilteredExportPayload(db, selection = {}) {
  const payload = {
    schemaVersion: db.schemaVersion || DEFAULT_DATABASE.schemaVersion,
    exportKind: 'tactsim_filtered',
    exportedAt: new Date().toISOString()
  };

  const selectedIdsMap = selection.selectedIdsByCategory || {};
  TRANSFER_CATEGORIES.forEach(({ key }) => {
    const idSet = selectedIdsMap[key];
    const items = Array.isArray(db[key]) ? db[key] : [];
    if (idSet instanceof Set) {
      if (idSet.size > 0) {
        payload[key] = structuredClone(items.filter((item) => idSet.has(item.id)));
      }
    } else if (Array.isArray(idSet)) {
      if (idSet.length > 0) {
        const s = new Set(idSet);
        payload[key] = structuredClone(items.filter((item) => s.has(item.id)));
      }
    } else if (selection.includeAll !== false) {
      payload[key] = structuredClone(items);
    }
  });

  if (selection.includeScene) {
    SCENE_FIELDS.forEach((field) => {
      if (db[field] !== undefined) {
        payload[field] = structuredClone(db[field]);
      }
    });
  }

  return payload;
}

export function exportFilteredDatabaseToJson(db, selection = {}, filenamePrefix = '') {
  const payload = buildFilteredExportPayload(db, selection);
  const cleanPrefix = (filenamePrefix || 'ballistica-ttrpg')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'ballistica-ttrpg';
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = cleanPrefix + '-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  return payload;
}

export function exportDatabaseToJson(db) {
  return exportFilteredDatabaseToJson(db, { includeAll: true, includeScene: true }, 'ballistica-ttrpg');
}

export function inspectImportPayload(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JSON structure.');
  }
  const hasAnyCategory = TRANSFER_CATEGORIES.some(({ key }) => Array.isArray(parsed[key]) && parsed[key].length > 0);
  const hasScene = SCENE_FIELDS.some((k) => parsed[k] !== undefined && ['environment', 'map', 'clock', 'shooterId', 'targetId', 'terminalOverridesByCombatant'].includes(k));
  if (!hasAnyCategory && !hasScene) {
    throw new Error('JSON contains no recognized TactSim categories or scene data.');
  }

  const normalized = normalizeDatabase(parsed);
  const categories = {};
  TRANSFER_CATEGORIES.forEach(({ key }) => {
    if (Array.isArray(parsed[key])) {
      const rawIds = new Set(parsed[key].map((it) => it && it.id).filter(Boolean));
      categories[key] = normalized[key].filter((item, idx) => rawIds.size > 0 ? rawIds.has(item.id) : idx < parsed[key].length);
    } else {
      categories[key] = [];
    }
  });

  return {
    raw: parsed,
    normalized,
    categories,
    hasScene,
    schemaVersion: Number(parsed.schemaVersion) || 1
  };
}

export function parseJsonImportFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        resolve(inspectImportPayload(parsed));
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export function mergeImportedDatabase(currentDb, inspected, options = {}) {
  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  const conflictPolicy = ['overwrite', 'skip', 'copy'].includes(options.conflictPolicy)
    ? options.conflictPolicy
    : 'overwrite';
  const selectedIdsMap = options.selectedIdsByCategory || {};

  if (mode === 'replace') {
    const replacedSource = structuredClone(inspected.raw);
    TRANSFER_CATEGORIES.forEach(({ key }) => {
      const idSet = selectedIdsMap[key];
      if (Array.isArray(inspected.categories[key]) && inspected.categories[key].length > 0) {
        if (idSet instanceof Set || Array.isArray(idSet)) {
          const s = idSet instanceof Set ? idSet : new Set(idSet);
          replacedSource[key] = structuredClone(inspected.categories[key].filter((it) => s.has(it.id)));
        }
      }
    });
    if (options.includeScene === false) {
      SCENE_FIELDS.forEach((f) => delete replacedSource[f]);
    }
    return normalizeDatabase(replacedSource);
  }

  // Merge selected categories into currentDb
  const nextDb = structuredClone(currentDb);
  const idRemap = {};
  TRANSFER_CATEGORIES.forEach(({ key }) => {
    idRemap[key] = new Map();
    const available = inspected.categories[key] || [];
    if (available.length === 0) return;

    const rawSel = selectedIdsMap[key];
    const selSet = rawSel instanceof Set ? rawSel : Array.isArray(rawSel) ? new Set(rawSel) : null;
    const toImport = selSet ? available.filter((it) => selSet.has(it.id)) : available;
    if (toImport.length === 0) return;

    if (!Array.isArray(nextDb[key])) nextDb[key] = [];
    const existingList = nextDb[key];

    toImport.forEach((item) => {
      const copyItem = structuredClone(item);
      const existingIdx = existingList.findIndex((e) => e.id === copyItem.id);
      if (existingIdx === -1) {
        existingList.push(copyItem);
      } else if (conflictPolicy === 'overwrite') {
        existingList[existingIdx] = copyItem;
      } else if (conflictPolicy === 'copy') {
        let suffix = 2;
        let newId = copyItem.id + '_imp_' + suffix;
        while (existingList.some((e) => e.id === newId)) {
          suffix++;
          newId = copyItem.id + '_imp_' + suffix;
        }
        idRemap[key].set(copyItem.id, newId);
        copyItem.id = newId;
        if (copyItem.name) copyItem.name = copyItem.name + ' (Copy)';
        if (copyItem.label) copyItem.label = copyItem.label + ' (Copy)';
        existingList.push(copyItem);
      }
      // conflictPolicy === 'skip' -> keep existing entry untouched
    });
  });

  // Remap gear references on newly copied combatants if both gear & combatant were copied
  if (idRemap.combatants.size > 0) {
    idRemap.combatants.forEach((newCid) => {
      const c = nextDb.combatants.find((x) => x.id === newCid);
      if (!c) return;
      if (c.weaponId && idRemap.weapons.has(c.weaponId)) c.weaponId = idRemap.weapons.get(c.weaponId);
      if (c.ammoId && idRemap.ammo.has(c.ammoId)) c.ammoId = idRemap.ammo.get(c.ammoId);
      if (c.meleeWeaponId && idRemap.meleeWeapons.has(c.meleeWeaponId)) c.meleeWeaponId = idRemap.meleeWeapons.get(c.meleeWeaponId);
      if (c.shieldId && idRemap.shields.has(c.shieldId)) c.shieldId = idRemap.shields.get(c.shieldId);
      if (c.bodyArmor && idRemap.armors.has(c.bodyArmor)) c.bodyArmor = idRemap.armors.get(c.bodyArmor);
      if (c.helmet && idRemap.armors.has(c.helmet)) c.helmet = idRemap.armors.get(c.helmet);
    });
  }

  if (options.includeScene && inspected.hasScene) {
    const raw = inspected.raw;
    SCENE_FIELDS.forEach((field) => {
      if (raw[field] !== undefined) {
        nextDb[field] = structuredClone(raw[field]);
      }
    });
  }

  // Ensure shooterId/targetId always point to valid combatants
  const validCids = new Set((nextDb.combatants || []).map((c) => c.id));
  if (!validCids.has(nextDb.shooterId)) nextDb.shooterId = nextDb.combatants[0]?.id || null;
  if (!validCids.has(nextDb.targetId)) nextDb.targetId = nextDb.combatants[1]?.id || nextDb.combatants[0]?.id || null;

  return normalizeDatabase(nextDb);
}

export function importDatabaseFromFile(file) {
  return parseJsonImportFile(file).then((inspected) => inspected.normalized);
}
