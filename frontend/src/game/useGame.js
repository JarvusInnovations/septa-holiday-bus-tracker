import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import { previewRequested, gameVisibility } from './visibility';
import { testRequested, activeTest, leaveTestMode } from './testMode';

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
export default function useGame(enabled = true, vehicles = []) {
  const [token, setToken] = useState(() => api.loadToken());
  const [game, setGame] = useState(null);
  // Opened with ?spotter=preview, now or earlier in this visit
  // A tester's one-vehicle override (?spotter=test&bus=...&at=lat,lon), which also shows the game
  const [testRequest] = useState(() => testRequested(window.location.search, sessionStore()));
  const [previewing] = useState(() => previewRequested(window.location.search, sessionStore()) || Boolean(testRequest));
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
  const testing = activeTest(testRequest, vehicles, Boolean(game?.testMode));
  const preview = visibility === 'preview' || Boolean(testing);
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

  // The token for actions, current even between a start and the next render:
  // a photo picked straight after Start must be sent as the new player
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const testingRef = useRef(null);
  useEffect(() => {
    testingRef.current = testing;
  }, [testing]);

  const leaveTest = useCallback(() => {
    leaveTestMode(sessionStore());
    window.location.href = window.location.pathname;
  }, []);

  const refetch = useCallback(async () => setGame(await api.fetchGame(tokenRef.current)), []);

  const start = useCallback(async (fields) => {
    const { token: newToken } = await api.startGame(fields);
    api.saveToken(newToken);
    tokenRef.current = newToken;
    setToken(newToken);
    setGame(await api.fetchGame(newToken));
  }, []);

  const submit = useCallback(
    async (file, positionPromise) => {
      const position = await positionPromise;
      const result = await api.submitCatch(tokenRef.current, file, position, testingRef.current);
      await refetch();
      return result;
    },
    [refetch]
  );

  const choose = useCallback(
    async (catchId, vehicleId) => {
      const result = await api.chooseVehicle(tokenRef.current, catchId, vehicleId);
      await refetch();
      return result;
    },
    [refetch]
  );

  const giveUp = useCallback(
    async (catchId) => {
      await api.giveUpChoice(tokenRef.current, catchId);
      await refetch();
    },
    [refetch]
  );

  const saveEmail = useCallback(
    async (email) => {
      await api.saveEmail(tokenRef.current, email);
      await refetch();
    },
    [refetch]
  );

  const setPhotoPermission = useCallback(
    async (allowed) => {
      await api.setPhotoPermission(tokenRef.current, allowed);
      await refetch();
    },
    [refetch]
  );

  // A catch's photo, or a waiting choice's, and their thumbnails
  const photo = useCallback((id) => api.fetchPhoto(tokenRef.current, id, 'full'), []);
  const thumb = useCallback((id) => api.fetchPhoto(tokenRef.current, id, 'thumb'), []);

  return {
    game,
    status,
    running,
    visible,
    preview,
    testing,
    leaveTest,
    started,
    holdings,
    thumbs,
    start,
    submit,
    choose,
    giveUp,
    saveEmail,
    setPhotoPermission,
    photo,
    thumb,
  };
}
