import { loadPartials } from './loader.js';
import {
  TRANSFER_CATEGORIES,
  loadDatabase,
  saveDatabase,
  resetDatabase,
  exportFilteredDatabaseToJson,
  parseJsonImportFile,
  mergeImportedDatabase,
  normalizeInventoryList,
  isProtectedDataEntry
} from './data.js';
import { simulateBurstBallistics, computeBurstShotCount } from './ballistics.js';
import { isArcheryWeapon } from './archery.js';
import { resolveCombatantLauncherSetup, UNDERBARREL_PRESETS } from './attachments.js';
import {
  simulateGrenadeThrow,
  simulateGrenadeLaunch,
  computeMaxThrowSpeedMs,
  computeLauncherMuzzleSpeedMs,
  computeLauncherDragK,
  computeLauncherMaxRangeM,
  evaluateIncendiaryOnCombatant
} from './explosives.js';
import {
  COVER_MATERIALS,
  COVER_HEIGHT_TIERS,
  syncArmorCatalog,
  coversModeToArray
} from './terminal.js';
import { computeMeleeProbabilities, resolveMeleeExchange, MELEE_PREP_PRESETS } from './melee.js';
import { BURN_PRESETS } from './burns.js';
import {
  SPECIES_CATALOG,
  getSpeciesSpec,
  normalizePostureForSpecies,
  canCombatantShoot,
  getCombatantPostureBoundsFromSpecies,
  isTwoHandedWeapon,
  getLimbLabel
} from './species.js';
import {
  SMOKE_DENSITY_PRESETS,
  evaluateSightlineVisibility,
  evaluateMeleeVisibility,
  stepSmokeClouds
} from './visibility.js';
import {
  FATIGUE_PRESETS,
  normalizeMedicalState,
  buildWoundSpecFromOutcome,
  buildCombinedWoundSpec,
  applyWoundSpecToCombatant,
  stepCombatantPhysiology,
  applyMedicalTreatment,
  resetCombatantMedical,
  applyCombatantFatiguePreset,
  setCombatantFatigueValues,
  triggerCombatantAdrenaline,
  applyCombatantExertion,
  healSingleWound,
  resolveSurvivalRoll,
  computeEffectiveCapabilities,
  buildEffectiveCombatant,
  getActionSpeedForItem,
  startActiveBurnOnCombatant,
  stopActiveBurnOnCombatant,
  toggleLimbAmputation
} from './medical.js';
import { classifyActionDomain } from './inventory.js';
import {
  DECISION_CONTEXT_PRESETS,
  normalizeDecisionState,
  computeDecisionTimeSpec
} from './decision.js';
import {
  MOVE_PACE_PRESETS,
  normalizeMoveQueue,
  computeCombatantMoveSpeedMs,
  isActionPausedByMovement,
  getCombatantMoveRemainingSec,
  getCombatantTerrainProfile,
  getCombatantMotionState,
  stepCombatantMovement
} from './movement.js';
import { TERRAIN_PRESETS } from './terrain.js';
import {
  formatClock,
  renderCombatantTracker,
  renderTimeline,
  renderSimulationResults,
  renderDirectShotResults,
  renderExplosiveDetonationResults,
  renderMeleeStrikeResults,
  renderDataManager,
  applyDataManagerFormValues,
  renderDataManagerAiState,
  renderTransferCategoryList,
  renderMedicalModal,
  renderInventoryModal,
  renderActiveExplosivesList,
  renderActiveBulletsList,
  bindTargetInteraction,
  syncAimControls,
  syncMeleeControls,
  renderWorkbenchImpairmentCallout,
  populateTerminalOverrideOptions,
  populateVisionOpticSelect,
  renderMarksmanshipPanel,
  renderDetectionModal,
  readDetectionModalInputs,
  renderLockpickingModal,
  readLockpickingModalInputs
} from './ui.js';
import { createDefaultDetectionState, normalizeDetectionState } from './detection.js';
import { createDefaultLockpickingState, normalizeLockpickingState, applyLockpickingRoll } from './lockpicking.js';
import {
  computeCalcSolutionDurationSec,
  computeFiringSolution
} from './marksmanship.js';
import {
  loadAiConfig,
  saveAiConfig,
  clearAiKey,
  queryGeminiForTab
} from './ai-fill.js';
import {
  renderTacticalMap,
  bindMapInteractions,
  computeShooterTargetGeometry,
  syncMapSelectionBar
} from './map.js';

let db = loadDatabase();
let lastSimResult = null;
let lastMapEngagement = null;
let lastMeleeOutcome = null;
let inspectedVictimId = null;
let selectedDetonationId = null;
let selectedBurstShotIdx = 0;
let customBurstShots = 3;
let dmActiveTab = 'characters';
let dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
let dmStagedAmmo = [];
let dmAiStatus = { msg: '', kind: '' };
let dmAiBusy = false;
let medModalCharId = null;
let invModalCharId = null;
let exportSelectionIds = {};
let exportCatController = null;
let pendingImportInspected = null;
let importSelectionIds = {};
let importCatController = null;
let selectedMedWoundId = null;

function drawMap() {
  const activeEng = (db.simMode === 'direct' || db.simMode === 'explosive' || db.simMode === 'melee' || lastSimResult) ? lastMapEngagement : null;
  renderTacticalMap(db, lastSimResult, activeEng);
}

function clearSimState() {
  lastSimResult = null;
  lastMapEngagement = null;
  lastMeleeOutcome = null;
  inspectedVictimId = null;
}

function getMeleeMatchup(attackerId = db.shooterId, defenderId = db.targetId) {
  const attacker = db.combatants.find((c) => c.id === attackerId) || db.combatants.at(0) || null;
  const defender = db.combatants.find((c) => c.id === defenderId) || null;
  const weapons = db.meleeWeapons || [];
  const shields = db.shields || [];
  const atkUnarmed = weapons.find((w) => w.id === 'mwpn_unarmed') || weapons.at(0) || null;
  const atkWeapon = weapons.find((w) => w.id === attacker?.meleeWeaponId) || atkUnarmed;
  const defWeapon = weapons.find((w) => w.id === defender?.meleeWeaponId) || atkUnarmed;
  const defShield = shields.find((s) => s.id === defender?.shieldId) || null;
  const distanceM = (db.map?.syncGeometry && attacker && defender && attacker.id !== defender.id)
    ? computeShooterTargetGeometry(attacker, defender).exactRangeM
    : null;
  let lineUx = 1;
  let lineUy = 0;
  if (attacker?.pos && defender?.pos) {
    const ldx = (defender.pos.xM || 0) - (attacker.pos.xM || 0);
    const ldy = (defender.pos.yM || 0) - (attacker.pos.yM || 0);
    const lLen = Math.hypot(ldx, ldy);
    if (lLen > 0.01) {
      lineUx = ldx / lLen;
      lineUy = ldy / lLen;
    }
  }
  const motion = {
    atkMotion: getCombatantMotionState(attacker, db),
    defMotion: defender && defender.id !== attacker?.id ? getCombatantMotionState(defender, db) : null,
    lineUx,
    lineUy
  };
  return {
    db,
    attacker,
    defender,
    atkWeapon,
    defWeapon,
    defShield,
    distanceM,
    motion,
    clockSec: db.clock,
    environment: db.environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures: db.map?.terrainFeatures || [],
    terrain: {
      atkTerrain: getCombatantTerrainProfile(attacker, db),
      defTerrain: getCombatantTerrainProfile(defender, db)
    }
  };
}

function executeMeleeOrder(order = null) {
  const m = order || db.meleeStrike || {};
  const { attacker, defender, atkWeapon, defWeapon, defShield, distanceM, motion, terrainFeatures, terrain } = getMeleeMatchup(order?.attackerId, order?.defenderId);
  if (!attacker || !defender || !atkWeapon) return null;

  const effAtk = buildEffectiveCombatant(attacker, db);
  const effDef = buildEffectiveCombatant(defender, db);
  const atkCaps = effAtk?._medCaps;
  if (atkCaps && (!atkCaps.canAct || (atkWeapon.era !== 'natural' && (!atkCaps.canUseOneHanded || (!atkCaps.canUseTwoHanded && atkWeapon.grip === '2h'))))) {
    return null;
  }

  const rawAtkPrep = attacker.meleePrep || null;
  const prepAlive = rawAtkPrep && (rawAtkPrep.expiresAtClockSec ?? Infinity) > db.clock;
  const prepApplies = prepAlive && (!rawAtkPrep.targetId || rawAtkPrep.targetId === defender.id || rawAtkPrep.type === 'tame');
  const activeAtkPrep = prepApplies ? rawAtkPrep : null;

  const defFirstAct = defender.actionQueue?.at(0) || null;
  const defRecovery = defFirstAct?.meleeRecovery
    ? {
        active: true,
        kind: defFirstAct.meleeRecovery.kind || 'contact',
        remainingSec: Math.max(0, defFirstAct.duration - defFirstAct.elapsed)
      }
    : null;

  const visibility = evaluateMeleeVisibility({
    attacker,
    defender,
    distanceM: Number.isFinite(distanceM) ? distanceM : 1.0,
    environment: db.environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures
  });

  const probs = computeMeleeProbabilities({
    attacker: effAtk,
    defender: effDef,
    atkWeapon,
    defWeapon,
    defShield,
    attackMode: m.attackMode || 'thrust',
    defenseMode: m.defenseMode || 'parry',
    telegraph: m.telegraph ?? 0.35,
    feint: Boolean(m.feint),
    distanceM,
    defCaps: effDef?._medCaps,
    atkPrep: activeAtkPrep,
    defRecovery,
    visibility,
    motion,
    terrain
  });
  if (!probs) return null;

  const exchange = resolveMeleeExchange({
    probs,
    aimXCm: Number(m.xCm) || 0,
    aimYCm: Number(m.yCm) || 33,
    swingClock: m.swingClock || '1:30',
    targetAspect: db.targetAspect || 'front',
    defShield,
    d100Atk: m.d100Atk,
    d100Def: m.d100Def
  });

  // Executing a strike consumes any pre-strike preparation on the attacker.
  attacker.meleePrep = null;

  // Apply anaerobic/aerobic exertion and combat adrenaline from melee exchange
  applyCombatantExertion(attacker, {
    kind: 'melee_strike',
    weaponMassKg: atkWeapon.massKg,
    grip: atkWeapon.grip,
    telegraph: m.telegraph ?? 0.35
  }, db);
  if (probs.defenseMode !== 'none' && probs.reachStatus !== 'out_of_reach' && effDef?._medCaps?.canAct) {
    applyCombatantExertion(defender, {
      kind: 'melee_defend',
      defenseMode: probs.defenseMode
    }, db);
  }

  // Forced weapon parry, deflection, or dodge breaks the defender's own preparation;
  // off-hand/shield defense keeps the defender's main-weapon preparation intact.
  if (
    defender.meleePrep &&
    ['parried', 'dodged', 'deflected_hit'].includes(exchange.outcome) &&
    probs.defenseMode !== 'shield'
  ) {
    defender.meleePrep = null;
  }

  // Automatically queue after-strike recovery on the attacker's timeline.
  const recSec = Number(exchange.recoverySec) || 0;
  if (recSec > 0) {
    if (attacker.actionQueue.at(0)?.meleeRecovery) {
      attacker.actionQueue.shift();
    }
    const kindLabel = exchange.recoveryKind === 'whiff'
      ? 'Whiff'
      : exchange.recoveryKind === 'parried'
        ? 'Rebound'
        : 'Guard';
    attacker.actionQueue.unshift({
      id: 'act_recov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: `Recover Guard (${kindLabel})`,
      duration: recSec,
      elapsed: 0.0,
      meleeRecovery: { kind: exchange.recoveryKind || 'contact' }
    });
  }

  lastMeleeOutcome = { exchange, probs, defenderId: defender.id, terminal: null };
  if (order) {
    db.shooterId = attacker.id;
    db.targetId = defender.id;
    db.simMode = 'melee';
    syncTargetControls();
  }
  return lastMeleeOutcome;
}

function getCombatantOverrides(combatantId) {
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

function syncDockVisibility() {
  const showTracker = db.uiPanels?.tracker !== false;
  const showBallistics = db.uiPanels?.ballistics !== false;
  const isAdv = Boolean(db.uiPanels?.workbenchAdvanced);
  const isTlCollapsed = Boolean(db.uiPanels?.timelineCollapsed);

  document.getElementById('mount-tracker')?.classList.toggle('hidden', !showTracker);
  document.getElementById('mount-ballistics')?.classList.toggle('hidden', !showBallistics);

  const dockEmpty = !showTracker && !showBallistics;
  document.getElementById('right-dock')?.classList.toggle('hidden', dockEmpty);
  document.getElementById('workbench')?.classList.toggle('dock-hidden', dockEmpty);

  document.getElementById('btn-toggle-tracker')?.classList.toggle('active', showTracker);
  document.getElementById('btn-toggle-ballistics')?.classList.toggle('active', showBallistics);

  const simPanel = document.getElementById('simulator-panel');
  if (simPanel) simPanel.classList.toggle('is-advanced', isAdv);
  const advBtn = document.getElementById('btn-workbench-adv');
  if (advBtn) {
    advBtn.classList.toggle('active', isAdv);
    advBtn.textContent = isAdv ? 'Basic ▴' : 'Advanced ▾';
  }

  const drawer = document.getElementById('timeline-drawer');
  const chevron = document.getElementById('timeline-chevron');
  if (drawer) drawer.classList.toggle('collapsed', isTlCollapsed);
  if (chevron) chevron.textContent = isTlCollapsed ? '▲' : '▼';
  document.body.classList.toggle('timeline-collapsed', isTlCollapsed);

  requestAnimationFrame(() => drawMap());
}

function syncMapGeometryToSimulator() {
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

function fitMapToCombatants() {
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

function getWeaponMagCapacity(weaponId) {
  if (!weaponId) return 0;
  const wpn = (db.weapons || []).find((w) => w.id === weaponId);
  return wpn && Number.isFinite(wpn.magCapacity) && wpn.magCapacity >= 0
    ? Math.round(wpn.magCapacity)
    : 30;
}

function getCombatantMagAmmo(char) {
  if (!char || !canCombatantShoot(char) || !char.weaponId) return 0;
  if (Number.isFinite(char.ammoInMag)) return Math.max(0, Math.round(char.ammoInMag));
  return getWeaponMagCapacity(char.weaponId);
}

function reloadCombatantMag(char) {
  if (!char || !canCombatantShoot(char) || !char.weaponId) return false;
  char.ammoInMag = getWeaponMagCapacity(char.weaponId);
  return true;
}

function reloadCombatantGl(char) {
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

function persistAndRefresh() {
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
        refreshBallisticsView();
      }
    },
    onOpenActionModal(charId) {
      openActionModal(charId, 'action');
    },
    onOpenMoveModal(charId) {
      openActionModal(charId, 'move');
    },
    onOpenMedicalModal(charId) {
      openMedicalModal(charId);
    },
    onOpenInventoryModal(charId) {
      openInventoryModal(charId);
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
      syncTargetControls();
      persistAndRefresh();
      refreshBallisticsView();
    },
    onStopBurn(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      stopActiveBurnOnCombatant(char);
      persistAndRefresh();
      if (db.simMode === 'direct' || db.simMode === 'explosive') {
        refreshBallisticsView();
      }
      if (medModalCharId === charId) refreshMedicalModalView();
    },
    onCancelDecision(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !char.decision) return;
      char.decision = null;
      persistAndRefresh();
      if (db.simMode === 'full' || db.simMode === 'melee') refreshBallisticsView();
    },
    onSetMagAmmo(charId, count) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !canCombatantShoot(char) || !char.weaponId) return;
      char.ammoInMag = Math.max(0, Math.round(Number(count) || 0));
      persistAndRefresh();
      syncFireModeControls();
    },
    onReloadMag(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!reloadCombatantMag(char)) return;
      persistAndRefresh();
      syncFireModeControls();
      syncExplosiveControls();
    },
    onSetGlAmmo(charId, count) {
      const char = db.combatants.find((c) => c.id === charId);
      const setup = char ? resolveCombatantLauncherSetup(char, db.weapons) : null;
      if (!char || !setup || !setup.isUnderbarrel) return;
      char.glRoundsLeft = Math.min(setup.magCapacity || 1, Math.max(0, Math.round(Number(count) || 0)));
      persistAndRefresh();
      syncExplosiveControls();
    },
    onReloadGl(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!reloadCombatantGl(char)) return;
      persistAndRefresh();
      syncExplosiveControls();
    }
  });

  const removeExplosiveById = (expId) => {
    db.map.activeExplosives = (db.map?.activeExplosives || []).filter((x) => x.id !== expId);
    if (Array.isArray(db.map?.smokeClouds)) {
      db.map.smokeClouds = db.map.smokeClouds.filter((sc) => sc.sourceExplosiveId !== expId);
    }
    if (selectedDetonationId === expId) selectedDetonationId = null;
    persistAndRefresh();
    if (db.simMode === 'explosive') {
      refreshBallisticsView();
    } else {
      drawMap();
    }
  };

  const removeBulletById = (bulId) => {
    db.map.activeBullets = (db.map?.activeBullets || []).filter((x) => x.id !== bulId);
    persistAndRefresh();
    if (db.simMode === 'full') {
      refreshBallisticsView();
    } else {
      drawMap();
    }
  };

  renderTimeline(db, {
    onOpenActionModal(charId) {
      openActionModal(charId, 'action');
    },
    onOpenMoveModal(charId) {
      openActionModal(charId, 'move');
    },
    onRemoveAction(charId, actionId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char) {
        char.actionQueue = char.actionQueue.filter((a) => a.id !== actionId);
        reconcileDecisionAfterCancel(char);
        persistAndRefresh();
        if (db.simMode === 'full' || db.simMode === 'melee') refreshBallisticsView();
      }
    },
    onRemoveMoveAction(charId, moveId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char && Array.isArray(char.moveQueue)) {
        char.moveQueue = char.moveQueue.filter((m) => m.id !== moveId);
        reconcileDecisionAfterCancel(char);
        clearSimState();
        persistAndRefresh();
        if (db.simMode === 'full' || db.simMode === 'melee') refreshBallisticsView();
      }
    },
    onCancelDecision(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char || !char.decision) return;
      char.decision = null;
      persistAndRefresh();
      if (db.simMode === 'full' || db.simMode === 'melee') refreshBallisticsView();
    },
    onRemoveExplosive: removeExplosiveById,
    onRemoveBullet: removeBulletById,
    onSelectCombatant(charId) {
      if (!db.map) return;
      db.map.selectedCombatantId = charId;
      persistAndRefresh();
    }
  });

  populateEnvironmentDropdown();
  populateDirectAmmoDropdown();
  populateDirectMeleeDropdown();
  populateDirectBurnDropdown();
  populateExplosiveDropdown();
  populateMapObstacleDropdowns();
  syncFireModeControls();
  syncExplosiveControls();
  if (db.simMode === 'melee') {
    const mMatch = getMeleeMatchup(db.shooterId, db.targetId);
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
      lastSimResult = b.simResult;
      inspectedVictimId = null;
      selectedBurstShotIdx = 0;
      db.simMode = 'full';
      db.uiPanels.ballistics = true;
      syncTargetControls();
      persistAndRefresh();
      refreshBallisticsView();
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
        igniteMolotovEffects(exp);
        igniteSmokeEffects(exp);
        applyExplosionAdrenalineStimuli(exp);
      }
      selectedDetonationId = exp.id;
      inspectedVictimId = null;
      selectedBurstShotIdx = 0;
      db.simMode = 'explosive';
      db.uiPanels.ballistics = true;
      syncTargetControls();
      persistAndRefresh();
      refreshBallisticsView();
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
      refreshBallisticsView();
    },
    onSelectDetonation(expId) {
      selectedDetonationId = expId;
      inspectedVictimId = null;
      selectedBurstShotIdx = 0;
      db.simMode = 'explosive';
      db.uiPanels.ballistics = true;
      syncDockVisibility();
      syncTargetControls();
      refreshBallisticsView();
    },
    onRemoveExplosive: removeExplosiveById
  });
  syncMapGeometryToSimulator();
  syncDockVisibility();
  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  populateTerminalOverrideOptions(target, db.terminalOverrides);
  if (medModalCharId) refreshMedicalModalView();
  if (invModalCharId) refreshInventoryModalView();
}

function getMatchingLauncherExplosives(shooter) {
  const launcher = resolveCombatantLauncherSetup(shooter, db.weapons);
  const allLauncherExps = (db.explosives || []).filter((ex) => ex.delivery === 'launcher');
  if (!launcher) return allLauncherExps;
  const matched = allLauncherExps.filter((ex) => ex.launcherCaliber === launcher.caliber);
  return matched.length > 0 ? matched : allLauncherExps;
}

function populateExplosiveDropdown() {
  const select = document.getElementById('exp-preset-select');
  if (!select) return;
  const subMode = db.explosiveShot?.subMode || 'throw';
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  const list = subMode === 'launch'
    ? getMatchingLauncherExplosives(shooter)
    : subMode === 'throw'
      ? (db.explosives || []).filter((ex) => ex.delivery !== 'launcher')
      : (db.explosives || []);
  const cur = db.explosiveShot?.explosiveId || '';
  select.replaceChildren();
  if (list.length === 0) {
    select.add(new Option(subMode === 'launch' ? 'No Launcher Rounds Available' : 'None (No Explosives)', ''));
    select.value = '';
    return;
  }
  list.forEach((ex) => select.add(new Option(ex.name, ex.id)));
  if (cur && list.some((ex) => ex.id === cur)) {
    select.value = cur;
  } else {
    const shooterDef = shooter?.glAmmoId && list.some((ex) => ex.id === shooter.glAmmoId)
      ? shooter.glAmmoId
      : list.at(0).id;
    select.value = shooterDef;
    if (db.explosiveShot) db.explosiveShot.explosiveId = select.value;
  }
}

function populateEnvironmentDropdown() {
  ['env-preset-select', 'atm-preset-select'].forEach((id) => {
    const select = document.getElementById(id);
    if (!select) return;
    const currentVal = select.value;
    select.replaceChildren(new Option('Environment Presets...', ''));
    db.environments.forEach((e) => select.add(new Option(e.name, e.id)));
    select.value = currentVal;
  });
}

function populateDirectAmmoDropdown() {
  const select = document.getElementById('direct-ammo-preset');
  if (!select) return;
  select.replaceChildren(new Option('Custom Bullet Specs', ''));
  db.ammo.forEach((a) => select.add(new Option(a.name, a.id)));
  select.value = db.directShot && db.directShot.ammoId ? db.directShot.ammoId : '';
}

function populateDirectMeleeDropdown() {
  const select = document.getElementById('direct-melee-preset');
  if (!select) return;
  const hitKind = db.directShot?.hitKind || 'cut';
  select.replaceChildren(new Option('Custom Melee Hit Specs', ''));
  (db.meleeWeapons || []).forEach((mw) => {
    const hasMatch =
      (hitKind === 'cut' && mw.swing?.damageType === 'cut') ||
      (hitKind === 'pierce' && mw.thrust?.damageType === 'pierce') ||
      (hitKind === 'blunt' && (mw.swing?.damageType === 'blunt' || mw.thrust?.damageType === 'blunt'));
    if (hasMatch) select.add(new Option(mw.name, mw.id));
  });
  select.value = db.directShot?.meleePresetId || '';
}

function populateDirectBurnDropdown() {
  const select = document.getElementById('direct-burn-preset');
  if (!select) return;
  select.replaceChildren(new Option('Custom Thermal Specs', ''));
  Object.entries(BURN_PRESETS).forEach(([key, preset]) => {
    select.add(new Option(preset.label, key));
  });
  select.value = db.directShot?.burnPresetId || '';
}

function syncEnvStateToDom() {
  const env = db.environment || {};
  const setIf = (id, val) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el && val !== undefined) el.value = val;
  };
  ['sim', 'atm'].forEach((prefix) => {
    setIf(`${prefix}-temp`, env.tempC ?? 18);
    setIf(`${prefix}-pressure`, env.pressureHpa ?? 1013);
    setIf(`${prefix}-humidity`, env.humidityPct ?? 55);
    setIf(`${prefix}-wind-speed`, env.windSpeedMs ?? 4.2);
    setIf(`${prefix}-wind-dir`, env.windDirDeg ?? 270);
    setIf(`${prefix}-latitude`, env.latitudeDeg ?? 32);
    setIf(`${prefix}-visibility`, env.visibilityM ?? 5000);
    setIf(`${prefix}-ambient-light`, env.ambientLight || 'daylight');
  });
  setIf('melee-vis-input', Math.round(env.visibilityM ?? 5000));
  setIf('melee-ambient-light', env.ambientLight || 'daylight');
}

function syncEnvDomToState(sourceVisId = 'sim-visibility', sourceLightId = 'sim-ambient-light', prefix = 'sim') {
  if (!db.environment) db.environment = {};
  const readNum = (id, fallback) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fallback;
  };
  db.environment.tempC = readNum(`${prefix}-temp`, db.environment.tempC ?? 18);
  db.environment.pressureHpa = readNum(`${prefix}-pressure`, db.environment.pressureHpa ?? 1013);
  db.environment.humidityPct = readNum(`${prefix}-humidity`, db.environment.humidityPct ?? 55);
  db.environment.windSpeedMs = Math.max(0, readNum(`${prefix}-wind-speed`, db.environment.windSpeedMs ?? 4.2));
  db.environment.windDirDeg = ((readNum(`${prefix}-wind-dir`, db.environment.windDirDeg ?? 270) % 360) + 360) % 360;
  db.environment.latitudeDeg = readNum(`${prefix}-latitude`, db.environment.latitudeDeg ?? 32);
  const rawLight = document.getElementById(sourceLightId)?.value;
  if (rawLight) {
    db.environment.ambientLight = rawLight;
  }
  const rawVis = parseFloat(document.getElementById(sourceVisId)?.value);
  if (Number.isFinite(rawVis) && rawVis >= 1) {
    db.environment.visibilityM = Math.min(10000, Math.max(1, rawVis));
  }
  syncEnvStateToDom();
}

function applyEnvironmentPreset(envId) {
  const env = db.environments.find((e) => e.id === envId);
  if (!env) return;
  db.environment = {
    tempC: env.tempC,
    pressureHpa: env.pressureHpa,
    humidityPct: env.humidityPct,
    windSpeedMs: env.windSpeedMs,
    windDirDeg: env.windDirDeg,
    latitudeDeg: env.latitudeDeg,
    visibilityM: Number.isFinite(env.visibilityM) ? env.visibilityM : 5000,
    ambientLight: env.ambientLight || 'daylight'
  };
  syncEnvStateToDom();
  lastSimResult = null;
  saveDatabase(db);
  refreshBallisticsView();
}

function applyExplosionAdrenalineStimuli(exp) {
  if (!exp || exp.category === 'smoke' || exp.adrApplied) return;
  exp.adrApplied = true;
  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
  (db.combatants || []).forEach((c) => {
    if (!c?.pos || c.medical?.consciousness === 'dead') return;
    const dist = Math.hypot(c.pos.xM - detPos.xM, c.pos.yM - detPos.yM);
    if (dist <= 24) {
      const add = Math.round(46 * Math.max(0.18, 1 - dist / 26));
      triggerCombatantAdrenaline(c, add, 94);
    }
  });
}

function igniteSmokeEffects(exp) {
  if (!exp || exp.smokeApplied) return;
  const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
  if (!explosive || explosive.category !== 'smoke') return;
  exp.smokeApplied = true;
  if (!Array.isArray(db.map.smokeClouds)) db.map.smokeClouds = [];
  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
  db.map.smokeClouds.push({
    id: 'smk_' + exp.id,
    label: explosive.name.split(' ')[0] + ' Smoke',
    xM: detPos.xM,
    yM: detPos.yM,
    zM: detPos.zM || 0,
    preset: 'tactical',
    baseRadiusM: explosive.smokeRadiusM || exp.smokeRadiusM || 5.5,
    peakDensity: explosive.smokeDensity || 0.82,
    durationSec: explosive.smokeDurationSec || 60,
    ageSec: 0,
    fadeOutSec: 12,
    rampUpSec: 7.0,
    color: explosive.smokeColor || exp.smokeColor || '#cbd5e1',
    irBlocking: Boolean(explosive.irBlocking || exp.irBlocking),
    isGmManual: false,
    sourceExplosiveId: exp.id
  });
}

function getCombatantProtForPool(combatant) {
  const ov = db.terminalOverridesByCombatant ? db.terminalOverridesByCombatant[combatant.id] : null;
  return {
    bodyArmorId: ov?.bodyArmor && ov.bodyArmor !== 'equipped' ? ov.bodyArmor : (combatant.bodyArmor || 'none'),
    helmetId: ov?.helmet && ov.helmet !== 'equipped' ? ov.helmet : (combatant.helmet || 'none')
  };
}

function igniteMolotovEffects(exp) {
  if (!exp || exp.ignitedApplied) return;
  const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
  if (!explosive || explosive.category !== 'incendiary') return;
  exp.ignitedApplied = true;
  exp.burnElapsedSec = exp.burnElapsedSec || 0;
  exp.burnDurationSec = exp.burnDurationSec || explosive.burnDurationSec || 45;
  exp.extinguished = false;

  const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
  const obstacles = db.map?.obstacles || [];
  db.combatants.forEach((c) => {
    const prot = getCombatantProtForPool(c);
    const out = evaluateIncendiaryOnCombatant({
      explosive,
      detonationPos: detPos,
      combatant: c,
      obstacles,
      bodyArmorId: prot.bodyArmorId,
      helmetId: prot.helmetId,
      exposureSecOverride: 0.5
    });
    if (!out) return;
    if (out.inSplashPool) {
      startActiveBurnOnCombatant(c, {
        label: 'Molotov Fuel Splash',
        sourceId: exp.id,
        sourceKind: 'molotov',
        hitZone: out.hitZone,
        aspect: out.aspect,
        coverageMode: 'custom',
        customTbsaPct: out.exposedTbsaPct || out.burnTbsaPct,
        heatFluxKwM2: out.rawFluxKwM2 || explosive.heatFluxKwM2 || 75,
        initialElapsedSec: 0.5,
        maxDurationSec: 18.0,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        airwayExposed: true
      }, db.clock);
    } else if (out.burnDegree > 0) {
      const flashOut = evaluateIncendiaryOnCombatant({
        explosive,
        detonationPos: detPos,
        combatant: c,
        obstacles,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        exposureSecOverride: 1.5
      });
      if (flashOut && flashOut.burnDegree > 0) {
        const spec = buildWoundSpecFromOutcome({
          hitZone: flashOut.hitZone,
          terminal: flashOut,
          label: 'Molotov Radiant Flash (' + flashOut.burnDegree + '°)'
        });
        applyWoundSpecToCombatant(c, spec, null, Math.random, db.clock);
      }
    }
  });
}

function stepIncendiaryPools(dtSec) {
  if (dtSec <= 0) return;
  const obstacles = db.map?.obstacles || [];
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status !== 'detonated' || exp.extinguished) return;
    const explosive = (db.explosives || []).find((ex) => ex.id === exp.explosiveId);
    if (!explosive || explosive.category !== 'incendiary') return;

    const maxPoolSec = exp.burnDurationSec || explosive.burnDurationSec || 45;
    exp.burnElapsedSec = Math.min(maxPoolSec, Math.round(((exp.burnElapsedSec || 0) + dtSec) * 100) / 100);
    if (exp.burnElapsedSec >= maxPoolSec - 1e-4) {
      exp.extinguished = true;
      db.combatants.forEach((c) => {
        (c.medical?.activeBurns || []).forEach((ab) => {
          if (ab.sourceId === exp.id && ab.sourceKind === 'molotov_pool') {
            stopActiveBurnOnCombatant(c, ab.id);
          }
        });
      });
      return;
    }

    const detPos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
    db.combatants.forEach((c) => {
      const prot = getCombatantProtForPool(c);
      const out = evaluateIncendiaryOnCombatant({
        explosive,
        detonationPos: detPos,
        combatant: c,
        obstacles,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        exposureSecOverride: 0.5
      });
      const existing = (c.medical?.activeBurns || []).find((ab) => ab.sourceId === exp.id);
      if (out?.inSplashPool) {
        if (existing) {
          existing.heatFluxKwM2 = out.rawFluxKwM2 || existing.heatFluxKwM2;
          if (existing.sourceKind === 'molotov_pool') existing.maxDurationSec = null;
        } else {
          startActiveBurnOnCombatant(c, {
            label: 'Molotov Fire Pool',
            sourceId: exp.id,
            sourceKind: 'molotov_pool',
            hitZone: out.hitZone,
            aspect: out.aspect,
            coverageMode: 'custom',
            customTbsaPct: out.exposedTbsaPct || out.burnTbsaPct,
            heatFluxKwM2: out.rawFluxKwM2 || explosive.heatFluxKwM2 || 75,
            initialElapsedSec: 0,
            maxDurationSec: null,
            bodyArmorId: prot.bodyArmorId,
            helmetId: prot.helmetId,
            airwayExposed: true
          }, db.clock);
        }
      } else if (existing && existing.sourceKind === 'molotov_pool') {
        stopActiveBurnOnCombatant(c, existing.id);
      }
    });
  });
}

function advanceClock(deltaSeconds) {
  if (deltaSeconds <= 0) return;
  db.clock = Math.round((db.clock + deltaSeconds) * 1000) / 1000;

  stepIncendiaryPools(deltaSeconds);
  if (Array.isArray(db.map?.smokeClouds)) {
    db.map.smokeClouds = stepSmokeClouds(db.map.smokeClouds, deltaSeconds);
  }

  let meleeCompleted = false;
  let calcSolutionCompleted = false;
  let moveProgressed = false;
  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    const mvBefore = getCombatantMotionState(char, db);
    const actBefore = char.actionQueue.at(0) || null;
    const terProfile = getCombatantTerrainProfile(char, db);
    const eqWeapon = char.weaponId ? ((db.weapons || []).find((w) => w.id === char.weaponId) || null) : null;
    let execDelta = deltaSeconds;
    if (char.decision) {
      if (!caps.canAct || caps.actionSpeedMult <= 0) {
        if (char.medical?.consciousness === 'dead') char.decision = null;
        execDelta = 0;
      } else {
        const decRem = Math.max(0, (char.decision.duration || 0) - (char.decision.elapsed || 0));
        if (execDelta >= decRem - 0.0001) {
          execDelta = Math.max(0, execDelta - decRem);
          char.decision = null;
        } else {
          char.decision.elapsed = Math.round(((char.decision.elapsed || 0) + execDelta) * 1000) / 1000;
          execDelta = 0;
        }
      }
    }

    const preMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
    const sprintRem = preMove && preMove.type === 'waypoint' && preMove.pace === 'sprint'
      ? (getCombatantMoveRemainingSec(char, caps, preMove, db.map?.terrainFeatures || []) ?? execDelta)
      : 0;
    const sprintBlockedWindow = preMove && preMove.type === 'waypoint' && preMove.pace === 'sprint'
      ? Math.min(execDelta, sprintRem)
      : 0;

    if (execDelta > 0.0001 && caps.canAct && caps.actionSpeedMult > 0) {
      let realTimeLeft = execDelta;
      let sprintOffsetApplied = false;
      while (realTimeLeft > 0.0001 && char.actionQueue.length > 0) {
        const current = char.actionQueue.at(0);
        if (!sprintOffsetApplied && sprintBlockedWindow > 0 && isActionPausedByMovement(current, preMove)) {
          sprintOffsetApplied = true;
          realTimeLeft = Math.max(0, realTimeLeft - sprintBlockedWindow);
          if (realTimeLeft <= 0.0001) break;
        }
        const speedMult = getActionSpeedForItem(caps, current);
        if (speedMult <= 0) break;
        const remActionSec = current.duration - current.elapsed;
        const remRealSec = remActionSec / speedMult;
        if (realTimeLeft >= remRealSec - 0.0001) {
          realTimeLeft -= remRealSec;
          char.actionQueue.shift();
          const lowLbl = String(current.label || '').trim().toLowerCase();
          if (current.treatmentKey) {
            const medTarget = db.combatants.find((t) => t.id === (current.medicalTargetId || char.id));
            if (medTarget) applyMedicalTreatment(medTarget, current.treatmentKey, true);
          } else if (current.extinguishTargetId) {
            const exTarget = db.combatants.find((t) => t.id === current.extinguishTargetId);
            if (exTarget) stopActiveBurnOnCombatant(exTarget);
          } else if (current.meleePrepType) {
            const preset = MELEE_PREP_PRESETS[current.meleePrepType];
            const ttl = preset?.ttlSec || 5.0;
            char.meleePrep = {
              type: current.meleePrepType,
              targetId: current.meleePrepType === 'tame' ? null : (current.meleePrepTargetId || null),
              expiresAtClockSec: Math.round((db.clock + ttl) * 1000) / 1000
            };
            meleeCompleted = true;
          } else if (current.meleeOrder) {
            executeMeleeOrder(current.meleeOrder);
            meleeCompleted = true;
          } else if (current.calcSolution || lowLbl.includes('firing solution') || lowLbl.includes('calc hold')) {
            computeAndStoreFiringSolution(char, current.calcSolution || {});
            calcSolutionCompleted = true;
            if (char.id === db.shooterId && db.uiPanels) {
              db.uiPanels.ballistics = true;
            }
          } else if (lowLbl.startsWith('reload')) {
            if (lowLbl.includes('gl') || lowLbl.includes('launcher') || lowLbl.includes('underbarrel')) {
              reloadCombatantGl(char);
            } else {
              reloadCombatantMag(char);
              if (eqWeapon?.weaponCategory === 'crossbow') {
                applyCombatantExertion(char, { kind: 'crossbow_span', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
              }
            }
          } else if (lowLbl.includes('fire grenade launcher') || lowLbl.includes('launch grenade')) {
            applyCombatantExertion(char, { kind: 'gl_fire', impulseNs: 20 }, db);
          } else if (eqWeapon?.weaponCategory === 'crossbow' && lowLbl.includes('span')) {
            reloadCombatantMag(char);
            applyCombatantExertion(char, { kind: 'crossbow_span', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
          } else if (eqWeapon?.weaponCategory === 'bow' && (lowLbl.includes('draw') || lowLbl.includes('loose'))) {
            applyCombatantExertion(char, { kind: 'bow_draw', drawWeightLbs: eqWeapon.drawWeightLbs }, db);
          } else if (lowLbl.includes('throw')) {
            applyCombatantExertion(char, { kind: 'throw', massG: 400 }, db);
          }
        } else {
          current.elapsed = Math.round((current.elapsed + realTimeLeft * speedMult) * 1000) / 1000;
          realTimeLeft = 0;
        }
      }
    }

    if (execDelta > 0.0001) {
      const mvRes = stepCombatantMovement(char, execDelta, db);
      if (mvRes.moved || mvRes.postureChanged) {
        moveProgressed = true;
      }
    }

    stepCombatantPhysiology(char, deltaSeconds, db.clock, {
      db,
      moving: mvBefore.active,
      movePace: mvBefore.pace,
      terrainMoveMult: terProfile?.moveMult ?? 1.0,
      currentAction: actBefore,
      equippedWeapon: eqWeapon
    });
    if (char.meleePrep) {
      if ((char.meleePrep.expiresAtClockSec ?? Infinity) <= db.clock || char.medical?.consciousness !== 'conscious') {
        char.meleePrep = null;
        meleeCompleted = true;
      }
    }
  });

  let detonatedId = null;
  let dudImpactId = null;
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status === 'detonated' || exp.status === 'dud') return;
    exp.elapsedSec = Math.round(((exp.elapsedSec || 0) + deltaSeconds) * 100) / 100;
    const triggerSec = (exp.launchDelaySec || 0) + (exp.fuseSec || 0);
    if (exp.elapsedSec >= triggerSec - 1e-4) {
      exp.elapsedSec = triggerSec;
      if (exp.willBeDud) {
        exp.status = 'dud';
        dudImpactId = exp.id;
      } else {
        exp.status = 'detonated';
        igniteMolotovEffects(exp);
        igniteSmokeEffects(exp);
        applyExplosionAdrenalineStimuli(exp);
        detonatedId = exp.id;
      }
    } else if (exp.elapsedSec >= (exp.launchDelaySec || 0) + (exp.flightTimeToGroundSec || 0)) {
      exp.status = 'armed';
    }
  });

  if (detonatedId || dudImpactId) {
    selectedDetonationId = detonatedId || dudImpactId;
    inspectedVictimId = null;
    selectedBurstShotIdx = 0;
    db.simMode = 'explosive';
    db.uiPanels.ballistics = true;
    syncTargetControls();
  }

  let impactedBullet = null;
  const remainingBullets = [];
  (db.map?.activeBullets || []).forEach((b) => {
    if (b.status !== 'flying') return;
    b.elapsedSec = Math.round(((b.elapsedSec || 0) + deltaSeconds) * 1000) / 1000;
    if (b.elapsedSec >= (b.impactTimeSec || 0) - 1e-4) {
      b.elapsedSec = b.impactTimeSec || 0;
      b.status = 'impacted';
      impactedBullet = b;
    } else {
      remainingBullets.push(b);
    }
  });
  db.map.activeBullets = remainingBullets;

  if (impactedBullet) {
    lastSimResult = impactedBullet.simResult;
    inspectedVictimId = null;
    selectedBurstShotIdx = 0;
    db.simMode = 'full';
    db.uiPanels.ballistics = true;
    syncTargetControls();
  }
  if (meleeCompleted) {
    db.uiPanels.ballistics = true;
  }

  if (moveProgressed) {
    clearSimState();
    syncMapGeometryToSimulator();
  }

  persistAndRefresh();
  if (medModalCharId) refreshMedicalModalView();
  const anyBurning = db.combatants.some((c) => (c.medical?.activeBurns || []).length > 0);
  const anySmoke = (db.map?.smokeClouds || []).length > 0;
  if (detonatedId || dudImpactId || impactedBullet || meleeCompleted || calcSolutionCompleted || moveProgressed || db.simMode === 'explosive' || db.simMode === 'melee' || (db.map?.activeBullets || []).length > 0 || anyBurning || anySmoke) {
    refreshBallisticsView();
  } else {
    drawMap();
  }
}

function advanceToNextEvent() {
  let minRemaining = Infinity;
  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    if (char.decision) {
      if (caps.canAct && caps.actionSpeedMult > 0) {
        const decRem = (char.decision.duration || 0) - (char.decision.elapsed || 0);
        if (decRem > 0 && decRem < minRemaining) {
          minRemaining = decRem;
        }
      }
    } else {
      const firstMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
      if (caps.canAct && char.actionQueue.length > 0) {
        const firstAct = char.actionQueue.at(0);
        if (!isActionPausedByMovement(firstAct, firstMove)) {
          const spd = getActionSpeedForItem(caps, firstAct);
          if (spd > 0) {
            const rem = (firstAct.duration - firstAct.elapsed) / spd;
            if (rem > 0 && rem < minRemaining) {
              minRemaining = rem;
            }
          }
        }
      }
      const moveRem = getCombatantMoveRemainingSec(char, caps, firstMove, db.map?.terrainFeatures || []);
      if (Number.isFinite(moveRem) && moveRem > 0 && moveRem < minRemaining) {
        minRemaining = moveRem;
      }
    }
    const med = char.medical;
    if (med && med.consciousness === 'stunned' && med.stunRemainingSec > 0 && med.stunRemainingSec < minRemaining) {
      minRemaining = med.stunRemainingSec;
    }
  });
  (db.map?.activeExplosives || []).forEach((exp) => {
    if (exp.status === 'detonated' || exp.status === 'dud') return;
    const rem = (exp.launchDelaySec || 0) + (exp.fuseSec || 0) - (exp.elapsedSec || 0);
    if (rem > 0 && rem < minRemaining) {
      minRemaining = rem;
    }
  });
  (db.map?.activeBullets || []).forEach((b) => {
    if (b.status !== 'flying') return;
    const rem = (b.impactTimeSec || 0) - (b.elapsedSec || 0);
    if (rem > 0 && rem < minRemaining) {
      minRemaining = rem;
    }
  });

  if (minRemaining !== Infinity) {
    advanceClock(Math.ceil(Math.max(0, minRemaining - 1e-6) * 1000) / 1000);
  }
}

function populateMapObstacleDropdowns() {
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

  const def = db.map?.drawDefaults;
  if (def) {
    if (drawMat && document.activeElement !== drawMat) drawMat.value = def.material;
    if (drawThk && document.activeElement !== drawThk) drawThk.value = def.thicknessMm;
    if (drawH && document.activeElement !== drawH) drawH.value = def.heightTier;
  }
}

let refreshQueue = Promise.resolve();
let refreshSeq = 0;

function refreshBallisticsView() {
  const mySeq = ++refreshSeq;
  refreshQueue = refreshQueue
    .catch(() => {})
    .then(() => {
      if (mySeq !== refreshSeq) return;
      return runRefreshBallisticsView();
    });
  return refreshQueue;
}

async function runRefreshBallisticsView() {
  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  const shooterOpticEl = document.getElementById('sim-attacker-optic');
  if (shooterOpticEl) {
    populateVisionOpticSelect(shooterOpticEl);
    if (shooter && document.activeElement !== shooterOpticEl) {
      shooterOpticEl.value = shooter.visionOptic || 'none';
    }
  }
  const primaryOverrides = getCombatantOverrides(target?.id);
  const mapContext = {
    shooter,
    obstacles: db.map?.obstacles || [],
    smokeClouds: db.map?.smokeClouds || [],
    terrainFeatures: db.map?.terrainFeatures || [],
    combatants: db.combatants,
    overridesByCombatant: db.terminalOverridesByCombatant,
    flyingBullets: db.map?.activeBullets || [],
    inspectedCombatantId: inspectedVictimId,
    onInspectVictim(cid) {
      inspectedVictimId = cid || null;
      refreshBallisticsView();
    }
  };
  if (db.simMode === 'direct') {
    lastMapEngagement = await renderDirectShotResults(db.directShot, target, db.targetAspect, db.showAnatomy, primaryOverrides, mapContext);
  } else if (db.simMode === 'melee') {
    const mMatch = getMeleeMatchup(db.shooterId, db.targetId);
    const activeOutcome = lastMeleeOutcome && lastMeleeOutcome.defenderId === mMatch.defender?.id ? lastMeleeOutcome : null;
    lastMapEngagement = await renderMeleeStrikeResults({
      db,
      meleeStrike: db.meleeStrike,
      attacker: mMatch.attacker,
      defender: mMatch.defender,
      atkWeapon: mMatch.atkWeapon,
      defWeapon: mMatch.defWeapon,
      defShield: mMatch.defShield,
      targetAspect: db.targetAspect,
      showAnatomy: db.showAnatomy,
      terminalOverrides: primaryOverrides,
      distanceM: mMatch.distanceM,
      motion: mMatch.motion,
      lastMeleeOutcome: activeOutcome,
      clockSec: db.clock,
      environment: db.environment,
      smokeClouds: db.map?.smokeClouds || [],
      obstacles: db.map?.obstacles || [],
      terrainFeatures: mMatch.terrainFeatures,
      terrain: mMatch.terrain
    });
  } else if (db.simMode === 'explosive') {
    syncEnvDomToState();
    const environment = Object.assign({
      tempC: parseFloat(document.getElementById('sim-temp')?.value) || 15,
      pressureHpa: parseFloat(document.getElementById('sim-pressure')?.value) || 1013
    }, db.environment || {});
    lastMapEngagement = await renderExplosiveDetonationResults({
      activeExplosives: db.map?.activeExplosives || [],
      explosives: db.explosives || [],
      selectedDetonationId,
      targetCombatant: target,
      targetAspect: db.targetAspect,
      environment,
      showAnatomy: db.showAnatomy,
      selectedShotIdx: selectedBurstShotIdx,
      onSelectShot(idx) {
        selectedBurstShotIdx = idx;
        refreshBallisticsView();
      },
      mapContext
    });
  } else {
    const ammo = shooter?.ammoId ? (db.ammo.find((a) => a.id === shooter.ammoId) || null) : null;
    lastMapEngagement = await renderSimulationResults(
      lastSimResult,
      db.sightMode,
      target,
      db.targetAspect,
      db.aimPoint,
      ammo,
      db.showAnatomy,
      primaryOverrides,
      selectedBurstShotIdx,
      (idx) => {
        selectedBurstShotIdx = idx;
        refreshBallisticsView();
      },
      mapContext
    );
  }
  let activeInspect = inspectedVictimId
    ? (lastMapEngagement?.victimSummaries || []).find((v) => v.combatantId === inspectedVictimId)
    : null;
  if (!activeInspect && db.simMode === 'explosive' && lastMapEngagement?.activeVictimId) {
    inspectedVictimId = lastMapEngagement.activeVictimId;
    activeInspect = (lastMapEngagement.victimSummaries || []).find((v) => v.combatantId === inspectedVictimId) || null;
  }
  const ovTarget = activeInspect ? activeInspect.combatant : target;
  const isSecondary = Boolean(activeInspect && (!activeInspect.isPrimaryTarget || (db.simMode === 'explosive' && activeInspect.combatantId !== db.targetId)));
  if (!activeInspect && inspectedVictimId) inspectedVictimId = null;
  populateTerminalOverrideOptions(ovTarget, getCombatantOverrides(ovTarget?.id), isSecondary);
  syncMarksmanshipControls();
  drawMap();
  saveDatabase(db);
}

function getWorkbenchGeometryAndEnv() {
  const geometry = {
    rangeM: parseFloat(document.getElementById('sim-range')?.value) || 100,
    elevationDeg: parseFloat(document.getElementById('sim-elevation')?.value) || 0,
    azimuthDeg: parseFloat(document.getElementById('sim-azimuth')?.value) || 0,
    latitudeDeg: parseFloat(document.getElementById('sim-latitude')?.value) || 0
  };
  const environment = Object.assign({
    tempC: parseFloat(document.getElementById('sim-temp')?.value) || 18,
    pressureHpa: parseFloat(document.getElementById('sim-pressure')?.value) || 1013,
    humidityPct: parseFloat(document.getElementById('sim-humidity')?.value) || 55,
    windSpeedMs: parseFloat(document.getElementById('sim-wind-speed')?.value) || 0,
    windDirDeg: parseFloat(document.getElementById('sim-wind-dir')?.value) || 0,
    visibilityM: parseFloat(document.getElementById('sim-visibility')?.value) || 5000,
    ambientLight: document.getElementById('sim-ambient-light')?.value || 'daylight'
  }, db.environment || {});
  return { geometry, environment };
}

function syncMarksmanshipControls() {
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0) || null;
  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  const { geometry, environment } = getWorkbenchGeometryAndEnv();
  const visibility = shooter && target
    ? evaluateSightlineVisibility({
        shooter,
        target,
        rangeM: geometry.rangeM,
        environment,
        smokeClouds: db.map?.smokeClouds || [],
        obstacles: db.map?.obstacles || [],
        terrainFeatures: db.map?.terrainFeatures || [],
        useMapEndpoints: Boolean(db.map?.syncGeometry)
      })
    : null;
  const effort = document.getElementById('mk-calc-effort')?.value || 'deliberate';
  renderMarksmanshipPanel(db, { shooter, target, geometry, environment, visibility, effort });
}

function computeAndStoreFiringSolution(char, opts = {}) {
  if (!char || !canCombatantShoot(char)) return null;
  const weapon = char.weaponId ? (db.weapons || []).find((w) => w.id === char.weaponId) : null;
  const ammo = char.ammoId ? (db.ammo || []).find((a) => a.id === char.ammoId) : null;
  if (!weapon || !ammo) return null;

  const target = db.combatants.find((c) => c.id === (opts.targetId || db.targetId)) || null;
  const { geometry, environment } = getWorkbenchGeometryAndEnv();
  const effShooter = buildEffectiveCombatant(char, db);
  const visibility = evaluateSightlineVisibility({
    shooter: effShooter,
    target,
    rangeM: geometry.rangeM,
    environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures: db.map?.terrainFeatures || [],
    useMapEndpoints: Boolean(db.map?.syncGeometry)
  });

  const effort = opts.effort || document.getElementById('mk-calc-effort')?.value || 'deliberate';
  const rawRoll = opts.d100Roll !== undefined ? opts.d100Roll : parseFloat(document.getElementById('mk-calc-d100')?.value);
  const d100Roll = Number.isFinite(rawRoll) ? rawRoll : null;

  const sol = computeFiringSolution({
    shooter: effShooter,
    weapon,
    ammo,
    geometry,
    environment,
    visibility,
    effort,
    d100Roll,
    sightMode: db.sightMode,
    clockSec: db.clock,
    target
  });
  char.firingSolution = sol;
  lastSimResult = null;
  syncMarksmanshipControls();
  return sol;
}

function syncFireModeControls() {
  const fireModeEl = document.getElementById('sim-fire-mode');
  const shotsEl = document.getElementById('sim-burst-shots');
  const lblEl = document.getElementById('lbl-burst-shots');
  const simBtn = document.getElementById('btn-simulate');
  if (!fireModeEl || !shotsEl || !simBtn) return;

  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  if (!canCombatantShoot(shooter)) {
    simBtn.disabled = true;
    simBtn.textContent = 'Animal Cannot Shoot Firearms';
    shotsEl.disabled = true;
    if (lblEl) lblEl.textContent = 'Natural Melee Only';
    return;
  }
  const weapon = shooter?.weaponId ? (db.weapons.find((w) => w.id === shooter.weaponId) || null) : null;
  const ammo = shooter?.ammoId ? (db.ammo.find((a) => a.id === shooter.ammoId) || null) : null;
  if (!weapon || !ammo) {
    simBtn.disabled = true;
    shotsEl.disabled = true;
    simBtn.textContent = !weapon
      ? (db.weapons.length === 0 ? 'No Firearms Available' : 'No Firearm Equipped')
      : (db.ammo.length === 0 ? 'No Ammunition Available' : 'No Ammunition Equipped');
    if (lblEl) lblEl.textContent = 'Equip Gear to Simulate';
    return;
  }
  const magRem = getCombatantMagAmmo(shooter);
  const isArch = isArcheryWeapon(weapon);
  const isLauncher = weapon.weaponCategory === 'launcher';
  const shooterCaps = computeEffectiveCapabilities(shooter, db);
  if (!shooterCaps.canAct || !shooterCaps.canUseOneHanded) {
    simBtn.disabled = true;
    shotsEl.disabled = true;
    fireModeEl.disabled = true;
    if (lblEl) lblEl.textContent = !shooterCaps.canAct ? 'Shooter Incapacitated' : 'Both Arms Lost';
    simBtn.textContent = !shooterCaps.canAct ? 'Cannot Shoot (Incapacitated)' : 'Both Arms Lost — Cannot Shoot';
    return;
  }
  if (!shooterCaps.canUseTwoHanded && isTwoHandedWeapon(weapon)) {
    simBtn.disabled = true;
    shotsEl.disabled = true;
    fireModeEl.disabled = true;
    if (lblEl) lblEl.textContent = '1 Arm Lost — Needs 1H Sidearm';
    simBtn.textContent = '1 Arm Lost — Cannot Fire 2H Weapon';
    return;
  }
  if (isLauncher) {
    simBtn.disabled = true;
    shotsEl.disabled = true;
    fireModeEl.disabled = true;
    if (lblEl) lblEl.textContent = 'Grenade Launcher (' + (weapon.launcherCaliber || '40×46') + ')';
    simBtn.textContent = 'Use Explosive → Launch (GL)';
    return;
  }
  if (magRem <= 0) {
    simBtn.disabled = true;
    shotsEl.disabled = true;
    fireModeEl.disabled = true;
    if (lblEl) lblEl.textContent = isArch ? 'Unloaded (0 ready)' : 'Magazine Empty (0 rds)';
    simBtn.textContent = isArch
      ? (weapon.weaponCategory === 'crossbow' ? 'Bolt Empty — Span & Reload' : 'No Arrow Nocked — Reload')
      : 'Magazine Empty — Reload Required';
    return;
  }
  simBtn.disabled = false;
  if (isArch) {
    fireModeEl.value = 'single';
    fireModeEl.disabled = true;
    shotsEl.disabled = true;
    shotsEl.value = 1;
    if (lblEl) lblEl.textContent = weapon.weaponCategory === 'crossbow' ? 'Bolt Ready (1)' : 'Arrow Nocked (1)';
    simBtn.textContent = weapon.weaponCategory === 'crossbow' ? 'Simulate Bolt' : 'Simulate Arrow';
    return;
  }
  fireModeEl.disabled = false;
  const pellets = ammo && Number.isFinite(ammo.pelletCount) ? Math.max(1, Math.round(ammo.pelletCount)) : 1;
  const pelletTag = pellets > 1 ? ' (' + pellets + ' pellets)' : '';
  const rpm = Math.min(2000, Math.max(30, Number(weapon && weapon.cyclicRpm) || 600));
  const mode = fireModeEl.value || 'single';

  if (mode === 'single') {
    shotsEl.disabled = true;
    shotsEl.value = 1;
    if (lblEl) lblEl.textContent = pellets > 1 ? 'Shell Count (Single)' : 'Shot Count (Single)';
    simBtn.textContent = pellets > 1 ? 'Simulate Shell' + pelletTag : 'Simulate Shot';
  } else if (mode === 'auto_05') {
    const rawAutoCount = computeBurstShotCount(weapon, 'auto_05', 1, 0.5);
    const autoCount = Math.min(magRem, rawAutoCount);
    shotsEl.disabled = true;
    shotsEl.value = autoCount;
    if (lblEl) lblEl.textContent = '0.5s Auto (' + rpm + ' RPM)';
    simBtn.textContent = pellets > 1
      ? 'Simulate 0.5s Burst (' + autoCount + '×' + pellets + ' pellets)'
      : 'Simulate 0.5s Burst (' + autoCount + ' rds)';
  } else {
    shotsEl.disabled = false;
    if (document.activeElement !== shotsEl) {
      shotsEl.value = customBurstShots;
    }
    const reqCount = Math.min(30, Math.max(1, parseInt(shotsEl.value, 10) || customBurstShots));
    const count = Math.min(magRem, reqCount);
    if (lblEl) lblEl.textContent = 'Shot Count (' + rpm + ' RPM)';
    simBtn.textContent = pellets > 1
      ? 'Simulate ' + count + '-Shell Burst (' + (count * pellets) + ' pellets)'
      : 'Simulate ' + count + '-Round Burst';
  }
}

function syncDirectControls(directShot) {
  if (!directShot) return;
  const kind = directShot.hitKind || 'ballistic';
  const isBal = kind === 'ballistic';
  const isBurn = kind === 'burn';
  const isMelee = !isBal && !isBurn;
  document.getElementById('direct-ammo-preset')?.classList.toggle('hidden', !isBal);
  document.getElementById('direct-melee-preset')?.classList.toggle('hidden', !isMelee);
  document.getElementById('direct-burn-preset')?.classList.toggle('hidden', !isBurn);
  document.querySelectorAll('.direct-ballistic-field').forEach((el) => el.classList.toggle('hidden', !isBal));
  document.querySelectorAll('.direct-melee-common').forEach((el) => el.classList.toggle('hidden', !isMelee));
  document.querySelectorAll('.direct-melee-cut').forEach((el) => el.classList.toggle('hidden', kind !== 'cut'));
  document.querySelectorAll('.direct-melee-pierce').forEach((el) => el.classList.toggle('hidden', kind !== 'pierce'));
  document.querySelectorAll('.direct-melee-blunt').forEach((el) => el.classList.toggle('hidden', kind !== 'blunt'));
  document.querySelectorAll('.direct-burn-field').forEach((el) => el.classList.toggle('hidden', !isBurn));
  document.querySelectorAll('.direct-burn-custom').forEach((el) => el.classList.toggle('hidden', !isBurn || (directShot.burnCoverage || 'spot') !== 'custom'));

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = val;
  };
  setVal('direct-hit-kind', kind);
  setVal('direct-ammo-preset', directShot.ammoId || '');
  setVal('direct-melee-preset', directShot.meleePresetId || '');
  setVal('direct-burn-preset', directShot.burnPresetId || '');
  setVal('direct-bullet-type', directShot.bulletType || 'FMJ');
  setVal('direct-mass-gr', directShot.massGrains);
  setVal('direct-diam-mm', directShot.diameterMm);
  setVal('direct-len-mm', directShot.lengthMm);
  setVal('direct-impact-vel', directShot.impactVelocityMs);
  setVal('direct-angle-deg', directShot.angleOfFallDeg);
  setVal('direct-melee-energy', directShot.meleeEnergyJ ?? 120);
  setVal('direct-cut-len', directShot.contactLenCm ?? 10);
  setVal('direct-bevel-deg', directShot.bevelDeg ?? 24);
  setVal('direct-swing-clock', directShot.swingClock || '1:30');
  setVal('direct-pierce-tip', directShot.tipAreaMm2 ?? 6.0);
  setVal('direct-taper-deg', directShot.taperDeg ?? 20);
  setVal('direct-melee-impulse', directShot.meleeImpulseNs ?? 28);
  setVal('direct-blunt-area', directShot.contactAreaCm2 ?? 12);
  setVal('direct-burn-coverage', directShot.burnCoverage || 'spot');
  setVal('direct-burn-flux', directShot.burnHeatFluxKwM2 ?? 75);
  setVal('direct-burn-dur', directShot.burnExposureSec ?? 4.0);
  setVal('direct-burn-tbsa', directShot.burnCustomTbsaPct ?? 9);
  setVal('direct-x-cm', Number(directShot.xCm || 0).toFixed(1));
  setVal('direct-y-cm', Number(directShot.yCm || 0).toFixed(1));

  const targetChar = db.combatants.find((c) => c.id === db.targetId) || null;
  const targetBurning = Boolean(targetChar && (targetChar.medical?.activeBurns || []).length > 0);
  document.getElementById('btn-direct-stop-burn')?.classList.toggle('hidden', !isBurn || !targetBurning);
}

function syncExplosiveControls() {
  populateExplosiveDropdown();
  const es = db.explosiveShot || { subMode: 'throw', arcMode: 'direct', glShots: 1, explosiveId: 'exp_m67', targetX: 10, targetY: 0, placeZ: 0 };
  const isPlace = es.subMode === 'place';
  const isLaunch = es.subMode === 'launch';
  const isThrow = !isPlace && !isLaunch;
  document.getElementById('btn-exp-mode-throw')?.classList.toggle('active', isThrow);
  document.getElementById('btn-exp-mode-launch')?.classList.toggle('active', isLaunch);
  document.getElementById('btn-exp-mode-place')?.classList.toggle('active', isPlace);

  const thrower = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  const launcher = isLaunch && thrower ? resolveCombatantLauncherSetup(thrower, db.weapons) : null;
  const isRotaryGl = Boolean(launcher && launcher.magCapacity > 1);

  document.getElementById('exp-place-z-wrap')?.classList.toggle('hidden', !isPlace);
  document.getElementById('exp-gl-arc-wrap')?.classList.toggle('hidden', !isLaunch);
  document.getElementById('exp-gl-shots-wrap')?.classList.toggle('hidden', !isLaunch || !isRotaryGl);
  document.getElementById('exp-d100-wrap')?.classList.toggle('hidden', isPlace);
  document.getElementById('exp-clock-wrap')?.classList.toggle('hidden', isPlace);
  const d100Lbl = document.getElementById('exp-d100-lbl');
  if (d100Lbl) d100Lbl.textContent = isLaunch ? 'Shot d100 (1–100)' : 'Throw d100 (1–100)';

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = val;
  };
  setVal('exp-preset-select', es.explosiveId || db.explosives?.at(0)?.id || '');
  setVal('exp-target-x', Number(es.targetX || 0).toFixed(1));
  setVal('exp-target-y', Number(es.targetY || 0).toFixed(1));
  setVal('exp-place-z', Number(es.placeZ || 0).toFixed(1));
  setVal('exp-gl-arc', es.arcMode === 'high' ? 'high' : 'direct');
  if (isRotaryGl) {
    const shotsIn = document.getElementById('exp-gl-shots');
    if (shotsIn) {
      shotsIn.max = String(launcher.magCapacity);
      if (document.activeElement !== shotsIn) {
        shotsIn.value = String(Math.min(launcher.magCapacity, Math.max(1, Number(es.glShots) || 1)));
      }
    }
  }

  const explosive = (db.explosives || []).find((ex) => ex.id === es.explosiveId) || db.explosives?.at(0);
  const isIncendiary = explosive?.category === 'incendiary';
  const isSmoke = explosive?.category === 'smoke';
  const execBtn = document.getElementById('btn-exp-execute');
  const reachEl = document.getElementById('exp-reach-note');

  const glRoundsRem = launcher
    ? (launcher.isStandalone
        ? getCombatantMagAmmo(thrower)
        : (Number.isFinite(thrower?.glRoundsLeft) ? Math.max(0, Math.round(thrower.glRoundsLeft)) : launcher.magCapacity))
    : 0;

  if (execBtn) {
    const noExp = !explosive;
    const animalBlocked = !isPlace && !canCombatantShoot(thrower);
    const throwerCaps = thrower ? computeEffectiveCapabilities(thrower, db) : null;
    const armsBlockedAll = !isPlace && Boolean(throwerCaps && (!throwerCaps.canAct || !throwerCaps.canUseOneHanded));
    const oneArmLaunchBlocked = isLaunch && Boolean(throwerCaps && !throwerCaps.canUseTwoHanded && (!launcher || launcher.isUnderbarrel || isTwoHandedWeapon(launcher.weapon || { weaponCategory: 'launcher' })));
    const noLauncher = isLaunch && !launcher;
    const emptyGl = isLaunch && launcher && glRoundsRem <= 0;
    execBtn.disabled = noExp || animalBlocked || armsBlockedAll || oneArmLaunchBlocked || noLauncher || emptyGl;
    execBtn.textContent = noExp
      ? 'No Explosives Available'
      : isPlace
        ? (isSmoke ? 'Place & Ignite Smoke' : isIncendiary ? 'Ignite Fire @ Ground' : 'Place & Detonate Now')
        : animalBlocked
          ? (isLaunch ? 'Animals Cannot Fire Launchers' : 'Animals Cannot Throw Grenades')
          : armsBlockedAll
            ? (!throwerCaps.canAct ? 'Shooter Incapacitated' : 'Both Arms Lost — Cannot Use')
            : oneArmLaunchBlocked
              ? '1 Arm Lost — Cannot Fire 2H Launcher'
              : isLaunch
                ? (noLauncher
                    ? 'No Grenade Launcher Equipped'
                    : emptyGl
                      ? 'GL Empty — Reload Required'
                      : (isRotaryGl && (Number(es.glShots) || 1) > 1
                          ? `Launch ${Math.min(glRoundsRem, Number(es.glShots) || 1)}× 40mm Salvo`
                          : `Launch ${explosive.launcherCaliber === 'vog25' ? 'VOG-25' : '40mm'} (${es.arcMode === 'high' ? 'High Arc' : 'Direct'})`))
                : (isSmoke ? 'Throw Smoke (Fuse ' + (explosive?.fuseSec?.toFixed(1) || '2.0') + 's)' : isIncendiary ? 'Throw Molotov (Shatters on Impact)' : 'Throw Grenade (Fuse ' + (explosive?.fuseSec?.toFixed(1) || '4.5') + 's)');
  }
  if (reachEl) {
    if (!explosive) {
      reachEl.textContent = 'Add or import explosives in Manage Data';
      reachEl.style.color = '#8b949e';
    } else if (isPlace) {
      reachEl.textContent = 'Direct Blast @ (' + Number(es.targetX || 0).toFixed(1) + ', ' + Number(es.targetY || 0).toFixed(1) + ', z=' + Number(es.placeZ || 0).toFixed(1) + ') m';
      reachEl.style.color = '';
    } else if (isLaunch) {
      if (!launcher) {
        reachEl.textContent = 'Equip M79 / MGL-140 or mount M203 / GP-25 Underbarrel GL';
        reachEl.style.color = '#f0ad4e';
      } else if (thrower) {
        const dist = Math.hypot((es.targetX || 0) - (thrower.pos?.xM || 0), (es.targetY || 0) - (thrower.pos?.yM || 0));
        const v0 = computeLauncherMuzzleSpeedMs(launcher, explosive);
        const dragK = computeLauncherDragK(explosive, db.environment);
        const maxRangeM = computeLauncherMaxRangeM({ originZ: 1.4, speedMs: v0, dragK });
        const armM = Number.isFinite(explosive.armingDistM) ? explosive.armingDistM : 14;
        const cap = launcher.magCapacity || 1;
        const warnDud = dist < armM;
        const warnFar = dist > maxRangeM;
        reachEl.textContent =
          `${launcher.launcherName} • Ready ${glRoundsRem}/${cap} • Dist ${dist.toFixed(1)} / Max ${maxRangeM.toFixed(0)} m • Arm ≥ ${armM} m`;
        reachEl.style.color = warnDud ? '#fb923c' : warnFar ? '#f0ad4e' : '';
      }
    } else if (thrower) {
      const throwerCaps = computeEffectiveCapabilities(thrower, db);
      const dist = Math.hypot((es.targetX || 0) - (thrower.pos?.xM || 0), (es.targetY || 0) - (thrower.pos?.yM || 0));
      const vMax = computeMaxThrowSpeedMs(buildEffectiveCombatant(thrower, db), explosive);
      const maxRangeM = Math.round(((vMax * vMax) / 9.80665 + 1.2) * 0.88 * 10) / 10;
      const overMax = dist > maxRangeM;
      const strLbl = throwerCaps.effectiveStrength < throwerCaps.baseStrength
        ? `Str ${throwerCaps.effectiveStrength}/${throwerCaps.baseStrength} [Impaired]`
        : `Str ${throwerCaps.baseStrength}`;
      const thrLbl = throwerCaps.effectiveThrowSkill < throwerCaps.baseThrowSkill
        ? `Throw ${throwerCaps.effectiveThrowSkill}/${throwerCaps.baseThrowSkill}`
        : `Throw ${throwerCaps.baseThrowSkill}`;
      reachEl.textContent =
        strLbl + ' • ' + thrLbl + ' (' + thrower.posture + ') • Dist ' + dist.toFixed(1) + ' / Max ' + maxRangeM.toFixed(1) + ' m';
      reachEl.title = throwerCaps.deltaSummary || '';
      reachEl.style.color = overMax ? '#f0ad4e' : '';
    }
  }
}

function syncTargetControls() {
  const mode = db.simMode || 'full';
  const isFull = mode === 'full';
  const isDirect = mode === 'direct';
  const isExp = mode === 'explosive';
  const isMelee = mode === 'melee';
  document.getElementById('btn-sim-mode-full')?.classList.toggle('active', isFull);
  document.getElementById('btn-sim-mode-direct')?.classList.toggle('active', isDirect);
  document.getElementById('btn-sim-mode-explosive')?.classList.toggle('active', isExp);
  document.getElementById('btn-sim-mode-melee')?.classList.toggle('active', isMelee);

  document.getElementById('sim-full-controls')?.classList.toggle('hidden', !isFull);
  document.getElementById('sim-direct-controls')?.classList.toggle('hidden', !isDirect);
  document.getElementById('sim-explosive-controls')?.classList.toggle('hidden', !isExp);
  document.getElementById('sim-melee-controls')?.classList.toggle('hidden', !isMelee);
  document.getElementById('env-preset-select')?.classList.toggle('hidden', isDirect);
  document.querySelector('.aim-controls')?.classList.toggle('hidden', !isFull);
  document.querySelector('.sight-toggle')?.classList.toggle('hidden', !isFull);

  const hoverEl = document.getElementById('target-hover-readout');
  if (hoverEl) {
    hoverEl.textContent = isDirect
      ? 'Click target to place shot'
      : isExp
        ? 'Explosive / Grenade Mode'
        : isMelee
          ? 'Click target silhouette to set melee aim point'
          : 'Click target to set aim point';
  }

  const aspectSelect = document.getElementById('target-aspect-select');
  if (aspectSelect) aspectSelect.value = db.targetAspect || 'front';

  const xrayBtn = document.getElementById('btn-toggle-xray');
  if (xrayBtn) xrayBtn.classList.toggle('active', Boolean(db.showAnatomy));

  const zeroedBtn = document.getElementById('btn-mode-zeroed');
  const boreBtn = document.getElementById('btn-mode-bore');
  if (zeroedBtn && boreBtn) {
    zeroedBtn.classList.toggle('active', db.sightMode !== 'bore');
    boreBtn.classList.toggle('active', db.sightMode === 'bore');
  }

  const shooterOpticEl = document.getElementById('sim-attacker-optic');
  if (shooterOpticEl) {
    populateVisionOpticSelect(shooterOpticEl);
    const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
    if (shooter && document.activeElement !== shooterOpticEl) {
      shooterOpticEl.value = shooter.visionOptic || 'none';
    }
  }

  syncAimControls(db.aimPoint);
  syncFireModeControls();
  syncDirectControls(db.directShot);
  syncExplosiveControls();
  if (isMelee) {
    syncMeleeControls(db.meleeStrike, getMeleeMatchup(db.shooterId, db.targetId));
  }
}

function resetSimulatorInputs() {
  document.querySelectorAll('.simulator-panel input').forEach((input) => {
    if (!['aim-x-input', 'aim-y-input', 'sim-burst-shots'].includes(input.id)) {
      input.value = input.defaultValue;
    }
  });
  const envSelect = document.getElementById('env-preset-select');
  if (envSelect) envSelect.value = '';
  const clockSelect = document.getElementById('sim-clock-dir');
  if (clockSelect) clockSelect.value = 'random';
  const fireModeEl = document.getElementById('sim-fire-mode');
  if (fireModeEl) fireModeEl.value = 'single';
  customBurstShots = 3;
  selectedBurstShotIdx = 0;
  syncFireModeControls();
}

function runBallistics() {
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  if (!shooter) return;
  if (!canCombatantShoot(shooter)) {
    const zoneEl = document.getElementById('res-hit-zone');
    if (zoneEl) {
      zoneEl.textContent = 'Animal cannot fire firearms — select a human shooter or switch to Melee Combat';
      zoneEl.style.color = '#f0ad4e';
    }
    return;
  }

  const weapon = shooter?.weaponId ? (db.weapons.find((w) => w.id === shooter.weaponId) || null) : null;
  const ammo = shooter?.ammoId ? (db.ammo.find((a) => a.id === shooter.ammoId) || null) : null;
  if (!weapon || !ammo) {
    const zoneEl = document.getElementById('res-hit-zone');
    if (zoneEl) {
      zoneEl.textContent = !weapon ? 'No firearm equipped on shooter' : 'No ammunition equipped on shooter';
      zoneEl.style.color = '#f0ad4e';
    }
    return;
  }
  const shooterCaps = computeEffectiveCapabilities(shooter, db);
  if (!shooterCaps.canUseOneHanded || (!shooterCaps.canUseTwoHanded && isTwoHandedWeapon(weapon))) {
    const zoneEl = document.getElementById('res-hit-zone');
    if (zoneEl) {
      zoneEl.textContent = !shooterCaps.canUseOneHanded
        ? 'Shooter lost both arms — cannot operate firearms'
        : 'Shooter lost 1 arm — cannot fire 2-handed ' + weapon.name + ' (switch to 1H sidearm)';
      zoneEl.style.color = '#ff807c';
    }
    syncFireModeControls();
    return;
  }

  const geometry = {
    rangeM: parseFloat(document.getElementById('sim-range').value) || 100,
    elevationDeg: parseFloat(document.getElementById('sim-elevation').value) || 0,
    azimuthDeg: parseFloat(document.getElementById('sim-azimuth').value) || 0,
    latitudeDeg: parseFloat(document.getElementById('sim-latitude').value) || 0
  };

  syncEnvDomToState();
  const environment = Object.assign({
    tempC: parseFloat(document.getElementById('sim-temp').value) || 15,
    pressureHpa: parseFloat(document.getElementById('sim-pressure').value) || 1013,
    humidityPct: parseFloat(document.getElementById('sim-humidity').value) || 0,
    windSpeedMs: parseFloat(document.getElementById('sim-wind-speed').value) || 0,
    windDirDeg: parseFloat(document.getElementById('sim-wind-dir').value) || 0,
    visibilityM: parseFloat(document.getElementById('sim-visibility')?.value) || 5000,
    ambientLight: document.getElementById('sim-ambient-light')?.value || 'daylight'
  }, db.environment || {});

  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  const visibility = evaluateSightlineVisibility({
    shooter,
    target,
    rangeM: geometry.rangeM,
    environment,
    smokeClouds: db.map?.smokeClouds || [],
    obstacles: db.map?.obstacles || [],
    terrainFeatures: db.map?.terrainFeatures || [],
    useMapEndpoints: Boolean(db.map?.syncGeometry)
  });

  const rawAimTime = parseFloat(document.getElementById('sim-aim-time').value);
  const rawD100 = parseFloat(document.getElementById('sim-d100').value);
  const clockVal = document.getElementById('sim-clock-dir').value;
  const parsedClock = parseInt(clockVal, 10);
  const activeSol = shooter?.firingSolution;
  const bipodChk = document.getElementById('wb-bipod-deployed');
  const shot = {
    aimTimeSec: Number.isFinite(rawAimTime) ? Math.max(0, rawAimTime) : 1.2,
    d100Roll: Number.isFinite(rawD100) ? rawD100 : null,
    clockHour: clockVal !== 'random' && Number.isFinite(parsedClock) ? parsedClock : null,
    bipodDeployed: typeof shooter?.bipodDeployed === 'boolean'
      ? shooter.bipodDeployed
      : (bipodChk && !document.getElementById('wb-bipod-wrap')?.classList.contains('hidden') ? Boolean(bipodChk.checked) : undefined),
    holdoverMoa: activeSol?.active && activeSol.applyHold !== false
      ? { elevMoa: activeSol.elevMoa || 0, windMoa: activeSol.windMoa || 0 }
      : { elevMoa: 0, windMoa: 0 }
  };

  const magRem = getCombatantMagAmmo(shooter);
  if (magRem <= 0) {
    const zoneEl = document.getElementById('res-hit-zone');
    if (zoneEl) {
      zoneEl.textContent = 'Magazine empty — reload before firing';
      zoneEl.style.color = '#ff807c';
    }
    syncFireModeControls();
    return;
  }

  const fireMode = document.getElementById('sim-fire-mode')?.value || 'single';
  const rawBurstCount = parseInt(document.getElementById('sim-burst-shots')?.value, 10);
  const reqShotCount = fireMode === 'custom'
    ? (Number.isFinite(rawBurstCount) ? Math.min(30, Math.max(1, rawBurstCount)) : customBurstShots)
    : computeBurstShotCount(weapon, fireMode, 1, 0.5);
  const shotCount = Math.min(magRem, reqShotCount);

  selectedBurstShotIdx = 0;
  inspectedVictimId = null;
  const applyResEl = document.getElementById('term-apply-result');
  if (applyResEl) applyResEl.textContent = '';
  const effShooter = buildEffectiveCombatant(shooter, db);
  const motion = {
    shooterMotion: getCombatantMotionState(shooter, db),
    targetMotion: target && target.id !== shooter?.id ? getCombatantMotionState(target, db) : null
  };
  const simResult = simulateBurstBallistics({
    shooter: effShooter,
    weapon,
    ammo,
    geometry,
    environment,
    shot,
    visibility,
    motion,
    fireMode,
    shotCount,
    burstWindowSec: 0.5
  });

  shooter.ammoInMag = Math.max(0, magRem - shotCount);
  if (weapon.weaponCategory === 'bow') {
    applyCombatantExertion(shooter, { kind: 'bow_draw', drawWeightLbs: weapon.drawWeightLbs }, db);
  }
  triggerCombatantAdrenaline(shooter, Math.min(28, 10 + shotCount * 2.5), 72);

  const shots = Array.isArray(simResult?.shots) ? simResult.shots : [];
  if (target && target.id !== shooter.id && target.medical?.consciousness !== 'dead') {
    const aimX = Number(db.aimPoint?.xCm) || 0;
    const aimY = Number(db.aimPoint?.yCm) || 33;
    const anyCloseOrHit = shots.some((s) => s.hit || Math.hypot((s.impactXCm || 0) - aimX, (s.impactYCm || 0) - aimY) <= 130);
    if (anyCloseOrHit || geometry.rangeM <= 45) {
      triggerCombatantAdrenaline(target, anyCloseOrHit ? 34 : 20, 88);
    }
  }
  const maxTofSec = shots.reduce((mx, s) => Math.max(mx, s.timeOfFlight || 0), 0);
  if (maxTofSec >= 0.2) {
    const target = db.combatants.find((c) => c.id === db.targetId) || null;
    const impactTimeSec = shots.reduce((mx, s) => Math.max(mx, (s.shotTimeSec || 0) + (s.timeOfFlight || 0)), 0);
    if (!Array.isArray(db.map.activeBullets)) db.map.activeBullets = [];
    db.map.activeBullets.push({
      id: 'actbul_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      label: ammo.name + (shots.length > 1 ? ' (' + shots.length + ' rds)' : ''),
      shooterId: shooter.id,
      shooterName: shooter.name,
      targetId: target?.id || null,
      targetName: target?.name || (geometry.rangeM + 'm Target'),
      rangeM: geometry.rangeM,
      azimuthDeg: geometry.azimuthDeg,
      originPos: shooter.pos ? { xM: shooter.pos.xM, yM: shooter.pos.yM } : null,
      targetPos: target?.pos ? { xM: target.pos.xM, yM: target.pos.yM } : null,
      elapsedSec: 0,
      minTofSec: shots.reduce((mn, s) => Math.min(mn, s.timeOfFlight || Infinity), Infinity),
      impactTimeSec,
      sightMode: db.sightMode,
      targetAspect: db.targetAspect,
      aimPoint: Object.assign({}, db.aimPoint),
      status: 'flying',
      simResult
    });
    lastSimResult = null;
    persistAndRefresh();
    return refreshBallisticsView();
  }

  lastSimResult = simResult;
  persistAndRefresh();
  return refreshBallisticsView();
}

function getCombatantOrderSnapshot(char) {
  if (!char) return null;
  const actLen = Array.isArray(char.actionQueue) ? char.actionQueue.length : 0;
  const movLen = Array.isArray(char.moveQueue) ? char.moveQueue.length : 0;
  return {
    hadDecision: Boolean(char.decision),
    decStarted: Boolean(char.decision && (char.decision.elapsed || 0) > 0.001),
    wasActionIdle: actLen === 0,
    wasMoveIdle: movLen === 0,
    wasFullyIdle: actLen === 0 && movLen === 0
  };
}

function getDefaultDecisionContext() {
  const key = db?.map?.decisionContext;
  return DECISION_CONTEXT_PRESETS[key] ? key : 'replan';
}

function applyDecisionForQueuedOrder(char, prevSnap, contextKey = null) {
  if (!char) return;
  const ctx = DECISION_CONTEXT_PRESETS[contextKey] ? contextKey : getDefaultDecisionContext();
  if (ctx === 'none') return;
  if (prevSnap?.hadDecision && !prevSnap.decStarted) {
    char.decision = computeDecisionTimeSpec({
      combatant: char,
      actionQueue: char.actionQueue,
      moveQueue: char.moveQueue,
      context: ctx,
      environment: db.environment,
      db
    });
    return;
  }
  char.decision = computeDecisionTimeSpec({
    combatant: char,
    actionQueue: char.actionQueue,
    moveQueue: char.moveQueue,
    context: ctx,
    environment: db.environment,
    db
  });
}

function reconcileDecisionAfterCancel(char) {
  if (!char) return;
  const actLen = Array.isArray(char.actionQueue) ? char.actionQueue.length : 0;
  const movLen = Array.isArray(char.moveQueue) ? char.moveQueue.length : 0;
  if (actLen === 0 && movLen === 0) {
    char.decision = null;
    return;
  }
  if (char.decision && (char.decision.elapsed || 0) < 0.001) {
    char.decision = computeDecisionTimeSpec({
      combatant: char,
      actionQueue: char.actionQueue,
      moveQueue: char.moveQueue,
      context: char.decision.context || getDefaultDecisionContext(),
      environment: db.environment,
      db
    });
  }
}

function queueMoveWaypointForCombatant(charId, xM, yM, opts = {}) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char || !Number.isFinite(xM) || !Number.isFinite(yM)) return;
  if (!Array.isArray(char.moveQueue)) char.moveQueue = [];
  const prevSnap = opts.skipDecision ? null : getCombatantOrderSnapshot(char);
  const prevWp = [...char.moveQueue].reverse().find((m) => m && m.type === 'waypoint');
  const startX = prevWp ? prevWp.targetX : (char.pos?.xM || 0);
  const startY = prevWp ? prevWp.targetY : (char.pos?.yM || 0);
  const distM = Math.max(0.05, Math.hypot(xM - startX, yM - startY));
  const pace = MOVE_PACE_PRESETS[opts.pace] ? opts.pace : (db.map?.movePace || 'tactical');
  const autoFace = opts.autoFace !== undefined ? Boolean(opts.autoFace) : (db.map?.moveAutoFace !== false);
  char.moveQueue.push({
    id: 'mov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    type: 'waypoint',
    label: (MOVE_PACE_PRESETS[pace]?.shortLabel || 'Move') + ' → (' + xM.toFixed(1) + ', ' + yM.toFixed(1) + ')',
    pace,
    targetX: Math.round(xM * 10) / 10,
    targetY: Math.round(yM * 10) / 10,
    totalDistM: Math.round(distM * 100) / 100,
    coveredM: 0,
    autoFace
  });
  if (!opts.skipDecision) {
    applyDecisionForQueuedOrder(char, prevSnap, opts.decisionContext || null);
  }
  if (char.id === db.shooterId || char.id === db.targetId) {
    clearSimState();
  }
  persistAndRefresh();
  if (db.simMode === 'full' || db.simMode === 'melee') {
    refreshBallisticsView();
  }
}

function resolveCharActionDomain(char, item) {
  const dom = classifyActionDomain(item);
  if (dom === 'shooting' && char?.weaponId) {
    const eqWpn = db.weapons.find((w) => w.id === char.weaponId);
    if (isArcheryWeapon(eqWpn)) return 'archery';
  }
  return dom;
}

function syncActionModalFields() {
  const charId = document.getElementById('action-combatant-id')?.value;
  const char = db.combatants.find((c) => c.id === charId) || null;
  const track = document.getElementById('action-track-select')?.value || 'action';
  const actFields = document.getElementById('action-track-fields');
  const mvFields = document.getElementById('move-track-fields');
  actFields?.classList.toggle('hidden', track !== 'action');
  mvFields?.classList.toggle('hidden', track !== 'move');
  actFields?.querySelectorAll('input, select').forEach((el) => {
    el.disabled = track !== 'action';
  });
  mvFields?.querySelectorAll('input, select').forEach((el) => {
    el.disabled = track !== 'move';
  });

  const previewActions = Array.isArray(char?.actionQueue) ? [...char.actionQueue] : [];
  const previewMoves = Array.isArray(char?.moveQueue) ? [...char.moveQueue] : [];

  if (track === 'move') {
    const kind = document.getElementById('move-kind-select')?.value || 'waypoint';
    const wpFields = document.getElementById('move-waypoint-fields');
    const posFields = document.getElementById('move-posture-fields');
    const trnFields = document.getElementById('move-turn-fields');
    wpFields?.classList.toggle('hidden', kind !== 'waypoint');
    posFields?.classList.toggle('hidden', kind !== 'posture');
    trnFields?.classList.toggle('hidden', kind !== 'turn');
    wpFields?.querySelectorAll('input, select').forEach((el) => { el.disabled = kind !== 'waypoint'; });
    posFields?.querySelectorAll('input, select').forEach((el) => { el.disabled = kind !== 'posture'; });
    trnFields?.querySelectorAll('input, select').forEach((el) => { el.disabled = kind !== 'turn'; });

    const pace = document.getElementById('move-pace-select')?.value || 'tactical';
    if (kind === 'waypoint') {
      const tx = parseFloat(document.getElementById('move-target-x')?.value);
      const ty = parseFloat(document.getElementById('move-target-y')?.value);
      previewMoves.push({ type: 'waypoint', pace, label: 'Move' });
      const etaEl = document.getElementById('move-eta-preview');
      if (etaEl && char) {
        const prevWp = [...(char.moveQueue || [])].reverse().find((m) => m && m.type === 'waypoint');
        const sx = prevWp ? prevWp.targetX : (char.pos?.xM || 0);
        const sy = prevWp ? prevWp.targetY : (char.pos?.yM || 0);
        const dist = Number.isFinite(tx) && Number.isFinite(ty) ? Math.hypot(tx - sx, ty - sy) : 0;
        const spd = computeCombatantMoveSpeedMs(char, pace, db);
        etaEl.textContent = spd > 0.05
          ? `Speed: ${spd.toFixed(2)} m/s (${char.posture}) • Distance: ${dist.toFixed(1)} m • ETA: ${(dist / spd).toFixed(2)} s`
          : 'Combatant cannot translate (immobilized / unconscious)';
      }
    } else {
      previewMoves.push({ type: kind, label: kind === 'posture' ? 'Posture' : 'Turn' });
      const etaEl = document.getElementById('move-eta-preview');
      if (etaEl && char) {
        const caps = computeEffectiveCapabilities(char, db);
        const mvSpd = caps.speedByDomain?.movement ?? 1.0;
        etaEl.textContent = `Movement speed multiplier: ${Math.round(mvSpd * 100)}% (Agility + Load)`;
      }
    }
  } else {
    const lbl = document.getElementById('action-label')?.value.trim() || 'Action';
    const domVal = document.getElementById('action-domain')?.value || 'auto';
    const formEl = document.getElementById('action-form');
    const prepType = formEl?.dataset?.prepType && lbl.toLowerCase().includes('melee prep') ? formEl.dataset.prepType : null;
    const item = { label: lbl, duration: parseFloat(document.getElementById('action-duration')?.value) || 1.0 };
    if (prepType) item.meleePrepType = prepType;
    item.domain = (domVal && domVal !== 'auto') ? domVal : resolveCharActionDomain(char, item);
    previewActions.push(item);
  }

  const decEl = document.getElementById('decision-time-preview');
  if (decEl && char) {
    const ctxKey = document.getElementById('action-decision-context')?.value || getDefaultDecisionContext();
    if (ctxKey === 'none') {
      decEl.textContent = 'OODA Decision Time: 0.00 s (Instant / GM Bypass)';
    } else {
      const spec = computeDecisionTimeSpec({
        combatant: char,
        actionQueue: previewActions,
        moveQueue: previewMoves,
        context: ctxKey,
        environment: db.environment,
        db
      });
      decEl.textContent = spec
        ? `OODA Decision Time: ${spec.duration.toFixed(2)} s (${spec.domainLabel} • Skill ${spec.skillUsed.toFixed(1)}${spec.isDualTrack ? ' • Dual-Track' : ''})`
        : 'OODA Decision Time: 0.00 s';
    }
  }
}

function openActionModal(charId, initialTrack = 'action') {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  document.getElementById('action-modal-title').textContent = 'Queue Action — ' + char.name;
  document.getElementById('action-combatant-id').value = charId;
  const trackSel = document.getElementById('action-track-select');
  if (trackSel) trackSel.value = initialTrack === 'move' ? 'move' : 'action';
  document.getElementById('action-preset').value = '';
  const lblIn = document.getElementById('action-label');
  if (lblIn) {
    lblIn.value = '';
    lblIn.setCustomValidity('');
  }
  const domSel = document.getElementById('action-domain');
  if (domSel) domSel.value = 'auto';
  document.getElementById('action-duration').value = '1.0';

  const prevWp = [...(char.moveQueue || [])].reverse().find((m) => m && m.type === 'waypoint');
  const refX = prevWp ? prevWp.targetX : (char.pos?.xM || 0);
  const refY = prevWp ? prevWp.targetY : (char.pos?.yM || 0);
  const txEl = document.getElementById('move-target-x');
  const tyEl = document.getElementById('move-target-y');
  const paceEl = document.getElementById('move-pace-select');
  const afEl = document.getElementById('move-auto-face-chk');
  const posSel = document.getElementById('move-posture-target');
  const facEl = document.getElementById('move-turn-facing');
  if (txEl) txEl.value = (refX + 3).toFixed(1);
  if (tyEl) tyEl.value = refY.toFixed(1);
  if (paceEl) paceEl.value = db.map?.movePace || 'tactical';
  if (afEl) afEl.checked = db.map?.moveAutoFace !== false;
  if (posSel) {
    const spSpec = getSpeciesSpec(char);
    const caps = computeEffectiveCapabilities(char, db);
    const usable = Array.isArray(caps.usablePostures) ? caps.usablePostures : spSpec.postures;
    [...posSel.options].forEach((opt) => {
      const ok = usable.includes(opt.value);
      opt.hidden = !ok;
      opt.disabled = !ok;
    });
    posSel.value = usable.find((p) => p !== char.posture) || usable[0] || char.posture;
  }
  if (facEl) facEl.value = Math.round(char.pos?.facingDeg || 0);
  const decCtxEl = document.getElementById('action-decision-context');
  if (decCtxEl) decCtxEl.value = getDefaultDecisionContext();

  syncActionModalFields();
  document.getElementById('action-modal').classList.remove('hidden');
}

const DM_STRING_FIELDS = new Set([
  'id', 'name', 'species', 'stance', 'weaponId', 'ammoId', 'glAmmoId', 'meleeWeaponId', 'shieldId',
  'posture', 'twistDirection', 'muzzleDevice', 'weaponOptic', 'stockMod', 'gripMod', 'underbarrel',
  'choke', 'dragModel', 'propellantClass', 'bulletType', 'bodyArmor', 'helmet', 'visionOptic',
  'ambientLight', 'category', 'delivery', 'launcherCaliber', 'detonateOnImpact', 'era', 'grip', 'material',
  'swingDamageType', 'thrustDamageType', 'slot', 'coversMode', 'meltRisk',
  'weaponCategory', 'bowProfile'
]);

function parseDataManagerFormEntry(targetKey, id, formData, prev = null, cloneFrom = null) {
  const entry = Object.assign({}, cloneFrom ? structuredClone(cloneFrom) : {}, formData, { id });
  Object.keys(formData).forEach((k) => {
    if (!DM_STRING_FIELDS.has(k)) {
      entry[k] = parseFloat(formData[k]);
    }
  });

    if (targetKey === 'weapons') {
      const parsedHands = parseInt(formData.hands, 10);
      if (parsedHands === 1 || parsedHands === 2) entry.hands = parsedHands;
      else delete entry.hands;
      const cat = ['firearm', 'bow', 'crossbow', 'launcher'].includes(entry.weaponCategory) ? entry.weaponCategory : 'firearm';
      entry.weaponCategory = cat;
      if (cat === 'bow' || cat === 'crossbow') {
        entry.barrelTwistInches = 0;
        entry.barrelLengthMm = Number.isFinite(entry.barrelLengthMm) ? entry.barrelLengthMm : 800;
        entry.drawWeightLbs = Number.isFinite(entry.drawWeightLbs) && entry.drawWeightLbs > 0 ? entry.drawWeightLbs : (cat === 'crossbow' ? 185 : 70);
        entry.drawLengthIn = Number.isFinite(entry.drawLengthIn) && entry.drawLengthIn > 0 ? entry.drawLengthIn : (cat === 'crossbow' ? 15 : 29);
        entry.braceHeightIn = Number.isFinite(entry.braceHeightIn) && entry.braceHeightIn > 0 ? entry.braceHeightIn : (cat === 'crossbow' ? 4.5 : 6.5);
        entry.bowEfficiency = Number.isFinite(entry.bowEfficiency) ? Math.min(0.94, Math.max(0.45, entry.bowEfficiency)) : 0.78;
        entry.virtualMassGrains = Number.isFinite(entry.virtualMassGrains) && entry.virtualMassGrains >= 20 ? entry.virtualMassGrains : (cat === 'crossbow' ? 360 : 220);
        delete entry.launcherCaliber;
      } else {
        delete entry.bowProfile;
        delete entry.drawWeightLbs;
        delete entry.drawLengthIn;
        delete entry.braceHeightIn;
        delete entry.bowEfficiency;
        delete entry.virtualMassGrains;
        if (cat === 'launcher') {
          entry.launcherCaliber = ['40x46', 'vog25', '40x53'].includes(entry.launcherCaliber) ? entry.launcherCaliber : '40x46';
        } else {
          delete entry.launcherCaliber;
        }
      }
    }
    if (targetKey === 'explosives') {
      entry.delivery = entry.delivery === 'launcher' ? 'launcher' : 'thrown';
      entry.detonateOnImpact = entry.detonateOnImpact === 'true' || entry.detonateOnImpact === true;
      entry.launcherCaliber = ['40x46', 'vog25', '40x53'].includes(entry.launcherCaliber) ? entry.launcherCaliber : '40x46';
    }
    if (targetKey === 'ammo') {
      if (entry.dragModel === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(entry.bulletType)) {
        entry.propellantMassGrains = 0;
        entry.pelletCount = 1;
        entry.boreDiameterMm = 0;
        entry.wadMassGrains = 0;
        entry.tipAreaMm2 = Number.isFinite(entry.tipAreaMm2) ? Math.max(1, entry.tipAreaMm2) : (entry.bulletType === 'Bodkin' ? 2.4 : entry.bulletType === 'FieldPoint' ? 7.5 : 14.0);
        entry.bladeWidthMm = Number.isFinite(entry.bladeWidthMm) ? Math.max(2, entry.bladeWidthMm) : (entry.bulletType === 'Broadhead' ? 26.0 : 7.5);
      } else {
        delete entry.tipAreaMm2;
        delete entry.bladeWidthMm;
      }
    }

  if (targetKey === 'meleeWeapons') {
    const swType = entry.swingDamageType || 'none';
    const thType = entry.thrustDamageType || 'none';
    entry.swing = swType === 'none'
      ? null
      : {
          damageType: swType,
          edgeWidthMm: swType === 'blunt' ? 24 : 0.5,
          contactLenCm: Number.isFinite(entry.swingContactLenCm) ? entry.swingContactLenCm : 8.5,
          bevelDeg: swType === 'blunt' ? 140 : 25,
          effMassRatio: cloneFrom?.swing?.effMassRatio ?? 0.88,
          extraBodyKg: cloneFrom?.swing?.extraBodyKg ?? (entry.grip === '2h' ? 2.4 : 1.3)
        };
    entry.thrust = thType === 'none'
      ? null
      : {
          damageType: thType,
          tipAreaMm2: Number.isFinite(entry.thrustTipAreaMm2) ? entry.thrustTipAreaMm2 : (thType === 'blunt' ? 300 : 5.5),
          taperDeg: thType === 'blunt' ? 180 : 20,
          effMassRatio: cloneFrom?.thrust?.effMassRatio ?? 0.94,
          extraBodyKg: cloneFrom?.thrust?.extraBodyKg ?? (entry.grip === '2h' ? 4.2 : 2.8)
        };
    delete entry.swingDamageType;
    delete entry.swingContactLenCm;
    delete entry.thrustDamageType;
    delete entry.thrustTipAreaMm2;
    if (cloneFrom && isProtectedDataEntry('meleeWeapons', cloneFrom)) {
      entry.category = cloneFrom.category === 'natural' ? 'custom_natural' : 'blade_short';
      if (entry.era === 'natural') entry.era = 'modern';
    }
  }

  if (targetKey === 'armors') {
    entry.label = entry.name || id;
    entry.slot = entry.slot === 'helmet' ? 'helmet' : 'body';
    entry.covers = coversModeToArray(entry.coversMode, entry.slot);
    entry.meltRisk = entry.meltRisk === 'true' || entry.meltRisk === true;
    delete entry.coversMode;
  }

  if (targetKey === 'combatants') {
    const spSpec = getSpeciesSpec(entry.species);
    entry.species = spSpec.key;
    entry.canShoot = spSpec.canShoot;
    entry.posture = normalizePostureForSpecies(spSpec.key, entry.posture);
    if (spSpec.isAnimal) {
      entry.stance = 'auto';
      entry.weaponId = null;
      entry.ammoId = null;
      entry.ammoInMag = null;
      entry.shieldId = 'shd_none';
      entry.helmet = 'none';
      entry.visionOptic = 'none';
    } else {
      entry.stance = entry.stance || 'auto';
      entry.weaponId = entry.weaponId || null;
      entry.ammoId = entry.ammoId || null;
      if (!entry.weaponId) {
        entry.ammoInMag = null;
      } else if (prev && prev.weaponId !== entry.weaponId && (!Number.isFinite(entry.ammoInMag) || entry.ammoInMag === prev.ammoInMag)) {
        entry.ammoInMag = getWeaponMagCapacity(entry.weaponId);
      } else if (Number.isFinite(entry.ammoInMag)) {
        entry.ammoInMag = Math.max(0, Math.round(entry.ammoInMag));
      } else {
        entry.ammoInMag = getWeaponMagCapacity(entry.weaponId);
      }
      const ubSpec = UNDERBARREL_PRESETS[entry.underbarrel]?.glSpec;
      if (ubSpec) {
        entry.glRoundsLeft = Number.isFinite(entry.glRoundsLeft) ? Math.min(ubSpec.magCapacity || 1, Math.max(0, Math.round(entry.glRoundsLeft))) : (ubSpec.magCapacity || 1);
        if (!entry.glAmmoId) entry.glAmmoId = ubSpec.caliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
      } else {
        entry.glRoundsLeft = 0;
        entry.glAmmoId = entry.glAmmoId || null;
      }
    }
    if (prev) {
      entry.actionQueue = prev.actionQueue;
      entry.moveQueue = normalizeMoveQueue(prev.moveQueue);
      entry.decision = normalizeDecisionState(prev.decision);
      entry.inventory = normalizeInventoryList(prev.inventory);
      entry.pos = prev.pos || { xM: 0, yM: -4, facingDeg: 0 };
      entry.medical = normalizeMedicalState(prev.medical, entry);
    } else if (cloneFrom) {
      entry.actionQueue = [];
      entry.moveQueue = [];
      entry.decision = null;
      entry.meleePrep = null;
      entry.inventory = normalizeInventoryList(cloneFrom.inventory || []);
      const basePos = cloneFrom.pos || { xM: 0, yM: -4, facingDeg: 0 };
      entry.pos = {
        xM: Math.round(((basePos.xM || 0) + 1.0) * 10) / 10,
        yM: basePos.yM || 0,
        facingDeg: basePos.facingDeg || 0
      };
      entry.medical = normalizeMedicalState(null, entry);
    } else {
      entry.actionQueue = [];
      entry.moveQueue = [];
      entry.decision = null;
      entry.inventory = [];
      entry.pos = { xM: 0, yM: -4, facingDeg: 0 };
      entry.medical = normalizeMedicalState(null, entry);
    }
  }

  return entry;
}

function cleanupDeletedDataReferences(targetKey, deletedIds) {
  if (!deletedIds || deletedIds.size === 0) return;
  if (targetKey === 'weapons') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.weaponId)) {
        c.weaponId = null;
        c.ammoInMag = null;
      }
    });
  } else if (targetKey === 'ammo') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.ammoId)) c.ammoId = null;
    });
    if (db.directShot && deletedIds.has(db.directShot.ammoId)) {
      db.directShot.ammoId = null;
    }
  } else if (targetKey === 'meleeWeapons') {
    const unarmedExists = db.meleeWeapons.some((mw) => mw.id === 'mwpn_unarmed');
    const humanFallback = unarmedExists ? 'mwpn_unarmed' : (db.meleeWeapons.at(0)?.id || null);
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.meleeWeaponId)) {
        const spSpec = getSpeciesSpec(c);
        c.meleeWeaponId = spSpec.isAnimal ? spSpec.defaultMeleeWeaponId : humanFallback;
      }
    });
    if (db.directShot && deletedIds.has(db.directShot.meleePresetId)) {
      db.directShot.meleePresetId = '';
    }
  } else if (targetKey === 'shields') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.shieldId)) c.shieldId = 'shd_none';
    });
  } else if (targetKey === 'armors') {
    db.combatants.forEach((c) => {
      if (deletedIds.has(c.bodyArmor)) c.bodyArmor = 'none';
      if (deletedIds.has(c.helmet)) c.helmet = 'none';
    });
    Object.values(db.terminalOverridesByCombatant || {}).forEach((ov) => {
      if (deletedIds.has(ov.bodyArmor)) ov.bodyArmor = 'character';
      if (deletedIds.has(ov.helmet)) ov.helmet = 'character';
    });
    if (db.terminalOverrides) {
      if (deletedIds.has(db.terminalOverrides.bodyArmor)) db.terminalOverrides.bodyArmor = 'character';
      if (deletedIds.has(db.terminalOverrides.helmet)) db.terminalOverrides.helmet = 'character';
    }
    syncArmorCatalog(db.armors);
  } else if (targetKey === 'explosives') {
    if (db.explosiveShot && deletedIds.has(db.explosiveShot.explosiveId)) {
      db.explosiveShot.explosiveId = db.explosives.at(0)?.id || '';
    }
  } else if (targetKey === 'combatants') {
    if (!db.combatants.some((c) => c.id === db.shooterId)) db.shooterId = db.combatants.at(0)?.id || null;
    if (!db.combatants.some((c) => c.id === db.targetId)) db.targetId = db.combatants.at(0)?.id || null;
    if (db.map && !db.combatants.some((c) => c.id === db.map.selectedCombatantId)) {
      db.map.selectedCombatantId = db.combatants.at(0)?.id || null;
    }
  }
}

function syncDataManagerAiUi() {
  renderDataManagerAiState({
    activeTab: dmActiveTab,
    apiConfig: loadAiConfig(),
    busy: dmAiBusy,
    statusMsg: dmAiStatus.msg,
    statusKind: dmAiStatus.kind,
    stagedAmmo: dmStagedAmmo,
    onToggleAmmoChecked(idx, checked) {
      if (dmStagedAmmo[idx]) dmStagedAmmo[idx]._checked = checked;
      syncDataManagerAiUi();
    }
  });
}

function commitStagedAiAmmo() {
  const chosen = dmStagedAmmo.filter((a) => a && a._checked !== false);
  if (chosen.length === 0) return 0;
  const stamp = Date.now();
  chosen.forEach((raw, idx) => {
    const clean = Object.assign({}, raw, {
      id: `ammo_ai_${stamp}_${idx}_${Math.floor(Math.random() * 1000)}`
    });
    delete clean._checked;
    db.ammo.push(clean);
  });
  dmStagedAmmo = [];
  return chosen.length;
}

function refreshDataManager() {
  renderDataManager(
    Object.assign({}, db, { characters: db.combatants }),
    dmActiveTab,
    dmSelectedId,
    {
      onSelectEntry(id) {
        dmSelectedId = id;
        dmStagedAmmo = [];
        dmAiStatus = { msg: '', kind: '' };
        refreshDataManager();
      },
      onSaveEntry(tab, existingId, formData) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const id = existingId || (tab + '_' + Date.now());
        const prev = existingId ? db[targetKey].find((item) => item.id === existingId) : null;
        const entry = parseDataManagerFormEntry(targetKey, id, formData, prev, null);

        if (existingId) {
          const idx = db[targetKey].findIndex((item) => item.id === existingId);
          if (idx !== -1) db[targetKey][idx] = entry;
        } else {
          db[targetKey].push(entry);
        }
        if (targetKey === 'armors') syncArmorCatalog(db.armors);

        const extraAmmoCount = commitStagedAiAmmo();
        dmAiStatus = extraAmmoCount > 0
          ? { msg: `Saved "${entry.name || entry.label || id}" + ${extraAmmoCount} matching ammunition load${extraAmmoCount === 1 ? '' : 's'}.`, kind: 'ok' }
          : { msg: '', kind: '' };

        dmSelectedId = id;
        lastSimResult = null;
        syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        refreshBallisticsView();
      },
      onCopyEntry(tab, sourceId, formData) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const src = (db[targetKey] || []).find((item) => item.id === sourceId);
        if (!src) return;
        dmStagedAmmo = [];
        dmAiStatus = { msg: '', kind: '' };
        const newId = tab + '_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
        const entry = parseDataManagerFormEntry(targetKey, newId, formData, null, src);
        const baseName = String(entry.name || src.name || src.label || 'Entry').trim();
        entry.name = baseName.endsWith(' (Copy)') ? baseName + ' 2' : baseName + ' (Copy)';
        if (targetKey === 'armors') entry.label = entry.name;

        const srcIdx = db[targetKey].findIndex((item) => item.id === sourceId);
        if (srcIdx !== -1) {
          db[targetKey].splice(srcIdx + 1, 0, entry);
        } else {
          db[targetKey].push(entry);
        }
        if (targetKey === 'armors') syncArmorCatalog(db.armors);

        dmSelectedId = newId;
        lastSimResult = null;
        syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        refreshBallisticsView();
      },
      onDeleteEntry(tab, id) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const item = (db[targetKey] || []).find((x) => x.id === id);
        if (!item) return;
        if (isProtectedDataEntry(targetKey, item)) {
          alert('This protected core item cannot be deleted.');
          return;
        }
        if (targetKey === 'combatants' && db[targetKey].length <= 1) {
          alert('At least one entry must remain in this category.');
          return;
        }
        dmStagedAmmo = [];
        dmAiStatus = { msg: '', kind: '' };
        db[targetKey] = db[targetKey].filter((it) => it.id !== id);
        cleanupDeletedDataReferences(targetKey, new Set([id]));
        dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;

        lastSimResult = null;
        syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        refreshBallisticsView();
      },
      onDeleteAllCategory(tab) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const list = db[targetKey] || [];
        let toKeep = [];
        let toDelete = [];
        if (targetKey === 'combatants') {
          if (list.length <= 1) return;
          const keepItem = list.find((c) => c.id === db.shooterId) || list[0];
          toKeep = [keepItem];
          toDelete = list.filter((c) => c.id !== keepItem.id);
        } else {
          toKeep = list.filter((item) => isProtectedDataEntry(targetKey, item));
          toDelete = list.filter((item) => !isProtectedDataEntry(targetKey, item));
        }
        if (toDelete.length === 0) return;
        const keepNote = toKeep.length > 0
          ? `\n\n(${toKeep.length} protected core item${toKeep.length === 1 ? '' : 's'} will remain so animals / "Nothing" options stay intact.)`
          : '';
        if (!window.confirm(`Delete ${toDelete.length} item${toDelete.length === 1 ? '' : 's'} from this category? Any combatants using them will switch to None / Unarmed.${keepNote}`)) {
          return;
        }
        dmStagedAmmo = [];
        dmAiStatus = { msg: '', kind: '' };
        const deletedIds = new Set(toDelete.map((x) => x.id));
        db[targetKey] = toKeep;
        cleanupDeletedDataReferences(targetKey, deletedIds);
        dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;

        lastSimResult = null;
        syncTargetControls();
        persistAndRefresh();
        refreshDataManager();
        refreshBallisticsView();
      }
    }
  );
  syncDataManagerAiUi();
}

function refreshMedicalModalView() {
  if (!medModalCharId) return;
  renderMedicalModal(db, medModalCharId, {
    selectedWoundId: selectedMedWoundId,
    onSelectWound(woundId) {
      selectedMedWoundId = woundId;
      refreshMedicalModalView();
    },
    onHealWound(charId, woundId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      healSingleWound(char, woundId);
      if (selectedMedWoundId === woundId) {
        const rem = char.medical?.wounds || [];
        selectedMedWoundId = rem.length > 0 ? rem[rem.length - 1].id : null;
      }
      persistAndRefresh();
      drawMap();
    },
    onToggleTreatment(charId, treatmentKey, active) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      applyMedicalTreatment(char, treatmentKey, active);
      persistAndRefresh();
      drawMap();
    },
    onQueueTreatment(providerId, targetId, tSpec) {
      const provider = db.combatants.find((c) => c.id === providerId);
      const tgt = db.combatants.find((c) => c.id === targetId);
      if (!provider || !tgt || !tSpec) return;
      const prevSnap = getCombatantOrderSnapshot(provider);
      const suffix = providerId !== targetId ? ' → ' + tgt.name : '';
      provider.actionQueue.push({
        id: 'act_med_' + Date.now(),
        label: tSpec.label + suffix,
        duration: tSpec.durationSec,
        elapsed: 0.0,
        domain: 'medical',
        treatmentKey: tSpec.key,
        medicalTargetId: targetId
      });
      applyDecisionForQueuedOrder(provider, prevSnap);
      persistAndRefresh();
    },
    onStopBurn(charId, burnId = null) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      stopActiveBurnOnCombatant(char, burnId);
      persistAndRefresh();
      refreshMedicalModalView();
      if (db.simMode === 'direct' || db.simMode === 'explosive') refreshBallisticsView();
    },
    onQueueExtinguish(charId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      const prevSnap = getCombatantOrderSnapshot(char);
      char.actionQueue.push({
        id: 'act_ext_' + Date.now(),
        label: 'Drop & Roll (Extinguish)',
        duration: 4.0,
        elapsed: 0.0,
        domain: 'medical',
        extinguishTargetId: charId
      });
      applyDecisionForQueuedOrder(char, prevSnap);
      persistAndRefresh();
      refreshMedicalModalView();
    },
    onToggleLimb(charId, limbKey, amputate) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      toggleLimbAmputation(char, limbKey, amputate);
      if (charId === db.shooterId || charId === db.targetId) clearSimState();
      persistAndRefresh();
      drawMap();
      refreshMedicalModalView();
      refreshBallisticsView();
    }
  });
}

function openMedicalModal(charId) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  medModalCharId = charId;
  const wounds = char.medical?.wounds || [];
  selectedMedWoundId = wounds.length > 0 ? wounds[wounds.length - 1].id : null;
  refreshMedicalModalView();
  document.getElementById('medical-modal')?.classList.remove('hidden');
}

function refreshInventoryModalView() {
  if (!invModalCharId) return;
  renderInventoryModal(db, invModalCharId, {
    onChangeEquipped(charId, field, value) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      const allowedFields = new Set([
        'weaponId', 'meleeWeaponId', 'shieldId', 'bodyArmor', 'helmet', 'visionOptic',
        'weaponOptic', 'stockMod', 'gripMod', 'underbarrel', 'muzzleDevice'
      ]);
      if (!allowedFields.has(field)) return;
      const prevWeaponId = char.weaponId;
      char[field] = field === 'weaponId' && !value ? null : value;
      if (field === 'weaponId') {
        if (!char.weaponId) {
          char.ammoInMag = null;
        } else if (char.weaponId !== prevWeaponId) {
          char.ammoInMag = getWeaponMagCapacity(char.weaponId);
          const newW = (db.weapons || []).find((w) => w.id === char.weaponId);
          if (newW?.weaponCategory === 'launcher') {
            char.glAmmoId = newW.launcherCaliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
          }
        }
      }
      if (field === 'underbarrel') {
        const ub = UNDERBARREL_PRESETS[value];
        if (ub && ub.glSpec) {
          char.glRoundsLeft = ub.glSpec.magCapacity || 1;
          char.glAmmoId = ub.glSpec.caliber === 'vog25' ? 'exp_vog25' : 'exp_40mm_he';
        }
      }
      if (charId === db.shooterId || charId === db.targetId) {
        clearSimState();
      }
      syncTargetControls();
      persistAndRefresh();
      refreshBallisticsView();
    },
    onUpdateItem(charId, itemId, patch) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      char.inventory = normalizeInventoryList(char.inventory);
      const item = char.inventory.find((it) => it.id === itemId);
      if (!item) return;
      if (patch.name !== undefined) item.name = String(patch.name).trim() || item.name;
      if (Number.isFinite(patch.qty) && patch.qty > 0) item.qty = Math.round(patch.qty * 100) / 100;
      if (Number.isFinite(patch.weightKg) && patch.weightKg >= 0) item.weightKg = Math.round(patch.weightKg * 1000) / 1000;
      persistAndRefresh();
    },
    onRemoveItem(charId, itemId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (!char) return;
      char.inventory = normalizeInventoryList(char.inventory).filter((it) => it.id !== itemId);
      persistAndRefresh();
    }
  });
}

function openInventoryModal(charId) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  invModalCharId = charId;
  refreshInventoryModalView();
  document.getElementById('inventory-modal')?.classList.remove('hidden');
}

function bindEvents() {
  document.getElementById('btn-step-01').addEventListener('click', () => advanceClock(0.1));
  document.getElementById('btn-step-10').addEventListener('click', () => advanceClock(1.0));
  document.getElementById('btn-next-event').addEventListener('click', advanceToNextEvent);
  document.getElementById('btn-tl-step-01').addEventListener('click', () => advanceClock(0.1));
  document.getElementById('btn-tl-step-10').addEventListener('click', () => advanceClock(1.0));
  document.getElementById('btn-tl-next').addEventListener('click', advanceToNextEvent);

  document.getElementById('timeline-toggle-bar').addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.timelineCollapsed = !Boolean(db.uiPanels.timelineCollapsed);
    saveDatabase(db);
    syncDockVisibility();
  });

  const togglePanel = (panelKey) => {
    db.uiPanels[panelKey] = !db.uiPanels[panelKey];
    saveDatabase(db);
    syncDockVisibility();
  };
  document.getElementById('btn-toggle-tracker')?.addEventListener('click', () => togglePanel('tracker'));
  document.getElementById('btn-toggle-ballistics')?.addEventListener('click', () => togglePanel('ballistics'));
  document.getElementById('btn-workbench-adv')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.workbenchAdvanced = !Boolean(db.uiPanels.workbenchAdvanced);
    saveDatabase(db);
    syncDockVisibility();
  });
  document.getElementById('btn-card-mode-selected')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.cardMode = 'selected';
    persistAndRefresh();
  });
  document.getElementById('btn-card-mode-all')?.addEventListener('click', () => {
    if (!db.uiPanels) db.uiPanels = {};
    db.uiPanels.cardMode = 'all';
    persistAndRefresh();
  });
  document.getElementById('btn-toggle-animal-bar')?.addEventListener('click', (e) => {
    const bar = document.getElementById('tracker-animal-bar');
    if (!bar) return;
    const isNowOpen = bar.classList.toggle('hidden') === false;
    e.currentTarget.classList.toggle('active', isNowOpen);
  });

  const topbarMenus = [];
  const bindTopbarMenu = (wrapId, btnId, dropdownId) => {
    const dropdown = document.getElementById(dropdownId);
    const btn = document.getElementById(btnId);
    if (!dropdown || !btn) return;
    const entry = { wrapId, btn, dropdown };
    topbarMenus.push(entry);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dropdown.classList.contains('hidden');
      topbarMenus.forEach((m) => {
        if (m !== entry) {
          m.dropdown.classList.add('hidden');
          m.btn.classList.remove('active');
        }
      });
      dropdown.classList.toggle('hidden', !willOpen);
      btn.classList.toggle('active', willOpen);
    });
    dropdown.addEventListener('click', (e) => {
      if (e.target.closest('button')) {
        dropdown.classList.add('hidden');
        btn.classList.remove('active');
      }
    });
  };
  bindTopbarMenu('skills-menu-wrap', 'btn-skills-menu', 'skills-menu-dropdown');
  bindTopbarMenu('data-menu-wrap', 'btn-data-menu', 'data-menu-dropdown');
  document.addEventListener('click', (e) => {
    topbarMenus.forEach((m) => {
      if (!m.dropdown.classList.contains('hidden') && !e.target.closest('#' + m.wrapId)) {
        m.dropdown.classList.add('hidden');
        m.btn.classList.remove('active');
      }
    });
  });

  const openAtmosphereModal = () => {
    syncEnvStateToDom();
    document.getElementById('atmosphere-modal')?.classList.remove('hidden');
  };
  const closeAtmosphereModal = () => {
    document.getElementById('atmosphere-modal')?.classList.add('hidden');
  };
  document.getElementById('btn-open-atmosphere')?.addEventListener('click', openAtmosphereModal);
  document.getElementById('btn-close-atmosphere')?.addEventListener('click', closeAtmosphereModal);
  document.getElementById('btn-done-atmosphere')?.addEventListener('click', closeAtmosphereModal);

  const openDetectionModal = () => {
    db.detectionCalc = normalizeDetectionState(db.detectionCalc);
    renderDetectionModal(db.detectionCalc);
    document.getElementById('detection-modal')?.classList.remove('hidden');
  };
  const closeDetectionModal = () => {
    document.getElementById('detection-modal')?.classList.add('hidden');
  };
  const updateDetectionFromModal = () => {
    db.detectionCalc = readDetectionModalInputs(db.detectionCalc);
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  };
  document.getElementById('btn-open-detection')?.addEventListener('click', openDetectionModal);
  document.getElementById('btn-close-detection')?.addEventListener('click', closeDetectionModal);
  document.getElementById('btn-done-detection')?.addEventListener('click', closeDetectionModal);
  document.getElementById('btn-det-reset')?.addEventListener('click', () => {
    db.detectionCalc = createDefaultDetectionState();
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  });
  document.getElementById('btn-det-roll')?.addEventListener('click', () => {
    const roll = Math.floor(Math.random() * 100) + 1;
    const rollIn = document.getElementById('det-d100-input');
    if (rollIn) rollIn.value = String(roll);
    db.detectionCalc = readDetectionModalInputs(db.detectionCalc);
    db.detectionCalc.d100Roll = roll;
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  });
  document.getElementById('btn-det-pull-scene')?.addEventListener('click', () => {
    const obs = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0) || null;
    const subj = db.combatants.find((c) => c.id === db.targetId) || null;
    const { geometry, environment } = getWorkbenchGeometryAndEnv();
    const cur = normalizeDetectionState(db.detectionCalc);
    if (environment) {
      cur.ambientLight = environment.ambientLight || cur.ambientLight;
      cur.visibilityM = Number.isFinite(environment.visibilityM) ? environment.visibilityM : cur.visibilityM;
      cur.tempC = Number.isFinite(environment.tempC) ? environment.tempC : cur.tempC;
      cur.humidityPct = Number.isFinite(environment.humidityPct) ? environment.humidityPct : cur.humidityPct;
    }
    if (Number.isFinite(geometry?.rangeM)) cur.rangeM = Math.max(0.5, Math.round(geometry.rangeM));
    if (obs) {
      cur.visionOptic = obs.visionOptic || 'none';
      cur.observerSpecies = ['canine', 'feline'].includes(obs.species) ? 'canine' : obs.species === 'deer' ? 'deer' : 'human';
      cur.perceptionSkill = Number.isFinite(obs.marksmanship) ? obs.marksmanship : 5;
    }
    if (subj) {
      if (subj.species === 'canine') cur.targetProfile = 'canine';
      else if (subj.species === 'bear') cur.targetProfile = 'bear';
      else if (subj.species === 'horse') cur.targetProfile = 'horse';
      else cur.targetProfile = subj.posture === 'Prone' ? 'prone' : subj.posture === 'Crouched' ? 'crouched' : 'standing';
      const mv = subj.moveQueue?.at(0);
      cur.pace = mv?.type === 'waypoint' ? (mv.pace === 'sprint' ? 'sprint' : mv.pace === 'tactical' ? 'tactical' : 'walk') : 'stationary';
      cur.heavyGearRattle = Boolean(subj.bodyArmor && subj.bodyArmor !== 'none' && subj.bodyArmor !== 'kevlar_iiia');
      const subjLauncher = resolveCombatantLauncherSetup(subj, db.weapons);
      if (subj.muzzleDevice === 'suppressor') {
        cur.noiseSource = 'suppressed_super';
      } else if (subjLauncher) {
        cur.noiseSource = 'gl_launch';
      } else if (cur.pace !== 'stationary') {
        cur.noiseSource = 'footsteps';
      } else {
        cur.noiseSource = 'none';
      }
    }
    db.detectionCalc = normalizeDetectionState(cur);
    saveDatabase(db);
    renderDetectionModal(db.detectionCalc);
  });
  document.getElementById('detection-modal')?.querySelectorAll('input, select').forEach((el) => {
    const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
    el.addEventListener(ev, updateDetectionFromModal);
  });

  const openLockpickingModal = () => {
    db.lockpickingCalc = normalizeLockpickingState(db.lockpickingCalc);
    renderLockpickingModal(db.lockpickingCalc);
    document.getElementById('lockpicking-modal')?.classList.remove('hidden');
  };
  const closeLockpickingModal = () => {
    document.getElementById('lockpicking-modal')?.classList.add('hidden');
  };
  const updateLockpickingFromModal = (presetChanged = false) => {
    db.lockpickingCalc = readLockpickingModalInputs(db.lockpickingCalc, { presetChanged });
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  };
  document.getElementById('btn-open-lockpicking')?.addEventListener('click', openLockpickingModal);
  document.getElementById('btn-close-lockpicking')?.addEventListener('click', closeLockpickingModal);
  document.getElementById('btn-done-lockpicking')?.addEventListener('click', closeLockpickingModal);
  document.getElementById('btn-lock-reset-all')?.addEventListener('click', () => {
    db.lockpickingCalc = createDefaultLockpickingState();
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });
  document.getElementById('btn-lock-reset-attempt')?.addEventListener('click', () => {
    db.lockpickingCalc = Object.assign(normalizeLockpickingState(db.lockpickingCalc), {
      progressPct: 0,
      attempts: 0,
      elapsedTotalSec: 0,
      falseSetActive: false,
      jammed: false,
      opened: false,
      d100Roll: null,
      lastRollOutcome: null
    });
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });
  document.getElementById('btn-lock-clear-jam')?.addEventListener('click', () => {
    db.lockpickingCalc = Object.assign(normalizeLockpickingState(db.lockpickingCalc), {
      jammed: false,
      lastRollOutcome: null
    });
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });
  document.getElementById('btn-lock-roll')?.addEventListener('click', () => {
    const manualIn = document.getElementById('lock-d100-input');
    const rawVal = parseFloat(manualIn?.value);
    const explicitRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? Math.round(rawVal) : null;
    db.lockpickingCalc = readLockpickingModalInputs(db.lockpickingCalc);
    const res = applyLockpickingRoll(db.lockpickingCalc, explicitRoll);
    db.lockpickingCalc = res.nextState;
    if (manualIn) manualIn.value = '';
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });
  document.getElementById('btn-lock-pull-operator')?.addEventListener('click', () => {
    const cid = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
    const char = db.combatants.find((c) => c.id === cid) || null;
    const cur = normalizeLockpickingState(db.lockpickingCalc);
    if (char) {
      const caps = computeEffectiveCapabilities(char, db);
      const med = normalizeMedicalState(char.medical, char);
      cur.operatorSkill = Math.min(10, Math.max(1, Math.round((caps.effectiveSkill || char.skill || 5) * 2) / 2));
      if ((caps.lostArms?.length || 0) >= 1 || med.armsDisabled) {
        cur.stress = 'one_hand';
      } else if ((med.fatigue?.adrenalinePct || 0) >= 40 || med.painLoad >= 30) {
        cur.stress = 'adrenaline';
      } else {
        cur.stress = 'calm';
      }
    }
    const amb = db.environment?.ambientLight || 'daylight';
    cur.access = amb === 'pitch_dark' ? 'blind_dark' : 'comfortable';
    db.lockpickingCalc = normalizeLockpickingState(cur);
    saveDatabase(db);
    renderLockpickingModal(db.lockpickingCalc);
  });
  document.getElementById('lockpicking-modal')?.querySelectorAll('input, select').forEach((el) => {
    if (el.id === 'lock-d100-input') return;
    const ev = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(ev, () => updateLockpickingFromModal(el.id === 'lock-preset'));
  });
  const mapEnvBadge = document.getElementById('map-env-badge');
  mapEnvBadge?.addEventListener('click', openAtmosphereModal);
  mapEnvBadge?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openAtmosphereModal();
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
      refreshBallisticsView();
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
        label: 'GM Smoke',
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
        isGmManual: true
      };
      db.map.smokeClouds.push(newSmk);
      db.map.selectedSmokeId = newSmk.id;
      db.map.selectedObstacleId = null;
      db.map.selectedTerrainId = null;
      db.map.tool = 'select';
      saveDatabase(db);
      refreshBallisticsView();
    },
    onMoveSmoke(sid, xM, yM) {
      const smk = (db.map?.smokeClouds || []).find((s) => s.id === sid);
      if (!smk) return;
      smk.xM = xM;
      smk.yM = yM;
      drawMap();
    },
    onAddObstacle({ x1M, y1M, x2M, y2M }) {
      const def = db.map.drawDefaults || { material: 'concrete', thicknessMm: 100, heightTier: 'medium' };
      const mat = COVER_MATERIALS[def.material] || COVER_MATERIALS.concrete;
      const newObs = {
        id: 'obs_' + Date.now(),
        label: mat.label.split(' ')[0] + ' Cover',
        x1M,
        y1M,
        x2M,
        y2M,
        material: def.material,
        thicknessMm: def.thicknessMm,
        heightTier: def.heightTier
      };
      db.map.obstacles.push(newObs);
      db.map.selectedObstacleId = newObs.id;
      db.map.selectedSmokeId = null;
      db.map.selectedTerrainId = null;
      db.map.tool = 'select';
      saveDatabase(db);
      refreshBallisticsView();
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
    },
    onMoveObstacle(oid, x1M, y1M, x2M, y2M) {
      const obs = db.map.obstacles.find((o) => o.id === oid);
      if (!obs) return;
      obs.x1M = x1M;
      obs.y1M = y1M;
      obs.x2M = x2M;
      obs.y2M = y2M;
      drawMap();
    },
    onMoveCombatant(cid, xM, yM) {
      const c = db.combatants.find((x) => x.id === cid);
      if (!c) return;
      c.pos.xM = xM;
      c.pos.yM = yM;
      if (cid === db.shooterId || cid === db.targetId) clearSimState();
      syncMapGeometryToSimulator();
      drawMap();
    },
    onRotateCombatant(cid, facingDeg) {
      const c = db.combatants.find((x) => x.id === cid);
      if (!c) return;
      c.pos.facingDeg = facingDeg;
      if (cid === db.shooterId || cid === db.targetId) clearSimState();
      syncMapGeometryToSimulator();
      drawMap();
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
      syncExplosiveControls();
      saveDatabase(db);
      drawMap();
    },
    onAddMoveWaypoint(xM, yM) {
      const targetCid = db.map?.selectedCombatantId || db.shooterId || db.combatants.at(0)?.id;
      if (targetCid) queueMoveWaypointForCombatant(targetCid, xM, yM);
    },
    onDragEnd() {
      saveDatabase(db);
      refreshBallisticsView();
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
    reconcileDecisionAfterCancel(c);
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    persistAndRefresh();
    if (db.simMode === 'full' || db.simMode === 'melee') refreshBallisticsView();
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
    const irEl = document.getElementById('map-smoke-draw-ir');
    if (preEl) preEl.value = def.preset || 'tactical';
    if (radEl) radEl.value = def.radiusM ?? 5.5;
    if (durEl) durEl.value = def.durationSec ?? 0;
    if (colEl) colEl.value = def.color || '#cbd5e1';
    if (irEl) irEl.checked = Boolean(def.irBlocking);
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('btn-map-clear-smoke')?.addEventListener('click', () => {
    db.map.smokeClouds = [];
    db.map.selectedSmokeId = null;
    saveDatabase(db);
    refreshBallisticsView();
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
    refreshBallisticsView();
  });
  document.getElementById('map-smk-radius')?.addEventListener('input', (e) => {
    const smk = getSelectedSmoke();
    const val = parseFloat(e.target.value);
    if (!smk || !Number.isFinite(val) || val < 1.5) return;
    smk.baseRadiusM = Math.min(25, val);
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('map-smk-duration')?.addEventListener('input', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    const val = parseFloat(e.target.value);
    smk.durationSec = Number.isFinite(val) && val > 0 ? val : 0;
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('map-smk-color')?.addEventListener('change', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.color = e.target.value;
    saveDatabase(db);
    drawMap();
  });
  document.getElementById('map-smk-ir')?.addEventListener('change', (e) => {
    const smk = getSelectedSmoke();
    if (!smk) return;
    smk.irBlocking = Boolean(e.target.checked);
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('btn-map-smk-delete')?.addEventListener('click', () => {
    const id = db.map?.selectedSmokeId;
    if (!id) return;
    db.map.smokeClouds = (db.map.smokeClouds || []).filter((s) => s.id !== id);
    db.map.selectedSmokeId = null;
    saveDatabase(db);
    refreshBallisticsView();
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
    refreshBallisticsView();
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
    refreshBallisticsView();
  });
  document.getElementById('map-ter-radius')?.addEventListener('input', (e) => {
    const tf = getSelectedTerrain();
    const val = parseFloat(e.target.value);
    if (!tf || !Number.isFinite(val) || val < 0.5) return;
    tf.radiusM = Math.min(15, val);
    saveDatabase(db);
    drawMap();
    refreshBallisticsView();
  });
  document.getElementById('btn-map-ter-delete')?.addEventListener('click', () => {
    const id = db.map?.selectedTerrainId;
    if (!id) return;
    db.map.terrainFeatures = (db.map.terrainFeatures || []).filter((t) => t.id !== id);
    db.map.selectedTerrainId = null;
    saveDatabase(db);
    drawMap();
    refreshBallisticsView();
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
    refreshBallisticsView();
  });
  document.getElementById('map-obs-material')?.addEventListener('change', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    obs.material = e.target.value;
    const mat = COVER_MATERIALS[obs.material];
    if (mat && mat.defaultMm > 0) obs.thicknessMm = mat.defaultMm;
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('map-obs-thickness')?.addEventListener('input', (e) => {
    const obs = getSelectedObs();
    const val = parseFloat(e.target.value);
    if (!obs || !Number.isFinite(val) || val <= 0) return;
    obs.thicknessMm = val;
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('map-obs-height')?.addEventListener('change', (e) => {
    const obs = getSelectedObs();
    if (!obs) return;
    obs.heightTier = e.target.value;
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('btn-map-obs-delete')?.addEventListener('click', () => {
    const id = db.map?.selectedObstacleId;
    if (!id) return;
    db.map.obstacles = (db.map.obstacles || []).filter((o) => o.id !== id);
    db.map.selectedObstacleId = null;
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-map-sync')?.addEventListener('click', () => {
    db.map.syncGeometry = !db.map.syncGeometry;
    syncMapGeometryToSimulator();
    saveDatabase(db);
    refreshBallisticsView();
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
    refreshBallisticsView();
  });
  document.getElementById('map-sel-y')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    const c = getSelectedMapCombatant();
    if (!c || !Number.isFinite(val)) return;
    c.pos.yM = val;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    syncMapGeometryToSimulator();
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('map-sel-facing')?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    const c = getSelectedMapCombatant();
    if (!c || !Number.isFinite(val)) return;
    c.pos.facingDeg = ((val % 360) + 360) % 360;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    syncMapGeometryToSimulator();
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('map-sel-posture')?.addEventListener('change', (e) => {
    const c = getSelectedMapCombatant();
    if (!c) return;
    const caps = computeEffectiveCapabilities(c, db);
    const normP = normalizePostureForSpecies(c.species, e.target.value);
    c.posture = caps.maxPosture === 'Prone' ? 'Prone' : normP;
    if (c.id === db.shooterId || c.id === db.targetId) clearSimState();
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('btn-map-set-shooter')?.addEventListener('click', () => {
    const c = getSelectedMapCombatant();
    if (!c) return;
    db.shooterId = c.id;
    clearSimState();
    syncMapGeometryToSimulator();
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('btn-map-set-target')?.addEventListener('click', () => {
    const c = getSelectedMapCombatant();
    if (!c) return;
    db.targetId = c.id;
    clearSimState();
    syncMapGeometryToSimulator();
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  });
  window.addEventListener('resize', () => drawMap());

  document.getElementById('btn-simulate').addEventListener('click', runBallistics);
  document.getElementById('wb-bipod-deployed')?.addEventListener('change', (e) => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter) return;
    shooter.bipodDeployed = Boolean(e.target.checked);
    lastSimResult = null;
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('mk-calc-effort')?.addEventListener('change', () => syncMarksmanshipControls());
  document.getElementById('sim-apply-hold-chk')?.addEventListener('change', (e) => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter?.firingSolution) return;
    shooter.firingSolution.applyHold = Boolean(e.target.checked);
    lastSimResult = null;
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('btn-mk-clear')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter) return;
    shooter.firingSolution = null;
    lastSimResult = null;
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('btn-calc-solution-now')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
    if (!shooter || !canCombatantShoot(shooter)) return;
    computeAndStoreFiringSolution(shooter);
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('btn-queue-calc-solution')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
    if (!shooter || !canCombatantShoot(shooter)) return;
    const weapon = shooter.weaponId ? (db.weapons || []).find((w) => w.id === shooter.weaponId) : null;
    if (!weapon) return;
    const target = db.combatants.find((c) => c.id === db.targetId) || null;
    const { geometry, environment } = getWorkbenchGeometryAndEnv();
    const effort = document.getElementById('mk-calc-effort')?.value || 'deliberate';
    const rawRoll = parseFloat(document.getElementById('mk-calc-d100')?.value);
    const d100Roll = Number.isFinite(rawRoll) ? rawRoll : null;
    const visibility = evaluateSightlineVisibility({
      shooter,
      target,
      rangeM: geometry.rangeM,
      environment,
      smokeClouds: db.map?.smokeClouds || [],
      obstacles: db.map?.obstacles || [],
      terrainFeatures: db.map?.terrainFeatures || [],
      useMapEndpoints: Boolean(db.map?.syncGeometry)
    });
    const effShooter = buildEffectiveCombatant(shooter, db);
    const durSec = computeCalcSolutionDurationSec({ shooter: effShooter, weapon, geometry, environment, effort, visibility });
    const prevSnap = getCombatantOrderSnapshot(shooter);
    shooter.actionQueue.push({
      id: 'act_calc_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: effort === 'hasty' ? 'Calc Firing Solution (Hasty)' : 'Calculate Firing Solution',
      domain: 'marksmanship',
      duration: durSec,
      elapsed: 0.0,
      calcSolution: {
        effort,
        d100Roll,
        targetId: target?.id || null
      }
    });
    applyDecisionForQueuedOrder(shooter, prevSnap);
    persistAndRefresh();
    refreshBallisticsView();
  });
  const applyManualDialChange = () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter || !canCombatantShoot(shooter)) return;
    const eVal = parseFloat(document.getElementById('mk-dial-elev')?.value);
    const wVal = parseFloat(document.getElementById('mk-dial-wind')?.value);
    const { geometry, environment } = getWorkbenchGeometryAndEnv();
    const target = db.combatants.find((c) => c.id === db.targetId) || null;
    shooter.firingSolution = {
      active: true,
      applyHold: true,
      effort: 'manual',
      elevMoa: Number.isFinite(eVal) ? Math.round(eVal * 100) / 100 : 0,
      windMoa: Number.isFinite(wVal) ? Math.round(wVal * 100) / 100 : 0,
      exactElevMoa: shooter.firingSolution?.exactElevMoa ?? 0,
      exactWindMoa: shooter.firingSolution?.exactWindMoa ?? 0,
      targetId: target?.id || null,
      weaponId: shooter.weaponId || null,
      ammoId: shooter.ammoId || null,
      sightMode: db.sightMode,
      solvedAtClockSec: Math.round(db.clock * 10) / 10,
      solvedRangeM: geometry.rangeM,
      solvedShooterX: shooter.pos?.xM ?? 0,
      solvedShooterY: shooter.pos?.yM ?? 0,
      solvedTargetX: target?.pos?.xM ?? 0,
      solvedTargetY: target?.pos?.yM ?? 0,
      solvedWindSpeed: environment.windSpeedMs,
      solvedWindDir: environment.windDirDeg,
      qualityPct: 100,
      durationSec: 0,
      estRangeM: geometry.rangeM,
      estWindCrossMs: 0,
      residualErrCm: 0,
      d100Roll: null,
      isAutoRoll: false,
      breakdown: null
    };
    lastSimResult = null;
    saveDatabase(db);
    syncMarksmanshipControls();
  };
  document.getElementById('mk-dial-elev')?.addEventListener('input', applyManualDialChange);
  document.getElementById('mk-dial-wind')?.addEventListener('input', applyManualDialChange);
  ['sim-range', 'sim-elevation', 'sim-azimuth', 'sim-latitude'].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', () => syncMarksmanshipControls());
  });
  document.getElementById('sim-fire-mode')?.addEventListener('change', () => {
    syncFireModeControls();
  });
  document.getElementById('sim-burst-shots')?.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    if (Number.isFinite(val) && val >= 1) {
      customBurstShots = Math.min(30, val);
    }
    syncFireModeControls();
  });
  document.getElementById('env-preset-select').addEventListener('change', (e) => {
    if (e.target.value) applyEnvironmentPreset(e.target.value);
  });
  ['sim-temp', 'sim-pressure', 'sim-humidity', 'sim-wind-speed', 'sim-wind-dir', 'sim-latitude', 'sim-visibility']
    .forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => {
        syncEnvDomToState('sim-visibility', 'sim-ambient-light', 'sim');
        saveDatabase(db);
        syncMarksmanshipControls();
        if (db.simMode === 'melee' || db.simMode === 'explosive' || (db.map?.smokeClouds || []).length > 0) {
          refreshBallisticsView();
        } else {
          drawMap();
        }
      });
    });
  ['atm-temp', 'atm-pressure', 'atm-humidity', 'atm-wind-speed', 'atm-wind-dir', 'atm-latitude', 'atm-visibility']
    .forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => {
        syncEnvDomToState('atm-visibility', 'atm-ambient-light', 'atm');
        saveDatabase(db);
        syncMarksmanshipControls();
        if (db.simMode === 'melee' || db.simMode === 'explosive' || (db.map?.smokeClouds || []).length > 0) {
          refreshBallisticsView();
        } else {
          drawMap();
        }
      });
    });
  document.getElementById('atm-preset-select')?.addEventListener('change', (e) => {
    if (e.target.value) applyEnvironmentPreset(e.target.value);
  });
  document.getElementById('atm-ambient-light')?.addEventListener('change', () => {
    syncEnvDomToState('atm-visibility', 'atm-ambient-light', 'atm');
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('melee-vis-input')?.addEventListener('input', () => {
    syncEnvDomToState('melee-vis-input', 'melee-ambient-light');
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('sim-ambient-light')?.addEventListener('change', () => {
    syncEnvDomToState('sim-visibility', 'sim-ambient-light');
    saveDatabase(db);
    refreshBallisticsView();
  });
  document.getElementById('melee-ambient-light')?.addEventListener('change', () => {
    syncEnvDomToState('melee-vis-input', 'melee-ambient-light');
    saveDatabase(db);
    refreshBallisticsView();
  });
  const handleShooterOpticChange = (val) => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter) return;
    shooter.visionOptic = val || 'none';
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  };
  document.getElementById('sim-attacker-optic')?.addEventListener('change', (e) => handleShooterOpticChange(e.target.value));
  document.getElementById('melee-atk-optic')?.addEventListener('change', (e) => handleShooterOpticChange(e.target.value));

  document.getElementById('btn-sim-mode-full')?.addEventListener('click', () => {
    db.simMode = 'full';
    inspectedVictimId = null;
    if (db.map.tool === 'grenade_aim') db.map.tool = 'select';
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-sim-mode-direct')?.addEventListener('click', () => {
    db.simMode = 'direct';
    inspectedVictimId = null;
    if (db.map.tool === 'grenade_aim') db.map.tool = 'select';
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-sim-mode-explosive')?.addEventListener('click', () => {
    db.simMode = 'explosive';
    inspectedVictimId = null;
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-sim-mode-melee')?.addEventListener('click', () => {
    db.simMode = 'melee';
    inspectedVictimId = null;
    if (db.map.tool === 'grenade_aim') db.map.tool = 'select';
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  const readMeleeFields = (clearOutcome = true, refresh = true) => {
    if (!db.meleeStrike) db.meleeStrike = {};
    const m = db.meleeStrike;
    const atkMode = document.getElementById('melee-attack-mode')?.value;
    const swClock = document.getElementById('melee-swing-clock')?.value;
    const defMode = document.getElementById('melee-defense-mode')?.value;
    const xVal = parseFloat(document.getElementById('melee-x-cm')?.value);
    const yVal = parseFloat(document.getElementById('melee-y-cm')?.value);
    const atkR = parseFloat(document.getElementById('melee-atk-d100')?.value);
    const defR = parseFloat(document.getElementById('melee-def-d100')?.value);
    const telPct = parseFloat(document.getElementById('melee-telegraph')?.value);
    const feintChk = document.getElementById('melee-feint')?.checked;

    if (atkMode) m.attackMode = atkMode;
    if (swClock) m.swingClock = swClock;
    if (defMode) m.defenseMode = defMode;
    if (Number.isFinite(xVal)) m.xCm = xVal;
    if (Number.isFinite(yVal)) m.yCm = yVal;
    m.d100Atk = Number.isFinite(atkR) && atkR >= 1 && atkR <= 100 ? Math.round(atkR) : null;
    m.d100Def = Number.isFinite(defR) && defR >= 1 && defR <= 100 ? Math.round(defR) : null;
    if (Number.isFinite(telPct)) m.telegraph = Math.min(1, Math.max(0, telPct / 100));
    m.feint = Boolean(feintChk);
    if (clearOutcome) lastMeleeOutcome = null;
    if (refresh) {
      saveDatabase(db);
      refreshBallisticsView();
    }
  };

  ['melee-attack-mode', 'melee-swing-clock', 'melee-defense-mode', 'melee-x-cm', 'melee-y-cm', 'melee-atk-d100', 'melee-def-d100', 'melee-feint', 'melee-telegraph']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
      el.addEventListener(ev, () => readMeleeFields(id !== 'melee-atk-d100' && id !== 'melee-def-d100', true));
    });

  document.getElementById('melee-prep-type')?.addEventListener('change', (e) => {
    db.meleeStrike.prepType = e.target.value || 'seme';
    saveDatabase(db);
    syncMeleeControls(db.meleeStrike, getMeleeMatchup(db.shooterId, db.targetId));
  });

  document.getElementById('btn-melee-queue-prep')?.addEventListener('click', () => {
    const prepType = document.getElementById('melee-prep-type')?.value || db.meleeStrike.prepType || 'seme';
    const preset = MELEE_PREP_PRESETS[prepType];
    const mMatch = getMeleeMatchup(db.shooterId, db.targetId);
    if (!preset || !mMatch.attacker) return;
    const prevSnap = getCombatantOrderSnapshot(mMatch.attacker);
    db.meleeStrike.prepType = preset.key;
    mMatch.attacker.actionQueue.push({
      id: 'act_prep_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: 'Melee Prep: ' + preset.shortLabel,
      duration: preset.durationSec,
      elapsed: 0.0,
      domain: 'melee',
      meleePrepType: preset.key,
      meleePrepTargetId: preset.key === 'tame' ? null : (mMatch.defender?.id || null)
    });
    applyDecisionForQueuedOrder(mMatch.attacker, prevSnap);
    persistAndRefresh();
    refreshBallisticsView();
  });

  document.getElementById('btn-melee-clear-prep')?.addEventListener('click', () => {
    const attacker = db.combatants.find((c) => c.id === db.shooterId);
    if (!attacker || !attacker.meleePrep) return;
    attacker.meleePrep = null;
    persistAndRefresh();
    refreshBallisticsView();
  });

  document.getElementById('btn-melee-strike')?.addEventListener('click', () => {
    readMeleeFields(false, false);
    const resEl = document.getElementById('term-apply-result');
    if (resEl) resEl.textContent = '';
    executeMeleeOrder(null);
    persistAndRefresh();
    refreshBallisticsView();
  });

  document.getElementById('btn-melee-queue')?.addEventListener('click', () => {
    readMeleeFields(false, false);
    const mMatch = getMeleeMatchup(db.shooterId, db.targetId);
    if (!mMatch.attacker || !mMatch.defender || !mMatch.atkWeapon) return;
    const atkCaps = computeEffectiveCapabilities(mMatch.attacker, db);
    if (!atkCaps.canAct || (mMatch.atkWeapon.era !== 'natural' && (!atkCaps.canUseOneHanded || (!atkCaps.canUseTwoHanded && mMatch.atkWeapon.grip === '2h')))) {
      syncMeleeControls(db.meleeStrike, mMatch);
      return;
    }
    const prevSnap = getCombatantOrderSnapshot(mMatch.attacker);
    const probs = syncMeleeControls(db.meleeStrike, mMatch);
    const windup = probs?.kinematics?.windupSec || 0.35;
    const ms = db.meleeStrike;
    const atkLbl = ms.attackMode === 'swing' ? 'Swing' : 'Thrust';
    mMatch.attacker.actionQueue.push({
      id: 'act_melee_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: `${mMatch.atkWeapon.name.split(' ')[0]} ${atkLbl} → ${mMatch.defender.name}`,
      duration: windup,
      elapsed: 0.0,
      domain: 'melee',
      meleeOrder: Object.assign({}, ms, {
        attackerId: mMatch.attacker.id,
        defenderId: mMatch.defender.id
      })
    });
    applyDecisionForQueuedOrder(mMatch.attacker, prevSnap);
    persistAndRefresh();
  });

  document.getElementById('btn-exp-mode-throw')?.addEventListener('click', () => {
    db.explosiveShot.subMode = 'throw';
    syncExplosiveControls();
    saveDatabase(db);
    drawMap();
  });

  document.getElementById('btn-exp-mode-launch')?.addEventListener('click', () => {
    db.explosiveShot.subMode = 'launch';
    syncExplosiveControls();
    saveDatabase(db);
    drawMap();
  });

  document.getElementById('btn-exp-mode-place')?.addEventListener('click', () => {
    db.explosiveShot.subMode = 'place';
    syncExplosiveControls();
    saveDatabase(db);
    drawMap();
  });

  document.getElementById('exp-gl-arc')?.addEventListener('change', (e) => {
    db.explosiveShot.arcMode = e.target.value === 'high' ? 'high' : 'direct';
    syncExplosiveControls();
    saveDatabase(db);
  });

  document.getElementById('exp-gl-shots')?.addEventListener('input', (e) => {
    const val = parseInt(e.target.value, 10);
    db.explosiveShot.glShots = Number.isFinite(val) ? Math.min(6, Math.max(1, val)) : 1;
    syncExplosiveControls();
    saveDatabase(db);
  });

  document.getElementById('exp-preset-select')?.addEventListener('change', (e) => {
    db.explosiveShot.explosiveId = e.target.value;
    syncExplosiveControls();
    saveDatabase(db);
  });

  const readExpCoords = () => {
    const xVal = parseFloat(document.getElementById('exp-target-x')?.value);
    const yVal = parseFloat(document.getElementById('exp-target-y')?.value);
    const zVal = parseFloat(document.getElementById('exp-place-z')?.value);
    if (Number.isFinite(xVal)) db.explosiveShot.targetX = xVal;
    if (Number.isFinite(yVal)) db.explosiveShot.targetY = yVal;
    if (Number.isFinite(zVal)) db.explosiveShot.placeZ = Math.max(0, zVal);
    syncExplosiveControls();
    saveDatabase(db);
    drawMap();
  };
  document.getElementById('exp-target-x')?.addEventListener('input', readExpCoords);
  document.getElementById('exp-target-y')?.addEventListener('input', readExpCoords);
  document.getElementById('exp-place-z')?.addEventListener('input', readExpCoords);

  document.getElementById('btn-exp-pick-point')?.addEventListener('click', () => {
    db.map.tool = db.map.tool === 'grenade_aim' ? 'select' : 'grenade_aim';
    saveDatabase(db);
    drawMap();
  });

  document.getElementById('btn-bullets-clear-all')?.addEventListener('click', () => {
    db.map.activeBullets = [];
    persistAndRefresh();
    if (db.simMode === 'full') {
      refreshBallisticsView();
    } else {
      drawMap();
    }
  });

  document.getElementById('btn-exp-clear-all')?.addEventListener('click', () => {
    db.map.activeExplosives = [];
    if (Array.isArray(db.map?.smokeClouds)) {
      db.map.smokeClouds = db.map.smokeClouds.filter((sc) => !sc.sourceExplosiveId);
    }
    selectedDetonationId = null;
    inspectedVictimId = null;
    persistAndRefresh();
    if (db.simMode === 'explosive') {
      refreshBallisticsView();
    } else {
      drawMap();
    }
  });

  document.getElementById('btn-exp-execute')?.addEventListener('click', () => {
    const es = db.explosiveShot;
    const explosive = (db.explosives || []).find((ex) => ex.id === es.explosiveId) || db.explosives?.at(0);
    if (!explosive) return;
    const newExpId = 'actexp_' + Date.now();

    if (es.subMode === 'place') {
      const z = Math.max(0, Number(es.placeZ) || 0);
      const placedExp = {
        id: newExpId,
        subMode: 'place',
        explosiveId: explosive.id,
        category: explosive.category || 'frag',
        splashRadiusM: explosive.splashRadiusM || 0,
        burnDurationSec: explosive.burnDurationSec || 0,
        smokeRadiusM: explosive.smokeRadiusM || 5.5,
        smokeDurationSec: explosive.smokeDurationSec || 60,
        smokeColor: explosive.smokeColor || '#cbd5e1',
        name: explosive.name,
        thrownAtClock: db.clock,
        elapsedSec: explosive.fuseSec,
        fuseSec: explosive.fuseSec,
        flightTimeToGroundSec: 0,
        status: 'detonated',
        points: [{ xM: es.targetX, yM: es.targetY, zM: z, t: 0, airborne: z > 0 }],
        bounces: [],
        detonationPos: { xM: es.targetX, yM: es.targetY, zM: z }
      };
      db.map.activeExplosives.push(placedExp);
      igniteMolotovEffects(placedExp);
      igniteSmokeEffects(placedExp);
      applyExplosionAdrenalineStimuli(placedExp);
      selectedDetonationId = newExpId;
      inspectedVictimId = null;
      selectedBurstShotIdx = 0;
    } else if (es.subMode === 'launch') {
      const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
      const launcher = shooter ? resolveCombatantLauncherSetup(shooter, db.weapons) : null;
      const shooterCaps = shooter ? computeEffectiveCapabilities(shooter, db) : null;
      const oneArmLaunchBlocked = shooterCaps && !shooterCaps.canUseTwoHanded && (!launcher || launcher.isUnderbarrel || isTwoHandedWeapon(launcher.weapon || { weaponCategory: 'launcher' }));
      if (!shooter || !canCombatantShoot(shooter) || !launcher || !shooterCaps?.canAct || !shooterCaps?.canUseOneHanded || oneArmLaunchBlocked) {
        syncExplosiveControls();
        return;
      }
      const glRem = launcher.isStandalone
        ? getCombatantMagAmmo(shooter)
        : (Number.isFinite(shooter.glRoundsLeft) ? Math.max(0, Math.round(shooter.glRoundsLeft)) : launcher.magCapacity);
      if (glRem <= 0) {
        syncExplosiveControls();
        return;
      }
      const shotsToFire = launcher.magCapacity > 1
        ? Math.min(glRem, Math.max(1, Math.round(Number(es.glShots) || 1)))
        : 1;
      if (launcher.isStandalone) {
        shooter.ammoInMag = Math.max(0, glRem - shotsToFire);
      } else {
        shooter.glRoundsLeft = Math.max(0, glRem - shotsToFire);
      }
      shooter.glAmmoId = explosive.id;

      const rawD100 = parseFloat(document.getElementById('exp-d100')?.value);
      const clockVal = document.getElementById('exp-clock-dir')?.value || 'random';
      const parsedClock = parseInt(clockVal, 10);
      syncEnvDomToState();
      const environment = Object.assign({
        tempC: 15,
        pressureHpa: 1013,
        humidityPct: 50,
        windSpeedMs: 0,
        windDirDeg: 0
      }, db.environment || {});

      const isDirectArc = (es.arcMode || 'direct') === 'direct';
      const targetAtAim = isDirectArc
        ? db.combatants.find((c) => c?.pos && c.id !== shooter.id && c.medical?.consciousness !== 'dead' && Math.hypot(c.pos.xM - es.targetX, c.pos.yM - es.targetY) <= 0.85)
        : null;
      const aimTargetZ = targetAtAim ? getCombatantPostureBoundsFromSpecies(targetAtAim).midHeightM : 0;

      const sim = simulateGrenadeLaunch({
        shooter: buildEffectiveCombatant(shooter, db),
        weapons: db.weapons,
        launcherSetup: launcher,
        explosive,
        targetPos: { xM: es.targetX, yM: es.targetY },
        targetZ: aimTargetZ,
        obstacles: db.map?.obstacles || [],
        combatants: db.combatants,
        arcMode: es.arcMode || 'direct',
        shot: {
          d100Roll: Number.isFinite(rawD100) ? rawD100 : null,
          clockHour: clockVal !== 'random' && Number.isFinite(parsedClock) ? parsedClock : null
        },
        environment,
        shotCount: shotsToFire
      });

      (sim.rounds || [sim]).forEach((rd, idx) => {
        const rdId = shotsToFire > 1 ? `${newExpId}_${idx + 1}` : newExpId;
        db.map.activeExplosives.push({
          id: rdId,
          subMode: 'launch',
          explosiveId: explosive.id,
          launcherName: launcher.launcherName,
          category: explosive.category || 'frag',
          splashRadiusM: explosive.splashRadiusM || 0,
          burnDurationSec: explosive.burnDurationSec || 0,
          smokeRadiusM: explosive.smokeRadiusM || 5.5,
          smokeDurationSec: explosive.smokeDurationSec || 60,
          smokeColor: explosive.smokeColor || '#cbd5e1',
          name: shotsToFire > 1 ? `${explosive.name} #${idx + 1}` : explosive.name,
          throwerId: shooter.id,
          throwerName: shooter.name,
          thrownAtClock: db.clock,
          launchDelaySec: rd.launchDelaySec || 0,
          elapsedSec: 0,
          fuseSec: rd.fuseSec,
          flightTimeToGroundSec: rd.flightTimeToGroundSec,
          armingDistM: rd.armingDistM,
          launchSpeedMs: rd.launchSpeedMs,
          elevationDeg: rd.elevationDeg,
          recoilOffsetMoa: rd.recoilOffsetMoa,
          willBeDud: Boolean(rd.isDud),
          dudHit: rd.dudHit || null,
          directStrike: rd.directStrike || null,
          status: 'flying',
          points: rd.points,
          bounces: rd.bounces,
          aimTarget: rd.aimTarget,
          detonationPos: rd.detonationPos,
          d100Roll: rd.d100Roll,
          isAutoRoll: rd.isAutoRoll
        });
      });
      applyCombatantExertion(shooter, { kind: 'gl_fire', impulseNs: (sim.impulseNs || 20) * shotsToFire }, db);
      triggerCombatantAdrenaline(shooter, Math.min(20, 6 + shotsToFire * 3), 65);
    } else {
      const thrower = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
      const throwerCaps = thrower ? computeEffectiveCapabilities(thrower, db) : null;
      if (!thrower || !canCombatantShoot(thrower) || (throwerCaps && (!throwerCaps.canAct || !throwerCaps.canUseOneHanded))) {
        const zoneEl = document.getElementById('res-hit-zone');
        if (zoneEl) {
          zoneEl.textContent = !canCombatantShoot(thrower)
            ? 'Animals cannot throw grenades — select a human attacker or use Place Explosion'
            : 'Attacker cannot throw grenades (incapacitated or both arms lost)';
          zoneEl.style.color = '#f0ad4e';
        }
        syncExplosiveControls();
        return;
      }
      const rawD100 = parseFloat(document.getElementById('exp-d100')?.value);
      const clockVal = document.getElementById('exp-clock-dir')?.value || 'random';
      const parsedClock = parseInt(clockVal, 10);
      const environment = {
        tempC: parseFloat(document.getElementById('sim-temp')?.value) || 15,
        pressureHpa: parseFloat(document.getElementById('sim-pressure')?.value) || 1013
      };
      const sim = simulateGrenadeThrow({
        thrower: buildEffectiveCombatant(thrower, db),
        explosive,
        targetPos: { xM: es.targetX, yM: es.targetY },
        obstacles: db.map?.obstacles || [],
        shot: {
          d100Roll: Number.isFinite(rawD100) ? rawD100 : null,
          clockHour: clockVal !== 'random' && Number.isFinite(parsedClock) ? parsedClock : null
        },
        environment
      });
      db.map.activeExplosives.push({
        id: newExpId,
        subMode: 'throw',
        explosiveId: explosive.id,
        category: explosive.category || 'frag',
        splashRadiusM: explosive.splashRadiusM || 0,
        burnDurationSec: explosive.burnDurationSec || 0,
        smokeRadiusM: explosive.smokeRadiusM || 5.5,
        smokeDurationSec: explosive.smokeDurationSec || 60,
        smokeColor: explosive.smokeColor || '#cbd5e1',
        name: explosive.name,
        throwerId: thrower.id,
        throwerName: thrower.name,
        thrownAtClock: db.clock,
        elapsedSec: 0,
        fuseSec: sim.fuseSec,
        flightTimeToGroundSec: sim.flightTimeToGroundSec,
        status: 'flying',
        points: sim.points,
        bounces: sim.bounces,
        aimTarget: sim.aimTarget,
        detonationPos: sim.detonationPos,
        d100Roll: sim.d100Roll,
        isAutoRoll: sim.isAutoRoll
      });
      applyCombatantExertion(thrower, { kind: 'throw', massG: explosive.totalMassG }, db);
    }
    db.map.tool = 'select';
    persistAndRefresh();
    if (es.subMode === 'place' || db.simMode === 'explosive') {
      refreshBallisticsView();
    } else {
      drawMap();
    }
  });

  document.getElementById('direct-hit-kind')?.addEventListener('change', (e) => {
    db.directShot.hitKind = e.target.value || 'ballistic';
    db.directShot.meleePresetId = '';
    populateDirectMeleeDropdown();
    populateDirectBurnDropdown();
    syncDirectControls(db.directShot);
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('direct-burn-preset')?.addEventListener('change', (e) => {
    const presetKey = e.target.value;
    const preset = BURN_PRESETS[presetKey];
    db.directShot.burnPresetId = presetKey;
    if (preset) {
      db.directShot.burnHeatFluxKwM2 = preset.heatFluxKwM2;
      db.directShot.burnExposureSec = preset.defaultDurSec;
    }
    syncDirectControls(db.directShot);
    saveDatabase(db);
    if (db.directShot.placed) refreshBallisticsView();
  });

  document.getElementById('direct-melee-preset')?.addEventListener('change', (e) => {
    const mwId = e.target.value;
    const mw = (db.meleeWeapons || []).find((w) => w.id === mwId);
    db.directShot.meleePresetId = mwId;
    if (mw) {
      const kind = db.directShot.hitKind || 'cut';
      const prof = kind === 'cut' ? mw.swing : kind === 'pierce' ? mw.thrust : (mw.swing || mw.thrust);
      const attacker = buildEffectiveCombatant(db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0), db);
      const kin = computeMeleeProbabilities({ attacker, defender: null, atkWeapon: mw, attackMode: kind === 'cut' ? 'swing' : (mw.thrust?.damageType === kind ? 'thrust' : 'swing'), telegraph: 0.4 })?.kinematics;
      if (kin) {
        db.directShot.meleeEnergyJ = Math.round(kin.kineticEnergyJ);
        db.directShot.meleeImpulseNs = Math.round(kin.impulseNs * 10) / 10;
      }
      if (kind === 'cut' && prof) {
        db.directShot.contactLenCm = prof.contactLenCm || 10;
        db.directShot.bevelDeg = prof.bevelDeg || 24;
      } else if (kind === 'pierce' && prof) {
        db.directShot.tipAreaMm2 = prof.tipAreaMm2 || 6;
        db.directShot.taperDeg = prof.taperDeg || 20;
      } else if (kind === 'blunt' && prof) {
        const cm2 = prof.tipAreaMm2 ? prof.tipAreaMm2 / 100 : ((prof.edgeWidthMm || 25) * (prof.contactLenCm || 6) / 10);
        db.directShot.contactAreaCm2 = Math.round(Math.max(2, cm2) * 10) / 10;
      }
    }
    syncDirectControls(db.directShot);
    saveDatabase(db);
    if (db.directShot.placed) refreshBallisticsView();
  });

  document.getElementById('direct-ammo-preset')?.addEventListener('change', (e) => {
    const ammoId = e.target.value;
    const ammo = db.ammo.find((a) => a.id === ammoId);
    db.directShot.ammoId = ammoId;
    if (ammo) {
      db.directShot.bulletType = ammo.bulletType || 'FMJ';
      db.directShot.massGrains = ammo.massGrains;
      db.directShot.diameterMm = ammo.diameterMm;
      db.directShot.lengthMm = ammo.lengthMm;
    }
    syncDirectControls(db.directShot);
    saveDatabase(db);
    if (db.directShot.placed) refreshBallisticsView();
  });

  const readDirectFields = (markPlaced = false) => {
    const num = (id, fallback) => {
      const v = parseFloat(document.getElementById(id)?.value);
      return Number.isFinite(v) ? v : fallback;
    };
    const bType = document.getElementById('direct-bullet-type')?.value || 'FMJ';
    db.directShot.hitKind = document.getElementById('direct-hit-kind')?.value || db.directShot.hitKind || 'ballistic';
    db.directShot.bulletType = bType;
    db.directShot.massGrains = Math.max(1, num('direct-mass-gr', db.directShot.massGrains));
    db.directShot.diameterMm = Math.max(1, num('direct-diam-mm', db.directShot.diameterMm));
    db.directShot.lengthMm = Math.max(1, num('direct-len-mm', db.directShot.lengthMm));
    db.directShot.impactVelocityMs = Math.max(0, num('direct-impact-vel', db.directShot.impactVelocityMs));
    db.directShot.angleOfFallDeg = num('direct-angle-deg', db.directShot.angleOfFallDeg);
    db.directShot.meleeEnergyJ = Math.max(1, num('direct-melee-energy', db.directShot.meleeEnergyJ));
    db.directShot.contactLenCm = Math.max(1, num('direct-cut-len', db.directShot.contactLenCm));
    db.directShot.bevelDeg = Math.max(10, num('direct-bevel-deg', db.directShot.bevelDeg));
    db.directShot.swingClock = document.getElementById('direct-swing-clock')?.value || db.directShot.swingClock || '1:30';
    db.directShot.tipAreaMm2 = Math.max(1, num('direct-pierce-tip', db.directShot.tipAreaMm2));
    db.directShot.taperDeg = Math.max(8, num('direct-taper-deg', db.directShot.taperDeg));
    db.directShot.meleeImpulseNs = Math.max(0.5, num('direct-melee-impulse', db.directShot.meleeImpulseNs));
    db.directShot.contactAreaCm2 = Math.max(1, num('direct-blunt-area', db.directShot.contactAreaCm2));
    db.directShot.burnCoverage = document.getElementById('direct-burn-coverage')?.value || db.directShot.burnCoverage || 'spot';
    db.directShot.burnHeatFluxKwM2 = Math.max(5, num('direct-burn-flux', db.directShot.burnHeatFluxKwM2 ?? 75));
    db.directShot.burnExposureSec = Math.max(0.1, num('direct-burn-dur', db.directShot.burnExposureSec ?? 4.0));
    db.directShot.burnCustomTbsaPct = Math.min(100, Math.max(0.5, num('direct-burn-tbsa', db.directShot.burnCustomTbsaPct ?? 9)));
    db.directShot.xCm = num('direct-x-cm', db.directShot.xCm);
    db.directShot.yCm = num('direct-y-cm', db.directShot.yCm);
    if (markPlaced) db.directShot.placed = true;
    saveDatabase(db);
    if (db.directShot.placed || (db.simMode === 'direct' && ['cut', 'blunt', 'burn'].includes(db.directShot.hitKind))) {
      refreshBallisticsView();
    }
  };

  [
    'direct-bullet-type', 'direct-mass-gr', 'direct-diam-mm', 'direct-len-mm', 'direct-impact-vel', 'direct-angle-deg',
    'direct-melee-energy', 'direct-cut-len', 'direct-bevel-deg', 'direct-swing-clock',
    'direct-pierce-tip', 'direct-taper-deg', 'direct-melee-impulse', 'direct-blunt-area',
    'direct-burn-coverage', 'direct-burn-flux', 'direct-burn-dur', 'direct-burn-tbsa',
    'direct-x-cm', 'direct-y-cm'
  ]
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
          if (['direct-bullet-type', 'direct-mass-gr', 'direct-diam-mm', 'direct-len-mm'].includes(id)) {
            db.directShot.ammoId = '';
            const presetSel = document.getElementById('direct-ammo-preset');
            if (presetSel) presetSel.value = '';
          }
          if (id.startsWith('direct-melee-') || id.startsWith('direct-cut-') || id.startsWith('direct-bevel-') || id.startsWith('direct-pierce-') || id.startsWith('direct-taper-') || id.startsWith('direct-blunt-')) {
            db.directShot.meleePresetId = '';
            const mSel = document.getElementById('direct-melee-preset');
            if (mSel) mSel.value = '';
          }
          if (id === 'direct-burn-flux' || id === 'direct-burn-dur') {
            db.directShot.burnPresetId = '';
            const bSel = document.getElementById('direct-burn-preset');
            if (bSel) bSel.value = '';
          }
          if (id === 'direct-burn-coverage') {
            document.querySelectorAll('.direct-burn-custom').forEach((node) => {
              node.classList.toggle('hidden', el.value !== 'custom');
            });
          }
          readDirectFields(false);
        });
      }
    });

  document.getElementById('btn-place-shot')?.addEventListener('click', () => {
    readDirectFields(true);
  });

  document.getElementById('btn-direct-start-burn')?.addEventListener('click', () => {
    readDirectFields(true);
    const target = db.combatants.find((c) => c.id === db.targetId) || null;
    if (!target) return;
    const ds = db.directShot;
    const preset = BURN_PRESETS[ds.burnPresetId];
    const hitZone = lastMapEngagement?.kind === 'direct_burn' && lastMapEngagement.hitZone && lastMapEngagement.hitZone !== 'Miss'
      ? lastMapEngagement.hitZone
      : 'Thorax (Center Mass)';
    const prot = getCombatantProtForPool(target);
    startActiveBurnOnCombatant(target, {
      label: preset ? preset.label.replace(/\s*\([^)]*\)/, '') : 'Active Burn',
      sourceKind: 'direct',
      hitZone,
      aspect: db.targetAspect || 'front',
      coverageMode: ds.burnCoverage || 'region',
      customTbsaPct: ds.burnCoverage === 'custom' ? Math.max(0.5, Number(ds.burnCustomTbsaPct) || 9) : null,
      heatFluxKwM2: Math.max(5, Number(ds.burnHeatFluxKwM2) || 75),
      initialElapsedSec: 0,
      maxDurationSec: null,
      bodyArmorId: prot.bodyArmorId,
      helmetId: prot.helmetId,
      airwayExposed: hitZone === 'Head / Cranium' || hitZone === 'Neck' || (ds.burnCoverage || 'region') === 'whole_facing'
    }, db.clock);
    persistAndRefresh();
    syncDirectControls(db.directShot);
    refreshBallisticsView();
  });

  document.getElementById('btn-direct-stop-burn')?.addEventListener('click', () => {
    const target = db.combatants.find((c) => c.id === db.targetId) || null;
    if (!target) return;
    stopActiveBurnOnCombatant(target);
    persistAndRefresh();
    syncDirectControls(db.directShot);
    refreshBallisticsView();
  });

  const coverMatEl = document.getElementById('term-cover-material');
  const coverThickEl = document.getElementById('term-cover-thickness');
  const bodyArmorOvEl = document.getElementById('term-override-body-armor');
  const helmetOvEl = document.getElementById('term-override-helmet');

  const getActiveOverrideTargetId = () => inspectedVictimId || db.targetId;
  const syncLegacyTargetOverride = (cid, ov) => {
    if (cid === db.targetId) {
      db.terminalOverrides = Object.assign({}, ov);
    }
  };

  coverMatEl?.addEventListener('change', (e) => {
    const cid = getActiveOverrideTargetId();
    const ov = getCombatantOverrides(cid);
    const matKey = e.target.value;
    ov.coverMaterial = matKey;
    const mat = COVER_MATERIALS[matKey];
    ov.coverThicknessMm = mat ? mat.defaultMm : 0;
    if (coverThickEl) coverThickEl.value = ov.coverThicknessMm;
    syncLegacyTargetOverride(cid, ov);
    saveDatabase(db);
    refreshBallisticsView();
  });

  coverThickEl?.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    if (!Number.isFinite(val)) return;
    const cid = getActiveOverrideTargetId();
    const ov = getCombatantOverrides(cid);
    ov.coverThicknessMm = Math.max(0, val);
    syncLegacyTargetOverride(cid, ov);
    saveDatabase(db);
    refreshBallisticsView();
  });

  bodyArmorOvEl?.addEventListener('change', (e) => {
    const cid = getActiveOverrideTargetId();
    const ov = getCombatantOverrides(cid);
    ov.bodyArmor = e.target.value;
    syncLegacyTargetOverride(cid, ov);
    saveDatabase(db);
    refreshBallisticsView();
  });

  helmetOvEl?.addEventListener('change', (e) => {
    const cid = getActiveOverrideTargetId();
    const ov = getCombatantOverrides(cid);
    ov.helmet = e.target.value;
    syncLegacyTargetOverride(cid, ov);
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-rerun-terminal')?.addEventListener('click', () => {
    refreshBallisticsView();
  });

  syncTargetControls();

  const aspectSelect = document.getElementById('target-aspect-select');
  if (aspectSelect) {
    aspectSelect.addEventListener('change', (e) => {
      db.targetAspect = e.target.value;
      saveDatabase(db);
      refreshBallisticsView();
    });
  }

  document.getElementById('target-stance-select')?.addEventListener('change', (e) => {
    const target = db.combatants.find((c) => c.id === db.targetId);
    if (!target || getSpeciesSpec(target).isAnimal) return;
    target.stance = e.target.value || 'auto';
    persistAndRefresh();
    refreshBallisticsView();
  });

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
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  });

  const xrayBtn = document.getElementById('btn-toggle-xray');
  if (xrayBtn) {
    xrayBtn.addEventListener('click', () => {
      db.showAnatomy = !db.showAnatomy;
      xrayBtn.classList.toggle('active', db.showAnatomy);
      saveDatabase(db);
      refreshBallisticsView();
    });
  }

  const aimPresetSelect = document.getElementById('aim-preset-select');
  const aimXInput = document.getElementById('aim-x-input');
  const aimYInput = document.getElementById('aim-y-input');

  if (aimPresetSelect) {
    aimPresetSelect.addEventListener('change', (e) => {
      db.aimPoint.preset = e.target.value;
      lastSimResult = null;
      saveDatabase(db);
      refreshBallisticsView();
    });
  }

  const handleManualAimInput = () => {
    const xVal = parseFloat(aimXInput.value);
    const yVal = parseFloat(aimYInput.value);
    if (!Number.isFinite(xVal) || !Number.isFinite(yVal)) return;
    db.aimPoint = { preset: 'custom', xCm: xVal, yCm: yVal };
    if (aimPresetSelect) aimPresetSelect.value = 'custom';
    lastSimResult = null;
    saveDatabase(db);
    refreshBallisticsView();
  };

  if (aimXInput) aimXInput.addEventListener('input', handleManualAimInput);
  if (aimYInput) aimYInput.addEventListener('input', handleManualAimInput);

  bindTargetInteraction((xCm, yCm) => {
    if (db.simMode === 'explosive') return;
    if (inspectedVictimId && inspectedVictimId !== db.targetId) return;
    if (db.simMode === 'melee') {
      db.meleeStrike.xCm = xCm;
      db.meleeStrike.yCm = yCm;
      lastMeleeOutcome = null;
      syncMeleeControls(db.meleeStrike, getMeleeMatchup(db.shooterId, db.targetId));
      saveDatabase(db);
      refreshBallisticsView();
      return;
    }
    if (db.simMode === 'direct') {
      db.directShot.xCm = xCm;
      db.directShot.yCm = yCm;
      db.directShot.placed = true;
      syncDirectControls(db.directShot);
      saveDatabase(db);
      refreshBallisticsView();
      return;
    }
    db.aimPoint = { preset: 'custom', xCm, yCm };
    syncAimControls(db.aimPoint);
    lastSimResult = null;
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-mode-zeroed').addEventListener('click', (e) => {
    db.sightMode = 'zeroed';
    e.target.classList.add('active');
    document.getElementById('btn-mode-bore').classList.remove('active');
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-mode-bore').addEventListener('click', (e) => {
    db.sightMode = 'bore';
    e.target.classList.add('active');
    document.getElementById('btn-mode-zeroed').classList.remove('active');
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-open-data').addEventListener('click', () => {
    dmActiveTab = 'characters';
    dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    dmStagedAmmo = [];
    dmAiStatus = { msg: '', kind: '' };
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === dmActiveTab));
    refreshDataManager();
    document.getElementById('data-modal').classList.remove('hidden');
  });

  document.getElementById('btn-close-data').addEventListener('click', () => {
    dmStagedAmmo = [];
    dmAiStatus = { msg: '', kind: '' };
    document.getElementById('data-modal').classList.add('hidden');
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dmActiveTab = btn.dataset.tab;
      const targetKey = dmActiveTab === 'characters' ? 'combatants' : dmActiveTab;
      dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;
      dmStagedAmmo = [];
      dmAiStatus = { msg: '', kind: '' };
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      refreshDataManager();
    });
  });

  const toggleAiSettingsDrawer = (forceOpen = null) => {
    const panel = document.getElementById('dm-ai-settings');
    if (!panel) return;
    const open = forceOpen !== null ? forceOpen : panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !open);
    if (open) {
      const cfg = loadAiConfig();
      const kEl = document.getElementById('dm-ai-key-input');
      const mEl = document.getElementById('dm-ai-model-input');
      if (kEl) kEl.value = cfg.apiKey || '';
      if (mEl) mEl.value = cfg.model || 'gemini-2.5-flash';
    }
  };
  document.getElementById('btn-dm-ai-settings')?.addEventListener('click', () => toggleAiSettingsDrawer());
  document.getElementById('dm-ai-key-status')?.addEventListener('click', () => toggleAiSettingsDrawer());

  document.getElementById('btn-dm-ai-save-cfg')?.addEventListener('click', () => {
    const apiKey = document.getElementById('dm-ai-key-input')?.value || '';
    const model = document.getElementById('dm-ai-model-input')?.value || '';
    saveAiConfig({ apiKey, model });
    toggleAiSettingsDrawer(false);
    dmAiStatus = { msg: 'Gemini API settings saved locally in this browser.', kind: 'ok' };
    syncDataManagerAiUi();
  });

  document.getElementById('btn-dm-ai-clear-cfg')?.addEventListener('click', () => {
    clearAiKey();
    const kEl = document.getElementById('dm-ai-key-input');
    if (kEl) kEl.value = '';
    dmAiStatus = { msg: 'Gemini API key cleared from this browser.', kind: '' };
    syncDataManagerAiUi();
  });

  document.getElementById('btn-dm-ai-add-ammo-now')?.addEventListener('click', () => {
    const count = commitStagedAiAmmo();
    if (count > 0) {
      syncTargetControls();
      persistAndRefresh();
      refreshDataManager();
      refreshBallisticsView();
      dmAiStatus = { msg: `Added ${count} matching ammunition load${count === 1 ? '' : 's'} to Ammunition.`, kind: 'ok' };
      syncDataManagerAiUi();
    }
  });

  document.getElementById('dm-ai-query')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('btn-dm-ai-fill')?.click();
    }
  });

  document.getElementById('btn-dm-ai-fill')?.addEventListener('click', async () => {
    if (dmAiBusy) return;
    const cfg = loadAiConfig();
    if (!cfg.apiKey) {
      toggleAiSettingsDrawer(true);
      document.getElementById('dm-ai-key-input')?.focus();
      dmAiStatus = { msg: 'Enter your Gemini API key and click Save Settings first.', kind: 'err' };
      syncDataManagerAiUi();
      return;
    }
    const query = document.getElementById('dm-ai-query')?.value.trim() || '';
    if (!query) {
      dmAiStatus = { msg: 'Enter an item description first.', kind: 'err' };
      syncDataManagerAiUi();
      return;
    }

    const includeAmmo = Boolean(document.getElementById('dm-ai-include-ammo')?.checked);
    const ammoCount = parseInt(document.getElementById('dm-ai-ammo-count')?.value, 10) || 3;

    // Always force "+ New Entry" mode so AI autofill never overwrites existing items
    dmSelectedId = null;
    dmStagedAmmo = [];
    dmAiBusy = true;
    dmAiStatus = { msg: 'Querying Gemini...', kind: '' };
    refreshDataManager();

    try {
      const res = await queryGeminiForTab({
        apiKey: cfg.apiKey,
        model: cfg.model,
        tab: dmActiveTab,
        query,
        includeAmmo,
        ammoCount,
        db
      });
      const formEl = document.getElementById('modal-entry-form');
      applyDataManagerFormValues(formEl, dmActiveTab, res.entry);
      dmStagedAmmo = res.matchingAmmo || [];
      const ammoNote = dmStagedAmmo.length > 0 ? ` (${dmStagedAmmo.length} matching ammo loads staged)` : '';
      dmAiStatus = {
        msg: (res.notes || 'Filled new entry form. Review fields and click Save Entry.') + ammoNote,
        kind: 'ok'
      };
    } catch (err) {
      dmAiStatus = { msg: err?.message || 'Gemini request failed.', kind: 'err' };
    } finally {
      dmAiBusy = false;
      syncDataManagerAiUi();
    }
  });

  document.getElementById('btn-close-action').addEventListener('click', () => {
    document.getElementById('action-modal').classList.add('hidden');
  });

  document.getElementById('btn-close-medical')?.addEventListener('click', () => {
    medModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
  });

  document.getElementById('btn-close-inventory')?.addEventListener('click', () => {
    invModalCharId = null;
    document.getElementById('inventory-modal')?.classList.add('hidden');
  });

  document.getElementById('inv-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const char = db.combatants.find((c) => c.id === invModalCharId);
    if (!char) return;
    const nameEl = document.getElementById('inv-item-name');
    const qtyEl = document.getElementById('inv-item-qty');
    const wtEl = document.getElementById('inv-item-weight');
    const name = nameEl?.value.trim();
    const qty = parseFloat(qtyEl?.value);
    const weightKg = parseFloat(wtEl?.value);
    if (!name || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(weightKg) || weightKg < 0) return;
    char.inventory = normalizeInventoryList(char.inventory);
    char.inventory.push({
      id: 'inv_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name,
      qty: Math.round(qty * 100) / 100,
      weightKg: Math.round(weightKg * 1000) / 1000
    });
    if (nameEl) {
      nameEl.value = '';
      nameEl.focus();
    }
    if (qtyEl) qtyEl.value = '1';
    persistAndRefresh();
  });

  document.getElementById('btn-med-reset-heal')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === medModalCharId);
    if (!char) return;
    resetCombatantMedical(char);
    selectedMedWoundId = null;
    persistAndRefresh();
    drawMap();
  });

  const refreshAfterFatigueEdit = () => {
    persistAndRefresh();
    refreshMedicalModalView();
    drawMap();
    if (db.simMode === 'melee' || db.simMode === 'full') {
      refreshBallisticsView();
    }
  };
  document.querySelectorAll('[data-fatigue-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const char = db.combatants.find((c) => c.id === medModalCharId);
      if (!char) return;
      applyCombatantFatiguePreset(char, btn.dataset.fatiguePreset);
      refreshAfterFatigueEdit();
    });
  });
  document.getElementById('btn-med-adr-surge')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === medModalCharId);
    if (!char) return;
    triggerCombatantAdrenaline(char, 40, 100);
    refreshAfterFatigueEdit();
  });
  [
    ['med-fat-aero-input', 'aerobicFatiguePct'],
    ['med-fat-ana-input', 'anaerobicReservePct'],
    ['med-fat-adr-input', 'adrenalinePct']
  ].forEach(([elId, field]) => {
    document.getElementById(elId)?.addEventListener('input', (e) => {
      const char = db.combatants.find((c) => c.id === medModalCharId);
      const val = parseFloat(e.target.value);
      if (!char || !Number.isFinite(val)) return;
      setCombatantFatigueValues(char, { [field]: Math.min(100, Math.max(0, val)), intensityTag: 'GM Override' });
      refreshAfterFatigueEdit();
    });
  });

  document.getElementById('btn-med-roll-survival')?.addEventListener('click', () => {
    const char = db.combatants.find((c) => c.id === medModalCharId);
    if (!char) return;
    const tier = document.getElementById('med-survival-tier')?.value || 'currentPct';
    const d100El = document.getElementById('med-survival-d100');
    const raw = parseFloat(d100El?.value);
    const customRoll = Number.isFinite(raw) && raw >= 1 && raw <= 100 ? raw : null;
    resolveSurvivalRoll(char, tier, customRoll);
    if (d100El) d100El.value = '';
    persistAndRefresh();
    drawMap();
  });

  document.getElementById('btn-apply-victim-wound')?.addEventListener('click', () => {
    const eng = lastMapEngagement;
    const activeId = inspectedVictimId || eng?.activeVictimId || db.targetId;
    const vSum = (eng?.victimSummaries || []).find((v) => v.combatantId === activeId) || null;
    const targetChar = db.combatants.find((c) => c.id === (vSum?.combatantId || activeId));
    if (!targetChar) return;
    const term = !vSum ? (eng?.primaryTerminalResults?.[selectedBurstShotIdx] || eng?.primaryTerminalResults?.[0] || eng?.terminal || null) : null;
    const spec = buildCombinedWoundSpec({ victimSummary: vSum, terminal: term, hitZone: term?.hitZone });
    if (!spec) return;

    const rollEl = document.getElementById('term-incap-roll');
    const rawVal = parseFloat(rollEl?.value);
    const customRoll = Number.isFinite(rawVal) && rawVal >= 1 && rawVal <= 100 ? rawVal : null;
    const applied = applyWoundSpecToCombatant(targetChar, spec, customRoll, Math.random, db.clock);
    if (applied && (!spec.stoppedBy || (spec.incapPct || 0) >= 8 || (spec.totalBleedMlSec || 0) > 0)) {
      targetChar.meleePrep = null;
    }
    if (rollEl && applied?.rollResult) rollEl.value = '';

    const resEl = document.getElementById('term-apply-result');
    if (resEl && applied?.rollResult) {
      const rr = applied.rollResult;
      const cmp = rr.roll <= spec.incapPct ? '<= ' + spec.incapPct + '%' : '> ' + spec.incapPct + '%';
      const ampParts = (rr.amputationRolls || []).map((ar) =>
        ar.limbLabel + ' ' + (ar.severed ? 'AMPUTATED' : 'Intact') + ' (d100=' + ar.roll + ' vs <= ' + ar.riskPct + '%)'
      );
      resEl.textContent = 'Rolled d100=' + rr.roll + ' (' + cmp + ') → ' + rr.label + (ampParts.length > 0 ? ' • ' + ampParts.join('; ') : '');
    }
    persistAndRefresh();
    drawMap();
  });

  document.getElementById('btn-apply-all-wounds')?.addEventListener('click', () => {
    const victims = lastMapEngagement?.victimSummaries || [];
    let count = 0;
    victims.forEach((vSum) => {
      const char = db.combatants.find((c) => c.id === vSum.combatantId);
      if (!char) return;
      const spec = buildCombinedWoundSpec({ victimSummary: vSum });
      if (!spec) return;
      const applied = applyWoundSpecToCombatant(char, spec, null, Math.random, db.clock);
      if (applied && (!spec.stoppedBy || (spec.incapPct || 0) >= 8 || (spec.totalBleedMlSec || 0) > 0)) {
        char.meleePrep = null;
      }
      count++;
    });
    const resEl = document.getElementById('term-apply-result');
    if (resEl && count > 0) {
      resEl.textContent = 'Applied wounds & d100 rolls to ' + count + ' casualty(ies)';
    }
    persistAndRefresh();
    drawMap();
  });

  ['action-track-select', 'action-label', 'action-duration', 'action-domain', 'action-decision-context', 'move-kind-select', 'move-pace-select', 'move-target-x', 'move-target-y']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => syncActionModalFields());
    });

  document.getElementById('action-preset').addEventListener('change', (e) => {
    if (!e.target.value) return;
    const parts = e.target.value.split('|');
    const lblEl = document.getElementById('action-label');
    if (lblEl) {
      lblEl.value = parts.at(0);
      lblEl.setCustomValidity('');
    }
    document.getElementById('action-duration').value = parts.at(1);
    const formEl = document.getElementById('action-form');
    if (formEl) formEl.dataset.prepType = parts.at(2) || '';
    const domSel = document.getElementById('action-domain');
    const charId = document.getElementById('action-combatant-id').value;
    const char = db.combatants.find((c) => c.id === charId);
    if (parts.at(0).toLowerCase().startsWith('reload') && char) {
      const baseDur = parseFloat(parts.at(1));
      const caps = computeEffectiveCapabilities(char, db);
      if (Number.isFinite(baseDur) && caps.reloadTimeMult > 1.01) {
        document.getElementById('action-duration').value = (baseDur * caps.reloadTimeMult).toFixed(1);
      }
    }
    if (parts.at(0).toLowerCase().includes('firing solution') && char) {
      const target = db.combatants.find((c) => c.id === db.targetId) || null;
      const weapon = char.weaponId ? (db.weapons || []).find((w) => w.id === char.weaponId) : null;
      const { geometry, environment } = getWorkbenchGeometryAndEnv();
      const effShooter = buildEffectiveCombatant(char, db);
      const calcDur = computeCalcSolutionDurationSec({ shooter: effShooter, weapon, geometry, environment });
      document.getElementById('action-duration').value = calcDur.toFixed(1);
    }
    if (domSel) {
      domSel.value = resolveCharActionDomain(char, { label: parts.at(0), meleePrepType: parts.at(2) || null });
    }
    syncActionModalFields();
  });

  document.getElementById('action-label')?.addEventListener('input', (e) => {
    e.currentTarget.setCustomValidity('');
  });

  document.getElementById('action-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const charId = document.getElementById('action-combatant-id').value;
    const track = document.getElementById('action-track-select')?.value || 'action';
    const ctxKey = document.getElementById('action-decision-context')?.value || getDefaultDecisionContext();
    const char = db.combatants.find((c) => c.id === charId);
    if (!char) return;

    if (track === 'move') {
      const kind = document.getElementById('move-kind-select')?.value || 'waypoint';
      if (!Array.isArray(char.moveQueue)) char.moveQueue = [];
      if (kind === 'waypoint') {
        const tx = parseFloat(document.getElementById('move-target-x')?.value);
        const ty = parseFloat(document.getElementById('move-target-y')?.value);
        const pace = document.getElementById('move-pace-select')?.value || 'tactical';
        const autoFace = Boolean(document.getElementById('move-auto-face-chk')?.checked);
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
        queueMoveWaypointForCombatant(charId, tx, ty, { pace, autoFace, decisionContext: ctxKey });
      } else if (kind === 'posture') {
        const prevSnap = getCombatantOrderSnapshot(char);
        const caps = computeEffectiveCapabilities(char, db);
        const usable = Array.isArray(caps.usablePostures) ? caps.usablePostures : ['Prone'];
        const rawPosture = document.getElementById('move-posture-target')?.value || 'Crouched';
        const targetPosture = usable.includes(rawPosture) ? rawPosture : (usable[0] || 'Prone');
        const dur = parseFloat(document.getElementById('move-posture-duration')?.value);
        char.moveQueue.push({
          id: 'mov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          type: 'posture',
          label: 'Posture → ' + targetPosture,
          targetPosture,
          duration: Number.isFinite(dur) && dur > 0 ? dur : 0.9,
          elapsed: 0
        });
        applyDecisionForQueuedOrder(char, prevSnap, ctxKey);
        persistAndRefresh();
      } else {
        const prevSnap = getCombatantOrderSnapshot(char);
        const deg = parseFloat(document.getElementById('move-turn-facing')?.value);
        const dur = parseFloat(document.getElementById('move-turn-duration')?.value);
        const normDeg = Number.isFinite(deg) ? ((Math.round(deg) % 360) + 360) % 360 : 0;
        char.moveQueue.push({
          id: 'mov_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          type: 'turn',
          label: 'Turn → ' + normDeg + '°',
          targetFacingDeg: normDeg,
          duration: Number.isFinite(dur) && dur > 0 ? dur : 0.4,
          elapsed: 0
        });
        applyDecisionForQueuedOrder(char, prevSnap, ctxKey);
        persistAndRefresh();
      }
      document.getElementById('action-modal').classList.add('hidden');
      refreshBallisticsView();
      return;
    }

    const labelEl = document.getElementById('action-label');
    const label = labelEl.value.trim();
    const duration = parseFloat(document.getElementById('action-duration').value);
    const domainVal = document.getElementById('action-domain')?.value || 'auto';
    const formEl = e.currentTarget;
    const prepType = formEl.dataset.prepType && MELEE_PREP_PRESETS[formEl.dataset.prepType] && label.toLowerCase().includes('melee prep')
      ? formEl.dataset.prepType
      : null;
    if (!label) {
      labelEl.setCustomValidity('Enter an action name or select a Preset above.');
      labelEl.reportValidity();
      labelEl.focus();
      return;
    }
    if (Number.isFinite(duration) && duration > 0) {
      const prevSnap = getCombatantOrderSnapshot(char);
      const item = {
        id: 'act_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        label: label,
        duration: duration,
        elapsed: 0.0
      };
      if (domainVal && domainVal !== 'auto') {
        item.domain = domainVal;
      } else if (prepType) {
        item.domain = 'melee';
      } else {
        item.domain = resolveCharActionDomain(char, item);
      }
      if (prepType) {
        item.meleePrepType = prepType;
        item.meleePrepTargetId = prepType === 'tame' ? null : (char.id === db.targetId ? db.shooterId : db.targetId);
      }
      char.actionQueue.push(item);
      applyDecisionForQueuedOrder(char, prevSnap, ctxKey);
      formEl.dataset.prepType = '';
      document.getElementById('action-modal').classList.add('hidden');
      persistAndRefresh();
      refreshBallisticsView();
    }
  });

  const countSelectedItems = (selMap) =>
    Object.values(selMap).reduce((sum, s) => sum + (s instanceof Set ? s.size : 0), 0);

  const updateExportSummary = () => {
    const cnt = countSelectedItems(exportSelectionIds);
    const incScene = Boolean(document.getElementById('export-include-scene')?.checked);
    const sumEl = document.getElementById('export-selection-summary');
    const okBtn = document.getElementById('btn-export-confirm');
    if (sumEl) sumEl.textContent = cnt + ' items selected' + (incScene ? ' + Active Scene' : '');
    if (okBtn) okBtn.disabled = cnt === 0 && !incScene;
  };

  const openExportModal = () => {
    exportSelectionIds = {};
    TRANSFER_CATEGORIES.forEach(({ key }) => {
      exportSelectionIds[key] = new Set((db[key] || []).map((item) => item.id));
    });
    const listEl = document.getElementById('export-category-list');
    exportCatController = renderTransferCategoryList({
      listEl,
      categoriesMeta: TRANSFER_CATEGORIES,
      itemsByCategory: db,
      selectedIdsByCategory: exportSelectionIds,
      onChange: updateExportSummary
    });
    const sceneChk = document.getElementById('export-include-scene');
    if (sceneChk) sceneChk.checked = true;
    updateExportSummary();
    document.getElementById('export-modal')?.classList.remove('hidden');
  };

  document.getElementById('btn-export-json')?.addEventListener('click', openExportModal);
  document.getElementById('btn-close-export')?.addEventListener('click', () => {
    document.getElementById('export-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-cancel-export')?.addEventListener('click', () => {
    document.getElementById('export-modal')?.classList.add('hidden');
  });
  document.getElementById('export-include-scene')?.addEventListener('change', updateExportSummary);
  document.getElementById('btn-export-select-all')?.addEventListener('click', () => {
    exportCatController?.setAll(true);
    const sc = document.getElementById('export-include-scene');
    if (sc) sc.checked = true;
    updateExportSummary();
  });
  document.getElementById('btn-export-select-none')?.addEventListener('click', () => {
    exportCatController?.setAll(false);
    const sc = document.getElementById('export-include-scene');
    if (sc) sc.checked = false;
    updateExportSummary();
  });
  document.getElementById('btn-export-confirm')?.addEventListener('click', () => {
    const prefix = document.getElementById('export-filename-prefix')?.value || 'ballistica-ttrpg';
    const includeScene = Boolean(document.getElementById('export-include-scene')?.checked);
    exportFilteredDatabaseToJson(
      db,
      { selectedIdsByCategory: exportSelectionIds, includeScene },
      prefix
    );
    document.getElementById('export-modal')?.classList.add('hidden');
  });

  const updateImportSummary = () => {
    const cnt = countSelectedItems(importSelectionIds);
    const incScene = Boolean(document.getElementById('import-include-scene')?.checked);
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
    const mergeOpts = document.getElementById('import-merge-opts');
    if (mergeOpts) mergeOpts.classList.toggle('hidden', mode !== 'merge');
    const sumEl = document.getElementById('import-selection-summary');
    const okBtn = document.getElementById('btn-import-confirm');
    if (sumEl) sumEl.textContent = (mode === 'replace' ? 'Replace DB: ' : 'Merge: ') + cnt + ' items' + (incScene ? ' + Scene' : '');
    if (okBtn) okBtn.disabled = cnt === 0 && !incScene;
  };

  const openImportModal = (fileName, inspected) => {
    pendingImportInspected = inspected;
    importSelectionIds = {};
    const summaryParts = [];
    TRANSFER_CATEGORIES.forEach(({ key, label }) => {
      const list = inspected.categories[key] || [];
      if (list.length > 0) {
        importSelectionIds[key] = new Set(list.map((it) => it.id));
        summaryParts.push(list.length + ' ' + label);
      }
    });
    if (inspected.hasScene) summaryParts.push('Active Scene');

    const fnEl = document.getElementById('import-file-name');
    const metaEl = document.getElementById('import-file-summary');
    if (fnEl) fnEl.textContent = fileName || 'Imported JSON';
    if (metaEl) metaEl.textContent = 'Schema v' + inspected.schemaVersion + ' • Contains: ' + (summaryParts.join(', ') || 'Empty');

    const mergeRadio = document.querySelector('input[name="importMode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
    const polSel = document.getElementById('import-conflict-policy');
    if (polSel) polSel.value = 'overwrite';

    const sceneWrap = document.getElementById('import-scene-wrap');
    const sceneChk = document.getElementById('import-include-scene');
    if (sceneWrap) sceneWrap.classList.toggle('hidden', !inspected.hasScene);
    if (sceneChk) sceneChk.checked = Boolean(inspected.hasScene && countSelectedItems(importSelectionIds) === 0);

    importCatController = renderTransferCategoryList({
      listEl: document.getElementById('import-category-list'),
      categoriesMeta: TRANSFER_CATEGORIES,
      itemsByCategory: inspected.categories,
      selectedIdsByCategory: importSelectionIds,
      onChange: updateImportSummary
    });
    updateImportSummary();
    document.getElementById('import-modal')?.classList.remove('hidden');
  };

  document.getElementById('btn-import-json')?.addEventListener('click', () => {
    document.getElementById('file-import-input').click();
  });
  document.getElementById('btn-import-choose-other')?.addEventListener('click', () => {
    document.getElementById('file-import-input').click();
  });
  document.getElementById('btn-close-import')?.addEventListener('click', () => {
    document.getElementById('import-modal')?.classList.add('hidden');
  });
  document.getElementById('btn-cancel-import')?.addEventListener('click', () => {
    document.getElementById('import-modal')?.classList.add('hidden');
  });
  document.querySelectorAll('input[name="importMode"]').forEach((r) => {
    r.addEventListener('change', () => {
      const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
      const sceneChk = document.getElementById('import-include-scene');
      if (sceneChk && pendingImportInspected?.hasScene) {
        sceneChk.checked = mode === 'replace';
      }
      updateImportSummary();
    });
  });
  document.getElementById('import-include-scene')?.addEventListener('change', updateImportSummary);
  document.getElementById('btn-import-select-all')?.addEventListener('click', () => {
    importCatController?.setAll(true);
    const sc = document.getElementById('import-include-scene');
    if (sc && pendingImportInspected?.hasScene) sc.checked = true;
    updateImportSummary();
  });
  document.getElementById('btn-import-select-none')?.addEventListener('click', () => {
    importCatController?.setAll(false);
    const sc = document.getElementById('import-include-scene');
    if (sc) sc.checked = false;
    updateImportSummary();
  });
  document.getElementById('btn-import-confirm')?.addEventListener('click', () => {
    if (!pendingImportInspected) return;
    const mode = document.querySelector('input[name="importMode"]:checked')?.value || 'merge';
    const conflictPolicy = document.getElementById('import-conflict-policy')?.value || 'overwrite';
    const includeScene = Boolean(document.getElementById('import-include-scene')?.checked);
    db = mergeImportedDatabase(db, pendingImportInspected, {
      mode,
      conflictPolicy,
      includeScene,
      selectedIdsByCategory: importSelectionIds
    });
    pendingImportInspected = null;
    clearSimState();
    medModalCharId = null;
    invModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
    document.getElementById('inventory-modal')?.classList.add('hidden');
    document.getElementById('import-modal')?.classList.add('hidden');
    dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    syncEnvStateToDom();
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  });

  document.getElementById('btn-reset-defaults').addEventListener('click', () => {
    if (!confirm('Reset all combatants, gear, encounter clock, and simulator inputs to default values?')) {
      return;
    }
    db = resetDatabase();
    clearSimState();
    medModalCharId = null;
    invModalCharId = null;
    document.getElementById('medical-modal')?.classList.add('hidden');
    document.getElementById('inventory-modal')?.classList.add('hidden');
    dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    resetSimulatorInputs();
    syncEnvStateToDom();
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('file-import-input').addEventListener('change', async (e) => {
    const file = e.target.files.item(0);
    if (!file) return;
    try {
      const inspected = await parseJsonImportFile(file);
      openImportModal(file.name, inspected);
    } catch (err) {
      alert('Import failed: ' + err.message);
    }
    e.target.value = '';
  });
}

async function init() {
  await loadPartials([
    { url: 'partials/map.html', mountId: 'mount-map' },
    { url: 'partials/tracker.html', mountId: 'mount-tracker' },
    { url: 'partials/ballistics.html', mountId: 'mount-ballistics' },
    { url: 'partials/timeline.html', mountId: 'mount-timeline' },
    { url: 'partials/modals.html', mountId: 'mount-modals' }
  ]);

  bindEvents();
  syncEnvStateToDom();
  syncTargetControls();
  persistAndRefresh();
  await refreshBallisticsView();
}

init();
