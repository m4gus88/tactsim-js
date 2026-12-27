/**
 * Pure DOM/Template Renderer for `Vehicles` Workspace (`partials/vehicles.html`).
 * Zero HTML strings — uses cloneNode(true) on `<template>` elements + `loadVehicleSilhouetteSvg`.
 */

import {
  VEHICLE_ARCHETYPES,
  VEHICLE_SILHOUETTE_TYPES,
  VEHICLE_MANEUVER_MODES,
  DRIVER_DISTRACTION_PRESETS,
  SURFACE_TYPES,
  getAllVehicleArchetypes,
  getVehicleArchetype,
  getEffectiveVehicleSpec,
  computeDriverEffectiveness,
  computeEngineTorqueNm
} from '../vehicles.js';
import {
  ENGINE_CONFIGS,
  ENGINE_FUEL_SPECS,
  ASPIRATION_PRESETS,
  INTAKE_MODS,
  EXHAUST_MODS,
  CAM_MODS,
  INTERCOOLER_MODS,
  INTERNALS_MODS,
  ECU_MODS,
  COOLING_MODS,
  FLYWHEEL_MODS,
  NITROUS_MODS,
  CLUTCH_PRESETS,
  DIFF_PRESETS,
  TIRE_COMPOUNDS,
  BRAKE_KITS,
  SUSPENSION_KITS,
  WEIGHT_MODS,
  normalizePowertrainConfig,
  computeEffectivePowertrainSpec,
  computeQuarterMilePerformance
} from '../vehicle-powertrain.js';
import {
  VEHICLE_WEAPONS,
  VEHICLE_AMMO
} from '../vehicle-weapons.js';
import { computeEffectiveCapabilities } from '../medical.js';
import { getGameSettings } from '../settings.js';
import { loadVehicleSilhouetteSvg, mountVehicleSvgSpec } from '../loader.js';
import { renderVehicleMapSvg, CHASE_OBSTACLE_PRESETS } from '../vehicle-map.js';
import { CHASE_OBJECT_PRESETS, TRAFFIC_DENSITY_PRESETS, TRAFFIC_FLOW_MODES } from '../map-objects.js';
import { broadcastPlayerState } from '../player-sync.js';
import { resolveVehicleAspectFromAzimuth, evaluateVehicleCrewReadiness } from '../vehicle-terminal.js';

let selectsInitialized = false;
let silRenderSeq = 0;

export function refreshVehicleArchetypeSelects() {
  const archSel = document.getElementById('veh-spawn-arch');
  const vedArchSel = document.getElementById('ved-arch');
  const fill = (sel) => {
    if (!sel) return;
    const prev = sel.value;
    sel.replaceChildren();
    const showScifi = Boolean(getGameSettings()?.enabledFeatures?.scifiRules);
    Object.values(getAllVehicleArchetypes()).forEach((a) => {
      if (a.scifiOnly && !showScifi) return;
      const opt = document.createElement('option');
      opt.value = a.key;
      opt.textContent = `${a.category === 'military' ? '[MIL] ' : '[CIV] '}${a.label}${a.isCustom ? ' [Custom]' : ''}`;
      sel.appendChild(opt);
    });
    if (prev && Array.from(sel.options).some((o) => o.value === prev)) sel.value = prev;
  };
  fill(archSel);
  fill(vedArchSel);
}

export function ensureVehicleSelectsPopulated() {
  if (selectsInitialized) return;
  const surfSel = document.getElementById('veh-surface-select');
  const terSurfSel = document.getElementById('veh-ter-surface');
  const obsPresSel = document.getElementById('veh-obs-preset');
  const objPresSel = document.getElementById('veh-obj-preset');
  const trfDenSel = document.getElementById('veh-traffic-density');
  const trfFlowSel = document.getElementById('veh-traffic-flow');
  const archSel = document.getElementById('veh-spawn-arch');
  const modeSel = document.getElementById('veh-ctrl-mode');
  const distSel = document.getElementById('veh-drv-distraction');
  const wpnSel = document.getElementById('veh-wpn-select');
  const vedArchSel = document.getElementById('ved-arch');
  const vedSvgSel = document.getElementById('ved-svg-class');
  if (!surfSel || !archSel || !modeSel || !wpnSel) return;

  Object.values(SURFACE_TYPES).forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.key;
    opt.textContent = `${s.label} (μ ${s.muPeak.toFixed(2)})`;
    surfSel.appendChild(opt);
    if (terSurfSel) terSurfSel.appendChild(opt.cloneNode(true));
  });

  if (obsPresSel) {
    Object.values(CHASE_OBSTACLE_PRESETS).forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.key;
      opt.textContent = p.label;
      obsPresSel.appendChild(opt);
    });
  }
  if (objPresSel) {
    Object.values(CHASE_OBJECT_PRESETS).forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.key;
      opt.textContent = p.label;
      objPresSel.appendChild(opt);
    });
  }
  if (trfDenSel) {
    Object.values(TRAFFIC_DENSITY_PRESETS).forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.key;
      opt.textContent = p.label;
      trfDenSel.appendChild(opt);
    });
  }
  if (trfFlowSel) {
    Object.values(TRAFFIC_FLOW_MODES).forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.key;
      opt.textContent = p.label;
      trfFlowSel.appendChild(opt);
    });
  }

  refreshVehicleArchetypeSelects();
  if (vedSvgSel) {
    Object.entries(VEHICLE_SILHOUETTE_TYPES).forEach(([k, lbl]) => {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = lbl;
      vedSvgSel.appendChild(opt);
    });
  }

  Object.values(VEHICLE_MANEUVER_MODES).forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.key;
    opt.textContent = m.label;
    modeSel.appendChild(opt);
  });

  if (distSel) {
    Object.values(DRIVER_DISTRACTION_PRESETS).forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.key;
      opt.textContent = d.label;
      distSel.appendChild(opt);
    });
  }

  Object.values(VEHICLE_WEAPONS).forEach((w) => {
    const opt = document.createElement('option');
    opt.value = w.key;
    opt.textContent = w.label;
    wpnSel.appendChild(opt);
  });

  const fillMap = (id, dict, labelFn = (x) => x.label) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.replaceChildren();
    Object.values(dict).forEach((item) => {
      const opt = document.createElement('option');
      opt.value = item.key;
      opt.textContent = labelFn(item);
      el.appendChild(opt);
    });
  };

  fillMap('ved-pt-config', ENGINE_CONFIGS);
  fillMap('ved-pt-fuel', ENGINE_FUEL_SPECS);
  fillMap('ved-pt-asp', ASPIRATION_PRESETS);
  fillMap('ved-pt-intake', INTAKE_MODS);
  fillMap('ved-pt-exhaust', EXHAUST_MODS);
  fillMap('ved-pt-cam', CAM_MODS);
  fillMap('ved-pt-intercooler', INTERCOOLER_MODS);
  fillMap('ved-pt-internals', INTERNALS_MODS);
  fillMap('ved-pt-ecu', ECU_MODS);
  fillMap('ved-pt-cooling', COOLING_MODS);
  fillMap('ved-pt-flywheel', FLYWHEEL_MODS);
  fillMap('ved-pt-n2o', NITROUS_MODS);
  fillMap('ved-pt-clutch', CLUTCH_PRESETS);
  fillMap('ved-pt-diff', DIFF_PRESETS);
  fillMap('ved-pt-tires', TIRE_COMPOUNDS);
  fillMap('ved-pt-brakes', BRAKE_KITS);
  fillMap('ved-pt-susp', SUSPENSION_KITS);
  fillMap('ved-pt-weight', WEIGHT_MODS);

  selectsInitialized = true;
}

export function syncVehicleAmmoDropdown(weaponKey, selectedAmmoKey = null) {
  const ammoSel = document.getElementById('veh-ammo-select');
  if (!ammoSel) return;
  const w = VEHICLE_WEAPONS[weaponKey] || VEHICLE_WEAPONS.vw_m2hb_50;
  ammoSel.replaceChildren();
  (w.ammoChoices || [w.defaultAmmo]).forEach((ak) => {
    const a = VEHICLE_AMMO[ak];
    if (!a) return;
    const opt = document.createElement('option');
    opt.value = a.key;
    opt.textContent = `${a.label} (${a.pen0Mm}mm)`;
    ammoSel.appendChild(opt);
  });
  if (selectedAmmoKey && Array.from(ammoSel.options).some((o) => o.value === selectedAmmoKey)) {
    ammoSel.value = selectedAmmoKey;
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function sampleLegacyCurve(engSpec) {
  const idle = Math.max(450, Number(engSpec?.idleRpm) || 750);
  const red = Math.max(idle + 800, Number(engSpec?.redlineRpm) || 6500);
  const step = Math.max(200, Math.round((red - idle) / 20));
  const pts = [];
  for (let r = idle; r <= red + 100; r += step) {
    const rpm = Math.min(red, r);
    const tq = computeEngineTorqueNm(engSpec, rpm, 1.0, 100, false);
    const kw = (tq * rpm * Math.PI * 2) / 60000;
    pts.push({ rpm: Math.round(rpm), torqueNm: tq, powerKw: kw, powerHp: kw * 1.34102 });
    if (rpm >= red) break;
  }
  return pts;
}

export function setVehicleEditorTab(tabKey = 'engine') {
  document.querySelectorAll('.ved-tabs .ved-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.vedTab === tabKey);
  });
  document.getElementById('ved-pane-engine')?.classList.toggle('hidden', tabKey !== 'engine');
  document.getElementById('ved-pane-drivetrain')?.classList.toggle('hidden', tabKey !== 'drivetrain');
  document.getElementById('ved-pane-chassis')?.classList.toggle('hidden', tabKey !== 'chassis');
}

export function readVehicleEditorDraftSpec() {
  const archKey = document.getElementById('ved-arch')?.value || 'civ_sedan';
  const baseArch = getVehicleArchetype(archKey);
  const rawRatios = (document.getElementById('ved-trans-ratios')?.value || '')
    .split(',')
    .map((s) => parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0.4 && n <= 18.0);
  const driveType = document.getElementById('ved-drive-type')?.value || baseArch.driveType || 'rwd';

  const ptDraft = normalizePowertrainConfig({
    usePhysicalBuilder: Boolean(document.getElementById('ved-pt-enabled')?.checked),
    config: document.getElementById('ved-pt-config')?.value,
    displacementL: Number(document.getElementById('ved-pt-disp')?.value),
    boreMm: Number(document.getElementById('ved-pt-bore')?.value),
    strokeMm: Number(document.getElementById('ved-pt-stroke')?.value),
    valvesPerCyl: Number(document.getElementById('ved-pt-valves')?.value),
    hasVvt: Boolean(document.getElementById('ved-pt-vvt')?.checked),
    camDurationDeg: Number(document.getElementById('ved-pt-camdur')?.value),
    compressionRatio: Number(document.getElementById('ved-pt-cr')?.value),
    fuelType: document.getElementById('ved-pt-fuel')?.value,
    aspiration: document.getElementById('ved-pt-asp')?.value,
    targetBoostPsi: Number(document.getElementById('ved-pt-boost')?.value),
    turboAr: Number(document.getElementById('ved-pt-ar')?.value),
    spoolRpm: Number(document.getElementById('ved-pt-spool')?.value),
    fuelOctane: Number(document.getElementById('ved-pt-octane')?.value),
    targetAfr: Number(document.getElementById('ved-pt-afr')?.value),
    sparkAdvanceDeg: Number(document.getElementById('ved-pt-spark')?.value),
    boltOns: {
      intake: document.getElementById('ved-pt-intake')?.value,
      exhaust: document.getElementById('ved-pt-exhaust')?.value,
      camProfile: document.getElementById('ved-pt-cam')?.value,
      intercooler: document.getElementById('ved-pt-intercooler')?.value,
      internals: document.getElementById('ved-pt-internals')?.value,
      ecuTune: document.getElementById('ved-pt-ecu')?.value,
      cooling: document.getElementById('ved-pt-cooling')?.value,
      flywheel: document.getElementById('ved-pt-flywheel')?.value,
      nitrous: document.getElementById('ved-pt-n2o')?.value
    },
    drivetrain: {
      clutchType: document.getElementById('ved-pt-clutch')?.value,
      diffType: document.getElementById('ved-pt-diff')?.value,
      hasLowRange: Boolean(document.getElementById('ved-pt-lowrange')?.checked)
    },
    tireCompound: document.getElementById('ved-pt-tires')?.value,
    brakeKit: document.getElementById('ved-pt-brakes')?.value,
    suspensionKit: document.getElementById('ved-pt-susp')?.value,
    weightMod: document.getElementById('ved-pt-weight')?.value,
    extras: {
      rollCage: Boolean(document.getElementById('ved-pt-rollcage')?.checked),
      bullbar: Boolean(document.getElementById('ved-pt-bullbar')?.checked),
      cabinArmor: Boolean(document.getElementById('ved-pt-cabinarmor')?.checked)
    }
  }, baseArch);

  return {
    svgClass: document.getElementById('ved-svg-class')?.value || baseArch.svgClass || 'sedan',
    driveType,
    isTracked: driveType === 'tracked',
    massKg: Number(document.getElementById('ved-mass')?.value) || baseArch.massKg,
    dragCd: Number(document.getElementById('ved-drag')?.value) || baseArch.dragCd,
    wheelRadiusM: Number(document.getElementById('ved-wheel-r')?.value) || baseArch.wheelRadiusM,
    maxBrakeDecelG: Number(document.getElementById('ved-brake-g')?.value) || baseArch.maxBrakeDecelG,
    lengthM: Number(document.getElementById('ved-len')?.value) || baseArch.lengthM,
    widthM: Number(document.getElementById('ved-wid')?.value) || baseArch.widthM,
    cgHeightM: Number(document.getElementById('ved-cg')?.value) || baseArch.cgHeightM,
    maxSteerDeg: Number(document.getElementById('ved-steer')?.value) || baseArch.maxSteerDeg,
    hasAbs: Boolean(document.getElementById('ved-abs')?.checked),
    hasEsc: Boolean(document.getElementById('ved-esc')?.checked),
    runFlatTires: Boolean(document.getElementById('ved-runflat')?.checked),
    engine: {
      label: (document.getElementById('ved-eng-label')?.value || baseArch.engine.label || 'Custom Engine').trim(),
      fuelType: document.getElementById('ved-eng-fuel')?.value || baseArch.engine.fuelType || 'gasoline',
      peakTorqueNm: Number(document.getElementById('ved-eng-torque')?.value) || baseArch.engine.peakTorqueNm,
      peakTorqueRpm: Number(document.getElementById('ved-eng-trpm')?.value) || baseArch.engine.peakTorqueRpm,
      peakPowerKw: Number(document.getElementById('ved-eng-power')?.value) || baseArch.engine.peakPowerKw,
      peakPowerRpm: Number(document.getElementById('ved-eng-prpm')?.value) || baseArch.engine.peakPowerRpm,
      idleRpm: Number(document.getElementById('ved-eng-idle')?.value) || baseArch.engine.idleRpm,
      stallRpm: Number(document.getElementById('ved-eng-stall')?.value) || baseArch.engine.stallRpm,
      redlineRpm: Number(document.getElementById('ved-eng-redline')?.value) || baseArch.engine.redlineRpm
    },
    transmission: {
      type: document.getElementById('ved-trans-type')?.value || baseArch.transmission.type || 'auto',
      finalDrive: Number(document.getElementById('ved-trans-final')?.value) || baseArch.transmission.finalDrive,
      gearRatios: rawRatios.length > 0 ? rawRatios : baseArch.transmission.gearRatios.slice(),
      reverseRatio: Number(document.getElementById('ved-trans-rev')?.value) || baseArch.transmission.reverseRatio
    },
    armorSummary: {
      hasEra: Boolean(document.getElementById('ved-era')?.checked)
    },
    powertrain: ptDraft
  };
}

export function renderVehicleDynoPreview(env = null) {
  const svg = document.getElementById('ved-dyno-svg');
  if (!svg) return null;
  const archKey = document.getElementById('ved-arch')?.value || 'civ_sedan';
  const baseArch = getVehicleArchetype(archKey);
  const draftSpec = readVehicleEditorDraftSpec();
  const effSpec = getEffectiveVehicleSpec({ archetypeKey: archKey, customSpec: draftSpec });
  const baseSpec = getEffectiveVehicleSpec(archKey);

  const curve = (effSpec.dyno?.curve && effSpec.dyno.curve.length >= 2)
    ? effSpec.dyno.curve
    : sampleLegacyCurve(effSpec.engine);
  const baseCurve = sampleLegacyCurve(baseSpec.engine);

  const qm = computeQuarterMilePerformance(effSpec, computeEngineTorqueNm);
  const dyno = effSpec.dyno || {};

  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  const peakHp = Math.round((effSpec.engine.peakPowerKw || 0) * 1.34102);
  setText('ved-stat-hp', `${peakHp} HP @ ${effSpec.engine.peakPowerRpm}`);
  setText('ved-stat-tq', `${Math.round(effSpec.engine.peakTorqueNm)} N·m @ ${effSpec.engine.peakTorqueRpm}`);
  setText('ved-stat-0100', qm.zeroTo100Sec >= 35 ? '> 35 s' : `${qm.zeroTo100Sec.toFixed(1)} s`);
  setText('ved-stat-qm', qm.quarterMileSec >= 35 ? '> 35 s' : `${qm.quarterMileSec.toFixed(1)} s @ ${Math.round(qm.quarterMileTrapKmh)}`);
  setText('ved-stat-top', `${Math.round(qm.topSpeedKmh)} km/h`);
  setText('ved-stat-pwr', `${qm.powerToWeightHpTonne} HP/t (${effSpec.massKg} kg)`);

  const alertsEl = document.getElementById('ved-dyno-alerts');
  if (alertsEl) {
    const warns = [];
    if (!draftSpec.powertrain.usePhysicalBuilder) {
      warns.push('Stock Factory Output (check Physical Engine Builder or modify an engine spec/upgrade to live-tune).');
    } else {
      const n2o = NITROUS_MODS[draftSpec.powertrain.boltOns?.nitrous];
      warns.push(`Physical Sim: Redline ${effSpec.engine.redlineRpm} RPM • Piston ${dyno.meanPistonSpeedMs ?? 0}/${dyno.safePistonSpeedMs ?? 22.8} m/s • Clutch Cap ${dyno.clutchCapNm ?? '—'} N·m${n2o?.extraKw ? ` • N₂O Ready (+${n2o.extraKw} kW)` : ''}`);
      if (dyno.knockRiskPct > 20) warns.push(`⚠ KNOCK/DETONATION RISK (${dyno.knockRiskPct}%): Raise Octane, add Intercooler, or lower Compression/Boost!`);
      if (dyno.clutchSlipping) warns.push(`⚠ CLUTCH OVER-TORQUE (${Math.round(effSpec.engine.peakTorqueNm)} > ${dyno.clutchCapNm} N·m): Upgrade Clutch Kit to prevent thermal slip!`);
      if (dyno.overPistonSpeed) warns.push(`⚠ EXCESS PISTON SPEED (${dyno.meanPistonSpeedMs} > ${dyno.safePistonSpeedMs} m/s): Upgrade to Forged Internals!`);
      if (dyno.overBoost) warns.push(`⚠ OVER-BOOST (${draftSpec.powertrain.targetBoostPsi} > ${dyno.maxSafeBoostPsi} PSI cast limit): Upgrade Pistons & Rods!`);
    }
    alertsEl.textContent = warns.join(' | ');
    alertsEl.classList.toggle('is-warn', Boolean(dyno.knockRiskPct > 20 || dyno.clutchSlipping || dyno.overPistonSpeed || dyno.overBoost));
  }

  // Draw pure SVG Dyno chart (600 x 185)
  svg.replaceChildren();
  const W = 600;
  const H = 185;
  const padL = 42;
  const padR = 42;
  const padT = 14;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allPts = [...curve, ...baseCurve];
  const minRpm = Math.min(...allPts.map((p) => p.rpm), 600);
  const maxRpm = Math.max(...allPts.map((p) => p.rpm), 7000);
  const maxYVal = Math.max(
    180,
    ...allPts.map((p) => p.torqueNm || 0),
    ...allPts.map((p) => p.powerHp || 0)
  ) * 1.08;

  const xOf = (rpm) => padL + ((rpm - minRpm) / Math.max(500, maxRpm - minRpm)) * plotW;
  const yOf = (val) => padT + plotH - (Math.max(0, val) / maxYVal) * plotH;

  const addSvg = (tag, attrs, txt = null) => {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    if (txt !== null) el.textContent = txt;
    svg.appendChild(el);
    return el;
  };

  // Horizontal grid lines + Left/Right scale ticks
  for (let i = 0; i <= 4; i++) {
    const frac = i / 4;
    const y = padT + plotH * (1 - frac);
    const val = Math.round(maxYVal * frac);
    addSvg('line', { x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1), stroke: '#1e293b', 'stroke-width': 1 });
    addSvg('text', { x: padL - 5, y: (y + 3).toFixed(1), fill: '#f59e0b', 'font-size': 9.5, 'text-anchor': 'end' }, String(val));
    addSvg('text', { x: W - padR + 5, y: (y + 3).toFixed(1), fill: '#38bdf8', 'font-size': 9.5, 'text-anchor': 'start' }, String(val));
  }

  // Vertical RPM gridlines
  const rpmStep = maxRpm > 9500 ? 2000 : 1000;
  for (let r = Math.ceil(minRpm / rpmStep) * rpmStep; r <= maxRpm; r += rpmStep) {
    const x = xOf(r);
    addSvg('line', { x1: x.toFixed(1), y1: padT, x2: x.toFixed(1), y2: H - padB, stroke: '#1e293b', 'stroke-width': 1 });
    addSvg('text', { x: x.toFixed(1), y: H - 7, fill: '#94a3b8', 'font-size': 9.5, 'text-anchor': 'middle' }, `${(r / 1000).toFixed(0)}k`);
  }

  const buildPath = (pts, key) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.rpm).toFixed(1)},${yOf(p[key]).toFixed(1)}`).join(' ');

  // Baseline stock ghost curves
  if (draftSpec.powertrain.usePhysicalBuilder && baseCurve.length >= 2) {
    addSvg('path', { d: buildPath(baseCurve, 'torqueNm'), fill: 'none', stroke: '#475569', 'stroke-width': 1.4, 'stroke-dasharray': '4 4' });
    addSvg('path', { d: buildPath(baseCurve, 'powerHp'), fill: 'none', stroke: '#334155', 'stroke-width': 1.4, 'stroke-dasharray': '4 4' });
  }

  // Current Build Torque (amber) & Power (cyan)
  if (curve.length >= 2) {
    addSvg('path', { d: buildPath(curve, 'torqueNm'), fill: 'none', stroke: '#f59e0b', 'stroke-width': 2.4, 'stroke-linejoin': 'round' });
    addSvg('path', { d: buildPath(curve, 'powerHp'), fill: 'none', stroke: '#38bdf8', 'stroke-width': 2.4, 'stroke-linejoin': 'round' });
  }

  // Axis labels
  addSvg('text', { x: padL + 4, y: padT + 10, fill: '#f59e0b', 'font-size': 9, opacity: 0.9 }, 'N·m');
  addSvg('text', { x: W - padR - 4, y: padT + 10, fill: '#38bdf8', 'font-size': 9, 'text-anchor': 'end', opacity: 0.9 }, 'HP');

  return { effSpec, qm };
}

export function populateVehicleEditorModal(vehicle, overrideSpec = null) {
  if (!vehicle) return;
  ensureVehicleSelectsPopulated();
  const baseKey = overrideSpec?.key || vehicle.archetypeKey || 'civ_sedan';
  const baseArch = getVehicleArchetype(baseKey);
  const spec = overrideSpec
    ? getEffectiveVehicleSpec({ archetypeKey: baseKey, customSpec: null })
    : getEffectiveVehicleSpec(vehicle);
  const pt = spec.powertrain || normalizePowertrainConfig(null, baseArch);

  document.getElementById('ved-modal-title').textContent = `Edit Vehicle: ${vehicle.name}`;
  document.getElementById('ved-sil-badge').textContent = VEHICLE_SILHOUETTE_TYPES[spec.svgClass] || spec.svgClass;
  document.getElementById('ved-name').value = vehicle.name || '';
  document.getElementById('ved-faction').value = vehicle.faction || 'neutral';
  document.getElementById('ved-arch').value = baseKey;
  const vedSvg = document.getElementById('ved-svg-class');
  if (vedSvg) {
    if (spec.svgClass && !Array.from(vedSvg.options).some((o) => o.value === spec.svgClass)) {
      vedSvg.add(new Option(`Custom Pack (${spec.svgClass})`, spec.svgClass));
    }
    vedSvg.value = spec.svgClass || 'sedan';
  }

  // Option 1 + Bolt-Ons + Option 3 Physical Powertrain Fields
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = Boolean(v); };

  setChk('ved-pt-enabled', pt.usePhysicalBuilder);
  setVal('ved-pt-config', pt.config);
  setVal('ved-pt-disp', pt.displacementL);
  setVal('ved-pt-fuel', pt.fuelType);
  setVal('ved-pt-cr', pt.compressionRatio);
  setVal('ved-pt-asp', pt.aspiration);

  setVal('ved-pt-intake', pt.boltOns?.intake || 'stock');
  setVal('ved-pt-exhaust', pt.boltOns?.exhaust || 'stock');
  setVal('ved-pt-cam', pt.boltOns?.camProfile || 'stock');
  setVal('ved-pt-intercooler', pt.boltOns?.intercooler || 'none');
  setVal('ved-pt-internals', pt.boltOns?.internals || 'cast_stock');
  setVal('ved-pt-ecu', pt.boltOns?.ecuTune || 'stock');
  setVal('ved-pt-cooling', pt.boltOns?.cooling || 'stock');
  setVal('ved-pt-flywheel', pt.boltOns?.flywheel || 'stock');
  setVal('ved-pt-n2o', pt.boltOns?.nitrous || 'none');

  setVal('ved-pt-bore', pt.boreMm);
  setVal('ved-pt-stroke', pt.strokeMm);
  setVal('ved-pt-valves', String(pt.valvesPerCyl || 4));
  setChk('ved-pt-vvt', pt.hasVvt);
  setVal('ved-pt-camdur', pt.camDurationDeg);
  setVal('ved-pt-boost', pt.targetBoostPsi);
  setVal('ved-pt-ar', pt.turboAr);
  setVal('ved-pt-spool', pt.spoolRpm);
  setVal('ved-pt-octane', pt.fuelOctane);
  setVal('ved-pt-afr', pt.targetAfr);
  setVal('ved-pt-spark', pt.sparkAdvanceDeg);

  // Legacy Engine fields
  setVal('ved-eng-label', spec.engine.label || '');
  setVal('ved-eng-fuel', spec.engine.fuelType || 'gasoline');
  setVal('ved-eng-torque', spec.engine.peakTorqueNm);
  setVal('ved-eng-trpm', spec.engine.peakTorqueRpm);
  setVal('ved-eng-power', spec.engine.peakPowerKw);
  setVal('ved-eng-prpm', spec.engine.peakPowerRpm);
  setVal('ved-eng-idle', spec.engine.idleRpm);
  setVal('ved-eng-stall', spec.engine.stallRpm);
  setVal('ved-eng-redline', spec.engine.redlineRpm);

  // Drivetrain & Tires
  setVal('ved-drive-type', spec.driveType || 'rwd');
  setVal('ved-trans-type', spec.transmission.type || 'auto');
  setVal('ved-trans-final', spec.transmission.finalDrive);
  setVal('ved-trans-ratios', (spec.transmission.gearRatios || []).join(', '));
  setVal('ved-trans-rev', spec.transmission.reverseRatio);
  setVal('ved-pt-clutch', pt.drivetrain?.clutchType || 'stock_organic');
  setVal('ved-pt-diff', pt.drivetrain?.diffType || 'open');
  setChk('ved-pt-lowrange', pt.drivetrain?.hasLowRange);
  setVal('ved-pt-tires', pt.tireCompound || 'economy_allseason');

  // Brakes, Suspension & Extras (show base chassis numbers so saving doesn't double-apply weightMod!)
  const rawCs = (!overrideSpec && vehicle.customSpec && typeof vehicle.customSpec === 'object') ? vehicle.customSpec : null;
  setVal('ved-pt-brakes', pt.brakeKit || 'stock_disc');
  setVal('ved-pt-susp', pt.suspensionKit || 'stock');
  setVal('ved-pt-weight', pt.weightMod || 'none');
  setChk('ved-pt-rollcage', pt.extras?.rollCage);
  setChk('ved-pt-bullbar', pt.extras?.bullbar);
  setChk('ved-pt-cabinarmor', pt.extras?.cabinArmor);

  setVal('ved-mass', rawCs?.massKg ?? baseArch.massKg);
  setVal('ved-drag', spec.dragCd);
  setVal('ved-wheel-r', spec.wheelRadiusM);
  setVal('ved-brake-g', rawCs?.maxBrakeDecelG ?? baseArch.maxBrakeDecelG);
  setVal('ved-len', spec.lengthM);
  setVal('ved-wid', spec.widthM);
  setVal('ved-cg', rawCs?.cgHeightM ?? baseArch.cgHeightM);
  setVal('ved-steer', spec.maxSteerDeg);

  setChk('ved-abs', spec.hasAbs);
  setChk('ved-esc', spec.hasEsc);
  setChk('ved-runflat', spec.runFlatTires);
  setChk('ved-era', spec.armorSummary?.hasEra);

  setVehicleEditorTab('engine');
  renderVehicleDynoPreview();
}

export async function renderVehiclesWorkspace(db, state, callbacks = {}) {
  ensureVehicleSelectsPopulated();
  const vm = db.vehicleMap || {};
  const vehicles = db.vehicles || [];
  const active = vehicles.find((v) => v.id === vm.selectedVehicleId) || vehicles[0] || null;
  const target = vehicles.find((v) => v.id === vm.targetVehicleId) || vehicles.find((v) => v.id !== active?.id) || active;

  // Toolbar controls sync
  const roadSel = document.getElementById('veh-road-select');
  if (roadSel && vm.roadPreset) roadSel.value = vm.roadPreset;
  const seedIn = document.getElementById('veh-map-seed');
  if (seedIn && document.activeElement !== seedIn) seedIn.value = vm.mapSeed || 'sector-01';
  const surfSel = document.getElementById('veh-surface-select');
  if (surfSel && vm.surfaceKey) surfSel.value = vm.surfaceKey;
  const followRoadChk = document.getElementById('veh-follow-road');
  if (followRoadChk) followRoadChk.checked = vm.followRoad !== false;
  const camFollowChk = document.getElementById('veh-cam-follow');
  if (camFollowChk) camFollowChk.checked = vm.followSelected !== false;
  const scaleBadge = document.getElementById('veh-scale-badge');
  if (scaleBadge) scaleBadge.textContent = `${Math.round(vm.viewWidthM || 240)} m`;

  // Sync Chase Map Tool Switch, Traffic Controls & Obstacle / Terrain / Object / Traffic Edit Bar
  const tool = vm.tool || 'select';
  document.getElementById('btn-veh-tool-select')?.classList.toggle('active', tool === 'select');
  document.getElementById('btn-veh-tool-place')?.classList.toggle('active', tool === 'place_vehicle');
  document.getElementById('btn-veh-tool-obs')?.classList.toggle('active', tool === 'draw_obstacle');
  document.getElementById('btn-veh-tool-ter')?.classList.toggle('active', tool === 'draw_terrain');
  document.getElementById('btn-veh-tool-obj')?.classList.toggle('active', tool === 'place_object');

  const trfCfg = vm.trafficConfig || { density: 'off', flow: 'two_way', speedKmh: 75 };
  const trfDenEl = document.getElementById('veh-traffic-density');
  const trfFlowEl = document.getElementById('veh-traffic-flow');
  const trfSpdEl = document.getElementById('veh-traffic-speed');
  if (trfDenEl && document.activeElement !== trfDenEl) trfDenEl.value = trfCfg.density || 'off';
  if (trfFlowEl && document.activeElement !== trfFlowEl) trfFlowEl.value = trfCfg.flow || 'two_way';
  if (trfSpdEl && document.activeElement !== trfSpdEl) trfSpdEl.value = trfCfg.speedKmh ?? 75;
  document.getElementById('btn-veh-traffic-clear')?.classList.toggle('hidden', !(Array.isArray(vm.traffic) && vm.traffic.length > 0));

  const selObs = vm.selectedObstacleId ? (vm.obstacles || []).find((o) => o.id === vm.selectedObstacleId) : null;
  const selTer = !selObs && vm.selectedTerrainId ? (vm.terrainZones || []).find((t) => t.id === vm.selectedTerrainId) : null;
  const selObj = !selObs && !selTer && vm.selectedObjectId ? (vm.objects || []).find((o) => o.id === vm.selectedObjectId) : null;
  const selTrf = !selObs && !selTer && !selObj && vm.selectedTrafficId ? (vm.traffic || []).find((t) => t.id === vm.selectedTrafficId) : null;
  const showObsFields = tool === 'draw_obstacle' || Boolean(selObs);
  const showTerFields = !showObsFields && (tool === 'draw_terrain' || Boolean(selTer));
  const showObjFields = !showObsFields && !showTerFields && (tool === 'place_object' || Boolean(selObj));
  const showTrfFields = !showObsFields && !showTerFields && !showObjFields && Boolean(selTrf);
  const editBar = document.getElementById('veh-map-edit-bar');
  const obsFields = document.getElementById('veh-obs-edit-fields');
  const terFields = document.getElementById('veh-ter-edit-fields');
  const objFields = document.getElementById('veh-obj-edit-fields');
  const trfFields = document.getElementById('veh-trf-edit-fields');
  if (editBar) editBar.classList.toggle('hidden', !showObsFields && !showTerFields && !showObjFields && !showTrfFields);
  if (obsFields) obsFields.classList.toggle('hidden', !showObsFields);
  if (terFields) terFields.classList.toggle('hidden', !showTerFields);
  if (objFields) objFields.classList.toggle('hidden', !showObjFields);
  if (trfFields) trfFields.classList.toggle('hidden', !showTrfFields);

  if (showObsFields) {
    const srcObs = selObs || CHASE_OBSTACLE_PRESETS[vm.drawObsPreset] || CHASE_OBSTACLE_PRESETS.jersey_barrier;
    const preEl = document.getElementById('veh-obs-preset');
    const lblEl = document.getElementById('veh-obs-label');
    const mEl = document.getElementById('veh-obs-mass');
    const stEl = document.getElementById('veh-obs-stiff');
    const intEl = document.getElementById('veh-obs-int');
    if (preEl && document.activeElement !== preEl) preEl.value = selObs ? selObs.preset : (vm.drawObsPreset || 'jersey_barrier');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = selObs ? selObs.label : srcObs.label;
    if (mEl && document.activeElement !== mEl) mEl.value = selObs ? selObs.massKg : srcObs.massKg;
    if (stEl && document.activeElement !== stEl) stEl.value = selObs ? selObs.stiffnessKNm : srcObs.stiffnessKNm;
    if (intEl && document.activeElement !== intEl) intEl.value = selObs ? Math.round(selObs.integrityPct) : 100;
    document.getElementById('btn-veh-obs-repair')?.classList.toggle('hidden', !selObs);
    document.getElementById('btn-veh-obs-delete')?.classList.toggle('hidden', !selObs);
  } else if (showTerFields) {
    const lblEl = document.getElementById('veh-ter-label');
    const sEl = document.getElementById('veh-ter-surface');
    const rEl = document.getElementById('veh-ter-radius');
    const sVal = selTer ? selTer.surfaceKey : (vm.drawTerSurface || 'ice_snow');
    if (sEl && document.activeElement !== sEl) sEl.value = sVal;
    if (lblEl && document.activeElement !== lblEl) lblEl.value = selTer ? selTer.label : (SURFACE_TYPES[sVal]?.label || 'Terrain');
    if (rEl && document.activeElement !== rEl) rEl.value = selTer ? Math.round(selTer.radiusM) : (vm.drawTerRadiusM || 18);
    document.getElementById('btn-veh-ter-delete')?.classList.toggle('hidden', !selTer);
  } else if (showObjFields) {
    const srcObj = selObj || CHASE_OBJECT_PRESETS[vm.drawObjPreset] || CHASE_OBJECT_PRESETS.vobj_tree_clump;
    const preEl = document.getElementById('veh-obj-preset');
    const lblEl = document.getElementById('veh-obj-label');
    const rotEl = document.getElementById('veh-obj-rot');
    const scEl = document.getElementById('veh-obj-scale');
    const intEl = document.getElementById('veh-obj-int');
    if (preEl && document.activeElement !== preEl) preEl.value = selObj ? selObj.preset : (vm.drawObjPreset || 'vobj_tree_clump');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = selObj ? selObj.label : srcObj.label;
    if (rotEl && document.activeElement !== rotEl) rotEl.value = selObj ? Math.round(selObj.rotationDeg || 0) : 0;
    if (scEl && document.activeElement !== scEl) scEl.value = selObj ? Number(selObj.scale || 1.0).toFixed(1) : '1.0';
    if (intEl && document.activeElement !== intEl) intEl.value = selObj ? Math.round(selObj.integrityPct ?? 100) : 100;
    document.getElementById('btn-veh-obj-repair')?.classList.toggle('hidden', !selObj);
    document.getElementById('btn-veh-obj-delete')?.classList.toggle('hidden', !selObj);
  } else if (showTrfFields && selTrf) {
    const lblEl = document.getElementById('veh-trf-label');
    const spEl = document.getElementById('veh-trf-speed');
    const stEl = document.getElementById('veh-trf-status');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = selTrf.label || '';
    if (spEl && document.activeElement !== spEl) spEl.value = Math.round(selTrf.cruiseKmh ?? 75);
    if (stEl) stEl.textContent = selTrf.damaged ? `Wreck (${Math.round(selTrf.integrityPct)}%)` : `${Math.round(selTrf.integrityPct)}% Int`;
  }

  // Render Map SVG
  const mapSvg = document.getElementById('vehicle-map-svg');
  renderVehicleMapSvg(mapSvg, db, state, callbacks.onSelectVehicle);
  broadcastPlayerState(db, null);

  // Render HUD overlay for active vehicle
  if (active) {
    const arch = getEffectiveVehicleSpec(active);
    document.getElementById('veh-hud-kmh').textContent = Math.round(active.telemetry?.speedKmh || 0);
    const g = active.drivetrain?.gear ?? 1;
    document.getElementById('veh-hud-gear').textContent = g === -1 ? 'REV' : (g === 0 ? 'NEUT' : `G${g}`);
    document.getElementById('veh-hud-rpm').textContent = `${Math.round(active.drivetrain?.rpm || 0)} RPM`;
    document.getElementById('veh-hud-drift').textContent = `Slip ${Math.round(active.telemetry?.driftAngleDeg || 0)}°`;
    document.getElementById('veh-hud-latg').textContent = `${(active.telemetry?.latAccelG || 0).toFixed(2)} G`;
    const rpmPct = Math.min(100, Math.max(0, ((active.drivetrain?.rpm || 0) / Math.max(1000, arch.engine.redlineRpm)) * 100));
    const rpmBar = document.getElementById('veh-hud-rpm-bar');
    if (rpmBar) rpmBar.style.width = `${rpmPct.toFixed(0)}%`;

    const alerts = [];
    if (active.drivetrain?.engineStalled) {
      alerts.push(active.drivetrain.restartRemainingSec > 0
        ? `CRANKING (${active.drivetrain.restartRemainingSec.toFixed(1)}s)`
        : 'STALLED');
    }
    if ((active.drivetrain?.boostPsi || 0) >= 0.5) alerts.push(`BOOST +${active.drivetrain.boostPsi.toFixed(1)} PSI`);
    if (arch.powertrain?.boltOns?.nitrous && arch.powertrain.boltOns.nitrous !== 'none' && active.drivetrain?.nitrousArmed) {
      alerts.push(`N₂O ARMED (${(active.drivetrain.nitrousRemainingSec || 0).toFixed(1)}s)`);
    }
    if (arch.powertrain?.drivetrain?.hasLowRange && active.drivetrain?.lowRangeEngaged) alerts.push('4WD LOW');
    if ((active.drivetrain?.clutchSlipPct || 0) >= 1) alerts.push(`CLUTCH SLIP ${Math.round(active.drivetrain.clutchSlipPct)}%`);
    if ((active.modules?.brakeTempC || 35) > (arch.brakeSpec?.fadeStartC || 360)) alerts.push(`BRAKE FADE ${Math.round(active.modules.brakeTempC)}°C`);
    if (active.telemetry?.rolledOver) alerts.push('ROLLED OVER');
    if (active.telemetry?.isDrifting) alerts.push('DRIFTING');
    if (active.telemetry?.isSpunOut) alerts.push('SPINOUT');
    if (active.modules?.onFire) alerts.push('ON FIRE');
    if ((active.modules?.engineTempC || 90) > 115) alerts.push(`OVERHEAT ${Math.round(active.modules.engineTempC)}°C`);
    const alertEl = document.getElementById('veh-hud-alerts');
    if (alertEl) alertEl.textContent = alerts.join(' • ');
  }

  // Fleet Cards List
  const fleetList = document.getElementById('veh-fleet-list');
  const cardTpl = document.getElementById('tpl-vehicle-card');
  if (fleetList && cardTpl) {
    fleetList.replaceChildren();
    vehicles.forEach((v) => {
      const frag = cardTpl.content.cloneNode(true);
      const card = frag.querySelector('.veh-card');
      card.classList.toggle('is-selected', Boolean(active && v.id === active.id));
      card.classList.toggle('is-target', Boolean(target && v.id === target.id && target.id !== active?.id));
      frag.querySelector('.veh-card-name').textContent = v.name;
      frag.querySelector('.veh-card-faction').textContent = v.faction.toUpperCase();
      const gTxt = v.drivetrain.gear === -1 ? 'R' : (v.drivetrain.gear === 0 ? 'N' : `G${v.drivetrain.gear}`);
      const statusTxt = v.drivetrain.engineStalled ? 'STALL' : `${Math.round(v.telemetry.speedKmh)} km/h ${gTxt}`;
      frag.querySelector('.veh-card-stats').textContent = `${statusTxt} • Hull ${Math.round(v.hullIntegrityPct)}% • Eng ${Math.round(v.modules.engine)}%`;
      card.addEventListener('click', () => callbacks.onSelectVehicle?.(v.id, false));
      frag.querySelector('.btn-veh-set-active')?.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onSelectVehicle?.(v.id, false);
      });
      frag.querySelector('.btn-veh-set-target')?.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onSelectVehicle?.(v.id, true);
      });
      frag.querySelector('.btn-veh-remove')?.addEventListener('click', (e) => {
        e.stopPropagation();
        callbacks.onRemoveVehicle?.(v.id);
      });
      fleetList.appendChild(frag);
    });
  }

  // Driving & Gearbox Controls sync
  if (active) {
    const arch = getEffectiveVehicleSpec(active);
    document.getElementById('veh-ctrl-title').textContent = `${active.name} — Drive & Gearbox`;
    const stallBadge = document.getElementById('veh-ctrl-stall-badge');
    if (stallBadge) {
      stallBadge.textContent = active.telemetry.rolledOver
        ? 'Rolled Over'
        : (active.drivetrain.engineStalled ? 'Stalled' : `${Math.round(active.drivetrain.rpm)} RPM`);
    }
    const modeEl = document.getElementById('veh-ctrl-mode');
    if (modeEl) modeEl.value = active.control.mode;

    const tgtSel = document.getElementById('veh-ctrl-target-veh');
    if (tgtSel) {
      tgtSel.replaceChildren();
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = 'None / Road Only';
      tgtSel.appendChild(noneOpt);
      vehicles.filter((o) => o.id !== active.id).forEach((o) => {
        const opt = document.createElement('option');
        opt.value = o.id;
        opt.textContent = o.name;
        tgtSel.appendChild(opt);
      });
      tgtSel.value = active.control.targetVehicleId || '';
    }

    document.getElementById('veh-ctrl-speed').value = active.control.targetSpeedKmh ?? 60;
    document.getElementById('veh-ctrl-gearmode').value = active.drivetrain.gearMode;

    const gearSel = document.getElementById('veh-ctrl-gear');
    if (gearSel) {
      gearSel.replaceChildren();
      [
        { val: '-1', lbl: 'R (Reverse)' },
        { val: '0', lbl: 'N (Neutral)' },
        ...arch.transmission.gearRatios.map((_, i) => ({ val: String(i + 1), lbl: `G${i + 1}` }))
      ].forEach((g) => {
        const opt = document.createElement('option');
        opt.value = g.val;
        opt.textContent = g.lbl;
        gearSel.appendChild(opt);
      });
      gearSel.value = String(active.drivetrain.gear ?? 1);
      gearSel.disabled = active.drivetrain.gearMode === 'auto';
    }

    const thPct = Math.round((active.control.throttle ?? 0) * 100);
    const brPct = Math.round((active.control.brake ?? 0) * 100);
    const stPct = Math.round((active.control.steerRatio ?? 0) * 100);
    document.getElementById('veh-ctrl-throttle').value = thPct;
    document.getElementById('veh-lbl-throttle').textContent = `${thPct}%`;
    document.getElementById('veh-ctrl-brake').value = brPct;
    document.getElementById('veh-lbl-brake').textContent = `${brPct}%`;
    document.getElementById('veh-ctrl-steer').value = stPct;
    document.getElementById('veh-lbl-steer').textContent = `${stPct}%`;
    document.getElementById('veh-ctrl-handbrake').checked = Boolean(active.control.handbrake);
    const n2oBtn = document.getElementById('btn-veh-n2o');
    if (n2oBtn) {
      const hasN2o = Boolean(arch.powertrain?.boltOns?.nitrous && arch.powertrain.boltOns.nitrous !== 'none');
      n2oBtn.classList.toggle('hidden', !hasN2o);
      if (hasN2o) {
        const rem = Math.max(0, Number(active.drivetrain?.nitrousRemainingSec ?? 12));
        const armed = Boolean(active.drivetrain?.nitrousArmed) && rem > 0;
        n2oBtn.classList.toggle('btn-accent-outline', armed);
        n2oBtn.textContent = rem <= 0 ? 'N₂O: Empty' : `N₂O: ${armed ? 'ARMED' : 'Off'} (${rem.toFixed(1)}s)`;
      }
    }
    const lowBtn = document.getElementById('btn-veh-lowrange');
    if (lowBtn) {
      const hasLow = Boolean(arch.powertrain?.drivetrain?.hasLowRange);
      lowBtn.classList.toggle('hidden', !hasLow);
      if (hasLow) {
        const on = Boolean(active.drivetrain?.lowRangeEngaged);
        lowBtn.classList.toggle('btn-accent-outline', on);
        lowBtn.textContent = `4WD Low: ${on ? 'ON (2.42x)' : 'Off'}`;
      }
    }
    const skillInput = document.getElementById('veh-ctrl-driver-skill');
    if (skillInput && document.activeElement !== skillInput) {
      skillInput.value = active.driverSkill ?? 6;
    }
    const pxEl = document.getElementById('veh-pos-x');
    if (pxEl && document.activeElement !== pxEl) pxEl.value = Math.round((active.pos?.xM || 0) * 10) / 10;
    const pyEl = document.getElementById('veh-pos-y');
    if (pyEl && document.activeElement !== pyEl) pyEl.value = Math.round((active.pos?.yM || 0) * 10) / 10;
    const phEl = document.getElementById('veh-pos-heading');
    if (phEl && document.activeElement !== phEl) phEl.value = Math.round(active.pos?.facingDeg || 0);
    const psEl = document.getElementById('veh-pos-speed');
    if (psEl && document.activeElement !== psEl) {
      const spSign = (active.vel?.vxFwdMs || 0) < -0.4 ? -1 : 1;
      const totMs = Math.hypot(active.vel?.vxFwdMs || 0, active.vel?.vyRightMs || 0);
      psEl.value = Math.round(spSign * totMs * 3.6);
    }
    const pdEl = document.getElementById('veh-pos-drift');
    if (pdEl && document.activeElement !== pdEl) pdEl.value = Math.round(active.telemetry?.driftAngleDeg || 0);

    const drvReadout = document.getElementById('veh-drive-readout');
    if (drvReadout) {
      const chk = active.telemetry?.lastDriveCheck;
      drvReadout.classList.remove('is-passed', 'is-failed', 'is-pending');
      if (chk) {
        drvReadout.textContent = `${chk.headline}\n${chk.whyText || chk.reason}`;
        if (chk.pending) drvReadout.classList.add('is-pending');
        else if (chk.triggered) drvReadout.classList.add(chk.passed ? 'is-passed' : 'is-failed');
      } else {
        drvReadout.textContent = 'Routine Grip — Ready to drive. Advance time; you will be prompted whenever a roll is needed.';
      }
    }

    // Driver Attention & Effectiveness sync
    const att = active.driverAttention || { watchPct: 100, steerPct: 100, pedalPct: 100, distractionKey: 'none', distractionPct: 0, autoDistract: true };
    const drvSeat = (active.seats || []).find((s) => s.role === 'driver');
    const drvChar = drvSeat?.combatantId ? (db.combatants || []).find((c) => c.id === drvSeat.combatantId) : null;
    const drvCaps = drvChar ? computeEffectiveCapabilities(drvChar, db) : null;
    const drvSkillPen = drvChar && drvCaps ? Math.max(0, (drvChar.skill || 6) - drvCaps.effectiveSkill) : 0;
    const drvConscious = drvChar ? ((drvChar.medical?.consciousness || 'conscious') === 'conscious' || drvChar.medical?.consciousness === 'stunned') : true;
    const eff = computeDriverEffectiveness(active, {
      driverSkill: active.driverSkill ?? 6,
      skillPenalty: drvSkillPen,
      driverConscious: drvConscious,
      hasDriver: true
    });

    const wEl = document.getElementById('veh-drv-watch');
    const sEl = document.getElementById('veh-drv-steer');
    const pEl = document.getElementById('veh-drv-pedal');
    if (wEl) wEl.value = Math.round(att.watchPct ?? 100);
    if (sEl) sEl.value = Math.round(att.steerPct ?? 100);
    if (pEl) pEl.value = Math.round(att.pedalPct ?? 100);
    const lwEl = document.getElementById('veh-lbl-drv-watch');
    const lsEl = document.getElementById('veh-lbl-drv-steer');
    const lpEl = document.getElementById('veh-lbl-drv-pedal');
    if (lwEl) lwEl.textContent = `${Math.round(att.watchPct ?? 100)}%`;
    if (lsEl) lsEl.textContent = `${Math.round(att.steerPct ?? 100)}%`;
    if (lpEl) lpEl.textContent = `${Math.round(att.pedalPct ?? 100)}%`;

    const dSel = document.getElementById('veh-drv-distraction');
    if (dSel && document.activeElement !== dSel) dSel.value = att.distractionKey || 'none';
    const dPctEl = document.getElementById('veh-drv-dist-pct');
    if (dPctEl && document.activeElement !== dPctEl) {
      const dispLoad = (att.distractionKey === 'custom')
        ? (att.distractionPct ?? 0)
        : (DRIVER_DISTRACTION_PRESETS[att.distractionKey || 'none']?.loadPct ?? 0);
      dPctEl.value = Math.round(dispLoad);
    }
    const autoDistEl = document.getElementById('veh-drv-auto-distract');
    if (autoDistEl) autoDistEl.checked = att.autoDistract !== false;

    const loadBadge = document.getElementById('veh-drv-load-badge');
    if (loadBadge) {
      loadBadge.textContent = !drvConscious
        ? 'Unconscious'
        : (eff.combinedLoadPct >= 50 ? `Heavily Distracted (${Math.round(eff.combinedLoadPct)}%)`
          : (eff.combinedLoadPct >= 10 ? `Distracted (${Math.round(eff.combinedLoadPct)}%)`
            : ((eff.effWatch < 0.9 || eff.effSteer < 0.9 || eff.effPedal < 0.9) ? 'Reduced Focus' : 'Focused')));
      loadBadge.classList.toggle('is-warn', eff.combinedLoadPct >= 30 || eff.effWatch < 0.6 || eff.effSteer < 0.6);
    }
    const tempEl = document.getElementById('veh-drv-temp-tag');
    if (tempEl) tempEl.textContent = eff.tempLabel ? `Temp: ${eff.tempLabel}` : '';

    const sumEl = document.getElementById('veh-drv-eff-summary');
    if (sumEl) {
      sumEl.textContent = !drvConscious
        ? 'Driver incapacitated — 0% control across Road Watch, Steering, and Pedals.'
        : `Eff: Watch ${Math.round(eff.effWatch * 100)}% (React ${eff.reactionTimeSec.toFixed(2)}s • Look ${Math.round(eff.lookAheadScale * 100)}%) | Steer ${Math.round(eff.effSteer * 100)}% (Rate ${Math.round((eff.maxSteerRatePerSec / 2.8) * 100)}%${eff.oneHanded ? ' 1-Hand' : ''}) | Pedals ${Math.round(eff.effPedal * 100)}% (Throttle ${Math.round(eff.maxThrottleScale * 100)}% / Brake ${Math.round(eff.maxBrakeScale * 100)}% • Speed ±${eff.speedKeepToleranceKmh} km/h)\nRoll Penalty Base: -${eff.rollPenaltyBase}%`;
    }

    // Tab 2: Crew Seats & Module Health
    document.getElementById('veh-crew-title').textContent = `${active.name} — Crew (${active.seats.filter((s) => s.combatantId).length}/${active.seats.length})`;
    const crEl = document.getElementById('veh-crew-readiness');
    if (crEl) {
      const cr = evaluateVehicleCrewReadiness(active, db);
      crEl.textContent = cr
        ? `FCS: +${cr.totalDispersionAddMoa} MOA sway • Traverse ${cr.turretJammed ? 'JAMMED' : `${cr.traverseRateDegS}°/s`} • Reload ${cr.effectiveReloadSec}s`
        : '';
    }
    const seatList = document.getElementById('veh-seat-list');
    const seatTpl = document.getElementById('tpl-vehicle-seat');
    if (seatList && seatTpl) {
      seatList.replaceChildren();
      active.seats.forEach((seat) => {
        const frag = seatTpl.content.cloneNode(true);
        frag.querySelector('.veh-seat-role').textContent = seat.label;
        const occupant = seat.combatantId ? (db.combatants || []).find((c) => c.id === seat.combatantId) : null;
        const statusEl = frag.querySelector('.veh-seat-status');
        if (occupant) {
          const caps = computeEffectiveCapabilities(occupant, db);
          const med = occupant.medical;
          statusEl.textContent = med?.consciousness === 'dead'
            ? 'KIA'
            : (med?.consciousness === 'unconscious'
              ? 'Unconscious'
              : (caps.isImpaired ? `Impaired (${caps.effectiveSkill.toFixed(1)})` : `Ready (${caps.effectiveSkill.toFixed(1)})`));
        } else {
          statusEl.textContent = 'Empty';
        }

        const sel = frag.querySelector('.veh-seat-select');
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '— Empty Seat —';
        sel.appendChild(emptyOpt);
        (db.combatants || []).forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = c.name;
          sel.appendChild(opt);
        });
        sel.value = seat.combatantId || '';
        sel.addEventListener('change', (e) => callbacks.onAssignSeat?.(active.id, seat.id, e.target.value || null));

        const hatchBtn = frag.querySelector('.veh-seat-hatch');
        if (hatchBtn && seat.hatchCanOpen) {
          hatchBtn.classList.remove('hidden');
          hatchBtn.textContent = seat.hatchOpen ? 'Unbuttoned' : 'Buttoned';
          hatchBtn.classList.toggle('active', Boolean(seat.hatchOpen));
          hatchBtn.addEventListener('click', () => callbacks.onToggleHatch?.(active.id, seat.id));
        }

        const medBtn = frag.querySelector('.btn-veh-seat-med');
        if (medBtn && occupant) {
          medBtn.classList.remove('hidden');
          medBtn.addEventListener('click', () => callbacks.onOpenOccupantMed?.(occupant.id));
        }

        seatList.appendChild(frag);
      });
    }

    // Subsystems & Wheels
    const modGrid = document.getElementById('veh-modules-grid');
    const modTpl = document.getElementById('tpl-veh-module-chip');
    if (modGrid && modTpl) {
      modGrid.replaceChildren();
      const modItems = [
        ['Hull Integrity', active.hullIntegrityPct],
        ['Engine', active.modules.engine],
        ['Radiator', active.modules.radiator],
        ['Fuel Cell', active.modules.fuel_tank],
        ['Transmission', active.modules.transmission],
        ['Steering', active.modules.steering],
        ['Optics / FCS', active.modules.optics_fcs],
        ['Turret / Ammo', Math.min(active.modules.turret_ring, active.modules.ammo_rack)]
      ];
      active.modules.wheels.forEach((w) => {
        modItems.push([w.label, w.blown ? 0 : w.hpPct]);
      });
      modItems.forEach(([name, pct]) => {
        const frag = modTpl.content.cloneNode(true);
        const chip = frag.querySelector('.veh-mod-chip');
        const pVal = Math.round(pct);
        frag.querySelector('.veh-mod-name').textContent = name;
        frag.querySelector('.veh-mod-pct').textContent = `${pVal}%`;
        chip.classList.toggle('is-damaged', pVal > 20 && pVal < 75);
        chip.classList.toggle('is-destroyed', pVal <= 20);
        modGrid.appendChild(frag);
      });
    }
  }

  // Tab 3: Target Silhouette & Weapon Hit Tester
  if (target) {
    const archT = getEffectiveVehicleSpec(target);
    document.getElementById('veh-sil-title').textContent = `Target: ${target.name}`;
    const aspectSel = document.getElementById('veh-aspect-select');
    const reqAspect = aspectSel?.value || 'auto';
    let aspect = reqAspect;
    if (reqAspect === 'auto') {
      if (active && target && active.id !== target.id) {
        const dx = active.pos.xM - target.pos.xM;
        const dy = active.pos.yM - target.pos.yM;
        const incAz = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
        const res = resolveVehicleAspectFromAzimuth(target.pos.facingDeg, incAz);
        aspect = typeof res === 'string' ? res : res.aspect;
      } else {
        aspect = 'front-right';
      }
    }

    const srcMode = document.getElementById('veh-shooter-source')?.value || 'vehicle_mount';
    document.getElementById('veh-wpn-row')?.classList.toggle('hidden', srcMode !== 'vehicle_mount');
    document.getElementById('veh-char-shooter-row')?.classList.toggle('hidden', srcMode !== 'combatant');
    const fmMode = document.getElementById('veh-fire-mode')?.value || 'single';
    document.getElementById('veh-burst-shots-wrap')?.classList.toggle('hidden', fmMode !== 'custom');

    const charSel = document.getElementById('veh-char-shooter-select');
    if (charSel) {
      const prevCharId = charSel.value;
      charSel.replaceChildren();
      (db.combatants || []).forEach((c) => {
        const carrier = vehicles.find((vx) => (vx.seats || []).some((s) => s.combatantId === c.id));
        const w = (db.weapons || []).find((x) => x.id === c.weaponId);
        const locTxt = carrier ? `In ${carrier.name} @ ${Math.round(carrier.telemetry?.speedKmh || 0)} km/h` : 'On Foot';
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `${c.name} [${locTxt}] — ${w ? w.name : 'Unarmed'}`;
        charSel.appendChild(opt);
      });
      if (prevCharId && Array.from(charSel.options).some((o) => o.value === prevCharId)) {
        charSel.value = prevCharId;
      } else if (db.shooterId && Array.from(charSel.options).some((o) => o.value === db.shooterId)) {
        charSel.value = db.shooterId;
      }
    }

    const syncRangeEl = document.getElementById('veh-sync-range');
    const rangeInput = document.getElementById('veh-hit-range');
    if (syncRangeEl?.checked && rangeInput && document.activeElement !== rangeInput && active && target && active.id !== target.id) {
      let originPos = active.pos;
      if (srcMode === 'combatant' && charSel?.value) {
        const c = (db.combatants || []).find((x) => x.id === charSel.value);
        const carrier = c ? vehicles.find((vx) => (vx.seats || []).some((s) => s.combatantId === c.id)) : null;
        if (carrier) originPos = carrier.pos;
        else if (c?.pos) originPos = c.pos;
      }
      const distM = Math.max(5, Math.round(Math.hypot((target.pos.xM || 0) - (originPos?.xM || 0), (target.pos.yM || 0) - (originPos?.yM || 0))));
      rangeInput.value = distM;
    }

    const svgEl = document.getElementById('veh-target-svg');
    if (svgEl) {
      svgEl.classList.toggle('show-xray', Boolean(vm.showXray));
      document.getElementById('btn-veh-xray')?.classList.toggle('active', Boolean(vm.showXray));
      const seq = ++silRenderSeq;
      const spec = await loadVehicleSilhouetteSvg(archT.svgClass, aspect);
      if (seq === silRenderSeq) {
        mountVehicleSvgSpec(svgEl, spec);
        const ns = 'http://www.w3.org/2000/svg';
        if (state.vehAimPoint) {
          const mk = document.createElementNS(ns, 'circle');
          mk.setAttribute('cx', state.vehAimPoint.x);
          mk.setAttribute('cy', state.vehAimPoint.y);
          mk.setAttribute('r', '7');
          mk.setAttribute('fill', 'none');
          mk.setAttribute('stroke', '#ef4444');
          mk.setAttribute('stroke-width', '2.5');
          svgEl.appendChild(mk);
        }
        if (Array.isArray(state.vehLastShots)) {
          state.vehLastShots.forEach((sh, idx) => {
            const c = document.createElementNS(ns, 'circle');
            c.setAttribute('cx', (sh.svgX || 0).toFixed(1));
            c.setAttribute('cy', (sh.svgY || 0).toFixed(1));
            c.setAttribute('r', idx === 0 ? '4.8' : '3.6');
            const fill = !sh.hit ? 'transparent' : (sh.outcome === 'perforated' ? '#ef4444' : '#38bdf8');
            const stroke = !sh.hit ? '#fbbf24' : (sh.outcome === 'perforated' ? '#fecaca' : '#e0f2fe');
            c.setAttribute('fill', fill);
            c.setAttribute('stroke', stroke);
            c.setAttribute('stroke-width', '1.6');
            if (!sh.hit) c.setAttribute('stroke-dasharray', '2 1.5');
            svgEl.appendChild(c);
          });
        }
      }
    }

    const wpnSel = document.getElementById('veh-wpn-select');
    const ammoSel = document.getElementById('veh-ammo-select');
    if (wpnSel && ammoSel && ammoSel.options.length === 0) {
      syncVehicleAmmoDropdown(wpnSel.value || 'vw_m2hb_50');
    }
  }

  renderPendingVehicleRollsUi(state);
}

export function renderPendingVehicleRollsUi(state) {
  const banner = document.getElementById('veh-roll-banner');
  const resBanner = document.getElementById('veh-roll-result-banner');
  const queue = Array.isArray(state?.pendingVehicleRolls) ? state.pendingVehicleRolls : [];
  const lastRes = state?.lastVehicleRollResult || null;

  if (banner) {
    banner.classList.toggle('hidden', queue.length === 0);
    if (queue.length > 0) {
      const cur = queue[0];
      const countEl = document.getElementById('veh-roll-count');
      const headEl = document.getElementById('veh-roll-headline');
      const detEl = document.getElementById('veh-roll-detail');
      const allBtn = document.getElementById('btn-veh-roll-all');
      if (countEl) countEl.textContent = queue.length > 1 ? `Roll 1/${queue.length}` : 'Roll Needed';
      if (allBtn) allBtn.classList.toggle('hidden', queue.length <= 1);
      if (cur.kind === 'crash_trauma') {
        if (headEl) headEl.textContent = `${cur.crewName} (${cur.vehicleName}) — ${cur.crushLabel} Trauma Roll`;
        if (detEl) detEl.textContent = `Incap ≤ ${cur.targetPct}% • ${cur.occupantEffG.toFixed(1)} G crew impact (leave blank for Random d100)`;
      } else {
        if (headEl) headEl.textContent = `${cur.vehicleName} (${cur.driverName}) — ${cur.dangerReason}`;
        const fTxt = Array.isArray(cur.factors) && cur.factors.length > 0 ? ` • ${cur.factors.join(', ')}` : '';
        if (detEl) detEl.textContent = `Target ≤ ${cur.targetPct}%${fTxt}`;
      }
    }
  }

  if (resBanner) {
    resBanner.classList.toggle('hidden', !lastRes);
    resBanner.classList.remove('is-passed', 'is-failed');
    if (lastRes) {
      resBanner.classList.add(lastRes.passed ? 'is-passed' : 'is-failed');
      const tEl = document.getElementById('veh-roll-res-title');
      const dEl = document.getElementById('veh-roll-res-detail');
      if (tEl) tEl.textContent = lastRes.title || '';
      if (dEl) dEl.textContent = lastRes.detail || '';
    }
  }
}
