import { saveDatabase } from '../data.js';
import {
  simulateBurstBallistics,
  computeBurstShotCount
} from '../ballistics.js';
import { isArcheryWeapon } from '../archery.js';
import { COVER_MATERIALS } from '../terminal.js';
import { applyBallisticDamageToObstacle } from '../cover-damage.js';
import { computeMeleeProbabilities } from '../melee.js';
import { BURN_PRESETS } from '../burns.js';
import {
  getSpeciesSpec,
  canCombatantShoot,
  isTwoHandedWeapon
} from '../species.js';
import { evaluateSightlineVisibility } from '../visibility.js';
import {
  triggerCombatantAdrenaline,
  applyCombatantExertion,
  computeEffectiveCapabilities,
  buildEffectiveCombatant,
  startActiveBurnOnCombatant,
  stopActiveBurnOnCombatant
} from '../medical.js';
import { getCombatantMotionState } from '../movement.js';
import { getGameSettings } from '../settings.js';
import { evaluateBallisticSuppression, spendCombatantLuck } from '../stress.js';
import {
  renderSimulationResults,
  renderDirectShotResults,
  renderExplosiveDetonationResults,
  renderMeleeStrikeResults,
  bindTargetInteraction,
  syncAimControls,
  syncMeleeControls,
  populateTerminalOverrideOptions,
  populateVisionOpticSelect,
  renderMarksmanshipPanel
} from '../ui.js';
import {
  computeCalcSolutionDurationSec,
  computeFiringSolution
} from '../marksmanship.js';
import {
  appHooks,
  appState,
  consumeStagedAndAdvance,
  db,
  drawMap,
  getCombatantMagAmmo,
  getCombatantOverrides,
  persistAndRefresh,
  syncDockVisibility,
  syncMapGeometryToSimulator
} from './state.js';

export function populateEnvironmentDropdown() {
  const gs = getGameSettings();
  const showScifi = Boolean(gs?.enabledFeatures?.scifiRules);
  ['env-preset-select', 'atm-preset-select'].forEach((id) => {
    const select = document.getElementById(id);
    if (!select) return;
    const currentVal = select.value;
    select.replaceChildren(new Option('Environment Presets...', ''));
    db.environments.forEach((e) => {
      if (e.scifiOnly && !showScifi && (db.environment?.gravityG ?? 1.0) >= 0.99 && (db.environment?.pressureHpa ?? 1013) >= 100) return;
      select.add(new Option(e.name, e.id));
    });
    select.value = currentVal;
  });
}

export function populateDirectAmmoDropdown() {
  const select = document.getElementById('direct-ammo-preset');
  if (!select) return;
  select.replaceChildren(new Option('Custom Bullet Specs', ''));
  db.ammo.forEach((a) => select.add(new Option(a.name, a.id)));
  select.value = db.directShot && db.directShot.ammoId ? db.directShot.ammoId : '';
}

export function populateDirectMeleeDropdown() {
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

export function populateDirectBurnDropdown() {
  const select = document.getElementById('direct-burn-preset');
  if (!select) return;
  select.replaceChildren(new Option('Custom Thermal Specs', ''));
  Object.entries(BURN_PRESETS).forEach(([key, preset]) => {
    select.add(new Option(preset.label, key));
  });
  select.value = db.directShot?.burnPresetId || '';
}

export function syncEnvStateToDom() {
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
    setIf(`${prefix}-gravity`, env.gravityG ?? 1.0);
    setIf(`${prefix}-visibility`, env.visibilityM ?? 5000);
    setIf(`${prefix}-ambient-light`, env.ambientLight || 'daylight');
  });
  setIf('melee-vis-input', Math.round(env.visibilityM ?? 5000));
  setIf('melee-ambient-light', env.ambientLight || 'daylight');
}

export function syncEnvDomToState(sourceVisId = 'sim-visibility', sourceLightId = 'sim-ambient-light', prefix = 'sim') {
  if (!db.environment) db.environment = {};
  const readNum = (id, fallback) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fallback;
  };
  db.environment.tempC = readNum(`${prefix}-temp`, db.environment.tempC ?? 18);
  db.environment.pressureHpa = Math.min(1200, Math.max(0, readNum(`${prefix}-pressure`, db.environment.pressureHpa ?? 1013)));
  db.environment.humidityPct = readNum(`${prefix}-humidity`, db.environment.humidityPct ?? 55);
  db.environment.windSpeedMs = Math.max(0, readNum(`${prefix}-wind-speed`, db.environment.windSpeedMs ?? 4.2));
  db.environment.windDirDeg = ((readNum(`${prefix}-wind-dir`, db.environment.windDirDeg ?? 270) % 360) + 360) % 360;
  db.environment.latitudeDeg = readNum(`${prefix}-latitude`, db.environment.latitudeDeg ?? 32);
  db.environment.gravityG = Math.min(5.0, Math.max(0.05, readNum(`${prefix}-gravity`, db.environment.gravityG ?? 1.0)));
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

export function applyEnvironmentPreset(envId) {
  const env = db.environments.find((e) => e.id === envId);
  if (!env) return;
  db.environment = {
    tempC: env.tempC,
    pressureHpa: Number.isFinite(Number(env.pressureHpa)) ? env.pressureHpa : 1013,
    humidityPct: env.humidityPct,
    windSpeedMs: env.windSpeedMs,
    windDirDeg: env.windDirDeg,
    latitudeDeg: env.latitudeDeg,
    gravityG: Number.isFinite(Number(env.gravityG)) ? env.gravityG : 1.0,
    visibilityM: Number.isFinite(env.visibilityM) ? env.visibilityM : 5000,
    ambientLight: env.ambientLight || 'daylight'
  };
  syncEnvStateToDom();
  appState.lastSimResult = null;
  saveDatabase(db);
  refreshBallisticsView();
}


let refreshQueue = Promise.resolve();
let refreshSeq = 0;

export function refreshBallisticsView() {
  const mySeq = ++refreshSeq;
  refreshQueue = refreshQueue
    .catch(() => {})
    .then(() => {
      if (mySeq !== refreshSeq) return;
      return runRefreshBallisticsView();
    });
  return refreshQueue;
}

export async function runRefreshBallisticsView() {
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
    mapObjects: db.map?.objects || [],
    smokeClouds: db.map?.smokeClouds || [],
    terrainFeatures: db.map?.terrainFeatures || [],
    combatants: db.combatants,
    overridesByCombatant: db.terminalOverridesByCombatant,
    flyingBullets: db.map?.activeBullets || [],
    inspectedCombatantId: appState.inspectedVictimId,
    onInspectVictim(cid) {
      appState.inspectedVictimId = cid || null;
      refreshBallisticsView();
    }
  };
  if (db.simMode === 'direct') {
    appState.lastMapEngagement = await renderDirectShotResults(db.directShot, target, db.targetAspect, db.showAnatomy, primaryOverrides, mapContext);
  } else if (db.simMode === 'melee') {
    const mMatch = appHooks.getMeleeMatchup(db.shooterId, db.targetId);
    const activeOutcome = appState.lastMeleeOutcome && appState.lastMeleeOutcome.defenderId === mMatch.defender?.id ? appState.lastMeleeOutcome : null;
    appState.lastMapEngagement = await renderMeleeStrikeResults({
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
    appState.lastMapEngagement = await renderExplosiveDetonationResults({
      activeExplosives: db.map?.activeExplosives || [],
      explosives: db.explosives || [],
      selectedDetonationId: appState.selectedDetonationId,
      targetCombatant: target,
      targetAspect: db.targetAspect,
      environment,
      showAnatomy: db.showAnatomy,
      selectedShotIdx: appState.selectedBurstShotIdx,
      onSelectShot(idx) {
        appState.selectedBurstShotIdx = idx;
        refreshBallisticsView();
      },
      mapContext
    });
  } else {
    const ammo = shooter?.ammoId ? (db.ammo.find((a) => a.id === shooter.ammoId) || null) : null;
    appState.lastMapEngagement = await renderSimulationResults(
      appState.lastSimResult,
      db.sightMode,
      target,
      db.targetAspect,
      db.aimPoint,
      ammo,
      db.showAnatomy,
      primaryOverrides,
      appState.selectedBurstShotIdx,
      (idx) => {
        appState.selectedBurstShotIdx = idx;
        refreshBallisticsView();
      },
      mapContext
    );
  }
  let activeInspect = appState.inspectedVictimId
    ? (appState.lastMapEngagement?.victimSummaries || []).find((v) => v.combatantId === appState.inspectedVictimId)
    : null;
  if (!activeInspect && db.simMode === 'explosive' && appState.lastMapEngagement?.activeVictimId) {
    appState.inspectedVictimId = appState.lastMapEngagement.activeVictimId;
    activeInspect = (appState.lastMapEngagement.victimSummaries || []).find((v) => v.combatantId === appState.inspectedVictimId) || null;
  }
  const ovTarget = activeInspect ? activeInspect.combatant : target;
  const isSecondary = Boolean(activeInspect && (!activeInspect.isPrimaryTarget || (db.simMode === 'explosive' && activeInspect.combatantId !== db.targetId)));
  if (!activeInspect && appState.inspectedVictimId) appState.inspectedVictimId = null;
  populateTerminalOverrideOptions(ovTarget, getCombatantOverrides(ovTarget?.id), isSecondary);
  syncMarksmanshipControls();
  drawMap();
  if (db.uiPanels?.melee && appHooks.refreshMeleePanelView) appHooks.refreshMeleePanelView();
  saveDatabase(db);
}

export function getWorkbenchGeometryAndEnv() {
  const geometry = {
    rangeM: parseFloat(document.getElementById('sim-range')?.value) || 100,
    elevationDeg: parseFloat(document.getElementById('sim-elevation')?.value) || 0,
    azimuthDeg: parseFloat(document.getElementById('sim-azimuth')?.value) || 0,
    latitudeDeg: parseFloat(document.getElementById('sim-latitude')?.value) || 0
  };
  const rawP = parseFloat(document.getElementById('sim-pressure')?.value);
  const rawT = parseFloat(document.getElementById('sim-temp')?.value);
  const rawH = parseFloat(document.getElementById('sim-humidity')?.value);
  const rawW = parseFloat(document.getElementById('sim-wind-speed')?.value);
  const rawWD = parseFloat(document.getElementById('sim-wind-dir')?.value);
  const rawG = parseFloat(document.getElementById('sim-gravity')?.value);
  const rawV = parseFloat(document.getElementById('sim-visibility')?.value);
  const environment = Object.assign({
    tempC: Number.isFinite(rawT) ? rawT : 18,
    pressureHpa: Number.isFinite(rawP) ? rawP : 1013,
    humidityPct: Number.isFinite(rawH) ? rawH : 55,
    windSpeedMs: Number.isFinite(rawW) ? rawW : 0,
    windDirDeg: Number.isFinite(rawWD) ? rawWD : 0,
    gravityG: Number.isFinite(rawG) ? rawG : 1.0,
    visibilityM: Number.isFinite(rawV) ? rawV : 5000,
    ambientLight: document.getElementById('sim-ambient-light')?.value || 'daylight'
  }, db.environment || {});
  return { geometry, environment };
}

export function syncMarksmanshipControls() {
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
        mapObjects: db.map?.objects || [],
        useMapEndpoints: Boolean(db.map?.syncGeometry)
      })
    : null;
  const effort = document.getElementById('mk-calc-effort')?.value || 'deliberate';
  renderMarksmanshipPanel(db, { shooter, target, geometry, environment, visibility, effort });
}

export function computeAndStoreFiringSolution(char, opts = {}) {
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
  appState.lastSimResult = null;
  syncMarksmanshipControls();
  return sol;
}

export function syncStoredAimControls(shooter = null) {
  const actShooter = shooter || db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  const storedAimEl = document.getElementById('wb-aim-stored-badge');
  const simAimEl = document.getElementById('sim-aim-time');
  const storedAimSec = Math.max(0, Number(actShooter?.aimState?.accumulatedSec) || 0);
  const nextAimKey = actShooter
    ? `${actShooter.id}|${storedAimSec.toFixed(2)}|${actShooter.aimState?.lastUpdatedClockSec || 0}`
    : 'none|0|0';
  if (storedAimEl) {
    if (storedAimSec > 0) {
      storedAimEl.textContent = `Stored ${storedAimSec.toFixed(2)}s ×`;
      storedAimEl.classList.remove('hidden');
    } else {
      storedAimEl.textContent = '';
      storedAimEl.classList.add('hidden');
    }
  }
  if (simAimEl && document.activeElement !== simAimEl && appState.lastSyncedAimKey !== nextAimKey) {
    if (storedAimSec > 0) {
      simAimEl.value = String(Math.round(storedAimSec * 100) / 100);
    } else if (appState.lastSyncedAimKey && !appState.lastSyncedAimKey.includes('|0.00|')) {
      simAimEl.value = '1.2';
    }
    appState.lastSyncedAimKey = nextAimKey;
  }
}

export function syncFireModeControls() {
  const fireModeEl = document.getElementById('sim-fire-mode');
  const shotsEl = document.getElementById('sim-burst-shots');
  const lblEl = document.getElementById('lbl-burst-shots');
  const simBtn = document.getElementById('btn-simulate');
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  syncStoredAimControls(shooter);
  if (!fireModeEl || !shotsEl || !simBtn) return;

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
  const queueShotBtn = document.getElementById('btn-queue-shot');
  if (queueShotBtn) {
    queueShotBtn.disabled = !canCombatantShoot(shooter) || !weapon || !ammo || isLauncher;
  }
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
  const shooterChar = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0) || null;
  const luckWrap = document.getElementById('wb-luck-boost-wrap');
  const luckLbl = document.getElementById('wb-luck-boost-lbl');
  const luckPts = shooterChar ? Math.max(0, Math.round(Number(shooterChar.luckPoints) || 0)) : 0;
  if (luckWrap) {
    luckWrap.classList.toggle('hidden', luckPts <= 0);
    if (luckLbl) luckLbl.textContent = `Spend 1 Luck (-25 d100 • ${luckPts}★)`;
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
      shotsEl.value = appState.customBurstShots;
    }
    const reqCount = Math.min(30, Math.max(1, parseInt(shotsEl.value, 10) || appState.customBurstShots));
    const count = Math.min(magRem, reqCount);
    if (lblEl) lblEl.textContent = 'Shot Count (' + rpm + ' RPM)';
    simBtn.textContent = pellets > 1
      ? 'Simulate ' + count + '-Shell Burst (' + (count * pellets) + ' pellets)'
      : 'Simulate ' + count + '-Round Burst';
  }
}

export function syncDirectControls(directShot) {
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


export function syncTargetControls() {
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

  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  const shooterOpticEl = document.getElementById('sim-attacker-optic');
  if (shooterOpticEl) {
    populateVisionOpticSelect(shooterOpticEl);
    if (shooter && document.activeElement !== shooterOpticEl) {
      shooterOpticEl.value = shooter.visionOptic || 'none';
    }
  }
  syncStoredAimControls(shooter);

  syncAimControls(db.aimPoint);
  syncFireModeControls();
  syncDirectControls(db.directShot);
  appHooks.syncExplosiveControls();
  if (isMelee) {
    syncMeleeControls(db.meleeStrike, appHooks.getMeleeMatchup(db.shooterId, db.targetId));
  }
}

export function resetSimulatorInputs() {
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
  appState.customBurstShots = 3;
  appState.selectedBurstShotIdx = 0;
  syncFireModeControls();
}

export async function runBallistics() {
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
  const rP = parseFloat(document.getElementById('sim-pressure')?.value);
  const rT = parseFloat(document.getElementById('sim-temp')?.value);
  const rH = parseFloat(document.getElementById('sim-humidity')?.value);
  const rW = parseFloat(document.getElementById('sim-wind-speed')?.value);
  const rWD = parseFloat(document.getElementById('sim-wind-dir')?.value);
  const rG = parseFloat(document.getElementById('sim-gravity')?.value);
  const rV = parseFloat(document.getElementById('sim-visibility')?.value);
  const environment = Object.assign({
    tempC: Number.isFinite(rT) ? rT : 15,
    pressureHpa: Number.isFinite(rP) ? rP : 1013,
    humidityPct: Number.isFinite(rH) ? rH : 0,
    windSpeedMs: Number.isFinite(rW) ? rW : 0,
    windDirDeg: Number.isFinite(rWD) ? rWD : 0,
    gravityG: Number.isFinite(rG) ? rG : 1.0,
    visibilityM: Number.isFinite(rV) ? rV : 5000,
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
  const luckChk = document.getElementById('sim-use-luck');
  const useLuckBoost = Boolean(luckChk && luckChk.checked && (shooter?.luckPoints || 0) > 0);
  const effectiveD100 = useLuckBoost
    ? (Number.isFinite(rawD100) ? Math.max(1, rawD100 - 25) : Math.max(1, Math.floor(Math.random() * 25) + 1))
    : (Number.isFinite(rawD100) ? rawD100 : null);
  if (useLuckBoost && spendCombatantLuck(shooter) && luckChk) {
    luckChk.checked = false;
  }
  const clockVal = document.getElementById('sim-clock-dir').value;
  const parsedClock = parseInt(clockVal, 10);
  const activeSol = shooter?.firingSolution;
  const bipodChk = document.getElementById('wb-bipod-deployed');
  const shot = {
    aimTimeSec: Number.isFinite(rawAimTime) ? Math.max(0, rawAimTime) : 1.2,
    d100Roll: effectiveD100,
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
    ? (Number.isFinite(rawBurstCount) ? Math.min(30, Math.max(1, rawBurstCount)) : appState.customBurstShots)
    : computeBurstShotCount(weapon, fireMode, 1, 0.5);
  const shotCount = Math.min(magRem, reqShotCount);

  appState.selectedBurstShotIdx = 0;
  appState.inspectedVictimId = null;
  const applyResEl = document.getElementById('term-apply-result');
  if (applyResEl) applyResEl.textContent = '';
  const effShooter = buildEffectiveCombatant(shooter, db);
  const motion = {
    shooterMotion: getCombatantMotionState(shooter, db),
    targetMotion: target && target.id !== shooter?.id ? getCombatantMotionState(target, db) : null
  };
  const isBlackPowder = Boolean(ammo?.isBlackPowder || weapon?.isBlackPowder || String(ammo?.propellantClass || '').startsWith('black_powder'));
  if (isBlackPowder && !useLuckBoost) {
    const rh = Number.isFinite(environment?.humidityPct) ? environment.humidityPct : 0;
    const wetFog = (Number.isFinite(environment?.visibilityM) ? environment.visibilityM : 5000) <= 450;
    const misfirePct = rh >= 88 ? 26 : rh >= 74 ? 14 : (wetFog ? 10 : 0);
    if (misfirePct > 0 && Math.random() * 100 < misfirePct) {
      const zoneEl = document.getElementById('res-hit-zone');
      if (zoneEl) {
        zoneEl.textContent = `Damp Black-Powder Misfire (${Math.round(rh)}% RH, ${misfirePct}% risk)`;
        zoneEl.style.color = '#fb923c';
      }
      renderTerminalPanel(null, null);
      syncTermApplyBar({ combatant: null });
      return;
    }
  }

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
  if (shooter.aimState) {
    shooter.aimState = null;
    appState.lastSyncedAimKey = `${shooter.id}|0.00|consumed`;
    const simAimEl = document.getElementById('sim-aim-time');
    if (simAimEl) simAimEl.value = '1.2';
  }
  if (weapon.weaponCategory === 'bow') {
    applyCombatantExertion(shooter, { kind: 'bow_draw', drawWeightLbs: weapon.drawWeightLbs }, db);
  }
  triggerCombatantAdrenaline(shooter, Math.min(28, 10 + shotCount * 2.5), 72);
  if (isBlackPowder && shooter?.pos && db.map) {
    if (!Array.isArray(db.map.smokeClouds)) db.map.smokeClouds = [];
    const azRad = ((geometry?.azimuthDeg ?? shooter.pos.facingDeg ?? 0) * Math.PI) / 180;
    db.map.smokeClouds.push({
      id: 'smk_bp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      label: 'Black-Powder Smoke',
      xM: Math.round((shooter.pos.xM + Math.sin(azRad) * 1.4) * 100) / 100,
      yM: Math.round((shooter.pos.yM + Math.cos(azRad) * 1.4) * 100) / 100,
      zM: 1.4,
      preset: 'light',
      baseRadiusM: 3.2,
      peakDensity: 0.42,
      durationSec: 22,
      ageSec: 0,
      fadeOutSec: 10,
      rampUpSec: 0.8,
      color: '#e2e8f0',
      irBlocking: false,
      toxicAgent: 'none',
      isGmManual: false,
      dissipated: false
    });
  }

  const shots = Array.isArray(simResult?.shots) ? simResult.shots : [];
  if (useLuckBoost && simResult) {
    simResult.luckSpent = true;
  }
  if (target && target.id !== shooter.id && target.medical?.consciousness !== 'dead') {
    const aimX = Number(db.aimPoint?.xCm) || 0;
    const aimY = Number(db.aimPoint?.yCm) || 33;
    const anyCloseOrHit = shots.some((s) => s.hit || Math.hypot((s.impactXCm || 0) - aimX, (s.impactYCm || 0) - aimY) <= 130);
    if (anyCloseOrHit || geometry.rangeM <= 45) {
      triggerCombatantAdrenaline(target, anyCloseOrHit ? 34 : 20, 88);
    }
    const suppRes = evaluateBallisticSuppression({
      target,
      shots,
      aimXCm: aimX,
      aimYCm: aimY,
      muzzleVelMs: simResult?.muzzleVelocityMs || 800,
      speedOfSoundMs: simResult?.speedOfSoundMs || 340.3,
      rangeM: geometry.rangeM,
      inCover: target.posture === 'Crouched' || target.posture === 'Prone',
      ammoMassGrains: ammo?.massGrains || 62,
      pressureHpa: environment.pressureHpa ?? 1013
    });
    if (suppRes && simResult) {
      simResult.suppressionOutcome = Object.assign({ targetName: target.name }, suppRes);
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
    appState.lastSimResult = null;
    if (appState.stagedWorkbenchOrder?.kind === 'shot') consumeStagedAndAdvance('workbench');
    persistAndRefresh();
    return refreshBallisticsView();
  }

  appState.lastSimResult = simResult;
  if (appState.stagedWorkbenchOrder?.kind === 'shot') consumeStagedAndAdvance('workbench');
  persistAndRefresh();
  await refreshBallisticsView();

  // Apply cumulative ballistic cover wear to struck map obstacles once per shot trigger
  const coverHits = Array.isArray(appState.lastMapEngagement?.coverImpacts)
    ? appState.lastMapEngagement.coverImpacts
    : [];
  let anyCoverDamaged = false;
  coverHits.forEach((cov) => {
    if (!cov?.obstacleId || !Number.isFinite(cov.energyAbsorbedJ) || cov.energyAbsorbedJ <= 0) return;
    const obs = (db.map?.obstacles || []).find((o) => o.id === cov.obstacleId);
    if (!obs) return;
    const res = applyBallisticDamageToObstacle(obs, {
      depositedJ: cov.energyAbsorbedJ,
      hitT: cov.hitT ?? 0.5,
      caliberMm: cov.caliberMm ?? (ammo?.diameterMm || 7.62)
    });
    if (res.changed) anyCoverDamaged = true;
  });
  if (anyCoverDamaged) {
    saveDatabase(db);
    return refreshBallisticsView();
  }
}


export function syncStagedWorkbenchBanner() {
  const staged = appState.stagedWorkbenchOrder || null;
  const wbBanner = document.getElementById('wb-staged-banner');
  const wbTxt = document.getElementById('wb-staged-text');
  const expBanner = document.getElementById('exp-staged-banner');
  const expTxt = document.getElementById('exp-staged-text');
  const waitingCount = (appState.pendingReadyOrders || []).filter((o) => o.kind !== 'melee' && o.kind !== 'grapple').length;
  const waitTag = waitingCount > 0 ? ` (+${waitingCount} queued)` : '';

  if (wbBanner && wbTxt) {
    const showShot = staged?.kind === 'shot';
    wbBanner.classList.toggle('hidden', !showShot);
    if (showShot) {
      wbTxt.textContent = `Queued Ready: ${staged.shooterName} (${staged.label}) → ${staged.targetName}. Enter d100 / Clock roll if needed, then click Simulate.${waitTag}`;
    }
  }
  if (expBanner && expTxt) {
    const showExp = staged?.kind === 'explosive';
    expBanner.classList.toggle('hidden', !showExp);
    if (showExp) {
      expTxt.textContent = `Queued Ready: ${staged.shooterName} (${staged.label}). Enter d100 / Clock roll if needed, then click Throw / Launch.${waitTag}`;
    }
  }
}

export function buildShotOrderSnapshot(char = null, opts = {}) {
  const shooter = char || db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  if (!shooter) return null;
  let targetId = opts.targetId !== undefined ? opts.targetId : db.targetId;
  if (!targetId || targetId === shooter.id) {
    targetId = db.combatants.find((c) => c.id !== shooter.id)?.id || null;
  }
  const rawAim = parseFloat(document.getElementById('sim-aim-time')?.value);
  const rawD100 = parseFloat(document.getElementById('sim-d100')?.value);
  const rawBurst = parseInt(document.getElementById('sim-burst-shots')?.value, 10);
  const fireMode = document.getElementById('sim-fire-mode')?.value || db.fireMode || 'single';
  return {
    shooterId: shooter.id,
    targetId,
    weaponId: shooter.weaponId || null,
    ammoId: shooter.ammoId || null,
    aimTimeSec: Number.isFinite(rawAim) ? Math.max(0, rawAim) : 1.2,
    fireMode,
    burstShots: Number.isFinite(rawBurst) ? Math.min(30, Math.max(1, rawBurst)) : (appState.customBurstShots || 3),
    clockDir: document.getElementById('sim-clock-dir')?.value || 'random',
    d100Roll: Number.isFinite(rawD100) && rawD100 >= 1 && rawD100 <= 100 ? Math.round(rawD100) : null,
    applyHold: Boolean(document.getElementById('sim-apply-hold-chk')?.checked),
    sightMode: db.sightMode || 'aim',
    targetAspect: db.targetAspect || 'front',
    aimPoint: Object.assign({ xCm: 0, yCm: 33 }, db.aimPoint || {})
  };
}

export function stageShotOrder(order = null, labelOverride = null) {
  const ord = order || {};
  const shooter = db.combatants.find((c) => c.id === ord.shooterId)
    || db.combatants.find((c) => c.id === db.shooterId)
    || db.combatants.at(0);
  if (!shooter) return;

  db.shooterId = shooter.id;
  if (ord.targetId && ord.targetId !== shooter.id && db.combatants.some((c) => c.id === ord.targetId)) {
    db.targetId = ord.targetId;
  }
  if (ord.fireMode) db.fireMode = ord.fireMode;
  if (Number.isFinite(Number(ord.burstShots))) {
    appState.customBurstShots = Math.min(30, Math.max(1, Math.round(Number(ord.burstShots))));
  }
  if (ord.sightMode) db.sightMode = ord.sightMode;
  if (ord.aimPoint && Number.isFinite(Number(ord.aimPoint.xCm)) && Number.isFinite(Number(ord.aimPoint.yCm))) {
    db.aimPoint = { xCm: Number(ord.aimPoint.xCm), yCm: Number(ord.aimPoint.yCm) };
  }
  if (!db.map?.syncGeometry && ord.targetAspect) {
    db.targetAspect = ord.targetAspect;
  }
  if (ord.applyHold !== undefined && shooter.firingSolution) {
    shooter.firingSolution.applyHold = Boolean(ord.applyHold);
  }
  if (!db.uiPanels) db.uiPanels = {};
  if (!db.uiPanels.vehicles) {
    db.uiPanels.ballistics = true;
    db.uiPanels.vehicles = false;
  }
  db.simMode = 'full';

  syncDockVisibility();
  syncMapGeometryToSimulator();
  syncTargetControls();

  const fireModeEl = document.getElementById('sim-fire-mode');
  if (fireModeEl && ord.fireMode) fireModeEl.value = ord.fireMode;
  syncFireModeControls();

  const storedAim = Math.max(0, Number(shooter.aimState?.accumulatedSec) || 0);
  const simAimEl = document.getElementById('sim-aim-time');
  if (simAimEl) {
    simAimEl.value = storedAim > 0
      ? String(Math.round(storedAim * 100) / 100)
      : String(Number.isFinite(Number(ord.aimTimeSec)) ? Number(ord.aimTimeSec) : 1.2);
  }
  appState.lastSyncedAimKey = `${shooter.id}|${storedAim.toFixed(2)}|${shooter.aimState?.lastUpdatedClockSec || 0}`;

  const d100El = document.getElementById('sim-d100');
  if (d100El) d100El.value = (ord.d100Roll !== null && ord.d100Roll !== undefined) ? String(ord.d100Roll) : '';
  const clkEl = document.getElementById('sim-clock-dir');
  if (clkEl) clkEl.value = ord.clockDir || 'random';
  const holdChk = document.getElementById('sim-apply-hold-chk');
  if (holdChk && ord.applyHold !== undefined) holdChk.checked = Boolean(ord.applyHold);

  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  appState.stagedWorkbenchOrder = {
    kind: 'shot',
    label: labelOverride || 'Fire Shot',
    shooterName: shooter.name,
    targetName: target?.name || 'Target',
    order: ord
  };
  saveDatabase(db);
  syncStagedWorkbenchBanner();
  refreshBallisticsView();
  document.getElementById('simulator-panel')?.scrollIntoView({ block: 'nearest' });
}

export function bindWorkbenchEvents() {
  document.getElementById('btn-simulate').addEventListener('click', runBallistics);
  document.getElementById('btn-wb-staged-dismiss')?.addEventListener('click', () => consumeStagedAndAdvance('workbench'));
  document.getElementById('btn-queue-shot')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
    if (!shooter || !canCombatantShoot(shooter)) return;
    const weapon = shooter.weaponId ? (db.weapons || []).find((w) => w.id === shooter.weaponId) : null;
    if (!weapon || weapon.weaponCategory === 'launcher') return;
    const snap = buildShotOrderSnapshot(shooter);
    if (!snap) return;
    const isBow = weapon.weaponCategory === 'bow';
    const isXbow = weapon.weaponCategory === 'crossbow';
    const durSec = snap.fireMode === 'auto_05' ? 0.5 : (isBow ? 1.4 : (isXbow ? 0.3 : 0.2));
    const lbl = isBow
      ? 'Draw & Loose Arrow'
      : isXbow
        ? 'Fire Crossbow'
        : snap.fireMode === 'auto_05'
          ? 'Fire 0.5s Burst'
          : snap.fireMode === 'custom'
            ? `Fire ${snap.burstShots}-Rd Burst`
            : 'Fire Shot';
    const prevSnap = appHooks.getCombatantOrderSnapshot(shooter);
    shooter.actionQueue.push({
      id: 'act_shot_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: lbl,
      duration: durSec,
      elapsed: 0.0,
      domain: isBow || isXbow ? 'archery' : 'shooting',
      shotOrder: snap
    });
    appHooks.applyDecisionForQueuedOrder(shooter, prevSnap);
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('wb-bipod-deployed')?.addEventListener('change', (e) => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter) return;
    shooter.bipodDeployed = Boolean(e.target.checked);
    appState.lastSimResult = null;
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('mk-calc-effort')?.addEventListener('change', () => syncMarksmanshipControls());
  document.getElementById('sim-apply-hold-chk')?.addEventListener('change', (e) => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter?.firingSolution) return;
    shooter.firingSolution.applyHold = Boolean(e.target.checked);
    appState.lastSimResult = null;
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('btn-mk-clear')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId);
    if (!shooter) return;
    shooter.firingSolution = null;
    appState.lastSimResult = null;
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
    const prevSnap = appHooks.getCombatantOrderSnapshot(shooter);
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
    appHooks.applyDecisionForQueuedOrder(shooter, prevSnap);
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
    appState.lastSimResult = null;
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
      appState.customBurstShots = Math.min(30, val);
    }
    syncFireModeControls();
  });
  document.getElementById('env-preset-select').addEventListener('change', (e) => {
    if (e.target.value) applyEnvironmentPreset(e.target.value);
  });
  ['sim-temp', 'sim-pressure', 'sim-humidity', 'sim-wind-speed', 'sim-wind-dir', 'sim-latitude', 'sim-gravity', 'sim-visibility']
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
  ['atm-temp', 'atm-pressure', 'atm-humidity', 'atm-wind-speed', 'atm-wind-dir', 'atm-latitude', 'atm-gravity', 'atm-visibility']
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
    appState.inspectedVictimId = null;
    if (db.map.tool === 'grenade_aim') db.map.tool = 'select';
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-sim-mode-direct')?.addEventListener('click', () => {
    db.simMode = 'direct';
    appState.inspectedVictimId = null;
    if (db.map.tool === 'grenade_aim') db.map.tool = 'select';
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-sim-mode-explosive')?.addEventListener('click', () => {
    db.simMode = 'explosive';
    appState.inspectedVictimId = null;
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-sim-mode-melee')?.addEventListener('click', () => {
    db.simMode = 'melee';
    appState.inspectedVictimId = null;
    if (db.map.tool === 'grenade_aim') db.map.tool = 'select';
    syncTargetControls();
    saveDatabase(db);
    refreshBallisticsView();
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
    const hitZone = appState.lastMapEngagement?.kind === 'direct_burn' && appState.lastMapEngagement.hitZone && appState.lastMapEngagement.hitZone !== 'Miss'
      ? appState.lastMapEngagement.hitZone
      : 'Thorax (Center Mass)';
    const prot = appHooks.getCombatantProtForPool(target);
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

  const getActiveOverrideTargetId = () => appState.inspectedVictimId || db.targetId;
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
      appState.lastSimResult = null;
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
    appState.lastSimResult = null;
    saveDatabase(db);
    refreshBallisticsView();
  };

  if (aimXInput) aimXInput.addEventListener('input', handleManualAimInput);
  if (aimYInput) aimYInput.addEventListener('input', handleManualAimInput);

  bindTargetInteraction((xCm, yCm) => {
    if (db.simMode === 'explosive') return;
    if (appState.inspectedVictimId && appState.inspectedVictimId !== db.targetId) return;
    if (db.simMode === 'melee') {
      db.meleeStrike.xCm = xCm;
      db.meleeStrike.yCm = yCm;
      appState.lastMeleeOutcome = null;
      syncMeleeControls(db.meleeStrike, appHooks.getMeleeMatchup(db.shooterId, db.targetId));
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
    appState.lastSimResult = null;
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('wb-aim-stored-badge')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
    if (!shooter || !shooter.aimState) return;
    shooter.aimState = null;
    appState.lastSyncedAimKey = `${shooter.id}|0.00|cleared`;
    const simAimEl = document.getElementById('sim-aim-time');
    if (simAimEl) simAimEl.value = '1.2';
    persistAndRefresh();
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

}

Object.assign(appHooks, {
  populateEnvironmentDropdown,
  populateDirectAmmoDropdown,
  populateDirectMeleeDropdown,
  populateDirectBurnDropdown,
  syncEnvStateToDom,
  refreshBallisticsView,
  getWorkbenchGeometryAndEnv,
  syncMarksmanshipControls,
  computeAndStoreFiringSolution,
  syncFireModeControls,
  syncDirectControls,
  syncTargetControls,
  runBallistics,
  resetSimulatorInputs,
  syncEnvDomToState,
  syncStagedWorkbenchBanner,
  buildShotOrderSnapshot,
  stageShotOrder
});
