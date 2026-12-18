const svgCache = new Map();
let customSilhouettesMap = {};
let speciesFallbackMap = {};
let vehicleFallbackMap = {};
let customSilhouetteBaseUrl = null;
const cacheClearListeners = new Set();

function resolveDefaultSilhouetteBaseUrl() {
  try {
    return new URL('../assets/silhouettes/', import.meta.url).href;
  } catch (_) {
    return 'assets/silhouettes/';
  }
}

function clearSilhouetteCaches() {
  svgCache.clear();
  cacheClearListeners.forEach((fn) => {
    try { fn(); } catch (_) { /* ignore */ }
  });
}

/**
 * Set a custom base URL (e.g. `'/assets/tactsim/silhouettes/'`) for built-in SVG asset fetches.
 * Pass null/empty to restore automatic resolution relative to `js/loader.js`.
 */
export function setAssetBaseUrl(baseUrl = null) {
  const cleaned = typeof baseUrl === 'string' && baseUrl.trim()
    ? (baseUrl.trim().endsWith('/') ? baseUrl.trim() : `${baseUrl.trim()}/`)
    : null;
  customSilhouetteBaseUrl = cleaned;
  clearSilhouetteCaches();
}

export function getAssetBaseUrl() {
  return customSilhouetteBaseUrl || resolveDefaultSilhouetteBaseUrl();
}

function resolveSilhouetteAssetUrl(relPath) {
  const base = getAssetBaseUrl();
  const cleanRel = String(relPath || '').replace(/^\/+/, '');
  try {
    return new URL(cleanRel, base).href;
  } catch (_) {
    return `${base}${cleanRel}`;
  }
}

export function onSilhouetteRegistryChange(fn) {
  if (typeof fn === 'function') cacheClearListeners.add(fn);
}

/**
 * Sync in-memory custom silhouette SVG registry & fallback base packs from normalized DB.
 */
export function syncCustomSilhouettesRegistry(silMap = {}, speciesFallbacks = {}, vehicleFallbacks = {}) {
  customSilhouettesMap = (silMap && typeof silMap === 'object') ? silMap : {};
  speciesFallbackMap = (speciesFallbacks && typeof speciesFallbacks === 'object') ? speciesFallbacks : {};
  vehicleFallbackMap = (vehicleFallbacks && typeof vehicleFallbacks === 'object') ? vehicleFallbacks : {};
  svgCache.clear();
  cacheClearListeners.forEach((fn) => {
    try { fn(); } catch (_) { /* ignore */ }
  });
}

const VALID_CUSTOM_ASPECTS = new Set([
  'front', 'front-right', 'side-right', 'back-right',
  'back', 'back-left', 'side-left', 'front-left', 'top'
]);

/**
 * Normalize an uploaded SVG string for safe offline rendering & hit-testing (`target` or `vehicle` mode).
 * Returns `{ viewBox, markup }` (plus original tag counts).
 */
export function parseAndSanitizeUploadedSvg(rawSvgText, mode = 'target') {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(rawSvgText || ''), 'image/svg+xml');
  const parseErr = doc.querySelector('parsererror');
  const rootSvg = doc.querySelector('svg');
  if (parseErr || !rootSvg) {
    throw new Error('Uploaded file is not a valid SVG document.');
  }

  // Strip potentially unsafe elements or inline event attributes
  doc.querySelectorAll('script, foreignObject, iframe, object, embed').forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const n = attr.name.toLowerCase();
      if (n.startsWith('on') || ((n === 'href' || n === 'xlink:href') && /^\s*javascript:/i.test(attr.value))) {
        el.removeAttribute(attr.name);
      }
    });
  });

  // Determine source viewBox
  let vb = [0, 0, 200, 200];
  const rawVb = (rootSvg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (rawVb.length === 4 && rawVb.every(Number.isFinite) && rawVb[2] > 0 && rawVb[3] > 0) {
    vb = rawVb;
  } else {
    const w = parseFloat(rootSvg.getAttribute('width')) || 200;
    const h = parseFloat(rootSvg.getAttribute('height')) || 200;
    vb = [0, 0, Math.max(10, w), Math.max(10, h)];
  }

  // Ensure closed shapes carry fallback hit attributes if user uploaded an untagged outline SVG
  const shapeSel = 'path, polygon, rect, circle, ellipse';
  if (mode === 'vehicle') {
    const hasArmorTags = rootSvg.querySelectorAll('[data-armor-zone]').length > 0;
    if (!hasArmorTags) {
      rootSvg.querySelectorAll(shapeSel).forEach((sh) => {
        if (!sh.closest('[data-layer="detail"], [data-layer="internals"]')) {
          sh.setAttribute('data-armor-zone', 'Hull Structure');
          sh.setAttribute('data-material', 'rha_steel');
          sh.setAttribute('data-thickness-mm', '2.5');
          sh.setAttribute('data-slope-deg', '15');
        }
      });
    }
  } else {
    const hasZoneTags = rootSvg.querySelectorAll('[data-zone]').length > 0;
    if (!hasZoneTags) {
      rootSvg.querySelectorAll(shapeSel).forEach((sh) => {
        if (!sh.closest('[data-layer="anatomy"]')) {
          sh.setAttribute('data-zone', 'Torso');
          sh.setAttribute('data-depth-cm', '24');
          sh.setAttribute('data-skin-cm', '0.3');
          sh.setAttribute('data-fill-tissue', 'Muscle');
        }
      });
    }
  }

  // Extract single <g> child or all children cleanly
  const topChildren = Array.from(rootSvg.children).filter((el) => el.tagName.toLowerCase() !== 'defs' && el.tagName.toLowerCase() !== 'title' && el.tagName.toLowerCase() !== 'metadata');
  const singleG = topChildren.length === 1 && topChildren[0].tagName.toLowerCase() === 'g' && !topChildren[0].getAttribute('data-layer');
  const rawInner = singleG ? topChildren[0].innerHTML : rootSvg.innerHTML;

  // Normalize arbitrary external coordinates (e.g. 0..1000) into engine's canonical centered frame if needed
  const outViewBox = mode === 'vehicle' ? '-300 -180 600 260' : '-150 -150 300 300';
  const [vx, vy, vw, vh] = vb;
  const cx = vx + vw * 0.5;
  const cy = vy + vh * 0.5;
  const targetSpanW = mode === 'vehicle' ? 500 : 210;
  const targetSpanH = mode === 'vehicle' ? 210 : 210;
  const targetCy = mode === 'vehicle' ? -30 : 0;
  const alreadyCentered = mode === 'vehicle'
    ? (Math.abs(vx + 300) < 60 && Math.abs(vw - 600) < 120)
    : (Math.abs(vx + 150) < 40 && Math.abs(vw - 300) < 80);

  let markup = rawInner.trim();
  if (!alreadyCentered) {
    const scale = Math.min(targetSpanW / Math.max(1, vw), targetSpanH / Math.max(1, vh));
    markup = `<g transform="translate(0, ${targetCy}) scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(2)}, ${(-cy).toFixed(2)})">${markup}</g>`;
  }

  return {
    viewBox: outViewBox,
    markup
  };
}

export function normalizeCustomSilhouettesMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  Object.entries(raw).forEach(([packKey, aspectsObj]) => {
    const cleanPack = String(packKey || '').trim().toLowerCase();
    if (!cleanPack || !aspectsObj || typeof aspectsObj !== 'object' || Array.isArray(aspectsObj)) return;
    const cleanAspects = {};
    Object.entries(aspectsObj).forEach(([aspKey, entry]) => {
      const cleanAsp = String(aspKey || '').trim().toLowerCase();
      if (!VALID_CUSTOM_ASPECTS.has(cleanAsp) || !entry || typeof entry !== 'object') return;
      if (typeof entry.markup !== 'string' || !entry.markup.trim()) return;
      cleanAspects[cleanAsp] = {
        viewBox: typeof entry.viewBox === 'string' && entry.viewBox.trim() ? entry.viewBox.trim() : '-150 -150 300 300',
        markup: entry.markup
      };
    });
    if (Object.keys(cleanAspects).length > 0) {
      out[cleanPack] = cleanAspects;
    }
  });
  return out;
}

export async function loadPartials(partials) {
  await Promise.all(
    partials.map(async ({ url, urls, mountId }) => {
      const mountEl = document.getElementById(mountId);
      if (!mountEl) return;
      const list = Array.isArray(urls) ? urls : [url];
      const texts = await Promise.all(
        list.map(async (u) => {
          const res = await fetch(u);
          if (!res.ok) {
            throw new Error('Failed to load partial: ' + u);
          }
          return res.text();
        })
      );
      mountEl.innerHTML = texts.join('\n');
    })
  );
}

const ASPECT_ALIASES = {
  oblique: 'front-right',
  side: 'side-right'
};

/**
 * Load a silhouette SVG's inner <g> markup.
 * `specOrPosture` may be:
 *  - a path prefix like `'human/standing'` or `'canine/standing'`
 *  - a legacy posture string like `'Standing'`, `'Crouched'`, `'Prone'` (defaults to `human/`)
 */
function resolveTargetFallbackPrefix(prefix) {
  const parts = String(prefix || '').split('/');
  if (parts.length !== 2) return null;
  const [spKey, poseSlug] = parts;
  const fbSpecies = speciesFallbackMap[spKey];
  if (!fbSpecies) return null;
  const normPose = fbSpecies === 'human' && poseSlug === 'shooter' ? 'standing' : poseSlug;
  return `${fbSpecies}/${normPose}`;
}

export async function loadSilhouetteSvg(specOrPosture, aspect) {
  const normAspect = ASPECT_ALIASES[(aspect || 'front').toLowerCase()] || (aspect || 'front').toLowerCase();
  let prefix = (specOrPosture || 'Standing').toLowerCase();
  if (!prefix.includes('/')) {
    prefix = 'human/' + prefix;
  }
  const key = prefix + '-' + normAspect;
  if (svgCache.has(key)) {
    return svgCache.get(key);
  }

  // 1. Check uploaded / edited custom silhouette override in db.customSilhouettes
  const customEntry = customSilhouettesMap[prefix]?.[normAspect];
  if (customEntry && typeof customEntry.markup === 'string') {
    svgCache.set(key, customEntry.markup);
    return customEntry.markup;
  }

  // 2. Try built-in asset or mapped base species fallback
  const tryFetchPrefix = async (pfx) => {
    const url = resolveSilhouetteAssetUrl(`${pfx}-${normAspect}.svg`);
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await res.text();
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const group = doc.querySelector('g');
    return group ? group.innerHTML : '';
  };

  let markup = speciesFallbackMap[prefix.split('/')[0]] ? null : await tryFetchPrefix(prefix);
  if (markup === null) {
    const fbPrefix = resolveTargetFallbackPrefix(prefix) || prefix;
    markup = await tryFetchPrefix(fbPrefix);
    if (markup === null && fbPrefix.endsWith('/reared')) {
      markup = await tryFetchPrefix(fbPrefix.replace('/reared', '/standing'));
    }
  }
  if (markup === null) {
    throw new Error('Failed to load silhouette: ' + resolveSilhouetteAssetUrl(`${key}.svg`));
  }

  svgCache.set(key, markup);
  return markup;
}

/**
 * Parse a loaded or custom target silhouette markup string into importable DOM nodes (`childrenNodes`)
 * so callers can mount it into an SVG container without `innerHTML`.
 */
export function parseTargetSilhouetteNodes(innerMarkup) {
  const wrapSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 -150 300 300"><g>${innerMarkup || ''}</g></svg>`;
  const doc = new DOMParser().parseFromString(wrapSvg, 'image/svg+xml');
  const group = doc.querySelector('g');
  return group ? Array.from(group.childNodes) : [];
}

const VALID_VEHICLE_ASPECTS = new Set([
  'front', 'front-right', 'side-right', 'back-right',
  'back', 'back-left', 'side-left', 'front-left', 'top'
]);
const VEHICLE_ASPECT_ALIASES = {
  oblique: 'front-right',
  side: 'side-right',
  rear: 'back'
};

function parseVehiclePayloadFromInner(viewBox, innerMarkup) {
  const wrapSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><g>${innerMarkup}</g></svg>`;
  const doc = new DOMParser().parseFromString(wrapSvg, 'image/svg+xml');
  const group = doc.querySelector('g');
  return {
    viewBox,
    markup: group ? group.innerHTML : innerMarkup,
    childrenNodes: group ? Array.from(group.childNodes) : []
  };
}

/**
 * Load a multi-aspect vehicle silhouette SVG (`assets/silhouettes/vehicles/<svgClass>-<aspect>.svg`)
 * returning `{ viewBox, markup, childrenNodes }` for both rendering and `isPointInFill` armor/module raytracing.
 */
export async function loadVehicleSilhouetteSvg(svgClass, aspect = 'front') {
  const cls = String(svgClass || 'sedan').toLowerCase().trim();
  const rawAsp = String(aspect || 'front').toLowerCase();
  const aliased = VEHICLE_ASPECT_ALIASES[rawAsp] || rawAsp;
  const normAspect = VALID_VEHICLE_ASPECTS.has(aliased) ? aliased : 'front';
  const key = `veh_${cls}-${normAspect}`;
  if (svgCache.has(key)) {
    return svgCache.get(key);
  }

  // 1. Check uploaded / edited custom vehicle silhouette in db.customSilhouettes
  const packKey = `vehicles/${cls}`;
  const customEntry = customSilhouettesMap[packKey]?.[normAspect] || customSilhouettesMap[cls]?.[normAspect];
  if (customEntry && typeof customEntry.markup === 'string') {
    const payload = parseVehiclePayloadFromInner(customEntry.viewBox || '-300 -180 600 260', customEntry.markup);
    svgCache.set(key, payload);
    return payload;
  }

  const fallbackCls = vehicleFallbackMap[cls] || cls;
  const url = resolveSilhouetteAssetUrl(`vehicles/${fallbackCls}-${normAspect}.svg`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Failed to load vehicle silhouette: ' + url);
  }

  const text = await res.text();
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  const group = doc.querySelector('g');
  const payload = {
    viewBox: svg?.getAttribute('viewBox') || '-300 -180 600 260',
    markup: group ? group.innerHTML : '',
    childrenNodes: group ? Array.from(group.childNodes) : []
  };
  svgCache.set(key, payload);
  return payload;
}

/**
 * Export a standalone `.svg` string for a given target prefix or vehicle `svgClass` + aspect
 * so GMs can download, edit externally, and re-upload custom SVG silhouettes.
 */
export async function buildDownloadableSvgText(packOrPrefix, aspect = 'front', mode = 'target') {
  if (mode === 'vehicle') {
    const spec = await loadVehicleSilhouetteSvg(packOrPrefix, aspect);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${spec.viewBox}">\n  <g>\n${spec.markup}\n  </g>\n</svg>\n`;
  }
  const markup = await loadSilhouetteSvg(packOrPrefix, aspect);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-150 -150 300 300">\n  <g>\n${markup}\n  </g>\n</svg>\n`;
}

export function mountVehicleSvgSpec(svgEl, spec) {
  if (!svgEl || !spec) return;
  svgEl.setAttribute('viewBox', spec.viewBox);
  svgEl.replaceChildren();
  (spec.childrenNodes || []).forEach((node) => {
    svgEl.appendChild(document.importNode(node, true));
  });
}
