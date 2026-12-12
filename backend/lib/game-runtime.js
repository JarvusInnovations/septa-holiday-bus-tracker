// Opens Festibus Spotter's store and starts recording position history, but
// only once the fleet config has a game block. A tracker without the game
// never loads SQLite.

import { getFleet } from './fleet.js';
import { setFleetPositionListener, rememberLastSeen } from './bus-positions.js';

let opening = null;
let runtime = null;

/** The open store and position recorder, opening them the first time. */
export function openGame() {
  if (!opening) {
    opening = (async () => {
      const { GameStore } = await import('./game-store.js');
      const { PositionRecorder } = await import('./position-history.js');
      const store = new GameStore();
      const recorder = new PositionRecorder(store);
      console.log(`[Game] Opened the game store in ${store.dir}`);
      runtime = { store, recorder };
      return runtime;
    })().catch((error) => {
      opening = null;
      throw error;
    });
  }
  return opening;
}

/**
 * Record each poll's fleet positions while the game is configured, and bring
 * back last-seen positions from the history after a restart.
 */
export async function startGame() {
  setFleetPositionListener((reports) => {
    if (!getFleet().game) return;
    if (!runtime) {
      // The game block was just added: open the store, and record from the next poll
      openGame().catch((error) => console.error('[Game] Could not open the game store:', error.message));
      return;
    }
    runtime.recorder.record(reports);
  });

  if (getFleet().game) {
    const { recorder } = await openGame();
    rememberLastSeen(recorder.lastSeen());
  }
}

export function closeGame() {
  runtime?.store.close();
  runtime = null;
  opening = null;
}
