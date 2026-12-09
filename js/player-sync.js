/**
 * Real-time GM -> Player Display synchronization over BroadcastChannel + localStorage.
 * Zero external dependencies — works across tabs/windows on the same static origin.
 */

export const PLAYER_SYNC_CHANNEL = 'tactsim_player_view_v1';
export const DB_STORAGE_KEY = 'ballistica_ttrpg_db_v1';

let sharedChannel = null;
let playerWindowRef = null;

function getChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(PLAYER_SYNC_CHANNEL);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

/**
 * Extract only the lightweight visual engagement fields needed by the Player Map
 * (blast radii and resolved ballistic/fragmentation ray traces), avoiding heavy DOM or terminal objects.
 */
export function buildPlayerEngagementPayload(engagement) {
  if (!engagement || typeof engagement !== 'object') return null;
  const out = {
    kind: engagement.kind || null,
    detonationId: engagement.detonationId || null,
    selectedShotIdx: Number.isFinite(engagement.selectedShotIdx) ? engagement.selectedShotIdx : 0,
    blastRadii: engagement.blastRadii ? {
      isIncendiary: Boolean(engagement.blastRadii.isIncendiary),
      splashRadiusM: engagement.blastRadii.splashRadiusM,
      thermalFlashRadiusM: engagement.blastRadii.thermalFlashRadiusM,
      concussionRadiusM: engagement.blastRadii.concussionRadiusM,
      lethalBlastRadiusM: engagement.blastRadii.lethalBlastRadiusM
    } : null,
    rayTraces: Array.isArray(engagement.rayTraces)
      ? engagement.rayTraces.filter(Boolean).map((rt) => ({
          shotIdx: rt.shotIdx,
          segments: Array.isArray(rt.segments) ? rt.segments : [],
          markers: Array.isArray(rt.markers) ? rt.markers : []
        }))
      : []
  };
  return out;
}

/**
 * Push current GM map/vehicle state immediately to any open Player Screen windows.
 */
export function broadcastPlayerState(db, engagement = null) {
  const ch = getChannel();
  if (!ch || !db) return;
  try {
    ch.postMessage({
      type: 'sync',
      mode: db.uiPanels?.vehicles ? 'vehicles' : 'combat',
      db,
      engagement: buildPlayerEngagementPayload(engagement),
      ts: Date.now()
    });
  } catch {
    // Fallback if db ever holds non-cloneable transient values
    try {
      ch.postMessage({
        type: 'sync',
        mode: db.uiPanels?.vehicles ? 'vehicles' : 'combat',
        db: JSON.parse(JSON.stringify(db)),
        engagement: buildPlayerEngagementPayload(engagement),
        ts: Date.now()
      });
    } catch {
      // Player window still receives localStorage 'storage' events
    }
  }
}

/**
 * Register GM-side responder so newly opened or refreshed Player Screen windows
 * immediately receive live state even before the next GM edit.
 */
export function bindGmPlayerSyncResponder(getSnapshot) {
  const ch = getChannel();
  if (!ch || typeof getSnapshot !== 'function') return () => {};
  const onMsg = (ev) => {
    if (ev?.data?.type === 'hello') {
      const snap = getSnapshot();
      if (snap?.db) {
        broadcastPlayerState(snap.db, snap.engagement || null);
      }
    }
  };
  ch.addEventListener('message', onMsg);
  return () => ch.removeEventListener('message', onMsg);
}

/**
 * Subscribe from the Player Screen to BroadcastChannel pushes and localStorage fallback events.
 */
export function subscribePlayerScreen(onUpdate) {
  const ch = getChannel();
  const onChannelMsg = (ev) => {
    const data = ev?.data;
    if (data && data.type === 'sync' && data.db) {
      onUpdate({
        mode: data.mode === 'vehicles' || data.db.uiPanels?.vehicles ? 'vehicles' : 'combat',
        db: data.db,
        engagement: data.engagement || null
      });
    }
  };
  if (ch) {
    ch.addEventListener('message', onChannelMsg);
    try {
      ch.postMessage({ type: 'hello', ts: Date.now() });
    } catch {
      // Ignore postMessage failure
    }
  }

  const onStorage = (ev) => {
    if (ev.key !== DB_STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue);
      if (parsed && typeof parsed === 'object') {
        onUpdate({
          mode: parsed.uiPanels?.vehicles ? 'vehicles' : 'combat',
          db: parsed,
          engagement: null
        });
      }
    } catch {
      // Ignore malformed storage payload
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    if (ch) ch.removeEventListener('message', onChannelMsg);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Open or focus the dedicated Player-Only Map window.
 */
export function openPlayerScreenWindow() {
  if (playerWindowRef && !playerWindowRef.closed) {
    playerWindowRef.focus();
    return playerWindowRef;
  }
  playerWindowRef = window.open(
    'player.html',
    'tactsim_player_screen',
    'width=1280,height=800,menubar=no,toolbar=no,location=no,status=no'
  );
  return playerWindowRef;
}
