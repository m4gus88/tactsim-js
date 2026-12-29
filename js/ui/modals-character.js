import { computeCombatantInventorySummary } from '../inventory.js';
import {
  MUZZLE_DEVICE_PRESETS,
  WEAPON_OPTIC_PRESETS,
  STOCK_PRESETS,
  GRIP_PRESETS,
  UNDERBARREL_PRESETS
} from '../attachments.js';
import { getSpeciesLimbs, getLimbLabel } from '../species.js';
import { getGameSettings, getMedicalEraSpec, isTreatmentAvailableInEra } from '../settings.js';
import { getSuppressionTier, getInsanityTier } from '../stress.js';
import { VISION_OPTIC_PRESETS } from '../visibility.js';
import {
  TREATMENT_CATALOG,
  CONDITION_CATALOG,
  CONDITION_SEVERITIES,
  formatConditionDuration,
  normalizeMedicalState,
  computeEffectiveCapabilities,
  computeAggregateWoundPrognosis,
  formatMedDuration
} from '../medical.js';
import {
  FIELD_KIT_TIERS,
  evaluateFieldTreatmentCheck
} from '../clinical-medicine.js';
import { getEffectiveNonCombatSkill } from '../character-gen.js';

let condSelectsPopulated = false;
function ensureConditionSelectsPopulated() {
  if (condSelectsPopulated) return;
  const typeSel = document.getElementById('med-cond-type');
  const sevSel = document.getElementById('med-cond-sev');
  if (!typeSel || !sevSel) return;
  if (typeSel.options.length === 0) {
    Object.values(CONDITION_CATALOG).forEach((spec) => {
      typeSel.add(new Option(spec.label, spec.key));
    });
  }
  if (sevSel.options.length === 0) {
    Object.values(CONDITION_SEVERITIES).forEach((sev) => {
      sevSel.add(new Option(sev.label, sev.key));
    });
    sevSel.value = 'moderate';
  }
  condSelectsPopulated = true;
}
import { BODY_ARMOR_PRESETS, HELMET_PRESETS } from '../terminal.js';
import {
  PPE_PROTECTION_PRESETS,
  HAZARD_CHEMICAL_PRESETS,
  HAZARD_ELECTRIC_PRESETS,
  HAZARD_RADIATION_PRESETS,
  HAZARD_GAS_PRESETS,
  HAZARD_CRYO_PRESETS
} from '../hazards.js';
import { computePhysicalProfile } from '../physique.js';
import { renderWoundProfileSVG } from './target-svg.js';
import { setSurvivalCard } from './terminal-panel.js';

export function renderMedicalModal(db, combatantId, callbacks) {
  const modal = document.getElementById('medical-modal');
  const char = db.combatants.find((c) => c.id === combatantId);
  if (!modal || !char) return;
  ensureConditionSelectsPopulated();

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
  const coreC = Number.isFinite(med.coreTempC) ? med.coreTempC : (v.coreTempC ?? 37.0);
  const wetPct = Math.round(med.wetnessPct || 0);
  const tempEl = document.getElementById('med-core-temp');
  if (tempEl) {
    const tempStatus = coreC < 32.0 ? 'Severe Hypo' : coreC < 35.0 ? 'Mod Hypo' : coreC < 36.2 ? 'Mild Hypo' : coreC > 38.4 ? 'Hyperthermia' : 'Normo';
    tempEl.textContent = `${coreC.toFixed(1)} °C (${tempStatus}${wetPct >= 10 ? ` • ${wetPct}% Wet` : ''})`;
    tempEl.style.color = coreC < 32.0 || coreC > 40.0 ? '#ff6b6b' : coreC < 35.0 || coreC > 38.5 ? '#fde047' : coreC < 36.2 ? '#38bdf8' : '';
  }
  const shockNames = ['None (0)', 'Class I (Compensated)', 'Class II (Mild Shock)', 'Class III (Decompensating)', 'Class IV (Critical)'];
  document.getElementById('med-shock-class').textContent = shockNames[v.shockClass] || 'Class 0';

  const fat = caps.fatigue?.fatigue || med.fatigue || { aerobicFatiguePct: 0, anaerobicReservePct: 100, oxygenDebtPct: 0, adrenalinePct: 0, adrenalineCrashPct: 0, intensityTag: 'Rested' };
  const fatTagEl = document.getElementById('med-fat-tag');
  const aeroValEl = document.getElementById('med-fat-aero-val');
  const anaValEl = document.getElementById('med-fat-ana-val');
  const adrValEl = document.getElementById('med-fat-adr-val');
  const tempValEl = document.getElementById('med-fat-temp-val');
  const wetValEl = document.getElementById('med-fat-wet-val');
  const aeroInEl = document.getElementById('med-fat-aero-input');
  const anaInEl = document.getElementById('med-fat-ana-input');
  const adrInEl = document.getElementById('med-fat-adr-input');
  const tempInEl = document.getElementById('med-core-temp-input');
  const wetInEl = document.getElementById('med-wet-input');
  const debtTxtEl = document.getElementById('med-fat-debt-text');
  const isDead = med.consciousness === 'dead';
  if (fatTagEl) {
    fatTagEl.textContent = isDead ? 'Dead' : (fat.intensityTag || 'Rested');
  }
  if (aeroValEl) aeroValEl.textContent = `${Math.round(fat.aerobicFatiguePct)}% (${Math.max(0, Math.round(100 - fat.aerobicFatiguePct))}% Stam)`;
  if (anaValEl) anaValEl.textContent = `${Math.round(fat.anaerobicReservePct)}%`;
  if (adrValEl) adrValEl.textContent = `${Math.round(fat.adrenalinePct)}%`;
  if (tempValEl) tempValEl.textContent = `${coreC.toFixed(1)} °C`;
  if (wetValEl) wetValEl.textContent = `${wetPct}%`;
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
  if (tempInEl) {
    tempInEl.disabled = isDead;
    if (document.activeElement !== tempInEl) tempInEl.value = coreC.toFixed(1);
  }
  if (wetInEl) {
    wetInEl.disabled = isDead;
    if (document.activeElement !== wetInEl) wetInEl.value = wetPct;
  }
  if (debtTxtEl) {
    debtTxtEl.textContent = `O2 Debt: ${Math.round(fat.oxygenDebtPct || 0)}% • Rebound Crash: ${Math.round(fat.adrenalineCrashPct || 0)}% • Endurance: ${caps.baseEndurance ?? (char.endurance || 5)}`;
  }
  document.querySelectorAll('[data-fatigue-preset]').forEach((btn) => { btn.disabled = isDead; });
  const surgeBtn = document.getElementById('btn-med-adr-surge');
  if (surgeBtn) surgeBtn.disabled = isDead;

  const condListEl = document.getElementById('med-cond-list');
  const condTpl = document.getElementById('tpl-med-condition');
  const activeConds = med.conditions || [];
  if (condListEl && condTpl) {
    condListEl.replaceChildren();
    if (activeConds.length === 0) {
      const none = document.createElement('span');
      none.className = 'muted-text';
      none.style.fontSize = '0.75rem';
      none.textContent = 'No active preexisting conditions or substances.';
      condListEl.appendChild(none);
    } else {
      const condDrivers = caps.conditions?.drivers || [];
      activeConds.forEach((c, idx) => {
        const spec = CONDITION_CATALOG[c.type];
        const drv = condDrivers[idx];
        if (!spec) return;
        const frag = condTpl.content.cloneNode(true);
        const sevLbl = CONDITION_SEVERITIES[c.severity]?.label || c.severity;
        const durLbl = c.isChronic ? 'Chronic (Persistent)' : `${formatConditionDuration(c.remainingHours, false)} left`;
        frag.querySelector('.med-cond-title').textContent = `${spec.label.split(' (')[0]} — ${sevLbl} (${durLbl})`;
        frag.querySelector('.med-cond-meta').textContent = drv?.detail || '';
        frag.querySelector('.btn-cond-remove')?.addEventListener('click', () => callbacks.onRemoveCondition?.(char.id, c.id));
        condListEl.appendChild(frag);
      });
    }
  }

  // Environmental Hazards summary & preset selector sync
  const hazKindEl = document.getElementById('med-haz-kind');
  const hazPresetEl = document.getElementById('med-haz-preset');
  const hazZoneEl = document.getElementById('med-haz-zone');
  const hazParamLbl = document.getElementById('med-haz-param-lbl');
  const hazParamEl = document.getElementById('med-haz-param');
  if (hazKindEl && hazPresetEl) {
    const kind = hazKindEl.value || 'chemical';
    if (hazPresetEl.dataset.populatedKind !== kind) {
      hazPresetEl.replaceChildren();
      const mapByKind = {
        chemical: Object.values(HAZARD_CHEMICAL_PRESETS),
        electric: Object.values(HAZARD_ELECTRIC_PRESETS),
        radiation: Object.values(HAZARD_RADIATION_PRESETS),
        toxic_gas: Object.values(HAZARD_GAS_PRESETS).filter((g) => g.key !== 'none'),
        cryo: Object.values(HAZARD_CRYO_PRESETS)
      };
      (mapByKind[kind] || []).forEach((p) => hazPresetEl.add(new Option(p.label, p.key)));
      hazPresetEl.dataset.populatedKind = kind;
      if (hazParamLbl && hazParamEl) {
        if (kind === 'radiation') {
          hazParamLbl.textContent = 'Dose (Gy)';
          hazParamEl.value = '2.5';
        } else if (kind === 'electric') {
          hazParamLbl.textContent = 'Dur (s)';
          hazParamEl.value = '1.5';
        } else if (kind === 'toxic_gas') {
          hazParamLbl.textContent = 'Dur (s)';
          hazParamEl.value = '20';
        } else {
          hazParamLbl.textContent = 'Dur (s)';
          hazParamEl.value = '5.0';
        }
      }
    }
    if (hazZoneEl) hazZoneEl.classList.toggle('hidden', kind !== 'chemical' && kind !== 'cryo');
  }

  const hazBadgeEl = document.getElementById('med-haz-status-badge');
  const hazReadoutEl = document.getElementById('med-haz-readout');
  const ppeSpec = PPE_PROTECTION_PRESETS[char.ppeGear] || PPE_PROTECTION_PRESETS.none;
  const radGy = Number(med.radiationDoseGy) || 0;
  const activeHaz = Array.isArray(med.activeHazards) ? med.activeHazards : [];
  if (hazBadgeEl) {
    const parts = [`PPE: ${ppeSpec.shortLabel}`, `Rad ${radGy.toFixed(2)} Gy`];
    if (med.radContaminated) parts.push('Fallout Dust');
    if (activeHaz.length > 0) parts.push(`${activeHaz.length} Unwashed Chem`);
    if ((med.nerveToxLoad || 0) > 0.05) parts.push(`Nerve ${Math.round(med.nerveToxLoad * 100)}%`);
    if ((med.hypoxiaPoisonLoad || 0) > 0.05) parts.push(`CO/HCN ${Math.round(med.hypoxiaPoisonLoad * 100)}%`);
    hazBadgeEl.textContent = parts.join(' • ');
  }
  if (hazReadoutEl && !hazReadoutEl.dataset.hasCustomMsg) {
    const hazNotes = [];
    if (activeHaz.length > 0) {
      hazNotes.push(`Active unwashed contamination: ${activeHaz.map((h) => `${h.label} (${h.zoneName})`).join(', ')}`);
    }
    if (med.radContaminated) hazNotes.push('Surface radioactive fallout dust present (Decon recommended)');
    if ((med.cardiacLoad || 0) >= 0.4) hazNotes.push('ELECTRICAL CARDIAC ARREST / FIBRILLATION — Apply CPR / AED!');
    hazReadoutEl.textContent = hazNotes.length > 0
      ? hazNotes.join(' | ')
      : 'No active unwashed chemicals or cardiac arrest load.';
  }
  if (hazReadoutEl) delete hazReadoutEl.dataset.hasCustomMsg;

  // Combat Stress (Suppression & Sanity)
  const gsMed = getGameSettings();
  const suppPct = Math.round(med.suppressionPct || 0);
  const suppTier = getSuppressionTier(suppPct);
  const suppBadge = document.getElementById('med-supp-badge');
  const suppIn = document.getElementById('med-supp-input');
  const clearSuppBtn = document.getElementById('btn-med-clear-suppression');
  if (suppBadge) {
    suppBadge.textContent = `${suppTier.label} (${suppPct}%)`;
    suppBadge.style.color = suppPct >= 58 ? '#fca5a5' : suppPct >= 24 ? '#fdba74' : '#9be9a8';
  }
  if (suppIn) {
    suppIn.disabled = isDead;
    if (document.activeElement !== suppIn) suppIn.value = suppPct;
  }
  if (clearSuppBtn) clearSuppBtn.disabled = isDead || suppPct <= 0;

  const sanWrap = document.getElementById('med-horror-sanity-wrap');
  const showHorror = Boolean(gsMed.enabledFeatures?.horrorRules);
  if (sanWrap) {
    sanWrap.classList.toggle('hidden', !showHorror);
    if (showHorror) {
      const sanVal = Math.round(med.sanityPct ?? 100);
      const sanTier = getInsanityTier(sanVal, med.conditions);
      const sanBadge = document.getElementById('med-san-badge');
      if (sanBadge) {
        sanBadge.textContent = `${sanVal}% (${sanTier.label})`;
        sanBadge.style.color = sanVal <= 35 ? '#fca5a5' : sanVal <= 60 ? '#d8b4fe' : '#9be9a8';
      }
      ['btn-med-san-mild', 'btn-med-san-eldritch', 'btn-med-san-recover'].forEach((id) => {
        const b = document.getElementById(id);
        if (b) b.disabled = isDead;
      });
    }
  }

  const agg = computeAggregateWoundPrognosis(med);
  const eraSpec = agg.eraSpec || getMedicalEraSpec(getGameSettings());
  const survTierSel = document.getElementById('med-survival-tier');
  if (survTierSel) {
    if (survTierSel.options[1]) survTierSel.options[1].textContent = eraSpec.aidStationLabel;
    if (survTierSel.options[2]) survTierSel.options[2].textContent = eraSpec.hospitalLabel;
  }
  const aidLblEl = document.querySelector('#med-combined-prognosis-box .surv-card:nth-child(2) .surv-tier');
  const hospLblEl = document.querySelector('#med-combined-prognosis-box .surv-card:nth-child(3) .surv-tier');
  if (aidLblEl) aidLblEl.textContent = eraSpec.aidStationLabel;
  if (hospLblEl) hospLblEl.textContent = eraSpec.hospitalLabel;

  const critEl = document.getElementById('med-comb-crit');
  const stabEl = document.getElementById('med-comb-stab');
  const rollOutEl = document.getElementById('med-comb-roll-outcome');
  const rollNoteEl = document.getElementById('med-comb-roll-note');
  if (critEl) {
    critEl.textContent = agg.criticalTimeLabel;
    critEl.style.color = agg.criticalExpired ? '#ff4d4d' : (Number.isFinite(agg.criticalRemainingSec) && agg.criticalRemainingSec <= 300 ? '#ff6b6b' : '');
  }
  if (stabEl) {
    const noteText = agg.criticalRateNote ? agg.criticalRateNote + ' • ' + agg.stabilizationNote : agg.stabilizationNote;
    stabEl.textContent = `${noteText} • Care Era: ${eraSpec.label.split(' (')[0]}`;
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

  const kitSel = document.getElementById('med-field-kit');
  if (kitSel && kitSel.options.length === 0) {
    Object.values(FIELD_KIT_TIERS).forEach((k) => kitSel.add(new Option(k.label, k.key)));
    kitSel.value = 'basic_ifak';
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

  const activeProvId = provSel ? provSel.value : char.id;
  const provChar = db.combatants.find((c) => c.id === activeProvId) || char;
  const provCaps = provChar ? computeEffectiveCapabilities(provChar, db) : null;
  const skillIn = document.getElementById('med-field-skill');
  if (skillIn && document.activeElement !== skillIn && skillIn.dataset.syncedProvider !== activeProvId) {
    const defaultSk = getEffectiveNonCombatSkill(provChar, 'medicine', db, 5);
    skillIn.value = String(defaultSk);
    skillIn.dataset.syncedProvider = activeProvId;
  }
  const requireCheck = Boolean(document.getElementById('med-field-require-check')?.checked ?? true);
  const fieldSkill = parseFloat(skillIn?.value) || (provCaps?.effectiveSkill ?? 5);
  const fieldKit = kitSel?.value || 'basic_ifak';
  const fieldUnderFire = Boolean(document.getElementById('med-field-under-fire')?.checked);
  const fieldPoorLight = Boolean(document.getElementById('med-field-poor-light')?.checked);
  const isSelfAid = activeProvId === char.id;
  const provImpPen = provCaps && provChar ? Math.max(0, Math.round(((provCaps.baseSkill || 5) - (provCaps.effectiveSkill || 5)) * 6)) : 0;

  const fieldReadoutEl = document.getElementById('med-field-check-readout');
  if (fieldReadoutEl) {
    if (med.lastFieldCheckSummary) {
      fieldReadoutEl.textContent = med.lastFieldCheckSummary.summary;
      fieldReadoutEl.style.color = med.lastFieldCheckSummary.outcome === 'crit_success' || med.lastFieldCheckSummary.outcome === 'success'
        ? '#3fb950'
        : med.lastFieldCheckSummary.outcome === 'partial'
          ? '#fde047'
          : '#ff6b6b';
    } else {
      fieldReadoutEl.textContent = requireCheck
        ? 'Field checks enabled — Pass ≤ Check % (100% efficacy), within +18% = Partial (55%), higher = Fail.'
        : 'Field skill checks bypassed (GM free-apply mode — 100% efficacy).';
      fieldReadoutEl.style.color = '';
    }
  }

  const trList = document.getElementById('med-treatment-list');
  const trTpl = document.getElementById('tpl-med-treatment');
  if (trList && trTpl) {
    trList.replaceChildren();
    const curEra = getGameSettings().medicalEra || 'modern';
    TREATMENT_CATALOG.filter((t) => Boolean(med.treatments[t.key]) || isTreatmentAvailableInEra(t, curEra)).forEach((t) => {
      const isApplied = Boolean(med.treatments[t.key]);
      const trQuality = isApplied ? (Number.isFinite(med.treatmentQuality?.[t.key]) ? med.treatmentQuality[t.key] : 1.0) : 0;
      const isPartial = isApplied && trQuality < 0.85;
      const checkEval = evaluateFieldTreatmentCheck({
        treatmentKey: t.key,
        providerSkill: fieldSkill,
        kitTier: fieldKit,
        isSelfAid,
        underFire: fieldUnderFire,
        poorLight: fieldPoorLight,
        providerImpairmentPenPct: provImpPen,
        patientShockClass: v.shockClass || 0
      });
      const frag = trTpl.content.cloneNode(true);
      const statusTag = isPartial
        ? ` [PARTIAL ${Math.round(trQuality * 100)}%]`
        : isApplied
          ? ' [ACTIVE]'
          : requireCheck
            ? (checkEval.blockedReason ? ' [NO SELF]' : ` (${checkEval.chancePct}%)`)
            : '';
      frag.querySelector('.med-tr-name').textContent = t.label + statusTag;
      frag.querySelector('.med-tr-desc').textContent = checkEval.blockedReason && !isApplied && requireCheck
        ? checkEval.blockedReason
        : t.effectSummary;
      const instBtn = frag.querySelector('.btn-tr-instant');
      instBtn.textContent = isPartial ? 'Tighten / Redo' : isApplied ? 'Remove' : (requireCheck ? `Apply (${checkEval.chancePct}%)` : 'Apply Now');
      instBtn.classList.toggle('btn-primary', isApplied && !isPartial);
      instBtn.disabled = !isApplied && requireCheck && Boolean(checkEval.blockedReason);
      instBtn.addEventListener('click', () => {
        if (isApplied && !isPartial) {
          callbacks.onToggleTreatment?.(char.id, t.key, false);
        } else {
          callbacks.onToggleTreatment?.(char.id, t.key, true, {
            requireCheck,
            providerId: activeProvId,
            providerSkill: fieldSkill,
            kitTier: fieldKit,
            isSelfAid,
            underFire: fieldUnderFire,
            poorLight: fieldPoorLight,
            providerImpairmentPenPct: provImpPen,
            patientShockClass: v.shockClass || 0
          });
        }
      });

      const qBtn = frag.querySelector('.btn-tr-queue');
      const adjDur = Math.max(1, Math.round(t.durationSec * (requireCheck ? checkEval.durationMult : 1.0)));
      qBtn.textContent = 'Queue (' + adjDur + 's)';
      qBtn.disabled = (isApplied && !isPartial) || (requireCheck && Boolean(checkEval.blockedReason));
      qBtn.addEventListener('click', () => {
        const provId = provSel ? provSel.value : char.id;
        callbacks.onQueueTreatment?.(provId, char.id, Object.assign({}, t, { durationSec: adjDur }), {
          requireCheck,
          providerSkill: fieldSkill,
          kitTier: fieldKit,
          isSelfAid,
          underFire: fieldUnderFire,
          poorLight: fieldPoorLight,
          providerImpairmentPenPct: provImpPen,
          patientShockClass: v.shockClass || 0
        });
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

  const invPhys = computePhysicalProfile(char, summary.totalCarriedKg);
  const invEncSumEl = document.getElementById('inv-enc-summary');
  const invEncFill = document.getElementById('inv-enc-fill');
  const invEncLimits = document.getElementById('inv-enc-limits');
  if (invPhys && invEncSumEl && invEncFill && invEncLimits) {
    const th = invPhys.effective.encThresholds;
    const fillPct = Math.min(100, (summary.totalCarriedKg / Math.max(1, th.heavyMaxKg)) * 100);
    invEncFill.style.width = fillPct.toFixed(1) + '%';
    invEncFill.style.backgroundColor = enc.loadRatio > 4.0 ? '#d9534f' : enc.loadRatio > 2.5 ? '#fb923c' : enc.loadRatio > 1.2 ? '#d99b38' : '#3fb950';
    invEncSumEl.textContent = `${enc.band} (${summary.totalCarriedKg.toFixed(1)} / ${th.heavyMaxKg.toFixed(1)} kg Heavy Cap) • Sprint ${invPhys.effective.speeds.sprintMs.toFixed(2)} m/s (${invPhys.effective.sprintDurationSec.toFixed(1)}s)`;
    invEncLimits.textContent = `Minimal <= ${th.minimalMaxKg.toFixed(1)} kg • Light <= ${th.lightMaxKg.toFixed(1)} kg • Combat <= ${th.mediumMaxKg.toFixed(1)} kg • Carry ${invPhys.effective.carryCapacityKg} kg • Drag ${invPhys.effective.dragCapacityKg} kg • 2H Lift ${invPhys.effective.twoHandLiftKg} kg`;
  }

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
      const editBtn = frag.querySelector('.inv-eq-edit');
      if (editBtn) {
        const fieldToTab = {
          weaponId: 'weapons',
          meleeWeaponId: 'meleeWeapons',
          shieldId: 'shields',
          bodyArmor: 'armors',
          helmet: 'armors'
        };
        const targetTab = fieldToTab[eq.field] || null;
        const targetList = targetTab ? (db[targetTab] || []) : [];
        const canEdit = Boolean(targetTab && eq.itemId && targetList.some((x) => x.id === eq.itemId));
        if (!targetTab) {
          editBtn.classList.add('inv-eq-edit-spacer');
          editBtn.disabled = true;
          editBtn.textContent = '';
          editBtn.title = 'Preset attachment';
        } else {
          editBtn.disabled = !canEdit;
          editBtn.title = canEdit ? `Edit ${eq.slot} Data Sheet in Data Manager` : `No editable ${eq.slot} equipped`;
          editBtn.addEventListener('click', () => {
            if (canEdit) callbacks?.onEditEquipped?.(char.id, targetTab, eq.itemId);
          });
        }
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

function fmtComp(baseTxt, curTxt, same) {
  return same ? curTxt : `${baseTxt} → ${curTxt}`;
}

function fmtJogDur(spec) {
  if (spec.jogMs <= 0) return '0 min';
  return spec.jogSustainable ? `${spec.jogMinutes.toFixed(0)}+ min (Sustained)` : `${spec.jogMinutes.toFixed(1)} min`;
}

export function renderPhysiqueModal(db, combatantId) {
  const char = db.combatants.find((c) => c.id === combatantId);
  const modal = document.getElementById('physique-modal');
  if (!char || !modal) return;

  const p = computePhysicalProfile(char, db);
  if (!p) return;
  const b = p.baseline;
  const e = p.effective;
  const th = e.encThresholds;

  const titleEl = document.getElementById('phys-modal-title');
  const stBadge = document.getElementById('phys-status-badge');
  const ldBadge = document.getElementById('phys-load-badge');
  const bannerEl = document.getElementById('phys-summary-banner');
  if (titleEl) titleEl.textContent = `Physical Profile — ${p.name}`;
  if (stBadge) stBadge.textContent = `${p.speciesLabel.split(' (')[0]} • ${p.bodyMassKg} kg • ${p.heightCm} cm • ${p.statusLabel}`;
  if (ldBadge) {
    ldBadge.className = 'badge inv-load-badge ' + (e.encumbrance?.badgeClass || '');
    ldBadge.textContent = `${e.encumbrance.band} (${p.carriedKg.toFixed(1)} kg)`;
  }
  if (bannerEl) {
    bannerEl.textContent = p.isImpaired
      ? `Baseline (Rested Unloaded) → Live Effective (${p.carriedKg.toFixed(1)} kg Kit, ${p.statusLabel})`
      : 'Full Baseline Readiness — No Carried Load or Injury Penalty';
  }

  document.getElementById('phys-out-lift').textContent = p.isAnimal
    ? `Pull / Drag ${e.dragCapacityKg} kg`
    : `${e.twoHandLiftKg} kg 2H Lift`;
  document.getElementById('phys-out-carry-drag').textContent = `Carry ${e.carryCapacityKg} kg • Drag ${e.dragCapacityKg} kg${p.isAnimal ? '' : ` • 1H ${e.oneHandLiftKg} kg`}`;
  document.getElementById('phys-out-throw').textContent = p.isAnimal
    ? `Grapple Power: ${e.grapplePower}`
    : `Throw 400g: ${e.throw400gM} m • 2kg: ${e.throw2kgM} m`;

  document.getElementById('phys-out-sprint-spd').textContent = e.speeds.sprintMs > 0
    ? `${e.speeds.sprintMs.toFixed(2)} m/s (${e.speeds.sprintKmh.toFixed(1)} km/h)`
    : p.sprintThrottled ? `Throttled (Jog ${e.speeds.jogMs.toFixed(2)} m/s)` : 'Immobilized (0 m/s)';
  document.getElementById('phys-out-jump').textContent = e.broadJumpM > 0
    ? `Broad Jump ${e.broadJumpM.toFixed(2)} m • Vert ${e.verticalJumpCm} cm`
    : 'Jump Unavailable';
  document.getElementById('phys-out-react').textContent = `React ${e.reactionMs} ms • Drop ${e.dropProneSec.toFixed(2)}s / Rise ${e.standUpSec.toFixed(2)}s`;

  document.getElementById('phys-out-sprint-dur').textContent = e.sprintDurationSec > 0
    ? `${e.sprintDurationSec.toFixed(1)} s (${e.sprintDistanceM.toFixed(0)} m)`
    : '0.0 s (Sprint Blocked)';
  document.getElementById('phys-out-jog-dur').textContent = `Tactical Jog (${e.speeds.jogMs.toFixed(2)} m/s): ${fmtJogDur(e)}`;
  document.getElementById('phys-out-breath').textContent = `Breath-Hold ${e.breathHoldSec} s • Recov 10→90%: ${e.anaerobicRecoverySec.toFixed(0)} s`;

  const encFill = document.getElementById('phys-enc-fill');
  const encSum = document.getElementById('phys-enc-summary');
  const fillPct = Math.min(100, (p.carriedKg / Math.max(1, th.heavyMaxKg)) * 100);
  if (encFill) {
    encFill.style.width = fillPct.toFixed(1) + '%';
    encFill.style.backgroundColor = e.encumbrance.loadRatio > 4.0 ? '#d9534f' : e.encumbrance.loadRatio > 2.5 ? '#fb923c' : e.encumbrance.loadRatio > 1.2 ? '#d99b38' : '#3fb950';
  }
  if (encSum) {
    encSum.textContent = `${p.carriedKg.toFixed(1)} kg Carried (${e.encumbrance.loadRatio.toFixed(2)}× Base ${th.baseLoadKg} kg) • Move ${Math.round(e.encumbrance.moveEncMult * 100)}% • Dodge -${e.encumbrance.dodgeEncPenPct}%`;
  }
  document.getElementById('phys-tier-min').textContent = `Minimal <= ${th.minimalMaxKg} kg`;
  document.getElementById('phys-tier-light').textContent = `Light <= ${th.lightMaxKg} kg`;
  document.getElementById('phys-tier-med').textContent = `Combat <= ${th.mediumMaxKg} kg`;
  document.getElementById('phys-tier-heavy').textContent = `Heavy <= ${th.heavyMaxKg} kg`;

  document.getElementById('phys-str-tag').textContent = b.str === e.str
    ? `Strength ${e.str}/10`
    : `Strength ${b.str} → ${e.str}/10`;
  document.getElementById('phys-agi-end-tag').textContent =
    `Agility ${b.agi === e.agi ? e.agi : `${b.agi}→${e.agi}`}/10 • Endurance ${b.end === e.end ? e.end : `${b.end}→${e.end}`}/10`;

  document.getElementById('phys-d-1hlift').textContent = p.isAnimal
    ? 'N/A (Quadruped)'
    : fmtComp(`${b.oneHandLiftKg} kg`, `${e.oneHandLiftKg} kg`, Math.abs(b.oneHandLiftKg - e.oneHandLiftKg) < 0.05);
  document.getElementById('phys-d-2hlift').textContent = fmtComp(`${b.twoHandLiftKg} kg`, `${e.twoHandLiftKg} kg`, Math.abs(b.twoHandLiftKg - e.twoHandLiftKg) < 0.05);
  document.getElementById('phys-d-carry').textContent = fmtComp(`${b.carryCapacityKg} kg`, `${e.carryCapacityKg} kg`, Math.abs(b.carryCapacityKg - e.carryCapacityKg) < 0.05);
  document.getElementById('phys-d-drag').textContent = fmtComp(`${b.dragCapacityKg} kg`, `${e.dragCapacityKg} kg`, Math.abs(b.dragCapacityKg - e.dragCapacityKg) < 0.05);
  document.getElementById('phys-d-throw').textContent = p.isAnimal
    ? 'N/A'
    : fmtComp(`${b.throw400gM}/${b.throw2kgM}m`, `${e.throw400gM}/${e.throw2kgM}m`, b.throw400gM === e.throw400gM && b.throw2kgM === e.throw2kgM);
  document.getElementById('phys-d-grapple').textContent = fmtComp(`${b.grapplePower}`, `${e.grapplePower}`, Math.abs(b.grapplePower - e.grapplePower) < 0.05);

  document.getElementById('phys-d-walkjog').textContent = fmtComp(
    `${b.speeds.walkMs.toFixed(2)} / ${b.speeds.jogMs.toFixed(2)}`,
    `${e.speeds.walkMs.toFixed(2)} / ${e.speeds.jogMs.toFixed(2)} m/s`,
    Math.abs(b.speeds.walkMs - e.speeds.walkMs) < 0.01 && Math.abs(b.speeds.jogMs - e.speeds.jogMs) < 0.01
  );
  document.getElementById('phys-d-sprintcrawl').textContent = fmtComp(
    `${b.speeds.sprintMs.toFixed(2)} / ${b.speeds.crawlMs.toFixed(2)}`,
    `${e.speeds.sprintMs.toFixed(2)} / ${e.speeds.crawlMs.toFixed(2)} m/s`,
    Math.abs(b.speeds.sprintMs - e.speeds.sprintMs) < 0.01 && Math.abs(b.speeds.crawlMs - e.speeds.crawlMs) < 0.01
  );
  document.getElementById('phys-d-jump').textContent = fmtComp(
    `${b.broadJumpM.toFixed(2)}m / ${b.verticalJumpCm}cm`,
    `${e.broadJumpM.toFixed(2)}m / ${e.verticalJumpCm}cm`,
    Math.abs(b.broadJumpM - e.broadJumpM) < 0.01 && b.verticalJumpCm === e.verticalJumpCm
  );
  document.getElementById('phys-d-react').textContent = fmtComp(
    `${b.reactionMs}ms (${b.actionSpeedPct}%)`,
    `${e.reactionMs}ms (${e.actionSpeedPct}%)`,
    b.reactionMs === e.reactionMs && b.actionSpeedPct === e.actionSpeedPct
  );
  document.getElementById('phys-d-sprintdur').textContent = fmtComp(
    `${b.sprintDurationSec.toFixed(1)}s (${b.sprintDistanceM.toFixed(0)}m)`,
    `${e.sprintDurationSec.toFixed(1)}s (${e.sprintDistanceM.toFixed(0)}m)`,
    Math.abs(b.sprintDurationSec - e.sprintDurationSec) < 0.05
  );
  document.getElementById('phys-d-endurance').textContent = fmtComp(
    `${fmtJogDur(b)} • ${b.breathHoldSec}s`,
    `${fmtJogDur(e)} • ${e.breathHoldSec}s`,
    b.jogSustainable === e.jogSustainable && Math.abs(b.jogMinutes - e.jogMinutes) < 0.1 && b.breathHoldSec === e.breathHoldSec
  );

  const drvEl = document.getElementById('phys-drivers-note');
  if (drvEl) {
    if (p.drivers.length > 0) {
      drvEl.classList.remove('hidden');
      drvEl.textContent = 'Active Modifiers: ' + p.drivers.map((d) => `${d.label} (${d.valueText}: ${d.detail})`).join(' • ');
    } else {
      drvEl.classList.add('hidden');
      drvEl.textContent = '';
    }
  }
}


