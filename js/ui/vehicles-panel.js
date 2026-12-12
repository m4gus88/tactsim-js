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
  getEffectiveVehicleSpec,
  computeDriverEffectiveness
} from '../vehicles.js';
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

export function populateVehicleEditorModal(vehicle, overrideSpec = null) {
  if (!vehicle) return;
  ensureVehicleSelectsPopulated();
  const spec = overrideSpec || getEffectiveVehicleSpec(vehicle);
  document.getElementById('ved-modal-title').textContent = `Edit Vehicle: ${vehicle.name}`;
  document.getElementById('ved-sil-badge').textContent = VEHICLE_SILHOUETTE_TYPES[spec.svgClass] || spec.svgClass;
  document.getElementById('ved-name').value = vehicle.name || '';
  document.getElementById('ved-faction').value = vehicle.faction || 'neutral';
  document.getElementById('ved-arch').value = overrideSpec?.key || vehicle.archetypeKey || 'civ_sedan';
  const vedSvg = document.getElementById('ved-svg-class');
  if (vedSvg) {
    if (spec.svgClass && !Array.from(vedSvg.options).some((o) => o.value === spec.svgClass)) {
      vedSvg.add(new Option(`Custom Pack (${spec.svgClass})`, spec.svgClass));
    }
    vedSvg.value = spec.svgClass || 'sedan';
  }

  document.getElementById('ved-eng-label').value = spec.engine.label || '';
  document.getElementById('ved-eng-fuel').value = spec.engine.fuelType || 'gasoline';
  document.getElementById('ved-eng-torque').value = spec.engine.peakTorqueNm;
  document.getElementById('ved-eng-trpm').value = spec.engine.peakTorqueRpm;
  document.getElementById('ved-eng-power').value = spec.engine.peakPowerKw;
  document.getElementById('ved-eng-prpm').value = spec.engine.peakPowerRpm;
  document.getElementById('ved-eng-idle').value = spec.engine.idleRpm;
  document.getElementById('ved-eng-stall').value = spec.engine.stallRpm;
  document.getElementById('ved-eng-redline').value = spec.engine.redlineRpm;

  document.getElementById('ved-drive-type').value = spec.driveType || 'rwd';
  document.getElementById('ved-trans-type').value = spec.transmission.type || 'auto';
  document.getElementById('ved-trans-final').value = spec.transmission.finalDrive;
  document.getElementById('ved-trans-ratios').value = (spec.transmission.gearRatios || []).join(', ');
  document.getElementById('ved-trans-rev').value = spec.transmission.reverseRatio;

  document.getElementById('ved-mass').value = spec.massKg;
  document.getElementById('ved-drag').value = spec.dragCd;
  document.getElementById('ved-wheel-r').value = spec.wheelRadiusM;
  document.getElementById('ved-brake-g').value = spec.maxBrakeDecelG;
  document.getElementById('ved-len').value = spec.lengthM;
  document.getElementById('ved-wid').value = spec.widthM;
  document.getElementById('ved-cg').value = spec.cgHeightM;
  document.getElementById('ved-steer').value = spec.maxSteerDeg;

  document.getElementById('ved-abs').checked = Boolean(spec.hasAbs);
  document.getElementById('ved-esc').checked = Boolean(spec.hasEsc);
  document.getElementById('ved-runflat').checked = Boolean(spec.runFlatTires);
  document.getElementById('ved-era').checked = Boolean(spec.armorSummary?.hasEra);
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
      drvReadout.classList.remove('is-passed', 'is-failed');
      if (chk) {
        drvReadout.textContent = `${chk.headline}\n${chk.whyText || chk.reason}`;
        if (chk.triggered) drvReadout.classList.add(chk.passed ? 'is-passed' : 'is-failed');
      } else {
        drvReadout.textContent = 'Routine Grip — Ready to drive. Enter optional d100 or click +2.0s Chase.';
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
}
