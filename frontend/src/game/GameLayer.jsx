import { useCallback, useRef, useState } from 'react';
import StartScreen from './StartScreen';
import CatchResult from './CatchResult';
import CatchCard from './CatchCard';
import { currentPosition, phoneKind } from './device';
import PreviewTag from './PreviewTag';
import './Game.css';

export const CAMERA_INPUT_ID = 'spotter-camera';
export const LIBRARY_INPUT_ID = 'spotter-library';

/**
 * Festibus Spotter over the map: the Catch button and progress, the start
 * screen, the photo step, the result, and the cards.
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
  // The browser's location, asked for on the tap that opens the camera or picker
  const positionRef = useRef(null);
  const phone = phoneKind();

  const askPosition = useCallback(() => {
    positionRef.current = currentPosition();
  }, []);

  const onFile = useCallback(
    async (event) => {
      const picked = event.target.files?.[0];
      // Let the same photo be picked again later
      event.target.value = '';
      if (!picked) return;
      setFile(picked);
      setOutcome({ state: 'checking' });
      try {
        const data = await game.submit(picked, positionRef.current ?? currentPosition());
        setOutcome({ state: 'done', data });
      } catch (error) {
        setOutcome({ state: 'error', message: error.message || 'Something went wrong. Try again.' });
      }
    },
    [game]
  );

  const choose = useCallback(
    async (catchId, vehicleId) => {
      try {
        setOutcome({ state: 'done', data: await game.choose(catchId, vehicleId) });
      } catch (error) {
        setOutcome({ state: 'error', message: error.message || 'Something went wrong. Try again.' });
      }
    },
    [game]
  );

  const closeOutcome = useCallback(() => {
    if (outcome?.state === 'checking') return;
    setOutcome(null);
    setFile(null);
  }, [outcome]);

  if (!game.visible) return null;

  const progress = game.game?.progress;
  const pending = game.game?.choosing ?? [];
  const cardHeld = cardVehicleId ? game.holdings.get(cardVehicleId) : null;

  return (
    <>
      {/* Android opens the camera directly (its photos keep their location);
          everywhere else gets the usual picker, which offers the library */}
      <input
        id={CAMERA_INPUT_ID}
        className="spotter-file-input"
        type="file"
        accept="image/*"
        {...(phone === 'android' ? { capture: 'environment' } : {})}
        onClick={askPosition}
        onChange={onFile}
        tabIndex={-1}
        aria-hidden="true"
      />
      <input
        id={LIBRARY_INPUT_ID}
        className="spotter-file-input"
        type="file"
        accept="image/*"
        onClick={askPosition}
        onChange={onFile}
        tabIndex={-1}
        aria-hidden="true"
      />

      <div className="spotter-dock">
        {game.preview && <PreviewTag />}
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
        {game.started && pending.length > 0 && (
          <button
            type="button"
            className="spotter-progress spotter-pending"
            onClick={() =>
              setOutcome({ state: 'done', data: { result: 'choose', catch: pending[0], candidates: pending[0].candidates } })
            }
          >
            Pick which Festibus
          </button>
        )}
        {game.running &&
          (game.started ? (
            <label htmlFor={CAMERA_INPUT_ID} className="spotter-catch-btn" role="button">
              <span aria-hidden="true">📸</span> Catch
            </label>
          ) : (
            <button type="button" className="spotter-catch-btn" onClick={onOpenStart}>
              <span aria-hidden="true">📸</span> Catch
            </button>
          ))}
      </div>

      {startOpen && !game.started && (
        <StartScreen preview={game.preview} onStart={async (fields) => {
          await game.start(fields);
          onCloseStart();
        }} onClose={onCloseStart} onShowRules={onShowRules} />
      )}

      {outcome && (
        <CatchResult
          outcome={outcome}
          file={file}
          vehicles={vehicles}
          game={game.game}
          preview={game.preview}
          onChoose={choose}
          onClose={closeOutcome}
          onOpenCard={(vehicleId) => {
            closeOutcome();
            onOpenCard(vehicleId);
          }}
          onSaveEmail={game.saveEmail}
        />
      )}

      {cardHeld && (
        <CatchCard
          vehicle={vehicles.find((v) => v.id === cardVehicleId)}
          held={cardHeld}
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
    </>
  );
}
