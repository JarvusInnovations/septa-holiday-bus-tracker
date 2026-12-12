import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import { previewRequested, gameVisibility } from './visibility';

function sessionStore() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// The game's state changes rarely (it opens and closes on set dates), so a
// slow refresh is plenty; the rider's own actions refresh it straight away
const REFRESH_MS = 5 * 60 * 1000;

/**
 * Festibus Spotter's state for this browser: whether the game is on, the
 * rider's collection, and the actions that change it.
 *
 * @param {boolean} enabled - false in test mode, where the game is never shown
 */
export default function useGame(enabled = true) {
  const [token, setToken] = useState(() => api.loadToken());
  const [game, setGame] = useState(null);
  // Opened with ?spotter=preview, now or earlier in this visit
  const [previewing] = useState(() => previewRequested(window.location.search, sessionStore()));
  // Small photos for the vehicle list, by catch id
  const [thumbs, setThumbs] = useState(() => new Map());
  const thumbsRef = useRef(thumbs);

  const refresh = useCallback(async () => {
    try {
      setGame(await api.fetchGame(token));
    } catch (error) {
      // The tracker works without the game; try again on the next refresh
      console.error('Error fetching the game:', error);
    }
  }, [token]);

  useEffect(() => {
    if (!enabled) return undefined;
    // Fetched on load, then now and again
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, refresh]);

  // Load a thumbnail for each catch we don't have one for yet
  useEffect(() => {
    if (!token || !game?.catches) return;
    let cancelled = false;
    for (const entry of game.catches) {
      if (thumbsRef.current.has(entry.id)) continue;
      thumbsRef.current.set(entry.id, null);
      api
        .fetchPhoto(token, entry.id, 'thumb')
        .then((blob) => {
          if (cancelled) return;
          const next = new Map(thumbsRef.current);
          next.set(entry.id, URL.createObjectURL(blob));
          thumbsRef.current = next;
          setThumbs(next);
        })
        .catch(() => thumbsRef.current.delete(entry.id));
    }
    return () => {
      cancelled = true;
    };
  }, [token, game]);

  const status = game?.status ?? 'off';
  const running = status === 'running' || status === 'uploads';
  // Shown to everyone once public; before that, only in a preview
  const visibility = enabled ? gameVisibility(game, previewing) : 'hidden';
  const visible = visibility !== 'hidden';
  const preview = visibility === 'preview';
  const started = Boolean(token && game?.player);

  /** What the rider holds for each vehicle: { road, display }, each a catch or undefined. */
  const holdings = useMemo(() => {
    const map = new Map();
    for (const entry of game?.catches ?? []) {
      const held = map.get(entry.vehicleId) ?? {};
      held[entry.kind] = entry;
      map.set(entry.vehicleId, held);
    }
    return map;
  }, [game]);

  const start = useCallback(async (fields) => {
    const { token: newToken } = await api.startGame(fields);
    api.saveToken(newToken);
    setToken(newToken);
    setGame(await api.fetchGame(newToken));
  }, []);

  const submit = useCallback(
    async (file, positionPromise) => {
      const position = await positionPromise;
      const result = await api.submitCatch(token, file, position);
      setGame(await api.fetchGame(token));
      return result;
    },
    [token]
  );

  const choose = useCallback(
    async (catchId, vehicleId) => {
      const result = await api.chooseVehicle(token, catchId, vehicleId);
      setGame(await api.fetchGame(token));
      return result;
    },
    [token]
  );

  const saveEmail = useCallback(
    async (email) => {
      await api.saveEmail(token, email);
      setGame(await api.fetchGame(token));
    },
    [token]
  );

  const setPhotoPermission = useCallback(
    async (allowed) => {
      await api.setPhotoPermission(token, allowed);
      setGame(await api.fetchGame(token));
    },
    [token]
  );

  const photo = useCallback((catchId) => api.fetchPhoto(token, catchId, 'full'), [token]);

  return {
    game,
    status,
    running,
    visible,
    preview,
    started,
    holdings,
    thumbs,
    start,
    submit,
    choose,
    saveEmail,
    setPhotoPermission,
    photo,
  };
}
