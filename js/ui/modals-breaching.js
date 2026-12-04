import { COVER_MATERIALS } from '../terminal.js';
import { OBS_LOCK_PRESETS } from '../cover-damage.js';
import {
  BREACH_ACTIVITY_MODES,
  BREACH_SCENARIO_PRESETS,
  BREACH_METHOD_PRESETS,
  BREACH_SWING_PRESETS,
  normalizeBreachingState,
  evaluateBreachingScenario
} from '../breaching.js';

let brSelectsPopulated = false;

function fillSelectFromMap(id, mapObj, extras = []) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  extras.forEach((ex) => el.add(new Option(ex.label, ex.value)));
  Object.entries(mapObj).forEach(([k, spec]) => {
    if (k === 'none') return;
    el.add(new Option(spec.label || k, k));
  });
}

function ensureBreachingSelectsPopulated() {
  if (brSelectsPopulated) return;
  if (!document.getElementById('br-mode')) return;
  fillSelectFromMap('br-mode', BREACH_ACTIVITY_MODES);
  fillSelectFromMap('br-preset', BREACH_SCENARIO_PRESETS, [{ value: 'custom', label: 'Custom / Map Obstacle' }]);
  fillSelectFromMap('br-swing', BREACH_SWING_PRESETS);
  fillSelectFromMap('br-material', COVER_MATERIALS);
  // Lock presets include 'none' cleanly
  const lockEl = document.getElementById('br-lock');
  if (lockEl && lockEl.options.length === 0) {
    Object.entries(OBS_LOCK_PRESETS).forEach(([k, spec]) => lockEl.add(new Option(spec.label, k)));
  }
  fillSelectFromMap('br-method', BREACH_METHOD_PRESETS);
  brSelectsPopulated = true;
}

export function populateBreachMapObstacleSelect(obstacles = [], selectedId = null) {
  const el = document.getElementById('br-map-obs');
  if (!el) return;
  el.replaceChildren();
  el.add(new Option('Standalone (No Map Link)', ''));
  (obstacles || []).forEach((obs) => {
    const tag = obs.obsKind === 'door' ? (obs.doorOpen ? 'Door Open' : 'Door') : 'Wall';
    const intTxt = `${Math.round(obs.integrityPct ?? 100)}%`;
    el.add(new Option(`${obs.label || obs.id} [${tag} • ${obs.material} ${obs.thicknessMm}mm • ${intTxt}]`, obs.id));
  });
  if (document.activeElement !== el) {
    el.value = selectedId && (obstacles || []).some((o) => o.id === selectedId) ? selectedId : '';
  }
}

export function readBreachingModalInputs(prevState = null, { presetChanged = false, modeChanged = false } = {}) {
  const base = normalizeBreachingState(prevState);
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
    const presetKey = valStr('br-preset', 'custom');
    const p = BREACH_SCENARIO_PRESETS[presetKey];
    if (p) {
      return normalizeBreachingState(Object.assign({}, base, {
        preset: p.key,
        mode: p.mode,
        targetName: p.targetName,
        notes: p.notes || '',
        obsKind: p.obsKind,
        doorSwing: p.doorSwing,
        material: p.material,
        thicknessMm: p.thicknessMm,
        lockState: p.lockState,
        method: p.method,
        chargeMassG: p.chargeMassG,
        integrityPct: 100,
        elapsedSec: 0,
        attempts: 0,
        d100Roll: null,
        lastRollOutcome: null
      }));
    }
  }

  const nextMode = valStr('br-mode', base.mode);
  const rawObsSel = document.getElementById('br-map-obs')?.value ?? '';
  const nextRaw = Object.assign({}, base, {
    mode: nextMode,
    preset: presetChanged ? valStr('br-preset', base.preset) : (modeChanged ? 'custom' : base.preset),
    linkedObstacleId: rawObsSel || null,
    targetName: valStr('br-name', base.targetName),
    obsKind: valStr('br-obs-kind', base.obsKind),
    doorSwing: valStr('br-swing', base.doorSwing),
    material: valStr('br-material', base.material),
    thicknessMm: valNum('br-thickness', base.thicknessMm),
    lockState: valStr('br-lock', base.lockState),
    integrityPct: valNum('br-integrity', base.integrityPct),
    barricadeExtra: valChk('br-barricade', base.barricadeExtra),
    method: valStr('br-method', base.method),
    shotgunAngle45: valChk('br-shotgun-45', base.shotgunAngle45),
    chargeMassG: valNum('br-charge-g', base.chargeMassG),
    waterTamped: valChk('br-water-tamped', base.waterTamped),
    stackCoverDistM: valNum('br-stack-dist', base.stackCoverDistM),
    stackBehindWall: valChk('br-stack-cover', base.stackBehindWall),
    tightHallway: valChk('br-tight-hall', base.tightHallway),
    operatorSkill: valNum('br-skill', base.operatorSkill),
    strength: valNum('br-str', base.strength),
    agility: valNum('br-agi', base.agility),
    carriedKg: valNum('br-kit', base.carriedKg),
    fatiguePct: valNum('br-fatigue', base.fatiguePct),
    oneArmImpaired: valChk('br-one-arm', base.oneArmImpaired)
  });

  if (modeChanged) {
    if (nextMode === 'ballistic' && BREACH_METHOD_PRESETS[nextRaw.method]?.mode !== 'ballistic') nextRaw.method = 'shotgun_frangible';
    else if (nextMode === 'explosive' && BREACH_METHOD_PRESETS[nextRaw.method]?.mode !== 'explosive') nextRaw.method = 'det_cord_strip';
    else if (nextMode === 'structural_wall') nextRaw.method = 'sledge_wall_hole';
    else if (nextMode === 'mechanical' && BREACH_METHOD_PRESETS[nextRaw.method]?.mode !== 'mechanical') nextRaw.method = 'battering_ram';
    nextRaw.lastRollOutcome = null;
  }

  return normalizeBreachingState(nextRaw);
}

export function renderBreachingModal(rawState, operatorName = null, obstacles = [], environment = null) {
  ensureBreachingSelectsPopulated();
  const ev = evaluateBreachingScenario(rawState, environment);
  const s = ev.state;
  populateBreachMapObstacleSelect(obstacles, s.linkedObstacleId);

  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el && document.activeElement !== el) el.value = val;
  };
  const setChk = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.checked = Boolean(val);
  };

  setVal('br-mode', s.mode);
  setVal('br-preset', s.preset);
  setVal('br-name', s.targetName);
  setVal('br-obs-kind', s.obsKind);
  setVal('br-swing', s.doorSwing);
  setVal('br-material', s.material);
  setVal('br-thickness', s.thicknessMm);
  setVal('br-lock', s.lockState);
  setVal('br-integrity', Math.round(s.integrityPct));
  setChk('br-barricade', s.barricadeExtra);
  setVal('br-method', s.method);
  setChk('br-shotgun-45', s.shotgunAngle45);
  setVal('br-charge-g', s.chargeMassG);
  setChk('br-water-tamped', s.waterTamped);
  setVal('br-stack-dist', s.stackCoverDistM);
  setChk('br-stack-cover', s.stackBehindWall);
  setChk('br-tight-hall', s.tightHallway);
  setVal('br-skill', s.operatorSkill);
  setVal('br-str', s.strength);
  setVal('br-agi', s.agility);
  setVal('br-kit', s.carriedKg);
  setVal('br-fatigue', s.fatiguePct);
  setChk('br-one-arm', s.oneArmImpaired);

  const toggleHidden = (id, hide) => document.getElementById(id)?.classList.toggle('hidden', Boolean(hide));
  toggleHidden('br-swing-wrap', s.obsKind !== 'door');
  toggleHidden('br-lock-wrap', s.obsKind !== 'door');
  const isBallistic = ev.meth.mode === 'ballistic';
  const isExp = ev.meth.mode === 'explosive';
  toggleHidden('br-shotgun-angle-wrap', !isBallistic);
  toggleHidden('br-charge-g-wrap', !isExp);
  toggleHidden('br-water-tamped-wrap', !isExp);
  toggleHidden('br-stack-dist-wrap', !isExp);
  toggleHidden('br-stack-cover-wrap', !isExp);
  toggleHidden('br-tight-hall-wrap', isBallistic || isExp);

  const badge = document.getElementById('br-verdict-badge');
  if (badge) {
    badge.textContent = s.integrityPct <= 0 ? 'BREACHED!' : ev.verdict;
    badge.className = 'badge ' + (
      s.integrityPct <= 0 || ev.verdictTone === 'good'
        ? 'det-badge-good'
        : ev.verdictTone === 'bad'
          ? 'det-badge-bad'
          : 'det-badge-warn'
    );
  }

  const progLabel = document.getElementById('br-prog-label');
  if (progLabel) {
    progLabel.textContent = `${s.targetName} • Integrity ${Math.round(s.integrityPct)}% • Attempts ${s.attempts} • Elapsed ${s.elapsedSec.toFixed(1)}s`;
  }
  const progFill = document.getElementById('br-prog-fill');
  if (progFill) {
    progFill.style.width = `${Math.round(s.integrityPct)}%`;
    progFill.style.background = s.integrityPct <= 0
      ? 'linear-gradient(90deg, #16a34a, #22c55e)'
      : s.integrityPct <= 35
        ? 'linear-gradient(90deg, #dc2626, #f87171)'
        : 'linear-gradient(90deg, #d97706, #fbbf24)';
  }

  const flags = [];
  if (s.linkedObstacleId) flags.push('Linked Map Obstacle');
  if (s.obsKind === 'door' && s.doorSwing === 'outswing') flags.push('Outswing Stop');
  if (s.barricadeExtra) flags.push('Barricaded');
  if (isExp && ev.stackKpa >= 35) flags.push(`Stack Blast ${ev.stackKpa} kPa!`);
  if (s.integrityPct <= 0) flags.push('BREACHED');
  const flagsEl = document.getElementById('br-status-flags');
  if (flagsEl) {
    flagsEl.textContent = flags.length > 0 ? flags.join(' • ') : 'Intact Barrier';
    flagsEl.style.color = s.integrityPct <= 0 ? '#9be9a8' : (ev.verdictTone === 'bad' ? '#ff6b6b' : '#fde047');
  }

  const noteEl = document.getElementById('br-target-note');
  if (noteEl) {
    noteEl.textContent = ev.compatReason || s.notes || (operatorName ? `Active Operator: ${operatorName}` : '—');
  }

  document.getElementById('br-out-pct').textContent = `${ev.successPct}% (-${ev.integrityDmgPerHitPct}%/hit)`;
  document.getElementById('br-out-hits').textContent = `Est. Hits to Breach: ${ev.estHitsToBreach} (~${round1(ev.estHitsToBreach * ev.expectedStepSec)}s) • Noise: ~${ev.noiseDb1m} dB @ 1 m`;
  document.getElementById('br-out-energy').textContent = `Impulse/Energy: ${ev.strikeEnergyJ} J vs Barrier Budget ${ev.barrierStrengthJ} J`;

  const spallEl = document.getElementById('br-out-spall');
  if (spallEl) {
    spallEl.textContent = isExp
      ? `Stack Blast: ${ev.stackKpa} kPa @ ${s.stackCoverDistM} m`
      : `Back-Spall Risk: ${ev.spallRiskPct}%`;
    spallEl.style.color = (isExp && ev.stackKpa >= 35) || ev.spallRiskPct >= 30 ? '#ff6b6b' : '#9be9a8';
  }
  document.getElementById('br-out-msd').textContent = isExp
    ? `Safe Stack MSD: >= ${ev.safeMsdM} m (${s.stackBehindWall ? 'Behind Wall' : 'Exposed'})`
    : `Door Frame: ${ev.swing.label}`;
  document.getElementById('br-out-compat').textContent = `Trauma on Mishap: ${ev.traumaPreview.incapPct}% Incap (${ev.traumaPreview.label})`;

  const bandsEl = document.getElementById('br-out-bands');
  if (bandsEl) {
    const critLow = Math.max(5, Math.round(ev.successPct * 0.40));
    bandsEl.textContent = `Decisive <= ${critLow}% | Break <= ${ev.successPct}% | Hold > ${ev.successPct}%`;
  }

  const mapBtn = document.getElementById('btn-br-apply-map');
  if (mapBtn) mapBtn.disabled = !s.linkedObstacleId;
  const pullObsBtn = document.getElementById('btn-br-pull-obstacle');
  if (pullObsBtn) pullObsBtn.disabled = (obstacles || []).length === 0;

  const rollEl = document.getElementById('br-out-roll-result');
  if (rollEl) {
    rollEl.textContent = s.lastRollOutcome?.summary
      || (operatorName
        ? `Ready for ${operatorName}. Roll <= ${ev.successPct}% to breach ${s.targetName}.`
        : `Roll <= ${ev.successPct}% to breach ${s.targetName}.`);
  }
}

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

export function renderBreachingAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('br-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const fillBtn = document.getElementById('btn-br-ai-fill');
  if (fillBtn) {
    fillBtn.disabled = Boolean(busy);
    fillBtn.textContent = busy ? 'Querying...' : 'Autofill Barrier';
  }
  const st = document.getElementById('br-ai-status');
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
