import { useCallback, useEffect, useState } from 'react';
import BusIcon from '../icons/BusIcon';
import TrolleyIcon from '../icons/TrolleyIcon';
import PhotoPreview from './PhotoPreview';
import PreviewTag from './PreviewTag';
import TagPill from './TagPill';
import { formatDistance } from './device';
import { vehicleTitle } from './text';

/**
 * "Which one is in your photo?": a catch that matched several vehicles is not
 * done until the rider picks one. Plain, not festive, so it can't be taken
 * for a success; the rider's photo large to compare against; each vehicle a
 * big row. Closing without choosing asks once whether to give up the photo.
 */
export default function ChoiceSheet({ result, file, vehicles, holdings = null, waiting = false, preview = false, onChoose, onGiveUp, onLater }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const byId = (id) => vehicles.find((v) => v.id === id);
  // A photo that waited may list a vehicle the rider has caught since; leave those out
  const fresh = result.candidates.filter((c) => !holdings?.get(c.vehicleId)?.[c.kind]);
  const candidates = fresh.length > 0 ? fresh : result.candidates;

  const askToClose = useCallback(() => {
    if (!busy) setConfirming(true);
  }, [busy]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') askToClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [askToClose]);

  async function act(action) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(failure.message || 'Something went wrong. Try again.');
      setBusy(false);
    }
  }

  return (
    <div
      className="coming-soon welcome spotter-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) askToClose();
      }}
    >
      <div className="spotter-choice-card" role="dialog" aria-labelledby="spotter-choice-title" aria-describedby="spotter-choice-why">
        <button type="button" className="spotter-close spotter-close-plain" onClick={askToClose} aria-label="Close">
          &times;
        </button>
        <p className="spotter-not-yet">
          {preview && <PreviewTag />} <span>Not caught yet</span>
        </p>
        <h1 id="spotter-choice-title">One more tap: which one is in your photo?</h1>
        <p id="spotter-choice-why" className="spotter-choice-why">
          {waiting ? 'This photo is still waiting for you. ' : ''}
          More than one Festibus was close by. Tap the one you photographed to finish your catch.
        </p>
        <PhotoPreview file={file} className="spotter-choice-photo" />

        {confirming ? (
          <div className="spotter-giveup" role="alertdialog" aria-labelledby="spotter-giveup-title">
            <h2 id="spotter-giveup-title">Give up this photo?</h2>
            <p>It won't count unless you pick which Festibus is in it. You can also pick later: it will wait for you above the Catch button.</p>
            <div className="spotter-giveup-actions">
              <button type="button" className="spotter-button" disabled={busy} onClick={() => setConfirming(false)}>
                Pick one now
              </button>
              <button type="button" className="spotter-button spotter-button-quiet" disabled={busy} onClick={onLater}>
                Later
              </button>
              <button
                type="button"
                className="spotter-button spotter-button-quiet"
                disabled={busy}
                onClick={() => act(() => onGiveUp(result.catch.id))}
              >
                Give up photo
              </button>
            </div>
          </div>
        ) : (
          <div className="spotter-choices spotter-nudge" role="list">
            {candidates.map((candidate) => {
              const vehicle = byId(candidate.vehicleId);
              const Icon = vehicle?.type === 'trolley' ? TrolleyIcon : BusIcon;
              return (
                <button
                  key={candidate.vehicleId}
                  type="button"
                  role="listitem"
                  className="spotter-choice"
                  style={{ '--vehicle-color': vehicle?.color ?? '#888888' }}
                  disabled={busy}
                  onClick={() => act(() => onChoose(result.catch.id, candidate.vehicleId))}
                >
                  <span className="spotter-choice-icon" aria-hidden="true">
                    <Icon color={vehicle?.color} size={28} />
                  </span>
                  <span className="spotter-choice-text">
                    <span className="spotter-choice-name">
                      {vehicleTitle(vehicle)} {vehicle?.tag && <TagPill tag={vehicle.tag} />}
                    </span>
                    <span className="spotter-choice-detail">
                      {[vehicle?.type === 'trolley' ? `Trolley ${candidate.vehicleId}` : `Bus ${candidate.vehicleId}`,
                        vehicle?.district && `${vehicle.district} District`,
                        `${formatDistance(candidate.distanceM)} away`,
                        candidate.kind === 'display' ? 'display stamp' : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <span className="spotter-choice-go" aria-hidden="true">›</span>
                </button>
              );
            })}
          </div>
        )}
        {error && <p className="spotter-error">{error}</p>}
      </div>
    </div>
  );
}
