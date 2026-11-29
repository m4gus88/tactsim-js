import { loadSilhouetteSvg } from './loader.js';

export function formatClock(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = secs.toFixed(1).padStart(4, '0');
  return 'T+ ' + mm + ':' + ss + 's';
}

export function renderCombatantTracker(db, callbacks) {
  const listEl = document.getElementById('combatant-list');
  const matchupBadge = document.getElementById('active-matchup-label');
  const tpl = document.getElementById('tpl-combatant-card');

  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  matchupBadge.textContent = (shooter ? shooter.name : 'None') + ' → ' + (target ? target.name : 'None');

  listEl.replaceChildren();

  db.combatants.forEach((char) => {
    const weapon = db.weapons.find((w) => w.id === char.weaponId);
    const ammo = db.ammo.find((a) => a.id === char.ammoId);
    const isShooter = char.id === db.shooterId;
    const isTarget = char.id === db.targetId;

    const currentAct = char.actionQueue.at(0) || null;
    const remaining = currentAct ? Math.max(0, currentAct.duration - currentAct.elapsed) : 0;
    const pct = currentAct ? Math.min(100, (currentAct.elapsed / currentAct.duration) * 100) : 100;

    const frag = tpl.content.cloneNode(true);
    const card = frag.querySelector('.combatant-card');
    if (isShooter) card.classList.add('is-shooter');
    if (isTarget) card.classList.add('is-target');

    card.querySelector('.card-name').textContent = char.name;
    card.querySelector('.card-gear').textContent = (weapon ? weapon.name : 'Unarmed') + ' • ' + (ammo ? ammo.name : 'No Ammo');

    const postureSel = card.querySelector('.posture-select');
    postureSel.value = char.posture;
    postureSel.addEventListener('change', (e) => callbacks.onPostureChange(char.id, e.target.value));

    card.querySelector('.status-text').textContent = currentAct ? currentAct.label + ': ' + remaining.toFixed(1) + 's remaining' : 'Ready / Idle';
    card.querySelector('.queued-count').textContent = char.actionQueue.length > 1 ? '+' + (char.actionQueue.length - 1) + ' queued' : '';
    card.querySelector('.progress-fill').style.width = pct + '%';

    card.querySelector('.btn-add-act').addEventListener('click', () => callbacks.onOpenActionModal(char.id));

    const shooterBtn = card.querySelector('[data-role="shooter"]');
    const targetBtn = card.querySelector('[data-role="target"]');
    if (isShooter) shooterBtn.classList.add('active-shooter');
    if (isTarget) targetBtn.classList.add('active-target');
    shooterBtn.addEventListener('click', () => callbacks.onSelectRole('shooter', char.id));
    targetBtn.addEventListener('click', () => callbacks.onSelectRole('target', char.id));

    listEl.appendChild(frag);
  });
}

export function renderTimeline(db, callbacks) {
  const container = document.getElementById('timeline-swimlanes');
  const summary = document.getElementById('timeline-summary');
  const rowTpl = document.getElementById('tpl-swimlane-row');
  const chipTpl = document.getElementById('tpl-action-chip');

  const totalQueued = db.combatants.reduce((acc, c) => acc + c.actionQueue.length, 0);
  summary.textContent = totalQueued > 0 ? '(' + totalQueued + ' active/queued actions)' : '(No queued actions)';

  container.replaceChildren();

  db.combatants.forEach((char) => {
    const rowFrag = rowTpl.content.cloneNode(true);
    rowFrag.querySelector('.lane-name').textContent = char.name;
    rowFrag.querySelector('.btn-lane-add').addEventListener('click', () => callbacks.onOpenActionModal(char.id));

    const trackDiv = rowFrag.querySelector('.swimlane-track');
    if (char.actionQueue.length === 0) {
      const emptyMsg = document.createElement('span');
      emptyMsg.className = 'muted-text';
      emptyMsg.textContent = 'Idle — click + Add to queue an action';
      trackDiv.appendChild(emptyMsg);
    } else {
      char.actionQueue.forEach((act, idx) => {
        const rem = Math.max(0, act.duration - act.elapsed).toFixed(1);
        const chipFrag = chipTpl.content.cloneNode(true);
        const chip = chipFrag.querySelector('.action-chip');
        if (idx === 0) chip.classList.add('active-first');
        chip.querySelector('.chip-label').textContent = act.label + ' (' + rem + 's)';
        chip.addEventListener('click', () => callbacks.onRemoveAction(char.id, act.id));
        trackDiv.appendChild(chipFrag);
      });
    }

    container.appendChild(rowFrag);
  });
}
const ZONE_PRIORITY = [
  'Head / Cranium',
  'Neck',
  'Thorax (Center Mass)',
  'Thorax / Shoulders',
  'Upper Thorax / Shoulders',
  'Abdomen / Pelvis',
  'Pelvis / Legs',
  'Legs',
  'Legs (Crouched)',
  'Arms / Weapon'
];

function detectHitZoneFromSvg(svgEl, unscaledX, unscaledY) {
  const pt = new DOMPoint(unscaledX, unscaledY);

  const shapes = Array.from(svgEl.querySelectorAll('[data-zone]'));
  for (const zone of ZONE_PRIORITY) {
    for (const shape of shapes) {
      if (shape.getAttribute('data-zone') === zone && typeof shape.isPointInFill === 'function') {
        if (shape.isPointInFill(pt)) {
          return zone;
        }
      }
    }
  }
  return 'Miss';
}

export async function renderTargetSVG(coords, targetCombatant, aspect) {
  const container = document.getElementById('target-svg-container');
  const postureBadge = document.getElementById('target-posture-badge');
  const posture = targetCombatant ? targetCombatant.posture : 'Standing';
  const heightCm = targetCombatant ? targetCombatant.heightCm : 175;
  const scale = heightCm / 175;
  const viewAspect = aspect || 'front';

  postureBadge.textContent = posture + ' (' + heightCm + 'cm)';
  const safeX = Number.isFinite(coords.xCm) ? coords.xCm : 0;
  const safeY = Number.isFinite(coords.yCm) ? coords.yCm : 0;
  const maxOffset = Math.max(110, Math.abs(safeX) + 35, Math.abs(safeY) + 35);
  const halfSpan = Math.ceil(maxOffset / 50) * 50;
  const step = halfSpan <= 150 ? 50 : halfSpan <= 350 ? 100 : 250;

  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = document.createElementNS(NS, 'svg');
  svgEl.setAttribute('viewBox', (-halfSpan) + ' ' + (-halfSpan) + ' ' + (halfSpan * 2) + ' ' + (halfSpan * 2));

  const addEl = (tag, attrs) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, val]) => el.setAttribute(k, String(val)));
    svgEl.appendChild(el);
    return el;
  };

  for (let v = -halfSpan; v <= halfSpan; v += step) {
    const isAxis = v === 0;
    const stroke = isAxis ? '#4a5568' : '#1e2530';
    const width = isAxis ? 1.5 : 1;
    addEl('line', { x1: v, y1: -halfSpan, x2: v, y2: halfSpan, stroke, 'stroke-width': width });
    addEl('line', { x1: -halfSpan, y1: v, x2: halfSpan, y2: v, stroke, 'stroke-width': width });
    if (v !== 0 && Math.abs(v) < halfSpan) {
      const tx = addEl('text', { x: v, y: halfSpan - 6, fill: '#6e7681', 'font-size': halfSpan * 0.065, 'text-anchor': 'middle', 'font-family': 'monospace' });
      tx.textContent = String(v);
      const ty = addEl('text', { x: -halfSpan + 6, y: -v + 3, fill: '#6e7681', 'font-size': halfSpan * 0.065, 'text-anchor': 'start', 'font-family': 'monospace' });
      ty.textContent = String(v);
    }
  }

  const innerSvg = await loadSilhouetteSvg(posture, viewAspect);
  const g = addEl('g', { transform: 'scale(' + scale + ')', fill: '#3b4654', stroke: '#68788c', 'stroke-width': '1.2', opacity: '0.9' });
  g.innerHTML = innerSvg;

  addEl('circle', { cx: 0, cy: 0, r: halfSpan * 0.045, fill: 'none', stroke: '#8b949e', 'stroke-width': '1.2' });
  addEl('line', { x1: -halfSpan * 0.08, y1: 0, x2: halfSpan * 0.08, y2: 0, stroke: '#8b949e', 'stroke-width': '1.2' });
  addEl('line', { x1: 0, y1: -halfSpan * 0.08, x2: 0, y2: halfSpan * 0.08, stroke: '#8b949e', 'stroke-width': '1.2' });

  const halo = addEl('circle', { cx: safeX, cy: -safeY, r: halfSpan * 0.055, 'fill-opacity': '0.35' });
  const dot = addEl('circle', { cx: safeX, cy: -safeY, r: halfSpan * 0.025, stroke: '#fff', 'stroke-width': '1' });

  container.replaceChildren(svgEl);

  const hitZone = detectHitZoneFromSvg(svgEl, safeX / scale, -safeY / scale);
  const dotColor = hitZone !== 'Miss' ? '#ff4d4d' : '#f0ad4e';
  halo.setAttribute('fill', dotColor);
  dot.setAttribute('fill', dotColor);

  return hitZone;
}

export async function renderSimulationResults(result, sightMode, targetCombatant, targetAspect) {
  const coords = sightMode === 'zeroed' ? result.zeroedCoords : result.boreCoords;
  const hitZone = await renderTargetSVG(coords, targetCombatant, targetAspect);
  const fmtSign = (n, dec) => (n >= 0 ? '+' : '') + n.toFixed(dec === undefined ? 1 : dec);

  document.getElementById('res-coords').textContent = '(' + fmtSign(coords.xCm) + ', ' + fmtSign(coords.yCm) + ') cm';
  const zoneEl = document.getElementById('res-hit-zone');
  zoneEl.textContent = hitZone;
  zoneEl.style.color = hitZone === 'Miss' ? '#8b949e' : '#ff6b6b';

  document.getElementById('res-tof').textContent = result.timeOfFlight.toFixed(3) + ' s';
  document.getElementById('res-vel').textContent = result.impactVelocity.toFixed(1) + ' m/s';
  document.getElementById('res-energy').textContent = Math.round(result.impactEnergyJ) + ' J';
  document.getElementById('res-drop').textContent = fmtSign(result.verticalDropCm) + ' cm';
  document.getElementById('res-wind').textContent = fmtSign(result.windageDriftCm) + ' cm';
  document.getElementById('res-coriolis').textContent = fmtSign(result.coriolisHorizCm) + ' / ' + fmtSign(result.coriolisVertCm) + ' cm';
  document.getElementById('res-spin').textContent = fmtSign(result.spinDriftCm) + ' cm';
  document.getElementById('res-mach').textContent = 'Mach ' + result.terminalMach.toFixed(2);
  document.getElementById('res-angle').textContent = result.angleOfFallDeg.toFixed(2) + '°';
}

export function renderDataManager(db, activeTab, selectedId, callbacks) {
  const listEl = document.getElementById('modal-entry-list');
  const formEl = document.getElementById('modal-entry-form');

  const collection = db[activeTab];
  const currentItem = collection.find((item) => item.id === selectedId) || null;

  const newBtn = document.createElement('button');
  newBtn.className = 'btn btn-primary btn-sm';
  newBtn.textContent = '+ New Entry';
  newBtn.addEventListener('click', () => callbacks.onSelectEntry(null));
  listEl.replaceChildren(newBtn);

  collection.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = 'list-item-btn' + (item.id === selectedId ? ' selected' : '');
    btn.textContent = item.name;
    btn.addEventListener('click', () => callbacks.onSelectEntry(item.id));
    listEl.appendChild(btn);
  });

  const formTpl = document.getElementById('tpl-form-' + activeTab);
  const actionsTpl = document.getElementById('tpl-form-actions');
  formEl.replaceChildren(formTpl.content.cloneNode(true), actionsTpl.content.cloneNode(true));

  if (activeTab === 'characters') {
    const wpnSel = formEl.querySelector('[name="weaponId"]');
    const ammoSel = formEl.querySelector('[name="ammoId"]');
    db.weapons.forEach((w) => wpnSel.add(new Option(w.name, w.id)));
    db.ammo.forEach((a) => ammoSel.add(new Option(a.name, a.id)));
  }
  
  const defaults = {
    characters: { name: '', weaponId: db.weapons.at(0)?.id, ammoId: db.ammo.at(0)?.id, posture: 'Standing', heightCm: 175, massKg: 78, zeroRangeM: 100 },
    weapons: { name: '', sightHeightMm: 48, barrelTwistInches: 11.25, twistDirection: 'right', velocityModifierPct: 0 },
    ammo: { name: '', massGrains: 175, diameterMm: 7.82, lengthMm: 31.5, ballisticCoefficient: 0.505, dragModel: 'G1', muzzleVelocityMs: 790 },
    environments: { name: '', tempC: 15, pressureHpa: 1013, humidityPct: 50, windSpeedMs: 0, windDirDeg: 0, latitudeDeg: 45 }
  }[activeTab];

  const source = currentItem || defaults;
  Object.entries(source).forEach(([key, val]) => {
    const field = formEl.elements.namedItem(key);
    if (field && val !== undefined) field.value = val;
  });

  formEl.onsubmit = (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(formEl).entries());
    callbacks.onSaveEntry(activeTab, currentItem ? currentItem.id : null, data);
  };

  const delBtn = formEl.querySelector('#btn-dm-delete');
  if (!currentItem) {
    delBtn.remove();
  } else {
    delBtn.addEventListener('click', () => callbacks.onDeleteEntry(activeTab, currentItem.id));
  }
}
