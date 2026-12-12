// A tapped vehicle hops once, so it's clear which one the open card belongs
// to when vehicles bunch up. Symbol layers can't move one feature on their
// own, so the vehicle is drawn for a moment by a copy of its layer that
// shows only that vehicle, while the original hides it. Add other per-vehicle
// layers to LAYERS and they hop along with it.

const LAYERS = ['bus-markers', 'bus-tags', 'spotter-badges', 'spotter-test-tags'];
const HOP_SUFFIX = '-hop';
const DURATION = 650;

function translateProp(type) {
  return type === 'circle' ? 'circle-translate' : 'icon-translate';
}

function byId(busId) {
  return ['==', ['get', 'busId'], busId];
}

function withFilter(base, extra) {
  return base ? ['all', base, extra] : extra;
}

/** Add the hidden hop layers. Call once, after the vehicle layers exist. */
export function addHopLayers(map) {
  const style = map.getStyle();
  for (const id of LAYERS) {
    const spec = style.layers.find((l) => l.id === id);
    if (!spec || map.getLayer(id + HOP_SUFFIX)) continue;
    const { id: _id, filter, ...rest } = spec;
    map.addLayer({ ...rest, id: id + HOP_SUFFIX, filter: withFilter(filter, byId('')) });
    // Remember the original filter so it can be put back after each hop
    map.__hopFilters = { ...(map.__hopFilters || {}), [id]: filter ?? null };
  }
}

// Height in pixels over time t (0..1): one hop, then a little bounce
function height(t) {
  if (t < 0.62) return 12 * Math.sin((Math.PI * t) / 0.62);
  return 4 * Math.sin((Math.PI * (t - 0.62)) / 0.38);
}

let running = null;

/** Make one vehicle hop. Safe to call again mid-hop. */
export function hopVehicle(map, busId) {
  if (!map || !busId || !map.__hopFilters) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  if (running) running.finish();

  const layers = LAYERS.filter((id) => map.getLayer(id) && map.getLayer(id + HOP_SUFFIX));
  const original = map.__hopFilters;
  for (const id of layers) {
    map.setFilter(id + HOP_SUFFIX, withFilter(original[id], byId(busId)));
    map.setFilter(id, withFilter(original[id], ['!', byId(busId)]));
  }

  let frame = 0;
  const start = performance.now();
  const job = {
    finish() {
      cancelAnimationFrame(frame);
      for (const id of layers) {
        if (!map.getLayer(id)) continue;
        map.setFilter(id, original[id]);
        map.setFilter(id + HOP_SUFFIX, withFilter(original[id], byId('')));
        map.setPaintProperty(id + HOP_SUFFIX, translateProp(map.getLayer(id).type), [0, 0]);
      }
      if (running === job) running = null;
    },
  };
  running = job;

  const step = (now) => {
    const t = Math.min(1, (now - start) / DURATION);
    for (const id of layers) {
      map.setPaintProperty(id + HOP_SUFFIX, translateProp(map.getLayer(id).type), [0, -height(t)]);
    }
    if (t < 1) frame = requestAnimationFrame(step);
    else job.finish();
  };
  frame = requestAnimationFrame(step);
}
