// Checking a photo, as a sequence of screens: "checking" from the moment the
// photo is chosen, "locating" while the browser asks for the phone's location,
// then exactly one of a result ("done", which may be a choice), "error" or
// "location_failed". Plain JS with its steps passed in, so every way through
// it can be tested without a browser.

import { locationStep } from './locationPlan.js';

/** The screen is waiting on the upload and the check: masked, and not dismissable. */
export const isChecking = (outcome) => outcome?.state === 'checking';

/**
 * Check one photo.
 *
 * Its own location and time are used when it has them, and then the phone's
 * location is never asked for. Only a photo without them needs the phone's
 * location, asked now, after the photo. On a refusal or no answer the photo
 * is kept, so the rider can try the location again without a new photo.
 *
 * @param {Blob} photo
 * @param {object} steps
 * @param {(outcome: object) => void} steps.show - put a screen up
 * @param {() => boolean} steps.isCurrent - false once a newer check (or a cancel) has taken over
 * @param {() => Promise|null} steps.starting - the player being created, if a photo was picked straight after Start
 * @param {(photo: Blob) => Promise<boolean>} steps.readPhotoLocation
 * @param {() => Promise<string|undefined>} steps.locationPermission
 * @param {() => Promise<object>} steps.browserLocation - { position } or { failure }
 * @param {(photo: Blob, position: object|null) => Promise<object>} steps.submit - the upload and the server's check
 * @param {object} [options]
 * @param {boolean} [options.needLocation] - ask the phone's location without looking in the photo
 */
export async function runPhotoCheck(photo, steps, { needLocation = false } = {}) {
  const { show, isCurrent } = steps;
  show({ state: 'checking' });
  try {
    const starting = steps.starting();
    if (starting) await starting;
    let askPhone = needLocation;
    // At most twice: the second time when the server found no location in a
    // photo this page thought had one
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const ownLocation = askPhone ? false : await steps.readPhotoLocation(photo);
      let position = null;
      const step = locationStep(ownLocation, ownLocation ? undefined : await steps.locationPermission());
      if (step !== 'none') {
        // Already allowed: a silent reading. Otherwise say why while the browser asks.
        if (step === 'explain' && isCurrent()) show({ state: 'locating' });
        const reading = await steps.browserLocation();
        if (!isCurrent()) return;
        if (reading.failure) {
          show({ state: 'location_failed', reason: reading.failure });
          return;
        }
        position = reading.position;
        show({ state: 'checking' });
      }
      const data = await steps.submit(photo, position);
      if (!isCurrent()) return;
      if (data.result === 'no_location' && !position && attempt === 0) {
        askPhone = true;
        continue;
      }
      show({ state: 'done', data });
      return;
    }
  } catch (error) {
    if (isCurrent()) show({ state: 'error', message: error.message || 'Something went wrong. Try again.' });
  }
}

/** What the checking screen says while it waits, under its title. */
export const CHECKING_TEXT = 'Looking for the Festibuses that were near you when it was taken.';
export const KEEP_OPEN_TEXT = 'Keep this open while your photo is checked.';
