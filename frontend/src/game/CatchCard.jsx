import { useEffect, useRef, useState } from 'react';
import BusIcon from '../icons/BusIcon';
import TrolleyIcon from '../icons/TrolleyIcon';
import TagPill from './TagPill';
import PreviewTag from './PreviewTag';
import { formatWhen } from './device';
import { vehicleTitle, vehicleDetails, roadFromText, shareCatch, canShare } from './text';

// A horizontal swipe at least this long, and mostly sideways, turns the card
const SWIPE_PX = 50;

function whereText(entry) {
  return entry.routeId ? `on Route ${entry.routeId}` : 'while parked';
}

/**
 * A vehicle's card. For one the rider holds: their photo, the vehicle's theme
 * and district, and when and where. For one they don't: its silhouette, as
 * the list of what is still to find. Previous and next (buttons, arrow keys,
 * or a sideways swipe) step through every vehicle in the list's order.
 */
export default function CatchCard({
  vehicle,
  held,
  stampLabel,
  progress,
  position,
  preview = false,
  loadPhoto,
  onPrevious,
  onNext,
  onClose,
  onShowOnMap,
}) {
  const shown = held ? (held.road ?? held.display) : null;
  const [photo, setPhoto] = useState({ id: null, blob: null, url: null });
  const swipe = useRef(null);

  useEffect(() => {
    if (!shown) return undefined;
    let cancelled = false;
    let url = null;
    loadPhoto(shown.id)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPhoto({ id: shown.id, blob, url });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [shown, loadPhoto]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft') onPrevious();
      else if (event.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, onPrevious, onNext]);

  const Icon = vehicle?.type === 'trolley' ? TrolleyIcon : BusIcon;
  const photoUrl = shown && photo.id === shown.id ? photo.url : null;

  return (
    <div
      className="coming-soon welcome spotter-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="spotter-card-stage">
        <button type="button" className="spotter-card-step" onClick={onPrevious} aria-label="Previous card">
          ‹
        </button>
        <div
          className="spotter-catch-card"
          role="dialog"
          aria-labelledby="spotter-card-title"
          onTouchStart={(event) => {
            const t = event.touches[0];
            swipe.current = { x: t.clientX, y: t.clientY };
          }}
          onTouchEnd={(event) => {
            const start = swipe.current;
            swipe.current = null;
            if (!start) return;
            const t = event.changedTouches[0];
            const dx = t.clientX - start.x;
            const dy = t.clientY - start.y;
            // Mostly sideways only, so the card's own up-and-down scrolling is left alone
            if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
            if (dx < 0) onNext();
            else onPrevious();
          }}
        >
          <button type="button" className="spotter-close spotter-close-dark" onClick={onClose} aria-label="Close">
            &times;
          </button>
          <div className={shown ? 'spotter-catch-card-photo' : 'spotter-catch-card-photo spotter-silhouette'}>
            {shown ? (
              photoUrl ? (
                <img src={photoUrl} alt={`Your photo of ${vehicleTitle(vehicle)}`} />
              ) : (
                <div className="spotter-photo-loading" />
              )
            ) : (
              <span className="spotter-silhouette-icon" aria-hidden="true">
                <Icon color="rgba(255, 255, 255, 0.28)" size={96} />
              </span>
            )}
          </div>
          <div className="spotter-catch-card-body">
            <p className="spotter-card-position">
              {preview && <PreviewTag />} Card {position.index} of {position.total}
            </p>
            <h2 id="spotter-card-title">{vehicleTitle(vehicle)}</h2>
            {vehicle?.tag && <TagPill tag={vehicle.tag} />}
            <p className="spotter-card-details">{vehicleDetails(vehicle)}</p>
            {held?.road && (
              <p className="spotter-card-line">
                <span className="spotter-mark spotter-mark-caught">✓ Caught</span>
                {held.road.test && <span className="spotter-mark spotter-mark-test">Test</span>} {formatWhen(held.road.takenAt)},{' '}
                {whereText(held.road)}
              </p>
            )}
            {held?.display && (
              <p className="spotter-card-line">
                <span className="spotter-mark spotter-mark-stamp">★ {stampLabel}</span>
                {held.display.test && <span className="spotter-mark spotter-mark-test">Test</span>} {formatWhen(held.display.takenAt)}
              </p>
            )}
            {!held && <p className="spotter-card-note spotter-card-note-plain">Not caught yet. Find it on the map and take its photo.</p>}
            {held && !held.road && (
              <p className="spotter-card-note">Catch it on the road from {roadFromText(vehicle)} to count it toward the prize.</p>
            )}
            <div className="spotter-card-actions">
              {shown && canShare() && (
                <button className="spotter-button" onClick={() => shareCatch({ blob: photo.blob, vehicle, progress })}>
                  Share
                </button>
              )}
              {onShowOnMap && (
                <button className="spotter-button spotter-button-quiet" onClick={() => onShowOnMap(vehicle.id)}>
                  Show on the map
                </button>
              )}
            </div>
          </div>
        </div>
        <button type="button" className="spotter-card-step" onClick={onNext} aria-label="Next card">
          ›
        </button>
      </div>
    </div>
  );
}
