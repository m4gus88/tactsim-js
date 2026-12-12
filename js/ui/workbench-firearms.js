import { computeCalcSolutionDurationSec, evaluateFiringSolutionState } from '../marksmanship.js';
import { resolveEffectiveWeaponSetup } from '../attachments.js';
import { getSpeciesSpec } from '../species.js';
import { computeEffectiveCapabilities, buildEffectiveCombatant } from '../medical.js';
import { evaluateBurnTerminal } from '../burns.js';
import { SWING_DIRECTIONS, evaluateMeleeTerminal } from '../melee.js';
import { fmtSigned, syncAimControls, renderTargetSVG } from './target-svg.js';
import {
  syncTermApplyBar,
  syncSimpleVerdictBox,
  renderTerminalPanel,
  clearReadoutFields,
  renderWorkbenchImpairmentCallout,
  resolveTerminalProtection,
  renderBurstSummaryBar,
  propagateMapShots,
  renderMultiTargetPanel,
  applySecondaryTargetPlaneView,
  renderInternalLaunchStats,
  fmtSignedMoa
} from './terminal-panel.js';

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
      energyShot: shotRes.energyShot || null,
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
  const suppTag = burstData?.suppressionOutcome
    ? ` • ${burstData.suppressionOutcome.tierLabel} (${burstData.suppressionOutcome.suppressionPct}%)`
    : '';
  zoneEl.textContent = selInfo.hitZone + organsLabel + suppTag;
  zoneEl.style.color = selInfo.hitZone === 'Miss' ? (burstData?.suppressionOutcome ? '#fdba74' : '#8b949e') : '#ff6b6b';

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
    const rollTag = (s.isAutoRoll ? 'Auto ' : '') + s.d100Roll + (burstData?.luckSpent ? ' [★ Luck]' : '');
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

  if (result.energyShot) {
    const es = result.energyShot;
    document.getElementById('res-tof').textContent = es.mode === 'plasma' ? `${es.flightTimeSec.toFixed(3)} s` : 'Speed of Light (0 ms)';
    document.getElementById('res-vel').textContent = `${es.modeLabel.split(' ')[0]} (${es.transmissionPct}% Trans)`;
    document.getElementById('res-energy').textContent = es.mode === 'emp'
      ? `${es.empYieldKj.toFixed(2)} kJ EMP`
      : `${es.heatFluxKwM2.toFixed(0)} kW/m² × ${es.pulseSec.toFixed(2)}s`;
    document.getElementById('res-drop').textContent = fmtSigned(result.verticalDropCm) + ' cm';
    document.getElementById('res-wind').textContent = '0.0 cm';
    document.getElementById('res-coriolis').textContent = '0.0 / 0.0 cm';
    document.getElementById('res-spin').textContent = '0.0 cm';
    document.getElementById('res-mach').textContent = es.mode === 'emp' ? 'EM Wave' : (es.mode === 'plasma' ? 'Plasmoid' : 'Coherent IR');
    document.getElementById('res-angle').textContent = result.angleOfFallDeg.toFixed(2) + '°';
  } else {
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
  }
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
