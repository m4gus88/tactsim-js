import { computeEffectiveCapabilities, getActionSpeedForItem, getActionRemainingSec } from '../medical.js';
import {
  MOVE_PACE_PRESETS,
  computeCombatantMoveSpeedMs,
  isActionPausedByMovement,
  isMovementPausedByAction
} from '../movement.js';

function fmtClockShort(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s - mins * 60).toFixed(1).padStart(4, '0');
  return 'T+ ' + String(mins).padStart(2, '0') + ':' + rem + 's';
}

function makeCompletedChip(chipTpl, ev, extraClass, onDismiss) {
  const chipFrag = chipTpl.content.cloneNode(true);
  const chip = chipFrag.querySelector('.action-chip');
  chip.classList.add('is-completed');
  if (extraClass) chip.classList.add(extraClass);
  const suffix = ev.detail && ev.detail !== 'Completed' ? ` • ${ev.detail}` : '';
  chip.querySelector('.chip-label').textContent = `✓ ${ev.label}${suffix}`;
  chip.title = `Resolved @ ${fmtClockShort(ev.clockSec)} — click to dismiss highlight`;
  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    onDismiss?.();
  });
  return chipFrag;
}

export function renderTimeline(db, callbacks, tlState = {}) {
  const container = document.getElementById('timeline-swimlanes');
  const summary = document.getElementById('timeline-summary');
  const rowTpl = document.getElementById('tpl-swimlane-row');
  const chipTpl = document.getElementById('tpl-action-chip');
  const lastPill = document.getElementById('timeline-last-pill');
  const evStrip = document.getElementById('timeline-event-strip');
  const evTag = document.getElementById('tl-event-tag');
  const evItems = document.getElementById('tl-event-items');
  const evLogBtn = document.getElementById('btn-tl-event-log');
  const evClearBtn = document.getElementById('btn-tl-clear-events');
  const evLogEl = document.getElementById('timeline-event-log');
  const badgeTpl = document.getElementById('tpl-tl-event-badge');
  const logRowTpl = document.getElementById('tpl-tl-log-row');

  const lastStep = tlState?.lastStepEvents || null;
  const recentLog = Array.isArray(tlState?.recentEventLog) ? tlState.recentEventLog : [];
  const logOpen = Boolean(tlState?.eventLogOpen);
  const stripDismissed = Boolean(tlState?.eventStripDismissed);

  const flyingExplosives = (db.map?.activeExplosives || []).filter((e) => e.status !== 'detonated' && e.status !== 'dud');
  const flyingBullets = (db.map?.activeBullets || []).filter((b) => b.status === 'flying');
  const inFlightCount = flyingExplosives.length + flyingBullets.length;
  const totalActions = db.combatants.reduce((acc, c) => acc + c.actionQueue.length, 0);
  const totalMoves = db.combatants.reduce((acc, c) => acc + (Array.isArray(c.moveQueue) ? c.moveQueue.length : 0), 0);
  const totalQueued = totalActions + totalMoves;

  if (totalQueued > 0 && inFlightCount > 0) {
    summary.textContent = `(${totalActions} act, ${totalMoves} move, ${inFlightCount} flight)`;
  } else if (totalQueued > 0) {
    summary.textContent = `(${totalActions} act, ${totalMoves} move queued)`;
  } else if (inFlightCount > 0) {
    summary.textContent = `(${inFlightCount} projectile${inFlightCount > 1 ? 's' : ''} in flight)`;
  } else {
    summary.textContent = '(No queued actions)';
  }

  // Last-event pill (always visible in header bar, even when timeline drawer is collapsed)
  if (lastPill) {
    if (lastStep && Array.isArray(lastStep.events) && lastStep.events.length > 0) {
      lastPill.classList.remove('hidden');
      lastPill.classList.toggle('is-empty', Boolean(lastStep.empty));
      if (lastStep.empty) {
        lastPill.textContent = 'No pending events';
        lastPill.title = lastStep.events[0].detail || '';
      } else {
        const first = lastStep.events[0];
        const more = lastStep.events.length > 1 ? ` (+${lastStep.events.length - 1})` : '';
        lastPill.textContent = `${fmtClockShort(lastStep.clockSec)}: ${first.charName} ✓ ${first.label}${more}`;
        lastPill.title = lastStep.events.map((e) => `${e.charName}: ${e.label} (${e.detail})`).join('\n');
      }
    } else if (recentLog.length > 0) {
      const latest = recentLog[recentLog.length - 1];
      lastPill.classList.remove('hidden');
      lastPill.classList.add('is-empty');
      lastPill.textContent = `Last @ ${fmtClockShort(latest.clockSec)}: ${latest.charName} ✓ ${latest.label}`;
      lastPill.title = `${latest.charName}: ${latest.label} — ${latest.detail || ''}`;
    } else {
      lastPill.classList.add('hidden');
      lastPill.textContent = '';
    }
  }

  // Expanded drawer event strip + collapsible history log
  if (evStrip && evTag && evItems && badgeTpl) {
    const stepList = lastStep && !lastStep.empty ? (lastStep.events || []) : [];
    const showEmptyNotice = Boolean(lastStep?.empty);
    const displayEvents = stepList.length > 0
      ? stepList
      : (showEmptyNotice ? lastStep.events : (recentLog.length > 0 ? [recentLog[recentLog.length - 1]] : []));

    if (!stripDismissed && (displayEvents.length > 0 || recentLog.length > 0)) {
      evStrip.classList.remove('hidden');
      evTag.classList.toggle('is-empty', showEmptyNotice || (!lastStep && recentLog.length > 0));
      if (showEmptyNotice) {
        evTag.textContent = 'No Target';
      } else if (stepList.length > 0) {
        const verb = lastStep.trigger === 'next_event' ? 'Jumped' : 'Step';
        evTag.textContent = `${verb} +${Number(lastStep.dtSec || 0).toFixed(2)}s → ${fmtClockShort(lastStep.clockSec)}`;
      } else {
        evTag.textContent = `Last @ ${fmtClockShort(recentLog[recentLog.length - 1].clockSec)}`;
      }
      evItems.replaceChildren();
      displayEvents.forEach((ev) => {
        const bFrag = badgeTpl.content.cloneNode(true);
        const btn = bFrag.querySelector('.tl-event-badge');
        btn.querySelector('.tl-ev-actor').textContent = ev.charName || 'Event';
        btn.querySelector('.tl-ev-desc').textContent = ev.detail && ev.detail !== 'Completed'
          ? `${ev.label} • ${ev.detail}`
          : ev.label;
        btn.title = `${ev.charName}: ${ev.label}${ev.detail ? ' — ' + ev.detail : ''}`;
        if (ev.charId && ev.charId !== '__flight__') {
          btn.addEventListener('click', () => callbacks.onSelectCombatant?.(ev.charId));
        } else {
          btn.disabled = true;
        }
        evItems.appendChild(bFrag);
      });
    } else {
      evStrip.classList.add('hidden');
    }
  }

  if (evLogBtn) {
    evLogBtn.textContent = `History (${recentLog.length})`;
    evLogBtn.classList.toggle('active', logOpen);
    evLogBtn.onclick = () => callbacks.onToggleEventLog?.();
  }
  if (evClearBtn) {
    evClearBtn.onclick = () => callbacks.onDismissLastEvents?.();
  }
  if (evLogEl && logRowTpl) {
    evLogEl.classList.toggle('hidden', !logOpen || recentLog.length === 0);
    evLogEl.replaceChildren();
    if (logOpen && recentLog.length > 0) {
      recentLog.slice().reverse().forEach((ev) => {
        const lFrag = logRowTpl.content.cloneNode(true);
        lFrag.querySelector('.tl-log-time').textContent = fmtClockShort(ev.clockSec);
        lFrag.querySelector('.tl-log-actor').textContent = ev.charName || 'Timeline';
        lFrag.querySelector('.tl-log-label').textContent = ev.label || '';
        lFrag.querySelector('.tl-log-detail').textContent = ev.detail ? `— ${ev.detail}` : '';
        evLogEl.appendChild(lFrag);
      });
    }
  }

  const stepEvents = lastStep && !lastStep.empty && Array.isArray(lastStep.events) ? lastStep.events : [];
  const activeOnly = Boolean(db.uiPanels?.timelineActiveOnly);

  container.replaceChildren();
  let renderedRows = 0;

  db.combatants.forEach((char) => {
    const charEvents = stepEvents.filter((e) => e.charId === char.id);
    const decEvents = charEvents.filter((e) => e.track === 'decision');
    const actEvents = charEvents.filter((e) => e.track === 'action');
    const mvEvents = charEvents.filter((e) => e.track === 'move');

    const caps = computeEffectiveCapabilities(char, db);
    const moveQueue = Array.isArray(char.moveQueue) ? char.moveQueue : [];
    const firstMove = moveQueue.at(0) || null;
    const firstAct = char.actionQueue.at(0) || null;
    const hasActivity = Boolean(char.decision) || char.actionQueue.length > 0 || moveQueue.length > 0 || charEvents.length > 0;
    if (activeOnly && !hasActivity) return;
    renderedRows++;

    const rowFrag = rowTpl.content.cloneNode(true);
    const rowEl = rowFrag.querySelector('.swimlane-row');
    rowEl.classList.toggle('just-completed', charEvents.length > 0);

    const laneNameEl = rowFrag.querySelector('.lane-name');
    laneNameEl.textContent = char.name;
    laneNameEl.title = char.name;
    laneNameEl.classList.toggle('is-selected', char.id === db.map?.selectedCombatantId);
    laneNameEl.addEventListener('click', () => callbacks.onSelectCombatant?.(char.id));
    rowFrag.querySelector('.btn-lane-add').addEventListener('click', () => callbacks.onOpenActionModal(char.id));
    rowFrag.querySelector('.btn-lane-add-move')?.addEventListener('click', () => callbacks.onOpenMoveModal?.(char.id));

    const decSubrow = rowFrag.querySelector('.swimlane-subrow-decision');
    const decTrackDiv = rowFrag.querySelector('.swimlane-track-decision');
    const dec = char.decision || null;
    const reactBlocking = Boolean(firstAct?.meleeReaction);
    if (decSubrow && decTrackDiv) {
      if ((dec && (dec.duration || 0) > 0) || decEvents.length > 0) {
        decSubrow.classList.remove('hidden');
        decEvents.forEach((ev) => {
          decTrackDiv.appendChild(makeCompletedChip(chipTpl, ev, 'is-decision', callbacks.onDismissLastEvents));
        });
        if (dec && (dec.duration || 0) > 0) {
          const decRem = Math.max(0, (dec.duration || 0) - (dec.elapsed || 0));
          const chipFrag = chipTpl.content.cloneNode(true);
          const chip = chipFrag.querySelector('.action-chip');
          chip.classList.add('is-decision');
          if (reactBlocking) {
            chip.classList.add('is-paused');
          } else {
            chip.classList.add('active-first');
          }
          const dualTag = dec.isDualTrack ? ' • Dual-Track' : '';
          const delayTag = reactBlocking ? ' [Delayed]' : '';
          chip.querySelector('.chip-label').textContent = `${dec.label || 'Decide'} (${decRem.toFixed(2)}s • ${dec.domainLabel || 'General'} S${Number(dec.skillUsed || 0).toFixed(1)}${dualTag})${delayTag}`;
          chip.title = reactBlocking
            ? 'OODA Decision Gate — delayed while defending in front; resumes after defense'
            : 'OODA Decision Gate — click to cancel / skip decision delay';
          chip.addEventListener('click', () => callbacks.onCancelDecision?.(char.id));
          decTrackDiv.appendChild(chipFrag);
        }
      } else {
        decSubrow.classList.add('hidden');
      }
    }

    const actTrackDiv = rowFrag.querySelector('.swimlane-track-actions');
    actEvents.forEach((ev) => {
      actTrackDiv.appendChild(makeCompletedChip(chipTpl, ev, '', callbacks.onDismissLastEvents));
    });
    if (char.actionQueue.length === 0 && actEvents.length === 0) {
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
        const waitingDec = idx === 0 && Boolean(dec) && !act.meleeReaction;
        const delayedBehindReact = idx > 0 && reactBlocking;
        const chipFrag = chipTpl.content.cloneNode(true);
        const chip = chipFrag.querySelector('.action-chip');
        if (idx === 0 && (!dec || act.meleeReaction)) chip.classList.add('active-first');
        if (paused || waitingDec || delayedBehindReact) chip.classList.add('is-paused');
        chip.querySelector('.chip-label').textContent =
          act.label + ' (' + effSec.toFixed(1) + 's)' + (spd <= 0 ? ' [Blocked]' : '') + (paused ? ' [Paused]' : '') + (waitingDec ? ' [Waiting]' : '') + (delayedBehindReact ? ' [Delayed]' : '');
        chip.title = spd > 0
          ? `Click to remove • Actual clock ${effSec.toFixed(2)}s (base ${baseRem.toFixed(1)}s @ ${Math.round(spd * 100)}% speed)`
          : `Click to remove • Blocked (0% rate, base ${baseRem.toFixed(1)}s)`;
        chip.addEventListener('click', () => callbacks.onRemoveAction(char.id, act.id));
        actTrackDiv.appendChild(chipFrag);
      });
    }

    const mvSubrow = rowFrag.querySelector('.swimlane-subrow-move');
    const mvTrackDiv = rowFrag.querySelector('.swimlane-track-move');
    if (mvSubrow && mvTrackDiv) {
      if (moveQueue.length === 0 && mvEvents.length === 0) {
        mvSubrow.classList.add('hidden');
      } else {
        mvSubrow.classList.remove('hidden');
        mvEvents.forEach((ev) => {
          mvTrackDiv.appendChild(makeCompletedChip(chipTpl, ev, 'is-move-chip', callbacks.onDismissLastEvents));
        });
        let prevX = char.pos?.xM || 0;
        let prevY = char.pos?.yM || 0;
        moveQueue.forEach((mv, idx) => {
          const paused = idx === 0 && (reactBlocking || isMovementPausedByAction(mv, firstAct) || (mv.type === 'waypoint' && !caps.canMove));
          const waitingDec = idx === 0 && Boolean(dec) && !reactBlocking;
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

  const projEvents = stepEvents.filter((e) => e.track === 'projectile');
  if (inFlightCount > 0 || projEvents.length > 0) {
    renderedRows++;
    const rowFrag = rowTpl.content.cloneNode(true);
    rowFrag.querySelector('.swimlane-row').classList.toggle('just-completed', projEvents.length > 0);
    rowFrag.querySelector('.lane-name').textContent = 'In-Flight Projectiles';
    rowFrag.querySelector('.btn-lane-add')?.classList.add('hidden');
    rowFrag.querySelector('.btn-lane-add-move')?.classList.add('hidden');
    rowFrag.querySelector('.swimlane-subrow-move')?.classList.add('hidden');
    const actTag = rowFrag.querySelector('.swimlane-tag');
    if (actTag) actTag.textContent = 'Flight';

    const trackDiv = rowFrag.querySelector('.swimlane-track-actions');
    projEvents.forEach((ev) => {
      const extraCls = ev.kind === 'bullet_impact' ? 'is-bullet' : 'is-grenade';
      trackDiv.appendChild(makeCompletedChip(chipTpl, ev, extraCls, callbacks.onDismissLastEvents));
    });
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

  if (renderedRows === 0) {
    const emptyNote = document.createElement('div');
    emptyNote.className = 'muted-text';
    emptyNote.textContent = activeOnly
      ? 'All combatants are idle — click "Active Only" above to show everyone or queue an action.'
      : 'No combatants on the roster.';
    container.appendChild(emptyNote);
  }
}
