import { useLayoutEffect, useRef, useState } from 'react';
import './StringLights.css';

// Classic C9 bulb colors
const COLORS = ['#ff3b3b', '#2ee66b', '#ffd23f', '#3fa9ff', '#ff8c2e'];
// Distance between the points where the wire is tacked up
const SWAG = 64;
// How far each swag droops between tacks
const SAG = 12;
const TOP = 2;

/** A wire of twinkling bulbs draped along the bottom edge of the title bar. */
export default function StringLights() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const swags = Math.max(1, Math.round(width / SWAG));
  const span = width / swags;
  // Wire droop at x within a swag: a smooth curve, highest at the tacks
  const wireY = (x) => TOP + SAG * Math.sin(Math.PI * ((x % span) / span));

  let d = '';
  for (let i = 0; i < swags; i++) {
    const x0 = i * span;
    const x1 = x0 + span;
    d += `${i === 0 ? `M${x0},${TOP}` : ''} Q${x0 + span / 2},${TOP + SAG * 2} ${x1},${TOP}`;
  }

  // Two bulbs per swag, a quarter of the way in from each tack
  const bulbs = [];
  for (let i = 0; i < swags; i++) {
    for (const f of [0.3, 0.7]) {
      const x = (i + f) * span;
      bulbs.push({ x, y: wireY(x), tilt: (f - 0.5) * 50 });
    }
  }

  return (
    <div className="string-lights" ref={ref} aria-hidden="true">
      {width > 0 && (
        <>
          <svg width={width} height={TOP + SAG * 2 + 4}>
            <path d={d} fill="none" stroke="#14301c" strokeWidth="2" />
          </svg>
          {bulbs.map((b, i) => (
            <i
              key={i}
              className="bulb"
              style={{
                left: b.x - 5,
                top: b.y - 2,
                '--c': COLORS[i % COLORS.length],
                '--tilt': `${b.tilt}deg`,
                // Out of step so the twinkle ripples along the string
                animationDelay: `${(i * -0.53) % 3}s`,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
