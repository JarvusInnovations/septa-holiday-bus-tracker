import { useCallback, useEffect, useRef, useState } from 'react';
import StartScreen from './StartScreen';
import CatchResult from './CatchResult';
import CatchCard from './CatchCard';
import CatchPointer from './CatchPointer';
import { pointerDismissed, dismissPointer } from './pointerMemory';
import { phoneKind, readPhotoLocation, locationPermission, browserLocation } from './device';
import { locationStep } from './locationPlan';
import { CAMERA_INPUT_ID, LIBRARY_INPUT_ID } from './ids';
import PreviewTag from './PreviewTag';
import { TagLabel } from './tagContext';
import './Game.css';

/**
 * Festibus Spotter over the map: the Catch button and progress, the first-run
 * pointer, the start screen, the photo step, the result, and the cards.
 */
export default function GameLayer({
  game,
  vehicles,
  startOpen,
  onOpenStart,
  onCloseStart,
  cardVehicleId,
  onOpenCard,
  onCloseCard,
  onShowRules,
  onShowCollection,
  onShowOnMap,
}) {
  const [outcome, setOutcome] = useState(null);
  const [file, setFile] = useState(null);
  // The start screen was opened by tapping Catch, so Start goes on to the photo
  const [startFromCatch, setStartFromCatch] = useState(false);
  const [pointerHidden, setPointerHidden] = useState(pointerDismissed);
  // Each photo check gets a number, so a location answer that arrives after
  // the rider moved on (cancelled, or picked another photo) is ignored
  const checkRef = useRef(0);
  // A start still on its way when the photo comes back
  const startingRef = useRef(null);
  // A waiting choice is shown once on arrival; after that, Catch shows it
  const resumedRef = useRef(false);
  const catchButtonRef = useRef(null);
  const outcomeRef = useRef(null);
  useEffect(() => {
    outcomeRef.current = outcome;
  }, [outcome]);
  const phone = phoneKind();

  /**
   * Check a photo. Its own location and time are used when it has them, and
   * then the phone's location is never asked for. Only a photo without them
   * needs the phone's location, asked now, after the photo: never in the tap
   * that opened the camera, where the two prompts collided on a real phone.
   * On a refusal or no answer the photo is kept, so the rider can try the
   * location again without a new photo.
   */
  const checkPhoto = useCallback(
    async (photo, { needLocation = false } = {}) => {
      const check = ++checkRef.current;
      const current = () => check === checkRef.current;
      setOutcome({ state: 'checking' });
      try {
        // Picked straight after Start: send it once the player exists
        if (startingRef.current) await startingRef.current;
        let askPhone = needLocation;
        // At most twice: the second time when the server found no location in
        // a photo this page thought had one
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const ownLocation = askPhone ? false : await readPhotoLocation(photo);
          let position = null;
          const step = locationStep(ownLocation, ownLocation ? undefined : await locationPermission());
          if (step !== 'none') {
            // Already allowed: a silent reading. Otherwise say why while the browser asks.
            if (step === 'explain' && current()) setOutcome({ state: 'locating' });
            const reading = await browserLocation();
            if (!current()) return;
            if (reading.failure) {
              setOutcome({ state: 'location_failed', reason: reading.failure });
              return;
            }
            position = reading.position;
            setOutcome({ state: 'checking' });
          }
          const data = await game.submit(photo, position);
          if (!current()) return;
          if (data.result === 'no_location' && !position && attempt === 0) {
            askPhone = true;
            continue;
          }
          setOutcome({ state: 'done', data });
          return;
        }
      } catch (error) {
        if (current()) setOutcome({ state: 'error', message: error.message || 'Something went wrong. Try again.' });
      } finally {
        startingRef.current = null;
      }
    },
    [game]
  );

  const onFile = useCallback(
    (event) => {
      const picked = event.target.files?.[0];
      // Let the same photo be picked again later
      event.target.value = '';
      if (!picked) return;
      setFile(picked);
      checkPhoto(picked);
    },
    [checkPhoto]
  );

  // Try the location again for the same photo, after a refusal or no answer
  const retryLocation = useCallback(() => {
    if (file) checkPhoto(file, { needLocation: true });
  }, [file, checkPhoto]);

  // Stop waiting for a location answer; the photo is kept for a retry
  const stopLocating = useCallback(() => {
    checkRef.current += 1;
    setOutcome({ state: 'location_failed', reason: 'stopped' });
  }, []);

  const closeStart = useCallback(() => {
    setStartFromCatch(false);
    onCloseStart();
  }, [onCloseStart]);

  const openStartFromCatch = useCallback(() => {
    setStartFromCatch(true);
    onOpenStart();
  }, [onOpenStart]);

  /**
   * Start, from the start screen. When it was opened by tapping Catch, go
   * straight on into the photo step: open the camera or picker first, while
   * this is still the rider's tap (browsers open a file picker only from a
   * tap), and nothing else in that tap; then create the player while the
   * rider takes the photo.
   */
  const startPlaying = useCallback(
    (fields) => {
      if (!startFromCatch) return game.start(fields).then(closeStart);
      document.getElementById(CAMERA_INPUT_ID)?.click();
      const starting = game.start(fields);
      startingRef.current = starting;
      closeStart();
      starting.catch((error) => {
        // If a photo is already on its way, its own error shows instead
        if (startingRef.current === starting) {
          startingRef.current = null;
          setOutcome({ state: 'error', message: error.message || "Couldn't start. Try again." });
        }
      });
      return starting;
    },
    [startFromCatch, game, closeStart]
  );

  /** Show a catch that is waiting on the rider's choice, with its photo. */
  const showWaiting = useCallback(
    (pending, { quiet = false } = {}) => {
      const show = (photo) => {
        // Shown on arrival only if nothing else is open by then
        if (quiet && outcomeRef.current) return;
        setFile(photo);
        setOutcome({ state: 'done', waiting: true, data: { result: 'choose', catch: pending, candidates: pending.candidates } });
      };
      game.photo(pending.id).then(show, () => show(null));
    },
    [game]
  );

  // Choices left waiting, oldest first. A rider coming back is shown the
  // oldest first, once; after that the reminder and Catch lead to it.
  const waitingAll = game.started ? (game.game?.choosing ?? []) : [];
  const waiting = waitingAll[0] ?? null;
  const waitingRef = useRef(null);
  useEffect(() => {
    waitingRef.current = waiting;
  }, [waiting]);

  // The waiting photo's thumbnail, for the reminder
  const [waitingThumb, setWaitingThumb] = useState({ id: null, url: null });
  const waitingId = waiting?.id ?? null;
  useEffect(() => {
    if (!waitingId) return undefined;
    let url = null;
    let cancelled = false;
    game
      .thumb(waitingId)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setWaitingThumb({ id: waitingId, url });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [waitingId, game]);

  useEffect(() => {
    if (!waiting || resumedRef.current || !game.visible) return;
    resumedRef.current = true;
    showWaiting(waiting, { quiet: true });
  }, [waiting, game.visible, showWaiting]);

  const choose = useCallback(
    async (catchId, vehicleId) => {
      try {
        // The usual catch or stamp screen follows
        setOutcome({ state: 'done', data: await game.choose(catchId, vehicleId) });
      } catch (error) {
        setOutcome({ state: 'error', message: error.message || 'Something went wrong. Try again.' });
      }
    },
    [game]
  );

  // After one waiting choice is settled or given up, step on to the next, oldest first
  const nextWaiting = useCallback(() => {
    const next = waitingRef.current;
    if (next) showWaiting(next);
  }, [showWaiting]);

  const giveUp = useCallback(
    async (catchId) => {
      await game.giveUp(catchId);
      setOutcome(null);
      setFile(null);
      // The refreshed list arrives with the next render; look then
      requestAnimationFrame(nextWaiting);
    },
    [game, nextWaiting]
  );

  const closeOutcome = useCallback(() => {
    if (outcome?.state === 'checking') return;
    // Closed while waiting for location: stop waiting
    if (outcome?.state === 'locating') checkRef.current += 1;
    setOutcome(null);
    setFile(null);
    if (outcome?.state === 'done' && outcome.data?.result === 'caught') nextWaiting();
  }, [outcome, nextWaiting]);

  if (!game.visible) return null;

  const progress = game.game?.progress;
  // Cards step through every vehicle in the list's order, wrapping at the ends:
  // the rider's own card where they hold one, a silhouette where they don't
  const cardIndex = game.started && cardVehicleId ? vehicles.findIndex((v) => v.id === cardVehicleId) : -1;
  const cardVehicle = cardIndex >= 0 ? vehicles[cardIndex] : null;
  const stepCard = (delta) => onOpenCard(vehicles[(cardIndex + delta + vehicles.length) % vehicles.length].id);
  const showPointer = game.running && !game.started && !pointerHidden && !startOpen && !outcome && !cardVehicle;

  return (
    <TagLabel.Provider value={game.testing ? 'Test' : 'Preview'}>
      {/* Android opens the camera directly (its photos keep their location);
          everywhere else gets the usual picker, which offers the library */}
      <input
        id={CAMERA_INPUT_ID}
        className="spotter-file-input"
        type="file"
        accept="image/*"
        {...(phone === 'android' ? { capture: 'environment' } : {})}
        onChange={onFile}
        tabIndex={-1}
        aria-hidden="true"
      />
      <input
        id={LIBRARY_INPUT_ID}
        className="spotter-file-input"
        type="file"
        accept="image/*"
        onChange={onFile}
        tabIndex={-1}
        aria-hidden="true"
      />

      {showPointer && (
        <CatchPointer
          targetRef={catchButtonRef}
          onDismiss={() => {
            dismissPointer();
            setPointerHidden(true);
          }}
        />
      )}

      <div className="spotter-dock">
        {game.preview && (
          <span className="spotter-dock-tag">
            <PreviewTag />
            {game.testing && (
              <button type="button" className="spotter-leave-test" onClick={game.leaveTest}>
                Leave test mode
              </button>
            )}
          </span>
        )}
        {game.started && progress && (
          <button type="button" className="spotter-progress" onClick={onShowCollection}>
            <strong>
              {progress.road} of {progress.total}
            </strong>
            {progress.display > 0 && (
              <span>
                {' '}
                · {progress.display} {progress.display === 1 ? 'stamp' : 'stamps'}
              </span>
            )}
          </button>
        )}
        {waiting && !outcome && (
          // The rider's move: a waiting photo comes before anything new
          <button type="button" className="spotter-reminder spotter-nudge" onClick={() => showWaiting(waiting)}>
            {waitingThumb.id === waiting.id && <img className="spotter-reminder-thumb" src={waitingThumb.url} alt="" />}
            <span className="spotter-reminder-text">
              <strong>Your catch isn't finished</strong>
              <span>
                Tap to pick which Festibus is in your photo
                {waitingAll.length > 1 ? ` · ${waitingAll.length} photos waiting` : ''}
              </span>
            </span>
          </button>
        )}
        {game.running &&
          (!game.started ? (
            <button
              ref={catchButtonRef}
              type="button"
              className={showPointer ? 'spotter-catch-btn spotter-nudge' : 'spotter-catch-btn'}
              onClick={openStartFromCatch}
            >
              <span aria-hidden="true">📸</span> Catch
            </button>
          ) : waiting ? (
            // A waiting choice is shown first, instead of starting a new photo
            <button type="button" className="spotter-catch-btn" onClick={() => showWaiting(waiting)}>
              <span aria-hidden="true">📸</span> Catch
            </button>
          ) : (
            <label htmlFor={CAMERA_INPUT_ID} className="spotter-catch-btn" role="button">
              <span aria-hidden="true">📸</span> Catch
            </label>
          ))}
      </div>

      {startOpen && !game.started && (
        <StartScreen
          preview={game.preview}
          continuesToPhoto={startFromCatch}
          onStart={startPlaying}
          onClose={closeStart}
          onShowRules={onShowRules}
        />
      )}

      {outcome && (
        <CatchResult
          outcome={outcome}
          file={file}
          vehicles={vehicles}
          game={game.game}
          holdings={game.holdings}
          preview={game.preview}
          onChoose={choose}
          onGiveUp={giveUp}
          onRetryLocation={retryLocation}
          onStopLocating={stopLocating}
          onLater={() => {
            // Left waiting: the reminder above Catch leads back to it
            setOutcome(null);
            setFile(null);
          }}
          onClose={closeOutcome}
          onOpenCard={(vehicleId) => {
            closeOutcome();
            onOpenCard(vehicleId);
          }}
          onSaveEmail={game.saveEmail}
        />
      )}

      {cardVehicle && (
        <CatchCard
          vehicle={cardVehicle}
          held={game.holdings.get(cardVehicle.id)}
          position={{ index: cardIndex + 1, total: vehicles.length }}
          onPrevious={() => stepCard(-1)}
          onNext={() => stepCard(1)}
          stampLabel={game.game?.settings?.displayStampLabel ?? 'Stamp'}
          progress={progress}
          preview={game.preview}
          loadPhoto={game.photo}
          onClose={onCloseCard}
          onShowOnMap={(id) => {
            onCloseCard();
            onShowOnMap(id);
          }}
        />
      )}
    </TagLabel.Provider>
  );
}
