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
