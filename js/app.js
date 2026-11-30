import { loadPartials } from './loader.js';
import {
  loadDatabase,
  saveDatabase,
  resetDatabase,
  exportDatabaseToJson,
  importDatabaseFromFile
} from './data.js';
import { simulateExternalBallistics } from './ballistics.js';
import {
  formatClock,
  renderCombatantTracker,
  renderTimeline,
  renderSimulationResults,
  renderDataManager,
  bindTargetInteraction,
  syncAimControls
} from './ui.js';

let db = loadDatabase();
let lastSimResult = null;
let dmActiveTab = 'characters';
let dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;

function persistAndRefresh() {
  saveDatabase(db);
  document.getElementById('encounter-clock').textContent = formatClock(db.clock);

  renderCombatantTracker(db, {
    onPostureChange(charId, newPosture) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char) {
        char.posture = newPosture;
        lastSimResult = null;
        persistAndRefresh();
        refreshBallisticsView();
      }
    },
    onOpenActionModal(charId) {
      openActionModal(charId);
    },
    onSelectRole(role, charId) {
      if (role === 'shooter') db.shooterId = charId;
      if (role === 'target') db.targetId = charId;
      lastSimResult = null;
      persistAndRefresh();
      refreshBallisticsView();
    }
  });

  renderTimeline(db, {
    onOpenActionModal(charId) {
      openActionModal(charId);
    },
    onRemoveAction(charId, actionId) {
      const char = db.combatants.find((c) => c.id === charId);
      if (char) {
        char.actionQueue = char.actionQueue.filter((a) => a.id !== actionId);
        persistAndRefresh();
      }
    }
  });

  populateEnvironmentDropdown();
}

function populateEnvironmentDropdown() {
  const select = document.getElementById('env-preset-select');
  const currentVal = select.value;
  select.replaceChildren(new Option('Environment Presets...', ''));
  db.environments.forEach((e) => select.add(new Option(e.name, e.id)));
  select.value = currentVal;
}

function applyEnvironmentPreset(envId) {
  const env = db.environments.find((e) => e.id === envId);
  if (!env) return;
  document.getElementById('sim-temp').value = env.tempC;
  document.getElementById('sim-pressure').value = env.pressureHpa;
  document.getElementById('sim-humidity').value = env.humidityPct;
  document.getElementById('sim-wind-speed').value = env.windSpeedMs;
  document.getElementById('sim-wind-dir').value = env.windDirDeg;
  document.getElementById('sim-latitude').value = env.latitudeDeg;
  lastSimResult = null;
  refreshBallisticsView();
}

function advanceClock(deltaSeconds) {
  if (deltaSeconds <= 0) return;
  db.clock = Math.round((db.clock + deltaSeconds) * 10) / 10;

  db.combatants.forEach((char) => {
    let timeBudget = deltaSeconds;
    while (timeBudget > 0.0001 && char.actionQueue.length > 0) {
      const current = char.actionQueue.at(0);
      const rem = current.duration - current.elapsed;
      if (timeBudget >= rem - 0.0001) {
        timeBudget -= rem;
        char.actionQueue.shift();
      } else {
        current.elapsed = Math.round((current.elapsed + timeBudget) * 10) / 10;
        timeBudget = 0;
      }
    }
  });

  persistAndRefresh();
}

function advanceToNextEvent() {
  let minRemaining = Infinity;
  db.combatants.forEach((char) => {
    if (char.actionQueue.length > 0) {
      const rem = char.actionQueue.at(0).duration - char.actionQueue.at(0).elapsed;
      if (rem > 0 && rem < minRemaining) {
        minRemaining = rem;
      }
    }
  });

  if (minRemaining !== Infinity) {
    advanceClock(Math.round(minRemaining * 10) / 10);
  }
}

async function refreshBallisticsView() {
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  const ammo = shooter ? (db.ammo.find((a) => a.id === shooter.ammoId) || db.ammo.at(0)) : db.ammo.at(0);
  const target = db.combatants.find((c) => c.id === db.targetId) || null;
  await renderSimulationResults(lastSimResult, db.sightMode, target, db.targetAspect, db.aimPoint, ammo, db.showAnatomy);
  saveDatabase(db);
}

function syncTargetControls() {
  const aspectSelect = document.getElementById('target-aspect-select');
  if (aspectSelect) aspectSelect.value = db.targetAspect || 'front';

  const xrayBtn = document.getElementById('btn-toggle-xray');
  if (xrayBtn) xrayBtn.classList.toggle('active', Boolean(db.showAnatomy));

  const zeroedBtn = document.getElementById('btn-mode-zeroed');
  const boreBtn = document.getElementById('btn-mode-bore');
  if (zeroedBtn && boreBtn) {
    zeroedBtn.classList.toggle('active', db.sightMode !== 'bore');
    boreBtn.classList.toggle('active', db.sightMode === 'bore');
  }

  syncAimControls(db.aimPoint);
}

function resetSimulatorInputs() {
  document.querySelectorAll('.simulator-panel input').forEach((input) => {
    if (!['aim-x-input', 'aim-y-input'].includes(input.id)) {
      input.value = input.defaultValue;
    }
  });
  const envSelect = document.getElementById('env-preset-select');
  if (envSelect) envSelect.value = '';
  const clockSelect = document.getElementById('sim-clock-dir');
  if (clockSelect) clockSelect.value = 'random';
}

function runBallistics() {
  const shooter = db.combatants.find((c) => c.id === db.shooterId) || db.combatants.at(0);
  if (!shooter) return;

  const weapon = db.weapons.find((w) => w.id === shooter.weaponId) || db.weapons.at(0);
  const ammo = db.ammo.find((a) => a.id === shooter.ammoId) || db.ammo.at(0);
  if (!weapon || !ammo) return;

  const geometry = {
    rangeM: parseFloat(document.getElementById('sim-range').value) || 100,
    elevationDeg: parseFloat(document.getElementById('sim-elevation').value) || 0,
    azimuthDeg: parseFloat(document.getElementById('sim-azimuth').value) || 0,
    latitudeDeg: parseFloat(document.getElementById('sim-latitude').value) || 0
  };

  const environment = {
    tempC: parseFloat(document.getElementById('sim-temp').value) || 15,
    pressureHpa: parseFloat(document.getElementById('sim-pressure').value) || 1013,
    humidityPct: parseFloat(document.getElementById('sim-humidity').value) || 0,
    windSpeedMs: parseFloat(document.getElementById('sim-wind-speed').value) || 0,
    windDirDeg: parseFloat(document.getElementById('sim-wind-dir').value) || 0
  };

  const rawAimTime = parseFloat(document.getElementById('sim-aim-time').value);
  const rawD100 = parseFloat(document.getElementById('sim-d100').value);
  const clockVal = document.getElementById('sim-clock-dir').value;
  const parsedClock = parseInt(clockVal, 10);
  const shot = {
    aimTimeSec: Number.isFinite(rawAimTime) ? Math.max(0, rawAimTime) : 1.2,
    d100Roll: Number.isFinite(rawD100) ? rawD100 : null,
    clockHour: clockVal !== 'random' && Number.isFinite(parsedClock) ? parsedClock : null
  };

  lastSimResult = simulateExternalBallistics({ shooter, weapon, ammo, geometry, environment, shot });
  return refreshBallisticsView();
}

function openActionModal(charId) {
  const char = db.combatants.find((c) => c.id === charId);
  if (!char) return;
  document.getElementById('action-modal-title').textContent = 'Queue Action — ' + char.name;
  document.getElementById('action-combatant-id').value = charId;
  document.getElementById('action-preset').value = '';
  document.getElementById('action-label').value = '';
  document.getElementById('action-duration').value = '1.0';
  document.getElementById('action-modal').classList.remove('hidden');
}

function refreshDataManager() {
  renderDataManager(
    Object.assign({}, db, { characters: db.combatants }),
    dmActiveTab,
    dmSelectedId,
    {
      onSelectEntry(id) {
        dmSelectedId = id;
        refreshDataManager();
      },
      onSaveEntry(tab, existingId, formData) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        const id = existingId || (tab + '_' + Date.now());

        const entry = Object.assign({ id: id }, formData);
        Object.keys(entry).forEach((k) => {
          if (!['id', 'name', 'weaponId', 'ammoId', 'posture', 'twistDirection', 'dragModel', 'propellantClass', 'bulletType'].includes(k)) {
            entry[k] = parseFloat(entry[k]);
          }
        });

        if (targetKey === 'combatants') {
          const prev = db.combatants.find((c) => c.id === id);
          entry.actionQueue = prev ? prev.actionQueue : [];
        }

        if (existingId) {
          const idx = db[targetKey].findIndex((item) => item.id === existingId);
          if (idx !== -1) db[targetKey][idx] = entry;
        } else {
          db[targetKey].push(entry);
        }

        dmSelectedId = id;
        lastSimResult = null;
        persistAndRefresh();
        refreshDataManager();
        refreshBallisticsView();
      },
      onDeleteEntry(tab, id) {
        const targetKey = tab === 'characters' ? 'combatants' : tab;
        if (db[targetKey].length <= 1) {
          alert('At least one entry must remain in this category.');
          return;
        }
        db[targetKey] = db[targetKey].filter((item) => item.id !== id);
        if (db.shooterId === id) db.shooterId = db.combatants.at(0).id;
        if (db.targetId === id) db.targetId = db.combatants.at(0).id;
        dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;

        lastSimResult = null;
        persistAndRefresh();
        refreshDataManager();
        refreshBallisticsView();
      }
    }
  );
}

function bindEvents() {
  document.getElementById('btn-step-01').addEventListener('click', () => advanceClock(0.1));
  document.getElementById('btn-step-10').addEventListener('click', () => advanceClock(1.0));
  document.getElementById('btn-next-event').addEventListener('click', advanceToNextEvent);
  document.getElementById('btn-tl-step-01').addEventListener('click', () => advanceClock(0.1));
  document.getElementById('btn-tl-step-10').addEventListener('click', () => advanceClock(1.0));
  document.getElementById('btn-tl-next').addEventListener('click', advanceToNextEvent);

  document.getElementById('timeline-toggle-bar').addEventListener('click', () => {
    const drawer = document.getElementById('timeline-drawer');
    const chevron = document.getElementById('timeline-chevron');
    drawer.classList.toggle('collapsed');
    chevron.textContent = drawer.classList.contains('collapsed') ? '▲' : '▼';
  });

  document.getElementById('btn-simulate').addEventListener('click', runBallistics);
  document.getElementById('env-preset-select').addEventListener('change', (e) => {
    if (e.target.value) applyEnvironmentPreset(e.target.value);
  });

  syncTargetControls();

  const aspectSelect = document.getElementById('target-aspect-select');
  if (aspectSelect) {
    aspectSelect.addEventListener('change', (e) => {
      db.targetAspect = e.target.value;
      saveDatabase(db);
      refreshBallisticsView();
    });
  }

  const xrayBtn = document.getElementById('btn-toggle-xray');
  if (xrayBtn) {
    xrayBtn.addEventListener('click', () => {
      db.showAnatomy = !db.showAnatomy;
      xrayBtn.classList.toggle('active', db.showAnatomy);
      saveDatabase(db);
      refreshBallisticsView();
    });
  }

  const aimPresetSelect = document.getElementById('aim-preset-select');
  const aimXInput = document.getElementById('aim-x-input');
  const aimYInput = document.getElementById('aim-y-input');

  if (aimPresetSelect) {
    aimPresetSelect.addEventListener('change', (e) => {
      db.aimPoint.preset = e.target.value;
      lastSimResult = null;
      saveDatabase(db);
      refreshBallisticsView();
    });
  }

  const handleManualAimInput = () => {
    const xVal = parseFloat(aimXInput.value);
    const yVal = parseFloat(aimYInput.value);
    if (!Number.isFinite(xVal) || !Number.isFinite(yVal)) return;
    db.aimPoint = { preset: 'custom', xCm: xVal, yCm: yVal };
    if (aimPresetSelect) aimPresetSelect.value = 'custom';
    lastSimResult = null;
    saveDatabase(db);
    refreshBallisticsView();
  };

  if (aimXInput) aimXInput.addEventListener('input', handleManualAimInput);
  if (aimYInput) aimYInput.addEventListener('input', handleManualAimInput);

  bindTargetInteraction((xCm, yCm) => {
    db.aimPoint = { preset: 'custom', xCm, yCm };
    syncAimControls(db.aimPoint);
    lastSimResult = null;
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-mode-zeroed').addEventListener('click', (e) => {
    db.sightMode = 'zeroed';
    e.target.classList.add('active');
    document.getElementById('btn-mode-bore').classList.remove('active');
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-mode-bore').addEventListener('click', (e) => {
    db.sightMode = 'bore';
    e.target.classList.add('active');
    document.getElementById('btn-mode-zeroed').classList.remove('active');
    saveDatabase(db);
    refreshBallisticsView();
  });

  document.getElementById('btn-open-data').addEventListener('click', () => {
    dmActiveTab = 'characters';
    dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === dmActiveTab));
    refreshDataManager();
    document.getElementById('data-modal').classList.remove('hidden');
  });

  document.getElementById('btn-close-data').addEventListener('click', () => {
    document.getElementById('data-modal').classList.add('hidden');
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      dmActiveTab = btn.dataset.tab;
      const targetKey = dmActiveTab === 'characters' ? 'combatants' : dmActiveTab;
      dmSelectedId = db[targetKey].at(0) ? db[targetKey].at(0).id : null;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      refreshDataManager();
    });
  });

  document.getElementById('btn-close-action').addEventListener('click', () => {
    document.getElementById('action-modal').classList.add('hidden');
  });

  document.getElementById('action-preset').addEventListener('change', (e) => {
    if (!e.target.value) return;
    const parts = e.target.value.split('|');
    document.getElementById('action-label').value = parts.at(0);
    document.getElementById('action-duration').value = parts.at(1);
  });

  document.getElementById('action-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const charId = document.getElementById('action-combatant-id').value;
    const label = document.getElementById('action-label').value.trim();
    const duration = parseFloat(document.getElementById('action-duration').value);
    const char = db.combatants.find((c) => c.id === charId);
    if (char && label && duration > 0) {
      char.actionQueue.push({
        id: 'act_' + Date.now(),
        label: label,
        duration: duration,
        elapsed: 0.0
      });
      document.getElementById('action-modal').classList.add('hidden');
      persistAndRefresh();
    }
  });

  document.getElementById('btn-export-json').addEventListener('click', () => exportDatabaseToJson(db));
  document.getElementById('btn-import-json').addEventListener('click', () => {
    document.getElementById('file-import-input').click();
  });
  document.getElementById('btn-reset-defaults').addEventListener('click', () => {
    if (!confirm('Reset all combatants, gear, encounter clock, and simulator inputs to default values?')) {
      return;
    }
    db = resetDatabase();
    lastSimResult = null;
    dmSelectedId = db.combatants.at(0) ? db.combatants.at(0).id : null;
    resetSimulatorInputs();
    syncTargetControls();
    persistAndRefresh();
    refreshBallisticsView();
  });
  document.getElementById('file-import-input').addEventListener('change', async (e) => {
    const file = e.target.files.item(0);
    if (!file) return;
    try {
      db = await importDatabaseFromFile(file);
      lastSimResult = null;
      syncTargetControls();
      persistAndRefresh();
      refreshBallisticsView();
    } catch (err) {
      alert('Import failed: ' + err.message);
    }
    e.target.value = '';
  });
}

async function init() {
  await loadPartials([
    { url: 'partials/tracker.html', mountId: 'mount-tracker' },
    { url: 'partials/ballistics.html', mountId: 'mount-ballistics' },
    { url: 'partials/timeline.html', mountId: 'mount-timeline' },
    { url: 'partials/modals.html', mountId: 'mount-modals' }
  ]);

  bindEvents();
  persistAndRefresh();
  await refreshBallisticsView();
}

init();
