const svgCache = new Map();

export async function loadSilhouetteSvg(posture, aspect) {
  const key = (posture || 'Standing').toLowerCase() + '-' + (aspect || 'front').toLowerCase();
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
