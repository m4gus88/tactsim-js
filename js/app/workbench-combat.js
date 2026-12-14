import { saveDatabase } from '../data.js';
import { resolveCombatantLauncherSetup } from '../attachments.js';
import {
  simulateGrenadeThrow,
  simulateGrenadeLaunch,
  computeMaxThrowSpeedMs,
  computeLauncherMuzzleSpeedMs,
  computeLauncherDragK,
  computeLauncherMaxRangeM
} from '../explosives.js';
import { MELEE_PREP_PRESETS } from '../melee.js';
import {
  canCombatantShoot,
  getCombatantPostureBoundsFromSpecies,
  isTwoHandedWeapon
} from '../species.js';
import {
  triggerCombatantAdrenaline,
  applyCombatantExertion,
  computeEffectiveCapabilities,
  buildEffectiveCombatant
} from '../medical.js';
import { syncMeleeControls } from '../ui.js';
import {
  appHooks,
  appState,
  consumeStagedAndAdvance,
  db,
  drawMap,
  getCombatantMagAmmo,
  persistAndRefresh,
  syncDockVisibility
} from './state.js';

export function getMatchingLauncherExplosives(shooter) {
  const launcher = resolveCombatantLauncherSetup(shooter, db.weapons);
  const allLauncherExps = (db.explosives || []).filter((ex) => ex.delivery === 'launcher');
  if (!launcher) return allLauncherExps;
  const matched = allLauncherExps.filter((ex) => ex.launcherCaliber === launcher.caliber);
  return matched.length > 0 ? matched : allLauncherExps;
}

export function populateExplosiveDropdown() {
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


export function syncExplosiveControls() {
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
        const maxRangeM = computeLauncherMaxRangeM({ originZ: 1.4, speedMs: v0, dragK, environment: db.environment });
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
      const gravG = Math.min(5.0, Math.max(0.05, Number(db.environment?.gravityG) || 1.0));
      const maxRangeM = Math.round(((vMax * vMax) / (9.80665 * gravG) + 1.2) * 0.88 * 10) / 10;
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


export function bindCombatWorkbenchEvents() {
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
    if (clearOutcome) appState.lastMeleeOutcome = null;
    if (refresh) {
      saveDatabase(db);
      appHooks.refreshBallisticsView();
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
    syncMeleeControls(db.meleeStrike, appHooks.getMeleeMatchup(db.shooterId, db.targetId));
  });

  document.getElementById('btn-melee-queue-prep')?.addEventListener('click', () => {
    const prepType = document.getElementById('melee-prep-type')?.value || db.meleeStrike.prepType || 'seme';
    const preset = MELEE_PREP_PRESETS[prepType];
    const mMatch = appHooks.getMeleeMatchup(db.shooterId, db.targetId);
    if (!preset || !mMatch.attacker) return;
    const prevSnap = appHooks.getCombatantOrderSnapshot(mMatch.attacker);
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
    appHooks.applyDecisionForQueuedOrder(mMatch.attacker, prevSnap);
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-melee-clear-prep')?.addEventListener('click', () => {
    const attacker = db.combatants.find((c) => c.id === db.shooterId);
    if (!attacker || !attacker.meleePrep) return;
    attacker.meleePrep = null;
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-melee-strike')?.addEventListener('click', () => {
    readMeleeFields(false, false);
    const resEl = document.getElementById('term-apply-result');
    if (resEl) resEl.textContent = '';
    appHooks.executeMeleeOrder(null);
    persistAndRefresh();
    appHooks.refreshBallisticsView();
  });

  document.getElementById('btn-melee-queue')?.addEventListener('click', () => {
    readMeleeFields(false, false);
    const mMatch = appHooks.getMeleeMatchup(db.shooterId, db.targetId);
    if (!mMatch.attacker || !mMatch.defender || !mMatch.atkWeapon) return;
    const atkCaps = computeEffectiveCapabilities(mMatch.attacker, db);
    if (!atkCaps.canAct || (mMatch.atkWeapon.era !== 'natural' && (!atkCaps.canUseOneHanded || (!atkCaps.canUseTwoHanded && mMatch.atkWeapon.grip === '2h')))) {
      syncMeleeControls(db.meleeStrike, mMatch);
      return;
    }
    const prevSnap = appHooks.getCombatantOrderSnapshot(mMatch.attacker);
    const probs = syncMeleeControls(db.meleeStrike, mMatch);
    const windup = probs?.kinematics?.windupSec || 0.35;
    const ms = db.meleeStrike;
    const atkLbl = ms.attackMode === 'swing' ? 'Swing' : 'Thrust';
    const atkActId = 'act_melee_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    mMatch.attacker.actionQueue.push({
      id: atkActId,
      label: `${mMatch.atkWeapon.name.split(' ')[0]} ${atkLbl} → ${mMatch.defender.name}`,
      duration: windup,
      elapsed: 0.0,
      domain: 'melee',
      meleeOrder: Object.assign({}, ms, {
        actId: atkActId,
        attackerId: mMatch.attacker.id,
        defenderId: mMatch.defender.id
      })
    });
    appHooks.applyDecisionForQueuedOrder(mMatch.attacker, prevSnap);
    if (ms.defenseMode && ms.defenseMode !== 'none') {
      appHooks.queueTargetMeleeDefenseInFront?.({
        actor: mMatch.attacker,
        target: mMatch.defender,
        orderActId: atkActId,
        fallbackDurSec: windup,
        label: ms.defenseMode === 'dodge' ? 'React: Slip / Evade' : ms.defenseMode === 'shield' ? 'React: Shield Block' : 'React: Weapon Parry'
      });
    }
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
      appHooks.refreshBallisticsView();
    } else {
      drawMap();
    }
  });

  document.getElementById('btn-exp-clear-all')?.addEventListener('click', () => {
    db.map.activeExplosives = [];
    if (Array.isArray(db.map?.smokeClouds)) {
      db.map.smokeClouds = db.map.smokeClouds.filter((sc) => !sc.sourceExplosiveId);
    }
    appState.selectedDetonationId = null;
    appState.inspectedVictimId = null;
    persistAndRefresh();
    if (db.simMode === 'explosive') {
      appHooks.refreshBallisticsView();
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
      appHooks.igniteMolotovEffects(placedExp);
      appHooks.igniteSmokeEffects(placedExp);
      appHooks.applyBlastCoverEffectsForExplosive?.(placedExp);
      appHooks.applyExplosionAdrenalineStimuli(placedExp);
      appState.selectedDetonationId = newExpId;
      appState.inspectedVictimId = null;
      appState.selectedBurstShotIdx = 0;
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
      appHooks.syncEnvDomToState();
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
      const rTemp = parseFloat(document.getElementById('sim-temp')?.value);
      const rPress = parseFloat(document.getElementById('sim-pressure')?.value);
      const rGrav = parseFloat(document.getElementById('sim-gravity')?.value);
      const environment = Object.assign({
        tempC: Number.isFinite(rTemp) ? rTemp : 15,
        pressureHpa: Number.isFinite(rPress) ? rPress : 1013,
        gravityG: Number.isFinite(rGrav) ? rGrav : 1.0
      }, db.environment || {});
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
    if (appState.stagedWorkbenchOrder?.kind === 'explosive') consumeStagedAndAdvance('workbench');
    persistAndRefresh();
    if (es.subMode === 'place' || db.simMode === 'explosive') {
      appHooks.refreshBallisticsView();
    } else {
      drawMap();
    }
  });

  document.getElementById('btn-exp-staged-dismiss')?.addEventListener('click', () => consumeStagedAndAdvance('workbench'));

  document.getElementById('btn-exp-queue')?.addEventListener('click', () => {
    const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
    if (!shooter || !canCombatantShoot(shooter)) return;
    const es = db.explosiveShot || {};
    const subMode = es.subMode === 'launch' ? 'launch' : 'throw';
    const explosive = (db.explosives || []).find((ex) => ex.id === es.explosiveId) || db.explosives?.at(0);
    const snap = buildExplosiveOrderSnapshot(shooter, subMode);
    if (!snap) return;
    const prevSnap = appHooks.getCombatantOrderSnapshot(shooter);
    shooter.actionQueue.push({
      id: 'act_exp_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      label: subMode === 'launch'
        ? `Fire GL (${explosive?.name || '40mm'})`
        : `Throw ${explosive?.name || 'Grenade'}`,
      duration: subMode === 'launch' ? 0.4 : 1.0,
      elapsed: 0.0,
      domain: subMode === 'launch' ? 'shooting' : 'throwing',
      explosiveOrder: snap
    });
    appHooks.applyDecisionForQueuedOrder(shooter, prevSnap);
    persistAndRefresh();
    drawMap();
  });

}

export function buildExplosiveOrderSnapshot(char = null, subModeOverride = null) {
  const shooter = char || db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  if (!shooter) return null;
  const es = db.explosiveShot || {};
  const subMode = subModeOverride || (es.subMode === 'launch' ? 'launch' : 'throw');
  const rawD100 = parseFloat(document.getElementById('exp-d100')?.value);
  return {
    shooterId: shooter.id,
    subMode,
    explosiveId: es.explosiveId || db.explosives?.at(0)?.id || null,
    targetX: Number.isFinite(Number(es.targetX)) ? Number(es.targetX) : 10,
    targetY: Number.isFinite(Number(es.targetY)) ? Number(es.targetY) : 0,
    placeZ: Number.isFinite(Number(es.placeZ)) ? Number(es.placeZ) : 0,
    arcMode: es.arcMode || 'direct',
    glShots: Number.isFinite(Number(es.glShots)) ? Math.min(6, Math.max(1, Math.round(Number(es.glShots)))) : 1,
    clockDir: document.getElementById('exp-clock-dir')?.value || 'random',
    d100Roll: Number.isFinite(rawD100) && rawD100 >= 1 && rawD100 <= 100 ? Math.round(rawD100) : null
  };
}

export function stageExplosiveOrder(order = null, labelOverride = null) {
  const ord = order || {};
  const shooter = db.combatants.find((c) => c.id === ord.shooterId)
    || db.combatants.find((c) => c.id === db.shooterId)
    || db.combatants.at(0);
  if (!shooter) return;

  db.shooterId = shooter.id;
  if (!db.explosiveShot) db.explosiveShot = {};
  if (ord.subMode) db.explosiveShot.subMode = ord.subMode;
  if (ord.explosiveId) db.explosiveShot.explosiveId = ord.explosiveId;
  if (Number.isFinite(Number(ord.targetX))) db.explosiveShot.targetX = Number(ord.targetX);
  if (Number.isFinite(Number(ord.targetY))) db.explosiveShot.targetY = Number(ord.targetY);
  if (Number.isFinite(Number(ord.placeZ))) db.explosiveShot.placeZ = Number(ord.placeZ);
  if (ord.arcMode) db.explosiveShot.arcMode = ord.arcMode;
  if (Number.isFinite(Number(ord.glShots))) db.explosiveShot.glShots = Number(ord.glShots);

  if (!db.uiPanels) db.uiPanels = {};
  if (!db.uiPanels.vehicles) {
    db.uiPanels.ballistics = true;
    db.uiPanels.vehicles = false;
  }
  db.simMode = 'explosive';

  syncDockVisibility();
  appHooks.syncTargetControls?.();

  const d100El = document.getElementById('exp-d100');
  if (d100El) d100El.value = (ord.d100Roll !== null && ord.d100Roll !== undefined) ? String(ord.d100Roll) : '';
  const clkEl = document.getElementById('exp-clock-dir');
  if (clkEl) clkEl.value = ord.clockDir || 'random';

  appState.stagedWorkbenchOrder = {
    kind: 'explosive',
    label: labelOverride || (db.explosiveShot.subMode === 'launch' ? 'Launch Grenade' : 'Throw Grenade'),
    shooterName: shooter.name,
    targetName: `(${(db.explosiveShot.targetX || 0).toFixed(1)}, ${(db.explosiveShot.targetY || 0).toFixed(1)}) m`,
    order: ord
  };
  saveDatabase(db);
  appHooks.syncStagedWorkbenchBanner?.();
  appHooks.refreshBallisticsView?.();
  document.getElementById('simulator-panel')?.scrollIntoView({ block: 'nearest' });
}

Object.assign(appHooks, {
  populateExplosiveDropdown,
  syncExplosiveControls,
  buildExplosiveOrderSnapshot,
  stageExplosiveOrder
});
