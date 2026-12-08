import { saveDatabase } from '../data.js';
import {
  COVER_MATERIALS,
  COVER_HEIGHT_TIERS
} from '../terminal.js';
import {
  SPECIES_CATALOG,
  getSpeciesSpec,
  normalizePostureForSpecies
} from '../species.js';
import { SMOKE_DENSITY_PRESETS } from '../visibility.js';
import {
  normalizeMedicalState,
  computeEffectiveCapabilities
} from '../medical.js';
import { DECISION_CONTEXT_PRESETS } from '../decision.js';
import { MOVE_PACE_PRESETS } from '../movement.js';
import { TERRAIN_PRESETS } from '../terrain.js';
import { normalizeObstacleObject, repairObstacleToIntact } from '../cover-damage.js';
import { bindMapInteractions } from '../map.js';
import {
  appHooks,
  clearSimState,
  db,
  drawMap,
  fitMapToCombatants,
  persistAndRefresh,
  syncDockVisibility,
  syncMapGeometryToSimulator
} from './state.js';

export function populateMapObstacleDropdowns() {
  const drawMat = document.getElementById('map-draw-material');
  const obsMat = document.getElementById('map-obs-material');
  const drawH = document.getElementById('map-draw-height');
  const obsH = document.getElementById('map-obs-height');
  const drawThk = document.getElementById('map-draw-thickness');

  [drawMat, obsMat].forEach((sel) => {
    if (!sel || sel.options.length > 0) return;
    Object.entries(COVER_MATERIALS).forEach(([k, m]) => {
      if (k !== 'none') sel.add(new Option(m.label, k));
    });
  });
  [drawH, obsH].forEach((sel) => {
    if (!sel || sel.options.length > 0) return;
    Object.entries(COVER_HEIGHT_TIERS).forEach(([k, h]) => sel.add(new Option(h.label, k)));
  });

  const drawKind = document.getElementById('map-draw-kind');
  const def = db.map?.drawDefaults;
  if (def) {
    if (drawKind && document.activeElement !== drawKind) {
      drawKind.value = def.obsKind === 'door' ? (def.doorSwing === 'outswing' ? 'door_outswing' : 'door_inswing') : 'wall';
    }
    if (drawMat && document.activeElement !== drawMat) drawMat.value = def.material;
    if (drawThk && document.activeElement !== drawThk) drawThk.value = def.thicknessMm;
    if (drawH && document.activeElement !== drawH) drawH.value = def.heightTier;
  }
}


export function bindMapPanelEvents() {
  const mapEnvBadge = document.getElementById('map-env-badge');
  mapEnvBadge?.addEventListener('click', appHooks.openAtmosphereModal);
  mapEnvBadge?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      appHooks.openAtmosphereModal();
    }
  });

  document.getElementById('btn-hide-tracker')?.addEventListener('click', () => {
    db.uiPanels.tracker = false;
    saveDatabase(db);
    syncDockVisibility();
  });
  document.getElementById('btn-hide-ballistics')?.addEventListener('click', () => {
    db.uiPanels.ballistics = false;
    saveDatabase(db);
    syncDockVisibility();
  });

  bindMapInteractions({
    onSelectCombatant(cid) {
      db.map.selectedCombatantId = cid;
      db.map.selectedObstacleId = null;
      db.map.selectedSmokeId = null;
      db.map.selectedTerrainId = null;
      persistAndRefresh();
    },
    onSelectObstacle(oid) {
      db.map.selectedObstacleId = oid;
      db.map.selectedSmokeId = null;
      db.map.selectedTerrainId = null;
      drawMap();
    },
    onSelectSmoke(sid) {
      db.map.selectedSmokeId = sid;
      db.map.selectedObstacleId = null;
      db.map.selectedTerrainId = null;
      drawMap();
    },
    onSelectTerrain(tid) {
      db.map.selectedTerrainId = tid;
      db.map.selectedObstacleId = null;
      db.map.selectedSmokeId = null;
      drawMap();
    },
    onAddTerrain({ pts }) {
      const def = db.map.terrainDrawDefaults || { type: 'mud', radiusM: 2.5 };
      const preset = TERRAIN_PRESETS[def.type] || TERRAIN_PRESETS.mud;
      if (!Array.isArray(db.map.terrainFeatures)) db.map.terrainFeatures = [];
      const cleanPts = Array.isArray(pts) && pts.length > 0
        ? pts.map((p) => ({ xM: p.xM, yM: p.yM }))
        : [];
      if (cleanPts.length === 0) return;
      const newTer = {
        id: 'ter_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        type: preset.key,
        label: preset.label,
        radiusM: Number.isFinite(def.radiusM) ? Math.min(15, Math.max(0.5, def.radiusM)) : 2.5,
        pts: cleanPts
      };
      db.map.terrainFeatures.push(newTer);
      db.map.selectedTerrainId = newTer.id;
      db.map.selectedObstacleId = null;
      db.map.selectedSmokeId = null;
      saveDatabase(db);
      appHooks.refreshBallisticsView();
    },
    onMoveTerrain(tid, pts) {
      const tf = (db.map?.terrainFeatures || []).find((t) => t.id === tid);
      if (!tf || !Array.isArray(pts) || pts.length === 0) return;
      tf.pts = pts.map((p) => ({ xM: p.xM, yM: p.yM }));
      drawMap();
    },
    onAddSmoke({ xM, yM }) {
      const def = db.map.smokeDrawDefaults || { preset: 'tactical', radiusM: 5.5, durationSec: 0, color: '#cbd5e1' };
      const spec = SMOKE_DENSITY_PRESETS[def.preset] || SMOKE_DENSITY_PRESETS.tactical;
      if (!Array.isArray(db.map.smokeClouds)) db.map.smokeClouds = [];
      const newSmk = {
        id: 'smk_gm_' + Date.now(),
        label: def.toxicAgent && def.toxicAgent !== 'none' ? `Toxic Gas (${def.toxicAgent.replace(/^[^_]+_/, '').toUpperCase()})` : 'GM Smoke',
        xM,
        yM,
        zM: 0,
        preset: def.preset || 'tactical',
        baseRadiusM: Number.isFinite(def.radiusM) ? def.radiusM : 5.5,
        peakDensity: spec.kappa,
        durationSec: Number.isFinite(def.durationSec) && def.durationSec > 0 ? def.durationSec : 0,
        ageSec: 0,
        fadeOutSec: 12,
        rampUpSec: 0.1,
        color: def.color || '#cbd5e1',
        irBlocking: Boolean(def.irBlocking),
        toxicAgent: def.toxicAgent || 'none',
        isGmManual: true
      };
      db.map.smokeClouds.push(newSmk);
      db.map.selectedSmokeId = newSmk.id;
      db.map.selectedObstacleId = null;
      db.map.selectedTerrainId = null;
      db.map.tool = 'select';
      saveDatabase(db);
      appHooks.refreshBallisticsView();
    },
    onMoveSmoke(sid, xM, yM) {
      const smk = (db.map?.smokeClouds || []).find((s) => s.id === sid);
      if (!smk) return;
      smk.xM = xM;
      smk.yM = yM;
      drawMap();
    },
    onAddObstacle({ x1M, y1M, x2M, y2M }) {
      const def = db.map.drawDefaults || { material: 'concrete', thicknessMm: 100, heightTier: 'medium', obsKind: 'wall', doorSwing: 'inswing' };
      const mat = COVER_MATERIALS[def.material] || COVER_MATERIALS.concrete;
      const isDoor = def.obsKind === 'door';
      const newObs = normalizeObstacleObject({
        id: 'obs_' + Date.now(),
        label: isDoor ? (mat.label.split(' ')[0] + ' Door') : (mat.label.split(' ')[0] + ' Cover'),
        x1M,
        y1M,
        x2M,
        y2M,
        material: def.material,
        thicknessMm: def.thicknessMm,
        heightTier: isDoor ? 'high' : def.heightTier,
        obsKind: isDoor ? 'door' : 'wall',
        doorSwing: def.doorSwing || 'inswing',
        lockState: isDoor ? 'deadbolt' : 'none',
        integrityPct: 100
      });
      db.map.obstacles.push(newObs);
      db.map.selectedObstacleId = newObs.id;
      db.map.selectedSmokeId = null;
      db.map.selectedTerrainId = null;
      db.map.tool = 'select';
      saveDatabase(db);
      appHooks.refreshBallisticsView();
    },
    onMoveObstacleEnd(oid, end, xM, yM) {
      const obs = db.map.obstacles.find((o) => o.id === oid);
      if (!obs) return;
      if (end === 'p1') {
        obs.x1M = xM;
        obs.y1M = yM;
      } else {
        obs.x2M = xM;
        obs.y2M = yM;
      }
      drawMap();
      if (db.uiPanels?.melee && appHooks.refreshMeleePanelView) appHooks.refreshMeleePanelView();
    },
    onMoveObstacle(oid, x1M, y1M, x2M, y2M) {
      const obs = db.map.obstacles.find((o) => o.id === oid);
      if (!obs) return;
      obs.x1M = x1M;
      obs.y1M = y1M;
      obs.x2M = x2M;
      obs.y2M = y2M;
      drawMap();
      if (db.uiPanels?.melee && appHooks.refreshMeleePanelView) appHooks.refreshMeleePanelView();
    },
    onMoveCombatant(cid, xM, yM) {
      const c = db.combatants.find((x) => x.id === cid);
      if (!c) return;
      c.pos.xM = xM;
      c.pos.yM = yM;
      if (cid === db.shooterId || cid === db.targetId) clearSimState();
      syncMapGeometryToSimulator();
      drawMap();
      if (db.uiPanels?.melee && appHooks.refreshMeleePanelView) appHooks.refreshMeleePanelView();
    },
    onRotateCombatant(cid, facingDeg) {
      const c = db.combatants.find((x) => x.id === cid);
      if (!c) return;
      c.pos.facingDeg = facingDeg;
      if (cid === db.shooterId || cid === db.targetId) clearSimState();
      syncMapGeometryToSimulator();
      drawMap();
      if (db.uiPanels?.melee && appHooks.refreshMeleePanelView) appHooks.refreshMeleePanelView();
    },
    onPan(centerX, centerY) {
      db.map.viewCenterX = centerX;
      db.map.viewCenterY = centerY;
      drawMap();
    },
    onZoom(factor, pivotWorld) {
      const oldW = db.map.viewWidthM;
      const newW = Math.min(300, Math.max(6, oldW * factor));
      if (pivotWorld && oldW > 0) {
        const k = newW / oldW;
        db.map.viewCenterX = pivotWorld.xM + (db.map.viewCenterX - pivotWorld.xM) * k;
        db.map.viewCenterY = pivotWorld.yM + (db.map.viewCenterY - pivotWorld.yM) * k;
      }
      db.map.viewWidthM = newW;
      saveDatabase(db);
      drawMap();
    },
    onPickExplosivePoint(xM, yM) {
      db.explosiveShot.targetX = xM;
      db.explosiveShot.targetY = yM;
      db.map.tool = 'select';
      appHooks.syncExplosiveControls();
      saveDatabase(db);
      drawMap();
    },
    onAddMoveWaypoint(xM, yM) {
      const targetCid = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
      if (targetCid) appHooks.queueMoveWaypointForCombatant(targetCid, xM, yM);
    },
    onDragEnd() {
      saveDatabase(db);
      appHooks.refreshBallisticsView();
    }
  });

  document.getElementById('btn-map-tool-select')?.addEventListener('click', () => {
    db.map.tool = 'select';
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-tool-move')?.addEventListener('click', () => {
    db.map.tool = db.map.tool === 'move' ? 'select' : 'move';
    if (!db.map.selectedCombatantId) {
      db.map.selectedCombatantId = db.shooterId || db.combatants.at(0)?.id || null;
    }
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-move-pace')?.addEventListener('change', (e) => {
    db.map.movePace = MOVE_PACE_PRESETS[e.target.value] ? e.target.value : 'tactical';
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-move-decision')?.addEventListener('change', (e) => {
    db.map.decisionContext = DECISION_CONTEXT_PRESETS[e.target.value] ? e.target.value : 'replan';
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-move-auto-face')?.addEventListener('change', (e) => {
    db.map.moveAutoFace = Boolean(e.target.checked);
    saveDatabase(db);
  });
  document.getElementById('btn-map-clear-moves')?.addEventListener('click', () => {
    const cid = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
    const c = db.combatants.find((x) => x.id === cid);
    if (!c) return;
    c.moveQueue = [];
    appHooks.reconcileDecisionAfterCancel(c);
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    persistAndRefresh();
    if (db.simMode === 'full' || db.simMode === 'melee') appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-tool-wall')?.addEventListener('click', () => {
    db.map.tool = 'wall';
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-tool-smoke')?.addEventListener('click', () => {
    db.map.tool = db.map.tool === 'smoke' ? 'select' : 'smoke';
    const def = db.map.smokeDrawDefaults || { preset: 'tactical', radiusM: 5.5, durationSec: 0, color: '#cbd5e1', irBlocking: false };
    const preEl = document.getElementById('map-smoke-draw-preset');
    const radEl = document.getElementById('map-smoke-draw-radius');
    const durEl = document.getElementById('map-smoke-draw-duration');
    const colEl = document.getElementById('map-smoke-draw-color');
    const agEl = document.getElementById('map-smoke-draw-agent');
    const irEl = document.getElementById('map-smoke-draw-ir');
    if (preEl) preEl.value = def.preset || 'tactical';
    if (radEl) radEl.value = def.radiusM ?? 5.5;
    if (durEl) durEl.value = def.durationSec ?? 0;
    if (colEl) colEl.value = def.color || '#cbd5e1';
    if (agEl) agEl.value = def.toxicAgent || 'none';
    if (irEl) irEl.checked = Boolean(def.irBlocking);
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-clear-smoke')?.addEventListener('click', () => {
    db.map.smokeClouds = [];
    db.map.selectedSmokeId = null;
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });

  document.getElementById('map-smoke-draw-preset')?.addEventListener('change', (e) => {
    db.map.smokeDrawDefaults.preset = e.target.value;
    const spec = SMOKE_DENSITY_PRESETS[e.target.value];
    if (spec) {
      db.map.smokeDrawDefaults.radiusM = spec.defaultRadiusM;
      const radEl = document.getElementById('map-smoke-draw-radius');
      if (radEl) radEl.value = spec.defaultRadiusM;
    }
    saveDatabase(db);
  });
  document.getElementById('map-smoke-draw-radius')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isFinite(val) && val >= 1.5) {
      db.map.smokeDrawDefaults.radiusM = Math.min(25, val);
      saveDatabase(db);
    }
  });
  document.getElementById('map-smoke-draw-duration')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    db.map.smokeDrawDefaults.durationSec = Number.isFinite(val) && val > 0 ? val : 0;
    saveDatabase(db);
  });
  document.getElementById('map-smoke-draw-color')?.addEventListener('change', (e) => {
    db.map.smokeDrawDefaults.color = e.target.value;
    saveDatabase(db);
  });
  document.getElementById('map-smoke-draw-agent')?.addEventListener('change', (e) => {
    db.map.smokeDrawDefaults.toxicAgent = e.target.value || 'none';
    if (e.target.value !== 'none' && db.map.smokeDrawDefaults.color === '#cbd5e1') {
      db.map.smokeDrawDefaults.color = e.target.value.startsWith('nerve') ? '#c084fc' : '#a3e635';
      const colEl = document.getElementById('map-smoke-draw-color');
      if (colEl) colEl.value = db.map.smokeDrawDefaults.color;
    }
    saveDatabase(db);
  });
  document.getElementById('map-smoke-draw-ir')?.addEventListener('change', (e) => {
    db.map.smokeDrawDefaults.irBlocking = Boolean(e.target.checked);
    saveDatabase(db);
  });

  const getSelectedSmoke = () => (db.map?.smokeClouds || []).find((s) => s.id === db.map?.selectedSmokeId) || null;
  document.getElementById('map-smk-label')?.addEventListener('input', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.label = e.target.value;
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-smk-preset')?.addEventListener('change', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.preset = e.target.value;
    smk.peakDensity = (SMOKE_DENSITY_PRESETS[smk.preset] || SMOKE_DENSITY_PRESETS.tactical).kappa;
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-smk-radius')?.addEventListener('input', (e) => {
    const smk = getSelectedSmoke();
    const val = parseFloat(e.target.value);
    if (!smk || !Number.isFinite(val) || val < 1.5) return;
    smk.baseRadiusM = Math.min(25, val);
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-smk-duration')?.addEventListener('input', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    const val = parseFloat(e.target.value);
    smk.durationSec = Number.isFinite(val) && val > 0 ? val : 0;
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-smk-color')?.addEventListener('change', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.color = e.target.value;
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-smk-agent')?.addEventListener('change', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.toxicAgent = e.target.value || 'none';
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-smk-ir')?.addEventListener('change', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.irBlocking = Boolean(e.target.checked);
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-smk-delete')?.addEventListener('click', () => {
    const id = db.map?.selectedSmokeId;
    if (!id) return;
    db.map.smokeClouds = (db.map.smokeClouds || []).filter((s) => s.id !== id);
    db.map.selectedSmokeId = null;
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-map-tool-terrain')?.addEventListener('click', () => {
    db.map.tool = db.map.tool === 'terrain' ? 'select' : 'terrain';
    const def = db.map.terrainDrawDefaults || { type: 'mud', radiusM: 2.5 };
    const typEl = document.getElementById('map-terrain-type');
    const radEl = document.getElementById('map-terrain-radius');
    if (typEl) typEl.value = TERRAIN_PRESETS[def.type] ? def.type : 'mud';
    if (radEl) radEl.value = def.radiusM ?? 2.5;
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-clear-terrain')?.addEventListener('click', () => {
    db.map.terrainFeatures = [];
    db.map.selectedTerrainId = null;
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-terrain-type')?.addEventListener('change', (e) => {
    if (TERRAIN_PRESETS[e.target.value]) {
      db.map.terrainDrawDefaults.type = e.target.value;
      saveDatabase(db);
      drawMap();
    }
  });
  document.getElementById('map-terrain-radius')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isFinite(val) && val >= 0.5) {
      db.map.terrainDrawDefaults.radiusM = Math.min(15, val);
      saveDatabase(db);
      drawMap();
    }
  });

  const getSelectedTerrain = () => (db.map?.terrainFeatures || []).find((t) => t.id === db.map?.selectedTerrainId) || null;
  document.getElementById('map-ter-label')?.addEventListener('input', (e) => {
    const tf = getSelectedTerrain();
    if (!tf) return;
    tf.label = e.target.value;
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-ter-type')?.addEventListener('change', (e) => {
    const tf = getSelectedTerrain();
    const nextPreset = TERRAIN_PRESETS[e.target.value];
    if (!tf || !nextPreset) return;
    const prevPreset = TERRAIN_PRESETS[tf.type];
    if (!tf.label || (prevPreset && tf.label === prevPreset.label)) {
      tf.label = nextPreset.label;
    }
    tf.type = nextPreset.key;
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-ter-radius')?.addEventListener('input', (e) => {
    const tf = getSelectedTerrain();
    const val = parseFloat(e.target.value);
    if (!tf || !Number.isFinite(val) || val < 0.5) return;
    tf.radiusM = Math.min(15, val);
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-ter-hazard-agent')?.addEventListener('change', (e) => {
    const tf = getSelectedTerrain();
    if (!tf) return;
    tf.hazardAgent = e.target.value || 'sulfuric_acid';
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-ter-hazard-volt')?.addEventListener('input', (e) => {
    const tf = getSelectedTerrain();
    const val = parseFloat(e.target.value);
    if (!tf || !Number.isFinite(val) || val < 12) return;
    tf.hazardVoltageV = val;
    saveDatabase(db);
  });
  document.getElementById('map-ter-hazard-rad')?.addEventListener('input', (e) => {
    const tf = getSelectedTerrain();
    const val = parseFloat(e.target.value);
    if (!tf || !Number.isFinite(val) || val < 0.05) return;
    tf.hazardDoseGyHr = val;
    saveDatabase(db);
  });
  document.getElementById('btn-map-ter-delete')?.addEventListener('click', () => {
    const id = db.map?.selectedTerrainId;
    if (!id) return;
    db.map.terrainFeatures = (db.map.terrainFeatures || []).filter((t) => t.id !== id);
    db.map.selectedTerrainId = null;
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('map-draw-kind')?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val === 'door_inswing' || val === 'door_outswing') {
      db.map.drawDefaults.obsKind = 'door';
      db.map.drawDefaults.doorSwing = val === 'door_outswing' ? 'outswing' : 'inswing';
      db.map.drawDefaults.material = 'hardwood';
      db.map.drawDefaults.thicknessMm = 45;
      db.map.drawDefaults.heightTier = 'high';
    } else {
      db.map.drawDefaults.obsKind = 'wall';
    }
    syncMapDrawInputs();
    saveDatabase(db);
  });
  document.getElementById('map-draw-material')?.addEventListener('change', (e) => {
    const k = e.target.value;
    db.map.drawDefaults.material = k;
    const mat = COVER_MATERIALS[k];
    if (mat && mat.defaultMm > 0) {
      db.map.drawDefaults.thicknessMm = mat.defaultMm;
      const thkEl = document.getElementById('map-draw-thickness');
      if (thkEl) thkEl.value = mat.defaultMm;
    }
    saveDatabase(db);
  });
  document.getElementById('map-draw-thickness')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (Number.isFinite(val) && val > 0) {
      db.map.drawDefaults.thicknessMm = val;
      saveDatabase(db);
    }
  });
  document.getElementById('map-draw-height')?.addEventListener('change', (e) => {
    db.map.drawDefaults.heightTier = e.target.value;
    saveDatabase(db);
  });

  const getSelectedObs = () => (db.map?.obstacles || []).find((o) => o.id === db.map?.selectedObstacleId) || null;
  document.getElementById('map-obs-label')?.addEventListener('input', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    obs.label = e.target.value;
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-obs-material')?.addEventListener('change', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    obs.material = e.target.value;
    const mat = COVER_MATERIALS[obs.material];
    if (mat && mat.defaultMm > 0) obs.thicknessMm = mat.defaultMm;
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-obs-thickness')?.addEventListener('input', (e) => {
    const obs = getSelectedObs();
    const val = parseFloat(e.target.value);
    if (!obs || !Number.isFinite(val) || val <= 0) return;
    obs.thicknessMm = val;
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-obs-height')?.addEventListener('change', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    obs.heightTier = e.target.value;
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-obs-kind')?.addEventListener('change', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    const v = e.target.value;
    if (v === 'door_inswing' || v === 'door_outswing') {
      obs.obsKind = 'door';
      obs.doorSwing = v === 'door_outswing' ? 'outswing' : 'inswing';
      obs.heightTier = 'high';
      if (!obs.lockState || obs.lockState === 'none') obs.lockState = 'deadbolt';
    } else {
      obs.obsKind = 'wall';
      obs.doorOpen = false;
      obs.lockState = 'none';
    }
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-obs-lock')?.addEventListener('change', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    obs.lockState = e.target.value;
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-obs-integrity')?.addEventListener('input', (e) => {
    const obs = getSelectedObs();
    const val = parseFloat(e.target.value);
    if (!obs || !Number.isFinite(val)) return;
    obs.integrityPct = Math.max(0, Math.min(100, val));
    if (obs.integrityPct <= 0 && (!obs.breachGaps || obs.breachGaps.length === 0)) {
      obs.breached = true;
      if (obs.obsKind === 'door') obs.doorOpen = true;
    } else if (obs.integrityPct > 0 && (!obs.breachGaps || obs.breachGaps.length === 0) && !obs.doorOpen) {
      obs.breached = false;
    }
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-obs-toggle-door')?.addEventListener('click', () => {
    const obs = getSelectedObs();
    if (!obs || obs.obsKind !== 'door') return;
    obs.doorOpen = !obs.doorOpen;
    obs.breached = obs.doorOpen || obs.integrityPct <= 0;
    if (obs.doorOpen && obs.lockState && obs.lockState !== 'none') obs.lockState = 'none';
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-obs-repair')?.addEventListener('click', () => {
    const obs = getSelectedObs();
    if (!obs) return;
    repairObstacleToIntact(obs);
    saveDatabase(db);
    drawMap();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-obs-breach')?.addEventListener('click', () => {
    const obs = getSelectedObs();
    if (obs && appHooks.openBreachingWithObstacle) {
      appHooks.openBreachingWithObstacle(obs.id);
    }
  });
  document.getElementById('btn-map-obs-delete')?.addEventListener('click', () => {
    const id = db.map?.selectedObstacleId;
    if (!id) return;
    db.map.obstacles = (db.map.obstacles || []).filter((o) => o.id !== id);
    db.map.selectedObstacleId = null;
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-map-sync')?.addEventListener('click', () => {
    db.map.syncGeometry = !db.map.syncGeometry;
    syncMapGeometryToSimulator();
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-zoom-in')?.addEventListener('click', () => {
    db.map.viewWidthM = Math.max(6, db.map.viewWidthM / 1.3);
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-zoom-out')?.addEventListener('click', () => {
    db.map.viewWidthM = Math.min(300, db.map.viewWidthM * 1.3);
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-center')?.addEventListener('click', () => {
    fitMapToCombatants();
    saveDatabase(db);
    drawMap();
  });

  const getSelectedMapCombatant = () => {
    const id = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
    return db.combatants.find((c) => c.id === id) || null;
  };
  document.getElementById('map-sel-x')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    const c = getSelectedMapCombatant();
    if (!c || !Number.isFinite(val)) return;
    c.pos.xM = val;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    syncMapGeometryToSimulator();
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-sel-y')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    const c = getSelectedMapCombatant();
    if (!c || !Number.isFinite(val)) return;
    c.pos.yM = val;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    syncMapGeometryToSimulator();
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-sel-facing')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    const c = getSelectedMapCombatant();
    if (!c || !Number.isFinite(val)) return;
    c.pos.facingDeg = ((val % 360) + 360) % 360;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    syncMapGeometryToSimulator();
    saveDatabase(db);
    appHooks.refreshBallisticsView();
  });
  document.getElementById('map-sel-posture')?.addEventListener('change', (e) => {
    const c = getSelectedMapCombatant();
    if (!c) return;
    const caps = computeEffectiveCapabilities(c, db);
    const normP = normalizePostureForSpecies(c.species, e.target.value);
    c.posture = caps.maxPosture === 'Prone' ? 'Prone' : normP;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-set-shooter')?.addEventListener('click', () => {
    const c = getSelectedMapCombatant();
    if (!c) return;
    db.shooterId = c.id;
    clearSimState();
    syncMapGeometryToSimulator();
    appHooks.syncTargetControls();
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });
  document.getElementById('btn-map-set-target')?.addEventListener('click', () => {
    const c = getSelectedMapCombatant();
    if (!c) return;
    db.targetId = c.id;
    clearSimState();
    syncMapGeometryToSimulator();
    appHooks.syncTargetControls();
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });
  window.addEventListener('resize', () => drawMap());


  const animalSpSelect = document.getElementById('tracker-animal-species');
  if (animalSpSelect && animalSpSelect.options.length === 0) {
    Object.values(SPECIES_CATALOG).filter((sp) => sp.isAnimal).forEach((sp) => {
      animalSpSelect.add(new Option(sp.label, sp.key));
    });
  }
  document.getElementById('btn-add-animal')?.addEventListener('click', () => {
    const spKey = animalSpSelect?.value || 'canine';
    const sp = getSpeciesSpec(spKey);
    if (!sp.isAnimal) return;
    const sameCount = db.combatants.filter((c) => c.species === sp.key).length;
    const baseTitle = sp.label.split(' (')[0];
    const newName = baseTitle + ' #' + (sameCount + 1);
    const tPos = db.combatants.find((c) => c.id === db.targetId)?.pos || { xM: 2, yM: 0 };
    const offsetAngle = ((db.combatants.length * 67) % 360) * (Math.PI / 180);
    const spawnX = Math.round((tPos.xM + Math.cos(offsetAngle) * (2.5 + sameCount * 0.6)) * 10) / 10;
    const spawnY = Math.round((tPos.yM + Math.sin(offsetAngle) * (2.5 + sameCount * 0.6)) * 10) / 10;
    const animal = {
      id: 'char_' + sp.key + '_' + Date.now(),
      name: newName,
      species: sp.key,
      stance: 'auto',
      canShoot: false,
      weaponId: null,
      ammoId: null,
      meleeWeaponId: sp.defaultMeleeWeaponId,
      shieldId: 'shd_none',
      posture: 'Standing',
      heightCm: sp.defaultHeightCm,
      massKg: sp.defaultMassKg,
      zeroRangeM: 50,
      skill: sp.defaultSkill,
      marksmanship: sp.defaultMarksmanship ?? 1,
      archerySkill: sp.defaultArcherySkill ?? 1,
      meleeSkill: sp.defaultMeleeSkill,
      throwSkill: sp.defaultThrowSkill ?? 1,
      strength: sp.defaultStrength,
      agility: sp.defaultAgility ?? 5,
      endurance: sp.defaultEndurance ?? 5,
      muzzleDevice: 'none',
      choke: 'none',
      bodyArmor: 'none',
      helmet: 'none',
      visionOptic: 'none',
      pos: { xM: spawnX, yM: spawnY, facingDeg: 270 },
      inventory: [],
      actionQueue: [],
      moveQueue: [],
      decision: null
    };
    animal.medical = normalizeMedicalState(null, animal);
    db.combatants.push(animal);
    db.targetId = animal.id;
    db.map.selectedCombatantId = animal.id;
    clearSimState();
    syncMapGeometryToSimulator();
    appHooks.syncTargetControls();
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });

}

Object.assign(appHooks, {
  populateMapObstacleDropdowns
});
