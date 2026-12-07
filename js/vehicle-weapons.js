/**
 * Vehicle Weapons, Heavy Ordnance, Armor Penetration (RHAe/ERA/Composite), Spall & Cook-Off Solver (zero DOM).
 * Covers Small Arms -> HMG (.50/14.5mm) -> Autocannons (25/30mm) -> Tank Cannons (105/120/125mm)
 * -> ATGMs (TOW-2A/Kornet) -> Artillery HE (155mm), sharing physical SI units with `js/ballistics.js`.
 */

import { computeBlastOverpressureKpa } from './explosives.js';

function computeReflectedBlastKpa(tntEqKg, distM) {
  const incidentKpa = computeBlastOverpressureKpa(
    { fillerMassG: Math.max(5, tntEqKg * 1000), tntEquiv: 1.0 },
    { zM: 0.2 },
    distM
  );
  // Rigid hull normal reflection boost (~2.0x weak wave, up to ~2.8x strong shock)
  const reflMult = incidentKpa > 100 ? 2.6 : 2.1;
  return { incidentOverpressureKpa: incidentKpa, reflectedOverpressureKpa: incidentKpa * reflMult };
}

const DEG_TO_RAD = Math.PI / 180;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

function round2(v) {
  return Math.round((Number(v) || 0) * 100) / 100;
}

export const VEHICLE_ARMOR_MATERIALS = {
  auto_steel: { key: 'auto_steel', label: 'Automotive Sheet Steel', rhaeKe: 0.72, rhaeCe: 0.65, spallFactor: 0.25, brittle: false },
  tempered_glass: { key: 'tempered_glass', label: 'Tempered Auto Glass', rhaeKe: 0.12, rhaeCe: 0.12, spallFactor: 0.55, brittle: true },
  ballistic_glass: { key: 'ballistic_glass', label: 'Laminated Ballistic Glass', rhaeKe: 0.36, rhaeCe: 0.34, spallFactor: 0.30, brittle: false },
  aluminum_5083: { key: 'aluminum_5083', label: '5083 Aluminum Armor (IFV/APC)', rhaeKe: 0.48, rhaeCe: 0.45, spallFactor: 1.15, brittle: true },
  rha_steel: { key: 'rha_steel', label: 'Rolled Homogeneous Armor (RHA)', rhaeKe: 1.00, rhaeCe: 1.00, spallFactor: 1.00, brittle: false },
  hh_steel: { key: 'hh_steel', label: 'High-Hardness Armor Steel', rhaeKe: 1.18, rhaeCe: 1.05, spallFactor: 1.30, brittle: true },
  composite_chobham: { key: 'composite_chobham', label: 'Composite / Ceramic Matrix', rhaeKe: 1.25, rhaeCe: 1.85, spallFactor: 0.65, brittle: false }
};

export const VEHICLE_AMMO = {
  // 7.62x51mm Coaxial
  ammo_762_m80: {
    key: 'ammo_762_m80',
    label: '7.62x51mm M80 FMJ',
    kind: 'ke',
    caliberMm: 7.82,
    massKg: 0.0095,
    muzzleVelMs: 838,
    dragDecelPerM: 0.00088,
    pen0Mm: 10.5,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 68
  },
  ammo_762_m993: {
    key: 'ammo_762_m993',
    label: '7.62x51mm M993 WC-AP',
    kind: 'ke',
    caliberMm: 7.82,
    massKg: 0.0082,
    muzzleVelMs: 910,
    dragDecelPerM: 0.00072,
    pen0Mm: 22.0,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 74
  },
  // .50 BMG M2HB
  ammo_50_m8_api: {
    key: 'ammo_50_m8_api',
    label: '.50 BMG M8 API (Armor-Piercing Incendiary)',
    kind: 'ke',
    caliberMm: 12.95,
    massKg: 0.0403,
    muzzleVelMs: 887,
    dragDecelPerM: 0.00054,
    pen0Mm: 27.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0.004,
    ricochetDeg: 74
  },
  ammo_50_slap: {
    key: 'ammo_50_slap',
    label: '.50 BMG M903 SLAP-T (Tungsten Sabot)',
    kind: 'apfsds',
    caliberMm: 7.62,
    massKg: 0.023,
    muzzleVelMs: 1219,
    dragDecelPerM: 0.00038,
    pen0Mm: 38.0,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 78
  },
  // 14.5x114mm KPVT
  ammo_145_b32: {
    key: 'ammo_145_b32',
    label: '14.5x114mm B-32 API',
    kind: 'ke',
    caliberMm: 14.9,
    massKg: 0.064,
    muzzleVelMs: 980,
    dragDecelPerM: 0.00046,
    pen0Mm: 42.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0.006,
    ricochetDeg: 75
  },
  // 40mm Mk19 HEDP
  ammo_40_m430_hedp: {
    key: 'ammo_40_m430_hedp',
    label: '40x53mm M430 HEDP',
    kind: 'heat',
    caliberMm: 40,
    massKg: 0.245,
    muzzleVelMs: 241,
    dragDecelPerM: 0.0012,
    pen0Mm: 76.0,
    tandem: false,
    tntEqKg: 0.055,
    ricochetDeg: 74
  },
  // 25mm M242 Bushmaster
  ammo_25_m919: {
    key: 'ammo_25_m919',
    label: '25x137mm M919 APFSDS-T (DU)',
    kind: 'apfsds',
    caliberMm: 10.5,
    massKg: 0.085,
    muzzleVelMs: 1385,
    dragDecelPerM: 0.00024,
    pen0Mm: 95.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 80
  },
  ammo_25_m792: {
    key: 'ammo_25_m792',
    label: '25x137mm M792 HEI-T',
    kind: 'he',
    caliberMm: 25,
    massKg: 0.184,
    muzzleVelMs: 1100,
    dragDecelPerM: 0.00052,
    pen0Mm: 18.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0.042,
    ricochetDeg: 72
  },
  // 30mm 2A42 Autocannon
  ammo_30_3ubr8: {
    key: 'ammo_30_3ubr8',
    label: '30x165mm 3UBR8 APDS',
    kind: 'apfsds',
    caliberMm: 14.0,
    massKg: 0.222,
    muzzleVelMs: 1120,
    dragDecelPerM: 0.00028,
    pen0Mm: 105.0,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 79
  },
  ammo_30_3uof8: {
    key: 'ammo_30_3uof8',
    label: '30x165mm 3UOF8 HE-I',
    kind: 'he',
    caliberMm: 30,
    massKg: 0.389,
    muzzleVelMs: 960,
    dragDecelPerM: 0.00048,
    pen0Mm: 22.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0.068,
    ricochetDeg: 72
  },
  // 105mm M68 / L7
  ammo_105_m900: {
    key: 'ammo_105_m900',
    label: '105mm M900 APFSDS-T',
    kind: 'apfsds',
    caliberMm: 24,
    massKg: 3.9,
    muzzleVelMs: 1505,
    dragDecelPerM: 0.000095,
    pen0Mm: 510.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 82
  },
  // 120mm L/44 M256
  ammo_120_m829a3: {
    key: 'ammo_120_m829a3',
    label: '120mm M829A3 APFSDS-T (DU Long-Rod)',
    kind: 'apfsds',
    caliberMm: 25,
    massKg: 4.85,
    muzzleVelMs: 1555,
    dragDecelPerM: 0.000072,
    pen0Mm: 740.0,
    incendiary: true,
    tandem: true, // Anti-ERA precursor tip design
    tntEqKg: 0,
    ricochetDeg: 83
  },
  ammo_120_m830a1: {
    key: 'ammo_120_m830a1',
    label: '120mm M830A1 HEAT-MP-T',
    kind: 'heat',
    caliberMm: 120,
    massKg: 11.4,
    muzzleVelMs: 1410,
    dragDecelPerM: 0.00028,
    pen0Mm: 480.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 2.2,
    ricochetDeg: 78
  },
  // 125mm 2A46M
  ammo_125_3bm42: {
    key: 'ammo_125_3bm42',
    label: '125mm 3BM42 Mango APFSDS',
    kind: 'apfsds',
    caliberMm: 24,
    massKg: 4.85,
    muzzleVelMs: 1700,
    dragDecelPerM: 0.000085,
    pen0Mm: 520.0,
    incendiary: true,
    tandem: false,
    tntEqKg: 0,
    ricochetDeg: 82
  },
  // 155mm Howitzer HE Direct/Indirect
  ammo_155_m795_he: {
    key: 'ammo_155_m795_he',
    label: '155mm M795 High-Explosive',
    kind: 'he',
    caliberMm: 155,
    massKg: 46.7,
    muzzleVelMs: 680,
    dragDecelPerM: 0.00018,
    pen0Mm: 62.0, // Steel casing splinter/roof defeat
    incendiary: true,
    tandem: false,
    tntEqKg: 10.8,
    ricochetDeg: 80
  },
  // ATGMs
  ammo_atgm_tow2a: {
    key: 'ammo_atgm_tow2a',
    label: 'BGM-71E TOW-2A Tandem HEAT',
    kind: 'heat',
    caliberMm: 152,
    massKg: 6.1,
    muzzleVelMs: 310,
    dragDecelPerM: 0.0, // Sustained missile rocket motor
    pen0Mm: 900.0,
    incendiary: true,
    tandem: true,
    tntEqKg: 4.1,
    ricochetDeg: 79
  },
  ammo_atgm_kornet: {
    key: 'ammo_atgm_kornet',
    label: '9M133 Kornet Tandem HEAT',
    kind: 'heat',
    caliberMm: 152,
    massKg: 7.0,
    muzzleVelMs: 300,
    dragDecelPerM: 0.0,
    pen0Mm: 1100.0,
    incendiary: true,
    tandem: true,
    tntEqKg: 4.6,
    ricochetDeg: 79
  }
};

export const VEHICLE_WEAPONS = {
  vw_coax_762: {
    key: 'vw_coax_762',
    label: '7.62mm Coaxial Machine Gun (M240 / PKT)',
    category: 'mg',
    rpm: 750,
    burstRounds: 8,
    baseDispersionMoa: 3.2,
    defaultAmmo: 'ammo_762_m80',
    ammoChoices: ['ammo_762_m80', 'ammo_762_m993']
  },
  vw_m2hb_50: {
    key: 'vw_m2hb_50',
    label: '.50 BMG M2HB Heavy Machine Gun',
    category: 'hmg',
    rpm: 500,
    burstRounds: 5,
    baseDispersionMoa: 2.6,
    defaultAmmo: 'ammo_50_m8_api',
    ammoChoices: ['ammo_50_m8_api', 'ammo_50_slap']
  },
  vw_kpvt_145: {
    key: 'vw_kpvt_145',
    label: '14.5mm KPVT Heavy Machine Gun',
    category: 'hmg',
    rpm: 550,
    burstRounds: 5,
    baseDispersionMoa: 2.8,
    defaultAmmo: 'ammo_145_b32',
    ammoChoices: ['ammo_145_b32']
  },
  vw_mk19_40: {
    key: 'vw_mk19_40',
    label: 'Mk19 40mm Automatic Grenade Launcher',
    category: 'gmg',
    rpm: 350,
    burstRounds: 3,
    baseDispersionMoa: 6.5,
    defaultAmmo: 'ammo_40_m430_hedp',
    ammoChoices: ['ammo_40_m430_hedp']
  },
  vw_bushmaster_25: {
    key: 'vw_bushmaster_25',
    label: '25mm M242 Bushmaster Autocannon',
    category: 'autocannon',
    rpm: 200,
    burstRounds: 3,
    baseDispersionMoa: 1.8,
    defaultAmmo: 'ammo_25_m919',
    ammoChoices: ['ammo_25_m919', 'ammo_25_m792']
  },
  vw_2a42_30: {
    key: 'vw_2a42_30',
    label: '30mm 2A42 Shipunov Autocannon',
    category: 'autocannon',
    rpm: 300,
    burstRounds: 3,
    baseDispersionMoa: 2.2,
    defaultAmmo: 'ammo_30_3ubr8',
    ammoChoices: ['ammo_30_3ubr8', 'ammo_30_3uof8']
  },
  vw_tank_105: {
    key: 'vw_tank_105',
    label: '105mm M68 / L7 Rifled Tank Gun',
    category: 'tank_cannon',
    rpm: 10,
    burstRounds: 1,
    baseDispersionMoa: 0.9,
    defaultAmmo: 'ammo_105_m900',
    ammoChoices: ['ammo_105_m900']
  },
  vw_tank_120: {
    key: 'vw_tank_120',
    label: '120mm L/44 M256 Smoothbore Tank Gun',
    category: 'tank_cannon',
    rpm: 10,
    burstRounds: 1,
    baseDispersionMoa: 0.7,
    defaultAmmo: 'ammo_120_m829a3',
    ammoChoices: ['ammo_120_m829a3', 'ammo_120_m830a1']
  },
  vw_tank_125: {
    key: 'vw_tank_125',
    label: '125mm 2A46M Smoothbore Tank Gun',
    category: 'tank_cannon',
    rpm: 8,
    burstRounds: 1,
    baseDispersionMoa: 1.0,
    defaultAmmo: 'ammo_125_3bm42',
    ammoChoices: ['ammo_125_3bm42']
  },
  vw_artillery_155: {
    key: 'vw_artillery_155',
    label: '155mm Howitzer (Direct / Indirect Fire)',
    category: 'artillery',
    rpm: 4,
    burstRounds: 1,
    baseDispersionMoa: 2.4,
    defaultAmmo: 'ammo_155_m795_he',
    ammoChoices: ['ammo_155_m795_he']
  },
  vw_tow2a_atgm: {
    key: 'vw_tow2a_atgm',
    label: 'BGM-71 TOW-2A ATGM Launcher',
    category: 'atgm',
    rpm: 3,
    burstRounds: 1,
    baseDispersionMoa: 0.5,
    defaultAmmo: 'ammo_atgm_tow2a',
    ammoChoices: ['ammo_atgm_tow2a', 'ammo_atgm_kornet']
  }
};

/**
 * Convert an infantry firearm ammo + residual velocity (from `ballistics.js` / `terminal.js`)
 * into a unified projectile descriptor compatible with `evaluateVehicleArmorHit`.
 */
export function convertSmallArmHitToVehicleProjectile(ammo, impactVelMs, bulletTypeOverride = null) {
  const massKg = Math.max(0.0005, (ammo?.massGrains || 147) * 0.00006479891);
  const caliberMm = Math.max(4.0, ammo?.caliberMm || 7.82);
  const velMs = Math.max(50, Number(impactVelMs) || 650);
  const bType = bulletTypeOverride || ammo?.bulletType || 'FMJ';

  // Approximate RHAe base capability from sectional density & AP construction
  const areaMm2 = Math.PI * (caliberMm * 0.5) ** 2;
  const sdKgM2 = massKg / (areaMm2 * 1e-6);
  const apBonus = bType === 'AP' ? 1.85 : (bType === 'FMJ' ? 1.05 : (bType === 'JHP' ? 0.52 : (bType === 'Slug' ? 0.45 : 0.72)));
  const penRhaeMm = clamp(0.0000038 * sdKgM2 * (velMs ** 1.35) * apBonus, 0.5, 32);

  return {
    key: ammo?.id || 'small_arm',
    label: ammo?.name || `${caliberMm}mm ${bType}`,
    kind: 'ke',
    caliberMm,
    massKg,
    impactVelMs: round1(velMs),
    penAtRangeMm: round1(penRhaeMm),
    tandem: false,
    incendiary: false,
    tntEqKg: 0,
    ricochetDeg: bType === 'AP' ? 74 : 66
  };
}

/**
 * Adapt a heavy `VEHICLE_WEAPONS` + `VEHICLE_AMMO` entry into a weapon/ammo pair directly compatible
 * with `simulateBurstBallistics()` (`js/ballistics.js`) so heavy cannons, HMGs, and autocannons
 * share the exact same RK4 exterior ballistics, dispersion, recoil, wind, and d100/clock engine.
 */
export function buildBallisticsAdapterForVehicleWeapon(weaponKey, ammoKey = null) {
  const vw = VEHICLE_WEAPONS[weaponKey] || VEHICLE_WEAPONS.vw_m2hb_50;
  const va = VEHICLE_AMMO[ammoKey || vw.defaultAmmo] || VEHICLE_AMMO[vw.defaultAmmo] || VEHICLE_AMMO.ammo_50_m8_api;
  const dragModel = va.kind === 'apfsds' || va.caliberMm >= 25 ? 'G7' : 'G1';
  const refCd = dragModel === 'G7' ? 0.22 : 0.48;
  const decel = Math.max(0.00004, Number(va.dragDecelPerM) || 0.0004);
  const bcLbIn2 = clamp(((refCd / (2 * decel)) * 1.225) / 703.06958, 0.25, 6.5);
  const weaponMassKg = vw.category === 'tank_cannon' || vw.category === 'artillery'
    ? 1450
    : vw.category === 'autocannon'
      ? 140
      : vw.category === 'atgm'
        ? 45
        : 38;

  return {
    sourceAmmo: va,
    weapon: {
      id: vw.key,
      name: vw.label,
      weaponCategory: vw.category === 'mg' || vw.category === 'hmg' ? 'mg' : 'cannon',
      accuracyMoa: vw.baseDispersionMoa || 2.0,
      cyclicRpm: vw.rpm || 300,
      sightHeightMm: 75,
      massKg: weaponMassKg,
      muzzleDevice: vw.category === 'tank_cannon' || vw.category === 'artillery' ? 'brake' : 'none',
      barrelTwistInches: va.kind === 'apfsds' || va.kind === 'heat' ? 0 : 12
    },
    ammo: {
      id: va.key,
      name: va.label,
      caliberMm: va.caliberMm,
      diameterMm: va.caliberMm,
      massKg: va.massKg,
      massGrains: Math.round((va.massKg || 0.04) * 15432.358),
      propellantMassGrains: Math.round((va.massKg || 0.04) * 15432.358 * 0.42),
      fixedMuzzleVelMs: va.muzzleVelMs,
      sustainedThrust: va.kind === 'heat' && va.dragDecelPerM === 0,
      dragModel,
      ballisticCoefficient: Math.round(bcLbIn2 * 100) / 100,
      bulletType: va.kind === 'apfsds' ? 'AP' : (va.kind === 'heat' || va.kind === 'he' ? 'Fragment' : 'FMJ')
    }
  };
}

/**
 * Resolve terminal armor penetration specs using true RK4 impact velocity from `ballistics.js`.
 */
export function buildVehicleArmorProjectileFromShot(sourceAmmo, impactVelocityMs) {
  if (!sourceAmmo) return computeVehicleProjectileAtRange('ammo_50_m8_api', 100);
  const velMs = Math.max(40, Number(impactVelocityMs) || sourceAmmo.muzzleVelMs || 700);
  let penMm = sourceAmmo.pen0Mm || 25;
  if (sourceAmmo.kind === 'ke' || sourceAmmo.kind === 'apfsds') {
    const vRatio = velMs / Math.max(100, sourceAmmo.muzzleVelMs || 850);
    penMm = (sourceAmmo.pen0Mm || 25) * (vRatio ** (sourceAmmo.kind === 'apfsds' ? 1.45 : 1.55));
  }
  return {
    key: sourceAmmo.key,
    label: sourceAmmo.label,
    kind: sourceAmmo.kind,
    caliberMm: sourceAmmo.caliberMm,
    massKg: sourceAmmo.massKg,
    impactVelMs: round1(velMs),
    penAtRangeMm: round1(penMm),
    tandem: Boolean(sourceAmmo.tandem),
    incendiary: Boolean(sourceAmmo.incendiary),
    tntEqKg: sourceAmmo.tntEqKg || 0,
    ricochetDeg: sourceAmmo.ricochetDeg || 74
  };
}

/**
 * Evaluate projectile velocity & penetration capability at `rangeM`.
 */
export function computeVehicleProjectileAtRange(ammoKey, rangeM = 300) {
  const a = VEHICLE_AMMO[ammoKey] || VEHICLE_AMMO.ammo_50_m8_api;
  const r = Math.max(0, Number(rangeM) || 0);
  const velMs = a.kind === 'heat' && a.dragDecelPerM === 0
    ? a.muzzleVelMs
    : Math.max(80, a.muzzleVelMs * Math.exp(-a.dragDecelPerM * r));
  return buildVehicleArmorProjectileFromShot(a, velMs);
}

/**
 * Evaluate oblique armor interaction: RHAe LOS, ERA, composite resistance, ricochet, spall & fuel/ammo risk.
 */
export function evaluateVehicleArmorHit({
  projectile,
  armorMaterial = 'rha_steel',
  thicknessMm = 12,
  obliquityDeg = 0,
  hasEra = false,
  eraIntact = true
}) {
  const mat = VEHICLE_ARMOR_MATERIALS[armorMaterial] || VEHICLE_ARMOR_MATERIALS.rha_steel;
  const obDeg = clamp(Number(obliquityDeg) || 0, 0, 86);
  const cosTheta = Math.max(0.08, Math.cos(obDeg * DEG_TO_RAD));
  const losMm = Math.max(0.5, Number(thicknessMm) || 1) / cosTheta;

  const isCe = projectile.kind === 'heat' || projectile.kind === 'he';
  const matMult = isCe ? mat.rhaeCe : mat.rhaeKe;
  let totalArmorRhaeMm = losMm * matMult;

  // ERA (Explosive Reactive Armor) blocks or severely degrades non-tandem HEAT & older KE
  let eraTriggered = false;
  if (hasEra && eraIntact) {
    if (projectile.kind === 'heat') {
      eraTriggered = true;
      totalArmorRhaeMm += projectile.tandem ? 65 : 420; // Tandem precursor defeats 85%+ of ERA
    } else if (projectile.kind === 'apfsds' && losMm >= 30) {
      eraTriggered = true;
      totalArmorRhaeMm += projectile.tandem ? 45 : 145;
    }
  }

  // Ricochet physics: conventional KE rounds skip off steep thin-to-thick plates above ricochetDeg
  const ricochetThreshold = projectile.ricochetDeg || 74;
  const overmatchFactor = projectile.caliberMm / Math.max(1, Number(thicknessMm) || 1);
  if (obDeg >= ricochetThreshold && overmatchFactor < 1.35 && projectile.kind !== 'he') {
    return {
      outcome: 'ricochet',
      armorRhaeMm: round1(totalArmorRhaeMm),
      penAtRangeMm: round1(projectile.penAtRangeMm),
      penRatio: round2(projectile.penAtRangeMm / Math.max(0.5, totalArmorRhaeMm)),
      residualVelMs: 0,
      residualPenRhaeMm: 0,
      spallCount: 0,
      spallEnergyJ: 0,
      spallConeDeg: 0,
      eraTriggered,
      overpressureKpa: 0,
      fireRiskPct: 0,
      cookoffRiskPct: 0
    };
  }

  const penRatio = projectile.penAtRangeMm / Math.max(0.5, totalArmorRhaeMm);

  // Chemical HE contact blast overpressure against hull / optics
  const blast = (projectile.tntEqKg || 0) > 0
    ? computeReflectedBlastKpa(projectile.tntEqKg, 0.35)
    : null;
  const externalOverpressureKpa = blast ? blast.reflectedOverpressureKpa : 0;

  if (penRatio < 0.78) {
    return {
      outcome: 'stopped',
      armorRhaeMm: round1(totalArmorRhaeMm),
      penAtRangeMm: round1(projectile.penAtRangeMm),
      penRatio: round2(penRatio),
      residualVelMs: 0,
      residualPenRhaeMm: 0,
      spallCount: 0,
      spallEnergyJ: 0,
      spallConeDeg: 0,
      eraTriggered,
      overpressureKpa: projectile.kind === 'he' ? round1(externalOverpressureKpa * 0.15) : 0,
      fireRiskPct: 0,
      cookoffRiskPct: 0
    };
  }

  // Near-perforation scabbing spall on thick brittle metal (aluminum/HH steel/RHA >= 6mm)
  if (penRatio < 1.0) {
    const canScab = mat.brittle && Number(thicknessMm) >= 6;
    return {
      outcome: canScab ? 'partial_spall' : 'stopped',
      armorRhaeMm: round1(totalArmorRhaeMm),
      penAtRangeMm: round1(projectile.penAtRangeMm),
      penRatio: round2(penRatio),
      residualVelMs: canScab ? round1(projectile.impactVelMs * 0.25) : 0,
      residualPenRhaeMm: 0,
      spallCount: canScab ? Math.round(3 + 5 * mat.spallFactor) : 0,
      spallEnergyJ: canScab ? Math.round(140 * mat.spallFactor) : 0,
      spallConeDeg: canScab ? 44 : 0,
      eraTriggered,
      overpressureKpa: projectile.kind === 'he' ? round1(externalOverpressureKpa * 0.25) : 0,
      fireRiskPct: canScab && projectile.incendiary ? 18 : 0,
      cookoffRiskPct: canScab ? 6 : 0
    };
  }

  // Complete Perforation: residual penetrator + lethal behind-armor spall cone!
  const excessFrac = clamp((penRatio - 1.0) / Math.max(0.4, penRatio), 0.12, 0.94);
  const residualVelMs = round1(projectile.impactVelMs * Math.sqrt(excessFrac));
  const residualPenRhaeMm = round1(Math.max(0, projectile.penAtRangeMm - totalArmorRhaeMm));

  const thicknessWeight = clamp(Number(thicknessMm) / 14, 0.2, 2.2);
  const spallCount = Math.round(
    (projectile.kind === 'heat' ? 14 : projectile.kind === 'apfsds' ? 11 : 5) *
    mat.spallFactor *
    clamp(thicknessWeight, 0.35, 1.8)
  );
  const spallEnergyJ = Math.round(
    (projectile.kind === 'heat' ? 950 : projectile.kind === 'apfsds' ? 1400 : 280) *
    clamp(excessFrac + 0.35, 0.4, 1.2)
  );
  const spallConeDeg = projectile.kind === 'heat' ? 24 : 36;

  const fireRiskPct = projectile.incendiary || projectile.kind === 'heat'
    ? clamp(Math.round(38 + 30 * excessFrac), 20, 88)
    : clamp(Math.round(8 + 14 * excessFrac), 4, 28);
  const cookoffRiskPct = projectile.kind === 'heat' || projectile.kind === 'apfsds' || projectile.kind === 'he'
    ? clamp(Math.round(28 + 42 * excessFrac), 15, 85)
    : clamp(Math.round(6 + 15 * excessFrac), 3, 25);

  return {
    outcome: 'perforated',
    armorRhaeMm: round1(totalArmorRhaeMm),
    penAtRangeMm: round1(projectile.penAtRangeMm),
    penRatio: round2(penRatio),
    residualVelMs,
    residualPenRhaeMm,
    spallCount,
    spallEnergyJ,
    spallConeDeg,
    eraTriggered,
    overpressureKpa: isCe ? round1(externalOverpressureKpa * 0.65) : round1(25 * excessFrac),
    fireRiskPct,
    cookoffRiskPct
  };
}

/**
 * Evaluate artillery / large HE impact or near-miss overpressure & top-deck fragment shower on a vehicle.
 */
export function evaluateArtilleryBlastOnVehicle({ ammoKey = 'ammo_155_m795_he', missDistM = 8.0, roofArmorMm = 22, hullSideMm = 24, isOpenTop = false }) {
  const ammo = VEHICLE_AMMO[ammoKey] || VEHICLE_AMMO.ammo_155_m795_he;
  const dist = Math.max(0.2, Number(missDistM) || 0.2);
  const blast = computeReflectedBlastKpa(ammo.tntEqKg || 10.8, dist);
  const roofOverpressureOk = blast.reflectedOverpressureKpa >= (roofArmorMm * 28);
  const splinterPenMm = round1(clamp((ammo.pen0Mm || 55) * Math.exp(-0.045 * dist), 4, 75));

  return {
    missDistM: round1(dist),
    incidentKpa: round1(blast.incidentOverpressureKpa),
    reflectedKpa: round1(blast.reflectedOverpressureKpa),
    splinterPenMm,
    roofBreached: isOpenTop || dist <= 2.0 || roofOverpressureOk || splinterPenMm >= roofArmorMm,
    sideBreached: dist <= 2.5 || splinterPenMm >= hullSideMm,
    trackKillLikely: dist <= 9.0,
    mobilityShock: dist <= 18.0
  };
}
