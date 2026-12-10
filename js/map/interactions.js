import { COVER_HEIGHT_TIERS } from '../terminal.js';
import { getEffectiveObstacleParams } from '../cover-damage.js';
import { getSpeciesSpec, normalizePostureForSpecies } from '../species.js';
import { TERRAIN_PRESETS, evaluateTerrainAtPoint } from '../terrain.js';
import { MAP_OBJECT_PRESETS, getEffectiveMapObjectParams } from '../map-objects.js';
import { roundTenth } from './geometry.js';
import { mapViewState, populateTerrainTypeSelect, populateMapObjectPresetSelect, clientToWorldM } from './state.js';
import { renderTacticalMap } from './render.js';

export function syncMapSelectionBar(db) {
  const obsId = db.map?.selectedObstacleId;
  const obs = obsId ? (db.map?.obstacles || []).find((o) => o.id === obsId) : null;
  const objId = db.map?.selectedObjectId;
  const mapObj = !obs && objId ? (db.map?.objects || []).find((o) => o.id === objId) : null;
  const smkId = db.map?.selectedSmokeId;
  const smk = !obs && !mapObj && smkId ? (db.map?.smokeClouds || []).find((s) => s.id === smkId) : null;
  const terId = db.map?.selectedTerrainId;
  const ter = !obs && !mapObj && !smk && terId ? (db.map?.terrainFeatures || []).find((t) => t.id === terId) : null;
  const combBox = document.getElementById('map-sel-combatant-controls');
  const obsBox = document.getElementById('map-sel-obstacle-controls');
  const objBox = document.getElementById('map-sel-object-controls');
  const smkBox = document.getElementById('map-sel-smoke-controls');
  const terBox = document.getElementById('map-sel-terrain-controls');
  const nameEl = document.getElementById('map-sel-name');

  if (obs) {
    combBox?.classList.add('hidden');
    objBox?.classList.add('hidden');
    smkBox?.classList.add('hidden');
    terBox?.classList.add('hidden');
    obsBox?.classList.remove('hidden');
    const eff = getEffectiveObstacleParams(obs);
    if (nameEl) {
      const kindLbl = obs.obsKind === 'door' ? (obs.doorOpen ? 'Door (Open)' : 'Door') : 'Wall';
      nameEl.textContent = `${kindLbl}: ${obs.label} (${eff.effHeightM.toFixed(2)}m • ${Math.round(eff.integrityPct)}% Int)`;
    }

    const lblEl = document.getElementById('map-obs-label');
    const matEl = document.getElementById('map-obs-material');
    const thkEl = document.getElementById('map-obs-thickness');
    const hgtEl = document.getElementById('map-obs-height');
    const kindEl = document.getElementById('map-obs-kind');
    const lockEl = document.getElementById('map-obs-lock');
    const intEl = document.getElementById('map-obs-integrity');
    const toggleDoorBtn = document.getElementById('btn-map-obs-toggle-door');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = obs.label || '';
    if (matEl && document.activeElement !== matEl) matEl.value = obs.material || 'concrete';
    if (thkEl && document.activeElement !== thkEl) thkEl.value = obs.thicknessMm;
    if (hgtEl && document.activeElement !== hgtEl) hgtEl.value = obs.heightTier || 'medium';
    if (kindEl && document.activeElement !== kindEl) {
      kindEl.value = obs.obsKind === 'door' ? (obs.doorSwing === 'outswing' ? 'door_outswing' : 'door_inswing') : 'wall';
    }
    if (lockEl && document.activeElement !== lockEl) lockEl.value = obs.lockState || 'none';
    if (intEl && document.activeElement !== intEl) intEl.value = Math.round(obs.integrityPct ?? 100);
    if (toggleDoorBtn) {
      toggleDoorBtn.classList.toggle('hidden', obs.obsKind !== 'door');
      toggleDoorBtn.textContent = obs.doorOpen ? 'Close Door' : 'Open Door';
    }
    return;
  }

  if (mapObj) {
    combBox?.classList.add('hidden');
    obsBox?.classList.add('hidden');
    smkBox?.classList.add('hidden');
    terBox?.classList.add('hidden');
    objBox?.classList.remove('hidden');
    const eff = getEffectiveMapObjectParams(mapObj);
    if (nameEl) {
      nameEl.textContent = `Object: ${mapObj.label || eff.preset.shortLabel} (${eff.effHeightM.toFixed(2)}m • ${Math.round(eff.integrityPct)}% Int)`;
    }
    const lblEl = document.getElementById('map-obj-label');
    const preEl = document.getElementById('map-obj-preset');
    const xEl = document.getElementById('map-obj-x');
    const yEl = document.getElementById('map-obj-y');
    const rotEl = document.getElementById('map-obj-rot');
    const scEl = document.getElementById('map-obj-scale');
    const hEl = document.getElementById('map-obj-height');
    const matEl = document.getElementById('map-obj-material');
    const thkEl = document.getElementById('map-obj-thickness');
    const intEl = document.getElementById('map-obj-integrity');
    const tglBtn = document.getElementById('btn-map-obj-toggle');
    populateMapObjectPresetSelect(preEl);
    if (lblEl && document.activeElement !== lblEl) lblEl.value = mapObj.label || '';
    if (preEl && document.activeElement !== preEl) preEl.value = mapObj.preset || 'crate_metal';
    if (xEl && document.activeElement !== xEl) xEl.value = roundTenth(mapObj.xM || 0).toFixed(1);
    if (yEl && document.activeElement !== yEl) yEl.value = roundTenth(mapObj.yM || 0).toFixed(1);
    if (rotEl && document.activeElement !== rotEl) rotEl.value = Math.round(mapObj.rotationDeg || 0);
    if (scEl && document.activeElement !== scEl) scEl.value = Number(mapObj.scale || 1.0).toFixed(1);
    if (hEl && document.activeElement !== hEl) hEl.value = Number(mapObj.heightM || eff.effHeightM).toFixed(2);
    if (matEl && document.activeElement !== matEl) matEl.value = mapObj.material || 'concrete';
    if (thkEl && document.activeElement !== thkEl) thkEl.value = mapObj.thicknessMm;
    if (intEl && document.activeElement !== intEl) intEl.value = Math.round(mapObj.integrityPct ?? 100);
    if (tglBtn) {
      const canToggle = Boolean(eff.preset.isHeatSource || eff.preset.flippable);
      tglBtn.classList.toggle('hidden', !canToggle);
      if (eff.preset.isHeatSource) tglBtn.textContent = mapObj.lit ? 'Extinguish' : 'Light Fire';
      else if (eff.preset.flippable) tglBtn.textContent = mapObj.flipped ? 'Set Upright' : 'Flip Over';
    }
    return;
  }

  if (smk) {
    combBox?.classList.add('hidden');
    obsBox?.classList.add('hidden');
    objBox?.classList.add('hidden');
    terBox?.classList.add('hidden');
    smkBox?.classList.remove('hidden');
    if (nameEl) nameEl.textContent = 'Smoke: ' + (smk.label || 'Cloud') + ' (' + (smk.baseRadiusM || 5.5).toFixed(1) + 'm)';
    const lblEl = document.getElementById('map-smk-label');
    const preEl = document.getElementById('map-smk-preset');
    const radEl = document.getElementById('map-smk-radius');
    const durEl = document.getElementById('map-smk-duration');
    const colEl = document.getElementById('map-smk-color');
    const agEl = document.getElementById('map-smk-agent');
    const irEl = document.getElementById('map-smk-ir');
    if (lblEl && document.activeElement !== lblEl) lblEl.value = smk.label || '';
    if (preEl && document.activeElement !== preEl) preEl.value = smk.preset || 'tactical';
    if (radEl && document.activeElement !== radEl) radEl.value = smk.baseRadiusM || 5.5;
    if (durEl && document.activeElement !== durEl) durEl.value = smk.durationSec || 0;
    if (colEl && document.activeElement !== colEl) colEl.value = smk.color || '#cbd5e1';
    if (agEl && document.activeElement !== agEl) agEl.value = smk.toxicAgent || 'none';
    if (irEl && document.activeElement !== irEl) irEl.checked = Boolean(smk.irBlocking);
    return;
  }

  if (ter) {
    combBox?.classList.add('hidden');
    obsBox?.classList.add('hidden');
    objBox?.classList.add('hidden');
    smkBox?.classList.add('hidden');
    terBox?.classList.remove('hidden');
    const preset = TERRAIN_PRESETS[ter.type] || TERRAIN_PRESETS.mud;
    if (nameEl) nameEl.textContent = `Terrain: ${ter.label || preset.label} (${(ter.radiusM || 2.5).toFixed(1)}m • ${preset.moveMult.toFixed(2)}x Spd)`;
    const lblEl = document.getElementById('map-ter-label');
    const typeEl = document.getElementById('map-ter-type');
    const radEl = document.getElementById('map-ter-radius');
    populateTerrainTypeSelect(typeEl);
    if (lblEl && document.activeElement !== lblEl) lblEl.value = ter.label || '';
    if (typeEl && document.activeElement !== typeEl) typeEl.value = ter.type || 'mud';
    if (radEl && document.activeElement !== radEl) radEl.value = ter.radiusM || 2.5;
    const acidWrap = document.getElementById('map-ter-acid-wrap');
    const elecWrap = document.getElementById('map-ter-elec-wrap');
    const radWrap = document.getElementById('map-ter-rad-wrap');
    acidWrap?.classList.toggle('hidden', ter.type !== 'acid_pool');
    elecWrap?.classList.toggle('hidden', ter.type !== 'electrified_water');
    radWrap?.classList.toggle('hidden', ter.type !== 'rad_hotspot');
    const acidEl = document.getElementById('map-ter-hazard-agent');
    const voltEl = document.getElementById('map-ter-hazard-volt');
    const doseEl = document.getElementById('map-ter-hazard-rad');
    if (acidEl && document.activeElement !== acidEl) acidEl.value = ter.hazardAgent || 'sulfuric_acid';
    if (voltEl && document.activeElement !== voltEl) voltEl.value = ter.hazardVoltageV || 400;
    if (doseEl && document.activeElement !== doseEl) doseEl.value = ter.hazardDoseGyHr || 12;
    return;
  }

  obsBox?.classList.add('hidden');
  objBox?.classList.add('hidden');
  smkBox?.classList.add('hidden');
  terBox?.classList.add('hidden');
  combBox?.classList.remove('hidden');

  const selId = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
  const c = db.combatants.find((x) => x.id === selId) || null;

  const xEl = document.getElementById('map-sel-x');
  const yEl = document.getElementById('map-sel-y');
  const facEl = document.getElementById('map-sel-facing');
  const posEl = document.getElementById('map-sel-posture');
  const shBtn = document.getElementById('btn-map-set-shooter');
  const tgBtn = document.getElementById('btn-map-set-target');

  if (!c) {
    if (nameEl) nameEl.textContent = 'No Combatant';
    return;
  }
  const pos = c.pos || { xM: 0, yM: 0, facingDeg: 0 };
  if (nameEl) nameEl.textContent = c.name;
  if (xEl && document.activeElement !== xEl) xEl.value = roundTenth(pos.xM).toFixed(1);
  if (yEl && document.activeElement !== yEl) yEl.value = roundTenth(pos.yM).toFixed(1);
  if (facEl && document.activeElement !== facEl) facEl.value = Math.round(pos.facingDeg);
  if (posEl) {
    const spSpec = getSpeciesSpec(c);
    [...posEl.options].forEach((opt) => {
      const ok = spSpec.postures.includes(opt.value);
      opt.hidden = !ok;
      opt.disabled = !ok;
    });
    if (document.activeElement !== posEl) posEl.value = normalizePostureForSpecies(spSpec.key, c.posture);
  }
  if (shBtn) shBtn.classList.toggle('btn-primary', c.id === db.shooterId);
  if (tgBtn) tgBtn.classList.toggle('btn-danger', c.id === db.targetId);
}

export function bindMapInteractions(callbacks) {
  const container = document.getElementById('tactical-map-container');
  const hoverEl = document.getElementById('map-cursor-readout');
  if (!container) return;
  mapViewState.callbacks = callbacks;

  container.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !mapViewState.svgEl || !mapViewState.dbRef) return;
    const worldPt = clientToWorldM(mapViewState.svgEl, e.clientX, e.clientY);
    if (!worldPt) return;

    if (mapViewState.dbRef.map?.tool === 'grenade_aim') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      callbacks.onPickExplosivePoint?.(snap(worldPt.xM), snap(worldPt.yM));
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'wall') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      const sx = snap(worldPt.xM);
      const sy = snap(worldPt.yM);
      mapViewState.drag = { mode: 'draw_wall', x1M: sx, y1M: sy, x2M: sx, y2M: sy };
      renderTacticalMap(mapViewState.dbRef);
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'smoke') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      callbacks.onAddSmoke?.({ xM: snap(worldPt.xM), yM: snap(worldPt.yM) });
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'terrain') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      const sx = snap(worldPt.xM);
      const sy = snap(worldPt.yM);
      const radiusM = Math.max(0.5, Math.min(15, Number(mapViewState.dbRef.map?.terrainDrawDefaults?.radiusM) || 2.5));
      mapViewState.hoverWorldPt = { xM: worldPt.xM, yM: worldPt.yM };
      mapViewState.drag = { mode: 'paint_terrain', pts: [{ xM: sx, yM: sy }], radiusM };
      renderTacticalMap(mapViewState.dbRef);
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'object') {
      e.preventDefault();
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      const def = mapViewState.dbRef.map?.objectDrawDefaults || { preset: 'tree_oak', rotationDeg: 0, scale: 1.0 };
      const sx = snap(worldPt.xM);
      const sy = snap(worldPt.yM);
      mapViewState.drag = {
        mode: 'place_object',
        xM: sx,
        yM: sy,
        preset: def.preset || 'tree_oak',
        rotationDeg: def.rotationDeg || 0,
        scale: def.scale || 1.0,
        draggedRot: false
      };
      renderTacticalMap(mapViewState.dbRef);
      return;
    }

    if (mapViewState.dbRef.map?.tool === 'move') {
      e.preventDefault();
      const hitTok = e.target.closest('.map-token');
      if (hitTok) {
        const cid = hitTok.getAttribute('data-combatant-id');
        if (cid) callbacks.onSelectCombatant?.(cid);
        return;
      }
      const step = e.shiftKey ? 0.5 : 0.1;
      const snap = (v) => roundTenth(Math.round(v / step) * step);
      callbacks.onAddMoveWaypoint?.(snap(worldPt.xM), snap(worldPt.yM));
      return;
    }

    const objHandle = e.target.closest('[data-obj-handle="rotate"]');
    if (objHandle) {
      e.preventDefault();
      const oid = objHandle.getAttribute('data-object-id');
      callbacks.onSelectObject?.(oid);
      mapViewState.drag = { mode: 'rotate_obj', objectId: oid };
      return;
    }

    const objEl = e.target.closest('.map-object');
    if (objEl) {
      e.preventDefault();
      const oid = objEl.getAttribute('data-object-id');
      const obj = (mapViewState.dbRef.map?.objects || []).find((o) => o.id === oid);
      callbacks.onSelectObject?.(oid);
      if (obj) {
        mapViewState.drag = {
          mode: 'move_obj',
          objectId: oid,
          offsetX: (obj.xM || 0) - worldPt.xM,
          offsetY: (obj.yM || 0) - worldPt.yM
        };
      }
      return;
    }

    const obsHandle = e.target.closest('[data-obs-handle]');
    if (obsHandle) {
      e.preventDefault();
      const oid = obsHandle.getAttribute('data-obstacle-id');
      const end = obsHandle.getAttribute('data-obs-handle');
      callbacks.onSelectObstacle?.(oid);
      mapViewState.drag = { mode: 'move_obs_end', obstacleId: oid, end };
      return;
    }

    const obsEl = e.target.closest('.map-obstacle');
    if (obsEl) {
      e.preventDefault();
      const oid = obsEl.getAttribute('data-obstacle-id');
      const obs = (mapViewState.dbRef.map?.obstacles || []).find((o) => o.id === oid);
      callbacks.onSelectObstacle?.(oid);
      if (obs) {
        mapViewState.drag = {
          mode: 'move_obs',
          obstacleId: oid,
          startX: worldPt.xM,
          startY: worldPt.yM,
          origX1: obs.x1M,
          origY1: obs.y1M,
          origX2: obs.x2M,
          origY2: obs.y2M
        };
      }
      return;
    }

    const handleEl = e.target.closest('[data-handle="rotate"]');
    if (handleEl) {
      e.preventDefault();
      const cid = handleEl.getAttribute('data-combatant-id');
      callbacks.onSelectCombatant?.(cid);
      mapViewState.drag = { mode: 'rotate', combatantId: cid };
      return;
    }

    const tokenEl = e.target.closest('.map-token');
    if (tokenEl) {
      e.preventDefault();
      const cid = tokenEl.getAttribute('data-combatant-id');
      const comb = mapViewState.dbRef.combatants.find((x) => x.id === cid);
      const cx = comb?.pos?.xM || 0;
      const cy = comb?.pos?.yM || 0;
      callbacks.onSelectCombatant?.(cid);
      mapViewState.drag = {
        mode: 'move',
        combatantId: cid,
        offsetX: cx - worldPt.xM,
        offsetY: cy - worldPt.yM
      };
      return;
    }

    const smkEl = e.target.closest('.map-smoke-cloud');
    if (smkEl) {
      e.preventDefault();
      const sid = smkEl.getAttribute('data-smoke-id');
      const smk = (mapViewState.dbRef.map?.smokeClouds || []).find((s) => s.id === sid);
      callbacks.onSelectSmoke?.(sid);
      if (smk) {
        mapViewState.drag = {
          mode: 'move_smoke',
          smokeId: sid,
          offsetX: smk.xM - worldPt.xM,
          offsetY: smk.yM - worldPt.yM
        };
      }
      return;
    }

    const terEl = e.target.closest('.map-terrain-feature');
    if (terEl) {
      e.preventDefault();
      const tid = terEl.getAttribute('data-terrain-id');
      const tf = (mapViewState.dbRef.map?.terrainFeatures || []).find((t) => t.id === tid);
      callbacks.onSelectTerrain?.(tid);
      if (tf) {
        mapViewState.drag = {
          mode: 'move_terrain',
          terrainId: tid,
          startX: worldPt.xM,
          startY: worldPt.yM,
          origPts: (tf.pts || []).map((p) => ({ xM: p.xM, yM: p.yM }))
        };
      }
      return;
    }

    // Background drag -> Pan map
    e.preventDefault();
    const mp = mapViewState.dbRef.map;
    container.classList.add('is-panning');
    mapViewState.drag = {
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origCenterX: mp.viewCenterX,
      origCenterY: mp.viewCenterY,
      viewW: mp.viewWidthM,
      rect: container.getBoundingClientRect()
    };
  });

  window.addEventListener('mousemove', (e) => {
    const svg = mapViewState.svgEl;
    const db = mapViewState.dbRef;
    if (!svg || !db) return;

    if (!mapViewState.drag) {
      if (e.target.closest('#tactical-map-container')) {
        const pt = clientToWorldM(svg, e.clientX, e.clientY);
        if (pt) {
          mapViewState.hoverWorldPt = pt;
          if (mapViewState.brushEl && db.map?.tool === 'terrain') {
            mapViewState.brushEl.setAttribute('cx', pt.xM);
            mapViewState.brushEl.setAttribute('cy', -pt.yM);
            mapViewState.brushEl.setAttribute('display', 'inline');
          }
          if (hoverEl) {
            const terHover = evaluateTerrainAtPoint(db.map?.terrainFeatures || [], pt.xM, pt.yM);
            const terSuffix = terHover ? ` • ${terHover.label} (${terHover.moveMult.toFixed(2)}x)` : '';
            hoverEl.textContent = 'Cursor: (' + roundTenth(pt.xM).toFixed(1) + ', ' + roundTenth(pt.yM).toFixed(1) + ') m' + terSuffix;
          }
        }
      }
      return;
    }

    const d = mapViewState.drag;
    if (d.mode === 'pan') {
      const wPx = Math.max(100, d.rect.width);
      const mPerPx = d.viewW / wPx;
      const dxPx = e.clientX - d.startClientX;
      const dyPx = e.clientY - d.startClientY;
      callbacks.onPan?.(d.origCenterX - dxPx * mPerPx, d.origCenterY + dyPx * mPerPx);
      return;
    }

    const worldPt = clientToWorldM(svg, e.clientX, e.clientY);
    if (!worldPt) return;

    const step = e.shiftKey ? 0.5 : 0.1;
    const snap = (v) => roundTenth(Math.round(v / step) * step);

    if (d.mode === 'draw_wall') {
      d.x2M = snap(worldPt.xM);
      d.y2M = snap(worldPt.yM);
      renderTacticalMap(db);
    } else if (d.mode === 'paint_terrain') {
      const nx = snap(worldPt.xM);
      const ny = snap(worldPt.yM);
      mapViewState.hoverWorldPt = { xM: worldPt.xM, yM: worldPt.yM };
      const lastPt = d.pts[d.pts.length - 1];
      const minSpacing = Math.max(0.25, (d.radiusM || 2.5) * 0.25);
      if (!lastPt || Math.hypot(nx - lastPt.xM, ny - lastPt.yM) >= minSpacing) {
        d.pts.push({ xM: nx, yM: ny });
        renderTacticalMap(db);
      } else if (mapViewState.brushEl) {
        mapViewState.brushEl.setAttribute('cx', worldPt.xM);
        mapViewState.brushEl.setAttribute('cy', -worldPt.yM);
      }
    } else if (d.mode === 'place_object') {
      const dx = worldPt.xM - d.xM;
      const dy = worldPt.yM - d.yM;
      if (Math.hypot(dx, dy) >= 0.35) {
        let deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
        deg = e.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
        d.rotationDeg = deg % 360;
        d.draggedRot = true;
        renderTacticalMap(db);
      }
    } else if (d.mode === 'move_obj') {
      const nx = snap(worldPt.xM + d.offsetX);
      const ny = snap(worldPt.yM + d.offsetY);
      callbacks.onMoveObject?.(d.objectId, nx, ny);
    } else if (d.mode === 'rotate_obj') {
      const obj = (db.map?.objects || []).find((o) => o.id === d.objectId);
      if (!obj) return;
      const dx = worldPt.xM - (obj.xM || 0);
      const dy = worldPt.yM - (obj.yM || 0);
      if (Math.hypot(dx, dy) > 0.1) {
        let deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
        deg = e.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
        callbacks.onRotateObject?.(d.objectId, deg % 360);
      }
    } else if (d.mode === 'move_terrain') {
      const dx = snap(worldPt.xM - d.startX);
      const dy = snap(worldPt.yM - d.startY);
      callbacks.onMoveTerrain?.(
        d.terrainId,
        d.origPts.map((p) => ({ xM: roundTenth(p.xM + dx), yM: roundTenth(p.yM + dy) }))
      );
    } else if (d.mode === 'move_obs_end') {
      callbacks.onMoveObstacleEnd?.(d.obstacleId, d.end, snap(worldPt.xM), snap(worldPt.yM));
    } else if (d.mode === 'move_obs') {
      const dx = snap(worldPt.xM - d.startX);
      const dy = snap(worldPt.yM - d.startY);
      callbacks.onMoveObstacle?.(
        d.obstacleId,
        roundTenth(d.origX1 + dx),
        roundTenth(d.origY1 + dy),
        roundTenth(d.origX2 + dx),
        roundTenth(d.origY2 + dy)
      );
    } else if (d.mode === 'move') {
      const nx = snap(worldPt.xM + d.offsetX);
      const ny = snap(worldPt.yM + d.offsetY);
      callbacks.onMoveCombatant?.(d.combatantId, nx, ny);
    } else if (d.mode === 'move_smoke') {
      const nx = snap(worldPt.xM + d.offsetX);
      const ny = snap(worldPt.yM + d.offsetY);
      callbacks.onMoveSmoke?.(d.smokeId, nx, ny);
    } else if (d.mode === 'rotate') {
      const comb = db.combatants.find((x) => x.id === d.combatantId);
      if (!comb || !comb.pos) return;
      const dx = worldPt.xM - comb.pos.xM;
      const dy = worldPt.yM - comb.pos.yM;
      if (Math.hypot(dx, dy) > 0.05) {
        let deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        else deg = Math.round(deg);
        callbacks.onRotateCombatant?.(d.combatantId, deg % 360);
      }
    }
  });

  window.addEventListener('mouseup', () => {
    if (!mapViewState.drag) return;
    const d = mapViewState.drag;
    mapViewState.drag = null;
    container.classList.remove('is-panning');
    if (d.mode === 'draw_wall') {
      const len = Math.hypot(d.x2M - d.x1M, d.y2M - d.y1M);
      if (len >= 0.3) {
        callbacks.onAddObstacle?.({ x1M: d.x1M, y1M: d.y1M, x2M: d.x2M, y2M: d.y2M });
      } else {
        renderTacticalMap(mapViewState.dbRef);
      }
      return;
    }
    if (d.mode === 'place_object') {
      callbacks.onAddObject?.({
        preset: d.preset,
        xM: d.xM,
        yM: d.yM,
        rotationDeg: d.rotationDeg,
        scale: d.scale
      });
      return;
    }
    if (d.mode === 'paint_terrain') {
      if (Array.isArray(d.pts) && d.pts.length > 0) {
        callbacks.onAddTerrain?.({ pts: d.pts });
      } else {
        renderTacticalMap(mapViewState.dbRef);
      }
      return;
    }
    callbacks.onDragEnd?.();
  });

  container.addEventListener('wheel', (e) => {
    if (!mapViewState.svgEl || !mapViewState.dbRef) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.18 : 1 / 1.18;
    const pivot = clientToWorldM(mapViewState.svgEl, e.clientX, e.clientY);
    callbacks.onZoom?.(factor, pivot);
  }, { passive: false });
}
