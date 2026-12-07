const svgCache = new Map();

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

  const url = 'assets/silhouettes/' + key + '.svg';
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Failed to load silhouette: ' + url);
  }

  const text = await res.text();
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const group = doc.querySelector('g');
  const markup = group ? group.innerHTML : '';
  svgCache.set(key, markup);
  return markup;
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

  const url = `assets/silhouettes/vehicles/${cls}-${normAspect}.svg`;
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

export function mountVehicleSvgSpec(svgEl, spec) {
  if (!svgEl || !spec) return;
  svgEl.setAttribute('viewBox', spec.viewBox);
  svgEl.replaceChildren();
  (spec.childrenNodes || []).forEach((node) => {
    svgEl.appendChild(document.importNode(node, true));
  });
}
