import {
  EOD_ACTIVITY_MODES,
  EOD_SCENARIO_PRESETS,
  EOD_TRIGGER_PRESETS,
  EOD_METHOD_PRESETS,
  EOD_WIRING_PRESETS,
  EOD_PPE_PRESETS,
  normalizeEodState,
  evaluateEodScenario
} from '../eod.js';

let eodSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureEodSelectsPopulated() {
  if (eodSelectsPopulated) return;
  if (!document.getElementById('eod-mode')) return;
  fillSelectFromMap('eod-mode', EOD_ACTIVITY_MODES);
  fillSelectFromMap('eod-preset', EOD_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom Device / UXO' }]);
  fillSelectFromMap('eod-trigger', EOD_TRIGGER_PRESETS);
  fillSelectFromMap('eod-wiring', EOD_WIRING_PRESETS);
  fillSelectFromMap('eod-method', EOD_METHOD_PRESETS);
  fillSelectFromMap('eod-ppe', EOD_PPE_PRESETS);
  eodSelectsPopulated = true;
}

export function readEodModalInputs(prevState = null, { presetChanged = false, modeChanged = false } = {}) {
  const base = normalizeEodState(prevState);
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

  if (presetChanged) {
    const presetKey = valStr('eod-preset', 'custom');
    const p = EOD_SCENARIO_PRESETS[presetKey];
    if (p) {
      return normalizeEodState(Object.assign({}, base, {
        preset: p.key,
        mode: p.mode,
        deviceName: p.deviceName,
        notes: p.notes || '',
        triggerType: p.triggerType,
        method: p.method,
        wiring: p.wiring,
        hasAntiHandling: p.hasAntiHandling,
        antiHandlingSpotted: false,
        diagnosticPct: 0,
        elapsedSec: 0,
        attempts: 0,
        fillerMassG: p.fillerMassG,
        caseMassG: p.caseMassG,
        tntEquiv: p.tntEquiv,
        gurneyConstMs: p.gurneyConstMs,
        wireTensionN: p.wireTensionN,
        triggerToleranceMm: p.triggerToleranceMm,
        corrodedPinned: p.corrodedPinned,
        concealedCamo: p.concealedCamo,
        d100Roll: null,
        lastRollOutcome: null
      }));
    }
  }

  const nextMode = valStr('eod-mode', base.mode);
  const nextRaw = Object.assign({}, base, {
    mode: nextMode,
    preset: presetChanged ? valStr('eod-preset', base.preset) : (modeChanged ? 'custom' : base.preset),
    deviceName: valStr('eod-name', base.deviceName),
    triggerType: valStr('eod-trigger', base.triggerType),
    wiring: valStr('eod-wiring', base.wiring),
    wireTensionN: valNum('eod-tension', base.wireTensionN),
    triggerToleranceMm: valNum('eod-tolerance', base.triggerToleranceMm),
    concealedCamo: valNum('eod-concealed', base.concealedCamo),
    hasAntiHandling: valChk('eod-anti-handling', base.hasAntiHandling),
    corrodedPinned: valChk('eod-corroded', base.corrodedPinned),
    method: valStr('eod-method', base.method),
    ppe: valStr('eod-ppe', base.ppe),
    standoffM: valNum('eod-standoff', base.standoffM),
    fillerMassG: valNum('eod-filler-g', base.fillerMassG),
    caseMassG: valNum('eod-case-g', base.caseMassG),
    tntEquiv: valNum('eod-tnt-eq', base.tntEquiv),
    gurneyConstMs: valNum('eod-gurney', base.gurneyConstMs),
    ecmActive: valChk('eod-ecm-active', base.ecmActive),
    operatorSkill: valNum('eod-skill', base.operatorSkill),
    agility: valNum('eod-agi', base.agility),
    hrBpm: valNum('eod-hr', base.hrBpm),
    coreTempC: valNum('eod-core-temp', base.coreTempC),
    fatiguePct: valNum('eod-fatigue', base.fatiguePct),
    dimLightPenalty: valChk('eod-dim-light', base.dimLightPenalty),
    oneArmImpaired: valChk('eod-one-arm', base.oneArmImpaired)
  });

  if (modeChanged) {
    nextRaw.lastRollOutcome = null;
  }

  return normalizeEodState(nextRaw);
}

export function renderEodModal(rawState, operatorName = null, environment = null) {
  ensureEodSelectsPopulated();
  const ev = evaluateEodScenario(rawState, environment);
  const s = ev.state;

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = val;
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setVal('eod-mode', s.mode);
  setVal('eod-preset', s.preset);
  setVal('eod-name', s.deviceName);
  setVal('eod-trigger', s.triggerType);
  setVal('eod-wiring', s.wiring);
  setVal('eod-tension', s.wireTensionN);
  setVal('eod-tolerance', s.triggerToleranceMm);
  setVal('eod-concealed', s.concealedCamo);
  setChk('eod-anti-handling', s.hasAntiHandling);
  setChk('eod-corroded', s.corrodedPinned);
  setVal('eod-method', s.method);
  setVal('eod-ppe', s.ppe);
  setVal('eod-standoff', s.standoffM);
  setVal('eod-filler-g', s.fillerMassG);
  setVal('eod-case-g', s.caseMassG);
  setVal('eod-tnt-eq', s.tntEquiv);
  setVal('eod-gurney', s.gurneyConstMs);
  setChk('eod-ecm-active', s.ecmActive);
  setVal('eod-skill', s.operatorSkill);
  setVal('eod-agi', s.agility);
  setVal('eod-hr', s.hrBpm);
  setVal('eod-core-temp', s.coreTempC.toFixed(1));
  setVal('eod-fatigue', s.fatiguePct);
  setChk('eod-dim-light', s.dimLightPenalty);
  setChk('eod-one-arm', s.oneArmImpaired);

  const badge = document.getElementById('eod-verdict-badge');
  if (badge) {
    badge.textContent = ev.verdict;
    badge.className = 'badge ' + (
      ev.verdictTone === 'good'
        ? 'det-badge-good'
        : ev.verdictTone === 'bad'
          ? 'det-badge-bad'
          : 'det-badge-warn'
    );
  }

  const progLabel = document.getElementById('eod-prog-label');
  if (progLabel) {
    progLabel.textContent = `${s.deviceName} • Diagnostics ${s.diagnosticPct}% • Elapsed ${s.elapsedSec.toFixed(1)}s • Standoff ${ev.effStandoff} m`;
  }
  const progFill = document.getElementById('eod-prog-fill');
  if (progFill) {
    progFill.style.width = `${s.diagnosticPct}%`;
    progFill.style.background = ev.instantTrapHazard
      ? 'linear-gradient(90deg, #dc2626, #f87171)'
      : s.diagnosticPct >= 100
        ? 'linear-gradient(90deg, #16a34a, #22c55e)'
        : 'linear-gradient(90deg, #b45309, #f59e0b)';
  }

  const flags = [];
  if (ev.instantTrapHazard) flags.push('CUT-WIRE SNAP HAZARD!');
  if (s.hasAntiHandling) flags.push(s.antiHandlingSpotted ? 'Secondary Switch Spotted' : 'Secondary Switch Unchecked');
  if (s.corrodedPinned) flags.push('Corroded Fuze');
  if (s.ecmActive || ev.meth.blocksRf) flags.push('ECM RF Active');
  const flagsEl = document.getElementById('eod-status-flags');
  if (flagsEl) {
    flagsEl.textContent = flags.length > 0 ? flags.join(' • ') : 'Nominal Inspection';
    flagsEl.style.color = ev.instantTrapHazard ? '#ff6b6b' : flags.length > 0 ? '#fde047' : '#9be9a8';
  }

  const noteEl = document.getElementById('eod-device-note');
  if (noteEl) {
    noteEl.textContent = ev.compatWarn || s.notes || (operatorName ? `Active Operator: ${operatorName}` : '—');
  }

  document.getElementById('eod-out-pct').textContent = `${ev.successPct}% (${ev.stepLabel})`;
  document.getElementById('eod-out-time').textContent = `Est. Time: ${ev.expectedStepSec.toFixed(0)}s • Slip Window ${s.triggerToleranceMm} mm • Tension ${s.wireTensionN} N`;
  document.getElementById('eod-out-motor').textContent = `Fine Motor Score: ${ev.fineMotorScore} (PPE -${ev.ppe.dexPen} • HR ${s.hrBpm} • Temp ${s.coreTempC.toFixed(1)} °C)`;

  const blastEl = document.getElementById('eod-out-blast');
  if (blastEl) {
    blastEl.textContent = `${ev.ppeKpaAtStandoff} kPa Eff @ ${ev.effStandoff} m (Raw ${ev.rawKpaAtStandoff} kPa)`;
    blastEl.style.color = ev.ppeKpaAtStandoff >= 110 ? '#ff6b6b' : ev.ppeKpaAtStandoff >= 35 ? '#fde047' : '#9be9a8';
  }
  document.getElementById('eod-out-radii').textContent =
    `Lethal R: ${ev.radii.lethalBlastRadiusM} m • Concuss R: ${ev.radii.concussionRadiusM} m • Safe BIP Evac: >= ${ev.safeFragEvacM} m`;
  document.getElementById('eod-out-compat').textContent =
    `TNT Eq: ${ev.radii.tntEqKg} kg • Gurney Frag Vel: ~${ev.radii.gurneyVelMs} m/s • Misfire Incap: ${ev.misfirePreview.incapPct}%`;

  const bandsEl = document.getElementById('eod-out-bands');
  if (bandsEl) {
    bandsEl.textContent = `Success <= ${ev.successPct}% | Snag ${ev.successPct + 1}–${ev.misfireAt}% | Misfire > ${ev.misfireAt}%`;
  }

  const rollEl = document.getElementById('eod-out-roll-result');
  if (rollEl) {
    rollEl.textContent = s.lastRollOutcome?.summary
      || (operatorName
        ? `Ready for ${operatorName}. Roll <= ${ev.successPct}% to execute ${ev.stepLabel}.`
        : `Roll <= ${ev.successPct}% to execute ${ev.stepLabel}.`);
  }
}

export function renderEodAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('eod-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const fillBtn = document.getElementById('btn-eod-ai-fill');
  if (fillBtn) {
    fillBtn.disabled = Boolean(busy);
    fillBtn.textContent = busy ? 'Querying...' : 'Autofill Device';
  }
  const st = document.getElementById('eod-ai-status');
  if (st) {
    if (!statusMsg) {
      st.classList.add('hidden');
      st.textContent = '';
    } else {
      st.classList.remove('hidden', 'is-ok', 'is-err');
      if (statusKind === 'ok') st.classList.add('is-ok');
      if (statusKind === 'err') st.classList.add('is-err');
      st.textContent = statusMsg;
    }
  }
}
