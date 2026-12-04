import { computeEffectiveCapabilities, getActionSpeedForItem, getActionRemainingSec } from '../medical.js';
import {
  MOVE_PACE_PRESETS,
  computeCombatantMoveSpeedMs,
  isActionPausedByMovement,
  isMovementPausedByAction
} from '../movement.js';

export function renderTimeline(db, callbacks) {
  const container = document.getElementById('timeline-swimlanes');
  const summary = document.getElementById('timeline-summary');
  const rowTpl = document.getElementById('tpl-swimlane-row');
  const chipTpl = document.getElementById('tpl-action-chip');

  const flyingExplosives = (db.map?.activeExplosives || []).filter((e) => e.status !== 'detonated' && e.status !== 'dud');
  const flyingBullets = (db.map?.activeBullets || []).filter((b) => b.status === 'flying');
  const inFlightCount = flyingExplosives.length + flyingBullets.length;
  const totalActions = db.combatants.reduce((acc, c) => acc + c.actionQueue.length, 0);
  const totalMoves = db.combatants.reduce((acc, c) => acc + (Array.isArray(c.moveQueue) ? c.moveQueue.length : 0), 0);
  const totalQueued = totalActions + totalMoves;

  if (totalQueued > 0 && inFlightCount > 0) {
    summary.textContent = `(${totalActions} act, ${totalMoves} move queued, ${inFlightCount} in flight)`;
  } else if (totalQueued > 0) {
    summary.textContent = `(${totalActions} action${totalActions === 1 ? '' : 's'}, ${totalMoves} move${totalMoves === 1 ? '' : 's'} queued)`;
  } else if (inFlightCount > 0) {
    summary.textContent = '(' + inFlightCount + ' projectile' + (inFlightCount > 1 ? 's' : '') + ' in flight)';
  } else {
    summary.textContent = '(No queued actions)';
  }

  container.replaceChildren();

  db.combatants.forEach((char) => {
    const caps = computeEffectiveCapabilities(char, db);
    const moveQueue = Array.isArray(char.moveQueue) ? char.moveQueue : [];
    const firstMove = moveQueue.at(0) || null;
    const firstAct = char.actionQueue.at(0) || null;

    const rowFrag = rowTpl.content.cloneNode(true);
    const laneNameEl = rowFrag.querySelector('.lane-name');
    laneNameEl.textContent = char.name;
    laneNameEl.classList.toggle('is-selected', char.id === db.map?.selectedCombatantId);
    laneNameEl.addEventListener('click', () => callbacks.onSelectCombatant?.(char.id));
    rowFrag.querySelector('.btn-lane-add').addEventListener('click', () => callbacks.onOpenActionModal(char.id));
    rowFrag.querySelector('.btn-lane-add-move')?.addEventListener('click', () => callbacks.onOpenMoveModal?.(char.id));

    const decSubrow = rowFrag.querySelector('.swimlane-subrow-decision');
    const decTrackDiv = rowFrag.querySelector('.swimlane-track-decision');
    const dec = char.decision || null;
    if (decSubrow && decTrackDiv) {
      if (dec && (dec.duration || 0) > 0) {
        decSubrow.classList.remove('hidden');
        const decRem = Math.max(0, (dec.duration || 0) - (dec.elapsed || 0));
        const chipFrag = chipTpl.content.cloneNode(true);
        const chip = chipFrag.querySelector('.action-chip');
        chip.classList.add('is-decision', 'active-first');
        const dualTag = dec.isDualTrack ? ' • Dual-Track' : '';
        chip.querySelector('.chip-label').textContent = `${dec.label || 'Decide'} (${decRem.toFixed(2)}s • ${dec.domainLabel || 'General'} S${Number(dec.skillUsed || 0).toFixed(1)}${dualTag})`;
        chip.title = 'OODA Decision Gate — click to cancel / skip decision delay';
        chip.addEventListener('click', () => callbacks.onCancelDecision?.(char.id));
        decTrackDiv.appendChild(chipFrag);
      } else {
        decSubrow.classList.add('hidden');
      }
    }

    const actTrackDiv = rowFrag.querySelector('.swimlane-track-actions');
    if (char.actionQueue.length === 0) {
      const emptyMsg = document.createElement('span');
      emptyMsg.className = 'muted-text';
      emptyMsg.textContent = 'Idle';
      actTrackDiv.appendChild(emptyMsg);
    } else {
      char.actionQueue.forEach((act, idx) => {
        const baseRem = Math.max(0, act.duration - act.elapsed);
        const spd = getActionSpeedForItem(caps, act);
        const effSec = getActionRemainingSec(caps, act);
        const paused = idx === 0 && isActionPausedByMovement(act, firstMove);
        const waitingDec = idx === 0 && Boolean(dec);
        const chipFrag = chipTpl.content.cloneNode(true);
        const chip = chipFrag.querySelector('.action-chip');
        if (idx === 0 && !dec) chip.classList.add('active-first');
        if (paused || waitingDec) chip.classList.add('is-paused');
        chip.querySelector('.chip-label').textContent =
          act.label + ' (' + effSec.toFixed(1) + 's)' + (spd <= 0 ? ' [Blocked]' : '') + (paused ? ' [Paused]' : '') + (waitingDec ? ' [Waiting]' : '');
        chip.title = spd > 0
          ? `Click to remove • Actual clock ${effSec.toFixed(2)}s (base ${baseRem.toFixed(1)}s @ ${Math.round(spd * 100)}% speed)`
          : `Click to remove • Blocked (0% rate, base ${baseRem.toFixed(1)}s)`;
        chip.addEventListener('click', () => callbacks.onRemoveAction(char.id, act.id));
        actTrackDiv.appendChild(chipFrag);
      });
    }

    const mvTrackDiv = rowFrag.querySelector('.swimlane-track-move');
    if (mvTrackDiv) {
      if (moveQueue.length === 0) {
        const emptyMsg = document.createElement('span');
        emptyMsg.className = 'muted-text';
        emptyMsg.textContent = 'Stationary — use Queue Move tool or + Move';
        mvTrackDiv.appendChild(emptyMsg);
      } else {
        let prevX = char.pos?.xM || 0;
        let prevY = char.pos?.yM || 0;
        moveQueue.forEach((mv, idx) => {
          const paused = idx === 0 && (isMovementPausedByAction(mv, firstAct) || (mv.type === 'waypoint' && !caps.canMove));
          const waitingDec = idx === 0 && Boolean(dec);
          const chipFrag = chipTpl.content.cloneNode(true);
          const chip = chipFrag.querySelector('.action-chip');
          chip.classList.add('is-move-chip');
          if (idx === 0 && !dec) chip.classList.add('active-first');
          if (paused || waitingDec) chip.classList.add('is-paused');

          let labelTxt = mv.label || 'Move';
          if (mv.type === 'waypoint') {
            const paceLbl = MOVE_PACE_PRESETS[mv.pace]?.shortLabel || 'Move';
            const spdMs = computeCombatantMoveSpeedMs(char, mv.pace, caps, db.map?.terrainFeatures || []);
            const distM = Math.hypot((mv.targetX ?? prevX) - prevX, (mv.targetY ?? prevY) - prevY);
            const eta = spdMs > 0.05 ? (distM / spdMs).toFixed(1) + 's' : 'Blocked';
            labelTxt = `${paceLbl} → (${mv.targetX.toFixed(1)}, ${mv.targetY.toFixed(1)}) [${distM.toFixed(1)}m / ${eta}]`;
            prevX = mv.targetX;
            prevY = mv.targetY;
          } else {
            const baseRem = Math.max(0, (mv.duration || 0.5) - (mv.elapsed || 0));
            const domSpd = Math.max(0.2, caps.speedByDomain?.movement ?? caps.actionSpeedMult ?? 1.0);
            const effRem = baseRem / domSpd;
            labelTxt = `${mv.label} (${effRem.toFixed(1)}s)`;
            chip.title = `Click to remove • Actual clock ${effRem.toFixed(2)}s (base ${baseRem.toFixed(1)}s @ ${Math.round(domSpd * 100)}% move speed)`;
          }
          if (paused) labelTxt += ' [Paused]';
          if (waitingDec) labelTxt += ' [Waiting]';
          chip.querySelector('.chip-label').textContent = labelTxt;
          chip.addEventListener('click', () => callbacks.onRemoveMoveAction?.(char.id, mv.id));
          mvTrackDiv.appendChild(chipFrag);
        });
      }
    }

    container.appendChild(rowFrag);
  });

  if (inFlightCount > 0) {
    const rowFrag = rowTpl.content.cloneNode(true);
    rowFrag.querySelector('.lane-name').textContent = 'In-Flight Projectiles';
    rowFrag.querySelector('.btn-lane-add')?.classList.add('hidden');
    rowFrag.querySelector('.btn-lane-add-move')?.classList.add('hidden');
    rowFrag.querySelector('.swimlane-subrow-move')?.classList.add('hidden');
    const actTag = rowFrag.querySelector('.swimlane-tag');
    if (actTag) actTag.textContent = 'Flight';

    const trackDiv = rowFrag.querySelector('.swimlane-track-actions');
    flyingExplosives.forEach((exp) => {
      const rem = Math.max(0, (exp.fuseSec || 0) - (exp.elapsedSec || 0)).toFixed(1);
      const chipFrag = chipTpl.content.cloneNode(true);
      const chip = chipFrag.querySelector('.action-chip');
      chip.classList.add('is-grenade');
      const phase = exp.status === 'flying' ? 'Flying' : 'Armed';
      const shortName = (exp.name || 'Grenade').split(' (')[0];
      chip.querySelector('.chip-label').textContent = shortName + ' [' + phase + '] (T-' + rem + 's)';
      chip.addEventListener('click', () => callbacks.onRemoveExplosive?.(exp.id));
      trackDiv.appendChild(chipFrag);
    });
    flyingBullets.forEach((b) => {
      const rem = Math.max(0, (b.impactTimeSec || 0) - (b.elapsedSec || 0)).toFixed(2);
      const chipFrag = chipTpl.content.cloneNode(true);
      const chip = chipFrag.querySelector('.action-chip');
      chip.classList.add('is-bullet');
      const shortName = (b.label || 'Bullet').split(' (')[0];
      chip.querySelector('.chip-label').textContent = shortName + ' → ' + b.targetName + ' (T-' + rem + 's)';
      chip.addEventListener('click', () => callbacks.onRemoveBullet?.(b.id));
      trackDiv.appendChild(chipFrag);
    });

    container.appendChild(rowFrag);
  }
}
