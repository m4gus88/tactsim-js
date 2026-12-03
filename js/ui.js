import { loadSilhouetteSvg } from './loader.js';
import { isArcheryWeapon } from './archery.js';
import { isProtectedDataEntry } from './data.js';
import { computeCombatantInventorySummary } from './inventory.js';
import { CHOKE_PRESETS } from './ballistics.js';
import { computeCalcSolutionDurationSec, evaluateFiringSolutionState } from './marksmanship.js';
import {
  MUZZLE_DEVICE_PRESETS,
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS,
  resolveEffectiveWeaponSetup,
  resolveCombatantLauncherSetup
} from './attachments.js';
import { collectRayMapEvents, intersectObstacleRay, resolveRelativeAspect } from './map.js';
import {
  SPECIES_CATALOG,
  HUMAN_STANCE_PRESETS,
  getSpeciesSpec,
  getCombatantScale,
  normalizePostureForSpecies,
  resolveSilhouetteKey,
  getSpeciesLimbs,
  getLimbLabel,
  formatHitZoneLabel,
  isTwoHandedWeapon,
  getLostLimbStats
} from './species.js';
import {
  AMBIENT_LIGHT_PRESETS,
  evaluateMeleeVisibility,
  evaluateSightlineVisibility,
  VISION_OPTIC_PRESETS
} from './visibility.js';
import {
  DET_TARGET_PROFILE_PRESETS,
  DET_CAMO_PRESETS,
  DET_THERMAL_STATE_PRESETS,
  DET_PACE_PRESETS,
  DET_CONCEALMENT_PRESETS,
  DET_ALERT_PRESETS,
  DET_ARC_PRESETS,
  DET_OBSERVER_SPECIES_PRESETS,
  DET_EAR_PRESETS,
  DET_NOISE_SOURCE_PRESETS,
  DET_SURFACE_PRESETS,
  DET_NOISE_FLOOR_PRESETS,
  DET_WIND_REL_PRESETS,
  normalizeDetectionState,
  evaluateDetectionScenario
} from './detection.js';
import {
  LOCK_MECHANISM_PRESETS,
  LOCK_SECURITY_PRESETS,
  LOCK_TOLERANCE_PRESETS,
  LOCK_KEYWAY_PRESETS,
  LOCK_BITTING_PRESETS,
  LOCK_CONDITION_PRESETS,
  LOCK_SHIELD_PRESETS,
  LOCK_PRESET_PROFILES,
  LOCK_METHOD_PRESETS,
  LOCK_TOOL_PRESETS,
  LOCK_TEMPO_PRESETS,
  LOCK_ACCESS_PRESETS,
  LOCK_STRESS_PRESETS,
  normalizeLockpickingState,
  evaluateLockpickingScenario
} from './lockpicking.js';
import {
  TREATMENT_CATALOG,
  normalizeMedicalState,
  computeEffectiveCapabilities,
  buildEffectiveCombatant,
  getActionSpeedForItem,
  buildCombinedWoundSpec,
  computeAggregateWoundPrognosis,
  formatMedDuration
} from './medical.js';
import {
  MOVE_PACE_PRESETS,
  computeCombatantMoveSpeedMs,
  getCombatantMoveRemainingSec,
  getCombatantTerrainProfile,
  isActionPausedByMovement,
  isMovementPausedByAction
} from './movement.js';
import {
  createSeededRng,
  computeDetonationBlastRadii,
  evaluateBlastOnCombatant,
  evaluateIncendiaryOnCombatant,
  generateFragmentRaysForCombatant
} from './explosives.js';
import { evaluateBurnTerminal, computeZoneBurnTbsa, computeBurnAreaStats } from './burns.js';
import {
  SWING_DIRECTIONS,
  MELEE_PREP_PRESETS,
  computeMeleeProbabilities,
  resolveMeleeExchange,
  evaluateMeleeTerminal
} from './melee.js';
import {
  simulateTerminalBallistics,
  evaluateSingleCoverBarrier,
  buildCoverStopResult,
  combineBurstTerminalResults,
  TISSUE_PROPERTIES,
  COVER_MATERIALS,
  BODY_ARMOR_PRESETS,
  HELMET_PRESETS,
  coversArrayToMode,
  parseZRangesAttr
} from './terminal.js';

export function formatClock(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = secs.toFixed(1).padStart(4, '0');
  return 'T+ ' + mm + ':' + ss + 's';
}

let cachedMeleeWeaponsRef = [];
let cachedShieldsRef = [];

export function renderCombatantTracker(db, callbacks) {
  cachedMeleeWeaponsRef = Array.isArray(db.meleeWeapons) ? db.meleeWeapons : [];
  cachedShieldsRef = Array.isArray(db.shields) ? db.shields : [];
  const listEl = document.getElementById('combatant-list');
  const rosterEl = document.getElementById('tracker-roster-strip');
  const rosterTpl = document.getElementById('tpl-roster-pill');
  const matchupBadge = document.getElementById('active-matchup-label');
  const tpl = document.getElementById('tpl-combatant-card');

  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  matchupBadge.textContent = (shooter ? shooter.name : 'None') + ' → ' + (target ? target.name : 'None');

  const cardMode = db.uiPanels?.cardMode === 'all' ? 'all' : 'selected';
  const detailsExpanded = Boolean(db.uiPanels?.cardDetailsOpen);
  document.getElementById('btn-card-mode-selected')?.classList.toggle('active', cardMode === 'selected');
  document.getElementById('btn-card-mode-all')?.classList.toggle('active', cardMode === 'all');

  const selectedCid = db.combatants.some((c) => c.id === db.map?.selectedCombatantId)
    ? db.map.selectedCombatantId
    : (db.combatants.at(0)?.id || null);

  if (rosterEl && rosterTpl) {
    rosterEl.replaceChildren();
    db.combatants.forEach((char) => {
      const medR = normalizeMedicalState(char.medical, char);
      const capsR = computeEffectiveCapabilities(char, db);
      const fatR = capsR.fatigue?.fatigue || medR.fatigue || { aerobicFatiguePct: 0 };
      const stamR = Math.round(Math.max(0, 100 - (fatR.aerobicFatiguePct || 0)));

      const pillFrag = rosterTpl.content.cloneNode(true);
      const pill = pillFrag.querySelector('.roster-pill');
      const dot = pillFrag.querySelector('.rp-dot');
      const nameEl = pillFrag.querySelector('.rp-name');
      const roleEl = pillFrag.querySelector('.rp-role');
      const stamEl = pillFrag.querySelector('.rp-stam');

      pill.classList.toggle('is-selected', char.id === selectedCid);
      pill.classList.toggle('is-dead', medR.consciousness === 'dead');
      if (dot) {
        dot.classList.remove('is-healthy', 'is-impaired', 'is-dead');
        dot.classList.add(medR.consciousness === 'dead' || medR.consciousness === 'unconscious' ? 'is-dead' : (capsR.isImpaired ? 'is-impaired' : 'is-healthy'));
      }
      if (nameEl) nameEl.textContent = char.name;
      if (roleEl) {
        const roles = [];
        if (char.id === db.shooterId) roles.push('A');
        if (char.id === db.targetId) roles.push('T');
        if (roles.length > 0) {
          roleEl.textContent = roles.join('/');
          roleEl.classList.remove('hidden');
        } else {
          roleEl.classList.add('hidden');
        }
      }
      if (stamEl) {
        stamEl.textContent = medR.consciousness === 'dead' ? 'KIA' : (medR.consciousness === 'unconscious' ? 'KO' : `${stamR}%`);
      }
      pill.addEventListener('click', () => callbacks.onSelectCombatant?.(char.id));
      rosterEl.appendChild(pillFrag);
    });
  }

  const visibleCombatants = cardMode === 'all'
    ? db.combatants
    : db.combatants.filter((c) => c.id === selectedCid);

  listEl.replaceChildren();

  visibleCombatants.forEach((char) => {
    const spSpec = getSpeciesSpec(char);
    const weapon = spSpec.canShoot ? db.weapons.find((w) => w.id === char.weaponId) : null;
    const ammo = spSpec.canShoot ? db.ammo.find((a) => a.id === char.ammoId) : null;
    const meleeWpn = cachedMeleeWeaponsRef.find((m) => m.id === char.meleeWeaponId);
    const isShooter = char.id === db.shooterId;
    const isTarget = char.id === db.targetId;

    const currentAct = char.actionQueue.at(0) || null;
    const remaining = currentAct ? Math.max(0, currentAct.duration - currentAct.elapsed) : 0;
    const pct = currentAct ? Math.min(100, (currentAct.elapsed / currentAct.duration) * 100) : 100;

    const frag = tpl.content.cloneNode(true);
    const card = frag.querySelector('.combatant-card');
    if (isShooter) card.classList.add('is-shooter');
    if (isTarget) card.classList.add('is-target');
    if (char.id === selectedCid) card.classList.add('is-selected');
    if (detailsExpanded) card.classList.add('is-expanded');

    const moreBtn = card.querySelector('.btn-card-more');
    if (moreBtn) {
      moreBtn.classList.toggle('active', detailsExpanded);
      moreBtn.textContent = detailsExpanded ? 'Less Info ▴' : 'More Info ▾';
      moreBtn.addEventListener('click', () => callbacks.onToggleCardDetails?.());
    }

    const med = normalizeMedicalState(char.medical, char);
    const caps = computeEffectiveCapabilities(char, db);
    if (med.consciousness === 'dead') card.classList.add('is-dead');
    else if (med.consciousness === 'unconscious') card.classList.add('is-unconscious');

    card.querySelector('.card-name').textContent = char.name;
    if (spSpec.isAnimal) {
      const natLabel = meleeWpn ? meleeWpn.name.replace(' (Natural)', '') : 'Natural Attacks';
      card.querySelector('.card-gear').textContent = `${spSpec.label} • ${natLabel} (${Math.round(char.massKg || spSpec.defaultMassKg)} kg)`;
    } else {
      const opticShort = char.visionOptic && char.visionOptic !== 'none'
        ? (VISION_OPTIC_PRESETS[char.visionOptic]?.shortLabel || char.visionOptic)
        : '';
      const stanceTag = char.stance && char.stance !== 'auto'
        ? (HUMAN_STANCE_PRESETS[char.stance]?.label.split(' (')[0] || char.stance)
        : '';
      const setup = weapon ? resolveEffectiveWeaponSetup(weapon, char) : null;
      const attTags = [];
      if (setup?.optic?.shortLabel) attTags.push(setup.optic.shortLabel);
      if (setup?.muzzle?.key === 'suppressor') attTags.push(setup.muzzle.shortLabel);
      if (setup?.isBipodEquipped) attTags.push(setup.isBipodDeployed ? 'Bipod On' : 'Bipod');
      if (setup?.underbarrel?.glSpec && setup.underbarrel.shortLabel) attTags.push(setup.underbarrel.shortLabel);
      if (opticShort) attTags.push(opticShort);
      card.querySelector('.card-gear').textContent =
        (weapon ? weapon.name : 'Unarmed') +
        ' • ' +
        (ammo ? ammo.name : 'No Ammo') +
        (stanceTag ? ' • ' + stanceTag : '') +
        (attTags.length > 0 ? ' • ' + attTags.join(' • ') : '');
    }

    const postureSel = card.querySelector('.posture-select');
    const usablePostures = Array.isArray(caps.usablePostures) ? caps.usablePostures : spSpec.postures;
    [...postureSel.options].forEach((opt) => {
      const allowed = usablePostures.includes(opt.value);
      opt.hidden = !allowed;
      opt.disabled = !allowed;
    });
    const clampedPosture = usablePostures.includes(normalizePostureForSpecies(spSpec.key, char.posture))
      ? normalizePostureForSpecies(spSpec.key, char.posture)
      : (usablePostures[0] || 'Prone');
    postureSel.value = clampedPosture;
    postureSel.disabled = usablePostures.length <= 1 && med.consciousness !== 'dead';
    postureSel.addEventListener('change', (e) => callbacks.onPostureChange(char.id, e.target.value));

    const condBadge = card.querySelector('.med-cond-badge');
    const vitalsText = card.querySelector('.med-vitals-text');
    const ampCount = caps.amputatedLimbs?.length || 0;
    if (condBadge && vitalsText) {
      condBadge.classList.remove('is-healthy', 'is-impaired', 'is-stunned', 'is-unconscious', 'is-dead');
      if (med.consciousness === 'dead') {
        condBadge.textContent = 'Dead (KIA)';
        condBadge.classList.add('is-dead');
        vitalsText.textContent = 'HR 0 • 0/0 • Arrest';
      } else if (med.consciousness === 'unconscious') {
        condBadge.textContent = 'Unconscious';
        condBadge.classList.add('is-unconscious');
      } else if (med.consciousness === 'stunned') {
        condBadge.textContent = 'Stunned (' + (med.stunRemainingSec || 0).toFixed(1) + 's)';
        condBadge.classList.add('is-stunned');
      } else if (caps.isImpaired) {
        condBadge.textContent = med.paralyzed
          ? 'Paralyzed'
          : (ampCount > 0 && !med.legsDisabled)
            ? ('Amputated (' + ampCount + ')')
            : med.legsDisabled
              ? (ampCount > 0 ? 'Downed (Amp)' : 'Downed')
              : 'Impaired';
        condBadge.classList.add('is-impaired');
      } else {
        condBadge.textContent = 'Healthy';
        condBadge.classList.add('is-healthy');
      }
      if (med.consciousness !== 'dead') {
        const v = med.vitals;
        const bleedPart = v.bleedRateMlSec >= 0.1 ? ' • -' + v.bleedRateMlSec.toFixed(1) + 'mL/s' : '';
        vitalsText.textContent =
          'HR ' + v.hrBpm + ' • ' + v.sbpMmHg + '/' + v.dbpMmHg + ' • SpO2 ' + v.spO2Pct + '%' + bleedPart;
      }
    }
    const fatBar = card.querySelector('.card-fatigue-bar');
    if (fatBar) {
      const fat = caps.fatigue?.fatigue || med.fatigue || { aerobicFatiguePct: 0, anaerobicReservePct: 100, adrenalinePct: 0, adrenalineCrashPct: 0 };
      const stamPct = Math.round(Math.max(0, 100 - (fat.aerobicFatiguePct || 0)));
      const burstPct = Math.round(fat.anaerobicReservePct ?? 100);
      const adrPct = Math.round(fat.adrenalinePct ?? 0);
      const crashPct = Math.round(fat.adrenalineCrashPct ?? 0);

      const aeroFill = fatBar.querySelector('.fat-fill-aero');
      const aeroVal = fatBar.querySelector('.fat-val-aero');
      const anaFill = fatBar.querySelector('.fat-fill-ana');
      const anaVal = fatBar.querySelector('.fat-val-ana');
      const adrBadge = fatBar.querySelector('.card-adr-badge');

      if (aeroFill) {
        aeroFill.style.width = (med.consciousness === 'dead' ? 0 : stamPct) + '%';
        aeroFill.style.backgroundColor = stamPct <= 25 ? '#d9534f' : stamPct <= 60 ? '#d99b38' : '#3fb950';
      }
      if (aeroVal) aeroVal.textContent = med.consciousness === 'dead' ? '0%' : `${stamPct}%`;
      if (anaFill) {
        anaFill.style.width = (med.consciousness === 'dead' ? 0 : burstPct) + '%';
        anaFill.style.backgroundColor = burstPct < 15 ? '#d9534f' : burstPct < 40 ? '#d99b38' : '#38bdf8';
      }
      if (anaVal) anaVal.textContent = med.consciousness === 'dead' ? '0%' : `${burstPct}%`;
      if (adrBadge) {
        adrBadge.classList.remove('is-calm', 'is-alert', 'is-surge', 'is-crash');
        if (med.consciousness === 'dead') {
          adrBadge.textContent = '—';
          adrBadge.classList.add('is-calm');
        } else if (adrPct >= 65) {
          adrBadge.textContent = `Surge ${adrPct}%`;
          adrBadge.classList.add('is-surge');
        } else if (adrPct >= 20) {
          adrBadge.textContent = `Adr ${adrPct}%`;
          adrBadge.classList.add('is-alert');
        } else if (crashPct >= 14) {
          adrBadge.textContent = 'Crash';
          adrBadge.classList.add('is-crash');
        } else {
          adrBadge.textContent = 'Calm';
          adrBadge.classList.add('is-calm');
        }
      }
    }

    const capsLine = card.querySelector('.card-caps-line');
    if (capsLine) {
      if (!caps.canAct) {
        capsLine.textContent = caps.deltaSummary;
        capsLine.title = caps.deltaSummary;
        capsLine.classList.remove('hidden');
      } else if ((caps.isImpaired || caps.drivers.length > 0 || ampCount > 0) && (ampCount > 0 || caps.drivers.length > 0 || caps.effectiveSkill < caps.baseSkill || caps.effectiveArcherySkill < caps.baseArcherySkill || caps.effectiveThrowSkill < caps.baseThrowSkill || caps.effectiveMeleeSkill < caps.baseMeleeSkill || caps.effectiveStrength < caps.baseStrength || caps.effectiveAgility < caps.baseAgility || caps.actionSpeedMult < 0.98)) {
        const limbTag = ampCount > 0 ? ' • ' + caps.amputatedLimbs.map((k) => getLimbLabel(k)).join(', ') + ' Lost' : '';
        const extraTag = (med.paralyzed || med.legsDisabled ? ' • Prone' : (med.armsDisabled ? ' • Arm Dis.' : '')) + limbTag;
        const shootPart = spSpec.canShoot ? `Shoot ${caps.baseSkill}→${caps.effectiveSkill} • Arch ${caps.baseArcherySkill}→${caps.effectiveArcherySkill} • Throw ${caps.baseThrowSkill}→${caps.effectiveThrowSkill} • ` : '';
        capsLine.textContent =
          `${shootPart}Melee ${caps.baseMeleeSkill}→${caps.effectiveMeleeSkill} • Str ${caps.baseStrength}→${caps.effectiveStrength} • Agi ${caps.baseAgility}→${caps.effectiveAgility} • Spd ${Math.round(caps.actionSpeedMult * 100)}%${extraTag}`;
        capsLine.title = caps.deltaSummary;
        capsLine.classList.remove('hidden');
      } else {
        capsLine.classList.add('hidden');
        capsLine.textContent = '';
        capsLine.title = '';
      }
    }
    card.querySelector('.btn-open-med')?.addEventListener('click', () => callbacks.onOpenMedicalModal?.(char.id));

    const invSummary = computeCombatantInventorySummary(char, db);
    const enc = caps.encumbrance;
    const invBadge = card.querySelector('.inv-load-badge');
    const invText = card.querySelector('.inv-breakdown-text');
    if (invBadge) {
      invBadge.classList.remove('is-minimal', 'is-light', 'is-medium', 'is-heavy', 'is-overloaded');
      if (enc?.badgeClass) invBadge.classList.add(enc.badgeClass);
      invBadge.textContent = enc
        ? `Load: ${invSummary.totalCarriedKg.toFixed(1)} kg • ${enc.band} (${enc.loadRatio.toFixed(2)}× BL)`
        : `Load: ${invSummary.totalCarriedKg.toFixed(1)} kg`;
      invBadge.title = enc
        ? `Base Load ${enc.baseLoadKg.toFixed(1)} kg • Shoot Spd ${Math.round(caps.speedByDomain.shooting * 100)}% • Throw Spd ${Math.round(caps.speedByDomain.throwing * 100)}% • Melee Spd ${Math.round(caps.speedByDomain.melee * 100)}% • Move Spd ${Math.round(caps.speedByDomain.movement * 100)}%`
        : '';
    }
    if (invText) {
      const itemCount = invSummary.carriedItems.reduce((sum, it) => sum + (it.qty || 1), 0);
      const itemCountLabel = Number.isInteger(itemCount) ? itemCount : itemCount.toFixed(1);
      const mvPct = Math.round((caps.speedByDomain?.movement ?? caps.actionSpeedMult ?? 1) * 100);
      const shPct = Math.round((caps.speedByDomain?.shooting ?? caps.actionSpeedMult ?? 1) * 100);
      const mlPct = Math.round((caps.speedByDomain?.melee ?? caps.actionSpeedMult ?? 1) * 100);
      const spdPart = spSpec.canShoot ? `S:${shPct}% M:${mlPct}% Mv:${mvPct}%` : `M:${mlPct}% Mv:${mvPct}%`;
      invText.textContent = `Gear ${invSummary.equippedMassKg.toFixed(1)} + ${itemCountLabel} item${itemCount === 1 ? '' : 's'} (${invSummary.carriedMassKg.toFixed(1)} kg) • ${spdPart}`;
    }
    card.querySelector('.btn-open-inv')?.addEventListener('click', () => callbacks.onOpenInventoryModal?.(char.id));

    const ammoBar = card.querySelector('.card-ammo-bar');
    if (ammoBar) {
      const weapon = char.weaponId ? (db.weapons || []).find((w) => w.id === char.weaponId) : null;
      if (spSpec.canShoot && weapon) {
        const magCap = Number.isFinite(weapon.magCapacity) && weapon.magCapacity >= 0
          ? Math.round(weapon.magCapacity)
          : 30;
        const magRem = Number.isFinite(char.ammoInMag)
          ? Math.max(0, Math.round(char.ammoInMag))
          : magCap;
        const badge = ammoBar.querySelector('.card-ammo-badge');
        const isArch = isArcheryWeapon(weapon);
        const isCrossbow = weapon.weaponCategory === 'crossbow';
        const isLauncher = weapon.weaponCategory === 'launcher';
        if (badge) {
          badge.classList.remove('is-full', 'is-low', 'is-empty');
          if (magRem <= 0) badge.classList.add('is-empty');
          else if (magCap > 0 && magRem <= Math.max(1, Math.floor(magCap * 0.25))) badge.classList.add('is-low');
          else badge.classList.add('is-full');
          badge.textContent = isLauncher
            ? (magCap > 1 ? `CYL ${magRem} / ${magCap}` : `GL ${magRem} / ${magCap}`)
            : isCrossbow
              ? `BOLT ${magRem} / ${magCap}`
              : (isArch ? `ARROW ${magRem} / ${magCap}` : `MAG ${magRem} / ${magCap}`);
        }
        const txt = ammoBar.querySelector('.card-ammo-text');
        if (txt) txt.textContent = magRem <= 0 ? 'EMPTY' : (isLauncher ? '40mm' : isArch ? (isCrossbow ? 'ready' : 'nocked') : 'rds');
        const input = ammoBar.querySelector('.card-ammo-input');
        if (input) {
          if (document.activeElement !== input) input.value = String(magRem);
          input.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            callbacks.onSetMagAmmo?.(char.id, Number.isFinite(val) ? Math.max(0, val) : magRem);
          });
        }
        ammoBar.querySelector('.btn-reload-mag')?.addEventListener('click', () => {
          callbacks.onReloadMag?.(char.id);
        });
        ammoBar.classList.remove('hidden');
      } else {
        ammoBar.classList.add('hidden');
      }
    }

    const glBar = card.querySelector('.card-gl-bar');
    const launcherSetup = spSpec.canShoot ? resolveCombatantLauncherSetup(char, db.weapons) : null;
    if (glBar) {
      if (launcherSetup && launcherSetup.isUnderbarrel) {
        const glCap = launcherSetup.magCapacity || 1;
        const glRem = Number.isFinite(char.glRoundsLeft) ? Math.max(0, Math.round(char.glRoundsLeft)) : glCap;
        const glBadge = glBar.querySelector('.card-gl-badge');
        if (glBadge) {
          glBadge.classList.remove('is-full', 'is-low', 'is-empty');
          glBadge.classList.add(glRem <= 0 ? 'is-empty' : 'is-full');
          glBadge.textContent = `GL ${glRem} / ${glCap}`;
        }
        const glTxt = glBar.querySelector('.card-gl-text');
        if (glTxt) glTxt.textContent = glRem <= 0 ? 'EMPTY' : (launcherSetup.caliber === 'vog25' ? 'VOG-25' : '40mm');
        const glInput = glBar.querySelector('.card-gl-input');
        if (glInput) {
          if (document.activeElement !== glInput) glInput.value = String(glRem);
          glInput.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            callbacks.onSetGlAmmo?.(char.id, Number.isFinite(val) ? Math.max(0, val) : glRem);
          });
        }
        glBar.querySelector('.btn-reload-gl')?.addEventListener('click', () => {
          callbacks.onReloadGl?.(char.id);
        });
        glBar.classList.remove('hidden');
      } else {
        glBar.classList.add('hidden');
      }
    }

    const burnBar = card.querySelector('.card-burn-bar');
    if (burnBar) {
      const activeBurns = med.consciousness !== 'dead' ? (med.activeBurns || []) : [];
      if (activeBurns.length > 0) {
        const topBurn = activeBurns.reduce((best, b) => ((b.burnTbsaPct || 0) > (best?.burnTbsaPct || 0) ? b : best), activeBurns[0]);
        const bBadge = burnBar.querySelector('.card-burn-badge');
        if (bBadge) {
          bBadge.textContent = `BURNING (${topBurn.elapsedSec.toFixed(1)}s • ${topBurn.lastDegree || 0}° • ${(topBurn.burnTbsaPct || 0).toFixed(0)}%)`;
        }
        burnBar.classList.remove('hidden');
        burnBar.querySelector('.btn-stop-burn')?.addEventListener('click', () => callbacks.onStopBurn?.(char.id));
      } else {
        burnBar.classList.add('hidden');
      }
    }

    const prepLine = card.querySelector('.card-prep-line');
    if (prepLine) {
      const recObj = currentAct?.meleeRecovery || null;
      const prepObj = char.meleePrep && (char.meleePrep.expiresAtClockSec ?? Infinity) > db.clock ? char.meleePrep : null;
      const prepSpec = prepObj ? MELEE_PREP_PRESETS[prepObj.type] : null;
      if (recObj) {
        prepLine.textContent = `Recovering Guard (${remaining.toFixed(2)}s • Exposed to Counter)`;
        prepLine.classList.remove('hidden');
        prepLine.classList.add('is-recovering');
      } else if (prepSpec) {
        const ttlLeft = Math.max(0, (prepObj.expiresAtClockSec ?? db.clock) - db.clock);
        prepLine.textContent = `Melee Prep: ${prepSpec.shortLabel} (${ttlLeft.toFixed(1)}s left)`;
        prepLine.classList.remove('hidden', 'is-recovering');
      } else {
        prepLine.classList.add('hidden');
        prepLine.classList.remove('is-recovering');
        prepLine.textContent = '';
      }
    }

    const decBar = card.querySelector('.card-decision-bar');
    const dec = char.decision || null;
    if (decBar) {
      if (dec && (dec.duration || 0) > 0) {
        const decRem = Math.max(0, (dec.duration || 0) - (dec.elapsed || 0));
        const decPct = Math.min(100, Math.max(0, ((dec.elapsed || 0) / Math.max(0.05, dec.duration || 0.1)) * 100));
        const decTxt = decBar.querySelector('.decision-status-text');
        const decFill = decBar.querySelector('.decision-progress-fill');
        const dualTag = dec.isDualTrack ? ' • Dual' : '';
        if (decTxt) {
          decTxt.textContent = `OODA ${dec.label || 'Decide'}: ${decRem.toFixed(2)}s (${dec.domainLabel || 'General'}${dualTag})`;
        }
        if (decFill) decFill.style.width = decPct + '%';
        decBar.classList.remove('hidden');
        decBar.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onCancelDecision?.(char.id);
        });
      } else {
        decBar.classList.add('hidden');
      }
    }

    const firstMove = Array.isArray(char.moveQueue) ? (char.moveQueue.at(0) || null) : null;
    const actPaused = Boolean(currentAct && firstMove && isActionPausedByMovement(currentAct, firstMove));
    const decWaitSuffix = dec ? ' [Waiting: Decide]' : '';
    card.querySelector('.status-text').textContent = currentAct
      ? currentAct.label + ': ' + remaining.toFixed(1) + 's remaining' + (actPaused ? ' [Paused: Sprint]' : '') + decWaitSuffix
      : 'Ready / Idle';
    card.querySelector('.queued-count').textContent = char.actionQueue.length > 1 ? '+' + (char.actionQueue.length - 1) + ' queued' : '';
    const actFill = card.querySelector('.action-progress-fill') || card.querySelector('.card-action-status + .progress-track .progress-fill');
    if (actFill) actFill.style.width = pct + '%';

    const mvBar = card.querySelector('.card-move-status');
    const mvText = card.querySelector('.move-status-text');
    const mvQ = card.querySelector('.move-queued-count');
    const mvFill = card.querySelector('.move-progress-fill');
    const moveQueue = Array.isArray(char.moveQueue) ? char.moveQueue : [];
    const curMove = moveQueue.at(0) || null;
    if (mvBar && mvText && mvQ && mvFill) {
      mvBar.classList.toggle('is-moving', Boolean(curMove));
      if (!curMove) {
        mvText.textContent = 'Move: Idle';
        mvQ.textContent = '';
        mvFill.style.width = '0%';
      } else {
        const terrainFeatures = db.map?.terrainFeatures || [];
        const mvPaused = isMovementPausedByAction(curMove, currentAct) || (curMove.type === 'waypoint' && !caps.canMove);
        const remSec = getCombatantMoveRemainingSec(char, caps, curMove, terrainFeatures);
        let mvPct = 0;
        if (curMove.type === 'waypoint') {
          const paceLbl = MOVE_PACE_PRESETS[curMove.pace]?.shortLabel || 'Move';
          const spdMs = computeCombatantMoveSpeedMs(char, curMove.pace, caps, terrainFeatures);
          const pos = char.pos || { xM: 0, yM: 0 };
          const remDist = Math.hypot((curMove.targetX ?? pos.xM) - pos.xM, (curMove.targetY ?? pos.yM) - pos.yM);
          const totalD = Math.max(0.05, curMove.totalDistM || ((curMove.coveredM || 0) + remDist));
          mvPct = Math.min(100, Math.max(0, (1 - remDist / totalD) * 100));
          const etaPart = Number.isFinite(remSec) ? `${remSec.toFixed(1)}s` : `${remDist.toFixed(1)}m`;
          mvText.textContent = `${paceLbl} → (${curMove.targetX.toFixed(1)}, ${curMove.targetY.toFixed(1)}): ${etaPart} @ ${spdMs.toFixed(1)}m/s` + (mvPaused ? ' [Paused]' : '') + decWaitSuffix;
        } else {
          const mvRem = Math.max(0, (curMove.duration || 0.5) - (curMove.elapsed || 0));
          mvPct = Math.min(100, ((curMove.elapsed || 0) / Math.max(0.1, curMove.duration || 0.5)) * 100);
          mvText.textContent = `${curMove.label}: ${mvRem.toFixed(1)}s` + (mvPaused ? ' [Paused]' : '') + decWaitSuffix;
        }
        mvQ.textContent = moveQueue.length > 1 ? '+' + (moveQueue.length - 1) + ' queued' : '';
        mvFill.style.width = mvPct + '%';
      }
    }

    const simpleCond = card.querySelector('.card-simple-cond');
    if (simpleCond && condBadge) {
      simpleCond.textContent = condBadge.textContent;
      simpleCond.classList.remove('is-healthy', 'is-impaired', 'is-stunned', 'is-unconscious', 'is-dead');
      if (med.consciousness === 'dead') simpleCond.classList.add('is-dead');
      else if (med.consciousness === 'unconscious') simpleCond.classList.add('is-unconscious');
      else if (med.consciousness === 'stunned') simpleCond.classList.add('is-stunned');
      else if (caps.isImpaired) simpleCond.classList.add('is-impaired');
      else simpleCond.classList.add('is-healthy');
    }
    const simpleStam = card.querySelector('.card-simple-stam');
    if (simpleStam) {
      const fatS = caps.fatigue?.fatigue || med.fatigue || { aerobicFatiguePct: 0 };
      const stamS = Math.round(Math.max(0, 100 - (fatS.aerobicFatiguePct || 0)));
      simpleStam.textContent = med.consciousness === 'dead' ? '0%' : `${stamS}%`;
    }
    const simpleAmmo = card.querySelector('.card-simple-ammo');
    if (simpleAmmo) {
      if (spSpec.canShoot && weapon) {
        const capS = Number.isFinite(weapon.magCapacity) && weapon.magCapacity >= 0 ? Math.round(weapon.magCapacity) : 30;
        const remS = Number.isFinite(char.ammoInMag) ? Math.max(0, Math.round(char.ammoInMag)) : capS;
        const glNote = launcherSetup?.isUnderbarrel
          ? ` • GL ${Number.isFinite(char.glRoundsLeft) ? Math.max(0, Math.round(char.glRoundsLeft)) : launcherSetup.magCapacity}/${launcherSetup.magCapacity}`
          : '';
        simpleAmmo.textContent = `${remS} / ${capS}${glNote}`;
      } else {
        simpleAmmo.textContent = meleeWpn ? (meleeWpn.name.split(' ')[0] || 'Melee') : 'Melee';
      }
    }

    const mvWrap = card.querySelector('.card-move-wrap');
    if (mvWrap) mvWrap.classList.toggle('hidden', !curMove);

    card.querySelector('.btn-add-act').addEventListener('click', () => callbacks.onOpenActionModal(char.id));
    card.querySelector('.btn-add-move')?.addEventListener('click', () => callbacks.onOpenMoveModal?.(char.id));

    const shooterBtn = card.querySelector('[data-role="shooter"]');
    const targetBtn = card.querySelector('[data-role="target"]');
    if (isShooter) shooterBtn.classList.add('active-shooter');
    if (isTarget) targetBtn.classList.add('active-target');
    shooterBtn.addEventListener('click', () => callbacks.onSelectRole('shooter', char.id));
    targetBtn.addEventListener('click', () => callbacks.onSelectRole('target', char.id));

    listEl.appendChild(frag);
  });
}

export function renderTimeline(db, callbacks) {
  const container = document.getElementById('timeline-swimlanes');
  const summary = document.getElementById('timeline-summary');
  const rowTpl = document.getElementById('tpl-swimlane-row');
  const chipTpl = document.getElementById('tpl-action-chip');

  const flyingExplosives = (db.map?.activeExplosives || []).filter((e) => e.status !== 'detonated' && e.status !== 'dud');
  const flyingBullets = (db.map?.activeBullets || []).filter((b) => b.status === 'flying');
  const inFlightCount = flyingExplosives.length + flyingBullets.length;
  const totalActions = db.combatants.reduce((acc, c) => acc + c.actionQueue.length, 0);
  const totalMoves = db.combatants.reduce((acc, c) => acc + (Array.isArray(c.moveQueue) ? c.moveQueue.length : 0), 0);
  const totalQueued = totalActions + totalMoves;

  if (totalQueued > 0 && inFlightCount > 0) {
    summary.textContent = `(${totalActions} act, ${totalMoves} move queued, ${inFlightCount} in flight)`;
  } else if (totalQueued > 0) {
    summary.textContent = `(${totalActions} action${totalActions === 1 ? '' : 's'}, ${totalMoves} move${totalMoves === 1 ? '' : 's'} queued)`;
  } else if (inFlightCount > 0) {
    summary.textContent = '(' + inFlightCount + ' projectile' + (inFlightCount > 1 ? 's' : '') + ' in flight)';
  } else {
    summary.textContent = '(No queued actions)';
  }

  container.replaceChildren();

  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    const moveQueue = Array.isArray(char.moveQueue) ? char.moveQueue : [];
    const firstMove = moveQueue.at(0) || null;
    const firstAct = char.actionQueue.at(0) || null;

    const rowFrag = rowTpl.content.cloneNode(true);
    const laneNameEl = rowFrag.querySelector('.lane-name');
    laneNameEl.textContent = char.name;
    laneNameEl.classList.toggle('is-selected', char.id === db.map?.selectedCombatantId);
    laneNameEl.addEventListener('click', () => callbacks.onSelectCombatant?.(char.id));
    rowFrag.querySelector('.btn-lane-add').addEventListener('click', () => callbacks.onOpenActionModal(char.id));
    rowFrag.querySelector('.btn-lane-add-move')?.addEventListener('click', () => callbacks.onOpenMoveModal?.(char.id));

    const decSubrow = rowFrag.querySelector('.swimlane-subrow-decision');
    const decTrackDiv = rowFrag.querySelector('.swimlane-track-decision');
    const dec = char.decision || null;
    if (decSubrow && decTrackDiv) {
      if (dec && (dec.duration || 0) > 0) {
        decSubrow.classList.remove('hidden');
        const decRem = Math.max(0, (dec.duration || 0) - (dec.elapsed || 0));
        const chipFrag = chipTpl.content.cloneNode(true);
        const chip = chipFrag.querySelector('.action-chip');
        chip.classList.add('is-decision', 'active-first');
        const dualTag = dec.isDualTrack ? ' • Dual-Track' : '';
        chip.querySelector('.chip-label').textContent = `${dec.label || 'Decide'} (${decRem.toFixed(2)}s • ${dec.domainLabel || 'General'} S${Number(dec.skillUsed || 0).toFixed(1)}${dualTag})`;
        chip.title = 'OODA Decision Gate — click to cancel / skip decision delay';
        chip.addEventListener('click', () => callbacks.onCancelDecision?.(char.id));
        decTrackDiv.appendChild(chipFrag);
      } else {
        decSubrow.classList.add('hidden');
      }
    }

    const actTrackDiv = rowFrag.querySelector('.swimlane-track-actions');
    if (char.actionQueue.length === 0) {
      const emptyMsg = document.createElement('span');
      emptyMsg.className = 'muted-text';
      emptyMsg.textContent = 'Idle';
      actTrackDiv.appendChild(emptyMsg);
    } else {
      char.actionQueue.forEach((act, idx) => {
        const rem = Math.max(0, act.duration - act.elapsed);
        const spd = getActionSpeedForItem(caps, act);
        const paused = idx === 0 && isActionPausedByMovement(act, firstMove);
        const waitingDec = idx === 0 && Boolean(dec);
        const chipFrag = chipTpl.content.cloneNode(true);
        const chip = chipFrag.querySelector('.action-chip');
        if (idx === 0 && !dec) chip.classList.add('active-first');
        if (paused || waitingDec) chip.classList.add('is-paused');
        chip.querySelector('.chip-label').textContent = act.label + ' (' + rem.toFixed(1) + 's)' + (paused ? ' [Paused]' : '') + (waitingDec ? ' [Waiting]' : '');
        if (spd > 0) {
          const effSec = (rem / spd).toFixed(2);
          chip.title = `Click to remove • Effective rate ${Math.round(spd * 100)}% (~${effSec}s clock)`;
        }
        chip.addEventListener('click', () => callbacks.onRemoveAction(char.id, act.id));
        actTrackDiv.appendChild(chipFrag);
      });
    }

    const mvTrackDiv = rowFrag.querySelector('.swimlane-track-move');
    if (mvTrackDiv) {
      if (moveQueue.length === 0) {
        const emptyMsg = document.createElement('span');
        emptyMsg.className = 'muted-text';
        emptyMsg.textContent = 'Stationary — use Queue Move tool or + Move';
        mvTrackDiv.appendChild(emptyMsg);
      } else {
        let prevX = char.pos?.xM || 0;
        let prevY = char.pos?.yM || 0;
        moveQueue.forEach((mv, idx) => {
          const paused = idx === 0 && (isMovementPausedByAction(mv, firstAct) || (mv.type === 'waypoint' && !caps.canMove));
          const waitingDec = idx === 0 && Boolean(dec);
          const chipFrag = chipTpl.content.cloneNode(true);
          const chip = chipFrag.querySelector('.action-chip');
          chip.classList.add('is-move-chip');
          if (idx === 0 && !dec) chip.classList.add('active-first');
          if (paused || waitingDec) chip.classList.add('is-paused');

          let labelTxt = mv.label || 'Move';
          if (mv.type === 'waypoint') {
            const paceLbl = MOVE_PACE_PRESETS[mv.pace]?.shortLabel || 'Move';
            const spdMs = computeCombatantMoveSpeedMs(char, mv.pace, caps, db.map?.terrainFeatures || []);
            const distM = Math.hypot((mv.targetX ?? prevX) - prevX, (mv.targetY ?? prevY) - prevY);
            const eta = spdMs > 0.05 ? (distM / spdMs).toFixed(1) + 's' : 'Blocked';
            labelTxt = `${paceLbl} → (${mv.targetX.toFixed(1)}, ${mv.targetY.toFixed(1)}) [${distM.toFixed(1)}m / ${eta}]`;
            prevX = mv.targetX;
            prevY = mv.targetY;
          } else {
            const rem = Math.max(0, (mv.duration || 0.5) - (mv.elapsed || 0)).toFixed(1);
            labelTxt = `${mv.label} (${rem}s)`;
          }
          if (paused) labelTxt += ' [Paused]';
          if (waitingDec) labelTxt += ' [Waiting]';
          chip.querySelector('.chip-label').textContent = labelTxt;
          chip.addEventListener('click', () => callbacks.onRemoveMoveAction?.(char.id, mv.id));
          mvTrackDiv.appendChild(chipFrag);
        });
      }
    }

    container.appendChild(rowFrag);
  });

  if (inFlightCount > 0) {
    const rowFrag = rowTpl.content.cloneNode(true);
    rowFrag.querySelector('.lane-name').textContent = 'In-Flight Projectiles';
    rowFrag.querySelector('.btn-lane-add')?.classList.add('hidden');
    rowFrag.querySelector('.btn-lane-add-move')?.classList.add('hidden');
    rowFrag.querySelector('.swimlane-subrow-move')?.classList.add('hidden');
    const actTag = rowFrag.querySelector('.swimlane-tag');
    if (actTag) actTag.textContent = 'Flight';

    const trackDiv = rowFrag.querySelector('.swimlane-track-actions');
    flyingExplosives.forEach((exp) => {
      const rem = Math.max(0, (exp.fuseSec || 0) - (exp.elapsedSec || 0)).toFixed(1);
      const chipFrag = chipTpl.content.cloneNode(true);
      const chip = chipFrag.querySelector('.action-chip');
      chip.classList.add('is-grenade');
      const phase = exp.status === 'flying' ? 'Flying' : 'Armed';
      const shortName = (exp.name || 'Grenade').split(' (')[0];
      chip.querySelector('.chip-label').textContent = shortName + ' [' + phase + '] (T-' + rem + 's)';
      chip.addEventListener('click', () => callbacks.onRemoveExplosive?.(exp.id));
      trackDiv.appendChild(chipFrag);
    });
    flyingBullets.forEach((b) => {
      const rem = Math.max(0, (b.impactTimeSec || 0) - (b.elapsedSec || 0)).toFixed(2);
      const chipFrag = chipTpl.content.cloneNode(true);
      const chip = chipFrag.querySelector('.action-chip');
      chip.classList.add('is-bullet');
      const shortName = (b.label || 'Bullet').split(' (')[0];
      chip.querySelector('.chip-label').textContent = shortName + ' → ' + b.targetName + ' (T-' + rem + 's)';
      chip.addEventListener('click', () => callbacks.onRemoveBullet?.(b.id));
      trackDiv.appendChild(chipFrag);
    });

    container.appendChild(rowFrag);
  }
}
const SVG_NS = 'http://www.w3.org/2000/svg';

const ZONE_PRIORITY = [
  'Head / Cranium',
  'Neck',
  'Thorax (Center Mass)',
  'Thorax / Shoulders',
  'Upper Thorax / Shoulders',
  'Abdomen / Pelvis',
  'Pelvis / Legs',
  'Legs',
  'Legs (Crouched)',
  'Arms / Weapon'
];

const AIM_PRESET_ZONES = {
  center_mass: ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'],
  head: ['Head / Cranium'],
  neck: ['Neck', 'Head / Cranium'],
  pelvis: ['Abdomen / Pelvis', 'Pelvis / Legs', 'Upper Thorax / Shoulders']
};

const targetViewState = {
  svgEl: null,
  scale: 1,
  previewEl: null,
  renderSeq: 0,
  directMode: false,
  amputatedLimbs: new Set()
};

function shortHitZoneLabel(zone) {
  if (!zone) return '';
  if (zone.startsWith('Thorax')) return 'Thorax';
  return String(zone).split(' / ')[0].replace(/\s*\([^)]*\)/g, '');
}

function roundTenth(value) {
  return Math.round(value * 10) / 10;
}

function fmtSigned(n, dec = 1) {
  return (n >= 0 ? '+' : '') + n.toFixed(dec);
}

function createSvgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, val]) => el.setAttribute(k, String(val)));
  if (parent) parent.appendChild(el);
  return el;
}

function resolveAmputatedLimbSet(svgEl, amputatedLimbs = null) {
  if (amputatedLimbs instanceof Set) return amputatedLimbs;
  if (Array.isArray(amputatedLimbs) && amputatedLimbs.length > 0) return new Set(amputatedLimbs);
  if (svgEl && svgEl === targetViewState.svgEl && targetViewState.amputatedLimbs?.size > 0) {
    return targetViewState.amputatedLimbs;
  }
  return null;
}

function detectHitZoneFromSvg(svgEl, unscaledX, unscaledY, amputatedLimbs = null) {
  const pt = new DOMPoint(unscaledX, unscaledY);
  const ampSet = resolveAmputatedLimbSet(svgEl, amputatedLimbs);

  const shapes = Array.from(svgEl.querySelectorAll('[data-zone]'));
  for (const zone of ZONE_PRIORITY) {
    for (const shape of shapes) {
      const lKey = shape.getAttribute('data-limb') || null;
      if (lKey && ampSet && ampSet.has(lKey)) continue;
      if (shape.getAttribute('data-zone') === zone && typeof shape.isPointInFill === 'function') {
        if (shape.isPointInFill(pt)) {
          return {
            zone: formatHitZoneLabel(zone, lKey),
            rawZone: zone,
            hitLimb: lKey,
            zoneProfile: {
              depthCm: parseFloat(shape.getAttribute('data-depth-cm')),
              skinCm: parseFloat(shape.getAttribute('data-skin-cm')),
              fillTissue: shape.getAttribute('data-fill-tissue') || 'muscle'
            }
          };
        }
      }
    }
  }
  return { zone: 'Miss', rawZone: 'Miss', hitLimb: null, zoneProfile: null };
}

function detectAnatomyFromSvg(svgEl, unscaledX, unscaledY, amputatedLimbs = null) {
  const pt = new DOMPoint(unscaledX, unscaledY);
  const ampSet = resolveAmputatedLimbSet(svgEl, amputatedLimbs);
  const shapes = Array.from(svgEl.querySelectorAll('[data-layer="anatomy"] [data-organ]'));
  const hits = [];
  const seen = new Set();
  for (const shape of shapes) {
    const lKey = shape.getAttribute('data-limb') || null;
    if (lKey && ampSet && ampSet.has(lKey)) continue;
    if (typeof shape.isPointInFill === 'function' && shape.isPointInFill(pt)) {
      const organ = shape.getAttribute('data-organ');
      const tissue = shape.getAttribute('data-tissue') || 'muscle';
      const zRanges = parseZRangesAttr(shape.getAttribute('data-z-ranges'));
      const key = organ + '|' + tissue + '|' + (shape.getAttribute('data-z-ranges') || '');
      if (organ && !seen.has(key)) {
        seen.add(key);
        hits.push({ organ, tissue, zRanges, limbKey: lKey });
      }
    }
  }
  return hits;
}

function sampleCutSegmentOnSvg(svgEl, centerXCm, centerYCm, swingDir, cutLenCm, scale, amputatedLimbs = null) {
  if (!svgEl || !swingDir || !Number.isFinite(cutLenCm) || cutLenCm <= 1.2) {
    const h = detectHitZoneFromSvg(svgEl, centerXCm / scale, -centerYCm / scale, amputatedLimbs);
    const a = h.zone !== 'Miss' ? detectAnatomyFromSvg(svgEl, centerXCm / scale, -centerYCm / scale, amputatedLimbs) : [];
    return {
      hitZone: h.zone,
      hitLimb: h.hitLimb || null,
      zoneProfile: h.zoneProfile,
      anatomyHits: a,
      zonesCrossed: h.zone !== 'Miss' ? [h.zone] : [],
      onBodySegments: h.zone !== 'Miss' ? [{ x1Cm: centerXCm, y1Cm: centerYCm, x2Cm: centerXCm, y2Cm: centerYCm }] : []
    };
  }

  const samples = 17;
  const zonesSet = new Set();
  const organMap = new Map();
  const pts = [];

  for (let i = 0; i < samples; i++) {
    const u = -0.5 + i / (samples - 1);
    const sxCm = centerXCm + u * cutLenCm * swingDir.dx;
    const syCm = centerYCm + u * cutLenCm * swingDir.dy;
    const hz = detectHitZoneFromSvg(svgEl, sxCm / scale, -syCm / scale, amputatedLimbs);
    const onBody = hz.zone !== 'Miss';
    pts.push({ i, u, sxCm, syCm, onBody, hit: hz });
    if (onBody) {
      zonesSet.add(hz.zone);
      const aHits = detectAnatomyFromSvg(svgEl, sxCm / scale, -syCm / scale, amputatedLimbs);
      aHits.forEach((ah) => {
        const key = ah.organ + '|' + ah.tissue;
        if (!organMap.has(key)) organMap.set(key, ah);
      });
    }
  }

  // Group contiguous on-body sample runs into visual laceration segments
  const onBodySegments = [];
  let curStart = null;
  let prevHit = null;
  pts.forEach((p) => {
    if (p.onBody) {
      if (!curStart) curStart = p;
      prevHit = p;
    } else if (curStart) {
      onBodySegments.push({ x1Cm: curStart.sxCm, y1Cm: curStart.syCm, x2Cm: prevHit.sxCm, y2Cm: prevHit.syCm });
      curStart = null;
      prevHit = null;
    }
  });
  if (curStart && prevHit) {
    onBodySegments.push({ x1Cm: curStart.sxCm, y1Cm: curStart.syCm, x2Cm: prevHit.sxCm, y2Cm: prevHit.syCm });
  }

  // Pick center sample if on body, otherwise nearest on-body sample along the cut
  const centerIdx = Math.floor(samples / 2);
  let primaryPt = pts[centerIdx];
  if (!primaryPt.onBody) {
    let bestDist = Infinity;
    pts.forEach((p) => {
      if (p.onBody && Math.abs(p.u) < bestDist) {
        bestDist = Math.abs(p.u);
        primaryPt = p;
      }
    });
  }

  return {
    hitZone: primaryPt.hit.zone,
    hitLimb: primaryPt.hit.hitLimb || null,
    zoneProfile: primaryPt.hit.zoneProfile,
    anatomyHits: [...organMap.values()],
    zonesCrossed: [...zonesSet],
    onBodySegments
  };
}

function resolvePresetAimPointFromSvg(silhouetteLayer, preset, scale) {
  if (preset === 'origin') {
    return { xCm: 0, yCm: 0 };
  }

  const candidateZones = AIM_PRESET_ZONES[preset];
  if (!candidateZones) {
    return { xCm: 0, yCm: 0 };
  }

  const shapes = Array.from(silhouetteLayer.querySelectorAll('[data-zone]'));
  for (const zone of candidateZones) {
    const matching = shapes.filter((s) => s.getAttribute('data-zone') === zone);
    if (matching.length === 0) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    matching.forEach((shape) => {
      const box = shape.getBBox();
      minX = Math.min(minX, box.x);
      minY = Math.min(minY, box.y);
      maxX = Math.max(maxX, box.x + box.width);
      maxY = Math.max(maxY, box.y + box.height);
    });

    if (Number.isFinite(minX)) {
      return {
        xCm: roundTenth(((minX + maxX) / 2) * scale),
        yCm: roundTenth(-((minY + maxY) / 2) * scale)
      };
    }
  }

  return { xCm: 0, yCm: 0 };
}

function buildReticleGroup(parent, halfSpan, isPreview) {
  const stroke = isPreview ? 'rgba(56, 189, 248, 0.55)' : '#38bdf8';
  const strokeWidth = Math.max(1.2, halfSpan * 0.008);
  const gap = halfSpan * 0.016;
  const arm = halfSpan * 0.09;
  const ringR = halfSpan * 0.045;

  const groupAttrs = { 'pointer-events': 'none' };
  if (isPreview) {
    groupAttrs.display = 'none';
  }
  const g = createSvgEl('g', groupAttrs, parent);

  const ringAttrs = {
    cx: 0,
    cy: 0,
    r: ringR,
    fill: 'none',
    stroke,
    'stroke-width': strokeWidth
  };
  if (isPreview) {
    ringAttrs['stroke-dasharray'] = `${halfSpan * 0.02} ${halfSpan * 0.015}`;
  }
  createSvgEl('circle', ringAttrs, g);

  const segments = [
    [-arm, 0, -gap, 0],
    [gap, 0, arm, 0],
    [0, -arm, 0, -gap],
    [0, gap, 0, arm]
  ];
  segments.forEach(([x1, y1, x2, y2]) => {
    createSvgEl('line', { x1, y1, x2, y2, stroke, 'stroke-width': strokeWidth }, g);
  });

  if (!isPreview) {
    createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(0.8, halfSpan * 0.007), fill: stroke }, g);
  }
  return g;
}

function clientPointToTargetCm(svgEl, clientX, clientY) {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null;
  const svgPt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return {
    xCm: roundTenth(svgPt.x),
    yCm: roundTenth(-svgPt.y)
  };
}

export function bindTargetInteraction(onSelectAimPoint) {
  const container = document.getElementById('target-svg-container');
  const hoverEl = document.getElementById('target-hover-readout');
  if (!container) return;

  container.addEventListener('mousemove', (e) => {
    const { svgEl, scale, previewEl } = targetViewState;
    if (!svgEl) return;
    const pt = clientPointToTargetCm(svgEl, e.clientX, e.clientY);
    if (!pt) return;

    if (previewEl) {
      previewEl.setAttribute('transform', 'translate(' + pt.xCm + ' ' + (-pt.yCm) + ')');
      previewEl.removeAttribute('display');
    }
    if (hoverEl) {
      const amp = targetViewState.amputatedLimbs;
      const { zone } = detectHitZoneFromSvg(svgEl, pt.xCm / scale, -pt.yCm / scale, amp);
      const hits = zone !== 'Miss' ? detectAnatomyFromSvg(svgEl, pt.xCm / scale, -pt.yCm / scale, amp) : [];
      const organNames = [...new Set(hits.map((h) => h.organ))];
      const organStr = organNames.length > 0 ? ' [' + organNames.join(', ') + ']' : '';
      hoverEl.textContent = 'Cursor: (' + fmtSigned(pt.xCm) + ', ' + fmtSigned(pt.yCm) + ') cm • ' + zone + organStr;
    }
  });

  container.addEventListener('mouseleave', () => {
    if (targetViewState.previewEl) {
      targetViewState.previewEl.setAttribute('display', 'none');
    }
    if (hoverEl) {
      hoverEl.textContent = targetViewState.directMode ? 'Click target to place shot' : 'Click target to set aim point';
    }
  });

  container.addEventListener('click', (e) => {
    const { svgEl } = targetViewState;
    if (!svgEl) return;
    const pt = clientPointToTargetCm(svgEl, e.clientX, e.clientY);
    if (!pt) return;
    onSelectAimPoint(pt.xCm, pt.yCm);
  });
}

export function syncAimControls(aimPoint) {
  const presetSel = document.getElementById('aim-preset-select');
  const xInput = document.getElementById('aim-x-input');
  const yInput = document.getElementById('aim-y-input');
  if (!aimPoint) return;

  if (presetSel) {
    presetSel.value = aimPoint.preset || 'center_mass';
  }
  if (xInput && document.activeElement !== xInput) {
    xInput.value = Number(aimPoint.xCm || 0).toFixed(1);
  }
  if (yInput && document.activeElement !== yInput) {
    yInput.value = Number(aimPoint.yCm || 0).toFixed(1);
  }
}

export async function renderTargetSVG(
  coordsInput,
  targetCombatant,
  aspect,
  aimPoint,
  showAnatomy = false,
  directMode = false,
  selectedShotIdx = 0,
  onSelectShot = null,
  patternPois = null,
  meleeOverlay = null,
  targetOptions = null
) {
  const seq = ++targetViewState.renderSeq;
  const container = document.getElementById('target-svg-container');
  const postureBadge = document.getElementById('target-posture-badge');
  const stanceSelect = document.getElementById('target-stance-select');
  const simMode = targetOptions?.simMode || (meleeOverlay && !directMode ? 'melee' : 'full');
  const spSpec = getSpeciesSpec(targetCombatant);
  const silKey = resolveSilhouetteKey({
    combatant: targetCombatant,
    simMode,
    meleeWeapons: targetOptions?.meleeWeapons || cachedMeleeWeaponsRef
  });
  const heightCm = targetCombatant && Number.isFinite(targetCombatant.heightCm) ? targetCombatant.heightCm : spSpec.refHeightCm;
  const scale = getCombatantScale(targetCombatant);
  const viewAspect = aspect || 'front';

  if (postureBadge) {
    postureBadge.textContent = silKey.stanceLabel + ' (' + Math.round(heightCm) + 'cm)';
  }
  if (stanceSelect) {
    if (stanceSelect.options.length === 0) {
      Object.entries(HUMAN_STANCE_PRESETS).forEach(([k, s]) => stanceSelect.add(new Option(s.label, k)));
    }
    stanceSelect.classList.toggle('hidden', spSpec.isAnimal);
    if (!spSpec.isAnimal && targetCombatant && document.activeElement !== stanceSelect) {
      stanceSelect.value = targetCombatant.stance || 'auto';
    }
  }

  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.classList.toggle('show-anatomy', Boolean(showAnatomy));
  const gridLayer = createSvgEl('g', {}, svgEl);
  const silhouetteLayer = createSvgEl(
    'g',
    { class: 'silhouette-layer', transform: 'scale(' + scale + ')', fill: '#3b4654', stroke: '#68788c', 'stroke-width': '1.2', opacity: '0.9' },
    svgEl
  );
  const overlayLayer = createSvgEl('g', {}, svgEl);

  const innerSvg = await loadSilhouetteSvg(silKey.pathPrefix, viewAspect);
  if (seq !== targetViewState.renderSeq) return null;
  silhouetteLayer.innerHTML = innerSvg;
  container.replaceChildren(svgEl);

  const amputatedLimbs = new Set(targetCombatant?.medical?.amputatedLimbs || []);
  targetViewState.amputatedLimbs = amputatedLimbs;
  const stumpAnchors = new Map();
  if (amputatedLimbs.size > 0) {
    silhouetteLayer.querySelectorAll('[data-limb]').forEach((el) => {
      const lKey = el.getAttribute('data-limb');
      if (!lKey || !amputatedLimbs.has(lKey)) return;
      el.setAttribute('display', 'none');
      const rawStump = el.getAttribute('data-stump');
      if (rawStump && !stumpAnchors.has(lKey)) {
        const parts = rawStump.split(',').map((s) => parseFloat(s.trim()));
        if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
          stumpAnchors.set(lKey, { x: parts[0] * scale, y: parts[1] * scale, label: getLimbLabel(lKey) });
        }
      }
    });
  }

  const resolvedAim = directMode
    ? { xCm: 0, yCm: 0 }
    : (aimPoint && aimPoint.preset && aimPoint.preset !== 'custom'
        ? resolvePresetAimPointFromSvg(silhouetteLayer, aimPoint.preset, scale)
        : {
            xCm: aimPoint && Number.isFinite(aimPoint.xCm) ? aimPoint.xCm : 0,
            yCm: aimPoint && Number.isFinite(aimPoint.yCm) ? aimPoint.yCm : 0
          });

  const rawList = !coordsInput ? [] : (Array.isArray(coordsInput) ? coordsInput : [coordsInput]);
  const coordsList = rawList.filter((c) => c && Number.isFinite(c.xCm) && Number.isFinite(c.yCm));

  let maxImpactSpan = 0;
  const shotPositions = coordsList.map((c) => {
    const ix = resolvedAim.xCm + c.xCm;
    const iy = resolvedAim.yCm + c.yCm;
    maxImpactSpan = Math.max(maxImpactSpan, Math.abs(ix) + 35, Math.abs(iy) + 35);
    return { relX: c.xCm, relY: c.yCm, impactXCm: ix, impactYCm: iy };
  });

  const minSpan = (spSpec.key === 'horse' || (spSpec.key === 'bear' && silKey.posture === 'Reared')) ? 140 : 110;
  const maxOffset = Math.max(
    minSpan,
    Math.abs(resolvedAim.xCm) + 35,
    Math.abs(resolvedAim.yCm) + 35,
    maxImpactSpan
  );
  const halfSpan = Math.ceil(maxOffset / 50) * 50;
  const step = halfSpan <= 150 ? 50 : halfSpan <= 350 ? 100 : 250;
  svgEl.setAttribute('viewBox', (-halfSpan) + ' ' + (-halfSpan) + ' ' + (halfSpan * 2) + ' ' + (halfSpan * 2));

  for (let v = -halfSpan; v <= halfSpan; v += step) {
    const isAxis = v === 0;
    const stroke = isAxis ? '#374151' : '#1e2530';
    const width = isAxis ? 1.4 : 1;
    createSvgEl('line', { x1: v, y1: -halfSpan, x2: v, y2: halfSpan, stroke, 'stroke-width': width }, gridLayer);
    createSvgEl('line', { x1: -halfSpan, y1: v, x2: halfSpan, y2: v, stroke, 'stroke-width': width }, gridLayer);
    if (v !== 0 && Math.abs(v) < halfSpan) {
      const tx = createSvgEl('text', {
        x: v,
        y: halfSpan - 6,
        fill: '#6e7681',
        'font-size': halfSpan * 0.065,
        'text-anchor': 'middle',
        'font-family': 'monospace'
      }, gridLayer);
      tx.textContent = String(v);
      const ty = createSvgEl('text', {
        x: -halfSpan + 6,
        y: -v + 3,
        fill: '#6e7681',
        'font-size': halfSpan * 0.065,
        'text-anchor': 'start',
        'font-family': 'monospace'
      }, gridLayer);
      ty.textContent = String(v);
    }
  }

  const safeIdx = Math.min(Math.max(0, selectedShotIdx), Math.max(0, shotPositions.length - 1));
  const hasPatterns = Array.isArray(patternPois) && patternPois.length > 0;
  if (hasPatterns) {
    if (patternPois.length > 1) {
      const poiPts = patternPois
        .map((p) => (resolvedAim.xCm + p.xCm) + ',' + (-(resolvedAim.yCm + p.yCm)))
        .join(' ');
      createSvgEl('polyline', {
        points: poiPts,
        fill: 'none',
        stroke: 'rgba(217, 155, 56, 0.5)',
        'stroke-width': Math.max(1, halfSpan * 0.007),
        'stroke-dasharray': `${halfSpan * 0.025} ${halfSpan * 0.018}`,
        'pointer-events': 'none'
      }, overlayLayer);
    }
    patternPois.forEach((poi) => {
      const px = resolvedAim.xCm + poi.xCm;
      const py = -(resolvedAim.yCm + poi.yCm);
      const r70 = Math.max(2, (poi.patternSigmaCm || 0) * 1.515);
      createSvgEl('circle', {
        cx: px,
        cy: py,
        r: r70,
        fill: 'none',
        stroke: 'rgba(217, 155, 56, 0.38)',
        'stroke-width': Math.max(1, halfSpan * 0.006),
        'stroke-dasharray': `${halfSpan * 0.03} ${halfSpan * 0.02}`,
        'pointer-events': 'none'
      }, overlayLayer);
      const arm = halfSpan * 0.028;
      createSvgEl('line', { x1: px - arm, y1: py, x2: px + arm, y2: py, stroke: 'rgba(217, 155, 56, 0.65)', 'stroke-width': Math.max(1, halfSpan * 0.006), 'pointer-events': 'none' }, overlayLayer);
      createSvgEl('line', { x1: px, y1: py - arm, x2: px, y2: py + arm, stroke: 'rgba(217, 155, 56, 0.65)', 'stroke-width': Math.max(1, halfSpan * 0.006), 'pointer-events': 'none' }, overlayLayer);
    });
  } else if (!directMode && shotPositions.length === 1 && Math.hypot(shotPositions[0].relX, shotPositions[0].relY) > 2) {
    const isRedir = Boolean(meleeOverlay?.redirected);
    createSvgEl('line', {
      x1: resolvedAim.xCm,
      y1: -resolvedAim.yCm,
      x2: shotPositions[0].impactXCm,
      y2: -shotPositions[0].impactYCm,
      stroke: isRedir ? '#38bdf8' : 'rgba(230, 237, 243, 0.25)',
      'stroke-width': isRedir ? Math.max(1.5, halfSpan * 0.01) : Math.max(1, halfSpan * 0.006),
      'stroke-dasharray': `${halfSpan * 0.02} ${halfSpan * 0.015}`,
      'pointer-events': 'none'
    }, overlayLayer);
  } else if (shotPositions.length > 1) {
    const pts = shotPositions.map((p) => p.impactXCm + ',' + (-p.impactYCm)).join(' ');
    createSvgEl('polyline', {
      points: pts,
      fill: 'none',
      stroke: 'rgba(217, 155, 56, 0.45)',
      'stroke-width': Math.max(1, halfSpan * 0.007),
      'stroke-dasharray': `${halfSpan * 0.025} ${halfSpan * 0.018}`,
      'pointer-events': 'none'
    }, overlayLayer);
  }

  const previewEl = buildReticleGroup(overlayLayer, halfSpan, true);
  if (!directMode) {
    const reticleEl = buildReticleGroup(overlayLayer, halfSpan, false);
    reticleEl.setAttribute('transform', 'translate(' + resolvedAim.xCm + ' ' + (-resolvedAim.yCm) + ')');
  }

  if (meleeOverlay && meleeOverlay.swingDir) {
    const sd = meleeOverlay.swingDir;
    const ax = resolvedAim.xCm;
    const ay = -resolvedAim.yCm;
    const halfLen = 28;
    const x1 = ax - sd.dx * halfLen;
    const y1 = ay + sd.dy * halfLen;
    const x2 = ax + sd.dx * halfLen;
    const y2 = ay - sd.dy * halfLen;
    createSvgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: '#f0ad4e',
      'stroke-width': Math.max(1.8, halfSpan * 0.012),
      'stroke-dasharray': `${halfSpan * 0.03} ${halfSpan * 0.018}`,
      'pointer-events': 'none'
    }, overlayLayer);
    const arrowLen = 7;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const a1x = x2 - arrowLen * Math.cos(ang - 0.5);
    const a1y = y2 - arrowLen * Math.sin(ang - 0.5);
    const a2x = x2 - arrowLen * Math.cos(ang + 0.5);
    const a2y = y2 - arrowLen * Math.sin(ang + 0.5);
    createSvgEl('polygon', {
      points: `${x2.toFixed(1)},${y2.toFixed(1)} ${a1x.toFixed(1)},${a1y.toFixed(1)} ${a2x.toFixed(1)},${a2y.toFixed(1)}`,
      fill: '#f0ad4e',
      'pointer-events': 'none'
    }, overlayLayer);
  }

  const cutSpec = meleeOverlay?.cutSpec || null;
  const bluntSpec = meleeOverlay?.bluntSpec || null;
  const burnSpec = meleeOverlay?.burnSpec || null;

  // Preview slash bar when aiming a cut (before click / before strike)
  if (cutSpec && cutSpec.lenCm > 1.2 && meleeOverlay?.swingDir && shotPositions.length === 0) {
    const sd = meleeOverlay.swingDir;
    const cl = cutSpec.lenCm;
    const ax = resolvedAim.xCm;
    const ay = -resolvedAim.yCm;
    const x1 = ax - (cl * 0.5) * sd.dx;
    const y1 = ay + (cl * 0.5) * sd.dy;
    const x2 = ax + (cl * 0.5) * sd.dx;
    const y2 = ay - (cl * 0.5) * sd.dy;
    createSvgEl('line', {
      x1,
      y1,
      x2,
      y2,
      stroke: '#ff807c',
      'stroke-width': Math.max(2.6, halfSpan * 0.018),
      'stroke-linecap': 'round',
      'stroke-opacity': '0.75',
      'pointer-events': 'none'
    }, overlayLayer);
    const px = -sd.dy * 2.5;
    const py = -sd.dx * 2.5;
    createSvgEl('line', { x1: x1 - px, y1: y1 - py, x2: x1 + px, y2: y1 + py, stroke: '#fde047', 'stroke-width': 1.4, 'pointer-events': 'none' }, overlayLayer);
    createSvgEl('line', { x1: x2 - px, y1: y2 - py, x2: x2 + px, y2: y2 + py, stroke: '#fde047', 'stroke-width': 1.4, 'pointer-events': 'none' }, overlayLayer);
    const lbl = createSvgEl('text', {
      x: ax + 4,
      y: ay - 8,
      fill: '#fde047',
      'font-size': halfSpan * 0.062,
      'font-weight': '700',
      'font-family': 'monospace',
      'pointer-events': 'none'
    }, overlayLayer);
    lbl.textContent = cl.toFixed(0) + ' cm Cut Path';
  }

  const shotInfos = shotPositions.map((pos) => {
    if (cutSpec && cutSpec.lenCm > 1.2 && meleeOverlay?.swingDir) {
      const cutSample = sampleCutSegmentOnSvg(svgEl, pos.impactXCm, pos.impactYCm, meleeOverlay.swingDir, cutSpec.lenCm, scale, amputatedLimbs);
      return {
        hitZone: cutSample.hitZone,
        hitLimb: cutSample.hitLimb || null,
        zoneProfile: cutSample.zoneProfile,
        anatomyHits: cutSample.anatomyHits,
        zonesCrossed: cutSample.zonesCrossed,
        onBodySegments: cutSample.onBodySegments,
        impactXCm: pos.impactXCm,
        impactYCm: pos.impactYCm,
        marker: null
      };
    }
    const hitInfo = detectHitZoneFromSvg(svgEl, pos.impactXCm / scale, -pos.impactYCm / scale, amputatedLimbs);
    const hitZone = hitInfo.zone;
    const hitLimb = hitInfo.hitLimb || null;
    const zoneProfile = hitInfo.zoneProfile;
    const anatomyHits = hitZone !== 'Miss' ? detectAnatomyFromSvg(svgEl, pos.impactXCm / scale, -pos.impactYCm / scale, amputatedLimbs) : [];
    return {
      hitZone,
      hitLimb,
      zoneProfile,
      anatomyHits,
      zonesCrossed: hitZone !== 'Miss' ? [hitZone] : [],
      onBodySegments: [],
      impactXCm: pos.impactXCm,
      impactYCm: pos.impactYCm,
      marker: null
    };
  });

  if (stumpAnchors.size > 0) {
    const sr = Math.max(2.6, 3.6 * scale);
    const xArm = sr * 0.6;
    stumpAnchors.forEach((st) => {
      createSvgEl('circle', {
        cx: st.x,
        cy: st.y,
        r: sr,
        fill: '#7f1d1d',
        'fill-opacity': '0.92',
        stroke: '#ef4444',
        'stroke-width': Math.max(1.2, 1.5 * scale),
        'pointer-events': 'none'
      }, overlayLayer);
      createSvgEl('line', {
        x1: st.x - xArm,
        y1: st.y - xArm,
        x2: st.x + xArm,
        y2: st.y + xArm,
        stroke: '#fca5a5',
        'stroke-width': Math.max(1.0, 1.2 * scale),
        'pointer-events': 'none'
      }, overlayLayer);
      createSvgEl('line', {
        x1: st.x - xArm,
        y1: st.y + xArm,
        x2: st.x + xArm,
        y2: st.y - xArm,
        stroke: '#fca5a5',
        'stroke-width': Math.max(1.0, 1.2 * scale),
        'pointer-events': 'none'
      }, overlayLayer);
    });
  }

  // Render body-clipped thermal burn area overlay now that struck zone(s) are known
  if (burnSpec) {
    const resolvedBurnZone = burnSpec.hitZone || shotInfos[0]?.hitZone || 'Thorax (Center Mass)';
    const covMode = burnSpec.coverageMode || 'region';
    const bTbsa = Number(burnSpec.tbsaPct ?? computeZoneBurnTbsa(resolvedBurnZone, covMode, burnSpec.customTbsaPct));
    const stats = computeBurnAreaStats(bTbsa, targetCombatant);
    const bArea = Number(burnSpec.burnAreaCm2 || stats.burnAreaCm2);
    const bRad = Math.max(2.5, Number(burnSpec.patchRadiusCm || stats.burnPatchRadiusCm || 8));
    const bCx = Number.isFinite(burnSpec.impactXCm) ? burnSpec.impactXCm : (shotPositions[0]?.impactXCm ?? 0);
    const bCy = Number.isFinite(burnSpec.impactYCm) ? burnSpec.impactYCm : (shotPositions[0]?.impactYCm ?? 33);

    if (resolvedBurnZone !== 'Miss' || covMode === 'whole_facing' || covMode === 'custom') {
      const clipId = 'target-sil-clip-' + seq;
      const defs = createSvgEl('defs', {}, svgEl);
      const clipPath = createSvgEl('clipPath', { id: clipId }, defs);
      const clipScaleG = createSvgEl('g', { transform: 'scale(' + scale + ')' }, clipPath);
      silhouetteLayer.querySelectorAll('[data-zone]').forEach((sh) => {
        const lKey = sh.getAttribute('data-limb');
        if (lKey && amputatedLimbs.has(lKey)) return;
        clipScaleG.appendChild(sh.cloneNode(false));
      });

      const isShieldedBurn = burnSpec.stoppedBy === 'armor' && (burnSpec.degree || 0) === 0;
      const burnFill = isShieldedBurn ? '#3fb950' : (burnSpec.degree >= 3 ? '#dc2626' : '#f97316');
      const burnStroke = isShieldedBurn ? '#3fb950' : '#fb923c';
      const burnLayer = createSvgEl('g', { 'clip-path': 'url(#' + clipId + ')', 'pointer-events': 'none' }, overlayLayer);

      if (covMode === 'whole_facing' || bTbsa >= 22) {
        const wholeGroup = createSvgEl('g', { transform: 'scale(' + scale + ')' }, burnLayer);
        silhouetteLayer.querySelectorAll('[data-zone]').forEach((sh) => {
          const lKey = sh.getAttribute('data-limb');
          if (lKey && amputatedLimbs.has(lKey)) return;
          const cl = sh.cloneNode(false);
          cl.setAttribute('fill', burnFill);
          cl.setAttribute('fill-opacity', burnSpec.preview ? '0.22' : (burnSpec.degree >= 3 ? '0.56' : '0.42'));
          cl.setAttribute('stroke', '#fde047');
          cl.setAttribute('stroke-width', '1.4');
          wholeGroup.appendChild(cl);
        });
      } else if (covMode === 'aspect' && resolvedBurnZone !== 'Miss') {
        const aspectGroup = createSvgEl('g', { transform: 'scale(' + scale + ')' }, burnLayer);
        silhouetteLayer.querySelectorAll('[data-zone]').forEach((sh) => {
          const lKey = sh.getAttribute('data-limb') || null;
          if (lKey && amputatedLimbs.has(lKey)) return;
          const rawZ = sh.getAttribute('data-zone');
          const fmtZ = formatHitZoneLabel(rawZ, lKey);
          if (rawZ === resolvedBurnZone || fmtZ === resolvedBurnZone) {
            const cl = sh.cloneNode(false);
            cl.setAttribute('fill', burnFill);
            cl.setAttribute('fill-opacity', burnSpec.preview ? '0.28' : '0.58');
            cl.setAttribute('stroke', '#fde047');
            cl.setAttribute('stroke-width', '1.6');
            aspectGroup.appendChild(cl);
          }
        });
      } else {
        createSvgEl('circle', {
          cx: bCx,
          cy: -bCy,
          r: bRad,
          fill: burnFill,
          'fill-opacity': burnSpec.preview ? '0.24' : '0.52'
        }, burnLayer);
      }

      if (covMode !== 'whole_facing' && bTbsa < 22 && covMode !== 'aspect') {
        createSvgEl('circle', {
          cx: bCx,
          cy: -bCy,
          r: bRad,
          fill: 'none',
          stroke: burnStroke,
          'stroke-width': Math.max(1.3, halfSpan * 0.009),
          'stroke-dasharray': burnSpec.preview ? `${halfSpan * 0.03} ${halfSpan * 0.02}` : 'none',
          'pointer-events': 'none'
        }, overlayLayer);
      }

      const burnTag = createSvgEl('text', {
        x: Math.min(halfSpan - 8, Math.max(-halfSpan + 8, bCx + (covMode === 'whole_facing' || covMode === 'aspect' ? 22 : bRad + 5))),
        y: Math.max(-halfSpan + 14, -bCy - (covMode === 'whole_facing' ? 35 : 4)),
        fill: isShieldedBurn ? '#9be9a8' : '#fde047',
        'font-size': halfSpan * 0.062,
        'font-weight': '700',
        'font-family': 'monospace',
        'pointer-events': 'none'
      }, overlayLayer);
      burnTag.textContent = bTbsa > 0 ? (bTbsa.toFixed(1) + '% TBSA (~' + bArea + ' cm²)') : 'Thermal Shielded';
    }
  }

  // Render non-selected shots first, then selected shot on top so labels remain legible
  const drawOrder = shotInfos.map((_, i) => i).filter((i) => i !== safeIdx);
  if (shotInfos.length > 0) drawOrder.push(safeIdx);

  const showNumbers = shotInfos.length > 1 && shotInfos.length <= 16;
  const isDense = shotInfos.length > 40;

  drawOrder.forEach((idx) => {
    const info = shotInfos[idx];
    const isMulti = shotInfos.length > 1;
    const isSelected = isMulti && idx === safeIdx;
    const dotColor = info.hitZone !== 'Miss' ? '#ff4d4d' : '#f0ad4e';
    const g = createSvgEl('g', {
      class: 'target-shot-marker',
      'data-shot-idx': String(idx),
      style: isMulti ? 'cursor:pointer;' : 'pointer-events:none;'
    }, overlayLayer);

    if (isMulti) {
      g.addEventListener('click', (e) => {
        e.stopPropagation();
        if (onSelectShot) onSelectShot(idx);
      });
    }

    const haloR = halfSpan * (isSelected ? 0.065 : isDense ? 0.018 : isMulti ? 0.040 : 0.055);
    const coreR = halfSpan * (isDense && !isSelected ? 0.009 : isMulti ? 0.020 : 0.025);

    const halo = createSvgEl('circle', {
      cx: info.impactXCm,
      cy: -info.impactYCm,
      r: haloR,
      fill: isSelected ? '#38bdf8' : dotColor,
      'fill-opacity': (cutSpec || burnSpec) ? '0' : (isSelected ? '0.35' : (isDense ? '0.22' : '0.35')),
      stroke: (isSelected && !cutSpec && !burnSpec) ? '#38bdf8' : 'none',
      'stroke-width': (isSelected && !cutSpec && !burnSpec) ? Math.max(1.2, halfSpan * 0.008) : 0
    }, g);

    const core = createSvgEl('circle', {
      cx: info.impactXCm,
      cy: -info.impactYCm,
      r: (cutSpec || burnSpec) ? 1.5 : coreR,
      fill: dotColor,
      'fill-opacity': cutSpec ? '0' : burnSpec ? '0.25' : '1',
      stroke: isDense && !isSelected ? 'rgba(255,255,255,0.45)' : '#fff',
      'stroke-opacity': (cutSpec || burnSpec) ? '0' : '1',
      'stroke-width': Math.max(isDense ? 0.5 : 1, halfSpan * (isDense ? 0.003 : 0.006))
    }, g);

    if (cutSpec && cutSpec.lenCm > 1.2 && meleeOverlay?.swingDir) {
      const sd = meleeOverlay.swingDir;
      const cl = cutSpec.lenCm;
      const cx = info.impactXCm;
      const cy = -info.impactYCm;
      const x1 = cx - (cl * 0.5) * sd.dx;
      const y1 = cy + (cl * 0.5) * sd.dy;
      const x2 = cx + (cl * 0.5) * sd.dx;
      const y2 = cy - (cl * 0.5) * sd.dy;
      const bladeGuide = createSvgEl('line', {
        x1,
        y1,
        x2,
        y2,
        stroke: 'rgba(253, 224, 71, 0.55)',
        'stroke-width': Math.max(1.4, halfSpan * 0.01),
        'stroke-dasharray': `${halfSpan * 0.02} ${halfSpan * 0.014}`,
        'stroke-linecap': 'round'
      }, g);
      const px = -sd.dy * 2.5;
      const py = -sd.dx * 2.5;
      createSvgEl('line', { x1: x1 - px, y1: y1 - py, x2: x1 + px, y2: y1 + py, stroke: '#fde047', 'stroke-width': 1.3 }, g);
      createSvgEl('line', { x1: x2 - px, y1: y2 - py, x2: x2 + px, y2: y2 + py, stroke: '#fde047', 'stroke-width': 1.3 }, g);
      const cutSegEls = (info.onBodySegments || []).map((seg) =>
        createSvgEl('line', {
          x1: seg.x1Cm,
          y1: -seg.y1Cm,
          x2: seg.x2Cm,
          y2: -seg.y2Cm,
          stroke: info.hitZone === 'Miss' ? '#f0ad4e' : '#ff3b30',
          'stroke-width': Math.max(2.8, halfSpan * 0.022),
          'stroke-linecap': 'round',
          'stroke-opacity': '0.92'
        }, g)
      );
      const lbl = createSvgEl('text', {
        x: Math.min(halfSpan - 10, Math.max(-halfSpan + 10, x2 + 4)),
        y: Math.max(-halfSpan + 14, y2 - 4),
        fill: '#ffb3b8',
        'font-size': halfSpan * 0.062,
        'font-weight': '700',
        'font-family': 'monospace'
      }, g);
      lbl.textContent = cl.toFixed(0) + ' cm Cut' + (info.zonesCrossed.length > 1 ? ' (' + info.zonesCrossed.length + ' zones)' : '');
      info.cutVisual = { bladeGuide, cutSegEls };
    } else if (bluntSpec) {
      const bRad = Math.max(2.5, Math.sqrt(Math.max(1, Number(bluntSpec.areaCm2) || 12) / Math.PI));
      const bRing = createSvgEl('circle', {
        cx: info.impactXCm,
        cy: -info.impactYCm,
        r: bRad,
        fill: info.hitZone === 'Miss' ? 'rgba(240, 173, 78, 0.14)' : 'rgba(255, 77, 77, 0.22)',
        stroke: info.hitZone === 'Miss' ? '#f0ad4e' : '#ff6b6b',
        'stroke-width': Math.max(1.5, halfSpan * 0.011)
      }, g);
      info.bluntRing = bRing;
    }

    if (showNumbers || isSelected) {
      const numLbl = createSvgEl('text', {
        x: info.impactXCm + halfSpan * 0.032,
        y: -info.impactYCm - halfSpan * 0.024,
        fill: isSelected ? '#38bdf8' : '#e6edf3',
        'font-size': halfSpan * 0.068,
        'font-weight': '700',
        'font-family': 'monospace',
        'pointer-events': 'none'
      }, g);
      numLbl.textContent = String(idx + 1);
    }

    info.marker = { halo, core, isSelected, cutVisual: info.cutVisual || null, bluntRing: info.bluntRing || null };
  });

  targetViewState.svgEl = svgEl;
  targetViewState.scale = scale;
  targetViewState.previewEl = previewEl;
  targetViewState.directMode = Boolean(directMode);

  const primary = shotInfos[safeIdx] || { hitZone: null, hitLimb: null, zoneProfile: null, anatomyHits: [], zonesCrossed: [], impactXCm: null, impactYCm: null };
  return {
    hitZone: primary.hitZone,
    hitLimb: primary.hitLimb || null,
    zoneProfile: primary.zoneProfile,
    anatomyHits: primary.anatomyHits,
    zonesCrossed: primary.zonesCrossed || [],
    aimXCm: resolvedAim.xCm,
    aimYCm: resolvedAim.yCm,
    impactXCm: primary.impactXCm,
    impactYCm: primary.impactYCm,
    shotInfos
  };
}

function renderWoundProfileSVG(terminal, hitZone, containerId = 'wound-profile-svg') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 600 150');

  if (!terminal) {
    const msg = createSvgEl('text', {
      x: 300,
      y: 79,
      fill: '#6e7681',
      'font-size': 12,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    msg.textContent = hitZone === 'Miss'
      ? 'Target Missed — no tissue penetration'
      : 'Standby — simulate or place a shot to compute wound channel';
    container.replaceChildren(svg);
    return;
  }

  const barriers = [];
  const covList = Array.isArray(terminal.coverResults) && terminal.coverResults.length > 0
    ? terminal.coverResults
    : (terminal.coverResult ? [terminal.coverResult] : []);
  covList.forEach((c) => barriers.push(Object.assign({ kind: 'Cover' }, c)));
  if (terminal.armorResult) barriers.push(Object.assign({ kind: 'Armor' }, terminal.armorResult));

  const barrierZoneW = barriers.length * 46;
  const left = 24 + barrierZoneW;
  const plotW = 558 - barrierZoneW;
  const top = 22;
  const plotH = 100;
  const cy = top + plotH * 0.5;
  const maxDepthCm = Math.max(8, terminal.totalDepthCm * 1.04);
  const halfMaxRadCm = Math.max(8, terminal.maxTempCavityCm * 0.56);
  const toX = (dCm) => left + (dCm / maxDepthCm) * plotW;
  const toDy = (rCm) => Math.min(plotH * 0.48, (rCm / halfMaxRadCm) * (plotH * 0.46));

  // Draw Cover & Armor barrier slabs at entry (left of 0 cm body entry)
  barriers.forEach((b, idx) => {
    const bx = 20 + idx * 46;
    const bw = 40;
    createSvgEl('rect', {
      x: bx,
      y: top,
      width: bw,
      height: plotH,
      fill: b.color || '#475569',
      'fill-opacity': '0.45',
      stroke: b.penetrated ? '#68788c' : '#3fb950',
      'stroke-width': b.penetrated ? 1 : 1.8
    }, svg);

    const topLbl = createSvgEl('text', {
      x: bx + bw * 0.5,
      y: 14,
      fill: b.penetrated ? '#9aa4b2' : '#9be9a8',
      'font-size': 8.5,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    topLbl.textContent = b.kind.toUpperCase();

    const subLbl = createSvgEl('text', {
      x: bx + bw * 0.5,
      y: top + plotH + 15,
      fill: '#8b949e',
      'font-size': 8,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    subLbl.textContent = b.nominalThicknessMm + 'mm';

    if (b.penetrated) {
      createSvgEl('line', { x1: bx, y1: cy, x2: bx + bw, y2: cy, stroke: '#d92b3a', 'stroke-width': 2.5 }, svg);
    } else {
      const ratio = Math.min(0.85, Math.max(0.25, b.penetratedMm / Math.max(1, b.effectiveThicknessMm)));
      const stopX = bx + bw * ratio;
      createSvgEl('line', { x1: bx, y1: cy, x2: stopX, y2: cy, stroke: '#f0ad4e', 'stroke-width': 2.5 }, svg);
      createSvgEl('circle', { cx: stopX, cy, r: 4, fill: '#3fb950', stroke: '#fff', 'stroke-width': 1 }, svg);
    }
  });

  let cursorCm = 0;
  (terminal.layers || terminal.layerResults || []).forEach((layer) => {
    const tInfo = TISSUE_PROPERTIES[layer.type] || { color: '#526071' };
    const x0 = toX(cursorCm);
    const x1 = toX(cursorCm + layer.thicknessCm);
    const w = Math.max(1, x1 - x0);
    createSvgEl('rect', {
      x: x0,
      y: top,
      width: w,
      height: plotH,
      fill: tInfo.color,
      'fill-opacity': '0.26',
      stroke: 'rgba(230,237,243,0.14)',
      'stroke-width': 0.8
    }, svg);

    if (w >= 34) {
      const lbl = createSvgEl('text', {
        x: x0 + w * 0.5,
        y: 14,
        fill: '#9aa4b2',
        'font-size': 8.5,
        'text-anchor': 'middle',
        'font-family': 'monospace'
      }, svg);
      lbl.textContent = layer.label.length > 12 ? layer.label.slice(0, 11) + '…' : layer.label;
    }
    cursorCm += layer.thicknessCm;
  });

  createSvgEl('line', {
    x1: left,
    y1: cy,
    x2: toX(terminal.totalDepthCm),
    y2: cy,
    stroke: 'rgba(255,255,255,0.22)',
    'stroke-dasharray': '4 3',
    'stroke-width': 1
  }, svg);

  for (let cm = 0; cm <= Math.ceil(maxDepthCm); cm += 5) {
    const tx = toX(cm);
    if (tx > left + plotW) break;
    createSvgEl('line', { x1: tx, y1: top + plotH, x2: tx, y2: top + plotH + 4, stroke: '#485466', 'stroke-width': 1 }, svg);
    const lbl = createSvgEl('text', {
      x: tx,
      y: top + plotH + 15,
      fill: '#6e7681',
      'font-size': 9,
      'text-anchor': 'middle',
      'font-family': 'monospace'
    }, svg);
    lbl.textContent = cm + 'cm';
  }

  if (terminal.stoppedBy) {
    const stopMsg = createSvgEl('text', {
      x: left + plotW * 0.5,
      y: cy - 10,
      fill: '#9be9a8',
      'font-size': 11,
      'text-anchor': 'middle',
      'font-family': 'monospace',
      'font-weight': 'bold'
    }, svg);
    stopMsg.textContent = terminal.stoppedBy === 'cover'
      ? 'STOPPED BY COVER — 0 CM BODY PENETRATION'
      : terminal.stoppedBy === 'shield'
        ? 'BLOCKED BY SHIELD — 0 CM BODY PENETRATION'
        : terminal.stoppedBy === 'parry'
          ? 'PARRIED — 0 CM BODY PENETRATION'
          : 'DEFEATED BY ARMOR (BFD ' + (terminal.armorResult ? terminal.armorResult.bfdMm : 0) + ' mm)';
    container.replaceChildren(svg);
    return;
  }

  const pts = terminal.profile;
  if (pts.length > 1) {
    const tempUpper = pts.map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy - toDy(p.tempRadiusCm)).toFixed(1));
    const tempLower = pts.slice().reverse().map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy + toDy(p.tempRadiusCm)).toFixed(1));
    createSvgEl('polygon', {
      points: tempUpper.concat(tempLower).join(' '),
      fill: '#ff6b8b',
      'fill-opacity': '0.32',
      stroke: '#ff8da6',
      'stroke-width': 1
    }, svg);

    const permUpper = pts.map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy - Math.max(1.2, toDy(p.permRadiusCm))).toFixed(1));
    const permLower = pts.slice().reverse().map((p) => toX(p.depthCm).toFixed(1) + ',' + (cy + Math.max(1.2, toDy(p.permRadiusCm))).toFixed(1));
    createSvgEl('polygon', {
      points: permUpper.concat(permLower).join(' '),
      fill: '#d92b3a',
      'fill-opacity': '0.88',
      stroke: '#ffb3b8',
      'stroke-width': 0.7
    }, svg);
  }

  const endX = toX(terminal.penetrationCm);
  if (terminal.exited) {
    createSvgEl('line', { x1: endX - 6, y1: cy, x2: endX + 10, y2: cy, stroke: '#f0ad4e', 'stroke-width': 2 }, svg);
    const exitLbl = createSvgEl('text', {
      x: Math.min(580, endX - 4),
      y: top + 13,
      fill: '#f0ad4e',
      'font-size': 9.5,
      'text-anchor': 'end',
      'font-family': 'monospace',
      'font-weight': 'bold'
    }, svg);
    exitLbl.textContent = 'EXIT ' + (terminal.exitVelocityMs || 0).toFixed(0) + ' m/s';
  } else {
    createSvgEl('circle', { cx: endX, cy, r: 4, fill: '#f0ad4e', stroke: '#fff', 'stroke-width': 1 }, svg);
    const stopLbl = createSvgEl('text', {
      x: Math.min(570, endX + 6),
      y: cy - 7,
      fill: '#f0ad4e',
      'font-size': 9.5,
      'text-anchor': endX > 460 ? 'end' : 'start',
      'font-family': 'monospace',
      'font-weight': 'bold'
    }, svg);
    stopLbl.textContent = 'STOP @ ' + (terminal.penetrationCm || 0).toFixed(1) + ' cm';
  }

  container.replaceChildren(svg);
}

function setSurvivalCard(pctId, barId, pct) {
  const pctEl = document.getElementById(pctId);
  const barEl = document.getElementById(barId);
  if (!pctEl || !barEl) return;

  if (pct === null || pct === undefined) {
    pctEl.textContent = '—';
    pctEl.style.color = '';
    barEl.style.width = '0%';
    return;
  }

  pctEl.textContent = pct + '%';
  const color = pct >= 75 ? '#3fb950' : pct >= 40 ? '#d99b38' : '#ff6b6b';
  pctEl.style.color = color;
  barEl.style.width = pct + '%';
  barEl.style.backgroundColor = color;
}

function syncTermApplyBar({ victimSummary = null, terminal = null, combatant = null }) {
  const bar = document.getElementById('term-apply-bar');
  const thrEl = document.getElementById('term-apply-thresholds');
  const resEl = document.getElementById('term-apply-result');
  if (!bar || !thrEl) return;

  const spec = buildCombinedWoundSpec({
    victimSummary,
    terminal: victimSummary ? null : terminal,
    hitZone: terminal?.hitZone || null
  });
  if (!combatant || !spec || (!victimSummary && terminal && (terminal.stoppedBy === 'cover' || terminal.stoppedBy === 'parry' || (terminal.stoppedBy === 'shield' && !terminal.prognosis)))) {
    bar.classList.add('hidden');
    thrEl.textContent = '';
    if (resEl) resEl.textContent = '';
    return;
  }

  bar.classList.remove('hidden');
  const ampLabel = Array.isArray(spec.limbAmputations) && spec.limbAmputations.length > 0
    ? ' • AMPUTATION RISK: ' + spec.limbAmputations.map((a) => a.limbLabel + ' ' + a.riskPct + '%').join(', ')
    : '';
  thrEl.textContent =
    'Target: ' + combatant.name +
    ' • Unconscious <= ' + spec.unconsciousPct + '%' +
    ' | Incap/Stun <= ' + spec.incapPct + '%' +
    (spec.totalBleedMlSec > 0 ? ' • Bleed +' + spec.totalBleedMlSec.toFixed(1) + ' mL/s' : '') +
    ampLabel;
}

export function syncSimpleVerdictBox() {
  const zoneSrc = document.getElementById('res-hit-zone');
  const badgeSrc = document.getElementById('term-trauma-badge');
  const incapSrc = document.getElementById('term-incap-pct');
  const critSrc = document.getElementById('term-critical-time');
  const penSrc = document.getElementById('term-penetration');
  const bleedSrc = document.getElementById('term-bleed');

  const zoneDst = document.getElementById('simple-verdict-zone');
  const badgeDst = document.getElementById('simple-verdict-badge');
  const incapDst = document.getElementById('simple-verdict-incap');
  const critDst = document.getElementById('simple-verdict-crit');
  const penDst = document.getElementById('simple-verdict-pen');
  const bleedDst = document.getElementById('simple-verdict-bleed');

  if (zoneDst && zoneSrc) {
    zoneDst.textContent = zoneSrc.textContent || '—';
    zoneDst.style.color = zoneSrc.style.color || '';
  }
  if (badgeDst && badgeSrc) {
    badgeDst.textContent = badgeSrc.textContent || 'Standby';
    badgeDst.style.color = badgeSrc.style.color || '';
  }
  if (incapDst && incapSrc) {
    incapDst.textContent = incapSrc.textContent || '—';
    incapDst.style.color = incapSrc.style.color || '';
  }
  if (critDst && critSrc) {
    critDst.textContent = critSrc.textContent || '—';
    critDst.style.color = critSrc.style.color || '';
  }
  if (penDst && penSrc) penDst.textContent = penSrc.textContent || '—';
  if (bleedDst && bleedSrc) bleedDst.textContent = bleedSrc.textContent || '—';
}

function renderTerminalPanel(terminal, hitZone, inspectCombatant = null, onResetInspect = null) {
  const badge = document.getElementById('term-trauma-badge');
  const inspectBadge = document.getElementById('term-inspect-badge');
  const resetInspectBtn = document.getElementById('btn-term-reset-inspect');
  if (inspectBadge && resetInspectBtn) {
    if (inspectCombatant) {
      inspectBadge.textContent = 'Viewing: ' + inspectCombatant.name;
      inspectBadge.classList.remove('hidden');
      resetInspectBtn.classList.remove('hidden');
      resetInspectBtn.onclick = () => onResetInspect?.(null);
    } else {
      inspectBadge.classList.add('hidden');
      resetInspectBtn.classList.add('hidden');
      resetInspectBtn.onclick = null;
    }
  }
  const penEl = document.getElementById('term-penetration');
  const engEl = document.getElementById('term-energy');
  const cavEl = document.getElementById('term-cavity');
  const bleedEl = document.getElementById('term-bleed');
  const flagsEl = document.getElementById('term-flags');
  const tbody = document.getElementById('terminal-layer-rows');
  const rowTpl = document.getElementById('tpl-terminal-layer-row');
  const critEl = document.getElementById('term-critical-time');
  const stabEl = document.getElementById('term-stabilize-note');
  const healEl = document.getElementById('term-healing-time');
  const healNoteEl = document.getElementById('term-healing-note');
  const incapEl = document.getElementById('term-incap-pct');
  const incapNoteEl = document.getElementById('term-incap-note');

  const barrierEl = document.getElementById('term-barrier-summary');
  if (barrierEl) {
    barrierEl.classList.add('hidden');
    barrierEl.classList.remove('is-stopped');
    barrierEl.textContent = '';
  }

  renderWoundProfileSVG(terminal, hitZone);

  if (!terminal) {
    badge.textContent = hitZone === 'Miss' ? 'Miss' : 'Standby';
    badge.style.color = '#8b949e';
    penEl.textContent = '—';
    engEl.textContent = '—';
    cavEl.textContent = '—';
    bleedEl.textContent = '—';
    critEl.textContent = '—';
    stabEl.textContent = hitZone === 'Miss' ? 'No injury' : '—';
    healEl.textContent = '—';
    healNoteEl.textContent = 'Full functional recovery';
    incapEl.textContent = '—';
    incapEl.style.color = '';
    incapNoteEl.textContent = 'Shock & immediate trauma';
    setSurvivalCard('term-surv-none', 'term-bar-none', null);
    setSurvivalCard('term-surv-firstaid', 'term-bar-firstaid', null);
    setSurvivalCard('term-surv-aidstation', 'term-bar-aidstation', null);
    setSurvivalCard('term-surv-hospital', 'term-bar-hospital', null);
    flagsEl.replaceChildren();
    tbody.replaceChildren();
    return;
  }

  const covList = Array.isArray(terminal.coverResults) && terminal.coverResults.length > 0
    ? terminal.coverResults
    : (terminal.coverResult ? [terminal.coverResult] : []);
  if (barrierEl && (covList.length > 0 || terminal.armorResult || terminal.shieldResult)) {
    const parts = [];
    covList.forEach((c) => {
      const lbl = c.sourceLabel && c.sourceLabel !== c.label ? c.sourceLabel + ' (' + c.label + ')' : c.label;
      parts.push(
        'Cover (' + lbl + ' ' + c.nominalThicknessMm + 'mm): ' +
        (c.penetrated ? 'PENETRATED (' + c.entryVelMs.toFixed(0) + ' → ' + c.exitVelMs.toFixed(0) + ' m/s)' : 'STOPPED')
      );
    });
    if (terminal.shieldResult) {
      const s = terminal.shieldResult;
      parts.push(
        'Shield (' + s.label + '): ' +
        (s.penetrated ? 'BREACHED (' + Math.round(s.energyAbsorbedJ || 0) + ' J absorbed)' : 'BLOCKED (' + Math.round(s.energyAbsorbedJ || 0) + ' J stopped)')
      );
    }
    if (terminal.armorResult) {
      const a = terminal.armorResult;
      const armorMsg = Number.isFinite(a.entryVelMs)
        ? (a.penetrated
            ? 'PENETRATED (' + a.entryVelMs.toFixed(0) + ' → ' + a.exitVelMs.toFixed(0) + ' m/s)'
            : 'STOPPED (BFD ' + a.bfdMm + ' mm)')
        : (a.note
            ? a.note
            : (a.penetrated
                ? 'PENETRATED (' + Math.round(a.energyAbsorbedJ || 0) + ' J absorbed)'
                : 'STOPPED (BFD ' + (a.bfdMm || 0) + ' mm)'));
      parts.push('Armor (' + a.label + '): ' + armorMsg);
    }
    barrierEl.textContent = parts.join('  •  ');
    barrierEl.classList.remove('hidden');
    barrierEl.classList.toggle('is-stopped', Boolean(terminal.stoppedBy));
  }

  badge.textContent = terminal.trauma.incapacitation;
  badge.style.color = terminal.stoppedBy ? '#3fb950' : '#ff807c';
  penEl.textContent = terminal.stoppedBy
    ? '0.0 / ' + terminal.totalDepthCm.toFixed(1) + ' cm (Stopped)'
    : terminal.isBurn
      ? terminal.penetrationCm.toFixed(2) + ' cm (' + terminal.burnDegree + '° Burn • ' + (terminal.burnTbsaPct || 0).toFixed(1) + '% TBSA)'
      : terminal.isMelee && terminal.damageType === 'blunt'
        ? 'Blunt Trauma (0 cm cut)'
        : terminal.penetrationCm.toFixed(1) + ' / ' + terminal.totalDepthCm.toFixed(1) + ' cm' + (terminal.exited ? ' (Exit)' : '');
  engEl.textContent = terminal.isBurn
    ? Math.round(terminal.netDoseKjM2 || 0) + ' kJ/m² (' + Math.round(terminal.heatFluxKwM2 || 0) + ' kW/m²)'
    : Math.round(terminal.totalEnergyDepositedJ) + ' J' + (terminal.exited ? ' (Exit ' + Math.round(terminal.exitEnergyJ) + ' J)' : '');
  cavEl.textContent = terminal.isBurn
    ? (terminal.burnTbsaPct || 0).toFixed(1) + '% TBSA / ' + (terminal.exposureSec || 0).toFixed(1) + 's'
    : terminal.totalCrushCm3.toFixed(1) + ' cm³ / ' + terminal.maxTempCavityCm.toFixed(1) + ' cm';
  bleedEl.textContent = terminal.trauma.bleedRate;

  if (terminal.stoppedBy === 'cover' || terminal.stoppedBy === 'parry' || (terminal.stoppedBy === 'shield' && !terminal.prognosis) || (terminal.isBurn && terminal.stoppedBy === 'armor' && (terminal.burnDegree || 0) === 0)) {
    incapEl.textContent = '0%';
    incapEl.style.color = '#3fb950';
    incapNoteEl.textContent = terminal.stoppedBy === 'parry'
      ? 'Parried cleanly'
      : terminal.stoppedBy === 'shield'
        ? 'Blocked by shield'
        : terminal.isBurn
          ? 'Blocked by thermal protection'
          : 'Stopped by cover';
    critEl.textContent = 'Non-Critical';
    critEl.style.color = '';
    stabEl.textContent = 'No injury';
    healEl.textContent = '0 days';
    healNoteEl.textContent = 'Uninjured';
    setSurvivalCard('term-surv-none', 'term-bar-none', 100);
    setSurvivalCard('term-surv-firstaid', 'term-bar-firstaid', 100);
    setSurvivalCard('term-surv-aidstation', 'term-bar-aidstation', 100);
    setSurvivalCard('term-surv-hospital', 'term-bar-hospital', 100);
  } else if (terminal.prognosis) {
    const prog = terminal.prognosis;
    incapEl.textContent = prog.incapacitationPct + '%';
    incapEl.style.color = prog.incapacitationPct >= 75 ? '#ff6b6b' : prog.incapacitationPct >= 40 ? '#d99b38' : '#e6edf3';
    incapNoteEl.textContent = prog.incapacitationDriver;
    critEl.textContent = prog.criticalTimeLabel;
    critEl.style.color = prog.criticalTimeSec && prog.criticalTimeSec <= 300 ? '#ff6b6b' : '';
    stabEl.textContent = prog.stabilizationNote;
    healEl.textContent = prog.healingLabel;
    healNoteEl.textContent = prog.flags.includes('CNS Destruction') || prog.flags.includes('Spinal Cord Trauma')
      ? 'With permanent neurological deficit risk'
      : 'Assuming surgical/medical care';
    setSurvivalCard('term-surv-none', 'term-bar-none', prog.survivalRates.untreatedPct);
    setSurvivalCard('term-surv-firstaid', 'term-bar-firstaid', prog.survivalRates.firstAidPct);
    setSurvivalCard('term-surv-aidstation', 'term-bar-aidstation', prog.survivalRates.aidStationPct);
    setSurvivalCard('term-surv-hospital', 'term-bar-hospital', prog.survivalRates.hospitalPct);
  }

  flagsEl.replaceChildren();
  terminal.trauma.flags.forEach((flag) => {
    const chip = document.createElement('span');
    chip.className = 'term-flag-chip';
    chip.textContent = flag;
    flagsEl.appendChild(chip);
  });

  tbody.replaceChildren();
  terminal.layerResults.forEach((layer) => {
    const frag = rowTpl.content.cloneNode(true);
    frag.querySelector('.tl-tissue').textContent = layer.label;
    frag.querySelector('.tl-depth').textContent = layer.startDepthCm.toFixed(1) + '–' + layer.endDepthCm.toFixed(1) + ' cm';
    frag.querySelector('.tl-energy').textContent = Math.round(layer.energyDepositedJ) + ' J';
    frag.querySelector('.tl-cavity').textContent = layer.crushVolCm3.toFixed(1) + ' cm³ / ' + layer.tempCavityPeakCm.toFixed(1) + ' cm';
    frag.querySelector('.tl-status').textContent = layer.status;
    tbody.appendChild(frag);
  });
  syncSimpleVerdictBox();
}

const CLEARABLE_READOUT_IDS = [
  'res-burst-shot',
  'res-holdover',
  'res-recoil-offset',
  'res-coords',
  'res-impact-coords',
  'res-dispersion',
  'res-dispersion-detail',
  'res-shooter-roll',
  'res-muzzle-vel',
  'res-chamber-pressure',
  'res-muzzle-pressure',
  'res-tof',
  'res-vel',
  'res-energy',
  'res-drop',
  'res-wind',
  'res-vis-contrast',
  'res-coriolis',
  'res-spin',
  'res-mach',
  'res-angle'
];

function renderInternalLaunchStats(ib) {
  const lblVel0 = document.getElementById('lbl-res-vel0');
  const lblInt2 = document.getElementById('lbl-res-int2');
  const lblInt3 = document.getElementById('lbl-res-int3');
  if (!ib) {
    if (lblVel0) lblVel0.textContent = 'Muzzle Velocity';
    if (lblInt2) lblInt2.textContent = 'Peak Pressure / Burn';
    if (lblInt3) lblInt3.textContent = 'Muzzle Pressure';
    document.getElementById('res-muzzle-vel').textContent = '—';
    document.getElementById('res-chamber-pressure').textContent = '—';
    document.getElementById('res-muzzle-pressure').textContent = '—';
    return;
  }
  if (ib.isArchery) {
    if (lblVel0) lblVel0.textContent = 'Launch Velocity';
    if (lblInt2) lblInt2.textContent = 'Draw Energy / Eff';
    if (lblInt3) lblInt3.textContent = 'Power Stroke';
    document.getElementById('res-muzzle-vel').textContent = ib.muzzleVelocityMs.toFixed(1) + ' m/s';
    document.getElementById('res-chamber-pressure').textContent =
      ib.storedEnergyJ.toFixed(1) + ' J (' + ib.transferEfficiencyPct.toFixed(1) + '% eff)';
    document.getElementById('res-muzzle-pressure').textContent =
      ib.powerStrokeCm.toFixed(1) + ' cm (' + ib.drawForceUsedLbs.toFixed(0) + '/' + ib.drawWeightLbs + ' lb)';
  } else {
    if (lblVel0) lblVel0.textContent = 'Muzzle Velocity';
    if (lblInt2) lblInt2.textContent = 'Peak Pressure / Burn';
    if (lblInt3) lblInt3.textContent = 'Muzzle Pressure';
    document.getElementById('res-muzzle-vel').textContent = ib.muzzleVelocityMs.toFixed(1) + ' m/s';
    document.getElementById('res-chamber-pressure').textContent =
      ib.peakPressureMpa.toFixed(1) + ' MPa (' + ib.propellantBurnPct.toFixed(1) + '%)';
    document.getElementById('res-muzzle-pressure').textContent = ib.muzzlePressureMpa.toFixed(1) + ' MPa';
  }
}

function clearReadoutFields() {
  CLEARABLE_READOUT_IDS.forEach((id) => {
    document.getElementById(id).textContent = '—';
  });
  const impEl = document.getElementById('workbench-impairment-note');
  if (impEl) {
    impEl.classList.add('hidden');
    impEl.textContent = '';
  }
}

export function renderWorkbenchImpairmentCallout(combatantsWithRoles = []) {
  const el = document.getElementById('workbench-impairment-note');
  if (!el) return;
  const lines = [];
  combatantsWithRoles.forEach(({ role, combatant }) => {
    if (!combatant) return;
    const caps = combatant._medCaps || computeEffectiveCapabilities(combatant);
    if (!caps.canAct || (caps.isImpaired && caps.drivers.length > 0)) {
      lines.push(`${role} (${combatant.name}): ${caps.deltaSummary}`);
    }
  });
  if (lines.length === 0) {
    el.classList.add('hidden');
    el.textContent = '';
  } else {
    el.textContent = lines.join('  |  ');
    el.classList.remove('hidden');
  }
}

function resolveTerminalProtection(targetCombatant, overrides, mapCovers = null) {
  const ov = overrides || {};
  let covers = [];
  if (ov.coverMaterial === 'auto') {
    covers = Array.isArray(mapCovers) ? mapCovers : [];
  } else if (ov.coverMaterial && ov.coverMaterial !== 'none') {
    covers = [{ material: ov.coverMaterial, thicknessMm: Number(ov.coverThicknessMm) || 0 }];
  }
  const bodyArmorId = ov.bodyArmor && ov.bodyArmor !== 'character'
    ? ov.bodyArmor
    : (targetCombatant && targetCombatant.bodyArmor ? targetCombatant.bodyArmor : 'none');
  const helmetId = ov.helmet && ov.helmet !== 'character'
    ? ov.helmet
    : (targetCombatant && targetCombatant.helmet ? targetCombatant.helmet : 'none');
  return { covers, bodyArmorId, helmetId };
}

function resolveHeldShieldCover(combatant, aspect, impactXCm, impactYCm) {
  if (!combatant || !combatant.shieldId || combatant.shieldId === 'shd_none') return null;
  if (!['front', 'front-left', 'front-right'].includes(aspect || 'front')) return null;
  const shd = cachedShieldsRef.find((s) => s.id === combatant.shieldId);
  if (!shd || !shd.material || shd.material === 'none' || !(Number(shd.thicknessMm) > 0)) return null;
  const halfW = Math.max(10, (shd.widthCm || 45) * 0.5);
  const halfH = Math.max(10, (shd.heightCm || 65) * 0.5);
  const offsetX = aspect === 'front-right' ? 6 : -6;
  const centerY = combatant.posture === 'Crouched' ? 8 : combatant.posture === 'Prone' ? -2 : 24;
  const dx = Math.abs((impactXCm || 0) - offsetX);
  const dy = Math.abs((impactYCm || 0) - centerY);
  if (dx <= halfW && dy <= halfH) {
    return {
      material: shd.material,
      thicknessMm: Number(shd.thicknessMm),
      label: shd.name || 'Held Shield',
      obliquityDeg: aspect === 'front' ? 10 : 28
    };
  }
  return null;
}

export function populateTerminalOverrideOptions(targetCombatant, overrides, isSecondaryInspect = false) {
  const coverSel = document.getElementById('term-cover-material');
  const coverThickEl = document.getElementById('term-cover-thickness');
  const armorSel = document.getElementById('term-override-body-armor');
  const helmetSel = document.getElementById('term-override-helmet');
  const targetLbl = document.getElementById('term-override-target-label');
  if (!coverSel || !armorSel || !helmetSel) return;

  if (targetLbl) {
    targetLbl.textContent = targetCombatant
      ? 'Armor & Cover Overrides for: ' + targetCombatant.name + (isSecondaryInspect ? ' (Downrange)' : ' (Primary Target)')
      : '';
  }

  if (coverSel.options.length === 0) {
    coverSel.add(new Option('Auto (From Map)', 'auto'));
    Object.entries(COVER_MATERIALS).forEach(([k, m]) => coverSel.add(new Option(m.label, k)));
  }

  const eqBody = targetCombatant && BODY_ARMOR_PRESETS[targetCombatant.bodyArmor]
    ? BODY_ARMOR_PRESETS[targetCombatant.bodyArmor].label
    : 'None';
  const eqHelm = targetCombatant && HELMET_PRESETS[targetCombatant.helmet]
    ? HELMET_PRESETS[targetCombatant.helmet].label
    : 'None';

  armorSel.replaceChildren(new Option('Equipped (' + eqBody + ')', 'character'));
  Object.entries(BODY_ARMOR_PRESETS).forEach(([k, a]) => armorSel.add(new Option(a.label, k)));

  helmetSel.replaceChildren(new Option('Equipped (' + eqHelm + ')', 'character'));
  Object.entries(HELMET_PRESETS).forEach(([k, h]) => helmetSel.add(new Option(h.label, k)));

  const ov = overrides || {};
  coverSel.value = ov.coverMaterial || 'auto';
  if (coverThickEl && document.activeElement !== coverThickEl) {
    coverThickEl.value = Number.isFinite(ov.coverThicknessMm) ? ov.coverThicknessMm : 0;
  }
  armorSel.value = ov.bodyArmor || 'character';
  helmetSel.value = ov.helmet || 'character';
}

function fmtSignedMoa(val) {
  const num = Number(val) || 0;
  return (num >= 0 ? '+' : '') + num.toFixed(1) + '′';
}

function renderBurstSummaryBar(burstData, shotInfos, terminalResults, selectedShotIdx, onSelectShot, activeVictim = null) {
  const bar = document.getElementById('burst-results-bar');
  if (!bar) return;

  const shots = burstData && Array.isArray(burstData.shots) ? burstData.shots : [];
  if (shots.length <= 1) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');

  const isSecondaryView = Boolean(activeVictim && !activeVictim.isPrimaryTarget);
  const victimHitByShotIdx = new Map();
  if (isSecondaryView) {
    (activeVictim.hits || []).forEach((h) => victimHitByShotIdx.set(h.shotIdx, h));
  }

  const effectiveTerms = isSecondaryView
    ? shots.map((_, idx) => victimHitByShotIdx.get(idx)?.terminal || null)
    : terminalResults;
  const combined = combineBurstTerminalResults(effectiveTerms);
  const titleEl = document.getElementById('burst-summary-title');
  const metaEl = document.getElementById('burst-recoil-meta');
  const pillsEl = document.getElementById('burst-shot-pills');
  const hitsEl = document.getElementById('burst-comb-hits');
  const incapEl = document.getElementById('burst-comb-incap');
  const critEl = document.getElementById('burst-comb-crit');
  const survEl = document.getElementById('burst-comb-surv');
  const flagsEl = document.getElementById('burst-comb-flags');

  const isPattern = Boolean(burstData.isMultiPellet);
  if (isPattern) {
    const chokeLbl = (CHOKE_PRESETS[burstData.chokeKey] || CHOKE_PRESETS.cylinder).label;
    titleEl.textContent = burstData.shellCount > 1
      ? burstData.shellCount + '-Shell Shotgun Burst (' + shots.length + ' Pellets @ ' + burstData.rpm + ' RPM)'
      : 'Shotgun Pattern: ' + shots.length + ' Pellets (' + chokeLbl + ')';
  } else {
    const modeLabel = burstData.fireMode === 'auto_05' ? '0.5s Auto Burst' : 'Burst';
    titleEl.textContent =
      shots.length + '-Round ' + modeLabel + ' (' + burstData.burstDurationSec.toFixed(2) + ' s @ ' + burstData.rpm + ' RPM)';
  }
  if (isSecondaryView) {
    titleEl.textContent += ' — Hits on ' + activeVictim.combatant.name;
  }

  const rec = burstData.recoilSummary;
  const metaParts = [];
  if (rec) {
    metaParts.push('Impulse ' + rec.impulseNs.toFixed(1) + ' N·s');
    if (burstData.shellCount > 1 || !isPattern) {
      metaParts.push('Peak Climb +' + rec.peakPitchMoa.toFixed(1) + '′');
    }
  }
  if (isPattern && Number.isFinite(burstData.patternSigmaMoa)) {
    metaParts.push('Pattern 1σ ' + burstData.patternSigmaMoa.toFixed(1) + '′');
  }
  metaEl.textContent = metaParts.join(' • ');

  pillsEl.replaceChildren();
  let pillIndices = shots.map((_, i) => i);
  let omittedNote = null;
  if (shots.length > 24) {
    const hitIdx = pillIndices.filter((i) => isSecondaryView ? victimHitByShotIdx.has(i) : (shotInfos[i] && shotInfos[i].hitZone !== 'Miss'));
    hitIdx.sort((a, b) => (effectiveTerms[b]?.totalEnergyDepositedJ || 0) - (effectiveTerms[a]?.totalEnergyDepositedJ || 0));
    const shown = new Set(hitIdx.slice(0, 24));
    shown.add(selectedShotIdx);
    pillIndices = [...shown].sort((a, b) => a - b);
    const missCount = shots.length - hitIdx.length;
    const omittedHits = Math.max(0, hitIdx.length - pillIndices.filter((i) => isSecondaryView ? victimHitByShotIdx.has(i) : shotInfos[i]?.hitZone !== 'Miss').length);
    omittedNote = (omittedHits > 0 ? '+' + omittedHits + ' more hits, ' : '') + missCount + ' misses (click dots on target to inspect)';
  }

  pillIndices.forEach((idx) => {
    const shot = shots[idx];
    const vHit = isSecondaryView ? victimHitByShotIdx.get(idx) : null;
    const info = isSecondaryView ? (vHit ? { hitZone: vHit.hitZone } : null) : shotInfos[idx];
    const term = effectiveTerms[idx];
    const isMiss = !info || info.hitZone === 'Miss';
    const isStopped = Boolean(term && term.stoppedBy);
    const dotColor = isMiss ? '#f0ad4e' : isStopped ? '#3fb950' : '#ff4d4d';
    const zoneShort = isMiss ? 'Miss' : (isStopped ? info.hitZone.split(' ')[0] + ' (Stop)' : info.hitZone.split(' ')[0]);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'burst-shot-pill' + (idx === selectedShotIdx ? ' active' : '');
    btn.dataset.shotIdx = String(idx);

    const dot = document.createElement('span');
    dot.className = 'pill-dot';
    dot.style.backgroundColor = dotColor;

    const txt = document.createElement('span');
    txt.textContent = isPattern
      ? ('P' + (shot.pelletNumber || idx + 1) + (burstData.shellCount > 1 ? ' (S' + shot.shellNumber + ')' : '') + ' • ' + zoneShort)
      : ('#' + (idx + 1) + ' ' + shot.shotTimeSec.toFixed(2) + 's • ' + zoneShort);

    btn.append(dot, txt);
    btn.addEventListener('click', () => {
      if (onSelectShot) onSelectShot(idx);
    });
    pillsEl.appendChild(btn);
  });

  if (omittedNote) {
    const note = document.createElement('span');
    note.className = 'burst-recoil-meta';
    note.style.alignSelf = 'center';
    note.textContent = omittedNote;
    pillsEl.appendChild(note);
  }

  hitsEl.textContent =
    combined.totalHits + ' / ' + shots.length + ' Hits (' + Math.round(combined.totalEnergyDepositedJ) + ' J)';
  incapEl.textContent = combined.incapacitationPct + '% (' + combined.bleedRate + ')';
  incapEl.style.color = combined.incapacitationPct >= 75 ? '#ff6b6b' : combined.incapacitationPct >= 40 ? '#d99b38' : '#e6edf3';
  critEl.textContent = combined.criticalTimeLabel;
  critEl.style.color = combined.criticalTimeSec && combined.criticalTimeSec <= 300 ? '#ff6b6b' : '';
  const sr = combined.survivalRates;
  survEl.textContent =
    sr.untreatedPct + '% / ' + sr.firstAidPct + '% / ' + sr.aidStationPct + '% / ' + sr.hospitalPct + '%';

  flagsEl.replaceChildren();
  combined.flags.forEach((flag) => {
    const chip = document.createElement('span');
    chip.className = 'term-flag-chip';
    chip.textContent = flag;
    flagsEl.appendChild(chip);
  });
}

const silhouetteEvalCache = new Map();

function ensureHitScratchContainer() {
  let box = document.getElementById('svg-hit-scratch');
  if (!box) {
    box = document.createElement('div');
    box.id = 'svg-hit-scratch';
    box.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden;pointer-events:none;visibility:hidden;';
    document.body.appendChild(box);
  }
  return box;
}

async function getCachedSilhouetteEvaluator(pathPrefix, aspect) {
  const normPrefix = (pathPrefix || 'human/standing').toLowerCase();
  const key = normPrefix + '|' + (aspect || 'front');
  if (silhouetteEvalCache.has(key)) {
    return silhouetteEvalCache.get(key);
  }

  const innerSvg = await loadSilhouetteSvg(normPrefix, aspect || 'front');
  const svgEl = document.createElementNS(SVG_NS, 'svg');
  svgEl.setAttribute('viewBox', '-150 -150 300 300');
  const g = createSvgEl('g', {}, svgEl);
  g.innerHTML = innerSvg;
  ensureHitScratchContainer().appendChild(svgEl);

  const rawZoneShapes = Array.from(svgEl.querySelectorAll('[data-zone]'));
  const zoneEntries = [];
  for (const zone of ZONE_PRIORITY) {
    for (const shape of rawZoneShapes) {
      if (shape.getAttribute('data-zone') === zone && typeof shape.isPointInFill === 'function') {
        zoneEntries.push({
          zone,
          limbKey: shape.getAttribute('data-limb') || null,
          shape,
          zoneProfile: {
            depthCm: parseFloat(shape.getAttribute('data-depth-cm')),
            skinCm: parseFloat(shape.getAttribute('data-skin-cm')),
            fillTissue: shape.getAttribute('data-fill-tissue') || 'muscle'
          }
        });
      }
    }
  }

  const anatomyEntries = [];
  const seenAnat = new Set();
  for (const shape of svgEl.querySelectorAll('[data-layer="anatomy"] [data-organ]')) {
    if (typeof shape.isPointInFill !== 'function') continue;
    const organ = shape.getAttribute('data-organ');
    const tissue = shape.getAttribute('data-tissue') || 'muscle';
    const rawRanges = shape.getAttribute('data-z-ranges') || '';
    const limbKey = shape.getAttribute('data-limb') || null;
    const dkey = organ + '|' + tissue + '|' + rawRanges + '|' + (limbKey || '');
    if (organ && !seenAnat.has(dkey)) {
      seenAnat.add(dkey);
      anatomyEntries.push({
        shape,
        organ,
        tissue,
        limbKey,
        zRanges: parseZRangesAttr(rawRanges)
      });
    }
  }

  const entry = { svgEl, zoneEntries, anatomyEntries };
  silhouetteEvalCache.set(key, entry);
  return entry;
}

function evaluateCachedSilhouetteHit(evaluator, combatant, impactXCm, impactYCm) {
  if (!evaluator) return { hitZone: 'Miss', hitLimb: null, zoneProfile: null, anatomyHits: [], impactXCm, impactYCm };
  const scale = getCombatantScale(combatant);
  const pt = new DOMPoint(impactXCm / scale, -impactYCm / scale);
  const ampSet = combatant?.medical?.amputatedLimbs?.length
    ? new Set(combatant.medical.amputatedLimbs)
    : null;

  let hitZone = 'Miss';
  let hitLimb = null;
  let zoneProfile = null;
  for (const entry of evaluator.zoneEntries) {
    if (entry.limbKey && ampSet && ampSet.has(entry.limbKey)) continue;
    if (entry.shape.isPointInFill(pt)) {
      hitLimb = entry.limbKey || null;
      hitZone = formatHitZoneLabel(entry.zone, hitLimb);
      zoneProfile = entry.zoneProfile;
      break;
    }
  }
  if (hitZone === 'Miss') {
    return { hitZone: 'Miss', hitLimb: null, zoneProfile: null, anatomyHits: [], impactXCm, impactYCm };
  }

  const anatomyHits = [];
  for (const a of evaluator.anatomyEntries) {
    if (a.limbKey && ampSet && ampSet.has(a.limbKey)) continue;
    if (a.shape.isPointInFill(pt)) {
      anatomyHits.push({ organ: a.organ, tissue: a.tissue, zRanges: a.zRanges, limbKey: a.limbKey || null });
    }
  }
  return { hitZone, hitLimb, zoneProfile, anatomyHits, impactXCm, impactYCm };
}

async function propagateMapShots({
  shotInputs,
  targetCombatant,
  terminalOverrides = null,
  mapContext = null,
  isDirectMode = false
}) {
  const shooter = mapContext?.shooter || null;
  const obstacles = Array.isArray(mapContext?.obstacles) ? mapContext.obstacles : [];
  const combatants = Array.isArray(mapContext?.combatants) ? mapContext.combatants : [];
  const canMapTrace = Boolean(shooter && targetCombatant && shooter.id !== targetCombatant.id);
  const getOvFor = (combatantId) => {
    if (combatantId && mapContext?.overridesByCombatant && mapContext.overridesByCombatant[combatantId]) {
      return mapContext.overridesByCombatant[combatantId];
    }
    return combatantId === targetCombatant?.id ? terminalOverrides : null;
  };
  const primaryOv = getOvFor(targetCombatant?.id);
  const manualCoverMode = Boolean(primaryOv?.coverMaterial && primaryOv.coverMaterial !== 'auto');

  const preRays = canMapTrace
    ? shotInputs.map((s) =>
        collectRayMapEvents({
          shooter,
          target: targetCombatant,
          obstacles,
          combatants,
          impactXCm: Number.isFinite(s.info?.impactXCm) ? s.info.impactXCm : 0,
          impactYCm: Number.isFinite(s.info?.impactYCm) ? s.info.impactYCm : 33
        })
      )
    : shotInputs.map(() => null);

  const evalTasks = [];
  const neededKeys = new Set();
  for (const ray of preRays) {
    if (!ray) continue;
    for (const ev of ray.events) {
      if (ev.kind === 'combatant' && !ev.isPrimaryTarget) {
        const sil = resolveSilhouetteKey({ combatant: ev.combatant, simMode: 'full', meleeWeapons: cachedMeleeWeaponsRef });
        const k = sil.pathPrefix + '|' + ev.aspect;
        if (!neededKeys.has(k) && !silhouetteEvalCache.has(k)) {
          neededKeys.add(k);
          evalTasks.push(getCachedSilhouetteEvaluator(sil.pathPrefix, ev.aspect));
        }
      }
    }
  }
  if (evalTasks.length > 0) await Promise.all(evalTasks);

  const primaryTerminalResults = new Array(shotInputs.length).fill(null);
  const rayTraces = new Array(shotInputs.length).fill(null);
  const victimsMap = new Map();

  const recordVictimHit = ({ combatant, isPrimaryTarget, distanceM, hitZone, hitLimb = null, terminal, shotIdx, impactXCm, impactYCm, aspect, entryVelMs, anatomyHits }) => {
    if (!combatant || !terminal) return;
    let bucket = victimsMap.get(combatant.id);
    if (!bucket) {
      bucket = {
        combatantId: combatant.id,
        combatant,
        isPrimaryTarget,
        minDistanceM: distanceM,
        hits: []
      };
      victimsMap.set(combatant.id, bucket);
    }
    bucket.minDistanceM = Math.min(bucket.minDistanceM, distanceM);
    bucket.hits.push({
      shotIdx,
      distanceM,
      hitZone,
      hitLimb: hitLimb || null,
      terminal,
      impactXCm,
      impactYCm,
      aspect,
      entryVelMs,
      anatomyHits: anatomyHits || []
    });
  };

  shotInputs.forEach((s, idx) => {
    const info = s.info || { hitZone: 'Miss', hitLimb: null, zoneProfile: null, anatomyHits: [], impactXCm: 0, impactYCm: 33 };
    const ray = preRays[idx];

    if (!ray) {
      const prot = resolveTerminalProtection(targetCombatant, primaryOv, []);
      const term = simulateTerminalBallistics({
        ammo: s.ammo,
        impactVelocityMs: s.impactVelocity,
        hitZone: info.hitZone,
        hitLimb: info.hitLimb || null,
        zoneProfile: info.zoneProfile,
        anatomyHits: info.anatomyHits,
        angleOfFallDeg: s.angleOfFallDeg,
        target: targetCombatant,
        covers: prot.covers,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId
      });
      primaryTerminalResults[idx] = term;
      if (term) {
        recordVictimHit({
          combatant: targetCombatant,
          isPrimaryTarget: true,
          distanceM: 0,
          hitZone: info.hitZone,
          hitLimb: info.hitLimb || null,
          terminal: term,
          shotIdx: idx,
          impactXCm: info.impactXCm,
          impactYCm: info.impactYCm,
          aspect: 'front',
          entryVelMs: s.impactVelocity,
          anatomyHits: info.anatomyHits
        });
      }
      return;
    }

    const refVel = Math.max(1, s.impactVelocity);
    const muzzleVel = !isDirectMode && s.muzzleVelMs > refVel ? s.muzzleVelMs : refVel;
    const kAir = !isDirectMode && muzzleVel > refVel
      ? Math.log(muzzleVel / refVel) / Math.max(0.5, ray.targetRangeM)
      : 0;

    let vCur = isDirectMode ? refVel : muzzleVel;
    let lastDistM = 0;
    let preDestab = false;
    let terminated = false;
    let hasPassedPrimary = false;
    let primaryOutcome = null;
    let segStart = { xM: ray.origin.xM, yM: ray.origin.yM };
    let segPhase = 'flight';
    const pendingCovers = [];
    const segments = [];
    const markers = [];
    let stopReason = ray.maxEnd.hitGround ? 'ground' : 'max_range';

    for (const ev of ray.events) {
      if (ev.kind === 'obstacle') {
        if (!ev.blocked || manualCoverMode) continue;

        vCur *= Math.exp(-kAir * Math.max(0, ev.distanceM - lastDistM));
        lastDistM = ev.distanceM;

        const covStep = evaluateSingleCoverBarrier({
          ammo: s.ammo,
          velocityMs: vCur,
          angleOfFallDeg: s.angleOfFallDeg,
          cover: ev,
          preDestabilized: preDestab
        });
        if (!covStep) continue;

        pendingCovers.push(covStep.coverResult);
        vCur = covStep.exitVelMs;
        preDestab = covStep.destabilized;

        if (!covStep.penetrated) {
          segments.push({ x1M: segStart.xM, y1M: segStart.yM, x2M: ev.xM, y2M: ev.yM, phase: segPhase });
          markers.push({
            xM: ev.xM,
            yM: ev.yM,
            kind: 'cover_stop',
            label: covStep.coverResult.sourceLabel || covStep.coverResult.label
          });
          if (!hasPassedPrimary && !primaryOutcome && info.hitZone && info.hitZone !== 'Miss') {
            primaryOutcome = buildCoverStopResult({
              ammo: s.ammo,
              hitZone: info.hitZone,
              zoneProfile: info.zoneProfile,
              anatomyHits: info.anatomyHits,
              angleOfFallDeg: s.angleOfFallDeg,
              target: targetCombatant,
              coverResults: [...pendingCovers]
            });
            recordVictimHit({
              combatant: targetCombatant,
              isPrimaryTarget: true,
              distanceM: ray.targetRangeM,
              hitZone: info.hitZone,
              terminal: primaryOutcome,
              shotIdx: idx,
              impactXCm: info.impactXCm,
              impactYCm: info.impactYCm,
              aspect: ev.aspect || 'front',
              entryVelMs: vCur,
              anatomyHits: info.anatomyHits
            });
          }
          stopReason = 'cover';
          terminated = true;
          break;
        }

        markers.push({
          xM: ev.xM,
          yM: ev.yM,
          kind: 'cover_pen',
          label: (covStep.coverResult.sourceLabel || covStep.coverResult.label) + ' (' + Math.round(covStep.exitVelMs) + ' m/s)'
        });
        continue;
      }

      if (ev.kind === 'combatant') {
        const cSil = resolveSilhouetteKey({ combatant: ev.combatant, simMode: 'full', meleeWeapons: cachedMeleeWeaponsRef });
        const cHit = ev.isPrimaryTarget
          ? { hitZone: info.hitZone, hitLimb: info.hitLimb || null, zoneProfile: info.zoneProfile, anatomyHits: info.anatomyHits }
          : evaluateCachedSilhouetteHit(
              silhouetteEvalCache.get(cSil.pathPrefix + '|' + ev.aspect),
              ev.combatant,
              ev.localXCm,
              ev.localYCm
            );

        if (!cHit.hitZone || cHit.hitZone === 'Miss') {
          if (ev.isPrimaryTarget) {
            hasPassedPrimary = true;
            segPhase = 'overpen';
          }
          continue;
        }

        vCur *= Math.exp(-kAir * Math.max(0, ev.distanceM - lastDistM));
        lastDistM = ev.distanceM;

        const cOv = getOvFor(ev.combatant.id);
        const prot = resolveTerminalProtection(ev.combatant, cOv, []);
        const hasManualCovForC = Boolean(cOv?.coverMaterial && cOv.coverMaterial !== 'auto');
        const hitX = ev.isPrimaryTarget ? info.impactXCm : ev.localXCm;
        const hitY = ev.isPrimaryTarget ? info.impactYCm : ev.localYCm;
        const shieldCov = !hasManualCovForC ? resolveHeldShieldCover(ev.combatant, ev.aspect, hitX, hitY) : null;
        const localCovers = shieldCov ? [shieldCov] : (hasManualCovForC ? prot.covers : []);

        const term = simulateTerminalBallistics({
          ammo: s.ammo,
          impactVelocityMs: vCur,
          hitZone: cHit.hitZone,
          hitLimb: cHit.hitLimb || null,
          zoneProfile: cHit.zoneProfile,
          anatomyHits: cHit.anatomyHits,
          angleOfFallDeg: s.angleOfFallDeg,
          target: ev.combatant,
          covers: localCovers,
          preCoverResults: ev.isPrimaryTarget && manualCoverMode ? [] : pendingCovers,
          preDestabilized: preDestab,
          bodyArmorId: prot.bodyArmorId,
          helmetId: prot.helmetId
        });
        pendingCovers.length = 0;

        segments.push({ x1M: segStart.xM, y1M: segStart.yM, x2M: ev.xM, y2M: ev.yM, phase: segPhase });

        if (term) {
          recordVictimHit({
            combatant: ev.combatant,
            isPrimaryTarget: ev.isPrimaryTarget,
            distanceM: ev.distanceM,
            hitZone: cHit.hitZone,
            hitLimb: cHit.hitLimb || null,
            terminal: term,
            shotIdx: idx,
            impactXCm: ev.isPrimaryTarget ? info.impactXCm : ev.localXCm,
            impactYCm: ev.isPrimaryTarget ? info.impactYCm : ev.localYCm,
            aspect: ev.aspect,
            entryVelMs: vCur,
            anatomyHits: cHit.anatomyHits
          });
        }
        if (ev.isPrimaryTarget) {
          hasPassedPrimary = true;
          primaryOutcome = term;
        }

        if (!term || !term.exited || term.exitVelocityMs <= 15) {
          stopReason = term?.stoppedBy === 'armor' ? 'armor' : term?.stoppedBy === 'cover' ? 'cover' : 'body';
          markers.push({
            xM: ev.xM,
            yM: ev.yM,
            kind: stopReason === 'armor' ? 'armor_stop' : stopReason === 'cover' ? 'cover_stop' : 'body_stop',
            label: ev.combatant.name
          });
          terminated = true;
          break;
        }

        markers.push({
          xM: ev.xM,
          yM: ev.yM,
          kind: 'body_exit',
          label: ev.combatant.name + ' (Exit ' + Math.round(term.exitVelocityMs) + ' m/s)'
        });
        segStart = { xM: ev.xM, yM: ev.yM };
        segPhase = 'overpen';
        vCur = term.exitVelocityMs;
        preDestab = true;
      }
    }

    if (!terminated) {
      segments.push({
        x1M: segStart.xM,
        y1M: segStart.yM,
        x2M: ray.maxEnd.xM,
        y2M: ray.maxEnd.yM,
        phase: segPhase
      });
      if (ray.maxEnd.hitGround) {
        markers.push({ xM: ray.maxEnd.xM, yM: ray.maxEnd.yM, kind: 'ground', label: 'Ground Impact' });
      }
    }

    primaryTerminalResults[idx] = primaryOutcome;
    rayTraces[idx] = {
      shotIdx: idx,
      origin: ray.origin,
      rayAzDeg: ray.dir.rayAzDeg,
      segments,
      markers,
      stopReason
    };
  });

  const victimSummaries = [...victimsMap.values()]
    .map((v) => ({
      combatantId: v.combatantId,
      combatant: v.combatant,
      isPrimaryTarget: v.isPrimaryTarget,
      distanceM: v.minDistanceM,
      hits: v.hits,
      combined: combineBurstTerminalResults(v.hits.map((h) => h.terminal))
    }))
    .sort((a, b) => a.distanceM - b.distanceM);

  return {
    primaryTerminalResults,
    rayTraces,
    victimSummaries,
    totalShots: shotInputs.length
  };
}

function renderMultiTargetPanel(engagement, selectedShotIdx, targetCombatant, mapContext) {
  const panel = document.getElementById('multi-target-panel');
  const listEl = document.getElementById('multi-target-list');
  const badgeEl = document.getElementById('multi-target-summary-badge');
  const tpl = document.getElementById('tpl-victim-card');
  if (!panel || !listEl || !tpl) return null;

  const victims = engagement?.victimSummaries || [];
  const isExplosive = engagement?.kind === 'explosive';
  const hasSecondaryHit = victims.some((v) => !v.isPrimaryTarget);
  const inspectedId = mapContext?.inspectedCombatantId || null;
  const activeInspect = inspectedId ? victims.find((v) => v.combatantId === inspectedId) : null;

  if (!isExplosive && !hasSecondaryHit && victims.length <= 1) {
    panel.classList.add('hidden');
    listEl.replaceChildren();
    return null;
  }
  if (isExplosive && victims.length === 0) {
    panel.classList.add('hidden');
    listEl.replaceChildren();
    return null;
  }

  panel.classList.remove('hidden');
  const anyOverpen = (engagement?.rayTraces || []).some((rt) =>
    rt?.markers?.some((m) => m.kind === 'body_exit')
  );
  badgeEl.textContent = isExplosive
    ? victims.length + ' Combatants in Blast / Frag Radius'
    : victims.length + ' Combatants Struck' + (anyOverpen ? ' • Overpenetration' : '');

  listEl.replaceChildren();
  victims.forEach((v) => {
    const frag = tpl.content.cloneNode(true);
    const card = frag.querySelector('.victim-card');
    const isInspecting = Boolean(activeInspect && activeInspect.combatantId === v.combatantId);
    if (isInspecting) card.classList.add('is-inspecting');

    card.querySelector('.victim-name').textContent = v.combatant.name;
    const roleBadge = card.querySelector('.victim-role-badge');
    if (v.burn) {
      roleBadge.textContent = '@ ' + v.distanceM.toFixed(1) + 'm • ' + v.burn.burnDegree + '° Burn (' + (v.burn.burnTbsaPct || 0).toFixed(0) + '% TBSA)';
      roleBadge.style.color = v.burn.burnDegree >= 3 ? '#ff6b6b' : '#fb923c';
    } else if (v.blast) {
      roleBadge.textContent = '@ ' + v.distanceM.toFixed(1) + 'm • ' + Math.round(v.blast.peakOverpressureKpa) + ' kPa';
      roleBadge.style.color = v.blast.peakOverpressureKpa >= 110 ? '#d9534f' : '#f0ad4e';
    } else {
      roleBadge.textContent = v.isPrimaryTarget
        ? 'Primary @ ' + v.distanceM.toFixed(1) + 'm'
        : 'Downrange @ ' + v.distanceM.toFixed(1) + 'm';
      roleBadge.style.color = v.isPrimaryTarget ? '#d9534f' : '#f0ad4e';
    }

    const hitZones = [...new Set(v.hits.map((h) => shortHitZoneLabel(h.hitZone)))].join(', ');
    card.querySelector('.victim-hits').textContent = v.burn
      ? ((v.burn.inSplashPool ? 'Direct Fuel Splash' : 'Radiant Flash') + ' • ' + Math.round(v.burn.heatFluxKwM2 || 0) + ' kW/m²')
      : v.blast
        ? (v.hits.length + ' Frags' + (hitZones ? ' (' + hitZones + ')' : ' (Blast Concussion)'))
        : (v.hits.length + '/' + engagement.totalShots + ' Hits (' + hitZones + ')');

    const c = v.combined;
    const incapEl = card.querySelector('.victim-incap');
    incapEl.textContent = 'Incap ' + c.incapacitationPct + '% (' + c.bleedRate + ')';
    incapEl.style.color = c.incapacitationPct >= 75 ? '#ff6b6b' : c.incapacitationPct >= 40 ? '#d99b38' : '#3fb950';

    const sr = c.survivalRates;
    card.querySelector('.victim-surv').textContent =
      'Surv ' + sr.untreatedPct + '/' + sr.firstAidPct + '/' + sr.aidStationPct + '/' + sr.hospitalPct + '%';

    const btn = card.querySelector('.btn-victim-inspect');
    btn.textContent = isInspecting ? 'Viewing' : 'Inspect Wound';
    btn.classList.toggle('btn-primary', isInspecting);
    btn.addEventListener('click', () => {
      mapContext?.onInspectVictim?.(isInspecting ? null : v.combatantId);
    });

    listEl.appendChild(frag);
  });

  if (!activeInspect) return null;
  const hitForShot = activeInspect.hits.find((h) => h.shotIdx === selectedShotIdx);
  const picked = hitForShot || activeInspect.hits.reduce((best, h) =>
    (h.terminal?.totalEnergyDepositedJ || 0) > (best?.terminal?.totalEnergyDepositedJ || -1) ? h : best
  , activeInspect.hits[0]);

  return picked
    ? {
        victim: activeInspect,
        combatant: activeInspect.combatant,
        isPrimaryTarget: activeInspect.isPrimaryTarget,
        hitZone: picked.hitZone,
        terminal: picked.terminal,
        pickedHit: picked
      }
    : null;
}

async function applySecondaryTargetPlaneView({
  inspectView,
  primaryTarget,
  primaryAspect,
  selectedShotIdx,
  showAnatomy,
  onSelectShot,
  massGrains
}) {
  const targetBox = document.querySelector('.target-box');
  const titleEl = document.getElementById('target-plane-title');
  const aspectSel = document.getElementById('target-aspect-select');

  if (!inspectView || inspectView.isPrimaryTarget || !inspectView.victim) {
    targetBox?.classList.remove('is-inspecting-secondary');
    if (titleEl) titleEl.textContent = 'Target Plane (cm)';
    if (aspectSel && primaryAspect) aspectSel.value = primaryAspect;
    return;
  }

  const v = inspectView.victim;
  const hits = v.hits || [];
  let activeLocalIdx = hits.findIndex((h) => h.shotIdx === selectedShotIdx);
  if (activeLocalIdx === -1 && hits.length > 0) {
    activeLocalIdx = hits.reduce(
      (bestIdx, h, i) => ((h.terminal?.totalEnergyDepositedJ || 0) > (hits[bestIdx]?.terminal?.totalEnergyDepositedJ || -1) ? i : bestIdx),
      0
    );
  }
  const picked = hits[activeLocalIdx] || inspectView.pickedHit;
  if (!picked) return;

  targetBox?.classList.add('is-inspecting-secondary');
  if (titleEl) titleEl.textContent = 'Target Plane — ' + v.combatant.name + ' (cm)';
  if (aspectSel) aspectSel.value = picked.aspect || 'front';

  const secInfo = await renderTargetSVG(
    hits.map((h) => ({ xCm: h.impactXCm, yCm: h.impactYCm })),
    v.combatant,
    picked.aspect || 'front',
    null,
    showAnatomy,
    true,
    Math.max(0, activeLocalIdx),
    (localIdx) => {
      const targetHit = hits[localIdx];
      if (targetHit && onSelectShot) onSelectShot(targetHit.shotIdx);
    }
  );
  if (secInfo && Array.isArray(secInfo.shotInfos)) {
    secInfo.shotInfos.forEach((si, i) => {
      const term = hits[i]?.terminal;
      if (si && si.marker) {
        const dotColor = !term ? '#8b949e' : (term.stoppedBy ? '#3fb950' : '#ff4d4d');
        si.marker.core.setAttribute('fill', dotColor);
        if (!si.marker.isSelected) si.marker.halo.setAttribute('fill', dotColor);
      }
    });
  }

  const coordsEl = document.getElementById('res-impact-coords');
  const zoneEl = document.getElementById('res-hit-zone');
  const velEl = document.getElementById('res-vel');
  const engEl = document.getElementById('res-energy');
  if (coordsEl) {
    coordsEl.textContent = '(' + fmtSigned(picked.impactXCm || 0) + ', ' + fmtSigned(picked.impactYCm || 0) + ') cm';
  }
  if (zoneEl) {
    const organNames = [...new Set((picked.anatomyHits || []).map((h) => h.organ))];
    const organsLabel = organNames.length > 0 ? ' (' + organNames.join(', ') + ')' : '';
    zoneEl.textContent = picked.hitZone + organsLabel;
    zoneEl.style.color = '#ff6b6b';
  }
  if (velEl && Number.isFinite(picked.entryVelMs)) {
    velEl.textContent = picked.entryVelMs.toFixed(1) + ' m/s';
  }
  if (engEl && Number.isFinite(picked.entryVelMs) && Number.isFinite(massGrains)) {
    const eJ = 0.5 * (massGrains * 0.00006479891) * picked.entryVelMs * picked.entryVelMs;
    engEl.textContent = Math.round(eJ) + ' J';
  }
}

export async function renderDirectShotResults(directShot, targetCombatant, targetAspect, showAnatomy = false, terminalOverrides = null, mapContext = null) {
  document.getElementById('burst-results-bar')?.classList.add('hidden');
  document.getElementById('multi-target-panel')?.classList.add('hidden');
  const hitKind = directShot?.hitKind || 'ballistic';
  const isBurnDirect = hitKind === 'burn';
  const isMeleeDirect = hitKind !== 'ballistic' && !isBurnDirect;
  const swingDir = hitKind === 'cut' ? (SWING_DIRECTIONS[directShot?.swingClock || '1:30'] || SWING_DIRECTIONS['1:30']) : null;
  let meleeOverlay = null;
  if (isBurnDirect) {
    const covMode = directShot?.burnCoverage || 'region';
    meleeOverlay = {
      burnSpec: {
        preview: !directShot?.placed,
        coverageMode: covMode,
        customTbsaPct: Math.max(0.5, Number(directShot?.burnCustomTbsaPct) || 9),
        impactXCm: directShot?.placed ? directShot.xCm : 0,
        impactYCm: directShot?.placed ? directShot.yCm : 33,
        degree: 2
      }
    };
  } else if (hitKind === 'cut' && swingDir) {
    meleeOverlay = {
      swingDir,
      cutSpec: { lenCm: Math.max(1, Number(directShot?.contactLenCm) || 10), isPreview: !directShot?.placed }
    };
  } else if (hitKind === 'blunt') {
    meleeOverlay = {
      bluntSpec: { areaCm2: Math.max(1, Number(directShot?.contactAreaCm2) || 12) }
    };
  }

  const coords = directShot && directShot.placed
    ? { xCm: directShot.xCm, yCm: directShot.yCm }
    : null;
  let renderInfo = await renderTargetSVG(coords, targetCombatant, targetAspect, directShot?.placed ? null : { preset: 'custom', xCm: 0, yCm: 33 }, showAnatomy, true, 0, null, null, meleeOverlay);
  if (!renderInfo) return null;

  clearReadoutFields();
  document.getElementById('res-aim').textContent = 'Direct Placement' + (hitKind !== 'ballistic' ? ' (' + hitKind.toUpperCase() + ')' : '');
  const zoneEl = document.getElementById('res-hit-zone');

  if (!directShot || !directShot.placed) {
    zoneEl.textContent = hitKind !== 'ballistic' ? 'Click Target to Place ' + hitKind.toUpperCase() : 'Click Target';
    zoneEl.style.color = '#8b949e';
    renderTerminalPanel(null, null);
    syncTermApplyBar({ combatant: null });
    return null;
  }

  if (isBurnDirect) {
    const prot = resolveTerminalProtection(targetCombatant, terminalOverrides, []);
    const covMode = directShot.burnCoverage || 'spot';
    if (renderInfo.hitZone === 'Miss' && covMode !== 'aspect' && covMode !== 'custom') {
      if (renderInfo.marker) {
        renderInfo.marker.core.setAttribute('fill', '#f0ad4e');
        if (!renderInfo.marker.isSelected) renderInfo.marker.halo.setAttribute('fill', '#f0ad4e');
      }
      document.getElementById('res-burst-shot').textContent = 'Direct BURN • Missed Silhouette';
      zoneEl.textContent = 'Miss';
      zoneEl.style.color = '#8b949e';
      renderTerminalPanel(null, null);
      syncTermApplyBar({ combatant: null });
      return { kind: 'direct_burn', primaryTarget: targetCombatant, terminal: null, hitZone: 'Miss' };
    }

    const burnZone = renderInfo.hitZone === 'Miss' ? 'Torso (Flash)' : renderInfo.hitZone;
    const terminal = evaluateBurnTerminal({
      hitZone: burnZone,
      zoneProfile: renderInfo.zoneProfile,
      anatomyHits: renderInfo.anatomyHits || [],
      target: targetCombatant,
      heatFluxKwM2: Math.max(5, Number(directShot.burnHeatFluxKwM2) || 75),
      exposureSec: Math.max(0.1, Number(directShot.burnExposureSec) || 4.0),
      coverageMode: covMode,
      customTbsaPct: Math.max(0.5, Number(directShot.burnCustomTbsaPct) || 9),
      aspect: targetAspect || 'front',
      bodyArmorId: prot.bodyArmorId,
      helmetId: prot.helmetId
    });

    await renderTargetSVG(coords, targetCombatant, targetAspect, null, showAnatomy, true, 0, null, null, {
      burnSpec: {
        preview: false,
        coverageMode: covMode,
        customTbsaPct: Math.max(0.5, Number(directShot.burnCustomTbsaPct) || 9),
        hitZone: burnZone,
        tbsaPct: terminal?.burnTbsaPct || terminal?.exposedTbsaPct,
        burnAreaCm2: terminal?.burnAreaCm2,
        patchRadiusCm: terminal?.burnPatchRadiusCm,
        degree: terminal?.burnDegree || 0,
        stoppedBy: terminal?.stoppedBy || null,
        impactXCm: directShot.xCm,
        impactYCm: directShot.yCm
      }
    });

    document.getElementById('res-burst-shot').textContent =
      'Direct BURN • ' + (terminal?.degreeLabel || (terminal?.burnDegree + '° Burn'));
    document.getElementById('res-impact-coords').textContent =
      '(' + fmtSigned(renderInfo.impactXCm) + ', ' + fmtSigned(renderInfo.impactYCm) + ') cm';
    zoneEl.textContent = burnZone + ' • ' + (terminal?.burnTbsaPct || 0).toFixed(1) + '% TBSA';
    zoneEl.style.color = terminal?.burnDegree >= 3 ? '#ff6b6b' : '#fb923c';
    document.getElementById('res-vel').textContent =
      Math.round(terminal?.heatFluxKwM2 || directShot.burnHeatFluxKwM2 || 75) + ' kW/m² × ' + Number(directShot.burnExposureSec || 4).toFixed(1) + ' s';
    document.getElementById('res-energy').textContent = (terminal?.netDoseKjM2 || 0) + ' kJ/m² dose';

    renderTerminalPanel(terminal, burnZone, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ terminal, combatant: terminal?.prognosis ? targetCombatant : null });
    return {
      kind: 'direct_burn',
      primaryTarget: targetCombatant,
      terminal,
      hitZone: burnZone
    };
  }

  if (isMeleeDirect) {
    const eJ = Math.max(1, Number(directShot.meleeEnergyJ) || 120);
    const impNs = Math.max(0.5, Number(directShot.meleeImpulseNs) || 28);
    let effMassKg = 2.5;
    let velMs = 8.0;
    let modeProfile = {};
    if (hitKind === 'cut') {
      effMassKg = 2.2;
      velMs = Math.sqrt((2 * eJ) / effMassKg);
      modeProfile = {
        mode: 'swing',
        damageType: 'cut',
        edgeWidthMm: 0.55,
        contactLenCm: Math.max(1, Number(directShot.contactLenCm) || 10),
        bevelDeg: Math.max(10, Number(directShot.bevelDeg) || 24)
      };
    } else if (hitKind === 'pierce') {
      effMassKg = 3.0;
      velMs = Math.sqrt((2 * eJ) / effMassKg);
      modeProfile = {
        mode: 'thrust',
        damageType: 'pierce',
        tipAreaMm2: Math.max(1, Number(directShot.tipAreaMm2) || 6.0),
        taperDeg: Math.max(8, Number(directShot.taperDeg) || 20)
      };
    } else {
      velMs = (2 * eJ) / impNs;
      effMassKg = (impNs * impNs) / (2 * eJ);
      modeProfile = {
        mode: 'swing',
        damageType: 'blunt',
        tipAreaMm2: Math.max(1, Number(directShot.contactAreaCm2) || 12) * 100
      };
    }
    const impulseOut = hitKind === 'blunt' ? impNs : Math.sqrt(2 * effMassKg * eJ);
    const prot = resolveTerminalProtection(targetCombatant, terminalOverrides, []);
    const terminal = evaluateMeleeTerminal({
      hitZone: renderInfo.hitZone,
      hitLimb: renderInfo.hitLimb || null,
      zoneProfile: renderInfo.zoneProfile,
      anatomyHits: renderInfo.anatomyHits || [],
      target: targetCombatant,
      atkWeapon: { name: 'Direct ' + hitKind.toUpperCase() },
      kinematics: {
        attackMode: modeProfile.mode,
        damageType: hitKind,
        modeProfile,
        velocityMs: velMs,
        effectiveMassKg: effMassKg,
        kineticEnergyJ: eJ,
        impulseNs: impulseOut
      },
      exchange: {
        outcome: 'clean_hit',
        summary: 'Direct Placed ' + hitKind.toUpperCase(),
        energyMultiplier: 1.0,
        shieldIntercepted: false
      },
      bodyArmorId: prot.bodyArmorId,
      helmetId: prot.helmetId,
      defShield: null
    });

    if (renderInfo.marker) {
      const dotColor = renderInfo.hitZone === 'Miss' ? '#f0ad4e' : (terminal?.stoppedBy ? '#3fb950' : '#ff4d4d');
      renderInfo.marker.core.setAttribute('fill', dotColor);
      if (!renderInfo.marker.isSelected) renderInfo.marker.halo.setAttribute('fill', dotColor);
      (renderInfo.marker.cutVisual?.cutSegEls || []).forEach((el) => el.setAttribute('stroke', dotColor));
      if (renderInfo.marker.bluntRing) renderInfo.marker.bluntRing.setAttribute('stroke', dotColor);
    }

    document.getElementById('res-burst-shot').textContent = 'Direct Melee ' + hitKind.toUpperCase();
    document.getElementById('res-impact-coords').textContent =
      '(' + fmtSigned(renderInfo.impactXCm) + ', ' + fmtSigned(renderInfo.impactYCm) + ') cm';
    const organNames = [...new Set((renderInfo.anatomyHits || []).map((h) => h.organ))];
    const organsLabel = organNames.length > 0 ? ' (' + organNames.join(', ') + ')' : '';
    const crossList = renderInfo.zonesCrossed || [];
    const crossTag = hitKind === 'cut' && crossList.length > 1
      ? ' [' + crossList.map((z) => z.split(' ')[0]).join(' + ') + ']'
      : '';
    zoneEl.textContent = renderInfo.hitZone + organsLabel + crossTag;
    zoneEl.style.color = renderInfo.hitZone === 'Miss' ? '#8b949e' : '#ff6b6b';
    document.getElementById('res-vel').textContent = velMs.toFixed(1) + ' m/s (' + impulseOut.toFixed(1) + ' N·s)';
    document.getElementById('res-energy').textContent = Math.round(eJ) + ' J';

    renderTerminalPanel(terminal, renderInfo.hitZone, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ terminal, combatant: terminal?.prognosis ? targetCombatant : null });
    return {
      kind: 'direct_melee',
      primaryTarget: targetCombatant,
      terminal,
      hitZone: renderInfo.hitZone
    };
  }

  const impactSpeed = Math.max(0, Number(directShot.impactVelocityMs) || 0);
  const massGrains = Math.max(1, Number(directShot.massGrains) || 175);
  const massKg = massGrains * 0.00006479891;
  const impactEnergyJ = 0.5 * massKg * impactSpeed * impactSpeed;
  const angleDeg = Number(directShot.angleOfFallDeg) || 0;

  document.getElementById('res-impact-coords').textContent =
    '(' + fmtSigned(renderInfo.impactXCm) + ', ' + fmtSigned(renderInfo.impactYCm) + ') cm';
  const organNames = [...new Set((renderInfo.anatomyHits || []).map((h) => h.organ))];
  const organsLabel = organNames.length > 0 ? ' (' + organNames.join(', ') + ')' : '';
  zoneEl.textContent = renderInfo.hitZone + organsLabel;
  zoneEl.style.color = renderInfo.hitZone === 'Miss' ? '#8b949e' : '#ff6b6b';

  document.getElementById('res-vel').textContent = impactSpeed.toFixed(1) + ' m/s';
  document.getElementById('res-energy').textContent = Math.round(impactEnergyJ) + ' J';
  document.getElementById('res-angle').textContent = angleDeg.toFixed(2) + '°';

  const syntheticAmmo = {
    bulletType: directShot.bulletType || 'FMJ',
    massGrains,
    diameterMm: Math.max(1, Number(directShot.diameterMm) || 7.82),
    lengthMm: Math.max(1, Number(directShot.lengthMm) || 31.5)
  };
  const engagement = await propagateMapShots({
    shotInputs: [{
      shotIdx: 0,
      ammo: syntheticAmmo,
      impactVelocity: impactSpeed,
      muzzleVelMs: impactSpeed,
      angleOfFallDeg: angleDeg,
      info: renderInfo
    }],
    targetCombatant,
    terminalOverrides,
    mapContext,
    isDirectMode: true
  });
  engagement.selectedShotIdx = 0;
  const inspectView = renderMultiTargetPanel(engagement, 0, targetCombatant, mapContext);
  await applySecondaryTargetPlaneView({
    inspectView,
    primaryTarget: targetCombatant,
    primaryAspect: targetAspect,
    selectedShotIdx: 0,
    showAnatomy,
    onSelectShot: null,
    massGrains
  });
  const primaryTerm = engagement.primaryTerminalResults[0] || null;
  const activeVSum =
    inspectView?.victim ||
    (engagement.victimSummaries || []).find((v) => v.combatantId === targetCombatant?.id) ||
    null;
  engagement.activeVictimId = activeVSum?.combatantId || targetCombatant?.id || null;

  if (inspectView) {
    renderTerminalPanel(inspectView.terminal, inspectView.hitZone, inspectView.combatant, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: inspectView.victim, combatant: inspectView.combatant });
  } else {
    renderTerminalPanel(primaryTerm, renderInfo.hitZone, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: activeVSum, terminal: primaryTerm, combatant: targetCombatant });
  }
  syncSimpleVerdictBox();
  return engagement;
}

export async function renderSimulationResults(
  burstOrSingleResult,
  sightMode,
  targetCombatant,
  targetAspect,
  aimPoint,
  ammo = null,
  showAnatomy = false,
  terminalOverrides = null,
  selectedShotIdx = 0,
  onSelectShot = null,
  mapContext = null
) {
  const burstData = burstOrSingleResult && Array.isArray(burstOrSingleResult.shots) ? burstOrSingleResult : null;
  const shots = burstData ? burstData.shots : (burstOrSingleResult ? [burstOrSingleResult] : []);
  const safeIdx = Math.min(Math.max(0, selectedShotIdx), Math.max(0, shots.length - 1));
  const coordsList = shots.map((s) => (sightMode === 'zeroed' ? s.zeroedCoords : s.boreCoords));
  const patternPois =
    burstData && burstData.isMultiPellet && Array.isArray(burstData.shellPois)
      ? burstData.shellPois.map((p) => {
          const c = sightMode === 'zeroed' ? p.zeroedCoords : p.boreCoords;
          return { xCm: c.xCm, yCm: c.yCm, patternSigmaCm: p.patternSigmaCm };
        })
      : null;

  const renderInfo = await renderTargetSVG(
    coordsList,
    targetCombatant,
    targetAspect,
    aimPoint,
    showAnatomy,
    false,
    safeIdx,
    onSelectShot,
    patternPois
  );
  if (!renderInfo) return null;

  if (aimPoint) {
    aimPoint.xCm = renderInfo.aimXCm;
    aimPoint.yCm = renderInfo.aimYCm;
    syncAimControls(aimPoint);
  }

  document.getElementById('res-aim').textContent =
    '(' + fmtSigned(renderInfo.aimXCm) + ', ' + fmtSigned(renderInfo.aimYCm) + ') cm';

  const zoneEl = document.getElementById('res-hit-zone');
  if (shots.length === 0) {
    document.getElementById('burst-results-bar')?.classList.add('hidden');
    document.getElementById('multi-target-panel')?.classList.add('hidden');
    clearReadoutFields();
    renderWorkbenchImpairmentCallout([{ role: 'Attacker', combatant: mapContext?.shooter }]);
    const flying = (mapContext?.flyingBullets || []).filter((b) => b.status === 'flying');
    if (flying.length > 0) {
      const activeB = flying[flying.length - 1];
      const rem = Math.max(0, (activeB.impactTimeSec || 0) - (activeB.elapsedSec || 0));
      const leadShot = activeB.simResult?.shots?.[0];
      zoneEl.textContent = 'In Flight (T-' + rem.toFixed(2) + 's)';
      zoneEl.style.color = '#38bdf8';
      document.getElementById('res-tof').textContent = (leadShot?.timeOfFlight || activeB.impactTimeSec).toFixed(3) + ' s (Flight)';
      if (leadShot?.internal) renderInternalLaunchStats(leadShot.internal);
      renderTerminalPanel(null, null);
      syncTermApplyBar({ combatant: null });
    } else {
      zoneEl.textContent = 'Ready';
      zoneEl.style.color = '#8b949e';
      renderTerminalPanel(null, null);
      syncTermApplyBar({ combatant: null });
    }
    return null;
  }

  const engagement = await propagateMapShots({
    shotInputs: shots.map((shotRes, idx) => ({
      shotIdx: idx,
      ammo,
      impactVelocity: shotRes.impactVelocity,
      muzzleVelMs: shotRes.internal?.muzzleVelocityMs || shotRes.impactVelocity,
      angleOfFallDeg: shotRes.angleOfFallDeg,
      info: renderInfo.shotInfos[idx]
    })),
    targetCombatant,
    terminalOverrides,
    mapContext,
    isDirectMode: false
  });
  engagement.selectedShotIdx = safeIdx;
  const terminalResults = engagement.primaryTerminalResults;

  shots.forEach((_, idx) => {
    const info = renderInfo.shotInfos[idx];
    const term = terminalResults[idx];
    if (info && info.marker) {
      const dotColor = info.hitZone === 'Miss'
        ? '#f0ad4e'
        : (!term ? '#8b949e' : (term.stoppedBy ? '#3fb950' : '#ff4d4d'));
      info.marker.core.setAttribute('fill', dotColor);
      if (!info.marker.isSelected) {
        info.marker.halo.setAttribute('fill', dotColor);
      }
    }
  });

  const inspectView = renderMultiTargetPanel(engagement, safeIdx, targetCombatant, mapContext);
  renderBurstSummaryBar(
    burstData,
    renderInfo.shotInfos,
    terminalResults,
    safeIdx,
    onSelectShot,
    inspectView?.victim || null
  );

  const result = shots[safeIdx];
  const coords = coordsList[safeIdx];
  const selInfo = renderInfo.shotInfos[safeIdx] || renderInfo;
  const selTerminal = terminalResults[safeIdx] || null;

  document.getElementById('res-burst-shot').textContent =
    burstData && burstData.isMultiPellet
      ? 'Shell #' + (result.shellNumber || 1) + '/' + burstData.shellCount + ' • Pellet #' + (result.pelletNumber || 1) + '/' + burstData.pelletCount + ' @ ' + (result.shotTimeSec || 0).toFixed(3) + ' s'
      : (shots.length > 1
          ? 'Shot #' + (safeIdx + 1) + ' / ' + shots.length + ' @ ' + (result.shotTimeSec || 0).toFixed(3) + ' s'
          : 'Single Shot (0.000 s)');
  const recOff = result.recoilOffsetMoa || { pitchMoa: 0, yawMoa: 0 };
  document.getElementById('res-recoil-offset').textContent =
    fmtSignedMoa(recOff.pitchMoa) + ' V / ' + fmtSignedMoa(recOff.yawMoa) + ' H';
  const holdEl = document.getElementById('res-holdover');
  if (holdEl) {
    const h = result.holdoverAppliedMoa || burstData?.holdoverAppliedMoa;
    if (h && (Math.abs(h.elevMoa || 0) >= 0.01 || Math.abs(h.windMoa || 0) >= 0.01)) {
      const eTxt = (h.elevMoa >= 0 ? '+' : '') + h.elevMoa.toFixed(2) + '↑';
      const wTxt = (h.windMoa >= 0 ? '+' : '') + h.windMoa.toFixed(2) + '→';
      holdEl.textContent = `${eTxt} / ${wTxt} MOA`;
    } else {
      holdEl.textContent = 'Uncompensated (0.00 MOA)';
    }
  }

  document.getElementById('res-coords').textContent =
    '(' + fmtSigned(coords.xCm) + ', ' + fmtSigned(coords.yCm) + ') cm';
  document.getElementById('res-impact-coords').textContent =
    '(' + fmtSigned(selInfo.impactXCm) + ', ' + fmtSigned(selInfo.impactYCm) + ') cm';

  const organNames = [...new Set((selInfo.anatomyHits || []).map((h) => h.organ))];
  const organsLabel = organNames.length > 0 ? ' (' + organNames.join(', ') + ')' : '';
  zoneEl.textContent = selInfo.hitZone + organsLabel;
  zoneEl.style.color = selInfo.hitZone === 'Miss' ? '#8b949e' : '#ff6b6b';

  if (result.dispersion) {
    const d = result.dispersion;
    const s = d.shooter;
    document.getElementById('res-dispersion').textContent =
      d.totalMoa.radialMoa.toFixed(2) + ' MOA (' + d.linearCm.radialCm.toFixed(1) + ' cm)';
    const extraTags = [];
    if (Number.isFinite(s.visSigmaMoa) && s.visSigmaMoa > 0.05) {
      extraTags.push('Vis +' + s.visSigmaMoa.toFixed(1) + 'σ');
    }
    if (Number.isFinite(s.moveSigmaMoa) && s.moveSigmaMoa > 0.05) {
      extraTags.push('Move +' + s.moveSigmaMoa.toFixed(1) + 'σ');
    }
    if (Number.isFinite(s.targetLeadSigmaMoa) && s.targetLeadSigmaMoa > 0.05) {
      extraTags.push('Lead +' + s.targetLeadSigmaMoa.toFixed(1) + 'σ');
    }
    const extraSuffix = extraTags.length > 0 ? ' • ' + extraTags.join(' • ') : '';
    document.getElementById('res-dispersion-detail').textContent =
      d.weapon.radialMoa.toFixed(2) + ' / ' + s.radialMoa.toFixed(2) + ' MOA' + extraSuffix;
    const rollTag = (s.isAutoRoll ? 'Auto ' : '') + s.d100Roll;
    const clkTag = (s.isAutoClock ? 'Auto ' : '') + s.clockLabel;
    document.getElementById('res-shooter-roll').textContent =
      'd100: ' + rollTag + ' @ ' + clkTag + ' (1σ ' + s.totalSigmaMoa.toFixed(2) + ' MOA)';
    const visCell = document.getElementById('res-vis-contrast');
    if (visCell) {
      if (Number.isFinite(s.visContrastPct)) {
        const vSig = Number.isFinite(s.visSigmaMoa) && s.visSigmaMoa > 0.05 ? ' (+' + s.visSigmaMoa.toFixed(1) + ' MOA)' : '';
        const effV = Number.isFinite(s.effectiveVisibilityM) ? ' • Eff ' + Math.round(s.effectiveVisibilityM) + 'm' : '';
        const optTag = s.opticShortLabel ? ' [' + s.opticShortLabel + ']' : '';
        const irTag = s.irBlockedHit ? ' [IR-Blocked]' : '';
        visCell.textContent = s.visContrastPct + '% Contrast' + optTag + irTag + effV + vSig;
      } else {
        visCell.textContent = '100% Contrast (Clear)';
      }
    }
  } else {
    document.getElementById('res-dispersion').textContent = '—';
    document.getElementById('res-dispersion-detail').textContent = '—';
    document.getElementById('res-shooter-roll').textContent = '—';
    const visCell = document.getElementById('res-vis-contrast');
    if (visCell) visCell.textContent = '—';
  }

  renderInternalLaunchStats(result.internal || null);

  document.getElementById('res-tof').textContent = result.timeOfFlight.toFixed(3) + ' s';
  document.getElementById('res-vel').textContent = result.impactVelocity.toFixed(1) + ' m/s';
  document.getElementById('res-energy').textContent = Math.round(result.impactEnergyJ) + ' J';
  document.getElementById('res-drop').textContent = fmtSigned(result.verticalDropCm) + ' cm';
  document.getElementById('res-wind').textContent = fmtSigned(result.windageDriftCm) + ' cm';
  document.getElementById('res-coriolis').textContent =
    fmtSigned(result.coriolisHorizCm) + ' / ' + fmtSigned(result.coriolisVertCm) + ' cm';
  document.getElementById('res-spin').textContent = fmtSigned(result.spinDriftCm) + ' cm';
  document.getElementById('res-mach').textContent = 'Mach ' + result.terminalMach.toFixed(2);
  document.getElementById('res-angle').textContent = result.angleOfFallDeg.toFixed(2) + '°';
  renderWorkbenchImpairmentCallout([{ role: 'Attacker', combatant: mapContext?.shooter }]);

  await applySecondaryTargetPlaneView({
    inspectView,
    primaryTarget: targetCombatant,
    primaryAspect: targetAspect,
    selectedShotIdx: safeIdx,
    showAnatomy,
    onSelectShot,
    massGrains: ammo?.massGrains || 175
  });

  const activeVSum =
    inspectView?.victim ||
    (engagement.victimSummaries || []).find((v) => v.combatantId === targetCombatant?.id) ||
    null;
  engagement.activeVictimId = activeVSum?.combatantId || targetCombatant?.id || null;

  if (inspectView) {
    renderTerminalPanel(inspectView.terminal, inspectView.hitZone, inspectView.combatant, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: inspectView.victim, combatant: inspectView.combatant });
  } else {
    renderTerminalPanel(selTerminal, selInfo.hitZone, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: activeVSum, terminal: selTerminal, combatant: targetCombatant });
  }
  syncSimpleVerdictBox();
  return engagement;
}

export function populateVisionOpticSelect(selectEl) {
  if (!selectEl || selectEl.options.length > 0) return;
  Object.entries(VISION_OPTIC_PRESETS).forEach(([k, o]) => selectEl.add(new Option(o.label, k)));
}

const DM_TAB_LABELS = {
  characters: 'Characters',
  weapons: 'Firearms',
  ammo: 'Ammunition',
  meleeWeapons: 'Melee',
  shields: 'Shields',
  armors: 'Armors',
  explosives: 'Explosives',
  environments: 'Environments'
};

const dmListGroupOpenState = new Map();
const dmFormSectionOpenState = new Map();
let dmFilterTab = '';
let dmFilterQuery = '';

function classifyDataManagerEntry(activeTab, item) {
  const name = String(item?.name || item?.label || '');
  if (activeTab === 'characters') {
    const spSpec = getSpeciesSpec(item?.species);
    return !spSpec.isAnimal
      ? { key: 'human', label: 'Human Combatants', order: 0 }
      : { key: 'animal', label: 'Animals & Wildlife', order: 1 };
  }
  if (activeTab === 'weapons') {
    const cat = item?.weaponCategory || 'firearm';
    if (cat === 'launcher') {
      return { key: 'launchers', label: 'Grenade Launchers', order: 4 };
    }
    if (cat === 'bow' || cat === 'crossbow') {
      return { key: 'archery', label: 'Bows & Crossbows', order: 3 };
    }
    const isShotgun = item?.barrelTwistInches === 0 || /\b(12ga|20ga|410|shotgun|benelli|saiga|870)\b/i.test(name);
    if (isShotgun) return { key: 'shotguns', label: 'Shotguns', order: 2 };
    const isPistol = item?.hands === 1
      || (item?.hands !== 2 && ((Number.isFinite(item?.barrelLengthMm) && item.barrelLengthMm <= 180)
      || /\b(sidearm|pistol|revolver|makarov|m17|m1911|686|glock)\b/i.test(name)));
    if (isPistol) return { key: 'pistols', label: 'Pistols & Revolvers', order: 1 };
    return { key: 'rifles', label: 'Rifles, Carbines & DMRs', order: 0 };
  }
  if (activeTab === 'ammo') {
    const dm = item?.dragModel || 'G1';
    const bt = item?.bulletType || 'FMJ';
    const pc = item?.propellantClass || 'medium_rifle';
    if (dm === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(bt)) {
      return { key: 'arrows', label: 'Arrows & Bolts', order: 4 };
    }
    if (pc === 'shotgun_flake' || bt === 'Pellet' || bt === 'Slug' || dm === 'SPHERE') {
      return { key: 'shotgun', label: 'Shotgun Shells', order: 3 };
    }
    if (pc === 'fast_pistol') {
      return { key: 'pistol', label: 'Pistol & Rimfire', order: 0 };
    }
    if (pc === 'intermediate_rifle') {
      return { key: 'intermediate', label: 'Intermediate Rifle', order: 1 };
    }
    if (pc === 'medium_rifle' || pc === 'slow_magnum') {
      return { key: 'rifle_magnum', label: 'Full-Power & Magnum', order: 2 };
    }
    return { key: 'black_powder', label: 'Black Powder & Other', order: 5 };
  }
  if (activeTab === 'meleeWeapons') {
    const era = item?.era || 'modern';
    if (era === 'natural' || item?.category === 'natural' || item?.category === 'unarmed') {
      return { key: 'natural', label: 'Unarmed & Natural', order: 2 };
    }
    if (era === 'modern' || era === 'ww2') {
      return { key: 'modern', label: 'Modern & Tactical', order: 0 };
    }
    return { key: 'historical', label: 'Historical & Frontier', order: 1 };
  }
  if (activeTab === 'shields') {
    const era = item?.era || 'modern';
    if (era === 'modern' || era === 'ww2') {
      return { key: 'modern', label: 'Modern & Tactical', order: 0 };
    }
    return { key: 'historical', label: 'Historical & Universal', order: 1 };
  }
  if (activeTab === 'armors') {
    if (item?.id === 'none' || Number(item?.massKg) <= 0) {
      return { key: 'none', label: 'Unarmored / None', order: 0 };
    }
    if (item?.slot === 'helmet') {
      return { key: 'helmet', label: 'Helmets & Headgear', order: 3 };
    }
    const era = item?.era || 'modern';
    if (era === 'modern' || era === 'ww2') {
      return { key: 'body_modern', label: 'Body Armor — Modern', order: 1 };
    }
    return { key: 'body_hist', label: 'Body Armor — Historical & Hide', order: 2 };
  }
  if (activeTab === 'explosives') {
    if (item?.delivery === 'launcher') {
      return { key: 'launcher', label: '40mm Launcher Rounds', order: 2 };
    }
    const cat = item?.category || 'frag';
    if (cat === 'smoke' || cat === 'incendiary') {
      return { key: 'utility', label: 'Smoke & Incendiary', order: 1 };
    }
    return { key: 'lethal', label: 'Frag & Blast', order: 0 };
  }
  if (activeTab === 'environments') {
    return (item?.ambientLight || 'daylight') === 'daylight'
      ? { key: 'day', label: 'Daylight & Weather', order: 0 }
      : { key: 'night', label: 'Twilight & Night', order: 1 };
  }
  return { key: 'all', label: DM_TAB_LABELS[activeTab] || 'Entries', order: 0 };
}

function syncDmListToggleButton(btn, container) {
  if (!btn || !container) return;
  const groups = [...container.querySelectorAll('details.dm-list-group')];
  const anyClosed = groups.some((g) => !g.open);
  btn.textContent = anyClosed ? '▾ All' : '▸ Collapse';
  btn.title = anyClosed ? 'Expand all item categories' : 'Collapse all item categories';
  btn.disabled = groups.length <= 1;
}

function syncDmSectionToggleButton(btn, formEl) {
  if (!btn || !formEl) return;
  const sections = [...formEl.querySelectorAll('details.dm-form-section')].filter((s) => !s.classList.contains('hidden'));
  const anyClosed = sections.some((s) => !s.open);
  btn.textContent = anyClosed ? 'Expand All' : 'Collapse All';
  btn.title = anyClosed ? 'Open all editable field categories' : 'Collapse all editable field categories';
}

function syncConditionalFormVisibility(formEl, activeTab) {
  if (!formEl) return;
  if (activeTab === 'characters') {
    const spKey = formEl.elements.namedItem('species')?.value || 'human';
    const spSpec = getSpeciesSpec(spKey);
    const ubKey = formEl.elements.namedItem('underbarrel')?.value || 'none';
    const hasUbgl = !spSpec.isAnimal && Boolean(UNDERBARREL_PRESETS[ubKey]?.glSpec);
    formEl.querySelectorAll('[data-human-only="true"]').forEach((el) => {
      el.classList.toggle('hidden', spSpec.isAnimal);
    });
    formEl.querySelectorAll('[data-ubgl-only="true"]').forEach((el) => {
      el.classList.toggle('hidden', spSpec.isAnimal || !hasUbgl);
    });
    const posSel = formEl.elements.namedItem('posture');
    if (posSel) {
      [...posSel.options].forEach((opt) => {
        const ok = spSpec.postures.includes(opt.value);
        opt.hidden = !ok;
        opt.disabled = !ok;
      });
      posSel.value = normalizePostureForSpecies(spSpec.key, posSel.value);
    }
  } else if (activeTab === 'weapons') {
    const cat = formEl.elements.namedItem('weaponCategory')?.value || 'firearm';
    const isArch = cat === 'bow' || cat === 'crossbow';
    const isLauncher = cat === 'launcher';
    formEl.querySelectorAll('[data-archery-only="true"]').forEach((el) => el.classList.toggle('hidden', !isArch));
    formEl.querySelectorAll('[data-firearm-only="true"]').forEach((el) => el.classList.toggle('hidden', isArch));
    formEl.querySelectorAll('[data-launcher-only="true"]').forEach((el) => el.classList.toggle('hidden', !isLauncher));
  } else if (activeTab === 'ammo') {
    const dm = formEl.elements.namedItem('dragModel')?.value || 'G1';
    const bt = formEl.elements.namedItem('bulletType')?.value || 'FMJ';
    const isArr = dm === 'ARROW' || ['Broadhead', 'Bodkin', 'FieldPoint'].includes(bt);
    formEl.querySelectorAll('[data-arrow-only="true"]').forEach((el) => el.classList.toggle('hidden', !isArr));
    formEl.querySelectorAll('[data-firearm-ammo-only="true"]').forEach((el) => el.classList.toggle('hidden', isArr));
  } else if (activeTab === 'explosives') {
    const cat = formEl.elements.namedItem('category')?.value || 'frag';
    const deliv = formEl.elements.namedItem('delivery')?.value || 'thrown';
    const smokeSec = formEl.querySelector('details.dm-form-section[data-section="smoke"]');
    if (smokeSec) {
      smokeSec.classList.toggle('hidden', cat !== 'smoke');
      if (cat === 'smoke') smokeSec.open = true;
    }
    const isLauncherExp = deliv === 'launcher';
    formEl.querySelectorAll('[data-launcher-exp-only="true"]').forEach((el) => el.classList.toggle('hidden', !isLauncherExp));
    const launcherSec = formEl.querySelector('details.dm-form-section[data-section="launcher"]');
    if (launcherSec && isLauncherExp) launcherSec.open = true;
  }
}

export function renderDataManager(db, activeTab, selectedId, callbacks) {
  const listEl = document.getElementById('modal-entry-list');
  const formEl = document.getElementById('modal-entry-form');

  if (dmFilterTab !== activeTab) {
    dmFilterTab = activeTab;
    dmFilterQuery = '';
  }

  const collection = db[activeTab] || [];
  const targetKey = activeTab === 'characters' ? 'combatants' : activeTab;
  const currentItem = collection.find((item) => item.id === selectedId) || null;

  const listActions = document.createElement('div');
  listActions.className = 'modal-list-actions';

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'btn btn-primary btn-sm';
  newBtn.id = 'btn-dm-new';
  newBtn.textContent = '+ New Entry';
  newBtn.addEventListener('click', () => callbacks.onSelectEntry(null));
  listActions.appendChild(newBtn);

  const deletableCount = activeTab === 'characters'
    ? Math.max(0, collection.length - 1)
    : collection.filter((it) => !isProtectedDataEntry(targetKey, it)).length;
  const delAllBtn = document.createElement('button');
  delAllBtn.type = 'button';
  delAllBtn.className = 'btn btn-danger btn-sm';
  delAllBtn.id = 'btn-dm-delete-all';
  delAllBtn.textContent = 'Delete All ' + (DM_TAB_LABELS[activeTab] || activeTab);
  delAllBtn.disabled = deletableCount === 0;
  delAllBtn.title = deletableCount === 0
    ? 'No deletable entries in this category'
    : `Delete ${deletableCount} item${deletableCount === 1 ? '' : 's'} (protected core defaults stay safe)`;
  delAllBtn.addEventListener('click', () => callbacks.onDeleteAllCategory?.(activeTab));
  listActions.appendChild(delAllBtn);

  const filterBar = document.createElement('div');
  filterBar.className = 'dm-list-filter-bar';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.id = 'dm-list-search';
  searchInput.className = 'input-sm dm-list-search';
  searchInput.placeholder = `Filter ${DM_TAB_LABELS[activeTab] || activeTab}...`;
  searchInput.value = dmFilterQuery;
  filterBar.appendChild(searchInput);

  const toggleGroupsBtn = document.createElement('button');
  toggleGroupsBtn.type = 'button';
  toggleGroupsBtn.id = 'btn-dm-toggle-list-groups';
  toggleGroupsBtn.className = 'btn btn-sm dm-toggle-groups-btn';
  filterBar.appendChild(toggleGroupsBtn);

  const groupsWrap = document.createElement('div');
  groupsWrap.id = 'modal-entry-list-groups';
  groupsWrap.className = 'dm-list-groups';

  listEl.replaceChildren(listActions, filterBar, groupsWrap);

  const buildEntryGroups = () => {
    const q = dmFilterQuery.trim().toLowerCase();
    const filtered = q
      ? collection.filter((item) => String(item.name || item.label || '').toLowerCase().includes(q))
      : collection;

    const bucketMap = new Map();
    filtered.forEach((item) => {
      const cat = classifyDataManagerEntry(activeTab, item);
      if (!bucketMap.has(cat.key)) {
        bucketMap.set(cat.key, { key: cat.key, label: cat.label, order: cat.order, items: [] });
      }
      bucketMap.get(cat.key).items.push(item);
    });

    const groups = [...bucketMap.values()].sort((a, b) => a.order - b.order);
    groupsWrap.replaceChildren();

    if (groups.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'muted-text dm-list-empty';
      emptyEl.textContent = q ? `No matches for "${dmFilterQuery.trim()}"` : 'No entries in this category.';
      groupsWrap.appendChild(emptyEl);
      syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
      return;
    }

    groups.forEach((grp, idx) => {
      const stateKey = `${activeTab}:${grp.key}`;
      const hasSelected = grp.items.some((it) => it.id === selectedId);
      const det = document.createElement('details');
      det.className = 'dm-list-group';
      det.dataset.group = grp.key;
      if (q.length > 0) {
        det.open = true;
      } else if (dmListGroupOpenState.has(stateKey)) {
        det.open = Boolean(dmListGroupOpenState.get(stateKey)) || hasSelected;
      } else {
        det.open = collection.length <= 5 || hasSelected || (!selectedId && idx === 0);
      }

      const sum = document.createElement('summary');
      sum.className = 'dm-list-group-summary';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = grp.label;
      const countSpan = document.createElement('span');
      countSpan.className = 'dm-cat-count';
      countSpan.textContent = String(grp.items.length);
      sum.append(titleSpan, countSpan);
      det.appendChild(sum);

      const itemsBox = document.createElement('div');
      itemsBox.className = 'dm-list-group-items';
      grp.items.forEach((item) => {
        const isProt = isProtectedDataEntry(targetKey, item) || (activeTab === 'characters' && collection.length <= 1);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'list-item-btn' + (item.id === selectedId ? ' selected' : '') + (isProt ? ' is-protected' : '');
        btn.textContent = (item.name || item.label) + (isProt && targetKey !== 'combatants' ? ' (Core)' : '');
        if (isProt) btn.title = 'Protected core item (cannot be deleted)';
        btn.addEventListener('click', () => callbacks.onSelectEntry(item.id));
        itemsBox.appendChild(btn);
      });
      det.appendChild(itemsBox);

      det.addEventListener('toggle', () => {
        if (dmFilterQuery.trim().length === 0) {
          dmListGroupOpenState.set(stateKey, det.open);
        }
        syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
      });

      groupsWrap.appendChild(det);
    });

    syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
  };

  searchInput.addEventListener('input', () => {
    dmFilterQuery = searchInput.value;
    buildEntryGroups();
  });

  toggleGroupsBtn.addEventListener('click', () => {
    const groups = [...groupsWrap.querySelectorAll('details.dm-list-group')];
    const openAll = groups.some((g) => !g.open);
    groups.forEach((g) => {
      g.open = openAll;
      dmListGroupOpenState.set(`${activeTab}:${g.dataset.group}`, openAll);
    });
    syncDmListToggleButton(toggleGroupsBtn, groupsWrap);
  });

  buildEntryGroups();

  const formTpl = document.getElementById('tpl-form-' + activeTab);
  const actionsTpl = document.getElementById('tpl-form-actions');

  const formToolbar = document.createElement('div');
  formToolbar.className = 'dm-form-toolbar';
  const formHeading = document.createElement('span');
  formHeading.className = 'dm-form-heading';
  formHeading.textContent = currentItem
    ? `Editing: ${currentItem.name || currentItem.label || currentItem.id}`
    : `New ${DM_TAB_LABELS[activeTab] || activeTab} Entry`;
  const toggleSectionsBtn = document.createElement('button');
  toggleSectionsBtn.type = 'button';
  toggleSectionsBtn.id = 'btn-dm-toggle-form-sections';
  toggleSectionsBtn.className = 'btn btn-sm dm-toggle-sections-btn';
  formToolbar.append(formHeading, toggleSectionsBtn);

  formEl.replaceChildren(formToolbar, formTpl.content.cloneNode(true), actionsTpl.content.cloneNode(true));

  formEl.querySelectorAll('details.dm-form-section').forEach((sec) => {
    const secKey = sec.dataset.section || '';
    const stateKey = `${activeTab}:${secKey}`;
    if (dmFormSectionOpenState.has(stateKey)) {
      sec.open = Boolean(dmFormSectionOpenState.get(stateKey));
    }
    sec.addEventListener('toggle', () => {
      dmFormSectionOpenState.set(stateKey, sec.open);
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
  });

  toggleSectionsBtn.addEventListener('click', () => {
    const sections = [...formEl.querySelectorAll('details.dm-form-section')].filter((s) => !s.classList.contains('hidden'));
    const openAll = sections.some((s) => !s.open);
    sections.forEach((s) => {
      s.open = openAll;
      dmFormSectionOpenState.set(`${activeTab}:${s.dataset.section || ''}`, openAll);
    });
    syncDmSectionToggleButton(toggleSectionsBtn, formEl);
  });

  if (activeTab === 'characters') {
    const spSel = formEl.querySelector('[name="species"]');
    const stanceSel = formEl.querySelector('[name="stance"]');
    const wpnSel = formEl.querySelector('[name="weaponId"]');
    const ammoSel = formEl.querySelector('[name="ammoId"]');
    const meleeSel = formEl.querySelector('[name="meleeWeaponId"]');
    const shieldSel = formEl.querySelector('[name="shieldId"]');
    const armorSel = formEl.querySelector('[name="bodyArmor"]');
    const helmSel = formEl.querySelector('[name="helmet"]');
    const opticSel = formEl.querySelector('[name="visionOptic"]');
    const wpOpticSel = formEl.querySelector('[name="weaponOptic"]');
    const stockSel = formEl.querySelector('[name="stockMod"]');
    const gripSel = formEl.querySelector('[name="gripMod"]');
    const ubSel = formEl.querySelector('[name="underbarrel"]');
    const glAmmoSel = formEl.querySelector('[name="glAmmoId"]');
    if (spSel) Object.entries(SPECIES_CATALOG).forEach(([k, s]) => spSel.add(new Option(s.label, k)));
    if (stanceSel) Object.entries(HUMAN_STANCE_PRESETS).forEach(([k, st]) => stanceSel.add(new Option(st.label, k)));
    if (wpnSel) {
      wpnSel.add(new Option('None (No Firearm)', ''));
      db.weapons.forEach((w) => wpnSel.add(new Option(w.name, w.id)));
    }
    if (ammoSel) {
      ammoSel.add(new Option('None (No Ammunition)', ''));
      db.ammo.forEach((a) => ammoSel.add(new Option(a.name, a.id)));
    }
    if (meleeSel) (db.meleeWeapons || []).forEach((mw) => meleeSel.add(new Option(mw.name, mw.id)));
    if (shieldSel) (db.shields || []).forEach((sh) => shieldSel.add(new Option(sh.name, sh.id)));
    if (armorSel) Object.entries(BODY_ARMOR_PRESETS).forEach(([k, a]) => armorSel.add(new Option(a.label, k)));
    if (helmSel) Object.entries(HELMET_PRESETS).forEach(([k, h]) => helmSel.add(new Option(h.label, k)));
    populateVisionOpticSelect(opticSel);
    if (wpOpticSel) Object.values(WEAPON_OPTIC_PRESETS).forEach((o) => wpOpticSel.add(new Option(o.label, o.key)));
    if (stockSel) Object.values(STOCK_PRESETS).forEach((s) => stockSel.add(new Option(s.label, s.key)));
    if (gripSel) Object.values(GRIP_PRESETS).forEach((g) => gripSel.add(new Option(g.label, g.key)));
    if (ubSel) Object.values(UNDERBARREL_PRESETS).forEach((u) => ubSel.add(new Option(u.label, u.key)));
    if (glAmmoSel) {
      glAmmoSel.add(new Option('Auto / Caliber Default', ''));
      (db.explosives || []).filter((e) => e.delivery === 'launcher').forEach((e) => {
        glAmmoSel.add(new Option(e.name, e.id));
      });
    }
  }

  const firstWeapon = db.weapons.at(0) || null;
  const defaults = {
    characters: { name: '', species: 'human', stance: 'auto', weaponId: firstWeapon?.id ?? '', ammoId: db.ammo.at(0)?.id ?? '', ammoInMag: firstWeapon ? (Number.isFinite(firstWeapon.magCapacity) ? firstWeapon.magCapacity : 30) : '', meleeWeaponId: db.meleeWeapons?.find((m) => m.id !== 'mwpn_unarmed' && m.era !== 'natural')?.id || 'mwpn_unarmed', shieldId: 'shd_none', posture: 'Standing', heightCm: 175, massKg: 78, zeroRangeM: 50, skill: 5, marksmanship: 5, archerySkill: 5, meleeSkill: 5, throwSkill: 5, strength: 5, agility: 5, endurance: 5, muzzleDevice: 'none', weaponOptic: 'standard', stockMod: 'standard', gripMod: 'standard', underbarrel: 'none', glAmmoId: '', glRoundsLeft: 1, choke: 'none', bodyArmor: 'none', helmet: 'none', visionOptic: 'none' },
    weapons: { name: '', weaponCategory: 'firearm', hands: '', launcherCaliber: '40x46', bowProfile: 'recurve', drawWeightLbs: 70, drawLengthIn: 29, braceHeightIn: 6.5, bowEfficiency: 0.78, virtualMassGrains: 220, sightHeightMm: 48, barrelLengthMm: 508, barrelTwistInches: 11.25, twistDirection: 'right', accuracyMoa: 2.0, massKg: 3.8, cyclicRpm: 600, magCapacity: 30 },
    ammo: { name: '', massGrains: 175, diameterMm: 7.82, lengthMm: 31.5, pelletCount: 1, boreDiameterMm: 0, wadMassGrains: 0, patternModifier: 1.0, ballisticCoefficient: 0.505, dragModel: 'G1', bulletType: 'FMJ', tipAreaMm2: 14.0, bladeWidthMm: 26.0, caseCapacityGrH2O: 54.0, propellantMassGrains: 44.0, propellantClass: 'medium_rifle' },
    meleeWeapons: { name: '', era: 'modern', grip: '1h', massKg: 0.5, lengthM: 0.45, balancePct: 0.5, reachMinM: 0.25, reachMaxM: 1.25, parryRating: 0.65, swingDamageType: 'cut', swingContactLenCm: 8.5, thrustDamageType: 'pierce', thrustTipAreaMm2: 5.5 },
    shields: { name: '', era: 'modern', widthCm: 48, heightCm: 76, massKg: 3.2, parryBonus: 0.28, passiveCoverFrac: 0.40, cutDefeatJ: 600, pierceDefeatJ: 400, bluntDamping: 0.65 },
    armors: { name: '', slot: 'body', era: 'modern', coversMode: 'thorax_abd', massKg: 4.5, thicknessMm: 8.0, rho: 1440, ryieldMpa: 1350, apFactor: 0.45, spitzerCut: 0.25, bfdScale: 0.90, cutDefeatJ: 120, pierceDefeatJ: 40, pierceTipFactor: 0.45, bluntDamping: 0.25, flashAtten: 0.80, sustainedFactor: 0.36, meltRisk: 'false' },
    explosives: { name: '', category: 'frag', delivery: 'thrown', launcherCaliber: '40x46', muzzleVelMs: 76, projMassG: 185, armingDistM: 14, detonateOnImpact: 'false', bounceAirburstHeightM: 0, shapedChargePenMm: 0, totalMassG: 400, fillerMassG: 180, tntEquiv: 1.35, caseMassG: 205, fragCount: 1150, fragMeanGrains: 2.2, gurneyConstMs: 2770, fuseSec: 4.5, diameterMm: 64, restitution: 0.35, smokeRadiusM: 6.0, smokeDurationSec: 90, smokeDensity: 0.95 },
    environments: { name: '', tempC: 15, pressureHpa: 1013, humidityPct: 50, windSpeedMs: 0, windDirDeg: 0, latitudeDeg: 45, visibilityM: 5000, ambientLight: 'daylight' }
  }[activeTab];

  let source = currentItem || defaults;
  if (activeTab === 'explosives' && currentItem) {
    source = Object.assign({}, currentItem, {
      detonateOnImpact: String(Boolean(currentItem.detonateOnImpact))
    });
  } else if (activeTab === 'meleeWeapons' && currentItem) {
    source = Object.assign({}, currentItem, {
      swingDamageType: currentItem.swing ? currentItem.swing.damageType : 'none',
      swingContactLenCm: currentItem.swing ? currentItem.swing.contactLenCm : 8.0,
      thrustDamageType: currentItem.thrust ? currentItem.thrust.damageType : 'none',
      thrustTipAreaMm2: currentItem.thrust ? currentItem.thrust.tipAreaMm2 : 5.5
    });
  } else if (activeTab === 'armors' && currentItem) {
    source = Object.assign({}, currentItem, {
      name: currentItem.name || currentItem.label || '',
      coversMode: coversArrayToMode(currentItem.covers, currentItem.slot),
      meltRisk: String(Boolean(currentItem.meltRisk))
    });
  }
  applyDataManagerFormValues(formEl, activeTab, source);

  if (activeTab === 'armors') {
    const slotSel = formEl.elements.namedItem('slot');
    const covSel = formEl.elements.namedItem('coversMode');
    slotSel?.addEventListener('change', () => {
      if (!covSel) return;
      if (slotSel.value === 'helmet') covSel.value = 'head';
      else if (covSel.value === 'head') covSel.value = 'thorax_abd';
    });
  }

  if (activeTab === 'characters') {
    formEl.elements.namedItem('species')?.addEventListener('change', () => {
      const spKey = formEl.elements.namedItem('species')?.value || 'human';
      const spSpec = getSpeciesSpec(spKey);
      if (!currentItem) {
        const setF = (name, v) => {
          const f = formEl.elements.namedItem(name);
          if (f && v !== undefined) f.value = v;
        };
        setF('heightCm', spSpec.defaultHeightCm);
        setF('massKg', spSpec.defaultMassKg);
        setF('strength', spSpec.defaultStrength);
        setF('agility', spSpec.defaultAgility ?? 5);
        setF('endurance', spSpec.defaultEndurance ?? 5);
        setF('meleeSkill', spSpec.defaultMeleeSkill);
        setF('throwSkill', spSpec.defaultThrowSkill ?? 5);
        setF('archerySkill', spSpec.defaultArcherySkill ?? 5);
        setF('marksmanship', spSpec.defaultMarksmanship ?? 5);
        setF('skill', spSpec.defaultSkill);
        setF('meleeWeaponId', spSpec.defaultMeleeWeaponId);
        if (spSpec.isAnimal) {
          setF('shieldId', 'shd_none');
          setF('helmet', 'none');
          setF('visionOptic', 'none');
        }
      }
      syncConditionalFormVisibility(formEl, 'characters');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
    formEl.elements.namedItem('underbarrel')?.addEventListener('change', () => {
      syncConditionalFormVisibility(formEl, 'characters');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
  }

  if (activeTab === 'weapons') {
    formEl.elements.namedItem('weaponCategory')?.addEventListener('change', () => {
      const cat = formEl.elements.namedItem('weaponCategory')?.value || 'firearm';
      if (!currentItem) {
        const setW = (n, v) => {
          const el = formEl.elements.namedItem(n);
          if (el) el.value = v;
        };
        if (cat === 'bow' || cat === 'crossbow') {
          setW('bowProfile', cat === 'crossbow' ? 'crossbow' : 'recurve');
          setW('drawWeightLbs', cat === 'crossbow' ? 185 : 70);
          setW('drawLengthIn', cat === 'crossbow' ? 15 : 29);
          setW('braceHeightIn', cat === 'crossbow' ? 4.5 : 6.5);
          setW('bowEfficiency', cat === 'crossbow' ? 0.76 : 0.79);
          setW('virtualMassGrains', cat === 'crossbow' ? 380 : 220);
          setW('magCapacity', 1);
          setW('cyclicRpm', cat === 'crossbow' ? 10 : 20);
          setW('accuracyMoa', cat === 'crossbow' ? 4.0 : 7.0);
        } else if (cat === 'launcher') {
          setW('launcherCaliber', '40x46');
          setW('barrelLengthMm', 356);
          setW('barrelTwistInches', 48);
          setW('massKg', 2.93);
          setW('magCapacity', 1);
          setW('cyclicRpm', 25);
          setW('accuracyMoa', 9.0);
        } else {
          setW('magCapacity', 30);
          setW('cyclicRpm', 600);
          setW('accuracyMoa', 2.0);
        }
      }
      syncConditionalFormVisibility(formEl, 'weapons');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    });
  }

  if (activeTab === 'ammo') {
    const onAmmoChange = () => {
      syncConditionalFormVisibility(formEl, 'ammo');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    };
    formEl.elements.namedItem('dragModel')?.addEventListener('change', () => {
      if (formEl.elements.namedItem('dragModel')?.value === 'ARROW') {
        const btEl = formEl.elements.namedItem('bulletType');
        if (btEl && !['Broadhead', 'Bodkin', 'FieldPoint'].includes(btEl.value)) {
          btEl.value = 'Broadhead';
        }
      }
      onAmmoChange();
    });
    formEl.elements.namedItem('bulletType')?.addEventListener('change', onAmmoChange);
  }

  if (activeTab === 'explosives') {
    const onExpFormChange = () => {
      syncConditionalFormVisibility(formEl, 'explosives');
      syncDmSectionToggleButton(toggleSectionsBtn, formEl);
    };
    formEl.elements.namedItem('category')?.addEventListener('change', onExpFormChange);
    formEl.elements.namedItem('delivery')?.addEventListener('change', onExpFormChange);
  }

  syncDmSectionToggleButton(toggleSectionsBtn, formEl);

  formEl.onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(formEl).entries());
    callbacks.onSaveEntry(activeTab, currentItem ? currentItem.id : null, data);
  };

  const copyBtn = formEl.querySelector('#btn-dm-copy');
  const delBtn = formEl.querySelector('#btn-dm-delete');
  if (!currentItem) {
    copyBtn?.remove();
    delBtn.remove();
  } else {
    copyBtn?.addEventListener('click', () => {
      const data = Object.fromEntries(new FormData(formEl).entries());
      callbacks.onCopyEntry?.(activeTab, currentItem.id, data);
    });
    const isProtected = isProtectedDataEntry(targetKey, currentItem) || (activeTab === 'characters' && collection.length <= 1);
    if (isProtected) {
      delBtn.disabled = true;
      delBtn.title = activeTab === 'characters'
        ? 'At least one combatant must remain'
        : 'Protected core item (required so Nothing / Animal attacks never break)';
    } else {
      delBtn.addEventListener('click', () => callbacks.onDeleteEntry(activeTab, currentItem.id));
    }
  }
}

const DM_AI_PLACEHOLDERS = {
  weapons: 'Describe a firearm (e.g. "M1918A2 BAR .30-06", "1874 Sharps Buffalo Rifle")...',
  ammo: 'Describe 1 or more cartridges (e.g. ".30-06 M2 Ball and M2 AP", "12ga 00 Buckshot")...',
  meleeWeapons: 'Describe a melee weapon (e.g. "WW2 Soviet NR-40 Combat Knife", "Viking Broadaxe")...',
  shields: 'Describe a shield (e.g. "Roman Scutum", "NIJ III Ballistic Breacher Shield")...',
  armors: 'Describe body armor or helmet (e.g. "Soviet 6B2 Titanium Vest", "Steel Kettle Helm")...',
  explosives: 'Describe a grenade or explosive (e.g. "WW2 Japanese Type 97 Grenade", "Claymore")...',
  environments: 'Describe weather/visibility (e.g. "Stalingrad Winter Blizzard -18C", "Desert Sandstorm")...',
  characters: 'Describe a combatant (e.g. "Veteran WW2 US Paratrooper with M1 Garand", "Grizzly Bear")...'
};

export function applyDataManagerFormValues(formEl, activeTab, source) {
  if (!formEl || !source) return;
  Object.entries(source).forEach(([key, val]) => {
    const field = formEl.elements.namedItem(key);
    if (field && val !== undefined) field.value = val === null ? '' : val;
  });
  syncConditionalFormVisibility(formEl, activeTab);
}

export function renderDataManagerAiState({
  activeTab = 'weapons',
  apiConfig = { apiKey: '', model: 'gemini-2.5-flash' },
  busy = false,
  statusMsg = '',
  statusKind = '',
  stagedAmmo = [],
  onToggleAmmoChecked = null
} = {}) {
  const keyBadge = document.getElementById('dm-ai-key-status');
  const queryEl = document.getElementById('dm-ai-query');
  const fillBtn = document.getElementById('btn-dm-ai-fill');
  const ammoOpts = document.getElementById('dm-ai-ammo-opts');
  const statusEl = document.getElementById('dm-ai-status');
  const previewBox = document.getElementById('dm-ai-ammo-preview');
  const ammoListEl = document.getElementById('dm-ai-ammo-list');
  const ammoSumEl = document.getElementById('dm-ai-ammo-summary');
  const addNowBtn = document.getElementById('btn-dm-ai-add-ammo-now');
  const tpl = document.getElementById('tpl-dm-ai-ammo-item');

  if (keyBadge) {
    const hasKey = Boolean(apiConfig?.apiKey);
    keyBadge.textContent = hasKey ? `Key Set • ${apiConfig.model || 'gemini-2.5-flash'}` : 'API Key Needed';
    keyBadge.classList.toggle('is-ready', hasKey);
  }
  if (queryEl) {
    queryEl.placeholder = DM_AI_PLACEHOLDERS[activeTab] || 'Describe item to generate...';
    queryEl.disabled = busy;
  }
  if (fillBtn) {
    fillBtn.disabled = busy;
    fillBtn.textContent = busy ? 'Generating...' : 'Fill New Entry';
  }
  if (ammoOpts) {
    ammoOpts.classList.toggle('hidden', activeTab !== 'weapons');
  }
  if (statusEl) {
    statusEl.classList.remove('is-ok', 'is-err');
    if (statusMsg) {
      statusEl.textContent = statusMsg;
      statusEl.classList.remove('hidden');
      if (statusKind === 'ok') statusEl.classList.add('is-ok');
      if (statusKind === 'err') statusEl.classList.add('is-err');
    } else {
      statusEl.classList.add('hidden');
      statusEl.textContent = '';
    }
  }

  if (previewBox && ammoListEl && tpl) {
    const list = Array.isArray(stagedAmmo) ? stagedAmmo : [];
    previewBox.classList.toggle('hidden', list.length === 0);
    ammoListEl.replaceChildren();
    const checkedCount = list.filter((a) => a._checked !== false).length;
    if (ammoSumEl) {
      ammoSumEl.textContent = `Generated Ammunition (${checkedCount}/${list.length} selected — auto-saves with Save Entry)`;
    }
    if (addNowBtn) addNowBtn.disabled = checkedCount === 0 || busy;

    list.forEach((a, idx) => {
      const frag = tpl.content.cloneNode(true);
      const chk = frag.querySelector('.dm-ai-ammo-chk');
      const nameEl = frag.querySelector('.dm-ai-ammo-name');
      const metaEl = frag.querySelector('.dm-ai-ammo-meta');
      if (chk) {
        chk.checked = a._checked !== false;
        chk.addEventListener('change', () => onToggleAmmoChecked?.(idx, chk.checked));
      }
      if (nameEl) nameEl.textContent = a.name || 'Generated Load #' + (idx + 1);
      if (metaEl) {
        metaEl.textContent = `${a.massGrains} gr • ${a.diameterMm} mm • ${a.bulletType} • ${a.propellantClass} • BC ${a.ballisticCoefficient} (${a.dragModel}) • Chg ${a.propellantMassGrains} gr`;
      }
      ammoListEl.appendChild(frag);
    });
  }
}

export function renderTransferCategoryList({
  listEl,
  categoriesMeta,
  itemsByCategory,
  selectedIdsByCategory,
  onChange
}) {
  if (!listEl) return;
  const catTpl = document.getElementById('tpl-transfer-category');
  const itemTpl = document.getElementById('tpl-transfer-item');
  if (!catTpl || !itemTpl) return;

  listEl.replaceChildren();
  const catControls = [];

  categoriesMeta.forEach(({ key, label }) => {
    const items = Array.isArray(itemsByCategory[key]) ? itemsByCategory[key] : [];
    if (items.length === 0) return;
    if (!(selectedIdsByCategory[key] instanceof Set)) {
      selectedIdsByCategory[key] = new Set();
    }
    const selSet = selectedIdsByCategory[key];

    const frag = catTpl.content.cloneNode(true);
    const card = frag.querySelector('.transfer-cat-card');
    const catChk = frag.querySelector('.transfer-cat-check');
    const lblEl = frag.querySelector('.transfer-cat-label');
    const cntEl = frag.querySelector('.transfer-cat-count');
    const expBtn = frag.querySelector('.transfer-cat-expand');
    const itemGrid = frag.querySelector('.transfer-item-grid');

    lblEl.textContent = label;
    const itemChks = [];

    const syncCatHeader = () => {
      const selCount = items.reduce((acc, it) => acc + (selSet.has(it.id) ? 1 : 0), 0);
      catChk.checked = selCount > 0 && selCount === items.length;
      catChk.indeterminate = selCount > 0 && selCount < items.length;
      cntEl.textContent = selCount + ' / ' + items.length;
    };

    items.forEach((item) => {
      const iFrag = itemTpl.content.cloneNode(true);
      const iChk = iFrag.querySelector('.transfer-item-check');
      const iName = iFrag.querySelector('.transfer-item-name');
      iName.textContent = item.name || item.label || item.id;
      iChk.checked = selSet.has(item.id);
      iChk.addEventListener('change', () => {
        if (iChk.checked) selSet.add(item.id);
        else selSet.delete(item.id);
        syncCatHeader();
        onChange?.();
      });
      itemChks.push(iChk);
      itemGrid.appendChild(iFrag);
    });

    catChk.addEventListener('change', () => {
      const checkAll = catChk.checked;
      itemChks.forEach((chk, idx) => {
        chk.checked = checkAll;
        if (checkAll) selSet.add(items[idx].id);
        else selSet.delete(items[idx].id);
      });
      syncCatHeader();
      onChange?.();
    });

    expBtn.addEventListener('click', () => {
      const opening = itemGrid.classList.contains('hidden');
      itemGrid.classList.toggle('hidden', !opening);
      expBtn.textContent = opening ? 'Items ▾' : 'Items ▸';
    });

    syncCatHeader();
    catControls.push({ key, items, selSet, itemChks, syncCatHeader, card });
    listEl.appendChild(frag);
  });

  return {
    setAll(checked) {
      catControls.forEach(({ items, selSet, itemChks, syncCatHeader }) => {
        itemChks.forEach((chk, idx) => {
          chk.checked = checked;
          if (checked) selSet.add(items[idx].id);
          else selSet.delete(items[idx].id);
        });
        syncCatHeader();
      });
      onChange?.();
    }
  };
}

export function renderActiveExplosivesList(db, callbacks) {
  const box = document.getElementById('active-explosives-box');
  const listEl = document.getElementById('active-explosives-list');
  const tpl = document.getElementById('tpl-active-explosive');
  if (!box || !listEl || !tpl) return;

  const list = Array.isArray(db.map?.activeExplosives) ? db.map.activeExplosives : [];
  if (list.length === 0) {
    box.classList.add('hidden');
    listEl.replaceChildren();
    return;
  }

  box.classList.remove('hidden');
  listEl.replaceChildren();

  list.forEach((exp) => {
    const frag = tpl.content.cloneNode(true);
    frag.querySelector('.active-exp-name').textContent = exp.name;
    const timerEl = frag.querySelector('.active-exp-timer');
    const rem = Math.max(0, (exp.launchDelaySec || 0) + (exp.fuseSec || 0) - (exp.elapsedSec || 0));
    const isDet = exp.status === 'detonated';
    const isDud = exp.status === 'dud';
    const isSmoke = exp.category === 'smoke';
    const isIncendiary = !isSmoke && (exp.category === 'incendiary' || Boolean(exp.splashRadiusM));
    const burnLeft = Math.max(0, (exp.burnDurationSec || 45) - (exp.burnElapsedSec || 0));
    const isBurnOut = Boolean(exp.extinguished) || burnLeft <= 0.05;
    const linkedSmoke = isSmoke ? (db.map?.smokeClouds || []).find((sc) => sc.sourceExplosiveId === exp.id) : null;
    const smokeLeft = linkedSmoke && linkedSmoke.durationSec > 0
      ? Math.max(0, linkedSmoke.durationSec - (linkedSmoke.ageSec || 0))
      : 0;
    const isSmokeDone = isSmoke && isDet && (!linkedSmoke || smokeLeft <= 0.05);

    if (isDud) {
      timerEl.textContent = 'DUD (< ' + Math.round(exp.armingDistM || 14) + 'm)';
      timerEl.style.color = '#94a3b8';
    } else if (isDet && isSmoke) {
      timerEl.textContent = isSmokeDone ? 'DISSIPATED' : 'SMOKE (' + Math.ceil(smokeLeft) + 's)';
      timerEl.style.color = isSmokeDone ? '#8b949e' : '#cbd5e1';
    } else if (isDet && isIncendiary) {
      timerEl.textContent = isBurnOut ? 'EXTINGUISHED' : 'BURNING (' + Math.ceil(burnLeft) + 's)';
      timerEl.style.color = isBurnOut ? '#8b949e' : '#fb923c';
    } else {
      timerEl.textContent = isDet ? 'DETONATED' : (exp.subMode === 'launch' ? 'Flight T-' : 'Fuse T-') + rem.toFixed(1) + 's';
      timerEl.style.color = isDet ? '#ff807c' : '#fde047';
    }

    const pos = exp.detonationPos || { xM: 0, yM: 0, zM: 0 };
    const wallBounces = (exp.bounces || []).filter((b) => b.kind === 'wall').length;
    const bounceNote = wallBounces > 0 ? ' • ' + wallBounces + ' wall bounce' : '';
    const rollNote = exp.subMode === 'place'
      ? 'Placed @ (' + pos.xM.toFixed(1) + ', ' + pos.yM.toFixed(1) + ', z=' + (pos.zM || 0).toFixed(1) + ') m'
      : (exp.subMode === 'launch' ? 'Fired' : 'Lands') + ' (' + pos.xM.toFixed(1) + ', ' + pos.yM.toFixed(1) + ') m' +
        (exp.d100Roll ? ' • d100 ' + (exp.isAutoRoll ? 'Auto ' : '') + exp.d100Roll : '') +
        bounceNote;
    frag.querySelector('.active-exp-meta').textContent = rollNote;

    const detBtn = frag.querySelector('.btn-exp-detonate');
    if (isDud) {
      detBtn.textContent = 'View Impact';
      detBtn.classList.remove('btn-danger');
      detBtn.addEventListener('click', () => callbacks.onSelectDetonation?.(exp.id));
    } else if (isDet) {
      detBtn.textContent = isSmoke ? 'View Smoke' : isIncendiary ? 'View Fire' : 'View Blast';
      detBtn.classList.remove('btn-danger');
      detBtn.addEventListener('click', () => callbacks.onSelectDetonation?.(exp.id));
    } else {
      detBtn.addEventListener('click', () => callbacks.onDetonateExplosive?.(exp.id));
    }
    const extBtn = frag.querySelector('.btn-exp-extinguish');
    if (extBtn) {
      const showExt = (isDet && isIncendiary && !isBurnOut) || (isDet && isSmoke && !isSmokeDone);
      extBtn.textContent = isSmoke ? 'Clear Smoke' : 'Extinguish Fire';
      extBtn.classList.toggle('hidden', !showExt);
      if (showExt) {
        extBtn.addEventListener('click', () => callbacks.onExtinguishExplosive?.(exp.id));
      }
    }
    frag.querySelector('.btn-exp-remove').addEventListener('click', () => callbacks.onRemoveExplosive?.(exp.id));

    listEl.appendChild(frag);
  });
}

export function renderActiveBulletsList(db, callbacks) {
  const box = document.getElementById('active-bullets-box');
  const listEl = document.getElementById('active-bullets-list');
  const tpl = document.getElementById('tpl-active-bullet');
  if (!box || !listEl || !tpl) return;

  const list = (Array.isArray(db.map?.activeBullets) ? db.map.activeBullets : []).filter((b) => b.status === 'flying');
  if (list.length === 0) {
    box.classList.add('hidden');
    listEl.replaceChildren();
    return;
  }

  box.classList.remove('hidden');
  listEl.replaceChildren();

  list.forEach((b) => {
    const frag = tpl.content.cloneNode(true);
    frag.querySelector('.active-exp-name').textContent = b.label;
    const rem = Math.max(0, (b.impactTimeSec || 0) - (b.elapsedSec || 0));
    const timerEl = frag.querySelector('.active-exp-timer');
    timerEl.textContent = 'Flight T-' + rem.toFixed(2) + 's';
    timerEl.style.color = '#38bdf8';

    const distTxt = Number.isFinite(b.rangeM) ? Math.round(b.rangeM) + 'm' : '—';
    frag.querySelector('.active-exp-meta').textContent =
      (b.shooterName || 'Attacker') + ' → ' + (b.targetName || 'Target') + ' @ ' + distTxt;

    frag.querySelector('.btn-bullet-impact').addEventListener('click', () => callbacks.onImpactBullet?.(b.id));
    frag.querySelector('.btn-bullet-remove').addEventListener('click', () => callbacks.onRemoveBullet?.(b.id));
    listEl.appendChild(frag);
  });
}

function renderBlastOnlyTerminalPanel(victim, onResetInspect) {
  renderTerminalPanel(null, null, victim.combatant, onResetInspect);
  const badge = document.getElementById('term-trauma-badge');
  const barrierEl = document.getElementById('term-barrier-summary');
  const flagsEl = document.getElementById('term-flags');
  const critEl = document.getElementById('term-critical-time');
  const stabEl = document.getElementById('term-stabilize-note');
  const healEl = document.getElementById('term-healing-time');
  const healNoteEl = document.getElementById('term-healing-note');
  const incapEl = document.getElementById('term-incap-pct');
  const incapNoteEl = document.getElementById('term-incap-note');

  const b = victim.blast;
  const comb = victim.combined;
  if (barrierEl && b) {
    const shieldTxt = b.shieldedByLabel
      ? ' • Shielded by ' + b.shieldedByLabel + ' (' + Math.round(b.blastShieldFactor * 100) + '%)'
      : ' • Free-Air Blast Wave';
    barrierEl.textContent = 'Blast Overpressure: ' + b.peakOverpressureKpa.toFixed(1) + ' kPa @ ' + victim.distanceM.toFixed(1) + ' m' + shieldTxt;
    barrierEl.classList.remove('hidden', 'is-stopped');
  }
  if (badge) {
    badge.textContent = comb.incapacitationPct >= 60 ? 'Severe Blast Concussion' : 'Blast Wave Exposure';
    badge.style.color = comb.incapacitationPct >= 60 ? '#ff807c' : '#d99b38';
  }
  if (incapEl) {
    incapEl.textContent = comb.incapacitationPct + '%';
    incapEl.style.color = comb.incapacitationPct >= 75 ? '#ff6b6b' : comb.incapacitationPct >= 40 ? '#d99b38' : '#e6edf3';
  }
  if (incapNoteEl) incapNoteEl.textContent = 'Blast wave barotrauma / concussion';
  if (critEl) critEl.textContent = comb.criticalTimeLabel;
  if (stabEl) stabEl.textContent = comb.stabilizationNote;
  if (healEl) healEl.textContent = comb.healingLabel;
  if (healNoteEl) healNoteEl.textContent = 'Blast recovery';

  const sr = comb.survivalRates;
  setSurvivalCard('term-surv-none', 'term-bar-none', sr.untreatedPct);
  setSurvivalCard('term-surv-firstaid', 'term-bar-firstaid', sr.firstAidPct);
  setSurvivalCard('term-surv-aidstation', 'term-bar-aidstation', sr.aidStationPct);
  setSurvivalCard('term-surv-hospital', 'term-bar-hospital', sr.hospitalPct);

  if (flagsEl) {
    flagsEl.replaceChildren();
    comb.flags.forEach((flag) => {
      const chip = document.createElement('span');
      chip.className = 'term-flag-chip';
      chip.textContent = flag;
      flagsEl.appendChild(chip);
    });
  }
}

export async function renderExplosiveDetonationResults({
  activeExplosives = [],
  explosives = [],
  selectedDetonationId = null,
  targetCombatant = null,
  targetAspect = 'front',
  environment = null,
  showAnatomy = false,
  selectedShotIdx = 0,
  onSelectShot = null,
  mapContext = null
}) {
  const det =
    (selectedDetonationId ? activeExplosives.find((x) => x.id === selectedDetonationId && (x.status === 'detonated' || x.status === 'dud')) : null) ||
    [...activeExplosives].reverse().find((x) => x.status === 'detonated' || x.status === 'dud') ||
    null;

  const explosive = det ? (explosives.find((ex) => ex.id === det.explosiveId) || explosives[0]) : null;
  if (!det || !explosive) {
    document.getElementById('burst-results-bar')?.classList.add('hidden');
    document.getElementById('multi-target-panel')?.classList.add('hidden');
    await applySecondaryTargetPlaneView({ inspectView: null, primaryTarget: targetCombatant, primaryAspect: targetAspect });
    await renderTargetSVG(null, targetCombatant, targetAspect, null, showAnatomy, true);
    clearReadoutFields();
    document.getElementById('res-aim').textContent = 'Explosive Mode';
    const zoneEl = document.getElementById('res-hit-zone');
    zoneEl.textContent = explosives.length === 0 ? 'No Explosives in Database' : 'Throw, Launch, or Place Explosion';
    zoneEl.style.color = '#8b949e';
    renderTerminalPanel(null, null, null, mapContext?.onInspectVictim);
    return null;
  }
  const detPos = det.detonationPos || { xM: 0, yM: 0, zM: 0 };
  const gx = Number(detPos.xM) || 0;
  const gy = Number(detPos.yM) || 0;
  const gz = Math.max(0, Number(detPos.zM) || 0);
  const combatants = Array.isArray(mapContext?.combatants) ? mapContext.combatants : [];
  const obstacles = Array.isArray(mapContext?.obstacles) ? mapContext.obstacles : [];
  const smokeClouds = Array.isArray(mapContext?.smokeClouds) ? mapContext.smokeClouds : [];

  if (det.status === 'dud') {
    document.getElementById('burst-results-bar')?.classList.add('hidden');
    clearReadoutFields();
    const projMassKg = Math.max(0.05, (explosive.projMassG || explosive.totalMassG || 200) * 0.001);
    const vImp = Number(det.dudHit?.impactVelMs) || Number(det.launchSpeedMs) || 74;
    const eJ = Math.round(0.5 * projMassKg * vImp * vImp);
    document.getElementById('res-burst-shot').textContent = det.name + ' (Unarmed Dud < ' + Math.round(det.armingDistM || 14) + 'm)';
    document.getElementById('res-aim').textContent = 'Dud @ (' + gx.toFixed(1) + ', ' + gy.toFixed(1) + ', z=' + gz.toFixed(1) + ') m';
    document.getElementById('res-muzzle-vel').textContent = (det.launchSpeedMs || vImp).toFixed(1) + ' m/s • ' + eJ + ' J Kinetic';

    const hitComb = det.dudHit ? combatants.find((c) => c.id === det.dudHit.combatantId) : null;
    if (hitComb) {
      const cSil = resolveSilhouetteKey({ combatant: hitComb, simMode: 'direct', meleeWeapons: cachedMeleeWeaponsRef });
      const shooterComb = mapContext?.shooter || combatants[0] || null;
      const inAz = shooterComb?.pos
        ? ((Math.atan2((shooterComb.pos.xM - hitComb.pos.xM), (shooterComb.pos.yM - hitComb.pos.yM)) * 180) / Math.PI + 360) % 360
        : 0;
      const asp = resolveRelativeAspect(hitComb.pos?.facingDeg || 0, inAz);
      const ev = await getCachedSilhouetteEvaluator(cSil.pathPrefix, asp);
      const yCm = Number.isFinite(det.dudHit.localYCm) ? det.dudHit.localYCm : 30;
      const cHit = evaluateCachedSilhouetteHit(ev, hitComb, 0, yCm);
      const hitZone = cHit.hitZone && cHit.hitZone !== 'Miss' ? cHit.hitZone : (det.dudHit.hitZoneHint || 'Thorax (Center Mass)');
      const cOv = mapContext?.overridesByCombatant ? mapContext.overridesByCombatant[hitComb.id] : null;
      const prot = resolveTerminalProtection(hitComb, cOv, []);
      const term = evaluateMeleeTerminal({
        hitZone,
        hitLimb: cHit.hitLimb || null,
        zoneProfile: cHit.zoneProfile,
        anatomyHits: cHit.anatomyHits,
        target: hitComb,
        atkWeapon: { name: det.name + ' (40mm Dud)' },
        kinematics: {
          attackMode: 'thrust',
          damageType: 'blunt',
          modeProfile: { mode: 'thrust', damageType: 'blunt', tipAreaMm2: 1257 },
          velocityMs: vImp,
          effectiveMassKg: projMassKg,
          kineticEnergyJ: eJ,
          impulseNs: projMassKg * vImp
        },
        exchange: {
          outcome: 'clean_hit',
          summary: '40mm Unarmed Dud Kinetic Impact',
          energyMultiplier: 1.0,
          shieldIntercepted: false
        },
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId,
        defShield: null
      });
      if (term?.trauma?.flags && !term.trauma.flags.includes('40mm Unarmed Dud Impact')) {
        term.trauma.flags.unshift('40mm Unarmed Dud Impact');
      }
      const victimSummary = {
        combatantId: hitComb.id,
        combatant: hitComb,
        isPrimaryTarget: hitComb.id === targetCombatant?.id,
        distanceM: det.dudHit.distanceM || 0,
        hits: [{
          shotIdx: 0,
          distanceM: det.dudHit.distanceM || 0,
          hitZone,
          terminal: term,
          impactXCm: 0,
          impactYCm: yCm,
          aspect: asp,
          entryVelMs: vImp,
          anatomyHits: cHit.anatomyHits
        }],
        combined: combineBurstTerminalResults([term], null, null)
      };
      const eng = {
        kind: 'explosive',
        detonationId: det.id,
        isDud: true,
        blastCenter: detPos,
        blastRadii: null,
        rayTraces: [],
        victimSummaries: [victimSummary],
        activeVictimId: hitComb.id,
        totalShots: 1,
        selectedShotIdx: 0
      };
      renderMultiTargetPanel(eng, 0, targetCombatant, Object.assign({}, mapContext, { inspectedCombatantId: hitComb.id }));
      const inspectPayload = {
        victim: victimSummary,
        combatant: hitComb,
        isPrimaryTarget: victimSummary.isPrimaryTarget,
        hitZone,
        terminal: term,
        pickedHit: victimSummary.hits[0]
      };
      await applySecondaryTargetPlaneView({
        inspectView: inspectPayload,
        primaryTarget: targetCombatant,
        primaryAspect: targetAspect,
        selectedShotIdx: 0,
        showAnatomy,
        renderDirect: false
      });
      const zoneEl = document.getElementById('res-hit-zone');
      zoneEl.textContent = 'Dud Kinetic Strike — ' + hitComb.name + ' (' + hitZone + ')';
      zoneEl.style.color = '#fb923c';
      renderTerminalPanel(term, 'front', hitComb, mapContext?.onInspectVictim);
      syncTermApplyBar({ victimSummary, terminal: term, combatant: hitComb });
      return eng;
    }

    document.getElementById('multi-target-panel')?.classList.add('hidden');
    await applySecondaryTargetPlaneView({ inspectView: null, primaryTarget: targetCombatant, primaryAspect: targetAspect });
    await renderTargetSVG(null, targetCombatant, targetAspect, null, showAnatomy, true);
    const zoneEl = document.getElementById('res-hit-zone');
    zoneEl.textContent = 'Dud Round (< ' + Math.round(det.armingDistM || 14) + 'm Arming Distance) — Did Not Detonate';
    zoneEl.style.color = '#94a3b8';
    renderTerminalPanel(null, null, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: null, terminal: null, combatant: null });
    return {
      kind: 'explosive',
      detonationId: det.id,
      isDud: true,
      blastCenter: detPos,
      blastRadii: null,
      rayTraces: [],
      victimSummaries: [],
      totalShots: 0,
      selectedShotIdx: 0
    };
  }

  if (explosive?.category === 'smoke') {
    document.getElementById('burst-results-bar')?.classList.add('hidden');
    document.getElementById('multi-target-panel')?.classList.add('hidden');
    await applySecondaryTargetPlaneView({ inspectView: null, primaryTarget: targetCombatant, primaryAspect: targetAspect });
    await renderTargetSVG(null, targetCombatant, targetAspect, null, showAnatomy, true);
    clearReadoutFields();

    const linkedSmoke = smokeClouds.find((sc) => sc.sourceExplosiveId === det.id) || null;
    const activeRad = explosive?.smokeRadiusM || 5.5;
    document.getElementById('res-burst-shot').textContent = det.name + ' • Radius ' + activeRad.toFixed(1) + ' m';
    document.getElementById('res-aim').textContent = 'Smoke (' + gx.toFixed(1) + ', ' + gy.toFixed(1) + ', z=' + gz.toFixed(1) + ') m';
    document.getElementById('res-muzzle-vel').textContent =
      'Wind ' + (Number(environment?.windSpeedMs) || 0).toFixed(1) + ' m/s @ ' + Math.round(Number(environment?.windDirDeg) || 0) + '°';

    const shooterComb = mapContext?.shooter || combatants[0] || null;
    const visCell = document.getElementById('res-vis-contrast');
    if (visCell && shooterComb && targetCombatant && shooterComb.id !== targetCombatant.id) {
      const losVis = evaluateSightlineVisibility({
        shooter: shooterComb,
        target: targetCombatant,
        rangeM: Math.hypot((targetCombatant.pos?.xM || 0) - (shooterComb.pos?.xM || 0), (targetCombatant.pos?.yM || 0) - (shooterComb.pos?.yM || 0)),
        environment,
        smokeClouds,
        obstacles,
        terrainFeatures: mapContext?.terrainFeatures || [],
        useMapEndpoints: true
      });
      visCell.textContent = losVis.contrastPct + '% LOS Contrast (' + losVis.label + ')';
    }
    const zoneEl = document.getElementById('res-hit-zone');
    zoneEl.textContent = linkedSmoke ? 'Smoke Screen Active' : 'Smoke Dissipated';
    zoneEl.style.color = linkedSmoke ? '#cbd5e1' : '#8b949e';
    renderTerminalPanel(null, null, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: null, terminal: null, combatant: null });
    return {
      kind: 'explosive',
      detonationId: det.id,
      blastCenter: detPos,
      blastRadii: { isSmoke: true, splashRadiusM: activeRad },
      rayTraces: [],
      victimSummaries: [],
      totalShots: 0,
      selectedShotIdx: 0
    };
  }

  const blastRadii = computeDetonationBlastRadii(explosive, detPos, environment);
  const rng = createSeededRng(det.id + '|' + gx.toFixed(2) + '|' + gy.toFixed(2) + '|' + gz.toFixed(2));

  const perCombatantSamples = combatants.map((c) => {
    const blast = evaluateBlastOnCombatant({ explosive, detonationPos: detPos, combatant: c, obstacles, environment });
    const rawRays = generateFragmentRaysForCombatant({ explosive, detonationPos: detPos, combatant: c, environment, rng });
    return { combatant: c, blast, rawRays };
  });

  const evalTasks = [];
  const neededKeys = new Set();
  for (const item of perCombatantSamples) {
    const cSil = resolveSilhouetteKey({ combatant: item.combatant, simMode: 'explosive', meleeWeapons: cachedMeleeWeaponsRef });
    for (const ray of item.rawRays) {
      const asp = resolveRelativeAspect(item.combatant.pos?.facingDeg || 0, ray.incomingFromAz);
      ray.aspect = asp;
      const k = cSil.pathPrefix + '|' + asp;
      if (!neededKeys.has(k) && !silhouetteEvalCache.has(k)) {
        neededKeys.add(k);
        evalTasks.push(getCachedSilhouetteEvaluator(cSil.pathPrefix, asp));
      }
    }
  }
  if (evalTasks.length > 0) await Promise.all(evalTasks);

  const rayTraces = [];
  const victimSummaries = [];
  let globalRayIdx = 0;

  for (const item of perCombatantSamples) {
    const c = item.combatant;
    const cSil = resolveSilhouetteKey({ combatant: c, simMode: 'explosive', meleeWeapons: cachedMeleeWeaponsRef });
    const cOv = mapContext?.overridesByCombatant ? mapContext.overridesByCombatant[c.id] : null;
    const prot = resolveTerminalProtection(c, cOv, []);
    const hasManualCov = Boolean(cOv?.coverMaterial && cOv.coverMaterial !== 'auto');
    const hits = [];

    for (const ray of item.rawRays) {
      const ev = silhouetteEvalCache.get(cSil.pathPrefix + '|' + ray.aspect);
      const cHit = evaluateCachedSilhouetteHit(ev, c, ray.localXCm, ray.localYCm);
      if (!cHit.hitZone || cHit.hitZone === 'Miss') continue;

      const rdx = ray.targetPt.xM - gx;
      const rdy = ray.targetPt.yM - gy;
      const rayLen = Math.hypot(rdx, rdy);
      let vCur = ray.impactVelocityMs;
      let preDestab = false;
      const pendingCovers = [];
      let coverStoppedAt = null;

      if (!hasManualCov && rayLen > 0.05) {
        const obsHits = [];
        for (const obs of obstacles) {
          const isect = intersectObstacleRay(gx, gy, rdx, rdy, rayLen, obs);
          if (!isect || isect.u >= 0.995) continue;
          const rayZ = gz + isect.u * (ray.targetPt.zM - gz);
          if (rayZ >= 0 && rayZ <= isect.coverHeightM) {
            obsHits.push(Object.assign({}, isect, { material: obs.material, thicknessMm: obs.thicknessMm, obstacleId: obs.id }));
          }
        }
        obsHits.sort((a, b) => a.u - b.u);
        for (const cov of obsHits) {
          const step = evaluateSingleCoverBarrier({
            ammo: ray.fragAmmo,
            velocityMs: vCur,
            angleOfFallDeg: ray.angleDeg,
            cover: cov,
            preDestabilized: preDestab
          });
          if (!step) continue;
          pendingCovers.push(step.coverResult);
          vCur = step.exitVelMs;
          preDestab = step.destabilized;
          if (!step.penetrated) {
            coverStoppedAt = cov;
            break;
          }
        }
      }

      const shotIdx = globalRayIdx++;
      if (coverStoppedAt) {
        const stopTerm = buildCoverStopResult({
          ammo: ray.fragAmmo,
          hitZone: cHit.hitZone,
          zoneProfile: cHit.zoneProfile,
          anatomyHits: cHit.anatomyHits,
          angleOfFallDeg: ray.angleDeg,
          target: c,
          coverResults: pendingCovers
        });
        hits.push({
          shotIdx,
          distanceM: ray.distance3DM,
          hitZone: cHit.hitZone,
          hitLimb: cHit.hitLimb || null,
          terminal: stopTerm,
          impactXCm: ray.localXCm,
          impactYCm: ray.localYCm,
          aspect: ray.aspect,
          entryVelMs: vCur,
          anatomyHits: cHit.anatomyHits
        });
        rayTraces.push({
          shotIdx,
          segments: [{ x1M: gx, y1M: gy, x2M: coverStoppedAt.hitXM, y2M: coverStoppedAt.hitYM, phase: 'flight' }],
          markers: [{ xM: coverStoppedAt.hitXM, yM: coverStoppedAt.hitYM, kind: 'cover_stop', label: coverStoppedAt.label }]
        });
        continue;
      }

      const term = simulateTerminalBallistics({
        ammo: ray.fragAmmo,
        impactVelocityMs: vCur,
        hitZone: cHit.hitZone,
        hitLimb: cHit.hitLimb || null,
        zoneProfile: cHit.zoneProfile,
        anatomyHits: cHit.anatomyHits,
        angleOfFallDeg: ray.angleDeg,
        target: c,
        covers: hasManualCov ? prot.covers : [],
        preCoverResults: hasManualCov ? [] : pendingCovers,
        preDestabilized: preDestab,
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId
      });

      if (term) {
        hits.push({
          shotIdx,
          distanceM: ray.distance3DM,
          hitZone: cHit.hitZone,
          hitLimb: cHit.hitLimb || null,
          terminal: term,
          impactXCm: ray.localXCm,
          impactYCm: ray.localYCm,
          aspect: ray.aspect,
          entryVelMs: vCur,
          fragMassGrains: ray.fragAmmo?.massGrains || 2.2,
          anatomyHits: cHit.anatomyHits
        });
        rayTraces.push({
          shotIdx,
          segments: [{ x1M: gx, y1M: gy, x2M: ray.targetPt.xM, y2M: ray.targetPt.yM, phase: 'flight' }],
          markers: [{
            xM: ray.targetPt.xM,
            yM: ray.targetPt.yM,
            kind: term.stoppedBy === 'armor' ? 'armor_stop' : 'body_stop',
            label: c.name
          }]
        });
      }
    }

    if (det.directStrike && det.directStrike.combatantId === c.id && Number(explosive?.shapedChargePenMm) > 0) {
      const yCm = Number.isFinite(det.directStrike.localYCm) ? det.directStrike.localYCm : 30;
      const shooterComb = mapContext?.shooter || combatants[0] || null;
      const inAz = shooterComb?.pos
        ? ((Math.atan2((shooterComb.pos.xM - c.pos.xM), (shooterComb.pos.yM - c.pos.yM)) * 180) / Math.PI + 360) % 360
        : 0;
      const asp = resolveRelativeAspect(c.pos?.facingDeg || 0, inAz);
      const evJet = silhouetteEvalCache.get(cSil.pathPrefix + '|' + asp) || await getCachedSilhouetteEvaluator(cSil.pathPrefix, asp);
      const jHit = evaluateCachedSilhouetteHit(evJet, c, 0, yCm);
      const jetZone = jHit.hitZone && jHit.hitZone !== 'Miss' ? jHit.hitZone : 'Thorax (Center Mass)';
      const jetTerm = simulateTerminalBallistics({
        ammo: { bulletType: 'AP', massGrains: 220, diameterMm: 3.6, lengthMm: 22.0 },
        impactVelocityMs: 1450,
        hitZone: jetZone,
        hitLimb: jHit.hitLimb || null,
        zoneProfile: jHit.zoneProfile,
        anatomyHits: jHit.anatomyHits,
        angleOfFallDeg: 0,
        target: c,
        covers: hasManualCov ? prot.covers : [],
        bodyArmorId: prot.bodyArmorId,
        helmetId: prot.helmetId
      });
      if (jetTerm) {
        if (jetTerm.trauma?.flags && !jetTerm.trauma.flags.includes('40mm HEDP Shaped-Charge Jet')) {
          jetTerm.trauma.flags.unshift('40mm HEDP Shaped-Charge Jet');
        }
        hits.unshift({
          shotIdx: globalRayIdx++,
          distanceM: item.blast.distanceM,
          hitZone: jetZone,
          hitLimb: jHit.hitLimb || null,
          terminal: jetTerm,
          impactXCm: 0,
          impactYCm: yCm,
          aspect: asp,
          entryVelMs: 1450,
          fragMassGrains: 220,
          anatomyHits: jHit.anatomyHits
        });
      }
    }

    const isIncendiaryDet = explosive?.category === 'incendiary' || Boolean(blastRadii?.isIncendiary);
    const liveBurn = isIncendiaryDet
      ? (c.medical?.activeBurns || []).find((b) => b.sourceId === det.id)
      : null;
    const burnOutcome = isIncendiaryDet
      ? evaluateIncendiaryOnCombatant({
          explosive,
          detonationPos: detPos,
          combatant: c,
          obstacles,
          bodyArmorId: prot.bodyArmorId,
          helmetId: prot.helmetId,
          exposureSecOverride: liveBurn ? Math.max(0.5, liveBurn.elapsedSec) : (det.burnElapsedSec > 0.5 ? det.burnElapsedSec : null)
        })
      : null;

    const combined = combineBurstTerminalResults(hits.map((h) => h.terminal), item.blast, burnOutcome);
    if (hits.length > 0 || item.blast.peakOverpressureKpa >= 18 || (burnOutcome && (burnOutcome.burnDegree > 0 || burnOutcome.inSplashPool))) {
      victimSummaries.push({
        combatantId: c.id,
        combatant: c,
        isPrimaryTarget: false,
        distanceM: item.blast.distanceM,
        blast: item.blast,
        burn: burnOutcome && (burnOutcome.burnDegree > 0 || burnOutcome.inSplashPool) ? burnOutcome : null,
        hits,
        combined
      });
    }
  }

  victimSummaries.sort((a, b) => (b.combined.incapacitationPct - a.combined.incapacitationPct) || (a.distanceM - b.distanceM));

  const engagement = {
    kind: 'explosive',
    detonationId: det.id,
    blastCenter: detPos,
    blastRadii,
    rayTraces,
    victimSummaries,
    totalShots: globalRayIdx,
    selectedShotIdx
  };

  const activeVictim =
    (mapContext?.inspectedCombatantId ? victimSummaries.find((v) => v.combatantId === mapContext.inspectedCombatantId) : null) ||
    victimSummaries[0] ||
    null;
  engagement.activeVictimId = activeVictim?.combatantId || null;

  renderMultiTargetPanel(engagement, selectedShotIdx, targetCombatant, Object.assign({}, mapContext, { inspectedCombatantId: activeVictim?.combatantId || null }));

  clearReadoutFields();
  const isIncendiaryTitle = explosive?.category === 'incendiary' || Boolean(blastRadii?.isIncendiary);
  document.getElementById('res-burst-shot').textContent = isIncendiaryTitle
    ? det.name + ' • Splash ' + (blastRadii.splashRadiusM || explosive?.splashRadiusM || 2.8).toFixed(1) + ' m'
    : det.name + ' • Gurney ' + blastRadii.gurneyVelMs + ' m/s';
  document.getElementById('res-aim').textContent = (isIncendiaryTitle ? 'Fire (' : 'Blast (') + gx.toFixed(1) + ', ' + gy.toFixed(1) + ', z=' + gz.toFixed(1) + ') m';
  document.getElementById('res-muzzle-vel').textContent = isIncendiaryTitle
    ? Math.round(explosive?.heatFluxKwM2 || 75) + ' kW/m² Fire Pool'
    : (blastRadii.gurneyVelMs > 0 ? blastRadii.gurneyVelMs + ' m/s (Frag v0)' : 'Concussion Blast');

  const zoneEl = document.getElementById('res-hit-zone');
  if (!activeVictim) {
    document.getElementById('burst-results-bar')?.classList.add('hidden');
    await applySecondaryTargetPlaneView({ inspectView: null, primaryTarget: targetCombatant, primaryAspect: targetAspect });
    await renderTargetSVG(null, targetCombatant, targetAspect, null, showAnatomy, true);
    zoneEl.textContent = 'No Combatants In Blast Radius';
    zoneEl.style.color = '#8b949e';
    renderTerminalPanel(null, null, null, mapContext?.onInspectVictim);
    syncTermApplyBar({ victimSummary: null, terminal: null, combatant: null });
    return engagement;
  }

  const hits = activeVictim.hits || [];
  let localIdx = hits.findIndex((h) => h.shotIdx === selectedShotIdx);
  if (localIdx === -1 && hits.length > 0) {
    localIdx = hits.reduce((best, h, i) => ((h.terminal?.totalEnergyDepositedJ || 0) > (hits[best]?.terminal?.totalEnergyDepositedJ || -1) ? i : best), 0);
  }
  const picked = hits[localIdx] || null;

  // Populate Shot / Fragment Pills bar for the active blast victim (even 1 frag or pure blast)
  const bar = document.getElementById('burst-results-bar');
  if (bar && (hits.length > 0 || activeVictim.blast.peakOverpressureKpa >= 10)) {
    if (hits.length > 1) {
      const fakeBurst = {
        fireMode: 'custom',
        rpm: 0,
        burstDurationSec: 0,
        shellCount: 1,
        pelletCount: hits.length,
        isMultiPellet: true,
        chokeKey: 'cylinder',
        shots: hits.map((h, i) => ({
          pelletNumber: i + 1,
          shellNumber: 1,
          shotTimeSec: 0
        }))
      };
      renderBurstSummaryBar(
        fakeBurst,
        hits.map((h) => ({ hitZone: h.hitZone })),
        hits.map((h) => h.terminal),
        localIdx,
        (li) => onSelectShot?.(hits[li].shotIdx)
      );
    } else {
      bar.classList.remove('hidden');
      const pillsEl = document.getElementById('burst-shot-pills');
      pillsEl?.replaceChildren();
      if (hits.length === 1 && pillsEl) {
        const h0 = hits[0];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'burst-shot-pill active';
        const dot = document.createElement('span');
        dot.className = 'pill-dot';
        dot.style.backgroundColor = h0.terminal?.stoppedBy ? '#3fb950' : '#ff4d4d';
        const txt = document.createElement('span');
        txt.textContent = 'P1 • ' + (h0.terminal?.stoppedBy ? h0.hitZone.split(' ')[0] + ' (Stop)' : h0.hitZone.split(' ')[0]);
        btn.append(dot, txt);
        pillsEl.appendChild(btn);
      }
    }
    const titleEl = document.getElementById('burst-summary-title');
    if (titleEl) titleEl.textContent = det.name + ': ' + hits.length + ' Fragments — ' + activeVictim.combatant.name;
    const metaEl = document.getElementById('burst-recoil-meta');
    if (metaEl) metaEl.textContent = 'Blast ' + Math.round(activeVictim.blast.peakOverpressureKpa) + ' kPa @ ' + activeVictim.distanceM.toFixed(1) + 'm';
    // Inject combined Blast + Frag incapacitation/survival into burst summary bar grid
    const c = activeVictim.combined;
    document.getElementById('burst-comb-hits').textContent = hits.length + ' Frags + ' + Math.round(activeVictim.blast.peakOverpressureKpa) + ' kPa';
    const incapEl = document.getElementById('burst-comb-incap');
    incapEl.textContent = c.incapacitationPct + '% (' + c.bleedRate + ')';
    incapEl.style.color = c.incapacitationPct >= 75 ? '#ff6b6b' : c.incapacitationPct >= 40 ? '#d99b38' : '#e6edf3';
    const critEl = document.getElementById('burst-comb-crit');
    critEl.textContent = c.criticalTimeLabel;
    critEl.style.color = c.criticalTimeSec && c.criticalTimeSec <= 300 ? '#ff6b6b' : '';
    document.getElementById('burst-comb-surv').textContent =
      c.survivalRates.untreatedPct + '% / ' + c.survivalRates.firstAidPct + '% / ' + c.survivalRates.aidStationPct + '% / ' + c.survivalRates.hospitalPct + '%';
    const flagsEl = document.getElementById('burst-comb-flags');
    if (flagsEl) {
      flagsEl.replaceChildren();
      (c.flags || []).forEach((flag) => {
        const chip = document.createElement('span');
        chip.className = 'term-flag-chip';
        chip.textContent = flag;
        flagsEl.appendChild(chip);
      });
    }
  } else {
    bar?.classList.add('hidden');
  }

  const inspectPayload = {
    victim: activeVictim,
    combatant: activeVictim.combatant,
    isPrimaryTarget: false,
    hitZone: picked ? picked.hitZone : 'Blast Overpressure',
    terminal: picked ? picked.terminal : null,
    pickedHit: picked
  };

  if (picked) {
    await applySecondaryTargetPlaneView({
      inspectView: inspectPayload,
      primaryTarget: targetCombatant,
      primaryAspect: targetAspect,
      selectedShotIdx: picked.shotIdx,
      showAnatomy,
      onSelectShot,
      massGrains: picked.fragMassGrains || 2.2
    });
    renderTerminalPanel(picked.terminal, picked.hitZone, activeVictim.combatant, mapContext?.onInspectVictim);
  } else if (activeVictim.burn) {
    const firstAsp = activeVictim.burn.aspect || resolveRelativeAspect(activeVictim.combatant.pos?.facingDeg || 0, (((Math.atan2(activeVictim.combatant.pos.xM - gx, activeVictim.combatant.pos.yM - gy) * 180) / Math.PI + 540) % 360));
    document.querySelector('.target-box')?.classList.add('is-inspecting-secondary');
    const titleEl = document.getElementById('target-plane-title');
    if (titleEl) titleEl.textContent = 'Target Plane — ' + activeVictim.combatant.name + ' (cm)';
    const bv = activeVictim.burn;
    await renderTargetSVG(null, activeVictim.combatant, firstAsp, null, showAnatomy, true, 0, null, null, {
      burnSpec: {
        preview: false,
        coverageMode: bv.coverageMode || (bv.inSplashPool ? 'whole_facing' : 'aspect'),
        hitZone: bv.hitZone,
        tbsaPct: bv.burnTbsaPct || bv.exposedTbsaPct,
        burnAreaCm2: bv.burnAreaCm2,
        patchRadiusCm: bv.burnPatchRadiusCm,
        degree: bv.burnDegree || 0,
        stoppedBy: bv.stoppedBy || null,
        impactXCm: 0,
        impactYCm: 28
      }
    });
    renderTerminalPanel(activeVictim.burn, activeVictim.burn.hitZone, activeVictim.combatant, mapContext?.onInspectVictim);
  } else {
    const firstAsp = resolveRelativeAspect(activeVictim.combatant.pos?.facingDeg || 0, (((Math.atan2(activeVictim.combatant.pos.xM - gx, activeVictim.combatant.pos.yM - gy) * 180) / Math.PI + 540) % 360));
    document.querySelector('.target-box')?.classList.add('is-inspecting-secondary');
    const titleEl = document.getElementById('target-plane-title');
    if (titleEl) titleEl.textContent = 'Target Plane — ' + activeVictim.combatant.name + ' (cm)';
    await renderTargetSVG(null, activeVictim.combatant, firstAsp, null, showAnatomy, true);
    renderBlastOnlyTerminalPanel(activeVictim, mapContext?.onInspectVictim);
  }

  if (activeVictim.burn && !picked) {
    const b = activeVictim.burn;
    document.getElementById('res-vel').textContent = Math.round(b.heatFluxKwM2 || 0) + ' kW/m² × ' + (b.exposureSec || 0).toFixed(1) + ' s';
    document.getElementById('res-energy').textContent = (b.netDoseKjM2 || 0) + ' kJ/m² (' + (b.inSplashPool ? 'Splash Pool' : 'Radiant') + ')';
    zoneEl.textContent = b.burnDegree > 0
      ? (b.burnDegree + '° Burn • ' + (b.burnTbsaPct || 0).toFixed(1) + '% TBSA')
      : 'Thermal Shielded (Uninjured)';
    zoneEl.style.color = b.burnDegree >= 3 ? '#ff6b6b' : b.burnDegree > 0 ? '#fb923c' : '#3fb950';
  } else {
    const blastNote = activeVictim.blast.peakOverpressureKpa.toFixed(1) + ' kPa' + (activeVictim.blast.shieldedByLabel ? ' (Shielded)' : '');
    const fragMassG = picked?.fragMassGrains || 2.2;
    const fragKineticJ = picked && Number.isFinite(picked.entryVelMs)
      ? Math.round(0.5 * (fragMassG * 0.00006479891) * picked.entryVelMs * picked.entryVelMs)
      : null;
    document.getElementById('res-energy').textContent = fragKineticJ !== null
      ? fragKineticJ + ' J • Blast ' + blastNote
      : blastNote;
    if (!picked) {
      document.getElementById('res-vel').textContent = 'Blast Wave';
      zoneEl.textContent = 'Blast Overpressure (' + activeVictim.blast.peakOverpressureKpa.toFixed(0) + ' kPa)';
      zoneEl.style.color = '#f0ad4e';
    }
  }

  syncTermApplyBar({ victimSummary: activeVictim, combatant: activeVictim.combatant });
  syncSimpleVerdictBox();
  return engagement;
}

export function renderMedicalModal(db, combatantId, callbacks) {
  const modal = document.getElementById('medical-modal');
  const char = db.combatants.find((c) => c.id === combatantId);
  if (!modal || !char) return;

  const med = normalizeMedicalState(char.medical, char);
  const caps = computeEffectiveCapabilities(char, db);
  const v = med.vitals;

  document.getElementById('med-modal-title').textContent = 'Medical Status — ' + char.name;
  const badge = document.getElementById('med-modal-cond-badge');
  if (badge) {
    badge.className = 'badge med-cond-badge';
    if (med.consciousness === 'dead') {
      badge.textContent = 'Dead (KIA)';
      badge.classList.add('is-dead');
    } else if (med.consciousness === 'unconscious') {
      badge.textContent = 'Unconscious';
      badge.classList.add('is-unconscious');
    } else if (med.consciousness === 'stunned') {
      badge.textContent = 'Stunned (' + (med.stunRemainingSec || 0).toFixed(1) + 's)';
      badge.classList.add('is-stunned');
    } else if (caps.isImpaired) {
      badge.textContent = med.paralyzed ? 'Paralyzed' : med.legsDisabled ? 'Downed' : 'Conscious (Impaired)';
      badge.classList.add('is-impaired');
    } else {
      badge.textContent = 'Healthy';
      badge.classList.add('is-healthy');
    }
  }

  const curVol = Math.max(0, Math.round(med.bloodVolumeMaxMl - med.bloodLossMl));
  const lossPct = Math.round((med.bloodLossMl / Math.max(1000, med.bloodVolumeMaxMl)) * 100);
  document.getElementById('med-blood-vol').textContent = curVol + ' / ' + med.bloodVolumeMaxMl + ' mL (-' + lossPct + '%)';
  document.getElementById('med-bleed-rate').textContent = v.bleedRateMlSec.toFixed(2) + ' mL/s';
  document.getElementById('med-hr').textContent = v.hrBpm + ' bpm';
  document.getElementById('med-bp').textContent = v.sbpMmHg + '/' + v.dbpMmHg + ' (MAP ' + v.mapMmHg + ')';
  document.getElementById('med-spo2').textContent = v.spO2Pct + '% (DO2 ' + v.cerebralDO2Pct + '%)';
  const shockNames = ['None (0)', 'Class I (Compensated)', 'Class II (Mild Shock)', 'Class III (Decompensating)', 'Class IV (Critical)'];
  document.getElementById('med-shock-class').textContent = shockNames[v.shockClass] || 'Class 0';

  const fat = caps.fatigue?.fatigue || med.fatigue || { aerobicFatiguePct: 0, anaerobicReservePct: 100, oxygenDebtPct: 0, adrenalinePct: 0, adrenalineCrashPct: 0, intensityTag: 'Rested' };
  const fatTagEl = document.getElementById('med-fat-tag');
  const aeroValEl = document.getElementById('med-fat-aero-val');
  const anaValEl = document.getElementById('med-fat-ana-val');
  const adrValEl = document.getElementById('med-fat-adr-val');
  const aeroInEl = document.getElementById('med-fat-aero-input');
  const anaInEl = document.getElementById('med-fat-ana-input');
  const adrInEl = document.getElementById('med-fat-adr-input');
  const debtTxtEl = document.getElementById('med-fat-debt-text');
  const isDead = med.consciousness === 'dead';
  if (fatTagEl) {
    fatTagEl.textContent = isDead ? 'Dead' : (fat.intensityTag || 'Rested');
  }
  if (aeroValEl) aeroValEl.textContent = `${Math.round(fat.aerobicFatiguePct)}% (${Math.max(0, Math.round(100 - fat.aerobicFatiguePct))}% Stam)`;
  if (anaValEl) anaValEl.textContent = `${Math.round(fat.anaerobicReservePct)}%`;
  if (adrValEl) adrValEl.textContent = `${Math.round(fat.adrenalinePct)}%`;
  if (aeroInEl) {
    aeroInEl.disabled = isDead;
    if (document.activeElement !== aeroInEl) aeroInEl.value = Math.round(fat.aerobicFatiguePct);
  }
  if (anaInEl) {
    anaInEl.disabled = isDead;
    if (document.activeElement !== anaInEl) anaInEl.value = Math.round(fat.anaerobicReservePct);
  }
  if (adrInEl) {
    adrInEl.disabled = isDead;
    if (document.activeElement !== adrInEl) adrInEl.value = Math.round(fat.adrenalinePct);
  }
  if (debtTxtEl) {
    debtTxtEl.textContent = `O2 Debt: ${Math.round(fat.oxygenDebtPct || 0)}% • Rebound Crash: ${Math.round(fat.adrenalineCrashPct || 0)}% • Endurance: ${caps.baseEndurance ?? (char.endurance || 5)}`;
  }
  document.querySelectorAll('[data-fatigue-preset]').forEach((btn) => { btn.disabled = isDead; });
  const surgeBtn = document.getElementById('btn-med-adr-surge');
  if (surgeBtn) surgeBtn.disabled = isDead;

  const agg = computeAggregateWoundPrognosis(med);
  const critEl = document.getElementById('med-comb-crit');
  const stabEl = document.getElementById('med-comb-stab');
  const rollOutEl = document.getElementById('med-comb-roll-outcome');
  const rollNoteEl = document.getElementById('med-comb-roll-note');
  if (critEl) {
    critEl.textContent = agg.criticalTimeLabel;
    critEl.style.color = agg.criticalExpired ? '#ff4d4d' : (Number.isFinite(agg.criticalRemainingSec) && agg.criticalRemainingSec <= 300 ? '#ff6b6b' : '');
  }
  if (stabEl) {
    stabEl.textContent = agg.criticalRateNote ? agg.criticalRateNote + ' • ' + agg.stabilizationNote : agg.stabilizationNote;
  }
  if (rollOutEl && rollNoteEl) {
    if (med.lastSurvivalRoll) {
      rollOutEl.textContent = med.lastSurvivalRoll.label;
      rollOutEl.style.color = med.lastSurvivalRoll.survived ? '#3fb950' : '#ff6b6b';
      rollNoteEl.textContent = 'Survival roll resolved';
    } else if (med.lastRollSummary) {
      rollOutEl.textContent = 'Incap Roll ' + med.lastRollSummary.roll + ' → ' + med.lastRollSummary.label;
      rollOutEl.style.color = med.lastRollSummary.outcome === 'conscious' ? '#3fb950' : '#fde047';
      rollNoteEl.textContent = agg.criticalExpired ? 'Critical window expired — Roll Survival!' : 'Roll <= tier % for survival check';
    } else {
      rollOutEl.textContent = '—';
      rollOutEl.style.color = '';
      rollNoteEl.textContent = 'Roll <= tier % for survival check';
    }
  }
  setSurvivalCard('med-surv-current', 'med-bar-current', agg.survivalRates.currentPct);
  setSurvivalCard('med-surv-aidstation', 'med-bar-aidstation', agg.survivalRates.aidStationPct);
  setSurvivalCard('med-surv-hospital', 'med-bar-hospital', agg.survivalRates.hospitalPct);

  const rollSurvBtn = document.getElementById('btn-med-roll-survival');
  if (rollSurvBtn) rollSurvBtn.disabled = med.wounds.length === 0 || med.consciousness === 'dead';

  const capsEl = document.getElementById('med-caps-banner');
  if (capsEl) {
    capsEl.title = caps.deltaSummary || '';
    if (med.consciousness === 'dead') {
      capsEl.textContent = 'Eliminated (Cardiac / Brain Death) — Actions Halted';
    } else if (!caps.canAct) {
      capsEl.textContent = med.consciousness === 'unconscious'
        ? 'Unconscious — Dropped Prone, Actions Halted until Resuscitated'
        : 'Stunned (' + (med.stunRemainingSec || 0).toFixed(1) + 's remaining) — Shocked / Unable to Act';
    } else {
      const notes = [];
      notes.push('Shoot ' + caps.baseSkill + ' → ' + caps.effectiveSkill);
      notes.push('Arch ' + caps.baseArcherySkill + ' → ' + caps.effectiveArcherySkill);
      notes.push('Melee ' + caps.baseMeleeSkill + ' → ' + caps.effectiveMeleeSkill);
      notes.push('Throw ' + caps.baseThrowSkill + ' → ' + caps.effectiveThrowSkill);
      notes.push('Str ' + caps.baseStrength + ' → ' + caps.effectiveStrength);
      notes.push('Sway ' + caps.extraSwayMult.toFixed(2) + 'x');
      notes.push('Speed ' + Math.round(caps.actionSpeedMult * 100) + '%');
      if (med.legsDisabled || med.paralyzed) notes.push('Forced Prone');
      if (caps.amputatedLimbs?.length > 0) notes.push(caps.amputatedLimbs.map((k) => getLimbLabel(k)).join(' + ') + ' Amputated');
      else if (med.armsDisabled) notes.push('Arm Trauma');
      capsEl.textContent = 'Active Capabilities: ' + notes.join(' • ');
    }
  }

  const limbsBox = document.getElementById('med-limbs-box');
  const limbsList = document.getElementById('med-limbs-list');
  const limbTpl = document.getElementById('tpl-med-limb');
  if (limbsBox && limbsList && limbTpl) {
    const limbsSpec = getSpeciesLimbs(char);
    const ampSet = new Set(med.amputatedLimbs || []);
    const brokenZones = new Set(
      (med.wounds || [])
        .filter((w) => !w.healed && w.fracture)
        .map((w) => String(w.hitZone || ''))
    );
    limbsList.replaceChildren();
    limbsSpec.forEach((limb) => {
      const frag = limbTpl.content.cloneNode(true);
      const chip = frag.querySelector('.med-limb-chip');
      const isAmp = ampSet.has(limb.key);
      const isBroken = !isAmp && [...brokenZones].some((z) => z === limb.label || z.toLowerCase().includes(limb.label.toLowerCase()));
      chip.classList.toggle('is-amputated', isAmp);
      chip.classList.toggle('is-broken', isBroken);
      frag.querySelector('.med-limb-name').textContent = limb.label;
      frag.querySelector('.med-limb-status').textContent = isAmp
        ? 'AMPUTATED'
        : isBroken
          ? 'Bone Fracture / Trauma'
          : 'Intact';
      const toggleBtn = frag.querySelector('.med-limb-toggle');
      if (toggleBtn) {
        toggleBtn.textContent = isAmp ? 'Restore' : 'Amputate';
        toggleBtn.addEventListener('click', () => callbacks.onToggleLimb?.(char.id, limb.key, !isAmp));
      }
      limbsList.appendChild(frag);
    });
  }

  const brkBox = document.getElementById('med-caps-breakdown');
  if (brkBox) {
    const showBrk = !caps.canAct || caps.isImpaired || caps.drivers.length > 0;
    brkBox.classList.toggle('hidden', !showBrk);
    if (showBrk) {
      const setMod = (id, text, penalized) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = text;
        el.style.color = !caps.canAct ? '#ff807c' : penalized ? '#fde047' : '#9be9a8';
      };
      setMod('med-mod-shoot', `${caps.baseSkill} → ${caps.effectiveSkill}`, caps.effectiveSkill < caps.baseSkill);
      setMod('med-mod-marksmanship', `${caps.baseMarksmanship} → ${caps.effectiveMarksmanship}`, caps.effectiveMarksmanship < caps.baseMarksmanship);
      setMod('med-mod-archery', `${caps.baseArcherySkill} → ${caps.effectiveArcherySkill}`, caps.effectiveArcherySkill < caps.baseArcherySkill);
      setMod('med-mod-melee', `${caps.baseMeleeSkill} → ${caps.effectiveMeleeSkill}`, caps.effectiveMeleeSkill < caps.baseMeleeSkill);
      setMod('med-mod-throw', `${caps.baseThrowSkill} → ${caps.effectiveThrowSkill}`, caps.effectiveThrowSkill < caps.baseThrowSkill);
      setMod('med-mod-str', `${caps.baseStrength} → ${caps.effectiveStrength}`, caps.effectiveStrength < caps.baseStrength);
      setMod('med-mod-agi', `${caps.baseAgility} → ${caps.effectiveAgility}`, caps.effectiveAgility < caps.baseAgility);
      setMod('med-mod-sway', `${caps.extraSwayMult.toFixed(2)}x`, caps.extraSwayMult > 1.02);
      setMod('med-mod-recoil', `${Math.round(caps.recoilRecoveryMult * 100)}%`, caps.recoilRecoveryMult < 0.98);
      setMod('med-mod-speed', `${Math.round(caps.actionSpeedMult * 100)}%`, caps.actionSpeedMult < 0.98);
      const speedEl = document.getElementById('med-mod-speed');
      if (speedEl && caps.speedByDomain) {
        speedEl.title = `Shoot ${Math.round(caps.speedByDomain.shooting * 100)}% • Arch ${Math.round((caps.speedByDomain.archery ?? caps.speedByDomain.shooting) * 100)}% • Throw ${Math.round(caps.speedByDomain.throwing * 100)}% • Melee ${Math.round(caps.speedByDomain.melee * 100)}% • Move ${Math.round(caps.speedByDomain.movement * 100)}%`;
      }
      setMod('med-mod-react', caps.reactDelayAddSec > 0 ? `+${caps.reactDelayAddSec.toFixed(2)}s` : '+0.00s', caps.reactDelayAddSec >= 0.01);
      setMod('med-mod-posture', caps.maxPosture + (caps.canMove ? '' : ' (Locked)'), caps.maxPosture !== 'Standing' || !caps.canMove);

      const drvList = document.getElementById('med-caps-drivers');
      const drvTpl = document.getElementById('tpl-med-driver');
      if (drvList && drvTpl) {
        drvList.replaceChildren();
        caps.drivers.forEach((d) => {
          const frag = drvTpl.content.cloneNode(true);
          frag.querySelector('.med-drv-name').textContent = `${d.label} (${d.valueText})`;
          frag.querySelector('.med-drv-detail').textContent = d.detail;
          drvList.appendChild(frag);
        });
      }
    }
  }

  const burnsBox = document.getElementById('med-active-burns-box');
  const burnsList = document.getElementById('med-active-burns-list');
  const burnTpl = document.getElementById('tpl-med-active-burn');
  const activeBurns = med.consciousness !== 'dead' ? (med.activeBurns || []) : [];
  if (burnsBox && burnsList && burnTpl) {
    burnsBox.classList.toggle('hidden', activeBurns.length === 0);
    burnsList.replaceChildren();
    activeBurns.forEach((ab) => {
      const frag = burnTpl.content.cloneNode(true);
      frag.querySelector('.med-burn-label').textContent = `${ab.label} (${ab.hitZone})`;
      frag.querySelector('.med-burn-meta').textContent =
        `${ab.elapsedSec.toFixed(1)}s • ${Math.round(ab.lastEffFluxKwM2 || ab.heatFluxKwM2)} kW/m² • ${ab.netDoseKjM2 || 0} kJ/m² • ${ab.lastDegree || 0}° (${(ab.burnTbsaPct || 0).toFixed(1)}% TBSA)`;
      frag.querySelector('.btn-burn-stop')?.addEventListener('click', () => callbacks.onStopBurn?.(char.id, ab.id));
      burnsList.appendChild(frag);
    });
    const extAllBtn = document.getElementById('btn-med-extinguish-all');
    if (extAllBtn) extAllBtn.onclick = () => callbacks.onStopBurn?.(char.id, null);
    const qExtBtn = document.getElementById('btn-med-queue-extinguish');
    if (qExtBtn) qExtBtn.onclick = () => callbacks.onQueueExtinguish?.(char.id);
  }

  const provSel = document.getElementById('med-provider-select');
  if (provSel) {
    const prevVal = provSel.value;
    provSel.replaceChildren();
    db.combatants.forEach((c) => {
      const cCaps = computeEffectiveCapabilities(c, db);
      if (cCaps.canAct || c.id === char.id) {
        const lbl = c.id === char.id ? c.name + ' (Self)' : c.name;
        provSel.add(new Option(lbl, c.id));
      }
    });
    if (prevVal && [...provSel.options].some((o) => o.value === prevVal)) {
      provSel.value = prevVal;
    } else {
      const firstAbleOther = db.combatants.find((c) => c.id !== char.id && computeEffectiveCapabilities(c, db).canAct);
      provSel.value = firstAbleOther ? firstAbleOther.id : char.id;
    }
  }

  const trList = document.getElementById('med-treatment-list');
  const trTpl = document.getElementById('tpl-med-treatment');
  if (trList && trTpl) {
    trList.replaceChildren();
    TREATMENT_CATALOG.forEach((t) => {
      const isApplied = Boolean(med.treatments[t.key]);
      const frag = trTpl.content.cloneNode(true);
      frag.querySelector('.med-tr-name').textContent = t.label + (isApplied ? ' [ACTIVE]' : '');
      frag.querySelector('.med-tr-desc').textContent = t.effectSummary;
      const instBtn = frag.querySelector('.btn-tr-instant');
      instBtn.textContent = isApplied ? 'Remove' : 'Apply Now';
      instBtn.classList.toggle('btn-primary', isApplied);
      instBtn.addEventListener('click', () => callbacks.onToggleTreatment?.(char.id, t.key, !isApplied));

      const qBtn = frag.querySelector('.btn-tr-queue');
      qBtn.textContent = 'Queue (' + t.durationSec.toFixed(0) + 's)';
      qBtn.disabled = isApplied;
      qBtn.addEventListener('click', () => {
        const provId = provSel ? provSel.value : char.id;
        callbacks.onQueueTreatment?.(provId, char.id, t);
      });
      trList.appendChild(frag);
    });
  }

  const wList = document.getElementById('med-wound-list');
  const wTpl = document.getElementById('tpl-med-wound');
  const selWoundId = callbacks.selectedWoundId;
  const activeWound =
    (selWoundId ? med.wounds.find((w) => w.id === selWoundId) : null) ||
    med.wounds[med.wounds.length - 1] ||
    null;

  if (wList && wTpl) {
    wList.replaceChildren();
    if (med.wounds.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'muted-text';
      empty.textContent = 'No wounds applied yet.';
      wList.appendChild(empty);
    } else {
      med.wounds.forEach((w) => {
        const frag = wTpl.content.cloneNode(true);
        const row = frag.querySelector('.med-wound-row');
        if (activeWound && w.id === activeWound.id) row.classList.add('is-selected');
        row.addEventListener('click', () => callbacks.onSelectWound?.(w.id));
        frag.querySelector('.med-wnd-title').textContent = w.label + ' (' + w.hitZone + ')';
        frag.querySelector('.med-wnd-bleed').textContent = '+' + (w.totalBleedMlSec || 0).toFixed(2) + ' mL/s';
        frag.querySelector('.btn-wnd-heal')?.addEventListener('click', (e) => {
          e.stopPropagation();
          callbacks.onHealWound?.(char.id, w.id);
        });

        const sr = w.survivalRates || {};
        const extKeys = Object.keys(w.extendedBy || {});
        const critRemTxt = Number.isFinite(w.criticalRemainingSec)
          ? 'Crit ' + formatMedDuration(w.criticalRemainingSec) + (extKeys.length > 0 ? ' (Ext)' : '')
          : 'Non-Crit';
        const survTxt = (sr.untreatedPct ?? '—') + '/' + (sr.firstAidPct ?? '—') + '/' + (sr.aidStationPct ?? '—') + '/' + (sr.hospitalPct ?? '—') + '%';
        frag.querySelector('.med-wnd-meta').textContent = critRemTxt + ' • Base Surv ' + survTxt + (w.healingLabel ? ' • Heal ' + w.healingLabel : '');

        const rr = w.rollResult;
        const flagStr = (w.flags || []).length > 0 ? w.flags.join(', ') : 'Soft tissue trauma';
        const rollStr = rr ? ' • Roll ' + rr.roll + ': ' + rr.label : '';
        frag.querySelector('.med-wnd-roll').textContent = flagStr + rollStr;
        wList.appendChild(frag);
      });
    }
  }

  const detailBox = document.getElementById('med-wound-detail-box');
  if (detailBox) {
    if (!activeWound) {
      detailBox.classList.add('hidden');
    } else {
      detailBox.classList.remove('hidden');
      document.getElementById('med-detail-title').textContent = activeWound.label + ' (' + activeWound.hitZone + ')';
      const dBadge = document.getElementById('med-detail-badge');
      dBadge.textContent = activeWound.incapacitationTitle || 'Trauma';
      dBadge.style.color = activeWound.stoppedBy === 'armor' ? '#3fb950' : '#ff807c';

      document.getElementById('med-detail-pen').textContent = activeWound.stoppedBy === 'armor'
        ? '0.0 / ' + (activeWound.totalDepthCm || 0).toFixed(1) + ' cm (Armor Stop)'
        : activeWound.totalDepthCm > 0
          ? (activeWound.penetrationCm || 0).toFixed(1) + ' / ' + activeWound.totalDepthCm.toFixed(1) + ' cm' +
            (activeWound.exited ? ' (Exit)' : (activeWound.incapacitationTitle?.includes('Cut') || activeWound.flags?.includes('Deep Laceration') || activeWound.flags?.includes('Blunt Concussion') ? ' (Melee)' : ' (Lodged)'))
          : (activeWound.blastKpa ? Math.round(activeWound.blastKpa) + ' kPa Blast' : '—');
      document.getElementById('med-detail-energy').textContent =
        Math.round(activeWound.totalEnergyDepositedJ || 0) + ' J' + (activeWound.exited ? ' (Exit ' + Math.round(activeWound.exitEnergyJ || 0) + ' J)' : '');
      document.getElementById('med-detail-cavity').textContent =
        (activeWound.totalCrushCm3 || 0).toFixed(1) + ' cm³ / ' + (activeWound.maxTempCavityCm || 0).toFixed(1) + ' cm';
      const dCrit = Number.isFinite(activeWound.criticalRemainingSec) ? formatMedDuration(activeWound.criticalRemainingSec) : (activeWound.criticalTimeLabel || 'Non-Critical');
      document.getElementById('med-detail-crit-heal').textContent = dCrit + ' / ' + (activeWound.healingLabel || '—');

      const dFlags = document.getElementById('med-detail-flags');
      dFlags.replaceChildren();
      (activeWound.flags || []).forEach((flag) => {
        const chip = document.createElement('span');
        chip.className = 'term-flag-chip';
        chip.textContent = flag;
        dFlags.appendChild(chip);
      });

      renderWoundProfileSVG(
        activeWound.layerResults && activeWound.layerResults.length > 0 ? activeWound : null,
        activeWound.hitZone,
        'med-wound-detail-svg'
      );

      const dTbody = document.getElementById('med-detail-layer-rows');
      const rowTpl = document.getElementById('tpl-terminal-layer-row');
      if (dTbody && rowTpl) {
        dTbody.replaceChildren();
        (activeWound.layerResults || []).forEach((layer) => {
          const frag = rowTpl.content.cloneNode(true);
          frag.querySelector('.tl-tissue').textContent = layer.label;
          frag.querySelector('.tl-depth').textContent = layer.startDepthCm.toFixed(1) + '–' + layer.endDepthCm.toFixed(1) + ' cm';
          frag.querySelector('.tl-energy').textContent = Math.round(layer.energyDepositedJ) + ' J';
          frag.querySelector('.tl-cavity').textContent = layer.crushVolCm3.toFixed(1) + ' cm³ / ' + layer.tempCavityPeakCm.toFixed(1) + ' cm';
          frag.querySelector('.tl-status').textContent = layer.status;
          dTbody.appendChild(frag);
        });
      }
    }
  }
}

export function syncMeleeControls(meleeStrike, {
  db = null,
  atkWeapon = null,
  defWeapon = null,
  defShield = null,
  attacker = null,
  defender = null,
  distanceM = null,
  clockSec = null,
  environment = null,
  smokeClouds = [],
  obstacles = [],
  terrainFeatures = [],
  visibility = null,
  motion = null,
  terrain = null
} = {}) {
  if (!meleeStrike) return;
  const atkModeEl = document.getElementById('melee-attack-mode');
  const swingClockEl = document.getElementById('melee-swing-clock');
  const defModeEl = document.getElementById('melee-defense-mode');
  const xEl = document.getElementById('melee-x-cm');
  const yEl = document.getElementById('melee-y-cm');
  const atkD100El = document.getElementById('melee-atk-d100');
  const defD100El = document.getElementById('melee-def-d100');
  const telEl = document.getElementById('melee-telegraph');
  const telValEl = document.getElementById('melee-telegraph-val');
  const feintEl = document.getElementById('melee-feint');
  const prepTypeEl = document.getElementById('melee-prep-type');
  const prepQBtn = document.getElementById('btn-melee-queue-prep');
  const prepClearBtn = document.getElementById('btn-melee-clear-prep');
  const prepStatusEl = document.getElementById('melee-prep-status');

  const rawPrep = attacker?.meleePrep || null;
  const prepAlive = rawPrep && (!Number.isFinite(clockSec) || (rawPrep.expiresAtClockSec ?? Infinity) > clockSec);
  const prepApplies = prepAlive && (!rawPrep.targetId || !defender || rawPrep.targetId === defender.id || rawPrep.type === 'tame');
  const activeAtkPrep = prepApplies ? rawPrep : null;

  const defFirstAct = defender?.actionQueue?.at(0) || null;
  const defRecInfo = defFirstAct?.meleeRecovery
    ? {
        active: true,
        kind: defFirstAct.meleeRecovery.kind || 'contact',
        remainingSec: Math.max(0, defFirstAct.duration - defFirstAct.elapsed)
      }
    : null;

  if (prepTypeEl) {
    prepTypeEl.value = meleeStrike.prepType || 'seme';
    const selPrep = MELEE_PREP_PRESETS[prepTypeEl.value] || MELEE_PREP_PRESETS.seme;
    if (prepQBtn) prepQBtn.textContent = `Queue Prep (${selPrep.durationSec.toFixed(1)}s)`;
  }
  if (prepClearBtn) {
    prepClearBtn.classList.toggle('hidden', !prepAlive);
  }

  if (atkModeEl) {
    const canSwing = Boolean(atkWeapon?.swing);
    const canThrust = Boolean(atkWeapon?.thrust);
    [...atkModeEl.options].forEach((opt) => {
      if (opt.value === 'swing') opt.disabled = atkWeapon ? !canSwing : false;
      if (opt.value === 'thrust') opt.disabled = atkWeapon ? !canThrust : false;
    });
    if (atkWeapon) {
      if (meleeStrike.attackMode === 'swing' && !canSwing && canThrust) meleeStrike.attackMode = 'thrust';
      if (meleeStrike.attackMode === 'thrust' && !canThrust && canSwing) meleeStrike.attackMode = 'swing';
    }
    atkModeEl.value = meleeStrike.attackMode || 'thrust';
  }
  if (swingClockEl) {
    swingClockEl.value = meleeStrike.swingClock || '1:30';
    swingClockEl.disabled = (meleeStrike.attackMode || 'thrust') !== 'swing';
  }
  const effAtk = buildEffectiveCombatant(attacker, db);
  const effDef = buildEffectiveCombatant(defender, db);
  const atkCaps = effAtk?._medCaps || null;
  const defCaps = effDef?._medCaps || null;
  if (defModeEl) {
    const defSpec = getSpeciesSpec(defender);
    const defArmed2H = defWeapon?.grip === '2h' && defCaps && !defCaps.canUseTwoHanded;
    const hasParryWpn = Boolean(defSpec.canParryWeapon && (!defCaps || defCaps.canUseOneHanded) && !defArmed2H);
    const hasShield = Boolean(defSpec.canUseShield && defShield && defShield.id !== 'shd_none' && defWeapon?.grip !== '2h' && (!defCaps || defCaps.canUseTwoHanded));
    [...defModeEl.options].forEach((opt) => {
      if (opt.value === 'parry') opt.disabled = !hasParryWpn;
      if (opt.value === 'shield') opt.disabled = !hasShield;
    });
    if (meleeStrike.defenseMode === 'shield' && !hasShield) {
      meleeStrike.defenseMode = hasParryWpn ? 'parry' : 'dodge';
    }
    if (meleeStrike.defenseMode === 'parry' && !hasParryWpn) {
      meleeStrike.defenseMode = 'dodge';
    }
    defModeEl.value = meleeStrike.defenseMode || (hasParryWpn ? 'parry' : 'dodge');
  }
  if (xEl && document.activeElement !== xEl) xEl.value = meleeStrike.xCm ?? 0;
  if (yEl && document.activeElement !== yEl) yEl.value = meleeStrike.yCm ?? 33;
  if (atkD100El && document.activeElement !== atkD100El) atkD100El.value = Number.isFinite(meleeStrike.d100Atk) ? meleeStrike.d100Atk : '';
  if (defD100El && document.activeElement !== defD100El) defD100El.value = Number.isFinite(meleeStrike.d100Def) ? meleeStrike.d100Def : '';
  const telPct = Math.round((meleeStrike.telegraph ?? 0.35) * 100);
  if (telEl && document.activeElement !== telEl) telEl.value = telPct;
  if (telValEl) telValEl.textContent = telPct + '%';

  const atkSkill = effAtk ? (effAtk.meleeSkill ?? effAtk.skill ?? 5) : 5;
  if (feintEl) {
    feintEl.disabled = atkSkill < 3;
    if (atkSkill < 3) meleeStrike.feint = false;
    feintEl.checked = Boolean(meleeStrike.feint);
  }

  const matchupEl = document.getElementById('melee-matchup-note');
  if (matchupEl) {
    const atkBlockReason = atkCaps && !atkCaps.canUseOneHanded && atkWeapon?.era !== 'natural'
      ? ' [Both Arms Lost]'
      : (atkCaps && !atkCaps.canUseTwoHanded && atkWeapon?.grip === '2h' ? ' [1 Arm: Needs 1H Weapon]' : '');
    const atkTag = atkBlockReason || (effAtk?._medCaps && (!effAtk._medCaps.canAct || effAtk._medCaps.isImpaired) ? ' [Impaired]' : '');
    const defTag = effDef?._medCaps && (!effDef._medCaps.canAct || effDef._medCaps.isImpaired) ? ' [Impaired]' : '';
    const atkTxt = (attacker ? attacker.name : 'Attacker') + atkTag + ': ' + (atkWeapon ? atkWeapon.name : 'Unarmed');
    const shTxt = defShield && defShield.id !== 'shd_none' && defWeapon?.grip !== '2h' && (!defCaps || defCaps.canUseTwoHanded) ? ' + ' + defShield.name : '';
    const defTxt = (defender ? defender.name : 'Defender') + defTag + ': ' + (defWeapon ? defWeapon.name : 'Unarmed') + shTxt;
    matchupEl.textContent = atkTxt + '  vs  ' + defTxt;
  }

  const resolvedTerrainFeatures = Array.isArray(terrainFeatures) && terrainFeatures.length > 0
    ? terrainFeatures
    : (db?.map?.terrainFeatures || []);
  const resolvedTerrain = terrain || (resolvedTerrainFeatures.length > 0
    ? {
        atkTerrain: getCombatantTerrainProfile(attacker, resolvedTerrainFeatures),
        defTerrain: getCombatantTerrainProfile(defender, resolvedTerrainFeatures)
      }
    : null);

  const visInfo = visibility || evaluateMeleeVisibility({
    attacker,
    defender,
    distanceM: Number.isFinite(distanceM) ? distanceM : 1.0,
    environment,
    smokeClouds,
    obstacles,
    terrainFeatures: resolvedTerrainFeatures
  });
  const ambEl = document.getElementById('melee-ambient-light');
  if (ambEl && document.activeElement !== ambEl && environment) {
    ambEl.value = environment.ambientLight || 'daylight';
  }
  const atkOpticEl = document.getElementById('melee-atk-optic');
  if (atkOpticEl) {
    populateVisionOpticSelect(atkOpticEl);
    if (document.activeElement !== atkOpticEl && attacker) {
      atkOpticEl.value = attacker.visionOptic || 'none';
    }
  }
  const visInEl = document.getElementById('melee-vis-input');
  if (visInEl && document.activeElement !== visInEl && environment) {
    visInEl.value = Math.round(Number.isFinite(environment.visibilityM) ? environment.visibilityM : 5000);
  }
  const visBadgeEl = document.getElementById('melee-vis-badge');
  if (visBadgeEl) {
    const obsTags = [];
    if (visInfo.inSmoke) obsTags.push('Smoke');
    if (visInfo.inFoliage) obsTags.push('Foliage');
    const smkTag = obsTags.length > 0 ? ' (' + obsTags.join('+') + ')' : '';
    const asym = visInfo.atkOpticShort !== visInfo.defOpticShort || visInfo.contrastPct !== visInfo.defContrastPct;
    visBadgeEl.textContent = asym
      ? `${visInfo.label}${smkTag} • Atk ${visInfo.contrastPct}% [${visInfo.atkOpticShort}] vs Def ${visInfo.defContrastPct}% [${visInfo.defOpticShort}]`
      : `${visInfo.label}${smkTag} • ${visInfo.contrastPct}% [${visInfo.atkOpticShort}]`;
    visBadgeEl.classList.toggle('is-obscured', visInfo.contrastPct < 90 || visInfo.defContrastPct < 90 || visInfo.inSmoke || visInfo.inFoliage);
  }

  const probs = atkWeapon && attacker
    ? computeMeleeProbabilities({
        attacker: effAtk,
        defender: effDef,
        atkWeapon,
        defWeapon,
        defShield,
        attackMode: meleeStrike.attackMode,
        defenseMode: meleeStrike.defenseMode,
        telegraph: meleeStrike.telegraph,
        feint: meleeStrike.feint,
        distanceM,
        defCaps: effDef?._medCaps,
        atkPrep: activeAtkPrep,
        defRecovery: defRecInfo,
        visibility: visInfo,
        motion,
        terrain: resolvedTerrain
      })
    : null;

  if (prepStatusEl) {
    const statusParts = [];
    if (activeAtkPrep && probs?.atkPrep) {
      const ttlTxt = Number.isFinite(clockSec) && Number.isFinite(activeAtkPrep.expiresAtClockSec)
        ? ` • ${Math.max(0, activeAtkPrep.expiresAtClockSec - clockSec).toFixed(1)}s left`
        : '';
      statusParts.push(`Attacker Prep: ${probs.atkPrep.shortLabel}${ttlTxt}`);
    }
    if (probs?.defRecovery) {
      const rKind = probs.defRecovery.kind === 'whiff' ? 'Whiff Overshoot' : probs.defRecovery.kind === 'parried' ? 'Parry Rebound' : 'Strike Recovery';
      statusParts.push(`Defender Exposed (${rKind}, ${defRecInfo.remainingSec.toFixed(2)}s left): -${probs.defRecovery.defensePenPct}% Def, +${probs.defRecovery.reactAddSec.toFixed(2)}s React`);
    }
    if (probs?.terrain) {
      const t = probs.terrain;
      const terParts = [];
      if (t.atkLabel) terParts.push(`Atk ${t.atkLabel}`);
      if (t.defLabel) terParts.push(`Def ${t.defLabel}`);
      const effs = [];
      if (t.atkHitModPct !== 0) effs.push(`${t.atkHitModPct > 0 ? '+' : ''}${t.atkHitModPct}% Hit`);
      if (t.defModPct !== 0) effs.push(`${t.defModPct > 0 ? '+' : ''}${t.defModPct}% Def`);
      if (Math.abs((t.atkPowerMult ?? 1) - 1) > 0.02) effs.push(`${t.atkPowerMult.toFixed(2)}x Pwr`);
      if ((t.defReactAddSec ?? 0) > 0.005) effs.push(`+${t.defReactAddSec.toFixed(2)}s React`);
      statusParts.push(`Footing (${terParts.join(' / ')}${effs.length ? ': ' + effs.join(', ') : ''})`);
    }
    if (probs?.visibility) {
      const v = probs.visibility;
      const obsList = [];
      if (v.inSmoke) obsList.push('Smoke');
      if (v.inFoliage) obsList.push('Foliage');
      const obsNote = obsList.length > 0 ? ', ' + obsList.join('+') : '';
      statusParts.push(`Visibility (Atk ${v.contrastPct}% [${v.atkOpticShort}] / Def ${v.defContrastPct}% [${v.defOpticShort}]${obsNote}): -${v.hitPenPct}% Hit, -${v.defPenPct}% Def, +${v.reactAddSec.toFixed(2)}s React`);
    }
    if (probs?.fatigue) {
      const ft = probs.fatigue;
      const fParts = [];
      if (ft.atkHitModPct !== 0) fParts.push(`${ft.atkHitModPct}% Hit`);
      if (ft.defModPct !== 0) fParts.push(`${ft.defModPct}% Def`);
      if (Math.abs((ft.atkPowerMult ?? 1) - 1) > 0.03) fParts.push(`${ft.atkPowerMult.toFixed(2)}x Pwr`);
      if ((ft.atkRecovMult ?? 1) > 1.05) fParts.push(`${ft.atkRecovMult.toFixed(2)}x Recov`);
      if (fParts.length > 0) {
        statusParts.push(`Stamina (${ft.atkTag} / Def ${ft.defTag}: ${fParts.join(', ')})`);
      }
    }
    if (statusParts.length > 0) {
      prepStatusEl.textContent = statusParts.join('  |  ');
      prepStatusEl.classList.remove('hidden');
      prepStatusEl.classList.toggle('is-recovering', Boolean(probs?.defRecovery || probs?.visibility || (probs?.terrain && (probs.terrain.atkHitModPct < 0 || probs.terrain.defModPct < 0)) || (probs?.fatigue && (probs.fatigue.atkHitModPct < 0 || probs.fatigue.defModPct < 0))));
    } else {
      prepStatusEl.classList.add('hidden');
      prepStatusEl.classList.remove('is-recovering');
      prepStatusEl.textContent = '';
    }
  }

  const reachBadge = document.getElementById('melee-reach-note');
  if (reachBadge && atkWeapon) {
    if (Number.isFinite(distanceM)) {
      if (probs?.reachStatus === 'out_of_reach') {
        reachBadge.textContent = `Out of Reach (${distanceM.toFixed(1)}m > ${atkWeapon.reachMaxM.toFixed(1)}m)`;
        reachBadge.style.color = '#ff807c';
      } else if (probs?.reachStatus === 'too_close') {
        reachBadge.textContent = `Too Close (${distanceM.toFixed(1)}m < ${atkWeapon.reachMinM.toFixed(1)}m)`;
        reachBadge.style.color = '#fde047';
      } else {
        reachBadge.textContent = `In Reach (${distanceM.toFixed(1)}m / ${atkWeapon.reachMaxM.toFixed(1)}m)`;
        reachBadge.style.color = '#3fb950';
      }
    } else {
      reachBadge.textContent = `Reach ${atkWeapon.reachMinM.toFixed(1)}–${atkWeapon.reachMaxM.toFixed(1)} m`;
      reachBadge.style.color = '';
    }
  }

  const prevEl = document.getElementById('melee-preview-note');
  const qBtn = document.getElementById('btn-melee-queue');
  const strikeBtn = document.getElementById('btn-melee-strike');
  const atkBlocked = Boolean(
    atkCaps && (
      !atkCaps.canAct ||
      (atkWeapon?.era !== 'natural' && (!atkCaps.canUseOneHanded || (!atkCaps.canUseTwoHanded && atkWeapon?.grip === '2h')))
    )
  );
  if (strikeBtn) {
    strikeBtn.disabled = atkBlocked || !atkWeapon || !defender;
    if (atkCaps && !atkCaps.canAct) strikeBtn.textContent = 'Attacker Incapacitated';
    else if (atkCaps && atkWeapon?.era !== 'natural' && !atkCaps.canUseOneHanded) strikeBtn.textContent = 'Both Arms Lost — Cannot Strike';
    else if (atkCaps && atkWeapon?.era !== 'natural' && !atkCaps.canUseTwoHanded && atkWeapon?.grip === '2h') strikeBtn.textContent = '1 Arm Lost — Cannot Use 2H Weapon';
    else strikeBtn.textContent = 'Resolve Melee Strike';
  }
  if (qBtn) qBtn.disabled = atkBlocked || !atkWeapon || !defender;
  if (probs) {
    const k = probs.kinematics;
    const defModeLbl = probs.defenseMode === 'shield' ? 'Shield Block' : probs.defenseMode === 'dodge' ? 'Dodge' : probs.defenseMode === 'parry' ? 'Parry' : 'No Def';
    if (prevEl) {
      prevEl.textContent =
        `Hit ${probs.hitChancePct}% (Exact ${probs.exactPct}%) • ${defModeLbl} ${probs.defenseChancePct}% (Clean ${probs.cleanDefPct}%) • Wind-up ${k.windupSec.toFixed(2)}s / Recov ~${(k.baseRecoverySec || 0.45).toFixed(2)}s • React ${probs.reactDelaySec.toFixed(2)}s • ${Math.round(k.kineticEnergyJ)} J`;
      const tips = [];
      if (effAtk?._medCaps && (!effAtk._medCaps.canAct || effAtk._medCaps.drivers.length > 0)) {
        tips.push(`Attacker: ${effAtk._medCaps.deltaSummary}`);
      }
      if (effDef?._medCaps && (!effDef._medCaps.canAct || effDef._medCaps.drivers.length > 0)) {
        tips.push(`Defender: ${effDef._medCaps.deltaSummary}`);
      }
      prevEl.title = tips.join(' | ') || 'Both combatants uninjured';
    }
    if (qBtn) {
      qBtn.textContent = `Queue Strike (${k.windupSec.toFixed(2)}s)`;
    }
  }
  return probs;
}

export async function renderMeleeStrikeResults({
  db = null,
  meleeStrike,
  attacker,
  defender,
  atkWeapon,
  defWeapon,
  defShield,
  targetAspect = 'front',
  showAnatomy = false,
  terminalOverrides = null,
  distanceM = null,
  motion = null,
  lastMeleeOutcome = null,
  clockSec = null,
  environment = null,
  smokeClouds = [],
  obstacles = [],
  terrainFeatures = [],
  terrain = null
}) {
  document.getElementById('burst-results-bar')?.classList.add('hidden');
  document.getElementById('multi-target-panel')?.classList.add('hidden');
  await applySecondaryTargetPlaneView({ inspectView: null, primaryTarget: defender, primaryAspect: targetAspect });

  const probs = syncMeleeControls(meleeStrike, {
    db,
    atkWeapon,
    defWeapon,
    defShield,
    attacker,
    defender,
    distanceM,
    motion,
    clockSec,
    environment,
    smokeClouds,
    obstacles,
    terrainFeatures,
    terrain
  });
  const aimPt = { preset: 'custom', xCm: Number(meleeStrike?.xCm) || 0, yCm: Number(meleeStrike?.yCm) || 33 };
  const swingDir = (meleeStrike?.attackMode || 'thrust') === 'swing'
    ? (SWING_DIRECTIONS[meleeStrike?.swingClock || '1:30'] || SWING_DIRECTIONS['1:30'])
    : null;
  const kinPreview = probs?.kinematics || lastMeleeOutcome?.probs?.kinematics;
  const isCutAtk = Boolean(swingDir && kinPreview?.damageType === 'cut');
  const isBluntAtk = kinPreview?.damageType === 'blunt';
  const cutSpec = isCutAtk
    ? { lenCm: Math.max(1, Number(kinPreview?.modeProfile?.contactLenCm) || 10), isPreview: !lastMeleeOutcome }
    : null;
  const bluntSpec = isBluntAtk
    ? { areaCm2: Math.max(1, Number(kinPreview?.modeProfile?.tipAreaMm2 || 1200) / 100) }
    : null;
  const meleeOverlay = (swingDir || cutSpec || bluntSpec || lastMeleeOutcome?.exchange?.outcome === 'deflected_hit')
    ? {
        swingDir,
        cutSpec,
        bluntSpec,
        redirected: lastMeleeOutcome?.exchange?.outcome === 'deflected_hit'
      }
    : null;

  const hitMarkerCoord = lastMeleeOutcome && lastMeleeOutcome.exchange
    ? {
        xCm: lastMeleeOutcome.exchange.impactXCm - aimPt.xCm,
        yCm: lastMeleeOutcome.exchange.impactYCm - aimPt.yCm
      }
    : null;

  const renderInfo = await renderTargetSVG(
    hitMarkerCoord,
    defender,
    targetAspect,
    aimPt,
    showAnatomy,
    false,
    0,
    null,
    null,
    meleeOverlay,
    { simMode: 'melee' }
  );
  if (!renderInfo) return null;

  clearReadoutFields();
  document.getElementById('res-aim').textContent =
    '(' + fmtSigned(aimPt.xCm) + ', ' + fmtSigned(aimPt.yCm) + ') cm' + (swingDir ? ' • ' + swingDir.label : ' • Thrust');

  const zoneEl = document.getElementById('res-hit-zone');
  const outcomeBanner = document.getElementById('melee-outcome-banner');
  const reachMax = atkWeapon?.reachMaxM || 1.2;
  const inReach = !Number.isFinite(distanceM) || distanceM <= reachMax + 0.05;

  if (!lastMeleeOutcome) {
    if (outcomeBanner) {
      outcomeBanner.classList.add('hidden');
      outcomeBanner.classList.remove('is-defended', 'is-deflect', 'is-hit');
      outcomeBanner.textContent = '';
    }
    if (probs) {
      document.getElementById('res-burst-shot').textContent =
        (probs.kinematics.attackMode === 'swing' ? 'Swing / ' : 'Thrust / ') +
        probs.kinematics.damageType.toUpperCase() +
        ' (' + probs.kinematics.windupSec.toFixed(2) + 's)';
      document.getElementById('res-shooter-roll').textContent =
        'Hit ' + probs.hitChancePct + '% | ' + probs.defenseMode.toUpperCase() + ' ' + probs.defenseChancePct + '%';
      document.getElementById('res-vel').textContent = probs.kinematics.velocityMs.toFixed(1) + ' m/s';
      document.getElementById('res-energy').textContent = Math.round(probs.kinematics.kineticEnergyJ) + ' J';
      document.getElementById('res-dispersion').textContent = '1σ ' + probs.kinematics.dispersionCm.toFixed(1) + ' cm';
    }
    zoneEl.textContent = inReach ? 'Click Strike Now or Queue Strike' : 'Out of Melee Reach';
    zoneEl.style.color = inReach ? '#8b949e' : '#ff807c';
    renderWorkbenchImpairmentCallout([
      { role: 'Attacker', combatant: attacker },
      { role: 'Defender', combatant: defender }
    ]);
    renderTerminalPanel(null, null);
    syncTermApplyBar({ combatant: null });
    return { kind: 'melee', meleeReachMaxM: reachMax, meleeInReach: inReach };
  }

  const { exchange, probs: resProbs } = lastMeleeOutcome;
  const kin = resProbs.kinematics;
  const selInfo = renderInfo.shotInfos[0] || renderInfo;

  // Determine the originally aimed zone so deflections/redirections report Aimed -> Redirected cleanly
  const scale = getCombatantScale(defender);
  const aimZone = targetViewState.svgEl
    ? detectHitZoneFromSvg(targetViewState.svgEl, aimPt.xCm / scale, -aimPt.yCm / scale).zone
    : 'Target';

  // Re-evaluate terminal trauma against defender's actual SVG anatomy at the final landed coordinates!
  const prot = resolveTerminalProtection(defender, terminalOverrides, []);
  const terminal = evaluateMeleeTerminal({
    hitZone: selInfo.hitZone,
    hitLimb: selInfo.hitLimb || null,
    zoneProfile: selInfo.zoneProfile,
    anatomyHits: selInfo.anatomyHits || [],
    target: defender,
    atkWeapon,
    kinematics: kin,
    exchange,
    bodyArmorId: prot.bodyArmorId,
    helmetId: prot.helmetId,
    defShield
  });
  lastMeleeOutcome.terminal = terminal;

  if (selInfo.marker) {
    const dotColor = selInfo.hitZone === 'Miss' || terminal?.stoppedBy
      ? (terminal?.stoppedBy === 'shield' || terminal?.stoppedBy === 'parry' || terminal?.stoppedBy === 'armor' ? '#3fb950' : '#f0ad4e')
      : '#ff4d4d';
    selInfo.marker.core.setAttribute('fill', dotColor);
    if (!selInfo.marker.isSelected) selInfo.marker.halo.setAttribute('fill', dotColor);
    (selInfo.marker.cutVisual?.cutSegEls || []).forEach((el) => el.setAttribute('stroke', dotColor));
    if (selInfo.marker.bluntRing) selInfo.marker.bluntRing.setAttribute('stroke', dotColor);
  }

  const organNames = [...new Set((selInfo.anatomyHits || []).map((h) => h.organ))];
  const organsLabel = organNames.length > 0 ? ' (' + organNames.join(', ') + ')' : '';
  const crossList = selInfo.zonesCrossed || [];
  const crossTag = kin.damageType === 'cut' && crossList.length > 1
    ? ' [' + crossList.map((z) => z.split(' ')[0]).join(' + ') + ']'
    : '';
  const finalZoneLabel = selInfo.hitZone + organsLabel + crossTag;

  let verdictClass = 'is-hit';
  let verdictTitle = 'DIRECT HIT ON ' + finalZoneLabel;
  let verdictDetail = '';
  const atkRollTxt = (exchange.atkAuto ? 'Auto ' : '') + exchange.rollAtk;
  const defRollTxt = exchange.rollDef !== null ? (' | Def ' + (exchange.defAuto ? 'Auto ' : '') + exchange.rollDef + '/' + resProbs.defenseChancePct + '%') : '';
  const defModeUpper = resProbs.defenseMode === 'shield' ? 'SHIELD DEFLECT' : resProbs.defenseMode === 'dodge' ? 'DODGE' : 'PARRY';

  if (exchange.outcome === 'out_of_reach') {
    verdictClass = 'is-defended';
    verdictTitle = 'OUT OF REACH — Strike Fell Short';
    verdictDetail = `Range ${Number.isFinite(distanceM) ? distanceM.toFixed(1) + 'm' : '—'} > ${atkWeapon.reachMaxM.toFixed(1)}m`;
  } else if (exchange.outcome === 'attacker_miss') {
    verdictClass = 'is-defended';
    verdictTitle = 'ATTACK MISSED TARGET (0 Damage)';
    verdictDetail = `Aimed ${aimZone} • Atk d100 ${atkRollTxt} > ${resProbs.hitChancePct}%`;
  } else if (exchange.outcome === 'parried') {
    verdictClass = 'is-defended';
    verdictTitle = 'FULLY PARRIED BY ' + (defWeapon?.name || 'Weapon') + ' (0 Damage)';
    verdictDetail = `Aimed ${aimZone} • Atk d100 ${atkRollTxt}/${resProbs.hitChancePct}% vs Clean Parry d100 ${exchange.rollDef} <= ${resProbs.cleanDefPct}%`;
  } else if (exchange.outcome === 'dodged') {
    verdictClass = 'is-defended';
    verdictTitle = 'CLEANLY DODGED — Attack Whiffed (0 Damage)';
    verdictDetail = `Aimed ${aimZone} • Atk d100 ${atkRollTxt}/${resProbs.hitChancePct}% vs Clean Dodge d100 ${exchange.rollDef} <= ${resProbs.cleanDefPct}%`;
  } else if (exchange.outcome === 'shield_blocked') {
    verdictClass = 'is-defended';
    verdictTitle = 'FULLY BLOCKED BY SHIELD (' + (defShield?.name || 'Shield') + ')';
    verdictDetail = exchange.rollDef !== null && exchange.rollDef <= resProbs.cleanDefPct
      ? `Aimed ${aimZone} • Clean Block d100 ${exchange.rollDef} <= ${resProbs.cleanDefPct}%`
      : `Passive frontal shield coverage intercepted ${aimZone}`;
  } else if (exchange.outcome === 'deflected_hit') {
    const lossPct = Math.round((1 - exchange.energyMultiplier) * 100);
    if (selInfo.hitZone === 'Miss') {
      verdictClass = 'is-defended';
      verdictTitle = `PARTIAL ${defModeUpper} — DEFLECTED CLEAR OF TARGET`;
      verdictDetail = `Aimed ${aimZone} → Slipped off silhouette (Miss) • Def d100 ${exchange.rollDef} <= ${resProbs.defenseChancePct}%`;
    } else if (selInfo.hitZone !== aimZone) {
      verdictClass = 'is-deflect';
      verdictTitle = `PARTIAL ${defModeUpper} — REDIRECTED TO ${finalZoneLabel}`;
      verdictDetail = `Aimed ${aimZone} → Redirected to ${selInfo.hitZone} (-${lossPct}% Energy) • Def d100 ${exchange.rollDef} <= ${resProbs.defenseChancePct}%`;
    } else {
      verdictClass = 'is-deflect';
      verdictTitle = `GLANCING ${defModeUpper} HIT ON ${finalZoneLabel}`;
      verdictDetail = `Reduced to ${Math.round(kin.kineticEnergyJ * exchange.energyMultiplier)} J (-${lossPct}%) • Def d100 ${exchange.rollDef} <= ${resProbs.defenseChancePct}%`;
    }
  } else {
    const defFailTxt = resProbs.defenseChancePct > 0
      ? `${defModeUpper} failed (Def d100 ${exchange.rollDef} > ${resProbs.defenseChancePct}%)`
      : 'Undefended';
    if (selInfo.hitZone === 'Miss') {
      verdictClass = 'is-defended';
      verdictTitle = 'MARGINAL DRIFT — MISSED SILHOUETTE';
      verdictDetail = `Aimed ${aimZone} → Drifted off edge (Atk d100 ${atkRollTxt}/${resProbs.hitChancePct}%)`;
    } else if (selInfo.hitZone !== aimZone) {
      verdictClass = 'is-hit';
      verdictTitle = `MARGINAL HIT — DRIFTED TO ${finalZoneLabel}`;
      verdictDetail = `Aimed ${aimZone} → Landed ${selInfo.hitZone} • ${defFailTxt}`;
    } else {
      verdictClass = 'is-hit';
      verdictTitle = `DIRECT HIT ON ${finalZoneLabel}`;
      verdictDetail = `Atk d100 ${atkRollTxt} <= ${resProbs.hitChancePct}% • ${defFailTxt}`;
    }
  }

  if (outcomeBanner) {
    const recNote = Number.isFinite(exchange.recoverySec)
      ? ` • Recov ${exchange.recoverySec.toFixed(2)}s queued`
      : '';
    const prepNote = resProbs.atkPrep ? ` • Prep: ${resProbs.atkPrep.label}` : '';
    const visNote = resProbs.visibility ? ` • Vis Atk ${resProbs.visibility.contrastPct}% [${resProbs.visibility.atkOpticShort}] / Def ${resProbs.visibility.defContrastPct}% [${resProbs.visibility.defOpticShort}]` : '';
    outcomeBanner.textContent = verdictTitle + ' — ' + verdictDetail + prepNote + visNote + recNote;
    outcomeBanner.classList.remove('hidden', 'is-defended', 'is-deflect', 'is-hit');
    outcomeBanner.classList.add(verdictClass);
  }
  const visCell = document.getElementById('res-vis-contrast');
  if (visCell) {
    visCell.textContent = resProbs.visibility
      ? `Atk ${resProbs.visibility.contrastPct}% [${resProbs.visibility.atkOpticShort}] / Def ${resProbs.visibility.defContrastPct}% [${resProbs.visibility.defOpticShort}] (-${resProbs.visibility.hitPenPct}% Hit / -${resProbs.visibility.defPenPct}% Def)`
      : '100% Contrast (Clear)';
  }

  document.getElementById('res-burst-shot').textContent =
    atkWeapon.name + ' (' + kin.damageType.toUpperCase() + ', ' + kin.windupSec.toFixed(2) + 's)';
  document.getElementById('res-coords').textContent =
    '(' + fmtSigned(exchange.impactXCm - aimPt.xCm) + ', ' + fmtSigned(exchange.impactYCm - aimPt.yCm) + ') cm';
  document.getElementById('res-impact-coords').textContent =
    '(' + fmtSigned(exchange.impactXCm) + ', ' + fmtSigned(exchange.impactYCm) + ') cm';
  document.getElementById('res-dispersion').textContent =
    'Hit ' + resProbs.hitChancePct + '% (Exact ' + resProbs.exactPct + '%)';
  document.getElementById('res-dispersion-detail').textContent =
    'React margin ' + (resProbs.reactMarginSec >= 0 ? '+' : '') + resProbs.reactMarginSec.toFixed(2) + 's';
  document.getElementById('res-shooter-roll').textContent =
    'Atk ' + atkRollTxt + '/' + resProbs.hitChancePct + '%' + defRollTxt;
  document.getElementById('res-vel').textContent = kin.velocityMs.toFixed(1) + ' m/s (' + kin.effectiveMassKg.toFixed(1) + ' kg)';
  document.getElementById('res-energy').textContent =
    Math.round(kin.kineticEnergyJ * exchange.energyMultiplier) + ' J (' + kin.impulseNs.toFixed(1) + ' N·s)';

  zoneEl.textContent = verdictTitle;
  zoneEl.style.color = verdictClass === 'is-defended' ? '#3fb950' : verdictClass === 'is-deflect' ? '#fde047' : '#ff6b6b';
  renderWorkbenchImpairmentCallout([
    { role: 'Attacker', combatant: attacker },
    { role: 'Defender', combatant: defender }
  ]);

  renderTerminalPanel(terminal, selInfo.hitZone, null, null);
  syncTermApplyBar({ terminal, combatant: terminal?.prognosis ? defender : null });
  syncSimpleVerdictBox();

  return {
    kind: 'melee',
    meleeReachMaxM: reachMax,
    meleeInReach: inReach,
    primaryTarget: defender,
    terminal,
    hitZone: selInfo.hitZone
  };
}

export function renderMarksmanshipPanel(db, { shooter, target, geometry, environment, visibility = null, effort = 'deliberate' } = {}) {
  const badge = document.getElementById('sim-hold-badge');
  const applyChk = document.getElementById('sim-apply-hold-chk');
  const queueBtn = document.getElementById('btn-queue-calc-solution');
  const skillBadge = document.getElementById('mk-skill-badge');
  const dialElev = document.getElementById('mk-dial-elev');
  const dialWind = document.getElementById('mk-dial-wind');
  const uncompEl = document.getElementById('mk-val-uncomp');
  const aeroEl = document.getElementById('mk-val-aero');
  const compEl = document.getElementById('mk-val-comp');
  const errEl = document.getElementById('mk-val-err');
  const clearBtn = document.getElementById('btn-mk-clear');

  const spSpec = shooter ? getSpeciesSpec(shooter) : null;
  const weapon = shooter?.weaponId ? (db.weapons || []).find((w) => w.id === shooter.weaponId) : null;
  const canCalc = Boolean(shooter && spSpec?.canShoot && weapon);
  const effShooter = shooter ? buildEffectiveCombatant(shooter, db) : null;
  const caps = shooter ? computeEffectiveCapabilities(shooter, db) : null;
  const mkVal = caps ? caps.effectiveMarksmanship : 5;
  const durSec = canCalc
    ? computeCalcSolutionDurationSec({ shooter: effShooter, weapon, geometry, environment, effort, visibility })
    : 1.5;

  const solState = evaluateFiringSolutionState(shooter, target, geometry, environment);
  const sol = shooter?.firingSolution || null;

  if (badge) {
    badge.textContent = canCalc ? solState.badgeText : 'N/A (No Firearm / Bow)';
    badge.classList.remove('is-fresh', 'is-stale', 'is-off', 'is-none');
    badge.classList.add('is-' + (solState.status === 'point_blank' ? 'off' : solState.status));
  }
  if (applyChk) {
    applyChk.disabled = !canCalc || !sol?.active;
    applyChk.checked = Boolean(sol?.active && sol.applyHold !== false);
  }
  if (queueBtn) {
    queueBtn.disabled = !canCalc;
    queueBtn.textContent = `Calc Hold (${durSec.toFixed(1)}s)`;
  }
  if (clearBtn) {
    clearBtn.disabled = !sol?.active;
  }
  if (skillBadge) {
    skillBadge.textContent = canCalc
      ? `Mk ${mkVal}/10 • Calc ${durSec.toFixed(1)}s`
      : 'Marks N/A';
  }

    if (dialElev && document.activeElement !== dialElev) {
    dialElev.value = sol?.active ? Number(sol.elevMoa || 0).toFixed(2) : '0.0';
  }
  if (dialWind && document.activeElement !== dialWind) {
    dialWind.value = sol?.active ? Number(sol.windMoa || 0).toFixed(2) : '0.0';
  }

  const attSummary = document.getElementById('wb-att-summary');
  const bipodWrap = document.getElementById('wb-bipod-wrap');
  const bipodChk = document.getElementById('wb-bipod-deployed');
  if (attSummary) {
    if (canCalc && weapon) {
      const setup = resolveEffectiveWeaponSetup(weapon, shooter, { rangeM: geometry?.rangeM });
      const boostTxt = setup.freeboreBoostMm > 0 ? `+${setup.freeboreBoostMm}` : '';
      const modsTxt = `Sway ${setup.swayMult.toFixed(2)}× • Climb ${setup.climbMult.toFixed(2)}× • ADS ${setup.tauMult.toFixed(2)}×`;
      const tagsTxt = setup.shortTags.length > 0 ? `[${setup.shortTags.join(', ')}] • ` : '';
      attSummary.textContent = `${tagsTxt}Mass ${setup.effectiveMassKg.toFixed(2)} kg • Sight ${setup.effectiveSightHeightMm} mm • Barrel ${setup.baseBarrelLengthMm}${boostTxt} mm • ${modsTxt}`;
      if (bipodWrap && bipodChk) {
        bipodWrap.classList.toggle('hidden', !setup.isBipodEquipped);
        bipodChk.checked = Boolean(setup.isBipodDeployed);
      }
    } else {
      attSummary.textContent = 'No firearm equipped';
      bipodWrap?.classList.add('hidden');
    }
  }

  const bd = sol?.active ? sol.breakdown : null;
  if (uncompEl && aeroEl && compEl && errEl) {
    if (!sol?.active) {
      uncompEl.textContent = '—';
      aeroEl.textContent = '—';
      compEl.textContent = '—';
      errEl.textContent = 'Run Calc Hold to compute dope';
    } else if (sol.effort === 'manual' || !bd) {
      uncompEl.textContent = 'Manual Dial Override';
      aeroEl.textContent = `Dial ${sol.elevMoa.toFixed(1)}↑ / ${sol.windMoa.toFixed(1)}→ MOA`;
      compEl.textContent = 'GM Manual Hold';
      errEl.textContent = 'No perceived error breakdown';
    } else {
      const sign = (v) => (v >= 0 ? '+' : '') + v.toFixed(1);
      uncompEl.textContent = `${sign(bd.uncompDropCm)} cm V / ${sign(bd.uncompWindCm)} cm H`;
      aeroEl.textContent = `Spin ${sign(bd.spinDriftCm)} cm • Cor H:${sign(bd.coriolisHorizCm)} V:${sign(bd.coriolisVertCm)} cm`;
      compEl.textContent = `Density ${bd.densityCompPct}% • Slope ${bd.slopeCompPct}% • Spin/Cor ${bd.aeroCompPct}%`;
      const re = bd.rangeErrPct >= 0 ? `+${bd.rangeErrPct}%` : `${bd.rangeErrPct}%`;
      const we = bd.windErrMs >= 0 ? `+${bd.windErrMs.toFixed(2)}` : `${bd.windErrMs.toFixed(2)}`;
      errEl.textContent = `Est ${sol.estRangeM.toFixed(1)}m (${re}) • Wind ${we}m/s • Res ${sol.residualErrCm.toFixed(1)}cm`;
    }
  }
}

/**
 * Render the Combatant Inventory & Equipment Weight modal.
 */
export function renderInventoryModal(db, combatantId, callbacks) {
  const char = db.combatants.find((c) => c.id === combatantId);
  if (!char) return;

  const summary = computeCombatantInventorySummary(char, db);
  const caps = computeEffectiveCapabilities(char, summary.totalCarriedKg);
  const enc = caps.encumbrance;
  const bodyMass = Number.isFinite(char.massKg) && char.massKg > 0 ? char.massKg : 78;
  const bwPct = Math.round((summary.totalCarriedKg / bodyMass) * 1000) / 10;

  const titleEl = document.getElementById('inv-modal-title');
  const bwBadge = document.getElementById('inv-modal-bw-badge');
  const eqTotalEl = document.getElementById('inv-equipped-total');
  const carTotalEl = document.getElementById('inv-carried-total');
  const grandTotalEl = document.getElementById('inv-grand-total');
  if (titleEl) titleEl.textContent = 'Inventory & Load — ' + char.name;
  if (bwBadge) {
    const mvPct = Math.round((caps.speedByDomain?.movement ?? 1) * 100);
    const shPct = Math.round((caps.speedByDomain?.shooting ?? 1) * 100);
    const mlPct = Math.round((caps.speedByDomain?.melee ?? 1) * 100);
    bwBadge.className = 'badge inv-load-badge ' + (enc?.badgeClass || '');
    bwBadge.textContent = `${bodyMass.toFixed(0)}kg BW (${bwPct.toFixed(1)}%) • ${enc.band} (${enc.loadRatio.toFixed(2)}× BL) • Move ${mvPct}% • Shoot ${shPct}% • Melee ${mlPct}%`;
  }
  if (eqTotalEl) eqTotalEl.textContent = summary.equippedMassKg.toFixed(2) + ' kg';
  if (carTotalEl) carTotalEl.textContent = summary.carriedMassKg.toFixed(2) + ' kg';
  if (grandTotalEl) grandTotalEl.textContent = summary.totalCarriedKg.toFixed(2) + ' kg';

  const eqListEl = document.getElementById('inv-equipped-list');
  const eqTpl = document.getElementById('tpl-inv-equipped-row');
  if (eqListEl && eqTpl) {
    eqListEl.replaceChildren();
    summary.equippedSlots.forEach((eq) => {
      const frag = eqTpl.content.cloneNode(true);
      frag.querySelector('.inv-eq-slot').textContent = eq.slot;
      const sel = frag.querySelector('.inv-eq-select');
      if (sel) {
        if (eq.field === 'weaponId') {
          sel.add(new Option('None (No Firearm)', ''));
          (db.weapons || []).forEach((w) => {
            const m = Number.isFinite(w.massKg) ? w.massKg : 0;
            sel.add(new Option(`${w.name} (${m.toFixed(1)} kg)`, w.id));
          });
        } else if (eq.field === 'meleeWeaponId') {
          (db.meleeWeapons || []).forEach((mw) => {
            const isNat = mw.category === 'natural' || mw.era === 'natural' || mw.id === 'mwpn_unarmed';
            const m = !isNat && Number.isFinite(mw.massKg) ? mw.massKg : 0;
            sel.add(new Option(m > 0 ? `${mw.name} (${m.toFixed(1)} kg)` : mw.name, mw.id));
          });
        } else if (eq.field === 'shieldId') {
          (db.shields || []).forEach((sh) => {
            const m = Number.isFinite(sh.massKg) ? sh.massKg : 0;
            sel.add(new Option(m > 0 ? `${sh.name} (${m.toFixed(1)} kg)` : sh.name, sh.id));
          });
        } else if (eq.field === 'bodyArmor') {
          Object.entries(BODY_ARMOR_PRESETS).forEach(([k, a]) => {
            const m = Number.isFinite(a.massKg) ? a.massKg : 0;
            sel.add(new Option(m > 0 ? `${a.label} (${m.toFixed(1)} kg)` : a.label, k));
          });
        } else if (eq.field === 'helmet') {
          Object.entries(HELMET_PRESETS).forEach(([k, h]) => {
            const m = Number.isFinite(h.massKg) ? h.massKg : 0;
            sel.add(new Option(m > 0 ? `${h.label} (${m.toFixed(1)} kg)` : h.label, k));
          });
        } else if (eq.field === 'visionOptic') {
          Object.values(VISION_OPTIC_PRESETS).forEach((o) => {
            const m = Number.isFinite(o.massKg) ? o.massKg : 0;
            sel.add(new Option(m > 0 ? `${o.label} (${m.toFixed(2)} kg)` : o.label, o.key));
          });
        } else if (['weaponOptic', 'stockMod', 'gripMod', 'underbarrel', 'muzzleDevice'].includes(eq.field)) {
          const catMap = {
            weaponOptic: WEAPON_OPTIC_PRESETS,
            stockMod: STOCK_PRESETS,
            gripMod: GRIP_PRESETS,
            underbarrel: UNDERBARREL_PRESETS,
            muzzleDevice: MUZZLE_DEVICE_PRESETS
          }[eq.field];
          Object.values(catMap).forEach((item) => {
            const m = Number.isFinite(item.massKg) ? item.massKg : 0;
            const signM = m > 0 ? `+${m.toFixed(2)}` : `${m.toFixed(2)}`;
            sel.add(new Option(Math.abs(m) > 0.001 ? `${item.label} (${signM} kg)` : item.label, item.key));
          });
        }
        sel.value = eq.itemId ?? '';
        sel.addEventListener('change', () => {
          callbacks?.onChangeEquipped?.(char.id, eq.field, sel.value);
        });
      }
      frag.querySelector('.inv-eq-mass').textContent = eq.massKg.toFixed(2) + ' kg';
      eqListEl.appendChild(frag);
    });
  }

  const carListEl = document.getElementById('inv-carried-list');
  const carTpl = document.getElementById('tpl-inv-carried-row');
  if (carListEl && carTpl) {
    carListEl.replaceChildren();
    if (summary.carriedItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted-text';
      empty.style.fontSize = '0.78rem';
      empty.textContent = 'No carried items added yet. Use the form above to add magazines, packs, tools, or rations.';
      carListEl.appendChild(empty);
    } else {
      summary.carriedItems.forEach((item) => {
        const frag = carTpl.content.cloneNode(true);
        const nameIn = frag.querySelector('.inv-row-name');
        const qtyIn = frag.querySelector('.inv-row-qty');
        const wtIn = frag.querySelector('.inv-row-weight');
        const subEl = frag.querySelector('.inv-row-subtotal');
        const rmBtn = frag.querySelector('.inv-row-remove');

        nameIn.value = item.name;
        qtyIn.value = item.qty;
        wtIn.value = item.unitWeightKg.toFixed(2);
        subEl.textContent = item.totalWeightKg.toFixed(2) + ' kg';

        const commitEdit = () => {
          const nextName = nameIn.value.trim();
          const nextQty = parseFloat(qtyIn.value);
          const nextWt = parseFloat(wtIn.value);
          callbacks?.onUpdateItem?.(char.id, item.id, {
            name: nextName || item.name,
            qty: Number.isFinite(nextQty) && nextQty > 0 ? nextQty : item.qty,
            weightKg: Number.isFinite(nextWt) && nextWt >= 0 ? nextWt : item.unitWeightKg
          });
        };

        nameIn.addEventListener('change', commitEdit);
        qtyIn.addEventListener('change', commitEdit);
        wtIn.addEventListener('change', commitEdit);
        rmBtn.addEventListener('click', () => callbacks?.onRemoveItem?.(char.id, item.id));
        carListEl.appendChild(frag);
      });
    }
  }
}

let detectionSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, labelProp = 'label') {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec[labelProp] || spec.label || k, k));
  });
}

function ensureDetectionSelectsPopulated() {
  if (detectionSelectsPopulated) return;
  if (!document.getElementById('det-obs-species')) return;
  fillSelectFromMap('det-obs-species', DET_OBSERVER_SPECIES_PRESETS);
  fillSelectFromMap('det-obs-alert', DET_ALERT_PRESETS);
  fillSelectFromMap('det-obs-arc', DET_ARC_PRESETS);
  fillSelectFromMap('det-vision-optic', VISION_OPTIC_PRESETS);
  fillSelectFromMap('det-obs-ear', DET_EAR_PRESETS);
  fillSelectFromMap('det-target-profile', DET_TARGET_PROFILE_PRESETS);
  fillSelectFromMap('det-pace', DET_PACE_PRESETS);
  fillSelectFromMap('det-camo', DET_CAMO_PRESETS);
  fillSelectFromMap('det-thermal-state', DET_THERMAL_STATE_PRESETS);
  fillSelectFromMap('det-concealment', DET_CONCEALMENT_PRESETS);
  fillSelectFromMap('det-ambient-light', AMBIENT_LIGHT_PRESETS);
  fillSelectFromMap('det-noise-source', DET_NOISE_SOURCE_PRESETS);
  fillSelectFromMap('det-surface', DET_SURFACE_PRESETS);
  fillSelectFromMap('det-noise-floor', DET_NOISE_FLOOR_PRESETS);
  fillSelectFromMap('det-wind-rel', DET_WIND_REL_PRESETS);
  detectionSelectsPopulated = true;
}

export function readDetectionModalInputs(prevState = null) {
  const base = normalizeDetectionState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const rawD100 = parseFloat(document.getElementById('det-d100-input')?.value);
  return normalizeDetectionState({
    rangeM: valNum('det-range', base.rangeM),
    obsWindowSec: valNum('det-window', base.obsWindowSec),
    perceptionSkill: valNum('det-perc-skill', base.perceptionSkill),
    observerSpecies: valStr('det-obs-species', base.observerSpecies),
    observerAlert: valStr('det-obs-alert', base.observerAlert),
    observerArc: valStr('det-obs-arc', base.observerArc),
    visionOptic: valStr('det-vision-optic', base.visionOptic),
    dayMagnification: valNum('det-day-zoom', base.dayMagnification),
    observerEar: valStr('det-obs-ear', base.observerEar),
    ambientLight: valStr('det-ambient-light', base.ambientLight),
    visibilityM: valNum('det-visibility', base.visibilityM),
    windRel: valStr('det-wind-rel', base.windRel),
    tempC: valNum('det-temp', base.tempC),
    humidityPct: valNum('det-humidity', base.humidityPct),
    targetProfile: valStr('det-target-profile', base.targetProfile),
    customAreaM2: valNum('det-custom-area', base.customAreaM2),
    stealthSkill: valNum('det-stealth-skill', base.stealthSkill),
    pace: valStr('det-pace', base.pace),
    camo: valStr('det-camo', base.camo),
    thermalState: valStr('det-thermal-state', base.thermalState),
    concealment: valStr('det-concealment', base.concealment),
    muzzleFlashSpike: Boolean(document.getElementById('det-flash-spike')?.checked),
    heavyGearRattle: Boolean(document.getElementById('det-heavy-gear')?.checked),
    noiseSource: valStr('det-noise-source', base.noiseSource),
    customNoiseDb: valNum('det-custom-noise', base.customNoiseDb),
    surface: valStr('det-surface', base.surface),
    noiseFloorPreset: valStr('det-noise-floor', base.noiseFloorPreset),
    customFloorDb: valNum('det-custom-floor', base.customFloorDb),
    d100Roll: Number.isFinite(rawD100) ? rawD100 : null
  });
}

export function renderDetectionModal(detState) {
  const modal = document.getElementById('detection-modal');
  if (!modal) return null;
  ensureDetectionSelectsPopulated();
  const s = normalizeDetectionState(detState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('det-range', s.rangeM);
  setField('det-window', s.obsWindowSec);
  setField('det-perc-skill', s.perceptionSkill);
  setField('det-obs-species', s.observerSpecies);
  setField('det-obs-alert', s.observerAlert);
  setField('det-obs-arc', s.observerArc);
  setField('det-vision-optic', s.visionOptic);
  setField('det-day-zoom', s.dayMagnification);
  setField('det-obs-ear', s.observerEar);
  setField('det-target-profile', s.targetProfile);
  setField('det-custom-area', s.customAreaM2);
  setField('det-stealth-skill', s.stealthSkill);
  setField('det-pace', s.pace);
  setField('det-camo', s.camo);
  setField('det-thermal-state', s.thermalState);
  setField('det-concealment', s.concealment);
  setField('det-ambient-light', s.ambientLight);
  setField('det-visibility', s.visibilityM);
  setField('det-flash-spike', s.muzzleFlashSpike);
  setField('det-noise-source', s.noiseSource);
  setField('det-custom-noise', s.customNoiseDb);
  setField('det-surface', s.surface);
  setField('det-noise-floor', s.noiseFloorPreset);
  setField('det-custom-floor', s.customFloorDb);
  setField('det-wind-rel', s.windRel);
  setField('det-temp', s.tempC);
  setField('det-humidity', s.humidityPct);
  setField('det-heavy-gear', s.heavyGearRattle);
  setField('det-d100-input', s.d100Roll ?? '');

  document.getElementById('det-custom-area-row')?.classList.toggle('hidden', s.targetProfile !== 'custom');
  document.getElementById('det-custom-noise-row')?.classList.toggle('hidden', s.noiseSource !== 'custom');
  document.getElementById('det-surface-row')?.classList.toggle('hidden', s.noiseSource !== 'footsteps');
  document.getElementById('det-custom-floor-row')?.classList.toggle('hidden', s.noiseFloorPreset !== 'custom');

  const out = evaluateDetectionScenario(s);
  const vis = out.visual;
  const aud = out.acoustic;

  const visPctEl = document.getElementById('det-out-vis-pct');
  if (visPctEl) {
    visPctEl.textContent = vis.spotPct + '% Spot (' + s.obsWindowSec + 's)';
    visPctEl.style.color = vis.spotPct >= 60 ? '#ff6b6b' : vis.spotPct >= 25 ? '#fde047' : '#3fb950';
  }
  const visMetaEl = document.getElementById('det-out-vis-meta');
  if (visMetaEl) {
    const tStr = Number.isFinite(vis.meanTimeSec) ? vis.meanTimeSec.toFixed(1) + 's' : 'Never';
    visMetaEl.textContent = 'Avg Time: ' + tStr + ' • Per-Sec: ' + vis.perSecPct + '% • Max: ~' + vis.maxRangeM + ' m';
  }
  const visDetEl = document.getElementById('det-out-vis-detail');
  if (visDetEl) {
    visDetEl.textContent = vis.reason
      ? vis.dominantChannel + ' — ' + vis.reason
      : vis.dominantChannel + ' • Contrast ' + vis.effContrastPct + '% • Size ' + vis.angularMrad + ' mrad';
  }

  const audPctEl = document.getElementById('det-out-aud-pct');
  if (audPctEl) {
    audPctEl.textContent = aud.hearPct + '% Hear';
    audPctEl.style.color = aud.hearPct >= 60 ? '#ff6b6b' : aud.hearPct >= 25 ? '#fde047' : '#3fb950';
  }
  const audMetaEl = document.getElementById('det-out-aud-meta');
  if (audMetaEl) {
    const snrStr = (aud.snrDb >= 0 ? '+' : '') + aud.snrDb + ' dB SNR';
    audMetaEl.textContent = aud.sourceDb1m <= 0
      ? 'Silent • Floor ' + aud.floorDb + ' dB'
      : 'Rx ' + aud.receivedDb + ' dB (' + snrStr + ') • Max: ~' + aud.maxRangeM + ' m';
  }
  const audDetEl = document.getElementById('det-out-aud-detail');
  if (audDetEl) {
    if (aud.sourceDb1m <= 0) {
      audDetEl.textContent = 'No discrete sound emission above background.';
    } else {
      const brgStr = aud.bearingErrDeg ? ' • Bearing ±' + aud.bearingErrDeg + '°' : ' • Too faint to localize';
      const machStr = aud.machAmbiguity ? ' • Mach Crack Ambiguity!' : '';
      audDetEl.textContent = aud.dominantSource + ' (' + aud.sourceDb1m + ' dB @ 1m)' + brgStr + machStr;
    }
  }

  const combPctEl = document.getElementById('det-out-comb-pct');
  if (combPctEl) {
    combPctEl.textContent = out.combinedPct + '% Any Cue';
    combPctEl.style.color = out.combinedPct >= 65 ? '#ff6b6b' : out.combinedPct >= 25 ? '#fde047' : '#3fb950';
  }
  const combTitleEl = document.getElementById('det-out-comb-title');
  if (combTitleEl) combTitleEl.textContent = out.verdictTitle;

  const badgeEl = document.getElementById('det-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdictTitle;
    badgeEl.style.color = out.verdictKind === 'detected' || out.verdictKind === 'spotted'
      ? '#ff6b6b'
      : out.verdictKind === 'heard' || out.verdictKind === 'marginal'
        ? '#fde047'
        : '#3fb950';
  }

  const rollOutEl = document.getElementById('det-out-roll-result');
  if (rollOutEl) {
    if (out.rollEvaluation) {
      rollOutEl.textContent = 'd100=' + out.rollEvaluation.roll + ' → ' + out.rollEvaluation.outcome;
      rollOutEl.style.color = out.rollEvaluation.hitVis ? '#ff6b6b' : out.rollEvaluation.hitAud ? '#fde047' : '#3fb950';
    } else {
      rollOutEl.textContent = 'Spot <= ' + vis.spotPct + '% | Hear <= ' + aud.hearPct + '% | Any <= ' + out.combinedPct + '%';
      rollOutEl.style.color = '';
    }
  }
  return out;
}

let lockSelectsPopulated = false;

function ensureLockSelectsPopulated() {
  if (lockSelectsPopulated) return;
  if (!document.getElementById('lock-preset')) return;
  fillSelectFromMap('lock-preset', LOCK_PRESET_PROFILES);
  fillSelectFromMap('lock-mechanism', LOCK_MECHANISM_PRESETS);
  fillSelectFromMap('lock-security-pins', LOCK_SECURITY_PRESETS);
  fillSelectFromMap('lock-tolerance', LOCK_TOLERANCE_PRESETS);
  fillSelectFromMap('lock-keyway', LOCK_KEYWAY_PRESETS);
  fillSelectFromMap('lock-bitting', LOCK_BITTING_PRESETS);
  fillSelectFromMap('lock-condition', LOCK_CONDITION_PRESETS);
  fillSelectFromMap('lock-shielding', LOCK_SHIELD_PRESETS);
  fillSelectFromMap('lock-method', LOCK_METHOD_PRESETS);
  fillSelectFromMap('lock-tool', LOCK_TOOL_PRESETS);
  fillSelectFromMap('lock-tempo', LOCK_TEMPO_PRESETS);
  fillSelectFromMap('lock-access', LOCK_ACCESS_PRESETS);
  fillSelectFromMap('lock-stress', LOCK_STRESS_PRESETS);
  lockSelectsPopulated = true;
}

export function readLockpickingModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeLockpickingState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const rawRoll = parseFloat(document.getElementById('lock-d100-input')?.value);
  const chosenPreset = valStr('lock-preset', base.lockPreset);

  if (presetChanged && chosenPreset !== 'custom' && LOCK_PRESET_PROFILES[chosenPreset]) {
    const p = LOCK_PRESET_PROFILES[chosenPreset];
    return normalizeLockpickingState(Object.assign({}, base, {
      lockPreset: p.key,
      mechanism: p.mechanism,
      pinCount: p.pinCount,
      securityPins: p.securityPins,
      tolerance: p.tolerance,
      keyway: p.keyway,
      bitting: p.bitting,
      condition: p.condition,
      shielding: p.shielding,
      progressPct: 0,
      attempts: 0,
      elapsedTotalSec: 0,
      falseSetActive: false,
      jammed: false,
      opened: false,
      lastRollOutcome: null
    }));
  }

  const next = normalizeLockpickingState(Object.assign({}, base, {
    lockPreset: chosenPreset,
    mechanism: valStr('lock-mechanism', base.mechanism),
    pinCount: valNum('lock-pin-count', base.pinCount),
    securityPins: valStr('lock-security-pins', base.securityPins),
    tolerance: valStr('lock-tolerance', base.tolerance),
    keyway: valStr('lock-keyway', base.keyway),
    bitting: valStr('lock-bitting', base.bitting),
    condition: valStr('lock-condition', base.condition),
    shielding: valStr('lock-shielding', base.shielding),
    method: valStr('lock-method', base.method),
    toolQuality: valStr('lock-tool', base.toolQuality),
    operatorSkill: valNum('lock-skill', base.operatorSkill),
    tempo: valStr('lock-tempo', base.tempo),
    access: valStr('lock-access', base.access),
    stress: valStr('lock-stress', base.stress),
    attemptWindowSec: valNum('lock-window', base.attemptWindowSec),
    d100Roll: Number.isFinite(rawRoll) ? rawRoll : null
  }));

  if (next.lockPreset !== 'custom' && LOCK_PRESET_PROFILES[next.lockPreset]) {
    const p = LOCK_PRESET_PROFILES[next.lockPreset];
    if (
      next.mechanism !== p.mechanism ||
      next.pinCount !== p.pinCount ||
      next.securityPins !== p.securityPins ||
      next.tolerance !== p.tolerance ||
      next.keyway !== p.keyway ||
      next.bitting !== p.bitting ||
      next.condition !== p.condition ||
      next.shielding !== p.shielding
    ) {
      next.lockPreset = 'custom';
    }
  }
  return next;
}

export function renderLockpickingModal(lockState) {
  const modal = document.getElementById('lockpicking-modal');
  if (!modal) return null;
  ensureLockSelectsPopulated();
  const s = normalizeLockpickingState(lockState);
  const mechSpec = LOCK_MECHANISM_PRESETS[s.mechanism] || LOCK_MECHANISM_PRESETS.pin_tumbler;

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('lock-preset', s.lockPreset);
  setField('lock-mechanism', s.mechanism);
  const pinInput = document.getElementById('lock-pin-count');
  if (pinInput) pinInput.max = String(mechSpec.maxPins || 8);
  setField('lock-pin-count', s.pinCount);
  const pinLbl = document.getElementById('lock-pin-count-lbl');
  if (pinLbl) {
    pinLbl.textContent = mechSpec.key === 'safe_dial'
      ? 'Wheel Pack Count (Wheels)'
      : mechSpec.key === 'disc_detainer'
        ? 'Rotating Discs'
        : mechSpec.key === 'lever_tumbler'
          ? 'Brass Levers'
          : mechSpec.key === 'warded'
            ? 'Wards / Bridges'
            : 'Pins / Stacks';
  }
  setField('lock-security-pins', s.securityPins);
  setField('lock-tolerance', s.tolerance);
  setField('lock-keyway', s.keyway);
  setField('lock-bitting', s.bitting);
  setField('lock-condition', s.condition);
  setField('lock-shielding', s.shielding);
  setField('lock-method', s.method);
  setField('lock-tool', s.toolQuality);
  setField('lock-window', s.attemptWindowSec);
  setField('lock-skill', s.operatorSkill);
  setField('lock-tempo', s.tempo);
  setField('lock-access', s.access);
  setField('lock-stress', s.stress);
  setField('lock-d100-input', s.d100Roll ?? '');

  const out = evaluateLockpickingScenario(s);

  const progLbl = document.getElementById('lock-prog-label');
  if (progLbl) {
    progLbl.textContent =
      `Progress: ${s.progressPct}% • Attempt #${s.attempts} • Total Elapsed ${s.elapsedTotalSec.toFixed(1)}s`;
  }
  const progFlags = document.getElementById('lock-prog-flags');
  if (progFlags) {
    const fl = [];
    if (s.opened) fl.push('OPENED');
    if (s.jammed) fl.push('JAMMED (Broken Tip)');
    if (s.falseSetActive) fl.push('False Set Active (+Bonus)');
    if (fl.length === 0) fl.push(s.progressPct > 0 ? 'Pins Partially Set' : 'Fresh Lock');
    progFlags.textContent = fl.join(' • ');
    progFlags.style.color = s.opened ? '#3fb950' : s.jammed ? '#ff6b6b' : s.falseSetActive ? '#fde047' : '';
  }
  const progFill = document.getElementById('lock-prog-fill');
  if (progFill) {
    progFill.style.width = s.progressPct + '%';
    progFill.style.backgroundColor = s.opened ? '#3fb950' : s.jammed ? '#d9534f' : '#d99b38';
  }
  document.getElementById('btn-lock-clear-jam')?.classList.toggle('hidden', !s.jammed);

  const openEl = document.getElementById('lock-out-open-pct');
  if (openEl) {
    openEl.textContent = out.compatible
      ? `${out.openPct}% Open (${s.attemptWindowSec}s)`
      : '0% (Blocked)';
    openEl.style.color = !out.compatible ? '#ff6b6b' : out.openPct >= 65 ? '#3fb950' : out.openPct >= 30 ? '#fde047' : '#ff807c';
  }
  const timeEl = document.getElementById('lock-out-time');
  if (timeEl) {
    timeEl.textContent = out.compatible
      ? `Expected: ${out.expectedTimeSec}s • 90% Conf: ${out.p90TimeSec}s`
      : 'Incompatible or Jammed';
  }
  const sumEl = document.getElementById('lock-out-summary');
  if (sumEl) sumEl.textContent = out.summaryNote || out.incompatReason || '—';

  const noiseEl = document.getElementById('lock-out-noise-db');
  if (noiseEl) {
    noiseEl.textContent = `${out.noiseDb1m} dB @ 1 m`;
    noiseEl.style.color = out.noiseDb1m >= 75 ? '#ff6b6b' : out.noiseDb1m >= 50 ? '#fde047' : '#3fb950';
  }
  const risksEl = document.getElementById('lock-out-risks');
  if (risksEl) {
    risksEl.textContent = out.compatible
      ? `Snap/Jam: ${out.snapPct}% • Slip/Overset: ${out.slipPct}%`
      : '—';
  }
  const hintEl = document.getElementById('lock-out-noise-hint');
  if (hintEl) hintEl.textContent = out.audibleHint || '—';

  const bandsEl = document.getElementById('lock-out-bands');
  if (bandsEl) {
    if (!out.compatible) {
      bandsEl.textContent = 'Cannot Pick';
    } else {
      const fEnd = out.openPct + out.falseSetPct;
      const sEnd = fEnd + out.slipPct;
      bandsEl.textContent =
        `1–${out.openPct} Open | ${out.openPct + 1}–${fEnd} Prog` +
        (out.slipPct > 0 ? ` | –${sEnd} Slip` : '') +
        (out.snapPct > 0 ? ` | >${sEnd} Snap` : '');
    }
  }

  const rollBtn = document.getElementById('btn-lock-roll');
  if (rollBtn) rollBtn.disabled = !out.compatible || s.opened;

  const compatEl = document.getElementById('lock-compat-note');
  if (compatEl) {
    compatEl.textContent = out.incompatReason || out.summaryNote || '';
    compatEl.style.color = !out.compatible ? '#ff807c' : '';
  }

  const badgeEl = document.getElementById('lock-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = s.opened ? 'Lock Opened!' : out.verdictTitle;
    badgeEl.style.color = s.opened || out.verdictKind === 'high'
      ? '#3fb950'
      : out.verdictKind === 'marginal'
        ? '#fde047'
        : '#ff6b6b';
  }

  const rollResEl = document.getElementById('lock-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      const lr = s.lastRollOutcome;
      rollResEl.textContent = `d100=${lr.roll} (${lr.timeSpentSec}s) → ${lr.label} ${lr.detail}`;
      rollResEl.style.color = lr.kind === 'opened' ? '#3fb950' : lr.kind === 'progress' ? '#fde047' : '#ff6b6b';
    } else {
      rollResEl.textContent = 'Click Roll Attempt (or enter d100) to resolve attempt & track progress.';
      rollResEl.style.color = '';
    }
  }
  return out;
}
