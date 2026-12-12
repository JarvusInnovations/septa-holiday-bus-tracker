// Words and small helpers shared by the game's screens.

import { longRidesFrom } from '../ridesFrom';

export const GAME_NAME = 'Festibus Spotter';

export function vehicleTitle(vehicle) {
  if (!vehicle) return 'a Festibus';
  const kind = vehicle.type === 'trolley' ? 'Trolley' : 'Bus';
  return vehicle.name || `${kind} ${vehicle.id}`;
}

export function vehicleDetails(vehicle) {
  if (!vehicle) return '';
  const kind = vehicle.type === 'trolley' ? 'Trolley' : 'Bus';
  return [`${kind} ${vehicle.id}`, vehicle.district && `${vehicle.district} District`].filter(Boolean).join(' · ');
}

/** "Monday, December 21", or a plain phrase once the date is no longer known */
export function roadFromText(vehicle) {
  return vehicle?.ridesFrom ? longRidesFrom(vehicle.ridesFrom) : 'the day it starts carrying riders';
}

/** Share a catch through the phone's share sheet. Resolves false if there is none. */
export async function shareCatch({ blob, vehicle, progress }) {
  if (!navigator.share) return false;
  const text = `I spotted the ${vehicleTitle(vehicle)} Festibus! ${progress.road} of ${progress.total} caught so far in ${GAME_NAME}.`;
  const url = window.location.origin;
  try {
    if (blob) {
      const file = new File([blob], `festibus-${vehicle?.id ?? 'catch'}.jpg`, { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `${text} ${url}`, title: GAME_NAME });
        return true;
      }
    }
    await navigator.share({ text, url, title: GAME_NAME });
    return true;
  } catch {
    // Closing the share sheet without sharing is not an error
    return true;
  }
}

export const canShare = () => typeof navigator !== 'undefined' && Boolean(navigator.share);
