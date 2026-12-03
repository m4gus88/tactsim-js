import { getSpeciesSpec, getCombatantScale } from '../species.js';
import { evaluateMeleeVisibility } from '../visibility.js';
import { buildEffectiveCombatant } from '../medical.js';
import { getCombatantTerrainProfile } from '../movement.js';
import {
  SWING_DIRECTIONS,
  MELEE_PREP_PRESETS,
  computeMeleeProbabilities,
  evaluateMeleeTerminal
} from '../melee.js';
import { populateVisionOpticSelect } from './tracker.js';
import { targetViewState, fmtSigned, detectHitZoneFromSvg, renderTargetSVG } from './target-svg.js';
import {
  syncTermApplyBar,
  syncSimpleVerdictBox,
  renderTerminalPanel,
  clearReadoutFields,
  renderWorkbenchImpairmentCallout,
  resolveTerminalProtection,
  applySecondaryTargetPlaneView
} from './terminal-panel.js';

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

