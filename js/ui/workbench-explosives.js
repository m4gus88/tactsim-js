import { intersectObstacleRay, resolveRelativeAspect } from '../map.js';
import { resolveSilhouetteKey } from '../species.js';
import { evaluateSightlineVisibility } from '../visibility.js';
import {
  createSeededRng,
  computeDetonationBlastRadii,
  evaluateBlastOnCombatant,
  evaluateIncendiaryOnCombatant,
  generateFragmentRaysForCombatant
} from '../explosives.js';
import { evaluateMeleeTerminal } from '../melee.js';
import {
  simulateTerminalBallistics,
  evaluateSingleCoverBarrier,
  buildCoverStopResult,
  combineBurstTerminalResults
} from '../terminal.js';
import { getCachedMeleeWeaponsRef } from './tracker.js';
import { renderTargetSVG, getCachedSilhouetteEvaluator, evaluateCachedSilhouetteHit, silhouetteEvalCache } from './target-svg.js';
import {
  setSurvivalCard,
  syncTermApplyBar,
  syncSimpleVerdictBox,
  renderTerminalPanel,
  clearReadoutFields,
  resolveTerminalProtection,
  renderBurstSummaryBar,
  renderMultiTargetPanel,
  applySecondaryTargetPlaneView
} from './terminal-panel.js';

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
      const cSil = resolveSilhouetteKey({ combatant: hitComb, simMode: 'direct', meleeWeapons: getCachedMeleeWeaponsRef() });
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
        mapObjects: mapContext?.mapObjects || [],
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
    const cSil = resolveSilhouetteKey({ combatant: item.combatant, simMode: 'explosive', meleeWeapons: getCachedMeleeWeaponsRef() });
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
    const cSil = resolveSilhouetteKey({ combatant: c, simMode: 'explosive', meleeWeapons: getCachedMeleeWeaponsRef() });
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

