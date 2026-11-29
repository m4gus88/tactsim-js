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

  const shooter = db.combatants.find((c) => c.id === db.shooterId);
  const target = db.combatants.find((c) => c.id === db.targetId);
  matchupBadge.textContent = (shooter ? shooter.name : 'None') + ' → ' + (target ? target.name : 'None');

  listEl.innerHTML = '';

  db.combatants.forEach((char) => {
    const weapon = db.weapons.find((w) => w.id === char.weaponId);
    const ammo = db.ammo.find((a) => a.id === char.ammoId);
    const isShooter = char.id === db.shooterId;
    const isTarget = char.id === db.targetId;

    const currentAct = char.actionQueue.at(0) || null;
    const remaining = currentAct ? Math.max(0, currentAct.duration - currentAct.elapsed) : 0;
    const pct = currentAct ? Math.min(100, (currentAct.elapsed / currentAct.duration) * 100) : 100;

    const card = document.createElement('div');
    card.className = 'combatant-card' + (isShooter ? ' is-shooter' : '') + (isTarget ? ' is-target' : '');

    card.innerHTML = [
      '<div class="card-top">',
      '  <div>',
      '    <div class="card-name">' + char.name + '</div>',
      '    <div class="card-gear">' + (weapon ? weapon.name : 'Unarmed') + ' • ' + (ammo ? ammo.name : 'No Ammo') + '</div>',
      '  </div>',
      '  <select class="input-sm posture-select" data-id="' + char.id + '" title="Change Posture">',
      '    <option value="Standing"' + (char.posture === 'Standing' ? ' selected' : '') + '>Standing</option>',
      '    <option value="Crouched"' + (char.posture === 'Crouched' ? ' selected' : '') + '>Crouched</option>',
      '    <option value="Prone"' + (char.posture === 'Prone' ? ' selected' : '') + '>Prone</option>',
      '  </select>',
      '</div>',
      '<div class="card-action-status">',
      '  <span>' + (currentAct ? currentAct.label + ': ' + remaining.toFixed(1) + 's remaining' : 'Ready / Idle') + '</span>',
      '  <span>' + (char.actionQueue.length > 1 ? '+' + (char.actionQueue.length - 1) + ' queued' : '') + '</span>',
      '</div>',
      '<div class="progress-track">',
      '  <div class="progress-fill" style="width: ' + pct + '%"></div>',
      '</div>',
      '<div class="card-controls">',
      '  <button class="btn btn-sm btn-add-act" data-id="' + char.id + '">+ Action</button>',
      '  <div class="role-buttons">',
      '    <button class="btn btn-sm btn-role' + (isShooter ? ' active-shooter' : '') + '" data-role="shooter" data-id="' + char.id + '">Set Shooter</button>',
      '    <button class="btn btn-sm btn-role' + (isTarget ? ' active-target' : '') + '" data-role="target" data-id="' + char.id + '">Set Target</button>',
      '  </div>',
      '</div>'
    ].join('\n');

    card.querySelector('.posture-select').addEventListener('change', (e) => {
      callbacks.onPostureChange(char.id, e.target.value);
    });

    card.querySelector('.btn-add-act').addEventListener('click', () => {
      callbacks.onOpenActionModal(char.id);
    });

    card.querySelectorAll('.btn-role').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSelectRole(btn.dataset.role, char.id);
      });
    });

    listEl.appendChild(card);
  });
}

export function renderTimeline(db, callbacks) {
  const container = document.getElementById('timeline-swimlanes');
  const summary = document.getElementById('timeline-summary');

  const totalQueued = db.combatants.reduce((acc, c) => acc + c.actionQueue.length, 0);
  summary.textContent = totalQueued > 0 ? '(' + totalQueued + ' active/queued actions)' : '(No queued actions)';

  container.innerHTML = '';

  db.combatants.forEach((char) => {
    const row = document.createElement('div');
    row.className = 'swimlane-row';

    const labelDiv = document.createElement('div');
    labelDiv.className = 'swimlane-label';
    labelDiv.innerHTML = '<span>' + char.name + '</span><button class="btn btn-sm">+ Add</button>';
    labelDiv.querySelector('button').addEventListener('click', () => callbacks.onOpenActionModal(char.id));

    const trackDiv = document.createElement('div');
    trackDiv.className = 'swimlane-track';

    if (char.actionQueue.length === 0) {
      trackDiv.innerHTML = '<span class="muted-text">Idle — click + Add to queue an action</span>';
    } else {
      char.actionQueue.forEach((act, idx) => {
        const rem = Math.max(0, act.duration - act.elapsed).toFixed(1);
        const chip = document.createElement('div');
        chip.className = 'action-chip' + (idx === 0 ? ' active-first' : '');
        chip.title = 'Click to remove action';
        chip.innerHTML = '<span>' + act.label + ' (' + rem + 's)</span><strong>×</strong>';
        chip.addEventListener('click', () => callbacks.onRemoveAction(char.id, act.id));
        trackDiv.appendChild(chip);
      });
    }

    row.appendChild(labelDiv);
    row.appendChild(trackDiv);
    container.appendChild(row);
  });
}

function detectHitZone(xCm, yCm, posture, heightCm, aspect) {
  const scale = (heightCm || 175) / 175;
  const x = xCm / scale;
  const y = yCm / scale;
  const view = aspect || 'front';
  const wMult = view === 'side' ? 0.55 : view === 'oblique' ? 0.78 : 1.0;

  if (posture === 'Prone') {
    if (Math.hypot(x, y - 14) <= 10) return 'Head / Cranium';
    if (view === 'side') {
      if (x >= -14 && x <= 28 && y >= -10 && y <= 12) return 'Thorax / Shoulders';
      if (x > 28 && x <= 68 && y >= 0 && y <= 14) return 'Arms / Weapon';
      if (x >= -85 && x < -14 && y >= -10 && y <= 6) return 'Pelvis / Legs';
      return 'Miss';
    }
    if (Math.abs(x) <= 22 * wMult && y >= -12 && y <= 12) return 'Upper Thorax / Shoulders';
    if (Math.abs(x) <= 28 * wMult && y >= -18 && y < -12) return 'Arms / Weapon';
    return 'Miss';
  }

  if (posture === 'Crouched') {
    if (Math.hypot(x, y - 42) <= 10.5) return 'Head / Cranium';
    if (Math.abs(x) <= 6 * wMult && y > 28 && y < 33) return 'Neck';
    if (Math.abs(x) <= 17 * wMult && y >= 2 && y <= 28) return 'Thorax (Center Mass)';
    if (Math.abs(x) <= 15 * wMult && y >= -18 && y < 2) return 'Abdomen / Pelvis';
    if (view !== 'front' && x > 10 && x <= 48 && y >= 14 && y <= 30) return 'Arms / Weapon';
    if (Math.abs(x) <= 20 * wMult && y >= -60 && y < -18) return 'Legs (Crouched)';
    return 'Miss';
  }

  if (Math.hypot(x, y - 68) <= 10.5) return 'Head / Cranium';
  if (Math.abs(x) <= 6 * wMult && y > 52 && y < 58) return 'Neck';
  if (Math.abs(x) <= 18 * wMult && y >= 15 && y <= 52) return 'Thorax (Center Mass)';
  if (Math.abs(x) <= 16 * wMult && y >= -15 && y < 15) return 'Abdomen / Pelvis';
  if (view !== 'front' && x > 10 && x <= 52 && y >= 32 && y <= 48) return 'Arms / Weapon';
  if (Math.abs(x) <= 15 * wMult && y >= -105 && y < -15) return 'Legs';
  return 'Miss';
}

function buildSilhouettePaths(posture, aspect, scale) {
  const s = 'fill="#3b4654" stroke="#68788c" stroke-width="1.2" opacity="0.9"';
  const g = '<g transform="scale(' + scale + ')" ' + s + '>';
  if (posture === 'Standing') {
    if (aspect === 'side') return g + '<circle cx="2" cy="-68" r="10"/><rect x="-3" y="-58" width="8" height="7"/><path d="M -9 -51 L 10 -51 L 9 15 L -8 15 Z"/><path d="M 2 -47 L 28 -42 L 26 -35 L -2 -39 Z"/><rect x="-8" y="-44" width="66" height="4.5" rx="1" fill="#526071"/><rect x="8" y="-48" width="14" height="3.5" rx="1" fill="#526071"/><path d="M -6 15 L 4 15 L 14 105 L 4 105 Z"/><path d="M -8 15 L 1 15 L -10 105 L -19 105 Z"/></g>';
    if (aspect === 'oblique') return g + '<circle cx="1" cy="-68" r="10.2"/><rect x="-4" y="-58" width="9" height="7"/><path d="M -14 -51 L 14 -51 L 12 15 L -12 15 Z"/><path d="M -13 -48 L 18 -38 L 15 -31 L -15 -40 Z"/><path d="M 10 -48 L 24 -38 L 19 -32 L 6 -41 Z"/><rect x="-4" y="-43" width="46" height="4.5" rx="1" transform="rotate(8 10 -41)" fill="#526071"/><path d="M -11 15 L -1 15 L -5 105 L -14 105 Z"/><path d="M 2 15 L 12 15 L 16 105 L 6 105 Z"/></g>';
    return g + '<circle cx="0" cy="-68" r="10.5"/><rect x="-5" y="-58" width="10" height="7"/><path d="M -18 -51 L 18 -51 L 16 15 L -16 15 Z"/><path d="M -18 -49 L -24 -28 L -8 -34 L -6 -44 Z"/><path d="M 18 -49 L 23 -27 L 7 -34 L 6 -44 Z"/><rect x="-5" y="-44" width="10" height="14" rx="2" fill="#526071"/><circle cx="0" cy="-37" r="3.5" fill="#1b2128" stroke="#8b949e"/><rect x="-14.5" y="15" width="11" height="90" rx="3"/><rect x="3.5" y="15" width="11" height="90" rx="3"/></g>';
  }
  if (posture === 'Crouched') {
    if (aspect === 'side') return g + '<circle cx="4" cy="-42" r="10"/><rect x="-1" y="-32" width="8" height="6"/><path d="M -10 -26 L 9 -26 L 6 16 L -12 16 Z"/><path d="M 3 -23 L 28 -19 L 26 -13 L -1 -16 Z"/><rect x="-6" y="-21" width="64" height="4.5" rx="1" fill="#526071"/><path d="M -10 16 L 6 16 L 16 36 L 14 60 L 4 60 L 5 38 L -12 34 Z"/><path d="M -12 16 L -2 16 L -18 56 L 4 56 L 4 62 L -24 62 Z"/></g>';
    if (aspect === 'oblique') return g + '<circle cx="2" cy="-42" r="10.2"/><rect x="-3" y="-32" width="9" height="6"/><path d="M -14 -26 L 13 -26 L 11 18 L -13 18 Z"/><path d="M -12 -23 L 18 -15 L 15 -9 L -14 -17 Z"/><rect x="-4" y="-20" width="44" height="4.5" rx="1" transform="rotate(8 8 -18)" fill="#526071"/><rect x="-14" y="18" width="11" height="42" rx="4"/><rect x="2" y="18" width="12" height="36" rx="4"/></g>';
    return g + '<circle cx="0" cy="-42" r="10.5"/><rect x="-5" y="-32" width="10" height="6"/><path d="M -17 -26 L 17 -26 L 15 18 L -15 18 Z"/><path d="M -17 -24 L -23 -6 L -7 -12 L -5 -21 Z"/><path d="M 17 -24 L 22 -6 L 7 -12 L 5 -21 Z"/><rect x="-5" y="-21" width="10" height="13" rx="2" fill="#526071"/><circle cx="0" cy="-14.5" r="3.5" fill="#1b2128" stroke="#8b949e"/><rect x="-17" y="18" width="13" height="42" rx="4"/><rect x="4" y="18" width="13" height="42" rx="4"/></g>';
  }
  if (aspect === 'side') return g + '<path d="M -82 4 L -12 -4 L 18 -6 L 20 8 L -82 10 Z"/><circle cx="20" cy="-12" r="9.5"/><path d="M 14 -4 L 38 8 L 44 -4 L 26 -7 Z"/><rect x="12" y="-9" width="66" height="4" rx="1" fill="#526071"/></g>';
  if (aspect === 'oblique') return g + '<ellipse cx="-8" cy="4" rx="34" ry="11"/><circle cx="6" cy="-13" r="9.8"/><path d="M 2 -3 L 26 6 L 30 -3 L 14 -6 Z"/><rect x="2" y="-8" width="46" height="4" rx="1" transform="rotate(6 10 -6)" fill="#526071"/></g>';
  return g + '<ellipse cx="0" cy="4" rx="26" ry="12"/><circle cx="0" cy="-14" r="10"/><path d="M -22 6 L -12 14 L -4 0 Z"/><path d="M 22 6 L 12 14 L 4 0 Z"/><rect x="-4" y="-4" width="8" height="12" rx="2" fill="#526071"/><circle cx="0" cy="2" r="3.2" fill="#1b2128" stroke="#8b949e"/></g>';
}

export function renderTargetSVG(coords, targetCombatant, aspect) {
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

  let gridLines = '';
  for (let v = -halfSpan; v <= halfSpan; v += step) {
    const isAxis = v === 0;
    const stroke = isAxis ? '#4a5568' : '#1e2530';
    const width = isAxis ? 1.5 : 1;
    gridLines += '<line x1="' + v + '" y1="' + (-halfSpan) + '" x2="' + v + '" y2="' + halfSpan + '" stroke="' + stroke + '" stroke-width="' + width + '"/>';
    gridLines += '<line x1="' + (-halfSpan) + '" y1="' + v + '" x2="' + halfSpan + '" y2="' + v + '" stroke="' + stroke + '" stroke-width="' + width + '"/>';
    if (v !== 0 && Math.abs(v) < halfSpan) {
      gridLines += '<text x="' + v + '" y="' + (halfSpan - 6) + '" fill="#6e7681" font-size="' + (halfSpan * 0.065) + '" text-anchor="middle" font-family="monospace">' + v + '</text>';
      gridLines += '<text x="' + (-halfSpan + 6) + '" y="' + (-v + 3) + '" fill="#6e7681" font-size="' + (halfSpan * 0.065) + '" text-anchor="start" font-family="monospace">' + v + '</text>';
    }
  }

  const silhouetteSvg = buildSilhouettePaths(posture, viewAspect, scale);
  const hitZone = detectHitZone(safeX, safeY, posture, heightCm, viewAspect);
  const dotColor = hitZone !== 'Miss' ? '#ff4d4d' : '#f0ad4e';

  container.innerHTML = '<svg viewBox="' + (-halfSpan) + ' ' + (-halfSpan) + ' ' + (halfSpan * 2) + ' ' + (halfSpan * 2) + '">' +
    gridLines + silhouetteSvg +
    '<circle cx="0" cy="0" r="' + (halfSpan * 0.045) + '" fill="none" stroke="#8b949e" stroke-width="1.2"/>' +
    '<line x1="' + (-halfSpan * 0.08) + '" y1="0" x2="' + (halfSpan * 0.08) + '" y2="0" stroke="#8b949e" stroke-width="1.2"/>' +
    '<line x1="0" y1="' + (-halfSpan * 0.08) + '" x2="0" y2="' + (halfSpan * 0.08) + '" stroke="#8b949e" stroke-width="1.2"/>' +
    '<circle cx="' + safeX + '" cy="' + (-safeY) + '" r="' + (halfSpan * 0.055) + '" fill="' + dotColor + '" fill-opacity="0.35"/>' +
    '<circle cx="' + safeX + '" cy="' + (-safeY) + '" r="' + (halfSpan * 0.025) + '" fill="' + dotColor + '" stroke="#fff" stroke-width="1"/></svg>';
  return hitZone;
}

export function renderSimulationResults(result, sightMode, targetCombatant, targetAspect) {
  const coords = sightMode === 'zeroed' ? result.zeroedCoords : result.boreCoords;
  const hitZone = renderTargetSVG(coords, targetCombatant, targetAspect);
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

function buildFormButtons(hasExisting) {
  return [
    '<div class="form-actions">',
    '  <button type="submit" class="btn btn-primary">Save Entry</button>',
    hasExisting ? '  <button type="button" class="btn btn-danger" id="btn-dm-delete">Delete</button>' : '',
    '</div>'
  ].join('\n');
}

export function renderDataManager(db, activeTab, selectedId, callbacks) {
  const listEl = document.getElementById('modal-entry-list');
  const formEl = document.getElementById('modal-entry-form');

  const collection = db[activeTab];
  const currentItem = collection.find((item) => item.id === selectedId) || null;

  listEl.innerHTML = '<button class="btn btn-primary btn-sm" id="btn-dm-new">+ New Entry</button>';
  listEl.querySelector('#btn-dm-new').addEventListener('click', () => callbacks.onSelectEntry(null));

  collection.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = 'list-item-btn' + (item.id === selectedId ? ' selected' : '');
    btn.textContent = item.name;
    btn.addEventListener('click', () => callbacks.onSelectEntry(item.id));
    listEl.appendChild(btn);
  });

  if (activeTab === 'characters') {
    const wpnOptions = db.weapons
      .map((w) => '<option value="' + w.id + '"' + (currentItem && currentItem.weaponId === w.id ? ' selected' : '') + '>' + w.name + '</option>')
      .join('');
    const ammoOptions = db.ammo
      .map((a) => '<option value="' + a.id + '"' + (currentItem && currentItem.ammoId === a.id ? ' selected' : '') + '>' + a.name + '</option>')
      .join('');

    formEl.innerHTML = [
      '<div class="form-row"><label>Character Name</label><input name="name" required value="' + (currentItem ? currentItem.name : '') + '" /></div>',
      '<div class="form-row"><label>Equipped Weapon</label><select name="weaponId">' + wpnOptions + '</select></div>',
      '<div class="form-row"><label>Loaded Ammo</label><select name="ammoId">' + ammoOptions + '</select></div>',
      '<div class="form-row"><label>Default Posture</label><select name="posture">',
      '  <option value="Standing"' + (currentItem && currentItem.posture === 'Standing' ? ' selected' : '') + '>Standing</option>',
      '  <option value="Crouched"' + (currentItem && currentItem.posture === 'Crouched' ? ' selected' : '') + '>Crouched</option>',
      '  <option value="Prone"' + (currentItem && currentItem.posture === 'Prone' ? ' selected' : '') + '>Prone</option>',
      '</select></div>',
      '<div class="form-row"><label>Height (cm)</label><input type="number" name="heightCm" required value="' + (currentItem ? currentItem.heightCm : 175) + '" /></div>',
      '<div class="form-row"><label>Body Mass (kg)</label><input type="number" name="massKg" required value="' + (currentItem ? currentItem.massKg : 78) + '" /></div>',
      buildFormButtons(Boolean(currentItem))
    ].join('\n');
  } else if (activeTab === 'weapons') {
    formEl.innerHTML = [
      '<div class="form-row"><label>Weapon Name</label><input name="name" required value="' + (currentItem ? currentItem.name : '') + '" /></div>',
      '<div class="form-row"><label>Sight Height (mm)</label><input type="number" step="0.5" name="sightHeightMm" required value="' + (currentItem ? currentItem.sightHeightMm : 48) + '" /></div>',
      '<div class="form-row"><label>Barrel Twist (in)</label><input type="number" step="0.05" name="barrelTwistInches" required value="' + (currentItem ? currentItem.barrelTwistInches : 11.25) + '" /></div>',
      '<div class="form-row"><label>Twist Direction</label><select name="twistDirection">',
      '  <option value="right"' + (currentItem && currentItem.twistDirection === 'right' ? ' selected' : '') + '>Right-Hand</option>',
      '  <option value="left"' + (currentItem && currentItem.twistDirection === 'left' ? ' selected' : '') + '>Left-Hand</option>',
      '</select></div>',
      '<div class="form-row"><label>Velocity Mod (%)</label><input type="number" step="0.5" name="velocityModifierPct" required value="' + (currentItem ? currentItem.velocityModifierPct : 0) + '" /></div>',
      '<div class="form-row"><label>Zero Range (m)</label><input type="number" step="5" name="zeroRangeM" required value="' + (currentItem ? currentItem.zeroRangeM : 100) + '" /></div>',
      buildFormButtons(Boolean(currentItem))
    ].join('\n');
  } else if (activeTab === 'ammo') {
    formEl.innerHTML = [
      '<div class="form-row"><label>Cartridge Name</label><input name="name" required value="' + (currentItem ? currentItem.name : '') + '" /></div>',
      '<div class="form-row"><label>Bullet Mass (gr)</label><input type="number" step="0.1" name="massGrains" required value="' + (currentItem ? currentItem.massGrains : 175) + '" /></div>',
      '<div class="form-row"><label>Diameter (mm)</label><input type="number" step="0.01" name="diameterMm" required value="' + (currentItem ? currentItem.diameterMm : 7.82) + '" /></div>',
      '<div class="form-row"><label>Length (mm)</label><input type="number" step="0.1" name="lengthMm" required value="' + (currentItem ? currentItem.lengthMm : 31.5) + '" /></div>',
      '<div class="form-row"><label>Ballistic Coeff</label><input type="number" step="0.001" name="ballisticCoefficient" required value="' + (currentItem ? currentItem.ballisticCoefficient : 0.505) + '" /></div>',
      '<div class="form-row"><label>Drag Model</label><select name="dragModel">',
      '  <option value="G1"' + (currentItem && currentItem.dragModel === 'G1' ? ' selected' : '') + '>G1</option>',
      '  <option value="G7"' + (currentItem && currentItem.dragModel === 'G7' ? ' selected' : '') + '>G7</option>',
      '</select></div>',
      '<div class="form-row"><label>Muzzle Vel (m/s)</label><input type="number" step="1" name="muzzleVelocityMs" required value="' + (currentItem ? currentItem.muzzleVelocityMs : 790) + '" /></div>',
      buildFormButtons(Boolean(currentItem))
    ].join('\n');
  } else if (activeTab === 'environments') {
    formEl.innerHTML = [
      '<div class="form-row"><label>Preset Name</label><input name="name" required value="' + (currentItem ? currentItem.name : '') + '" /></div>',
      '<div class="form-row"><label>Temp (°C)</label><input type="number" step="0.5" name="tempC" required value="' + (currentItem ? currentItem.tempC : 15) + '" /></div>',
      '<div class="form-row"><label>Pressure (hPa)</label><input type="number" step="0.5" name="pressureHpa" required value="' + (currentItem ? currentItem.pressureHpa : 1013) + '" /></div>',
      '<div class="form-row"><label>Humidity (%)</label><input type="number" step="1" name="humidityPct" required value="' + (currentItem ? currentItem.humidityPct : 50) + '" /></div>',
      '<div class="form-row"><label>Wind Speed (m/s)</label><input type="number" step="0.1" name="windSpeedMs" required value="' + (currentItem ? currentItem.windSpeedMs : 0) + '" /></div>',
      '<div class="form-row"><label>Wind Dir (° From)</label><input type="number" step="1" name="windDirDeg" required value="' + (currentItem ? currentItem.windDirDeg : 0) + '" /></div>',
      '<div class="form-row"><label>Latitude (°)</label><input type="number" step="0.5" name="latitudeDeg" required value="' + (currentItem ? currentItem.latitudeDeg : 45) + '" /></div>',
      buildFormButtons(Boolean(currentItem))
    ].join('\n');
  }

  formEl.onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(formEl);
    const data = Object.fromEntries(fd.entries());
    callbacks.onSaveEntry(activeTab, currentItem ? currentItem.id : null, data);
  };

  const delBtn = formEl.querySelector('#btn-dm-delete');
  if (delBtn && currentItem) {
    delBtn.addEventListener('click', () => callbacks.onDeleteEntry(activeTab, currentItem.id));
  }
}
