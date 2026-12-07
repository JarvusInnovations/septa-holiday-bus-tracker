// Route stops drawn as C9 Christmas bulbs that twinkle, like the string
// lights under the title bar.

// Same palette as the title bar string lights
export const BULB_COLORS = ['#ff3b3b', '#2ee66b', '#ffd23f', '#3fa9ff', '#ff8c2e'];

const PIXEL_RATIO = 2;
// Bulb size in screen pixels at full zoom
const WIDTH = 12;
const HEIGHT = 20;
const SOCKET = 5;

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => Math.max(0, Math.min(255, ((n >> shift) & 255) + amount));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

// One bulb hanging from its socket, as image data MapLibre can use
function drawBulb(color) {
  const w = WIDTH * PIXEL_RATIO;
  const h = HEIGHT * PIXEL_RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.scale(PIXEL_RATIO, PIXEL_RATIO);

  // Socket
  ctx.fillStyle = '#1c3a24';
  ctx.beginPath();
  ctx.roundRect(WIDTH * 0.27, 0, WIDTH * 0.46, SOCKET, 1);
  ctx.fill();

  // Teardrop glass: round at the bottom, narrowing toward the socket
  const cx = WIDTH / 2;
  const top = SOCKET - 0.5;
  const bottom = HEIGHT - 0.5;
  const r = WIDTH / 2 - 0.5;
  ctx.beginPath();
  ctx.moveTo(cx - WIDTH * 0.22, top);
  ctx.bezierCurveTo(cx - r * 1.05, top + 4, cx - r, bottom - r * 0.9, cx - r * 0.55, bottom - r * 0.25);
  ctx.quadraticCurveTo(cx, bottom + 0.6, cx + r * 0.55, bottom - r * 0.25);
  ctx.bezierCurveTo(cx + r, bottom - r * 0.9, cx + r * 1.05, top + 4, cx + WIDTH * 0.22, top);
  ctx.closePath();
  const glass = ctx.createRadialGradient(cx - 1.5, top + 5, 0.5, cx, top + 7, HEIGHT * 0.75);
  glass.addColorStop(0, '#ffffff');
  glass.addColorStop(0.18, shade(color, 60));
  glass.addColorStop(0.6, color);
  glass.addColorStop(1, shade(color, -70));
  ctx.fillStyle = glass;
  ctx.fill();

  return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
}

export function addBulbImages(map) {
  BULB_COLORS.forEach((color, i) => {
    map.addImage(`bulb-${i}`, drawBulb(color), { pixelRatio: PIXEL_RATIO });
  });
}

// Which of the palette colors a stop gets
const colorIndex = ['%', ['get', 'stopSequence'], BULB_COLORS.length];

export const bulbImageExpression = ['concat', 'bulb-', ['to-string', colorIndex]];

export const bulbColorExpression = [
  'match',
  colorIndex,
  ...BULB_COLORS.flatMap((color, i) => [i, color]),
  BULB_COLORS[0],
];

// One stop in three dims on each tick, moving along the route so the
// twinkle ripples rather than blinking all at once
export function twinkleExpression(tick, dim, lit) {
  return ['match', ['%', ['+', ['get', 'stopSequence'], tick], 3], 0, dim, lit];
}

// The middle of the glass, below the stop point the bulb hangs from
export const GLOW_OFFSET = [0, 12];
