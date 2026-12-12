// Whether the rider closed the first-run pointer earlier in this visit.

const DISMISSED_KEY = 'festibus-spotter-pointer-dismissed';

/** Whether the rider closed the pointer earlier in this visit. */
export function pointerDismissed() {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPointer() {
  try {
    sessionStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    // It just shows again on the next page
  }
}
