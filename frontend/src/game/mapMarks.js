// Festibus Spotter's marks on the map: a small badge on each vehicle a rider
// holds. A gold star for a display stamp, a green check for a road catch, the
// two stacked when they hold both. The badge sits over the icon's top left
// corner, inside the icon's own width, so the marker gets no wider and the
// theme tag on the right keeps its place.

const PIXEL_RATIO = 2;
const SIZE = 15;
const GAP = 2;

/** 'road', 'display', 'both' or null, for what a rider holds of one vehicle. */
export function spotterMark(held) {
  if (!held) return null;
  if (held.road && held.display) return 'both';
  if (held.road) return 'road';
  if (held.display) return 'display';
  return null;
}

/**
 * The map's vehicles with each one's mark for this rider, as a spotterMark
 * property. Returns the collection unchanged when there is nothing to mark.
 *
 * @param {object} buses - GeoJSON FeatureCollection from the map data
 * @param {Map<string, object>|null} holdings - vehicleId -> { road, display }
 */
export function withSpotterMarks(buses, holdings) {
  if (!buses || !holdings || holdings.size === 0) return buses;
  return {
    ...buses,
    features: buses.features.map((feature) => {
      const mark = spotterMark(holdings.get(feature.properties.busId));
      return mark ? { ...feature, properties: { ...feature.properties, spotterMark: mark } } : feature;
    }),
  };
}

function drawStar(ctx, cx, cy, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fill();
}

function drawBadge(ctx, kind, cy) {
  const r = SIZE / 2;
  const cx = r + 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = kind === 'road' ? '#1b8a3a' : '#f2b705';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  if (kind === 'road') {
    ctx.beginPath();
    ctx.moveTo(cx - 3.6, cy + 0.2);
    ctx.lineTo(cx - 1, cy + 2.8);
    ctx.lineTo(cx + 3.8, cy - 2.6);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    drawStar(ctx, cx, cy + 0.3, 4.6, 2);
  }
}

function badgeImage(mark) {
  const kinds = mark === 'both' ? ['display', 'road'] : [mark];
  const width = SIZE + 2;
  const height = kinds.length * SIZE + (kinds.length - 1) * GAP + 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * PIXEL_RATIO;
  canvas.height = height * PIXEL_RATIO;
  const ctx = canvas.getContext('2d');
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 2;
  kinds.forEach((kind, i) => drawBadge(ctx, kind, 1 + SIZE / 2 + i * (SIZE + GAP)));
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return { width: canvas.width, height: canvas.height, data };
}

/** Add the badge images and their layer. Call once, before the hop layers are added. */
export function addSpotterBadgeLayer(map, opacity) {
  for (const mark of ['road', 'display', 'both']) {
    const id = `spotter-badge-${mark}`;
    if (!map.hasImage(id)) map.addImage(id, badgeImage(mark), { pixelRatio: PIXEL_RATIO });
  }
  map.addLayer({
    id: 'spotter-badges',
    type: 'symbol',
    source: 'buses',
    filter: ['has', 'spotterMark'],
    layout: {
      'icon-image': ['concat', 'spotter-badge-', ['get', 'spotterMark']],
      // Over the vehicle icon's top left corner; the offset scales with the size
      'icon-anchor': 'bottom-left',
      'icon-offset': [-17, -27],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.75, 13, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['case', ['==', ['get', 'status'], 'in_service'], 1, 0],
    },
    paint: {
      'icon-opacity': opacity,
    },
  });
}
