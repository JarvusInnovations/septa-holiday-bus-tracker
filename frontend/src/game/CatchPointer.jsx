import { useEffect, useState } from 'react';

/**
 * The first-run pointer: a callout above the Catch button saying to tap it
 * to start playing. It is placed from the button's real position, measured
 * on every resize, and sits under the map's vehicle cards (it never covers
 * one) and clear of the map controls.
 */
export default function CatchPointer({ targetRef, onDismiss }) {
  const [place, setPlace] = useState(null);

  useEffect(() => {
    const target = targetRef.current;
    const wrapper = target?.closest('.map-wrapper');
    if (!target || !wrapper) return undefined;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const button = target.getBoundingClientRect();
        const box = wrapper.getBoundingClientRect();
        setPlace({ left: button.left + button.width / 2 - box.left, bottom: box.bottom - button.top + 12 });
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrapper);
    observer.observe(target);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [targetRef]);

  if (!place) return null;
  return (
    <div className="spotter-pointer" style={{ left: `${place.left}px`, bottom: `${place.bottom}px` }} role="note">
      <div className="spotter-pointer-bubble">
        <strong>Tap Catch to start playing</strong>
        <span>Snap the Festibuses, win a SEPTA gift card</span>
        <button type="button" className="spotter-pointer-close" onClick={onDismiss} aria-label="Hide this tip">
          &times;
        </button>
      </div>
      <div className="spotter-pointer-arrow" aria-hidden="true" />
    </div>
  );
}
