// Theme name tags beside each decorated vehicle: the theme's name in a pill
// drawn in the theme's own colors ("Star Wars" in yellow on black). Names and
// colors are set by "tag" in the fleet config. Zoomed out they shrink so the
// whole fleet fits without covering the map.

const PIXEL_RATIO = 2;
const HEIGHT = 22;
const BORDER = 2;
const PAD_X = 9;
const FONT = `800 13px -apple-system, "Helvetica Neue", Arial, sans-serif`;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTag(tag) {
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = FONT;
  const textW = Math.ceil(measure.measureText(tag.text).width);
  const w = textW + PAD_X * 2 + BORDER * 2;
  const margin = 3;

  const canvas = document.createElement('canvas');
  canvas.width = (w + margin * 2) * PIXEL_RATIO;
  canvas.height = (HEIGHT + margin * 2) * PIXEL_RATIO;
  const ctx = canvas.getContext('2d');
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);
  ctx.translate(margin, margin);

  // Pill with a soft shadow so it lifts off the dark map
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  roundRect(ctx, 0, 0, w, HEIGHT, HEIGHT / 2);
  ctx.fillStyle = tag.bg;
  ctx.fill();
  ctx.shadowColor = 'transparent';

  if (tag.stripes) {
    // Peppermint stripes, with a light backing behind the text so it reads
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = tag.stripes;
    ctx.lineWidth = 5;
    for (let x = -HEIGHT; x < w + HEIGHT; x += 12) {
      ctx.beginPath();
      ctx.moveTo(x, HEIGHT);
      ctx.lineTo(x + HEIGHT, 0);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    roundRect(ctx, PAD_X - 3, 4, textW + 6, HEIGHT - 8, 3);
    ctx.fill();
  }

  roundRect(ctx, BORDER / 2, BORDER / 2, w - BORDER, HEIGHT - BORDER, (HEIGHT - BORDER) / 2);
  ctx.lineWidth = BORDER;
  ctx.strokeStyle = tag.border;
  ctx.stroke();

  ctx.font = FONT;
  ctx.fillStyle = tag.fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(tag.text, BORDER + PAD_X, HEIGHT / 2 + 1);

  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return { width: canvas.width, height: canvas.height, data };
}

/** A tag's width on screen in pixels, at full size (zoom 13 and in), margin included. */
export function tagWidthPx(text) {
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = FONT;
  return Math.ceil(measure.measureText(text).width) + PAD_X * 2 + BORDER * 2 + 6;
}

/** Make sure the map has a tag image for every vehicle in this data. */
export function ensureTagImages(map, vehicles) {
  for (const v of vehicles) {
    if (!v.tag) continue;
    const id = `tag:${v.tag.text}`;
    if (!map.hasImage(id)) map.addImage(id, drawTag(v.tag), { pixelRatio: PIXEL_RATIO });
  }
}

export function addTagLayer(map, opacity) {
  map.addLayer({
    id: 'bus-tags',
    type: 'symbol',
    source: 'buses',
    filter: ['to-boolean', ['get', 'tagText']],
    layout: {
      'icon-image': ['concat', 'tag:', ['get', 'tagText']],
      // Off the vehicle's top right corner; the offset scales with the size
      'icon-anchor': 'bottom-left',
      'icon-offset': [10, -22],
      'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 13, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'symbol-sort-key': ['case', ['==', ['get', 'status'], 'in_service'], 1, 0],
    },
    paint: {
      'icon-opacity': opacity,
    },
  });
}
