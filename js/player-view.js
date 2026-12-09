/**
 * Dedicated Player-Only Map Display controller (`player.html`).
 * Renders ONLY the active 2D Tactical Combat Map or Vehicles Chase Map — zero UI chrome.
 * Automatically follows GM updates & mode switches in real time via BroadcastChannel + localStorage.
 * Optional local camera controls: scroll to zoom, drag to pan, double-click to re-lock to GM camera, `F` for fullscreen.
 */

import { loadDatabase } from './data.js';
import { renderTacticalMap } from './map.js';
import { renderVehicleMapSvg } from './vehicle-map.js';
import { subscribePlayerScreen } from './player-sync.js';

const combatMount = document.getElementById('player-combat-map');
const vehicleSvg = document.getElementById('player-vehicle-map-svg');
const stageEl = document.getElementById('player-stage');

let currentDb = loadDatabase();
let currentMode = currentDb?.uiPanels?.vehicles ? 'vehicles' : 'combat';
let currentEngagement = null;

// Optional per-mode local camera override (null = mirror GM camera automatically)
const localCam = {
  combat: null,
  vehicles: null
};

let dragState = null;

function applyLocalCameraCopy(baseDb, mode) {
  const override = localCam[mode];
  if (!override) return baseDb;
  if (mode === 'combat') {
    return Object.assign({}, baseDb, {
      map: Object.assign({}, baseDb.map || {}, {
        viewCenterX: override.cx,
        viewCenterY: override.cy,
        viewWidthM: override.widthM
      })
    });
  }
  return Object.assign({}, baseDb, {
    vehicleMap: Object.assign({}, baseDb.vehicleMap || {}, {
      followSelected: false,
      viewCenterX: override.cx,
      viewCenterY: override.cy,
      viewWidthM: override.widthM
    })
  });
}

function getEffectiveCamera(mode) {
  if (localCam[mode]) return localCam[mode];
  if (mode === 'combat') {
    const m = currentDb?.map || {};
    return {
      cx: Number(m.viewCenterX) || 0,
      cy: Number(m.viewCenterY) || 0,
      widthM: Math.min(300, Math.max(6, Number(m.viewWidthM) || 32))
    };
  }
  const vm = currentDb?.vehicleMap || {};
  let cx = Number(vm.viewCenterX) || 0;
  let cy = Number(vm.viewCenterY) || 0;
  if (vm.followSelected) {
    const activeVeh = (currentDb?.vehicles || []).find((v) => v.id === vm.selectedVehicleId) || (currentDb?.vehicles || [])[0];
    if (activeVeh?.pos) {
      cx = Number(activeVeh.pos.xM) || 0;
      cy = Number(activeVeh.pos.yM) || 0;
    }
  }
  return {
    cx,
    cy,
    widthM: Math.min(2400, Math.max(40, Number(vm.viewWidthM) || 240))
  };
}

function renderActivePlayerMap() {
  if (!currentDb) return;
  const isVehicles = currentMode === 'vehicles';
  combatMount?.classList.toggle('hidden', isVehicles);
  vehicleSvg?.classList.toggle('hidden', !isVehicles);

  const renderDb = applyLocalCameraCopy(currentDb, currentMode);
  if (isVehicles) {
    renderVehicleMapSvg(vehicleSvg, renderDb, null, null, { playerMode: true });
  } else {
    renderTacticalMap(renderDb, null, currentEngagement, {
      playerMode: true,
      container: combatMount
    });
  }
}

function bindOptionalCameraNavigation() {
  if (!stageEl) return;

  stageEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const cam = Object.assign({}, getEffectiveCamera(currentMode));
    const factor = e.deltaY > 0 ? 1.14 : 1 / 1.14;
    const minW = currentMode === 'vehicles' ? 40 : 6;
    const maxW = currentMode === 'vehicles' ? 2400 : 300;
    cam.widthM = Math.min(maxW, Math.max(minW, cam.widthM * factor));
    localCam[currentMode] = cam;
    renderActivePlayerMap();
  }, { passive: false });

  stageEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const cam = Object.assign({}, getEffectiveCamera(currentMode));
    const rect = stageEl.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startCx: cam.cx,
      startCy: cam.cy,
      widthM: cam.widthM,
      mPerPx: cam.widthM / rect.width
    };
    stageEl.setPointerCapture?.(e.pointerId);
    combatMount?.classList.add('is-panning');
    vehicleSvg?.classList.add('is-panning');
  });

  stageEl.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const dxPx = e.clientX - dragState.startX;
    const dyPx = e.clientY - dragState.startY;
    localCam[currentMode] = {
      cx: dragState.startCx - dxPx * dragState.mPerPx,
      cy: dragState.startCy + dyPx * dragState.mPerPx,
      widthM: dragState.widthM
    };
    renderActivePlayerMap();
  });

  const endDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    dragState = null;
    combatMount?.classList.remove('is-panning');
    vehicleSvg?.classList.remove('is-panning');
  };
  stageEl.addEventListener('pointerup', endDrag);
  stageEl.addEventListener('pointercancel', endDrag);

  // Double-click re-syncs local camera back to mirroring the GM view
  stageEl.addEventListener('dblclick', () => {
    localCam[currentMode] = null;
    renderActivePlayerMap();
  });

  // `F` toggles browser fullscreen cleanly for second monitor / projector display
  window.addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F') {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    } else if (e.key === 'r' || e.key === 'R') {
      localCam.combat = null;
      localCam.vehicles = null;
      renderActivePlayerMap();
    }
  });

  window.addEventListener('resize', () => renderActivePlayerMap());
}

subscribePlayerScreen(({ mode, db, engagement }) => {
  const prevMode = currentMode;
  currentDb = db;
  currentMode = mode === 'vehicles' ? 'vehicles' : 'combat';
  if (engagement !== undefined) {
    currentEngagement = engagement;
  }
  if (prevMode !== currentMode) {
    // Re-center on GM camera when GM switches between Combat & Vehicles
    localCam[currentMode] = null;
  }
  renderActivePlayerMap();
});

bindOptionalCameraNavigation();
renderActivePlayerMap();
