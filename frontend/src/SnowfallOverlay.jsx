import { useEffect, useRef, useSyncExternalStore } from 'react';

// Flakes per million square pixels of screen, so phones and desktops look alike
const SNOWFLAKE_DENSITY = 340;
const LAYERS = [
  { share: 0.42, speed: 0.35, size: [1, 2], opacity: 0.45, parallax: 0.2, crystal: false }, // Far background
  { share: 0.35, speed: 0.7, size: [1.8, 3], opacity: 0.7, parallax: 0.5, crystal: false }, // Mid layer
  { share: 0.23, speed: 1.1, size: [5, 10], opacity: 0.9, parallax: 1.0, crystal: true }, // Foreground crystals
];

// How much of a map pan the nearest snowflakes pick up
const PARALLAX_STRENGTH = 0.3;

// Six-armed snowflake drawn once, then stamped for every foreground flake
function makeCrystalSprite(dpr) {
  const size = Math.ceil(24 * dpr);
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = size;
  const ctx = sprite.getContext('2d');
  const r = size / 2;
  ctx.translate(r, r);
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4 * dpr;
  ctx.shadowColor = 'rgba(200, 230, 255, 0.9)';
  ctx.shadowBlur = 3 * dpr;
  const arm = r * 0.8;
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -arm);
    // Two pairs of branches on each arm
    for (const [at, len] of [[0.45, 0.28], [0.7, 0.2]]) {
      ctx.moveTo(0, -arm * at);
      ctx.lineTo(-arm * len, -arm * (at + len));
      ctx.moveTo(0, -arm * at);
      ctx.lineTo(arm * len, -arm * (at + len));
    }
    ctx.stroke();
  }
  return sprite;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeToReducedMotion(callback) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function createSnowflake(width, height, layer) {
  const [min, max] = layer.size;
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    size: min + Math.random() * (max - min),
    speed: layer.speed * (0.6 + Math.random() * 0.5),
    opacity: layer.opacity * (0.7 + Math.random() * 0.3),
    wobble: Math.random() * Math.PI * 2,
    wobbleSpeed: 0.01 + Math.random() * 0.02,
    spin: Math.random() * Math.PI * 2,
    spinSpeed: (Math.random() - 0.5) * 0.03,
    parallax: layer.parallax,
    crystal: layer.crystal,
  };
}

function createSnowflakes(width, height) {
  const total = Math.round((width * height * SNOWFLAKE_DENSITY) / 1e6);
  const flakes = [];
  for (const layer of LAYERS) {
    const count = Math.round(total * layer.share);
    for (let i = 0; i < count; i++) {
      flakes.push(createSnowflake(width, height, layer));
    }
  }
  return flakes;
}

/**
 * Falling snow over the page. Pass the MapLibre map (once it has loaded) and
 * the snow drifts with it as the map is panned.
 */
export default function SnowfallOverlay({ map }) {
  const canvasRef = useRef(null);
  // Pixels the map has moved since the last animation frame
  const panRef = useRef({ x: 0, y: 0 });
  const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, prefersReducedMotion);

  // Animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    let snowflakes = [];
    let frame = null;
    let width = 0;
    let height = 0;
    let sprite = null;
    let time = 0;

    const resize = () => {
      // Draw at the screen's real pixel density so flakes stay crisp on phones
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sprite = makeCrystalSprite(dpr);
      snowflakes = createSnowflakes(width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    const animate = () => {
      ctx.clearRect(0, 0, width, height);
      const pan = panRef.current;
      time += 1;
      // A breeze that slowly rises and falls, with the odd gust
      const wind = Math.sin(time / 400) * 0.35 + Math.max(0, Math.sin(time / 97)) ** 8 * 0.6;

      for (const flake of snowflakes) {
        // Drift with the map, nearer flakes more than distant ones
        flake.x += pan.x * flake.parallax * PARALLAX_STRENGTH;
        flake.y += pan.y * flake.parallax * PARALLAX_STRENGTH;

        // Natural falling motion
        flake.y += flake.speed;
        flake.wobble += flake.wobbleSpeed;
        flake.x += Math.sin(flake.wobble) * 0.4 + wind * flake.speed;
        flake.spin += flake.spinSpeed;

        // Wrap around edges
        const margin = flake.size * 2;
        if (flake.y > height + margin) {
          flake.y = -margin;
          flake.x = Math.random() * width;
        } else if (flake.y < -margin) {
          flake.y = height + margin;
        }
        if (flake.x > width + margin) {
          flake.x = -margin;
        } else if (flake.x < -margin) {
          flake.x = width + margin;
        }

        ctx.globalAlpha = flake.opacity;
        if (flake.crystal) {
          const s = flake.size * 2;
          ctx.save();
          ctx.translate(flake.x, flake.y);
          ctx.rotate(flake.spin);
          ctx.drawImage(sprite, -s / 2, -s / 2, s, s);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      panRef.current = { x: 0, y: 0 };
      frame = requestAnimationFrame(animate);
    };

    animate();

    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
    };
  }, [reducedMotion]);

  // Track map panning for the parallax effect
  useEffect(() => {
    if (!map) return;

    let lastCenter = map.getCenter();

    const onMove = () => {
      // Where the previous center now sits on screen, relative to the current one
      const previous = map.project(lastCenter);
      const current = map.project(map.getCenter());
      panRef.current = {
        x: panRef.current.x + (previous.x - current.x),
        y: panRef.current.y + (previous.y - current.y),
      };
      lastCenter = map.getCenter();
    };

    map.on('move', onMove);
    return () => {
      map.off('move', onMove);
    };
  }, [map]);

  if (reducedMotion) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        // Above the map and title bar, below the sidebar and its backdrop
        zIndex: 930,
      }}
    />
  );
}
