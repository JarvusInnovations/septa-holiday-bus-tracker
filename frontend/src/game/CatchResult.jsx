import { useEffect, useState } from 'react';
import EmailForm from './EmailForm';
import TagPill from './TagPill';
import PreviewTag from './PreviewTag';
import { formatDistance } from './device';
import { vehicleTitle, vehicleDetails, roadFromText, shareCatch, canShare } from './text';

function Shell({ emoji, title, children, onClose, preview }) {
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
      <div className="coming-soon-card spotter-card" role="dialog" aria-labelledby="spotter-result-title">
        <button type="button" className="spotter-close" onClick={onClose} aria-label="Close">
          &times;
        </button>
        {preview && <PreviewTag />}
        {emoji && <div className="coming-soon-emoji" aria-hidden="true">{emoji}</div>}
        <h1 id="spotter-result-title">{title}</h1>
        {children}
      </div>
    </div>
  );
}

function Preview({ file }) {
  const [shown, setShown] = useState({ file: null, url: null });
  useEffect(() => {
    if (!file) return undefined;
    // Read as a data URL: nothing to revoke, and it outlives a re-render
    const reader = new FileReader();
    reader.onload = () => setShown({ file, url: reader.result });
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  return shown.file === file && shown.url ? <img className="spotter-photo" src={shown.url} alt="Your photo" /> : null;
}

/**
 * What happened to a photo: checking, caught (a road catch or a display
 * stamp), a choice between several, or why nothing was caught.
 */
export default function CatchResult({ outcome, file, vehicles, game, preview = false, onChoose, onClose, onOpenCard, onSaveEmail }) {
  const [choosing, setChoosing] = useState(false);
  const byId = (id) => vehicles.find((v) => v.id === id);
  const settings = game?.settings;
  const progress = game?.progress ?? { road: 0, display: 0, total: vehicles.length };
  const close = onClose;

  if (outcome.state === 'checking') {
    return (
      <Shell preview={preview} emoji="🔎" title="Checking your photo…" onClose={close}>
        <Preview file={file} />
        <p>Looking for the Festibuses that were near you when it was taken.</p>
      </Shell>
    );
  }

  if (outcome.state === 'error') {
    return (
      <Shell preview={preview} emoji="⚠️" title="That didn't go through" onClose={close}>
        <p>{outcome.message}</p>
        <div className="welcome-actions">
          <button className="welcome-primary" onClick={close}>OK</button>
        </div>
      </Shell>
    );
  }

  const result = outcome.data;
  switch (result.result) {
    case 'caught': {
      const entry = result.catch;
      const vehicle = byId(entry.vehicleId);
      const stamp = entry.kind === 'display';
      const firstCatch = !game?.player?.email && progress.road + progress.display === 1;
      return (
        <Shell preview={preview} emoji={stamp ? '⭐' : '🎉'} title={stamp ? `${settings?.displayStampLabel ?? 'Stamp'}!` : 'You caught it!'} onClose={close}>
          <Preview file={file} />
          <p className="spotter-vehicle-name">
            {vehicleTitle(vehicle)} {vehicle?.tag && <TagPill tag={vehicle.tag} />}
          </p>
          <p className="spotter-muted-light">{vehicleDetails(vehicle)}</p>
          {stamp ? (
            <p className="spotter-note">
              This is a display stamp. It doesn't count toward the prize. Catch this bus on the road from{' '}
              {roadFromText(vehicle)} to count it.
            </p>
          ) : (
            <p className="spotter-progress-big">
              {progress.road} of {progress.total}
            </p>
          )}
          {firstCatch && game?.player && <EmailForm onSave={onSaveEmail} compact />}
          <div className="welcome-actions">
            {canShare() && (
              <button
                className="welcome-primary"
                onClick={() => shareCatch({ blob: file, vehicle, progress })}
              >
                Share
              </button>
            )}
            <button className={canShare() ? 'welcome-secondary' : 'welcome-primary'} onClick={() => onOpenCard(entry.vehicleId)}>
              See the card
            </button>
            <button className="welcome-secondary" onClick={close}>
              Back to the map
            </button>
          </div>
        </Shell>
      );
    }

    case 'choose':
      return (
        <Shell preview={preview} emoji="🚌🚋" title="Which one did you catch?" onClose={close}>
          <Preview file={file} />
          <p>More than one Festibus was close by. Tap the one in your photo.</p>
          <div className="spotter-choices">
            {result.candidates.map((candidate) => {
              const vehicle = byId(candidate.vehicleId);
              return (
                <button
                  key={candidate.vehicleId}
                  className="spotter-choice"
                  disabled={choosing}
                  onClick={async () => {
                    setChoosing(true);
                    try {
                      await onChoose(result.catch.id, candidate.vehicleId);
                    } finally {
                      setChoosing(false);
                    }
                  }}
                >
                  <span className="spotter-choice-name">
                    {vehicleTitle(vehicle)} {vehicle?.tag && <TagPill tag={vehicle.tag} />}
                  </span>
                  <span className="spotter-choice-detail">
                    {vehicleDetails(vehicle)} · {formatDistance(candidate.distanceM)} away
                    {candidate.kind === 'display' ? ' · display stamp' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </Shell>
      );

    case 'none':
      return (
        <Shell preview={preview} emoji="🔭" title="No Festibus close enough" onClose={close}>
          {result.nearest ? (
            <p>
              You're about {formatDistance(result.nearest.distanceM)} from the nearest Festibus (
              {vehicleTitle(byId(result.nearest.vehicleId))}). Get within {result.radiusM} m and try again.
            </p>
          ) : (
            <p>No Festibuses were out near you when this photo was taken. Check the map for one nearby.</p>
          )}
          <div className="welcome-actions">
            <button className="welcome-primary" onClick={close}>Back to the map</button>
          </div>
        </Shell>
      );

    case 'already_caught':
      return (
        <Shell preview={preview} emoji="✅" title="Already in your collection" onClose={close}>
          <p>
            You already have {result.kind === 'display' ? 'the display stamp for' : ''} {vehicleTitle(byId(result.vehicleId))}.
            {result.kind === 'display'
              ? ` Catch it on the road from ${roadFromText(byId(result.vehicleId))}.`
              : ' Find a different one!'}
          </p>
          <div className="welcome-actions">
            <button className="welcome-primary" onClick={close}>Back to the map</button>
          </div>
        </Shell>
      );

    default: {
      const reasons = {
        inaccurate: [
          '📡',
          'Your location is too rough',
          `Your phone could only place you within about ${formatDistance(result.accuracyM ?? 0)}. We need ${result.limitM ?? 100} m or better. Try again outdoors, away from tall buildings.`,
        ],
        no_location: [
          '📍',
          "We can't tell where this was taken",
          'This photo has no location saved, and your browser didn\'t share one. Allow location for this site and try again, or pick a photo that has its location saved.',
        ],
        too_early: ['⏰', 'Taken before the game started', 'Only photos taken since Festibus Spotter opened count.'],
        too_late: [
          '⏰',
          'Taken after the last catch day',
          'Only photos taken by the last catch day count. Photos taken in time can still be added until entries close.',
        ],
        in_future: ['⏰', 'Check your phone\'s clock', 'This photo is dated later than now, so it can\'t be checked.'],
        closed: ['🎁', 'Festibus Spotter is closed', 'The game is not taking entries right now.'],
      };
      const [emoji, title, text] = reasons[result.result] ?? ['⚠️', 'That photo could not be checked', 'Try again.'];
      return (
        <Shell preview={preview} emoji={emoji} title={title} onClose={close}>
          <p>{text}</p>
          <div className="welcome-actions">
            <button className="welcome-primary" onClick={close}>OK</button>
          </div>
        </Shell>
      );
    }
  }
}
