import { useEffect } from 'react';
import './Sidebar.css';
import BusIcon from './icons/BusIcon';
import TrolleyIcon from './icons/TrolleyIcon';
import GitHubIcon from './icons/GitHubIcon';
import VideoTeaser from './VideoTeaser';
import { notRidingYet, shortRidesFrom } from './ridesFrom';

// The road catch's photo when there is one, else the display stamp's
function thumbOf(held, thumbs) {
  const entry = held?.road ?? held?.display;
  return entry ? thumbs?.get(entry.id) : undefined;
}

function statusLabel(vehicle) {
  if (notRidingYet(vehicle) && vehicle.status !== 'last_seen') {
    return `From ${shortRidesFrom(vehicle.ridesFrom)}`;
  }

  switch (vehicle.status) {
    case 'in_service':
      return vehicle.routeId ? `Route ${vehicle.routeId}` : 'In service';
    case 'parked':
      return 'Parked';
    case 'last_seen':
      return `Last seen ${vehicle.lastSeen}`;
    default:
      return 'Not out';
  }
}

/**
 * A row in the vehicle list. Once a rider plays Festibus Spotter it also
 * carries their marks for the vehicle and a thumbnail that opens its card.
 */
function VehicleRow({ vehicle, onSelect, held, thumbUrl, stampLabel, onOpenCard }) {
  const Icon = vehicle.type === 'trolley' ? TrolleyIcon : BusIcon;
  const onMap = vehicle.status !== 'not_reporting';
  const heading = [vehicle.id, vehicle.district].filter(Boolean).join(' · ');

  return (
    <li>
      <button
        className="vehicle-row"
        onClick={() => onSelect(vehicle.id)}
        disabled={!onMap}
        title={onMap ? 'Show on the map' : undefined}
      >
        <Icon color={vehicle.color} size={20} />
        <span className="vehicle-text">
          <span className="vehicle-heading">{heading}</span>
          {vehicle.name && <span className="vehicle-name">{vehicle.name}</span>}
          {held && (
            <span className="spotter-marks">
              {held.road && <span className="spotter-mark spotter-mark-caught">✓ Caught</span>}
              {held.display && <span className="spotter-mark spotter-mark-stamp">★ {stampLabel}</span>}
              {(held.road?.test || held.display?.test) && <span className="spotter-mark spotter-mark-test">Test</span>}
            </span>
          )}
        </span>
        <span className={`vehicle-status vehicle-status-${vehicle.status}`}>
          {statusLabel(vehicle)}
        </span>
      </button>
      {held && (
        <button
          className={held.road ? 'spotter-thumb' : 'spotter-thumb spotter-thumb-stamp'}
          onClick={() => onOpenCard(vehicle.id)}
          aria-label={`Your card for ${vehicle.name || vehicle.id}`}
        >
          {thumbUrl && <img src={thumbUrl} alt="" />}
        </button>
      )}
    </li>
  );
}

export default function Sidebar({
  isOpen,
  onClose,
  comingSoon,
  vehicles,
  video,
  onSelectVehicle,
  gamePanel = null,
  holdings = null,
  thumbs = null,
  stampLabel = null,
  onOpenCard = null,
}) {
  // Escape closes the sidebar
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event) => {
      // Leave Escape to the video player while it's open
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      <aside
        className={`sidebar ${isOpen ? 'sidebar-open' : 'sidebar-closed'}`}
        // Keep the off-screen sidebar out of the tab order and away from screen readers
        inert={!isOpen}
      >
        <header className="sidebar-header">
          <h2>Welcome!</h2>
          <button
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label="Close sidebar"
          >
            &times;
          </button>
        </header>

        <div className="sidebar-content">
          <p className="disclaimer">UNOFFICIAL Festibus Tracker</p>
          {comingSoon ? (
            <p className="intro">
              This year's Festibuses haven't hit the streets yet! Once they
              do, you'll see live positions of SEPTA's decorated holiday buses
              and trolleys here, plus their routes and arrival times. Check
              back soon!
            </p>
          ) : (
            <p className="intro">
              See live positions of SEPTA's decorated holiday buses and trolleys,
              plus their routes for the next 30 minutes. Zoom in to see stops,
              then tap one to check arrival times.
            </p>
          )}

          {gamePanel}

          {video && (
            <div className="sidebar-video">
              <VideoTeaser video={video} />
            </div>
          )}

          {vehicles.length > 0 && (
            <>
              <h3>Holiday Vehicles</h3>
              <ul className="vehicle-list">
                {vehicles.map((vehicle) => (
                  <VehicleRow
                    key={vehicle.id}
                    vehicle={vehicle}
                    onSelect={onSelectVehicle}
                    held={holdings?.get(vehicle.id)}
                    thumbUrl={thumbOf(holdings?.get(vehicle.id), thumbs)}
                    stampLabel={stampLabel}
                    onOpenCard={onOpenCard}
                  />
                ))}
              </ul>
              <p className="vehicle-note">
                Tap a vehicle to find it on the map. Not all vehicles run at the same time.
              </p>
            </>
          )}

          {!comingSoon && (
            <button className="show-map-btn" onClick={onClose}>
              Show me the map! »
            </button>
          )}

          <a
            href="https://github.com/JarvusInnovations/septa-holiday-bus-tracker"
            target="_blank"
            rel="noopener noreferrer"
            className="source-link"
          >
            <GitHubIcon size={14} /> Source Code
          </a>
        </div>
      </aside>

      {isOpen && (
        <div
          className="sidebar-overlay"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
    </>
  );
}
