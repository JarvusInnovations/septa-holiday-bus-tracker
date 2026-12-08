import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './VillageEave.css';

// Fixed pseudo-random sequence so the icicles and snow look hand-placed but
// don't jump around between renders
function seeded(i) {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

const FASCIA = 11;
// Where the snow blanket meets the board, and how high it lies on the roof
const SNOW_LIP = 2;
const BLANKET_TOP = -10;
// Icicles finish growing back within this long (latest delay + longest
// grow), about when the bigger snow lumps finish piling back up
const ICE_REGROW_MS = 5000;

/**
 * The front edge of a Christmas village roof under the title bar: a wooden
 * fascia board with snow drifting over it and icicles hanging below.
 *
 * Each time `shake` goes up (the title was tapped), the snow slides off the
 * board in falling clumps, then slowly builds back up. Every fifth shake
 * knocks the icicles down too, and they slowly grow back.
 */
export default function VillageEave({ shake = 0 }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Every fifth shake: 'settled' → 'falling' → 'regrow' → 'settled', for the
  // icicles. Only shakes while they hang fully grown count toward the fifth,
  // so they can't drop again until they're back.
  const [icePhase, setIcePhase] = useState('settled');
  const [iceSeed, setIceSeed] = useState(0);
  const shakesSinceRegrown = useRef(0);
  useEffect(() => {
    if (!shake || icePhase !== 'settled') return;
    shakesSinceRegrown.current += 1;
    if (shakesSinceRegrown.current < 5) return;
    shakesSinceRegrown.current = 0;
    setIceSeed(shake);
    setIcePhase('falling');
    // icePhase is read only to gate counting; it changing isn't a shake
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shake]);

  // The phase timers hang off the phase, not the shake, so more taps can't
  // cancel them and strand the icicles mid-drop
  useEffect(() => {
    if (icePhase === 'settled') return undefined;
    const next = icePhase === 'falling' ? 'regrow' : 'settled';
    const timer = setTimeout(() => setIcePhase(next), icePhase === 'falling' ? 1600 : ICE_REGROW_MS);
    return () => clearTimeout(timer);
  }, [icePhase]);

  // 'settled' → 'falling' (snow drops off) → 'regrow' (snow builds back up)
  const [phase, setPhase] = useState('settled');
  const [clumps, setClumps] = useState([]);
  useEffect(() => {
    if (!shake || !width) return undefined;
    setPhase('falling');
    const count = Math.round(width / 14);
    setClumps(
      Array.from({ length: count }, (_, i) => ({
        id: `${shake}-${i}`,
        x: Math.random() * width,
        size: 4 + Math.random() * 7,
        delay: Math.random() * 0.25,
        duration: 0.9 + Math.random() * 0.8,
        drift: (Math.random() - 0.5) * 60,
        fall: 160 + Math.random() * 260,
      }))
    );
    const toRegrow = setTimeout(() => setPhase('regrow'), 450);
    const clear = setTimeout(() => setClumps([]), 2200);
    return () => {
      clearTimeout(toRegrow);
      clearTimeout(clear);
    };
    // width is read only to place clumps; a resize shouldn't re-shake
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shake]);

  // A blanket of snow lying on the bottom rows of shingles, its top edge
  // drifting up and down, with a lumpy overhang rolling over the board. Each
  // lump of the overhang is its own shape so they can pile back up one by
  // one after a shake.
  let base = `M0,${SNOW_LIP} L0,${BLANKET_TOP}`;
  for (let x = 0, i = 0; x < width; i++) {
    const w = 18 + seeded(i + 500) * 12;
    const next = Math.min(width, x + w);
    const crest = BLANKET_TOP - 12 * seeded(i + 540);
    base += ` Q${x + w / 2},${crest} ${next},${BLANKET_TOP - 3.6 * seeded(i + 580)}`;
    x = next;
  }
  base += ` L${width},${SNOW_LIP} Z`;

  const lumps = [];
  let prevY = SNOW_LIP;
  for (let x = 0, i = 0; x < width; i++) {
    const w = 14 + seeded(i + 600) * 16;
    const droop = SNOW_LIP + 9 * (0.3 + seeded(i + 650) ** 2);
    const end = Math.min(x + w, width);
    const endY = SNOW_LIP + seeded(i + 609) * 2;
    // Overlap neighbours by half a pixel so no seams show between lumps
    lumps.push({
      d: `M${x - 0.5},0 L${x - 0.5},${prevY} Q${x + w / 2},${droop} ${end + 0.5},${endY} L${end + 0.5},0 Z`,
      // Bigger lumps take longer to build back
      delay: seeded(i + 400 + shake * 7) * 5,
      duration: 2.5 + ((droop - SNOW_LIP) / 12) * 3,
    });
    prevY = endY;
    x += w;
  }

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
            {/* One gradient across the whole blanket, so lumps show no seams */}
            <linearGradient id="eave-snow" gradientUnits="userSpaceOnUse" x1="0" y1={BLANKET_TOP - 12} x2="0" y2={SNOW_LIP + 12}>
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.6" stopColor="#f3f8fd" />
              <stop offset="1" stopColor="#c9dcef" />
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
          <g key={`ice-${iceSeed}-${icePhase}`} className={`eave-ice eave-ice-${icePhase}`}>
          {icicles.map((c, i) => (
            <path
              key={i}
              className="eave-icicle"
              style={
                icePhase === 'falling'
                  ? {
                      animationDelay: `${seeded(i + 600 + iceSeed) * 0.5}s`,
                      '--spin': `${(seeded(i + 700 + iceSeed) - 0.5) * 70}deg`,
                      '--fall': `${120 + seeded(i + 800 + iceSeed) * 200}px`,
                    }
                  : icePhase === 'regrow'
                    ? {
                        animationDelay: `${seeded(i + 900 + iceSeed) * 1.5}s`,
                        animationDuration: `${2 + seeded(i + 1000 + iceSeed) * 1.5}s`,
                      }
                    : undefined
              }
              d={`M${c.x - c.w / 2},${FASCIA - 1} Q${c.x},${FASCIA + c.len * 0.4} ${c.x},${FASCIA + c.len} Q${c.x + c.w * 0.1},${FASCIA + c.len * 0.4} ${c.x + c.w / 2},${FASCIA - 1} Z`}
              fill="url(#eave-ice)"
            />
          ))}
          </g>
          <g
            key={`snow-${shake}-${phase}`}
            className={`eave-snow eave-snow-${phase}`}
            fill="url(#eave-snow)"
            filter="drop-shadow(0 2px 2px rgba(0,0,0,0.4))"
          >
            <path className="eave-snow-base" d={base} />
            {lumps.map((l, i) => (
              <path
                key={i}
                className="eave-snow-lump"
                d={l.d}
                style={
                  phase === 'regrow'
                    ? { animationDelay: `${l.delay}s`, animationDuration: `${l.duration}s` }
                    : undefined
                }
              />
            ))}
          </g>
        </svg>
      )}
      {clumps.map((c) => (
        <span
          key={c.id}
          className="eave-clump"
          style={{
            left: c.x,
            width: c.size,
            height: c.size * 0.8,
            animationDelay: `${c.delay}s`,
            animationDuration: `${c.duration}s`,
            '--drift': `${c.drift}px`,
            '--fall': `${c.fall}px`,
          }}
        />
      ))}
    </div>
  );
}
