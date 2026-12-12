// Whether Festibus Spotter shows on this page. The game can be on (taking
// catches) without being public: then it shows only to testers who opened
// the page with ?spotter=preview, remembered for the rest of the visit.
// This decides what the page shows; it is not a security boundary, and the
// API answers the same either way.

export const PREVIEW_PARAM = 'spotter';
export const PREVIEW_VALUE = 'preview';
export const PREVIEW_STORAGE_KEY = 'festibus-spotter-preview';

/**
 * Whether this visit is a preview: the page was opened with ?spotter=preview
 * now, or earlier in the same visit.
 *
 * @param {string} search - location.search
 * @param {object|null} session - sessionStorage, or null where it can't be used
 */
export function previewRequested(search, session) {
  const asked = new URLSearchParams(search).get(PREVIEW_PARAM) === PREVIEW_VALUE;
  try {
    if (asked) session?.setItem(PREVIEW_STORAGE_KEY, '1');
    return asked || session?.getItem(PREVIEW_STORAGE_KEY) === '1';
  } catch {
    // Storage can be unavailable; the parameter still works on the page it's on
    return asked;
  }
}

/**
 * How the game shows: hidden, shown as a preview (with a "Preview" tag), or
 * shown to everyone.
 *
 * @param {object|null} game - GET /api/game
 * @param {boolean} preview - from previewRequested()
 * @returns {'hidden'|'preview'|'public'}
 */
export function gameVisibility(game, preview) {
  const status = game?.status;
  if (status !== 'running' && status !== 'uploads' && status !== 'closed') return 'hidden';
  if (game.public) return 'public';
  return preview ? 'preview' : 'hidden';
}
