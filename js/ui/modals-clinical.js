import {
  CLINICAL_PROCEDURES,
  CLINICAL_FACILITY_TIERS,
  CLINICAL_ANESTHESIA_TIERS,
  CLINICAL_BLOOD_SUPPORT,
  CLINICAL_ANTIBIOTICS,
  CLINICAL_TEAM_SIZES,
  CLINICAL_DISEASE_PROFILES,
  CLINICAL_DISEASE_SEVERITIES,
  CLINICAL_DIAGNOSTIC_TIERS,
  CLINICAL_THERAPY_TIERS,
  normalizeClinicalState,
  evaluateClinicalScenario
} from '../clinical-medicine.js';

let clinicalSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureClinicalSelectsPopulated() {
  if (clinicalSelectsPopulated) return;
  if (!document.getElementById('clin-procedure')) return;
  fillSelectFromMap('clin-procedure', CLINICAL_PROCEDURES);
  fillSelectFromMap('clin-facility', CLINICAL_FACILITY_TIERS);
  fillSelectFromMap('clin-anesthesia', CLINICAL_ANESTHESIA_TIERS);
  fillSelectFromMap('clin-blood', CLINICAL_BLOOD_SUPPORT);
  fillSelectFromMap('clin-antibiotics', CLINICAL_ANTIBIOTICS);
  fillSelectFromMap('clin-team', CLINICAL_TEAM_SIZES);
  fillSelectFromMap('clin-disease', CLINICAL_DISEASE_PROFILES);
  fillSelectFromMap('clin-disease-sev', CLINICAL_DISEASE_SEVERITIES);
  fillSelectFromMap('clin-diagnostic', CLINICAL_DIAGNOSTIC_TIERS);
  fillSelectFromMap('clin-therapy', CLINICAL_THERAPY_TIERS);
  clinicalSelectsPopulated = true;
}

export function readClinicalModalInputs(prevState = null) {
  const base = normalizeClinicalState(prevState);
  const valStr = (id, fb) => {
    const el = document.getElementById(id);
    return el && el.value !== '' ? el.value : fb;
  };
  const valNum = (id, fb) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? v : fb;
  };
  const valChk = (id, fb) => {
    const el = document.getElementById(id);
    return el ? Boolean(el.checked) : fb;
  };

  return normalizeClinicalState(Object.assign({}, base, {
    patientId: document.getElementById('clin-patient-select')?.value ?? base.patientId,
    patientName: valStr('clin-patient-name', base.patientName),
    procedure: valStr('clin-procedure', base.procedure),
    amputationLimbKey: valStr('clin-amp-limb', base.amputationLimbKey),
    facilityTier: valStr('clin-facility', base.facilityTier),
    anesthesia: valStr('clin-anesthesia', base.anesthesia),
    bloodSupport: valStr('clin-blood', base.bloodSupport),
    antibiotics: valStr('clin-antibiotics', base.antibiotics),
    teamSize: valStr('clin-team', base.teamSize),
    clinicianSkill: valNum('clin-skill', base.clinicianSkill),
    patientShockClass: valNum('clin-shock', base.patientShockClass),
    patientCoreTempC: valNum('clin-temp', base.patientCoreTempC),
    internalBleedMlSec: valNum('clin-int-bleed', base.internalBleedMlSec),
    externalBleedMlSec: valNum('clin-ext-bleed', base.externalBleedMlSec),
    pneumoSeverity: valNum('clin-pneumo', base.pneumoSeverity),
    burnTbsaPct: valNum('clin-burn-tbsa', base.burnTbsaPct),
    hasRetainedProjectile: valChk('clin-retained', base.hasRetainedProjectile),
    hasWoundSepsis: valChk('clin-sepsis', base.hasWoundSepsis),
    hasCardiacDamage: valChk('clin-cardiac', base.hasCardiacDamage),
    diseaseKey: valStr('clin-disease', base.diseaseKey),
    diseaseSeverity: valStr('clin-disease-sev', base.diseaseSeverity),
    diagnosticTier: valStr('clin-diagnostic', base.diagnosticTier),
    therapyTier: valStr('clin-therapy', base.therapyTier),
    onsetDelayHours: valNum('clin-onset-hrs', base.onsetDelayHours),
    patientEndurance: valNum('clin-endurance', base.patientEndurance),
    patientDehydrationPct: valNum('clin-dehydr', base.patientDehydrationPct),
    patientRadiationGy: valNum('clin-rad-gy', base.patientRadiationGy)
  }));
}

export function renderClinicalAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('clin-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-clin-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill Case';
  }
  const statusEl = document.getElementById('clin-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderClinicalModal(clinicalState, combatants = []) {
  const modal = document.getElementById('clinical-modal');
  if (!modal) return null;
  ensureClinicalSelectsPopulated();
  const s = normalizeClinicalState(clinicalState);
  const isDisease = s.mode === 'disease';

  document.getElementById('btn-clin-mode-trauma')?.classList.toggle('active', !isDisease);
  document.getElementById('btn-clin-mode-disease')?.classList.toggle('active', isDisease);
  document.getElementById('clin-trauma-left-fields')?.classList.toggle('hidden', isDisease);
  document.getElementById('clin-trauma-right-fields')?.classList.toggle('hidden', isDisease);
  document.getElementById('clin-disease-left-fields')?.classList.toggle('hidden', !isDisease);
  document.getElementById('clin-disease-right-fields')?.classList.toggle('hidden', !isDisease);

  const patSel = document.getElementById('clin-patient-select');
  if (patSel) {
    patSel.replaceChildren();
    patSel.add(new Option('— Standalone / Manual Patient —', ''));
    (combatants || []).forEach((c) => {
      const wCount = c.medical?.wounds?.length || 0;
      const cCount = c.medical?.conditions?.length || 0;
      const tags = [];
      if (wCount > 0) tags.push(`${wCount}w`);
      if (cCount > 0) tags.push(`${cCount}c`);
      const lbl = tags.length > 0 ? `${c.name} (${tags.join(', ')})` : c.name;
      patSel.add(new Option(lbl, c.id));
    });
    patSel.value = (combatants || []).some((c) => c.id === s.patientId) ? s.patientId : '';
  }

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('clin-patient-name', s.patientName);
  setField('clin-procedure', s.procedure);
  setField('clin-amp-limb', s.amputationLimbKey);
  setField('clin-facility', s.facilityTier);
  setField('clin-anesthesia', s.anesthesia);
  setField('clin-blood', s.bloodSupport);
  setField('clin-antibiotics', s.antibiotics);
  setField('clin-team', s.teamSize);
  setField('clin-skill', s.clinicianSkill);
  setField('clin-shock', s.patientShockClass);
  setField('clin-temp', s.patientCoreTempC);
  setField('clin-int-bleed', s.internalBleedMlSec);
  setField('clin-ext-bleed', s.externalBleedMlSec);
  setField('clin-pneumo', s.pneumoSeverity);
  setField('clin-burn-tbsa', s.burnTbsaPct);
  setField('clin-retained', s.hasRetainedProjectile);
  setField('clin-sepsis', s.hasWoundSepsis);
  setField('clin-cardiac', s.hasCardiacDamage);
  setField('clin-disease', s.diseaseKey);
  setField('clin-disease-sev', s.diseaseSeverity);
  setField('clin-diagnostic', s.diagnosticTier);
  setField('clin-therapy', s.therapyTier);
  setField('clin-onset-hrs', s.onsetDelayHours);
  setField('clin-endurance', s.patientEndurance);
  setField('clin-dehydr', s.patientDehydrationPct);
  setField('clin-rad-gy', s.patientRadiationGy);

  document.getElementById('clin-amp-limb-row')?.classList.toggle('hidden', isDisease || s.procedure !== 'emergency_amputation');

  const out = evaluateClinicalScenario(s);
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  const badgeEl = document.getElementById('clin-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  const leftTitle = document.getElementById('clin-left-group-title');
  if (leftTitle) leftTitle.textContent = isDisease ? 'Diagnosis, Therapy & Facility' : 'Procedure, Facility & Surgical Team';

  const c1Title = document.getElementById('clin-card1-title');
  if (c1Title) c1Title.textContent = isDisease ? 'Cure / Stabilization Odds' : 'Procedure Success & Window';

  const c2Title = document.getElementById('clin-card2-title');
  if (c2Title) c2Title.textContent = isDisease ? 'Mortality & Contagion Risk' : 'Peri-Op Mortality & Sepsis';

  const c3Title = document.getElementById('clin-card3-title');
  if (c3Title) c3Title.textContent = isDisease ? 'Administer Treatment (d100)' : 'Execute Procedure (d100)';

  const rollBtn = document.getElementById('btn-clin-roll');
  if (rollBtn) rollBtn.textContent = isDisease ? 'Treat Condition' : 'Run Procedure';

  const sumLbl = document.getElementById('clin-summary-label');
  if (sumLbl) {
    if (isDisease) {
      const disSpec = CLINICAL_DISEASE_PROFILES[s.diseaseKey];
      sumLbl.textContent = `${s.patientName} • ${disSpec?.label || s.diseaseKey} (${s.diseaseSeverity}) • ~${out.durationMin} min`;
    } else {
      const procSpec = CLINICAL_PROCEDURES[s.procedure];
      sumLbl.textContent = `${s.patientName} • ${procSpec?.label || s.procedure} • ~${out.durationMin} min`;
    }
  }

  const triadEl = document.getElementById('clin-triad-flags');
  if (triadEl) {
    if (isDisease) {
      triadEl.textContent = out.therapyMatchLabel || 'Supportive Care';
      triadEl.style.color = out.therapyMatchLabel?.includes('MISMATCH')
        ? '#ff6b6b'
        : out.therapyMatchLabel?.includes('First-Line')
          ? '#3fb950'
          : '#fde047';
    } else {
      triadEl.textContent = out.lethalTriadActive
        ? 'LETHAL TRIAD ACTIVE'
        : s.patientShockClass >= 3
          ? `ATLS Class ${s.patientShockClass} Shock`
          : s.patientCoreTempC < 35.0
            ? `Hypothermia (${s.patientCoreTempC.toFixed(1)}°C)`
            : 'Hemodynamically Compensated';
      triadEl.style.color = out.lethalTriadActive || s.patientShockClass >= 3
        ? '#ff6b6b'
        : s.patientCoreTempC < 35.0
          ? '#fde047'
          : '#3fb950';
    }
  }

  const fillEl = document.getElementById('clin-odds-fill');
  if (fillEl) {
    fillEl.style.width = `${Math.min(100, Math.max(4, out.chancePct))}%`;
    fillEl.style.backgroundColor = out.chancePct >= 70 ? '#3fb950' : out.chancePct >= 45 ? '#d99b38' : '#d9534f';
  }

  const noteEl = document.getElementById('clin-case-note');
  if (noteEl) {
    const fallbackDesc = isDisease ? CLINICAL_DISEASE_PROFILES[s.diseaseKey]?.desc : CLINICAL_PROCEDURES[s.procedure]?.desc;
    noteEl.textContent = s.notes || fallbackDesc || '—';
  }

  // Card 1: Success & Window
  const pctEl = document.getElementById('clin-out-pct');
  if (pctEl) {
    pctEl.textContent = isDisease ? `${out.chancePct}% Clinical Resolution` : `${out.chancePct}% Full Repair`;
    pctEl.style.color = out.chancePct >= 70 ? '#3fb950' : out.chancePct >= 45 ? '#fde047' : '#ff6b6b';
  }
  const timeEl = document.getElementById('clin-out-time');
  if (timeEl) {
    timeEl.textContent = `Care Time: ${out.durationMin} min • Recovery: ${out.recoveryDays}`;
  }
  const facEl = document.getElementById('clin-out-factors');
  if (facEl) {
    facEl.textContent = out.factors.join(' • ');
  }

  // Card 2: Mortality & Sepsis / Contagion
  const riskEl = document.getElementById('clin-out-risk');
  if (riskEl) {
    riskEl.textContent = isDisease
      ? `${out.mortalityPct}% Treated (Untreated ${out.untreatedMortalityPct}%)`
      : `${out.mortalityPct}% Peri-Op Risk`;
    riskEl.style.color = out.mortalityPct <= 10 ? '#3fb950' : out.mortalityPct <= 28 ? '#fde047' : '#ff6b6b';
  }
  const sepEl = document.getElementById('clin-out-sepsis');
  if (sepEl) {
    sepEl.textContent = isDisease
      ? `Contagion: ${out.contagionNote} • Era: ${out.eraLabel.split(' (')[0]}`
      : `Post-Op Sepsis: ${out.postOpSepsisPct}% • Era: ${out.eraLabel.split(' (')[0]}`;
  }
  const warnEl = document.getElementById('clin-out-warnings');
  if (warnEl) {
    const defaultInfo = isDisease ? CLINICAL_DISEASE_PROFILES[s.diseaseKey]?.desc : CLINICAL_PROCEDURES[s.procedure]?.desc;
    warnEl.textContent = out.warnings.length > 0
      ? out.warnings.join(' | ')
      : (defaultInfo || 'No major contraindications flagged.');
    warnEl.style.color = out.warnings.length > 0 ? '#fde047' : '';
  }

  // Card 3: Execute & Apply -> Patient
  const tierEl = document.getElementById('clin-out-tier');
  if (tierEl) {
    if (s.lastRollOutcome) {
      const t = s.lastRollOutcome.tier;
      tierEl.textContent = isDisease
        ? (t === 'crit_success' ? 'CRIT CURE' : t === 'success' ? 'TREATED' : t === 'partial' ? 'STABILIZED' : t === 'crit_fail' ? 'ACUTE CRISIS' : 'FAILED')
        : (t === 'crit_success' ? 'CRIT SUCCESS' : t === 'success' ? 'SUCCESS' : t === 'partial' ? 'PARTIAL STABILIZE' : t === 'crit_fail' ? 'CRIT COMPLICATION' : 'FAILED');
      tierEl.style.color = s.lastRollOutcome.success ? '#3fb950' : s.lastRollOutcome.partial ? '#fde047' : '#ff6b6b';
    } else {
      tierEl.textContent = 'READY';
      tierEl.style.color = '#9aa7b8';
    }
  }
  const bandEl = document.getElementById('clin-out-band');
  if (bandEl) {
    bandEl.textContent = `Pass ≤ ${out.chancePct}% • Partial ${out.chancePct + 1}–${out.partialMax}%`;
  }

  const applyBtn = document.getElementById('btn-clin-apply-patient');
  if (applyBtn) {
    const hasLinkedPatient = Boolean(s.patientId && (combatants || []).some((c) => c.id === s.patientId));
    applyBtn.disabled = !hasLinkedPatient || !s.lastRollOutcome;
  }

  const rollResEl = document.getElementById('clin-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = s.lastRollOutcome.success ? '#3fb950' : s.lastRollOutcome.partial ? '#fde047' : '#ff6b6b';
    } else {
      rollResEl.textContent = isDisease
        ? 'Roll <= Resolution % to cure/downgrade condition; within +18% eases severity.'
        : 'Roll <= Success % for full repair; within +16% yields partial stabilization.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
