import { CHOKE_PRESETS } from '../ballistics.js';
import { collectRayMapEvents } from '../map.js';
import { resolveSilhouetteKey } from '../species.js';
import { computeEffectiveCapabilities, buildCombinedWoundSpec } from '../medical.js';
import {
  simulateTerminalBallistics,
  evaluateSingleCoverBarrier,
  buildCoverStopResult,
  combineBurstTerminalResults,
  COVER_MATERIALS,
  BODY_ARMOR_PRESETS,
  HELMET_PRESETS
} from '../terminal.js';
import { evaluateDirectedEnergyTerminal } from '../burns.js';
import { getCachedMeleeWeaponsRef, getCachedShieldsRef } from './tracker.js';
import {
  shortHitZoneLabel,
  fmtSigned,
  renderTargetSVG,
  renderWoundProfileSVG,
  getCachedSilhouetteEvaluator,
  evaluateCachedSilhouetteHit,
  silhouetteEvalCache
} from './target-svg.js';

export function setSurvivalCard(pctId, barId, pct) {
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

export function syncTermApplyBar({ victimSummary = null, terminal = null, combatant = null }) {
  const bar = document.getElementById('term-apply-bar');
  const thrEl = document.getElementById('term-apply-thresholds');
  const resEl = document.getElementById('term-apply-result');
  const luckBtn = document.getElementById('btn-term-use-luck');
  if (!bar || !thrEl) return;

  const spec = buildCombinedWoundSpec({
    victimSummary,
    terminal: victimSummary ? null : terminal,
    hitZone: terminal?.hitZone || null
  });
  if (!combatant || !spec || (!victimSummary && terminal && (terminal.stoppedBy === 'cover' || terminal.stoppedBy === 'parry' || (terminal.stoppedBy === 'shield' && !terminal.prognosis)))) {
    bar.classList.add('hidden');
    thrEl.textContent = '';
    if (luckBtn) luckBtn.classList.add('hidden');
    if (resEl) resEl.textContent = '';
    return;
  }

  bar.classList.remove('hidden');
  if (luckBtn) {
    const lp = Math.max(0, Math.round(Number(combatant.luckPoints) || 0));
    luckBtn.classList.toggle('hidden', lp <= 0);
    if (lp > 0) luckBtn.textContent = `Use 1 Luck (-50% Incap • ${lp}★)`;
  }
  const ampLabel = Array.isArray(spec.limbAmputations) && spec.limbAmputations.length > 0
    ? ' • AMPUTATION RISK: ' + spec.limbAmputations.map((a) => a.limbLabel + ' ' + a.riskPct + '%').join(', ')
    : '';
  const kdPart = (spec.knockdownPct || 0) > 0
    ? ' | Knockdown <= ' + spec.knockdownPct + '%'
    : '';
  thrEl.textContent =
    'Target: ' + combatant.name +
    ' • Unconscious <= ' + spec.unconsciousPct + '%' +
    ' | Incap/Stun <= ' + spec.incapPct + '%' +
    kdPart +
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

export function renderTerminalPanel(terminal, hitZone, inspectCombatant = null, onResetInspect = null) {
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
    incapNoteEl.textContent = prog.knockdownPct > 0
      ? prog.incapacitationDriver + ' • Knockdown ' + prog.knockdownPct + '%'
      : prog.incapacitationDriver;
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

export function renderInternalLaunchStats(ib) {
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

export function clearReadoutFields() {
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

export function resolveTerminalProtection(targetCombatant, overrides, mapCovers = null) {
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

export function resolveHeldShieldCover(combatant, aspect, impactXCm, impactYCm) {
  if (!combatant || !combatant.shieldId || combatant.shieldId === 'shd_none') return null;
  if (!['front', 'front-left', 'front-right'].includes(aspect || 'front')) return null;
  const shd = getCachedShieldsRef().find((s) => s.id === combatant.shieldId);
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

export function fmtSignedMoa(val) {
  const num = Number(val) || 0;
  return (num >= 0 ? '+' : '') + num.toFixed(1) + '′';
}

export function renderBurstSummaryBar(burstData, shotInfos, terminalResults, selectedShotIdx, onSelectShot, activeVictim = null) {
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
  incapEl.textContent = combined.incapacitationPct + '%' + ((combined.knockdownPct || 0) > 0 ? ' (KD ' + combined.knockdownPct + '%)' : '') + ' (' + combined.bleedRate + ')';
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


export async function propagateMapShots({
  shotInputs,
  targetCombatant,
  terminalOverrides = null,
  mapContext = null,
  isDirectMode = false
}) {
  const shooter = mapContext?.shooter || null;
  const obstacles = Array.isArray(mapContext?.obstacles) ? mapContext.obstacles : [];
  const mapObjects = Array.isArray(mapContext?.mapObjects) ? mapContext.mapObjects : [];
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
          mapObjects,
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
        const sil = resolveSilhouetteKey({ combatant: ev.combatant, simMode: 'full', meleeWeapons: getCachedMeleeWeaponsRef() });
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
  const coverImpacts = [];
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
      const term = s.energyShot
        ? evaluateDirectedEnergyTerminal({
            energyShot: s.energyShot,
            hitZone: info.hitZone,
            zoneProfile: info.zoneProfile,
            anatomyHits: info.anatomyHits,
            target: targetCombatant,
            bodyArmorId: prot.bodyArmorId,
            helmetId: prot.helmetId,
            coverResults: []
          })
        : simulateTerminalBallistics({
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

        const covStep = s.energyShot
          ? (() => {
              const mat = ev.material || 'wood';
              if (s.energyShot.mode === 'emp') {
                const blockedByFaraday = mat === 'steel' && (ev.thicknessMm || 0) >= 8;
                return {
                  penetrated: !blockedByFaraday,
                  exitVelMs: blockedByFaraday ? 0 : vCur,
                  destabilized: false,
                  coverResult: { label: ev.label || mat, sourceLabel: ev.label, penetrated: !blockedByFaraday, note: blockedByFaraday ? 'Faraday Steel Attenuated' : 'EMP Propagated Through Cover' }
                };
              }
              const transparentGlass = s.energyShot.mode === 'laser' && mat === 'glass';
              return {
                penetrated: transparentGlass,
                exitVelMs: transparentGlass ? vCur * 0.92 : 0,
                destabilized: false,
                coverResult: { label: ev.label || mat, sourceLabel: ev.label, penetrated: transparentGlass, note: transparentGlass ? 'Passed Through Glass (-8%)' : 'Opaque Cover Blocked Beam' }
              };
            })()
          : evaluateSingleCoverBarrier({
              ammo: s.ammo,
              velocityMs: vCur,
              angleOfFallDeg: s.angleOfFallDeg,
              cover: ev,
              preDestabilized: preDestab
            });
        if (!covStep) continue;

        pendingCovers.push(covStep.coverResult);
        coverImpacts.push(covStep.coverResult);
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
        const cSil = resolveSilhouetteKey({ combatant: ev.combatant, simMode: 'full', meleeWeapons: getCachedMeleeWeaponsRef() });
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

        const term = s.energyShot
          ? evaluateDirectedEnergyTerminal({
              energyShot: s.energyShot,
              hitZone: cHit.hitZone,
              zoneProfile: cHit.zoneProfile,
              anatomyHits: cHit.anatomyHits,
              target: ev.combatant,
              bodyArmorId: prot.bodyArmorId,
              helmetId: prot.helmetId,
              coverResults: ev.isPrimaryTarget && manualCoverMode ? [] : pendingCovers
            })
          : simulateTerminalBallistics({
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
    coverImpacts,
    victimSummaries,
    totalShots: shotInputs.length
  };
}

export function renderMultiTargetPanel(engagement, selectedShotIdx, targetCombatant, mapContext) {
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

export async function applySecondaryTargetPlaneView({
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

