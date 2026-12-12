/**
 * Vehicle Silhouette Raytracing, Armor Penetration Propagation, Subsystem Damage & Crew Wound Integration.
 * Reads `data-armor-zone`, `data-material`, `data-thickness-mm`, `data-slope-deg`, `data-era`, `data-wheel-key`,
 * `data-module`, and `data-seat-role` directly from `assets/silhouettes/vehicles/*.svg` via `isPointInFill`.
 */

import { evaluateVehicleArmorHit } from './vehicle-weapons.js';
import { normalizeVehicleState, getEffectiveVehicleSpec } from './vehicles.js';
import { simulateTerminalBallistics, parseZRangesAttr } from './terminal.js';
import { buildCombinedWoundSpec, applyWoundSpecToCombatant, computeEffectiveCapabilities } from './medical.js';
import { interceptEnergyShield } from './scifi.js';

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

/**
 * Resolve 8-direction vehicle silhouette aspect (`front` | `front-right` | `side-right` | `back-right` |
 * `back` | `back-left` | `side-left` | `front-left`) or `top` from incoming azimuth geometry.
 * `incomingFromAzDeg` is the compass bearing FROM the target vehicle BACK toward the shooter.
 */
export function resolveVehicleAspectFromAzimuth(vehicleFacingDeg, incomingFromAzDeg, isPlungingTop = false) {
  if (isPlungingTop) return { aspect: 'top', azObliquityDeg: 0 };
  const signedDeg = (((vehicleFacingDeg - incomingFromAzDeg) + 540) % 360) - 180;
  if (signedDeg >= -22.5 && signedDeg < 22.5) return { aspect: 'front', azObliquityDeg: round1(Math.abs(signedDeg)) };
  if (signedDeg >= -67.5 && signedDeg < -22.5) return { aspect: 'front-right', azObliquityDeg: round1(Math.abs(signedDeg + 45)) };
  if (signedDeg >= -112.5 && signedDeg < -67.5) return { aspect: 'side-right', azObliquityDeg: round1(Math.abs(signedDeg + 90)) };
  if (signedDeg >= -157.5 && signedDeg < -112.5) return { aspect: 'back-right', azObliquityDeg: round1(Math.abs(signedDeg + 135)) };
  if (signedDeg >= 22.5 && signedDeg < 67.5) return { aspect: 'front-left', azObliquityDeg: round1(Math.abs(signedDeg - 45)) };
  if (signedDeg >= 67.5 && signedDeg < 112.5) return { aspect: 'side-left', azObliquityDeg: round1(Math.abs(signedDeg - 90)) };
  if (signedDeg >= 112.5 && signedDeg < 157.5) return { aspect: 'back-left', azObliquityDeg: round1(Math.abs(signedDeg - 135)) };
  return { aspect: 'back', azObliquityDeg: round1(Math.abs(180 - Math.abs(signedDeg))) };
}

/**
 * Query outer armor zone, wheels/tracks, internal modules, and seated crew hitboxes on a mounted vehicle SVG
 * at viewBox-local point `(x, y)` using `shape.isPointInFill(new DOMPoint(x, y))`.
 */
export function queryVehicleSvgHit(svgEl, x, y) {
  if (!svgEl) return { hit: false, armorZone: null, moduleHits: [], seatHits: [] };
  const pt = new DOMPoint(x, y);

  // Outer plates: check reverse DOM order so top-painted turrets/windows take priority over background hull
  const armorShapes = Array.from(svgEl.querySelectorAll('[data-armor-zone]')).reverse();
  let matchedPlate = null;
  for (const shape of armorShapes) {
    if (typeof shape.isPointInFill === 'function' && shape.isPointInFill(pt)) {
      matchedPlate = shape;
      break;
    }
  }

  if (!matchedPlate) {
    return { hit: false, armorZone: null, moduleHits: [], seatHits: [] };
  }

  const armorZone = {
    name: matchedPlate.getAttribute('data-armor-zone') || 'Hull Plate',
    material: matchedPlate.getAttribute('data-material') || 'rha_steel',
    thicknessMm: parseFloat(matchedPlate.getAttribute('data-thickness-mm')) || 2.0,
    slopeDeg: parseFloat(matchedPlate.getAttribute('data-slope-deg')) || 0,
    hasEra: matchedPlate.getAttribute('data-era') === 'true',
    wheelKey: matchedPlate.getAttribute('data-wheel-key') || null
  };

  const moduleHits = [];
  const moduleShapes = Array.from(svgEl.querySelectorAll('[data-layer="internals"] [data-module]'));
  for (const shape of moduleShapes) {
    if (typeof shape.isPointInFill === 'function' && shape.isPointInFill(pt)) {
      const zr = parseZRangesAttr(shape.getAttribute('data-z-ranges'));
      moduleHits.push({
        module: shape.getAttribute('data-module'),
        label: shape.getAttribute('data-module-label') || shape.getAttribute('data-module'),
        zStart: zr[0]?.[0] ?? 0.2,
        zEnd: zr[0]?.[1] ?? 0.8
      });
    }
  }

  const seatHits = [];
  const seatShapes = Array.from(svgEl.querySelectorAll('[data-layer="internals"] [data-seat-role]'));
  for (const shape of seatShapes) {
    if (typeof shape.isPointInFill === 'function' && shape.isPointInFill(pt)) {
      const zr = parseZRangesAttr(shape.getAttribute('data-z-ranges'));
      seatHits.push({
        role: shape.getAttribute('data-seat-role'),
        seatIndex: parseInt(shape.getAttribute('data-seat-index') || '0', 10),
        label: shape.getAttribute('data-seat-label') || shape.getAttribute('data-seat-role'),
        zStart: zr[0]?.[0] ?? 0.25,
        zEnd: zr[0]?.[1] ?? 0.75
      });
    }
  }

  moduleHits.sort((a, b) => a.zStart - b.zStart);
  seatHits.sort((a, b) => a.zStart - b.zStart);

  return { hit: true, armorZone, moduleHits, seatHits };
}

/**
 * Evaluate full armor defeat, wheel/track damage, internal module damage, fire/cook-off triggers,
 * and terminal trauma for any mounted combatants seated along the projectile or spall cone.
 */
export function resolveAndApplyVehicleHit({
  vehicle,
  svgHit,
  projectile,
  extraObliquityDeg = 0,
  combatants = [],
  clockSec = 0,
  applyToState = true,
  rng = Math.random
}) {
  const v = applyToState ? vehicle : normalizeVehicleState(vehicle);
  if (!svgHit?.hit || !svgHit.armorZone) {
    return { hit: false, outcome: 'miss', moduleDamages: [], crewResults: [] };
  }

  const az = svgHit.armorZone;
  // Energy Shield pre-armor interception for Sci-Fi deflector-equipped vehicles
  let shieldResult = null;
  if (v.energyShield?.enabled && v.energyShield.capacityKj > 0 && v.energyShield.currentKj > 0 && !(v.energyShield.overloadedSec > 0)) {
    const projMassKg = projectile.massKg || Math.max(0.01, (projectile.massGrains || 200) * 0.00006479891);
    const projVelMs = projectile.muzzleVelMs || projectile.velocityMs || 850;
    const incomingKj = (projectile.energyKj) || ((0.5 * projMassKg * projVelMs * projVelMs) / 1000) + ((projectile.tntEqKg || 0) * 1800);
    shieldResult = interceptEnergyShield({
      shield: v.energyShield,
      incomingKj,
      empYieldKj: Number(projectile.empYieldKj) || (projectile.kind === 'emp' ? 12 : 0),
      damageKind: projectile.kind === 'emp' ? 'emp' : (projectile.kind === 'plasma' ? 'plasma' : 'kinetic'),
      applyToState: applyToState
    });
    if (shieldResult.intercepted && shieldResult.blocked && projectile.kind !== 'emp') {
      return {
        hit: true,
        outcome: 'shield_blocked',
        armorZone: az,
        shieldResult,
        combinedObliquityDeg: 0,
        armorEval: { outcome: 'stopped', penMm: 0, effArmorMm: 0, note: shieldResult.note },
        moduleDamages: [],
        crewResults: [],
        fireStarted: false,
        ammoCookoff: false
      };
    }
  }

  // EMP / Ion ordnance can disrupt vehicle FCS, optics & electric drives even without defeating RHA steel
  if ((projectile.kind === 'emp' || (projectile.empYieldKj || 0) >= 3) && (!shieldResult?.blocked || shieldResult?.overloaded)) {
    const empLeak = shieldResult?.intercepted ? shieldResult.leakedFraction : 1.0;
    const empSec = Math.round(clamp(14 * empLeak + (projectile.empYieldKj || 8) * empLeak * 1.5, 6, 45));
    if (applyToState) {
      v.modules.empDisabledSec = Math.max(v.modules.empDisabledSec || 0, empSec);
      v.modules.optics_fcs = clamp((v.modules.optics_fcs ?? 100) - Math.round(28 * empLeak), 0, 100);
    }
    return {
      hit: true,
      outcome: 'emp_disrupted',
      armorZone: az,
      shieldResult,
      empDisabledSec: empSec,
      combinedObliquityDeg: 0,
      armorEval: { outcome: 'emp_disrupted', penMm: 0, effArmorMm: az.thicknessMm, note: `EMP Surge: FCS & Electronics shorted for ${empSec}s` },
      moduleDamages: [{ module: 'optics_fcs', label: 'Optics / FCS', damagePct: Math.round(28 * empLeak), remainingPct: v.modules.optics_fcs }],
      crewResults: [],
      fireStarted: false,
      ammoCookoff: false
    };
  }

  // Combine vertical construction slope + horizontal impact obliquity in 3D: cos(total) = cos(slope)*cos(az)
  const cosTotal = Math.max(0.08, Math.cos((az.slopeDeg || 0) * Math.PI / 180) * Math.cos((extraObliquityDeg || 0) * Math.PI / 180));
  const combinedObliquityDeg = round1((Math.acos(cosTotal) * 180) / Math.PI);

  const arch = getEffectiveVehicleSpec(v);
  const armorEval = evaluateVehicleArmorHit({
    projectile,
    armorMaterial: az.material,
    thicknessMm: az.thicknessMm,
    obliquityDeg: combinedObliquityDeg,
    hasEra: az.hasEra || arch.armorSummary?.hasEra,
    eraIntact: v._eraIntact !== false
  });

  if (armorEval.eraTriggered && applyToState) {
    v._eraIntact = false;
  }

  const moduleDamages = [];
  const crewResults = [];

  // Wheel / Track hit check (tires/tracks can be damaged even if projectile doesn't defeat heavy chassis)
  if (az.wheelKey && armorEval.outcome !== 'ricochet') {
    const wheel = v.modules.wheels.find((w) => w.key === az.wheelKey);
    if (wheel) {
      const isTrack = az.wheelKey.includes('track');
      const runFlatFactor = (!isTrack && !arch.runFlatTires) ? 2.8 : 1.0;
      const trackResist = isTrack ? 0.45 : 1.0;
      const dmg = clamp(Math.round(((projectile.caliberMm * 2.4) + (projectile.tntEqKg || 0) * 140) * runFlatFactor * trackResist), 18, 100);
      wheel.hpPct = clamp(wheel.hpPct - dmg, 0, 100);
      if (wheel.hpPct <= 25) wheel.blown = true;
      moduleDamages.push({
        module: az.wheelKey,
        label: wheel.label,
        damagePct: dmg,
        remainingPct: wheel.hpPct,
        blown: wheel.blown
      });
    }
  }

  if (armorEval.outcome === 'ricochet' || armorEval.outcome === 'stopped') {
    return {
      hit: true,
      armorZone: az,
      combinedObliquityDeg,
      armorEval,
      moduleDamages,
      crewResults,
      fireStarted: false,
      ammoCookoff: false
    };
  }

  // Perforated or partial behind-armor spall: degrade hull & intersected subsystems
  const isFullPen = armorEval.outcome === 'perforated';
  const energyFactor = isFullPen
    ? clamp(0.45 + (projectile.caliberMm / 45) + (projectile.tntEqKg || 0) * 0.4, 0.35, 1.0)
    : 0.25;

  v.hullIntegrityPct = clamp(round1(v.hullIntegrityPct - (isFullPen ? 6 + energyFactor * 16 : 2)), 0, 100);

  for (const mh of (svgHit.moduleHits || [])) {
    if (typeof v.modules[mh.module] !== 'number') continue;
    const modDmg = Math.round(clamp((35 + armorEval.spallCount * 3.5) * energyFactor, 12, 95));
    v.modules[mh.module] = clamp(v.modules[mh.module] - modDmg, 0, 100);
    moduleDamages.push({
      module: mh.module,
      label: mh.label,
      damagePct: modDmg,
      remainingPct: v.modules[mh.module]
    });
    if (mh.module === 'engine' && v.modules.engine <= 15) {
      v.drivetrain.engineStalled = true;
      v.drivetrain.rpm = 0;
    }
    if (mh.module === 'fuel_tank' && v.modules.fuel_tank <= 75) {
      v.modules.fuelLeaking = true;
    }
  }

  // Fire & Ammunition Cook-Off rolls
  let fireStarted = false;
  let ammoCookoff = false;
  const hitFuel = (svgHit.moduleHits || []).some((m) => m.module === 'fuel_tank' || m.module === 'engine');
  const hitAmmo = (svgHit.moduleHits || []).some((m) => m.module === 'ammo_rack');

  if ((hitFuel || projectile.incendiary || projectile.kind === 'heat') && rng() * 100 < armorEval.fireRiskPct) {
    fireStarted = true;
    v.modules.onFire = true;
  }
  if (hitAmmo && v.modules.ammo_rack <= 65 && rng() * 100 < armorEval.cookoffRiskPct) {
    ammoCookoff = true;
    v.modules.ammo_rack = 0;
    v.modules.onFire = true;
    v.hullIntegrityPct = 0;
  }

  // Propagate residual penetrator + behind-armor spall cone into directly struck (and adjacent) seated crew!
  const targetedSeats = new Map();
  (svgHit.seatHits || []).forEach((sh) => {
    const matchedSeat = v.seats.find((s, i) => (sh.seatIndex === i || s.role === sh.role) && s.combatantId);
    if (matchedSeat) {
      targetedSeats.set(matchedSeat.id, { seat: matchedSeat, directHit: true });
    }
  });
  // Wide spall / blast cone inside armored compartments has chance to frag neighboring crew even off direct ray
  if ((armorEval.spallCount >= 6 || armorEval.overpressureKpa >= 45) && isFullPen) {
    v.seats.forEach((s) => {
      if (s.combatantId && !targetedSeats.has(s.id) && rng() < 0.45) {
        targetedSeats.set(s.id, { seat: s, directHit: false });
      }
    });
  }

  const zoneProfiles = {
    'Head / Cranium': { depthCm: 18.0, skinCm: 0.4, fillTissue: 'brain' },
    'Thorax (Center Mass)': { depthCm: 23.0, skinCm: 0.25, fillTissue: 'muscle' },
    'Abdomen / Pelvis': { depthCm: 21.5, skinCm: 0.25, fillTissue: 'viscera' }
  };
  const thoraxAnatomy = [
    { organ: 'Lung', tissue: 'lung', zRanges: [[3.1, 19.6]], priority: 2 },
    { organ: 'Heart', tissue: 'heart', zRanges: [[4.2, 11.8]], priority: 4 }
  ];

  for (const { seat, directHit } of targetedSeats.values()) {
    const crewMember = combatants.find((c) => c.id === seat.combatantId);
    if (!crewMember) continue;

    const crewTerminals = [];
    if (directHit && isFullPen && armorEval.residualVelMs > 70) {
      // Main penetrator / residual slug hits the seated crew member
      const primaryAmmo = {
        id: projectile.key,
        name: projectile.label,
        caliberMm: Math.min(20, projectile.caliberMm),
        massGrains: Math.min(950, Math.max(45, (projectile.massKg || 0.01) * 15432.35)),
        bulletType: projectile.kind === 'apfsds' ? 'AP' : (projectile.kind === 'heat' ? 'Fragment' : 'FMJ')
      };
      const tMain = simulateTerminalBallistics({
        ammo: primaryAmmo,
        impactVelocityMs: clamp(armorEval.residualVelMs, 90, 1200),
        hitZone: 'Thorax (Center Mass)',
        zoneProfile: zoneProfiles['Thorax (Center Mass)'],
        anatomyHits: thoraxAnatomy,
        bodyArmorId: crewMember.bodyArmor || 'none',
        helmetId: crewMember.helmet || 'none',
        target: crewMember
      });
      if (tMain) crewTerminals.push(tMain);
    }

    // Spall fragments striking crew
    const fragHits = directHit ? Math.min(4, Math.max(1, Math.round(armorEval.spallCount * 0.35))) : (armorEval.spallCount >= 8 ? 1 : 0);
    for (let f = 0; f < fragHits; f++) {
      const spallAmmo = {
        id: 'veh_spall',
        name: 'Armor Spall Fragment',
        caliberMm: 5.5,
        massGrains: clamp(Math.round((armorEval.spallEnergyJ || 300) * 0.09), 15, 75),
        bulletType: 'Fragment'
      };
      const zoneRoll = rng();
      const spallZone = zoneRoll < 0.18 ? 'Head / Cranium' : (zoneRoll < 0.65 ? 'Thorax (Center Mass)' : 'Abdomen / Pelvis');
      const tSpall = simulateTerminalBallistics({
        ammo: spallAmmo,
        impactVelocityMs: clamp(Math.sqrt((2 * (armorEval.spallEnergyJ || 300)) / 0.0028), 220, 950),
        hitZone: spallZone,
        zoneProfile: zoneProfiles[spallZone],
        anatomyHits: spallZone === 'Thorax (Center Mass)' ? thoraxAnatomy : [],
        bodyArmorId: crewMember.bodyArmor || 'none',
        helmetId: crewMember.helmet || 'none',
        target: crewMember
      });
      if (tSpall) crewTerminals.push(tSpall);
    }

    const blastOut = armorEval.overpressureKpa >= 35
      ? { peakOverpressureKpa: armorEval.overpressureKpa, damage: [{ severe: armorEval.overpressureKpa >= 110 }] }
      : null;

    const victimSummary = {
      hits: crewTerminals.map((t) => ({ hitZone: t.hitZone, terminal: t })),
      blast: blastOut
    };
    const woundSpec = (crewTerminals.length > 0 || blastOut)
      ? buildCombinedWoundSpec({ victimSummary, label: `${projectile.label} (${az.name})` })
      : null;

    let rollResult = null;
    if (woundSpec && applyToState) {
      rollResult = applyWoundSpecToCombatant(crewMember, woundSpec, null, rng, clockSec);
    }

    crewResults.push({
      seatLabel: seat.label,
      role: seat.role,
      combatantId: crewMember.id,
      combatantName: crewMember.name,
      directHit,
      fragHits,
      woundApplied: Boolean(woundSpec),
      outcome: rollResult?.rollResult?.outcome || (woundSpec ? 'projected' : 'unharmed'),
      incapPct: woundSpec?.incapPct || 0
    });
  }

  return {
    hit: true,
    armorZone: az,
    combinedObliquityDeg,
    armorEval,
    moduleDamages,
    crewResults,
    fireStarted,
    ammoCookoff
  };
}

/**
 * Evaluate live Mechanized Crew Station readiness & fire-control modifiers from mounted `db.combatants`.
 */
export function evaluateVehicleCrewReadiness(vehicle, db) {
  if (!vehicle) return null;
  const combatants = db?.combatants || [];
  const seatCap = (role) => {
    const s = (vehicle.seats || []).find((x) => x.role === role);
    if (!s) return { hasStation: false, status: 'none', caps: null, seat: null };
    const char = s.combatantId ? combatants.find((c) => c.id === s.combatantId) : null;
    if (!char) return { hasStation: true, status: 'empty', caps: null, seat: s, char: null };
    const caps = computeEffectiveCapabilities(char, db);
    const deadOrUncon = char.medical?.consciousness === 'dead' || char.medical?.consciousness === 'unconscious';
    return {
      hasStation: true,
      status: deadOrUncon ? char.medical.consciousness : (caps.isImpaired ? 'impaired' : 'ready'),
      caps,
      seat: s,
      char
    };
  };

  const driver = seatCap('driver');
  const commander = seatCap('commander');
  const gunner = seatCap('gunner');
  const loader = seatCap('loader');

  const mount = (vehicle.mounts || [])[0] || null;
  const speedKmh = Math.abs(vehicle.telemetry?.speedKmh || 0);
  const latG = Math.abs(vehicle.telemetry?.latAccelG || 0);
  const fcsHealth = (vehicle.modules?.optics_fcs ?? 100) / 100;
  const turretHealth = (vehicle.modules?.turret_ring ?? 100) / 100;

  const isStabilized = mount?.stabilizer === '2axis';
  const motionMoaAdd = isStabilized ? speedKmh * 0.015 : speedKmh * 0.14;
  const gunnerSkill = gunner.caps ? gunner.caps.effectiveSkill : (commander.caps ? commander.caps.effectiveSkill * 0.85 : 5.0);
  const opticsPenaltyMoa = fcsHealth < 0.4 ? 8.5 : (1 - fcsHealth) * 4.0;
  const gunnerPenaltyMoa = Math.max(0, 7 - gunnerSkill) * 0.85;
  const totalDispersionAddMoa = round1(motionMoaAdd + opticsPenaltyMoa + gunnerPenaltyMoa);

  const traverseRateDegS = turretHealth <= 0.15
    ? 0
    : round1((mount?.traverseRateDegS || 45) * (mount?.poweredTraverse ? turretHealth : (gunner.caps ? gunner.caps.effectiveStrength / 5 : 1.0) * 0.65));

  const loaderStr = loader.caps ? loader.caps.effectiveStrength : (gunner.caps ? gunner.caps.effectiveStrength : 5.0);
  const loaderSpd = loader.caps ? loader.caps.actionSpeedMult : 1.0;
  const gReloadPenalty = (!mount?.autoloader && latG > 0.30) ? (1 + latG * 0.6) : 1.0;
  const effectiveReloadSec = mount
    ? round1(mount.autoloader ? mount.baseReloadSec : (mount.baseReloadSec * (5 / Math.max(2, loaderStr)) * (1 / Math.max(0.4, loaderSpd)) * gReloadPenalty))
    : 0;

  return {
    driver,
    commander,
    gunner,
    loader,
    turretJammed: turretHealth <= 0.15,
    totalDispersionAddMoa,
    traverseRateDegS,
    effectiveReloadSec
  };
}
