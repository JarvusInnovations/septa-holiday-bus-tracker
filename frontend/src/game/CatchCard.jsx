import { useEffect, useState } from 'react';
import TagPill from './TagPill';
import PreviewTag from './PreviewTag';
import { formatWhen } from './device';
import { vehicleTitle, vehicleDetails, roadFromText, shareCatch, canShare } from './text';

function whereText(entry) {
  return entry.routeId ? `on Route ${entry.routeId}` : 'while parked';
}

/**
 * A simple card for a vehicle the rider has caught or stamped: their photo,
 * the vehicle's theme and district, and when and where.
 */
export default function CatchCard({ vehicle, held, stampLabel, progress, preview = false, loadPhoto, onClose, onShowOnMap }) {
  const shown = held.road ?? held.display;
  const [photo, setPhoto] = useState({ blob: null, url: null });

  useEffect(() => {
    let cancelled = false;
    let url = null;
    loadPhoto(shown.id)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPhoto({ blob, url });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [shown.id, loadPhoto]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="coming-soon welcome spotter-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="spotter-catch-card" role="dialog" aria-labelledby="spotter-card-title">
        <button type="button" className="spotter-close spotter-close-dark" onClick={onClose} aria-label="Close">
          &times;
        </button>
        <div className="spotter-catch-card-photo">
          {photo.url ? <img src={photo.url} alt={`Your photo of ${vehicleTitle(vehicle)}`} /> : <div className="spotter-photo-loading" />}
        </div>
        <div className="spotter-catch-card-body">
          {preview && <PreviewTag />}
          <h2 id="spotter-card-title">{vehicleTitle(vehicle)}</h2>
          {vehicle?.tag && <TagPill tag={vehicle.tag} />}
          <p className="spotter-card-details">{vehicleDetails(vehicle)}</p>
          {held.road && (
            <p className="spotter-card-line">
              <span className="spotter-mark spotter-mark-caught">✓ Caught</span> {formatWhen(held.road.takenAt)},{' '}
              {whereText(held.road)}
            </p>
          )}
          {held.display && (
            <p className="spotter-card-line">
              <span className="spotter-mark spotter-mark-stamp">★ {stampLabel}</span> {formatWhen(held.display.takenAt)}
            </p>
          )}
          {!held.road && (
            <p className="spotter-card-note">Catch it on the road from {roadFromText(vehicle)} to count it toward the prize.</p>
          )}
          <div className="spotter-card-actions">
            {canShare() && (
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
    </div>
  );
}
