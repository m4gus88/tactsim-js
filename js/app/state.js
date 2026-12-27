import {
  loadDatabase,
  saveDatabase
} from '../data.js';
import { resolveCombatantLauncherSetup } from '../attachments.js';
import {
  normalizePostureForSpecies,
  canCombatantShoot
} from '../species.js';
import {
  computeEffectiveCapabilities,
  stopActiveBurnOnCombatant
} from '../medical.js';
import {
  formatClock,
  renderCombatantTracker,
  renderTimeline,
  renderActiveExplosivesList,
  renderActiveBulletsList,
  syncMeleeControls,
  renderWorkbenchImpairmentCallout,
  populateTerminalOverrideOptions
} from '../ui.js';
import {
  renderTacticalMap,
  computeShooterTargetGeometry
} from '../map.js';
import { broadcastPlayerState } from '../player-sync.js';

export let db = loadDatabase();
export function setDb(nextDb) {
  db = nextDb;
}

export const appState = {
  lastSimResult: null,
  lastMapEngagement: null,
  lastMeleeOutcome: null,
  lastMeleePanelResult: null,
  lastMeleeExchangeMeta: null,
  inspectedVictimId: null,
  selectedDetonationId: null,
  selectedBurstShotIdx: 0,
  customBurstShots: 3,
  dmActiveTab: 'characters',
  dmSelectedId: db.combatants.at(0) ? db.combatants.at(0).id : null,
  nbSelectedId: null,
  nbSearch: '',
  nbCategoryFilter: 'all',
  dmStagedAmmo: [],
  dmAiStatus: { msg: '', kind: '' },
  dmAiBusy: false,
  medModalCharId: null,
  invModalCharId: null,
  physModalCharId: null,
  exportSelectionIds: {},
  exportCatController: null,
  pendingImportInspected: null,
  importSelectionIds: {},
  importCatController: null,
  selectedMedWoundId: null,
  lastStepEvents: null,
  recentEventLog: [],
  timelineEventLogOpen: false,
  timelineEventStripDismissed: false,
  lastSyncedAimKey: null,
  mapAiOpen: false,
  mapAiKeyEdit: false,
  vehAiOpen: false,
  vehAiKeyEdit: false,
  stagedWorkbenchOrder: null,
  stagedMeleeOrder: null,
  pendingReadyOrders: [],
  pendingVehicleRolls: [],
  lastVehicleRollResult: null
};

export const appHooks = {};

export function togglePanel(panelKey) {
  if (!db.uiPanels) db.uiPanels = {};
  db.uiPanels[panelKey] = !Boolean(db.uiPanels[panelKey]);
  syncDockVisibility();
  saveDatabase(db);
}
export function drawMap() {
  const activeEng = (db.simMode === 'direct' || db.simMode === 'explosive' || db.simMode === 'melee' || appState.lastSimResult) ? appState.lastMapEngagement : null;
  renderTacticalMap(db, appState.lastSimResult, activeEng);
  broadcastPlayerState(db, activeEng);
}

export function clearSimState() {
  appState.lastSimResult = null;
  appState.lastMapEngagement = null;
  appState.lastMeleeOutcome = null;
  appState.inspectedVictimId = null;
}

export function getCombatantOverrides(combatantId) {
  if (!combatantId) return db.terminalOverrides;
  if (!db.terminalOverridesByCombatant || typeof db.terminalOverridesByCombatant !== 'object') {
    db.terminalOverridesByCombatant = {};
  }
  if (!db.terminalOverridesByCombatant[combatantId]) {
    if (combatantId === db.targetId && db.terminalOverrides) {
      db.terminalOverridesByCombatant[combatantId] = Object.assign({}, db.terminalOverrides);
    } else {
      db.terminalOverridesByCombatant[combatantId] = {
        coverMaterial: 'auto',
        coverThicknessMm: 0,
        bodyArmor: 'character',
        helmet: 'character'
      };
    }
  }
  return db.terminalOverridesByCombatant[combatantId];
}

export function syncDockVisibility() {
  const showTracker = db.uiPanels?.tracker !== false;
  const showBallistics = db.uiPanels?.ballistics !== false;
  const showMelee = Boolean(db.uiPanels?.melee);
  const showVehicles = Boolean(db.uiPanels?.vehicles);
  const isAdv = Boolean(db.uiPanels?.workbenchAdvanced);
  const isMeleeAdv = Boolean(db.uiPanels?.meleeAdvanced);
  const isTlCollapsed = Boolean(db.uiPanels?.timelineCollapsed);

  document.getElementById('mount-tracker')?.classList.toggle('hidden', !showTracker);
  document.getElementById('mount-ballistics')?.classList.toggle('hidden', !showBallistics);
  document.getElementById('mount-melee')?.classList.toggle('hidden', !showMelee);

  const dockEmpty = !showTracker && !showBallistics && !showMelee;
  document.getElementById('right-dock')?.classList.toggle('hidden', dockEmpty);
  document.getElementById('workbench')?.classList.toggle('dock-hidden', dockEmpty);
  document.getElementById('workbench')?.classList.toggle('hidden', showVehicles);
  document.getElementById('vehicles-workspace')?.classList.toggle('hidden', !showVehicles);

  document.getElementById('btn-toggle-tracker')?.classList.toggle('active', showTracker);
  document.getElementById('btn-toggle-ballistics')?.classList.toggle('active', showBallistics);
  document.getElementById('btn-toggle-melee')?.classList.toggle('active', showMelee);
  document.getElementById('btn-toggle-vehicles')?.classList.toggle('active', showVehicles);

  const simPanel = document.getElementById('simulator-panel');
  if (simPanel) simPanel.classList.toggle('is-advanced', isAdv);
  const advBtn = document.getElementById('btn-workbench-adv');
  if (advBtn) {
    advBtn.classList.toggle('active', isAdv);
    advBtn.textContent = isAdv ? 'Basic ▴' : 'Advanced ▾';
  }

  const meleePanel = document.getElementById('melee-panel');
  if (meleePanel) meleePanel.classList.toggle('is-advanced', isMeleeAdv);
  const mlAdvBtn = document.getElementById('btn-melee-adv');
  if (mlAdvBtn) {
    mlAdvBtn.classList.toggle('active', isMeleeAdv);
    mlAdvBtn.textContent = isMeleeAdv ? 'Basic ▴' : 'Advanced ▾';
  }

  const drawer = document.getElementById('timeline-drawer');
  const chevron = document.getElementById('timeline-chevron');
  if (drawer) drawer.classList.toggle('collapsed', isTlCollapsed);
  if (chevron) chevron.textContent = isTlCollapsed ? '▲' : '▼';
  document.body.classList.toggle('timeline-collapsed', isTlCollapsed);

  const isTlExpanded = Boolean(db.uiPanels?.timelineExpanded);
  const isTlCustom = Boolean(db.uiPanels?.timelineCustomSized);
  const customH = Number.isFinite(Number(db.uiPanels?.timelineHeightPx)) ? Number(db.uiPanels.timelineHeightPx) : 270;
  const targetH = isTlExpanded && !isTlCustom ? Math.max(customH, Math.min(540, Math.round((window.innerHeight || 900) * 0.56))) : customH;
  document.documentElement.style.setProperty('--timeline-body-h', Math.max(90, Math.round(targetH)) + 'px');
  if (drawer) drawer.classList.toggle('is-sized', isTlExpanded || isTlCustom);

  const expBtn = document.getElementById('btn-tl-expand');
  if (expBtn) {
    expBtn.classList.toggle('active', isTlExpanded);
    expBtn.textContent = isTlExpanded ? 'Compact ⤡' : 'Expand ⤢';
  }
  const activeOnly = Boolean(db.uiPanels?.timelineActiveOnly);
  const filtBtn = document.getElementById('btn-tl-filter-active');
  if (filtBtn) {
    filtBtn.classList.toggle('active', activeOnly);
    filtBtn.textContent = activeOnly ? 'Active Only' : 'All';
  }

  const activeEng = (db.simMode === 'direct' || db.simMode === 'explosive' || db.simMode === 'melee' || appState.lastSimResult) ? appState.lastMapEngagement : null;
  broadcastPlayerState(db, activeEng);
  requestAnimationFrame(() => drawMap());
}

export function syncMapGeometryToSimulator() {
  if (!db.map || !db.map.syncGeometry) return;
  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  if (!shooter || !target || shooter.id === target.id) return;

  const geo = computeShooterTargetGeometry(shooter, target);
  const rangeEl = document.getElementById('sim-range');
  const azEl = document.getElementById('sim-azimuth');
  if (rangeEl) rangeEl.value = geo.rangeM;
  if (azEl) azEl.value = geo.azimuthDeg;
  if (db.targetAspect !== geo.aspect) {
    db.targetAspect = geo.aspect;
    const aspectSel = document.getElementById('target-aspect-select');
    if (aspectSel) aspectSel.value = geo.aspect;
  }
}

export function fitMapToCombatants() {
  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  const list = shooter && target && shooter.id !== target.id ? [shooter, target] : db.combatants;
  if (!list || list.length === 0) return;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  list.forEach((c) => {
    const p = c.pos || { xM: 0, yM: 0 };
    minX = Math.min(minX, p.xM);
    maxX = Math.max(maxX, p.xM);
    minY = Math.min(minY, p.yM);
    maxY = Math.max(maxY, p.yM);
  });
  db.map.viewCenterX = Math.round(((minX + maxX) * 0.5) * 10) / 10;
  db.map.viewCenterY = Math.round(((minY + maxY) * 0.5) * 10) / 10;
  const spanX = Math.max(10, (maxX - minX) * 1.55);
  const spanY = Math.max(10, (maxY - minY) * 2.1);
  db.map.viewWidthM = Math.min(300, Math.max(16, Math.round(Math.max(spanX, spanY))));
}

export function getWeaponMagCapacity(weaponId) {
  if (!weaponId) return 0;
  const wpn = (db.weapons || []).find((w) => w.id === weaponId);
  return wpn && Number.isFinite(wpn.magCapacity) && wpn.magCapacity >= 0
    ? Math.round(wpn.magCapacity)
    : 30;
}

export function getCombatantMagAmmo(char) {
  if (!char || !canCombatantShoot(char) || !char.weaponId) return 0;
  if (Number.isFinite(char.ammoInMag)) return Math.max(0, Math.round(char.ammoInMag));
  return getWeaponMagCapacity(char.weaponId);
}

export function reloadCombatantMag(char) {
  if (!char || !canCombatantShoot(char) || !char.weaponId) return false;
  char.ammoInMag = getWeaponMagCapacity(char.weaponId);
  return true;
}

export function reloadCombatantGl(char) {
  if (!char || !canCombatantShoot(char)) return false;
  const setup = resolveCombatantLauncherSetup(char, db.weapons);
  if (!setup) return false;
  if (setup.isStandalone) {
    char.ammoInMag = setup.magCapacity || 1;
  } else {
    char.glRoundsLeft = setup.magCapacity || 1;
  }
  return true;
}

export function persistAndRefresh() {
  saveDatabase(db);
  document.getElementById('encounter-clock').textContent = formatClock(db.clock);

  renderCombatantTracker(db, {
    onPostureChange(charId, newPosture) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char) {
        const caps = computeEffectiveCapabilities(char, db);
        const normP = normalizePostureForSpecies(char.species, newPosture);
        const usable = Array.isArray(caps.usablePostures) ? caps.usablePostures : [caps.maxPosture || 'Prone'];
        char.posture = usable.includes(normP) ? normP : (usable[0] || 'Prone');
        char.bipodDeployed = null;
        if (charId === db.shooterId || charId === db.targetId) clearSimState();
        persistAndRefresh();
        appHooks.refreshBallisticsView();
      }
    },
    onOpenActionModal(charId) {
      appHooks.openActionModal(charId, 'action');
    },
    onOpenMoveModal(charId) {
      appHooks.openActionModal(charId, 'move');
    },
    onOpenMedicalModal(charId) {
      appHooks.openMedicalModal(charId);
    },
    onOpenInventoryModal(charId) {
      appHooks.openInventoryModal(charId);
    },
    onOpenPhysiqueModal(charId) {
      appHooks.openPhysiqueModal(charId);
    },
    onSelectCombatant(charId) {
      if (!db.map) return;
      db.map.selectedCombatantId = charId;
      persistAndRefresh();
    },
    onToggleCardDetails() {
      if (!db.uiPanels) db.uiPanels = {};
      db.uiPanels.cardDetailsOpen = !Boolean(db.uiPanels.cardDetailsOpen);
      persistAndRefresh();
    },
    onSelectRole(role, charId) {
      if (role === 'shooter') db.shooterId = charId;
      if (role === 'target') db.targetId = charId;
      db.map.selectedCombatantId = charId;
      clearSimState();
      syncMapGeometryToSimulator();
      appHooks.syncTargetControls();
      persistAndRefresh();
      appHooks.refreshBallisticsView();
    },
    onStopBurn(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      stopActiveBurnOnCombatant(char);
      persistAndRefresh();
      if (db.simMode === 'direct' || db.simMode === 'explosive') {
        appHooks.refreshBallisticsView();
      }
      if (appState.medModalCharId === charId) appHooks.refreshMedicalModalView();
    },
    onCancelDecision(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !char.decision) return;
      char.decision = null;
      persistAndRefresh();
      if (db.simMode === 'full' || db.simMode === 'melee') appHooks.refreshBallisticsView();
    },
    onSetMagAmmo(charId, count) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !canCombatantShoot(char) || !char.weaponId) return;
      char.ammoInMag = Math.max(0, Math.round(Number(count) || 0));
      persistAndRefresh();
      appHooks.syncFireModeControls();
    },
    onReloadMag(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!reloadCombatantMag(char)) return;
      persistAndRefresh();
      appHooks.syncFireModeControls();
      appHooks.syncExplosiveControls();
    },
    onSetGlAmmo(charId, count) {
      const char = db.combatants.find((c) => c.id === charId);
      const setup = char ? resolveCombatantLauncherSetup(char, db.weapons) : null;
      if (!char || !setup || !setup.isUnderbarrel) return;
      char.glRoundsLeft = Math.min(setup.magCapacity || 1, Math.max(0, Math.round(Number(count) || 0)));
      persistAndRefresh();
      appHooks.syncExplosiveControls();
    },
    onReloadGl(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!reloadCombatantGl(char)) return;
      persistAndRefresh();
      appHooks.syncExplosiveControls();
    }
  });

  const removeExplosiveById = (expId) => {
    db.map.activeExplosives = (db.map?.activeExplosives || []).filter((x) => x.id !== expId);
    if (Array.isArray(db.map?.smokeClouds)) {
      db.map.smokeClouds = db.map.smokeClouds.filter((sc) => sc.sourceExplosiveId !== expId);
    }
    if (appState.selectedDetonationId === expId) appState.selectedDetonationId = null;
    persistAndRefresh();
    if (db.simMode === 'explosive') {
      appHooks.refreshBallisticsView();
    } else {
      drawMap();
    }
  };

  const removeBulletById = (bulId) => {
    db.map.activeBullets = (db.map?.activeBullets || []).filter((x) => x.id !== bulId);
    persistAndRefresh();
    if (db.simMode === 'full') {
      appHooks.refreshBallisticsView();
    } else {
      drawMap();
    }
  };

  renderTimeline(db, {
    onOpenActionModal(charId) {
      appHooks.openActionModal(charId, 'action');
    },
    onOpenMoveModal(charId) {
      appHooks.openActionModal(charId, 'move');
    },
    onRemoveAction(charId, actionId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char) {
        char.actionQueue = char.actionQueue.filter((a) => a.id !== actionId);
        appHooks.reconcileDecisionAfterCancel(char);
        // Clean up any linked target reflexive defense queued for this cancelled attack order
        if (actionId) {
          db.combatants.forEach((other) => {
            if (!Array.isArray(other.actionQueue)) return;
            const prevLen = other.actionQueue.length;
            other.actionQueue = other.actionQueue.filter((a) => a.meleeReactionForOrderId !== actionId);
            if (other.actionQueue.length !== prevLen) {
              appHooks.reconcileDecisionAfterCancel(other);
            }
          });
        }
        persistAndRefresh();
        if (db.simMode === 'full' || db.simMode === 'melee') appHooks.refreshBallisticsView();
      }
    },
    onRemoveMoveAction(charId, moveId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char && Array.isArray(char.moveQueue)) {
        char.moveQueue = char.moveQueue.filter((m) => m.id !== moveId);
        appHooks.reconcileDecisionAfterCancel(char);
        clearSimState();
        persistAndRefresh();
        if (db.simMode === 'full' || db.simMode === 'melee') appHooks.refreshBallisticsView();
      }
    },
    onCancelDecision(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !char.decision) return;
      char.decision = null;
      persistAndRefresh();
      if (db.simMode === 'full' || db.simMode === 'melee') appHooks.refreshBallisticsView();
    },
    onRemoveExplosive: removeExplosiveById,
    onRemoveBullet: removeBulletById,
    onSelectCombatant(charId) {
      if (!db.map) return;
      db.map.selectedCombatantId = charId;
      persistAndRefresh();
    },
    onToggleEventLog() {
      appState.timelineEventLogOpen = !Boolean(appState.timelineEventLogOpen);
      persistAndRefresh();
    },
    onDismissLastEvents() {
      appState.lastStepEvents = null;
      appState.timelineEventLogOpen = false;
      appState.timelineEventStripDismissed = true;
      persistAndRefresh();
    }
  }, {
    lastStepEvents: appState.lastStepEvents,
    recentEventLog: appState.recentEventLog,
    eventLogOpen: appState.timelineEventLogOpen,
    eventStripDismissed: appState.timelineEventStripDismissed
  });

  appHooks.populateEnvironmentDropdown();
  appHooks.populateDirectAmmoDropdown();
  appHooks.populateDirectMeleeDropdown();
  appHooks.populateDirectBurnDropdown();
  appHooks.populateExplosiveDropdown();
  appHooks.populateMapObstacleDropdowns();
  appHooks.syncFireModeControls();
  appHooks.syncExplosiveControls();
  if (db.simMode === 'melee') {
    const mMatch = appHooks.getMeleeMatchup(db.shooterId, db.targetId);
    syncMeleeControls(db.meleeStrike, mMatch);
    renderWorkbenchImpairmentCallout([
      { role: 'Attacker', combatant: mMatch.attacker },
      { role: 'Defender', combatant: mMatch.defender }
    ]);
  } else {
    const att = db.combatants.find((c) => c.id === db.shooterId);
    renderWorkbenchImpairmentCallout([{ role: 'Attacker', combatant: att }]);
  }
  renderActiveBulletsList(db, {
    onImpactBullet(bulId) {
      const b = (db.map?.activeBullets || []).find((x) => x.id === bulId);
      if (!b) return;
      db.map.activeBullets = (db.map?.activeBullets || []).filter((x) => x.id !== bulId);
      appState.lastSimResult = b.simResult;
      appState.inspectedVictimId = null;
      appState.selectedBurstShotIdx = 0;
      db.simMode = 'full';
      db.uiPanels.ballistics = true;
      appHooks.syncTargetControls();
      persistAndRefresh();
      appHooks.refreshBallisticsView();
    },
    onRemoveBullet: removeBulletById
  });
  renderActiveExplosivesList(db, {
    onDetonateExplosive(expId) {
      const exp = (db.map?.activeExplosives || []).find((x) => x.id === expId);
      if (!exp) return;
      exp.elapsedSec = (exp.launchDelaySec || 0) + (exp.fuseSec || 0);
      if (exp.willBeDud) {
        exp.status = 'dud';
      } else {
        exp.status = 'detonated';
        appHooks.igniteMolotovEffects(exp);
        appHooks.igniteSmokeEffects(exp);
        appHooks.applyExplosionAdrenalineStimuli(exp);
      }
      appState.selectedDetonationId = exp.id;
      appState.inspectedVictimId = null;
      appState.selectedBurstShotIdx = 0;
      db.simMode = 'explosive';
      db.uiPanels.ballistics = true;
      appHooks.syncTargetControls();
      persistAndRefresh();
      appHooks.refreshBallisticsView();
    },
    onExtinguishExplosive(expId) {
      const exp = (db.map?.activeExplosives || []).find((x) => x.id === expId);
      if (!exp) return;
      if (exp.category === 'smoke') {
        db.map.smokeClouds = (db.map?.smokeClouds || []).filter((sc) => sc.sourceExplosiveId !== exp.id);
      } else {
        exp.extinguished = true;
        db.combatants.forEach((c) => {
          stopActiveBurnOnCombatant(c, exp.id);
        });
      }
      persistAndRefresh();
      appHooks.refreshBallisticsView();
    },
    onSelectDetonation(expId) {
      appState.selectedDetonationId = expId;
      appState.inspectedVictimId = null;
      appState.selectedBurstShotIdx = 0;
      db.simMode = 'explosive';
      db.uiPanels.ballistics = true;
      syncDockVisibility();
      appHooks.syncTargetControls();
      appHooks.refreshBallisticsView();
    },
    onRemoveExplosive: removeExplosiveById
  });
  syncMapGeometryToSimulator();
  syncDockVisibility();
  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  populateTerminalOverrideOptions(target, db.terminalOverrides);
  if (db.uiPanels?.melee && appHooks.refreshMeleePanelView) appHooks.refreshMeleePanelView();
  if (appState.medModalCharId) appHooks.refreshMedicalModalView();
  if (appState.invModalCharId) appHooks.refreshInventoryModalView();
  if (appState.physModalCharId) appHooks.refreshPhysiqueModalView();
}

function getReadyOrderSlot(kind) {
  return (kind === 'melee' || kind === 'grapple') ? 'melee' : 'workbench';
}

export function stagePendingOrderEntry(entry) {
  if (!entry) return;
  if (entry.kind === 'shot') appHooks.stageShotOrder?.(entry.order, entry.label);
  else if (entry.kind === 'explosive') appHooks.stageExplosiveOrder?.(entry.order, entry.label);
  else if (entry.kind === 'melee') appHooks.stageMeleeOrder?.(entry.order, entry.label);
  else if (entry.kind === 'grapple') appHooks.stageGrappleOrder?.(entry.order, entry.label);
}

export function enqueueOrStageReadyOrder(entry) {
  if (!entry) return;
  const slot = getReadyOrderSlot(entry.kind);
  const current = slot === 'melee' ? appState.stagedMeleeOrder : appState.stagedWorkbenchOrder;
  if (!current) {
    stagePendingOrderEntry(entry);
    return;
  }
  if (!Array.isArray(appState.pendingReadyOrders)) appState.pendingReadyOrders = [];
  appState.pendingReadyOrders.push(entry);
  appHooks.syncStagedWorkbenchBanner?.();
  appHooks.syncStagedMeleeBanner?.();
}

export function consumeStagedAndAdvance(slotKey) {
  if (slotKey === 'workbench') appState.stagedWorkbenchOrder = null;
  else if (slotKey === 'melee') appState.stagedMeleeOrder = null;
  appHooks.syncStagedWorkbenchBanner?.();
  appHooks.syncStagedMeleeBanner?.();
  if (!Array.isArray(appState.pendingReadyOrders) || appState.pendingReadyOrders.length === 0) return;
  const matchIdx = appState.pendingReadyOrders.findIndex((o) => getReadyOrderSlot(o.kind) === slotKey);
  if (matchIdx >= 0) {
    const [next] = appState.pendingReadyOrders.splice(matchIdx, 1);
    stagePendingOrderEntry(next);
  }
}
