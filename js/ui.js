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
const SVG_NS = 'http://www.w3.org/2000/svg';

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

const AIM_PRESET_ZONES = {
  center_mass: ['Thorax (Center Mass)', 'Thorax / Shoulders', 'Upper Thorax / Shoulders'],
  head: ['Head / Cranium'],
  neck: ['Neck', 'Head / Cranium'],
  pelvis: ['Abdomen / Pelvis', 'Pelvis / Legs', 'Upper Thorax / Shoulders']
};

const targetViewState = {
  svgEl: null,
  scale: 1,
  previewEl: null,
  renderSeq: 0
};

function roundTenth(value) {
  return Math.round(value * 10) / 10;
}

function fmtSigned(n, dec = 1) {
  return (n >= 0 ? '+' : '') + n.toFixed(dec);
}

function createSvgEl(tag, attrs, parent) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, val]) => el.setAttribute(k, String(val)));
  if (parent) parent.appendChild(el);
  return el;
}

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

function resolvePresetAimPointFromSvg(silhouetteLayer, preset, scale) {
  if (preset === 'origin') {
    return { xCm: 0, yCm: 0 };
  }

  const candidateZones = AIM_PRESET_ZONES[preset];
  if (!candidateZones) {
    return { xCm: 0, yCm: 0 };
  }

  const shapes = Array.from(silhouetteLayer.querySelectorAll('[data-zone]'));
  for (const zone of candidateZones) {
    const matching = shapes.filter((s) => s.getAttribute('data-zone') === zone);
    if (matching.length === 0) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    matching.forEach((shape) => {
      const box = shape.getBBox();
      minX = Math.min(minX, box.x);
      minY = Math.min(minY, box.y);
      maxX = Math.max(maxX, box.x + box.width);
      maxY = Math.max(maxY, box.y + box.height);
    });

    if (Number.isFinite(minX)) {
      return {
        xCm: roundTenth(((minX + maxX) / 2) * scale),
        yCm: roundTenth(-((minY + maxY) / 2) * scale)
      };
    }
  }

  return { xCm: 0, yCm: 0 };
}

function buildReticleGroup(parent, halfSpan, isPreview) {
  const stroke = isPreview ? 'rgba(56, 189, 248, 0.55)' : '#38bdf8';
  const strokeWidth = Math.max(1.2, halfSpan * 0.008);
  const gap = halfSpan * 0.016;
  const arm = halfSpan * 0.09;
  const ringR = halfSpan * 0.045;

  const groupAttrs = { 'pointer-events': 'none' };
  if (isPreview) {
    groupAttrs.display = 'none';
  }
  const g = createSvgEl('g', groupAttrs, parent);

  const ringAttrs = {
    cx: 0,
    cy: 0,
    r: ringR,
    fill: 'none',
    stroke,
    'stroke-width': strokeWidth
  };
  if (isPreview) {
    ringAttrs['stroke-dasharray'] = `${halfSpan * 0.02} ${halfSpan * 0.015}`;
  }
  createSvgEl('circle', ringAttrs, g);

  const segments = [
    [-arm, 0, -gap, 0],
    [gap, 0, arm, 0],
    [0, -arm, 0, -gap],
    [0, gap, 0, arm]
  ];
  segments.forEach(([x1, y1, x2, y2]) => {
    createSvgEl('line', { x1, y1, x2, y2, stroke, 'stroke-width': strokeWidth }, g);
  });

  if (!isPreview) {
    createSvgEl('circle', { cx: 0, cy: 0, r: Math.max(0.8, halfSpan * 0.007), fill: stroke }, g);
  }
  return g;
}

function clientPointToTargetCm(svgEl, clientX, clientY) {
  const ctm = svgEl.getScreenCTM();
  if (!ctm) return null;
  const svgPt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return {
    xCm: roundTenth(svgPt.x),
    yCm: roundTenth(-svgPt.y)
  };
}

export function bindTargetInteraction(onSelectAimPoint) {
  const container = document.getElementById('target-svg-container');
  const hoverEl = document.getElementById('target-hover-readout');
  if (!container) return;

  container.addEventListener('mousemove', (e) => {
    const { svgEl, scale, previewEl } = targetViewState;
    if (!svgEl) return;
    const pt = clientPointToTargetCm(svgEl, e.clientX, e.clientY);
    if (!pt) return;

    if (previewEl) {
      previewEl.setAttribute('transform', 'translate(' + pt.xCm + ' ' + (-pt.yCm) + ')');
      previewEl.removeAttribute('display');
    }
    if (hoverEl) {
      const zone = detectHitZoneFromSvg(svgEl, pt.xCm / scale, -pt.yCm / scale);
      hoverEl.textContent = 'Cursor: (' + fmtSigned(pt.xCm) + ', ' + fmtSigned(pt.yCm) + ') cm • ' + zone;
    }
  });

  container.addEventListener('mouseleave', () => {
    if (targetViewState.previewEl) {
      targetViewState.previewEl.setAttribute('display', 'none');
    }
    if (hoverEl) {
      hoverEl.textContent = 'Click target to set aim point';
    }
  });

  container.addEventListener('click', (e) => {
    const { svgEl } = targetViewState;
    if (!svgEl) return;
    const pt = clientPointToTargetCm(svgEl, e.clientX, e.clientY);
    if (!pt) return;
    onSelectAimPoint(pt.xCm, pt.yCm);
  });
}

export function syncAimControls(aimPoint) {
  const presetSel = document.getElementById('aim-preset-select');
  const xInput = document.getElementById('aim-x-input');
  const yInput = document.getElementById('aim-y-input');
  if (!aimPoint) return;

  if (presetSel) {
    presetSel.value = aimPoint.preset || 'center_mass';
  }
  if (xInput && document.activeElement !== xInput) {
    xInput.value = Number(aimPoint.xCm || 0).toFixed(1);
  }
  if (yInput && document.activeElement !== yInput) {
    yInput.value = Number(aimPoint.yCm || 0).toFixed(1);
  }
}

export async function renderTargetSVG(coords, targetCombatant, aspect, aimPoint) {
  const seq = ++targetViewState.renderSeq;
  const container = document.getElementById('target-svg-container');
  const postureBadge = document.getElementById('target-posture-badge');
  const posture = targetCombatant ? targetCombatant.posture : 'Standing';
  const heightCm = targetCombatant ? targetCombatant.heightCm : 175;
  const scale = heightCm / 175;
  const viewAspect = aspect || 'front';

  postureBadge.textContent = posture + ' (' + heightCm + 'cm)';

  const svgEl = document.createElementNS(SVG_NS, 'svg');
  const gridLayer = createSvgEl('g', {}, svgEl);
  const silhouetteLayer = createSvgEl(
    'g',
    { transform: 'scale(' + scale + ')', fill: '#3b4654', stroke: '#68788c', 'stroke-width': '1.2', opacity: '0.9' },
    svgEl
  );
  const overlayLayer = createSvgEl('g', {}, svgEl);

  const innerSvg = await loadSilhouetteSvg(posture, viewAspect);
  if (seq !== targetViewState.renderSeq) return null;
  silhouetteLayer.innerHTML = innerSvg;
  container.replaceChildren(svgEl);

  const resolvedAim = aimPoint && aimPoint.preset && aimPoint.preset !== 'custom'
    ? resolvePresetAimPointFromSvg(silhouetteLayer, aimPoint.preset, scale)
    : {
        xCm: aimPoint && Number.isFinite(aimPoint.xCm) ? aimPoint.xCm : 0,
        yCm: aimPoint && Number.isFinite(aimPoint.yCm) ? aimPoint.yCm : 0
      };

  const hasImpact = Boolean(coords && Number.isFinite(coords.xCm) && Number.isFinite(coords.yCm));
  const relX = hasImpact ? coords.xCm : 0;
  const relY = hasImpact ? coords.yCm : 0;
  const impactXCm = hasImpact ? resolvedAim.xCm + relX : null;
  const impactYCm = hasImpact ? resolvedAim.yCm + relY : null;

  const maxOffset = Math.max(
    110,
    Math.abs(resolvedAim.xCm) + 35,
    Math.abs(resolvedAim.yCm) + 35,
    hasImpact ? Math.abs(impactXCm) + 35 : 0,
    hasImpact ? Math.abs(impactYCm) + 35 : 0
  );
  const halfSpan = Math.ceil(maxOffset / 50) * 50;
  const step = halfSpan <= 150 ? 50 : halfSpan <= 350 ? 100 : 250;
  svgEl.setAttribute('viewBox', (-halfSpan) + ' ' + (-halfSpan) + ' ' + (halfSpan * 2) + ' ' + (halfSpan * 2));

  for (let v = -halfSpan; v <= halfSpan; v += step) {
    const isAxis = v === 0;
    const stroke = isAxis ? '#374151' : '#1e2530';
    const width = isAxis ? 1.4 : 1;
    createSvgEl('line', { x1: v, y1: -halfSpan, x2: v, y2: halfSpan, stroke, 'stroke-width': width }, gridLayer);
    createSvgEl('line', { x1: -halfSpan, y1: v, x2: halfSpan, y2: v, stroke, 'stroke-width': width }, gridLayer);
    if (v !== 0 && Math.abs(v) < halfSpan) {
      const tx = createSvgEl('text', {
        x: v,
        y: halfSpan - 6,
        fill: '#6e7681',
        'font-size': halfSpan * 0.065,
        'text-anchor': 'middle',
        'font-family': 'monospace'
      }, gridLayer);
      tx.textContent = String(v);
      const ty = createSvgEl('text', {
        x: -halfSpan + 6,
        y: -v + 3,
        fill: '#6e7681',
        'font-size': halfSpan * 0.065,
        'text-anchor': 'start',
        'font-family': 'monospace'
      }, gridLayer);
      ty.textContent = String(v);
    }
  }

  if (hasImpact && Math.hypot(relX, relY) > 2) {
    createSvgEl('line', {
      x1: resolvedAim.xCm,
      y1: -resolvedAim.yCm,
      x2: impactXCm,
      y2: -impactYCm,
      stroke: 'rgba(230, 237, 243, 0.25)',
      'stroke-width': Math.max(1, halfSpan * 0.006),
      'stroke-dasharray': `${halfSpan * 0.02} ${halfSpan * 0.015}`,
      'pointer-events': 'none'
    }, overlayLayer);
  }

  const previewEl = buildReticleGroup(overlayLayer, halfSpan, true);
  const reticleEl = buildReticleGroup(overlayLayer, halfSpan, false);
  reticleEl.setAttribute('transform', 'translate(' + resolvedAim.xCm + ' ' + (-resolvedAim.yCm) + ')');

  let hitZone = null;
  if (hasImpact) {
    hitZone = detectHitZoneFromSvg(svgEl, impactXCm / scale, -impactYCm / scale);
    const dotColor = hitZone !== 'Miss' ? '#ff4d4d' : '#f0ad4e';
    createSvgEl('circle', {
      cx: impactXCm,
      cy: -impactYCm,
      r: halfSpan * 0.055,
      fill: dotColor,
      'fill-opacity': '0.35',
      'pointer-events': 'none'
    }, overlayLayer);
    createSvgEl('circle', {
      cx: impactXCm,
      cy: -impactYCm,
      r: halfSpan * 0.025,
      fill: dotColor,
      stroke: '#fff',
      'stroke-width': Math.max(1, halfSpan * 0.006),
      'pointer-events': 'none'
    }, overlayLayer);
  }

  targetViewState.svgEl = svgEl;
  targetViewState.scale = scale;
  targetViewState.previewEl = previewEl;

  return {
    hitZone,
    aimXCm: resolvedAim.xCm,
    aimYCm: resolvedAim.yCm,
    impactXCm,
    impactYCm
  };
}

export async function renderSimulationResults(result, sightMode, targetCombatant, targetAspect, aimPoint) {
  const coords = result ? (sightMode === 'zeroed' ? result.zeroedCoords : result.boreCoords) : null;
  const renderInfo = await renderTargetSVG(coords, targetCombatant, targetAspect, aimPoint);
  if (!renderInfo) return;

  if (aimPoint) {
    aimPoint.xCm = renderInfo.aimXCm;
    aimPoint.yCm = renderInfo.aimYCm;
    syncAimControls(aimPoint);
  }

  document.getElementById('res-aim').textContent =
    '(' + fmtSigned(renderInfo.aimXCm) + ', ' + fmtSigned(renderInfo.aimYCm) + ') cm';

  const zoneEl = document.getElementById('res-hit-zone');
  if (!result) {
    [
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
      'res-coriolis',
      'res-spin',
      'res-mach',
      'res-angle'
    ].forEach((id) => {
      document.getElementById(id).textContent = '—';
    });
    zoneEl.textContent = 'Ready';
    zoneEl.style.color = '#8b949e';
    return;
  }

  document.getElementById('res-coords').textContent =
    '(' + fmtSigned(coords.xCm) + ', ' + fmtSigned(coords.yCm) + ') cm';
  document.getElementById('res-impact-coords').textContent =
    '(' + fmtSigned(renderInfo.impactXCm) + ', ' + fmtSigned(renderInfo.impactYCm) + ') cm';

  zoneEl.textContent = renderInfo.hitZone;
  zoneEl.style.color = renderInfo.hitZone === 'Miss' ? '#8b949e' : '#ff6b6b';

  if (result.dispersion) {
    const d = result.dispersion;
    const s = d.shooter;
    document.getElementById('res-dispersion').textContent =
      d.totalMoa.radialMoa.toFixed(2) + ' MOA (' + d.linearCm.radialCm.toFixed(1) + ' cm)';
    document.getElementById('res-dispersion-detail').textContent =
      d.weapon.radialMoa.toFixed(2) + ' / ' + s.radialMoa.toFixed(2) + ' MOA';
    const rollTag = (s.isAutoRoll ? 'Auto ' : '') + s.d100Roll;
    const clkTag = (s.isAutoClock ? 'Auto ' : '') + s.clockLabel;
    document.getElementById('res-shooter-roll').textContent =
      'd100: ' + rollTag + ' @ ' + clkTag + ' (1σ ' + s.totalSigmaMoa.toFixed(2) + ' MOA)';
  } else {
    document.getElementById('res-dispersion').textContent = '—';
    document.getElementById('res-dispersion-detail').textContent = '—';
    document.getElementById('res-shooter-roll').textContent = '—';
  }

  if (result.internal) {
    const ib = result.internal;
    document.getElementById('res-muzzle-vel').textContent = ib.muzzleVelocityMs.toFixed(1) + ' m/s';
    document.getElementById('res-chamber-pressure').textContent =
      ib.peakPressureMpa.toFixed(1) + ' MPa (' + ib.propellantBurnPct.toFixed(1) + '%)';
    document.getElementById('res-muzzle-pressure').textContent = ib.muzzlePressureMpa.toFixed(1) + ' MPa';
  } else {
    document.getElementById('res-muzzle-vel').textContent = '—';
    document.getElementById('res-chamber-pressure').textContent = '—';
    document.getElementById('res-muzzle-pressure').textContent = '—';
  }

  document.getElementById('res-tof').textContent = result.timeOfFlight.toFixed(3) + ' s';
  document.getElementById('res-vel').textContent = result.impactVelocity.toFixed(1) + ' m/s';
  document.getElementById('res-energy').textContent = Math.round(result.impactEnergyJ) + ' J';
  document.getElementById('res-drop').textContent = fmtSigned(result.verticalDropCm) + ' cm';
  document.getElementById('res-wind').textContent = fmtSigned(result.windageDriftCm) + ' cm';
  document.getElementById('res-coriolis').textContent =
    fmtSigned(result.coriolisHorizCm) + ' / ' + fmtSigned(result.coriolisVertCm) + ' cm';
  document.getElementById('res-spin').textContent = fmtSigned(result.spinDriftCm) + ' cm';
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
    characters: { name: '', weaponId: db.weapons.at(0)?.id, ammoId: db.ammo.at(0)?.id, posture: 'Standing', heightCm: 175, massKg: 78, zeroRangeM: 50, skill: 5 },
    weapons: { name: '', sightHeightMm: 48, barrelLengthMm: 508, barrelTwistInches: 11.25, twistDirection: 'right', accuracyMoa: 2.0 },
    ammo: { name: '', massGrains: 175, diameterMm: 7.82, lengthMm: 31.5, ballisticCoefficient: 0.505, dragModel: 'G1', caseCapacityGrH2O: 54.0, propellantMassGrains: 44.0, propellantClass: 'medium_rifle' },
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
