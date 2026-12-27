import {
  HACK_TARGET_PRESETS,
  HACK_NETWORK_ISOLATIONS,
  HACK_PATCH_LEVELS,
  HACK_AUTH_DEFENSES,
  HACK_MONITORING_TIERS,
  HACK_PASSWORD_POLICIES,
  HACK_HASH_KDFS,
  HACK_ACCESS_VECTORS,
  HACK_METHOD_PRESETS,
  HACK_HARDWARE_RIGS,
  HACK_EXPLOIT_TIERS,
  normalizeHackingState,
  evaluateHackingScenario
} from '../hacking.js';

let hackingSelectsPopulated = false;

function fillSelectFromMap(id, mapObj) {
  const el = document.getElementById(id);
  if (!el || el.options.length > 0) return;
  Object.entries(mapObj).forEach(([k, spec]) => {
    el.add(new Option(spec.label || k, k));
  });
}

function ensureHackingSelectsPopulated() {
  if (hackingSelectsPopulated) return;
  if (!document.getElementById('hack-preset')) return;
  fillSelectFromMap('hack-preset', HACK_TARGET_PRESETS);
  fillSelectFromMap('hack-isolation', HACK_NETWORK_ISOLATIONS);
  fillSelectFromMap('hack-patch', HACK_PATCH_LEVELS);
  fillSelectFromMap('hack-auth', HACK_AUTH_DEFENSES);
  fillSelectFromMap('hack-monitoring', HACK_MONITORING_TIERS);
  fillSelectFromMap('hack-pass-policy', HACK_PASSWORD_POLICIES);
  fillSelectFromMap('hack-kdf', HACK_HASH_KDFS);
  fillSelectFromMap('hack-vector', HACK_ACCESS_VECTORS);
  fillSelectFromMap('hack-method', HACK_METHOD_PRESETS);
  fillSelectFromMap('hack-rig', HACK_HARDWARE_RIGS);
  fillSelectFromMap('hack-exploit', HACK_EXPLOIT_TIERS);
  hackingSelectsPopulated = true;
}

export function readHackingModalInputs(prevState = null, { presetChanged = false } = {}) {
  const base = normalizeHackingState(prevState);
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

  const chosenPreset = valStr('hack-preset', base.targetPreset);
  if (presetChanged && chosenPreset !== 'custom' && HACK_TARGET_PRESETS[chosenPreset]) {
    const p = HACK_TARGET_PRESETS[chosenPreset];
    return normalizeHackingState(Object.assign({}, base, {
      targetPreset: p.key,
      targetName: p.targetName,
      networkIsolation: p.networkIsolation,
      patchLevel: p.patchLevel,
      authDefense: p.authDefense,
      monitoringTier: p.monitoringTier,
      passwordPolicy: p.passwordPolicy,
      hashKdf: p.hashKdf,
      accessVector: p.recommendedVector || base.accessVector,
      method: p.recommendedMethod || base.method,
      progressPct: 0,
      alertPct: 0,
      accessLevel: 'none',
      lockoutActive: false,
      elapsedMin: 0,
      attempts: 0,
      notes: p.notes || '',
      lastRollOutcome: null
    }));
  }

  const next = normalizeHackingState(Object.assign({}, base, {
    targetPreset: chosenPreset,
    targetName: valStr('hack-name', base.targetName),
    networkIsolation: valStr('hack-isolation', base.networkIsolation),
    patchLevel: valStr('hack-patch', base.patchLevel),
    authDefense: valStr('hack-auth', base.authDefense),
    monitoringTier: valStr('hack-monitoring', base.monitoringTier),
    passwordPolicy: valStr('hack-pass-policy', base.passwordPolicy),
    hashKdf: valStr('hack-kdf', base.hashKdf),
    accessVector: valStr('hack-vector', base.accessVector),
    method: valStr('hack-method', base.method),
    hardwareRig: valStr('hack-rig', base.hardwareRig),
    exploitTier: valStr('hack-exploit', base.exploitTier),
    operatorSkill: valNum('hack-skill', base.operatorSkill),
    timeBudgetMin: valNum('hack-time-min', base.timeBudgetMin),
    hasInsideIntel: valChk('hack-inside-intel', base.hasInsideIntel),
    underFire: valChk('hack-under-fire', base.underFire)
  }));

  if (next.targetPreset !== 'custom' && HACK_TARGET_PRESETS[next.targetPreset]) {
    const p = HACK_TARGET_PRESETS[next.targetPreset];
    if (
      next.networkIsolation !== p.networkIsolation ||
      next.patchLevel !== p.patchLevel ||
      next.authDefense !== p.authDefense ||
      next.monitoringTier !== p.monitoringTier ||
      next.passwordPolicy !== p.passwordPolicy ||
      next.hashKdf !== p.hashKdf
    ) {
      next.targetPreset = 'custom';
    }
  }
  return next;
}

export function renderHackingAiState({ hasKey, model, statusMsg = '', statusKind = '', busy = false }) {
  const badge = document.getElementById('hack-ai-key-status');
  if (badge) {
    badge.textContent = hasKey ? `Key Ready (${model || 'gemini'})` : 'API Key Needed';
    badge.classList.toggle('is-ready', Boolean(hasKey));
  }
  const btnFill = document.getElementById('btn-hack-ai-fill');
  if (btnFill) {
    btnFill.disabled = Boolean(busy);
    btnFill.textContent = busy ? 'Analyzing...' : 'Autofill System';
  }
  const statusEl = document.getElementById('hack-ai-status');
  if (statusEl) {
    statusEl.textContent = statusMsg || '';
    statusEl.classList.toggle('hidden', !statusMsg);
    statusEl.classList.toggle('is-ok', statusKind === 'ok');
    statusEl.classList.toggle('is-err', statusKind === 'err');
  }
}

export function renderHackingModal(hackingState) {
  const modal = document.getElementById('hacking-modal');
  if (!modal) return null;
  ensureHackingSelectsPopulated();
  const s = normalizeHackingState(hackingState);

  const setField = (id, value) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (el.type === 'checkbox') el.checked = Boolean(value);
    else el.value = value === null || value === undefined ? '' : String(value);
  };

  setField('hack-preset', s.targetPreset);
  setField('hack-name', s.targetName);
  setField('hack-isolation', s.networkIsolation);
  setField('hack-patch', s.patchLevel);
  setField('hack-auth', s.authDefense);
  setField('hack-monitoring', s.monitoringTier);
  setField('hack-pass-policy', s.passwordPolicy);
  setField('hack-kdf', s.hashKdf);
  setField('hack-vector', s.accessVector);
  setField('hack-method', s.method);
  setField('hack-rig', s.hardwareRig);
  setField('hack-exploit', s.exploitTier);
  setField('hack-skill', s.operatorSkill);
  setField('hack-time-min', s.timeBudgetMin);
  setField('hack-inside-intel', s.hasInsideIntel);
  setField('hack-under-fire', s.underFire);

  const out = evaluateHackingScenario(s);
  const toneColor = (tone) => (tone === 'ok' ? '#3fb950' : tone === 'warn' ? '#fde047' : '#ff6b6b');

  // Header badge
  const badgeEl = document.getElementById('hack-verdict-badge');
  if (badgeEl) {
    badgeEl.textContent = out.verdict;
    badgeEl.style.color = toneColor(out.verdictTone);
  }

  // Dual Progress & Trace Strip
  const accessLabel = s.accessLevel === 'admin_root'
    ? 'ROOT / FULL CONTROL'
    : s.accessLevel === 'foothold'
      ? 'INITIAL FOOTHOLD'
      : 'NO ACCESS';

  const progLabel = document.getElementById('hack-prog-label');
  if (progLabel) {
    progLabel.textContent = `${s.targetName} • Progress ${s.progressPct}% • Elapsed ${s.elapsedMin} min (${s.attempts} step${s.attempts === 1 ? '' : 's'})`;
  }
  const accessFlags = document.getElementById('hack-access-flags');
  if (accessFlags) {
    accessFlags.textContent = `Access: ${accessLabel}`;
    accessFlags.style.color = s.accessLevel === 'admin_root'
      ? '#3fb950'
      : s.accessLevel === 'foothold'
        ? '#fde047'
        : '#9aa7b8';
  }
  const progFill = document.getElementById('hack-prog-fill');
  if (progFill) {
    progFill.style.width = `${Math.min(100, Math.max(0, s.progressPct))}%`;
    progFill.style.backgroundColor = s.accessLevel === 'admin_root'
      ? '#3fb950'
      : s.accessLevel === 'foothold'
        ? '#d99b38'
        : '#4e8cff';
  }

  const alertLabel = document.getElementById('hack-alert-label');
  if (alertLabel) {
    alertLabel.textContent = `SOC Alert / Trace: ${s.alertPct}%`;
  }
  const alertFlags = document.getElementById('hack-alert-flags');
  if (alertFlags) {
    alertFlags.textContent = s.lockoutActive
      ? 'LOCKOUT TRIGGERED'
      : s.alertPct >= 85
        ? 'ACTIVE CONTAINMENT'
        : s.alertPct >= 60
          ? 'SOC HUNTING (-12%)'
          : s.alertPct >= 25
            ? 'ANOMALIES LOGGED'
            : 'COVERT';
    alertFlags.style.color = s.lockoutActive || s.alertPct >= 60
      ? '#ff6b6b'
      : s.alertPct >= 25
        ? '#fde047'
        : '#3fb950';
  }
  const alertFill = document.getElementById('hack-alert-fill');
  if (alertFill) {
    alertFill.style.width = `${Math.min(100, Math.max(0, s.alertPct))}%`;
    alertFill.style.backgroundColor = s.alertPct >= 60 ? '#d9534f' : s.alertPct >= 25 ? '#d99b38' : '#3fb950';
  }

  const noteEl = document.getElementById('hack-system-note');
  if (noteEl) {
    const methSpec = HACK_METHOD_PRESETS[s.method];
    noteEl.textContent = s.notes || methSpec?.desc || '—';
  }

  // Card 1: Intrusion Odds & Hard Gates
  const pctEl = document.getElementById('hack-out-pct');
  if (pctEl) {
    pctEl.textContent = out.blockedReason ? 'BLOCKED (0%)' : `${out.chancePct}% Success`;
    pctEl.style.color = out.blockedReason
      ? '#ff6b6b'
      : out.chancePct >= 65
        ? '#3fb950'
        : out.chancePct >= 40
          ? '#fde047'
          : '#ff6b6b';
  }
  const stepEl = document.getElementById('hack-out-step');
  if (stepEl) {
    stepEl.textContent = HACK_METHOD_PRESETS[s.method]?.reducesAlert
      ? `Step: ${out.durationMin} min • Scrubs -24% to -38% Trace`
      : `Step: ${out.durationMin} min • Progress Gain: +${out.progressGainPct}%`;
  }
  const factorsEl = document.getElementById('hack-out-factors');
  if (factorsEl) {
    factorsEl.textContent = out.blockedReason || out.factors.join(' • ');
    factorsEl.style.color = out.blockedReason ? '#ff6b6b' : '';
  }

  // Card 2: Hash Cracking & SOC Trace
  const crackEl = document.getElementById('hack-out-crack');
  if (crackEl) {
    crackEl.textContent = out.crack.crackLabel;
    crackEl.style.color = out.crack.crackChanceModPct > 0
      ? '#3fb950'
      : out.crack.crackChanceModPct >= -15
        ? '#fde047'
        : '#ff6b6b';
  }
  const detEl = document.getElementById('hack-out-detect');
  if (detEl) {
    detEl.textContent = `SOC Detect Risk: ${out.detectPct}% • Entropy: ${out.crack.entropyBits} bits • ${out.crack.feasibility}`;
  }
  const methDescEl = document.getElementById('hack-out-method-desc');
  if (methDescEl) {
    methDescEl.textContent = HACK_METHOD_PRESETS[s.method]?.desc || '—';
  }

  // Card 3: Execute Intrusion Step
  const accEl = document.getElementById('hack-out-access');
  if (accEl) {
    accEl.textContent = s.lockoutActive ? 'LOCKED OUT' : accessLabel;
    accEl.style.color = s.lockoutActive
      ? '#ff6b6b'
      : s.accessLevel === 'admin_root'
        ? '#3fb950'
        : s.accessLevel === 'foothold'
          ? '#fde047'
          : '#9aa7b8';
  }
  const gateEl = document.getElementById('hack-out-gate');
  if (gateEl) {
    gateEl.textContent = out.blockedReason
      ? 'Action blocked — adjust vector, method, or reset session'
      : s.accessLevel === 'admin_root'
        ? 'Full admin / root access achieved (optional: scrub logs)'
        : s.accessLevel === 'foothold'
          ? 'Foothold established — Lateral Pivot / PrivEsc unlocked'
          : 'Reach 50% progress for Foothold, 100% for Root control';
  }

  const rollBtn = document.getElementById('btn-hack-roll');
  if (rollBtn) {
    rollBtn.disabled = Boolean(out.blockedReason);
  }

  const rollResEl = document.getElementById('hack-out-roll-result');
  if (rollResEl) {
    if (s.lastRollOutcome) {
      rollResEl.textContent = s.lastRollOutcome.summary;
      rollResEl.style.color = s.lastRollOutcome.blocked || !s.lastRollOutcome.success ? '#ff6b6b' : '#3fb950';
    } else {
      rollResEl.textContent = 'Roll <= Intrusion % to advance kill-chain; failures spike SOC Alert / Trace %.';
      rollResEl.style.color = '';
    }
  }

  return out;
}
