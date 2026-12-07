import { useLayoutEffect, useRef, useState } from 'react';
import './VillageEave.css';

// Fixed pseudo-random sequence so the icicles and snow look hand-placed but
// don't jump around between renders
function seeded(i) {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

const FASCIA = 11;
// How far the snow on the roof edge reaches down over the board
const SNOW_LIP = 2;

/**
 * The front edge of a Christmas village roof under the title bar: a wooden
 * fascia board with snow drifting over it and icicles hanging below.
 */
export default function VillageEave() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Snow sitting on the board: a run of soft lumps, some drooping over the edge
  let snow = `M0,-8 L0,${SNOW_LIP}`;
  for (let x = 0, i = 0; x < width; i++) {
    const w = 14 + seeded(i) * 22;
    const droop = SNOW_LIP + 2 + seeded(i + 50) ** 3 * 9;
    snow += ` Q${x + w / 2},${droop} ${Math.min(x + w, width)},${SNOW_LIP - 2 + seeded(i + 9) * 3}`;
    x += w;
  }
  snow += ` L${width},-8 Z`;

  const icicles = [];
  for (let x = 6, i = 0; x < width - 4; i++) {
    const len = 6 + seeded(i + 100) ** 2 * 18;
    const w = 3 + seeded(i + 200) * 3;
    icicles.push({ x, len, w });
    x += 9 + seeded(i + 300) * 26;
  }

  return (
    <div className="village-eave" ref={ref} aria-hidden="true">
      {width > 0 && (
        <svg width={width} height={FASCIA + 30} style={{ overflow: 'visible' }}>
          <defs>
            <linearGradient id="eave-wood" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#6b4428" />
              <stop offset="1" stopColor="#3e2616" />
            </linearGradient>
            <linearGradient id="eave-ice" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="0.5" stopColor="#d8f0ff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#9fd3f5" stopOpacity="0.6" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width={width} height={FASCIA} fill="url(#eave-wood)" />
          <line x1="0" y1={FASCIA * 0.55} x2={width} y2={FASCIA * 0.55} stroke="#7d5434" strokeWidth="0.75" opacity="0.6" />
          <line x1="0" y1={FASCIA - 0.5} x2={width} y2={FASCIA - 0.5} stroke="#2a180c" strokeWidth="1" />
          {icicles.map((c, i) => (
            <path
              key={i}
              d={`M${c.x - c.w / 2},${FASCIA - 1} Q${c.x},${FASCIA + c.len * 0.4} ${c.x},${FASCIA + c.len} Q${c.x + c.w * 0.1},${FASCIA + c.len * 0.4} ${c.x + c.w / 2},${FASCIA - 1} Z`}
              fill="url(#eave-ice)"
            />
          ))}
          <path d={snow} fill="#fbfdff" filter="drop-shadow(0 1px 1px rgba(0,0,0,0.35))" />
        </svg>
      )}
    </div>
  );
}
