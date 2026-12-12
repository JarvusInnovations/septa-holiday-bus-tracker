// Opens Festibus Spotter's storage and position history, but only once the
// fleet config has a game block. A tracker without the game never touches
// storage.

import { getFleet } from './fleet.js';
import { setFleetPositionListener, rememberLastSeen } from './bus-positions.js';

let opening = null;
let runtime = null;

/** The game's store and position history, opened the first time. */
export function openGame() {
  if (!opening) {
    opening = (async () => {
      const { createStorage } = await import('./storage/index.js');
      const { GameStore } = await import('./game-store.js');
      const { PositionHistory } = await import('./position-history.js');
      const storage = await createStorage();
      const history = new PositionHistory(storage);
      await history.load();
      history.start();
      console.log(`[Game] Keeping the game's data in ${storage.kind === 'gcs' ? 'the bucket' : 'a local directory'}`);
      runtime = { storage, store: new GameStore(storage), history };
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
 * back last-seen positions from the history after a restart. Throws if the
 * game is configured but has no storage, so the server fails at startup.
 */
export async function startGame() {
  setFleetPositionListener((reports) => {
    if (!getFleet().game) return;
    if (!runtime) {
      // The game block was just added: open storage, and record from the next poll
      openGame().catch((error) => console.error("[Game] Could not open the game's storage:", error.message));
      return;
    }
    runtime.history.record(reports);
  });

  if (getFleet().game) {
    const { history } = await openGame();
    rememberLastSeen(history.lastSeen());
  }
}

/** Save the position history and let go. */
export async function closeGame() {
  const current = runtime;
  runtime = null;
  opening = null;
  await current?.history.stop();
}

/**
 * Whether test catches are allowed (a tester may move one vehicle to given
 * coordinates for their own catch check). On unless GAME_TEST_MODE is false.
 */
export function gameTestMode(env = process.env) {
  return !['0', 'false'].includes(String(env.GAME_TEST_MODE ?? '').trim().toLowerCase());
}

/** Whether the game is open to everyone (GAME_PUBLIC=1 or true), rather than to testers only. */
export function gameIsPublic(env = process.env) {
  return ['1', 'true'].includes(String(env.GAME_PUBLIC ?? '').trim().toLowerCase());
}
