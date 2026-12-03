import { useEffect } from 'react';
import './ComingSoon.css';
import VideoTeaser from './VideoTeaser';
import { longRidesFrom } from './ridesFrom';

const PLURAL = { bus: 'buses', trolley: 'trolleys' };

// "trolleys" if they're all trolleys, "buses" if all buses
function describeKinds(vehicles) {
  const types = new Set(vehicles.map((v) => v.type));
  return types.size === 1 ? PLURAL[[...types][0]] : 'other vehicles';
}

/**
 * When some of the fleet isn't carrying riders yet, say which part is and
 * when the rest join. Returns null once they all are.
 */
function ridingNowText(vehicles) {
  const waiting = vehicles.filter((v) => v.ridesFrom);
  if (waiting.length === 0) return null;

  const firstDay = waiting.map((v) => v.ridesFrom).sort()[0];
  const riding = vehicles.filter((v) => !v.ridesFrom);
  const later = `The ${describeKinds(waiting)} start carrying riders on ${longRidesFrom(firstDay)}.`;
  if (riding.length === 0) return later;

  return `The ${describeKinds(riding)} are carrying riders now. ${later}`;
}

/**
 * The welcome card first-time visitors see once the fleet is live, with the
 * about video. Closing it shows the map.
 */
export default function Welcome({ vehicles, video, onClose, onShowVehicles }) {
  // Escape closes the card, unless the video player is open over it
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const ridingNow = ridingNowText(vehicles);

  return (
    <div
      className="coming-soon welcome"
      onClick={(event) => {
        // A click outside the card closes it
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="coming-soon-card" role="dialog" aria-labelledby="welcome-title">
        <div className="coming-soon-emoji" aria-hidden="true">🎄🚋🎁</div>
        <h1 id="welcome-title">Festibus season is here!</h1>
        <p>
          Track SEPTA's decorated holiday buses and trolleys live, with their
          routes and arrival times.
        </p>
        {ridingNow && <p className="welcome-riding">{ridingNow}</p>}
        {video && <VideoTeaser video={video} />}
        <div className="welcome-actions">
          <button className="welcome-primary" onClick={onClose} autoFocus>
            Show me the map! »
          </button>
          <button className="welcome-secondary" onClick={onShowVehicles}>
            See all {vehicles.length} vehicles
          </button>
        </div>
      </div>
    </div>
  );
}
