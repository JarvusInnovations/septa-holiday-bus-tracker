import { useState } from 'react';
import EmailForm from './EmailForm';
import { GAME_NAME } from './text';
import { LIBRARY_INPUT_ID } from './ids';
import PreviewTag from './PreviewTag';
import { TagLabel } from './tagContext';

/**
 * Festibus Spotter's part of the sidebar: progress, the email address, the
 * photo permission, adding a photo already taken, and the rules.
 */
export default function SpotterPanel({ game, onStart, onShowRules }) {
  const [permissionBusy, setPermissionBusy] = useState(false);
  if (!game.visible) return null;

  const data = game.game;
  const progress = data?.progress;
  const player = data?.player;

  return (
    <TagLabel.Provider value={game.testing ? 'Test' : 'Preview'}>
    <section className="spotter-panel" aria-labelledby="spotter-panel-title">
      <h3 id="spotter-panel-title">
        📸 {GAME_NAME} {game.preview && <PreviewTag />}
      </h3>
      {!game.started ? (
        <>
          <p className="spotter-panel-text">
            Catch the Festibuses by taking photos of them up close. The three riders who catch the most win a SEPTA
            Store gift card.
          </p>
          {game.running && (
            <button className="spotter-button" onClick={onStart}>
              Play {GAME_NAME}
            </button>
          )}
        </>
      ) : (
        <>
          <p className="spotter-panel-progress">
            <strong>
              {progress.road} of {progress.total}
            </strong>{' '}
            caught on the road
            {progress.display > 0 && (
              <span className="spotter-panel-stamps">
                {' '}
                · {progress.display} display {progress.display === 1 ? 'stamp' : 'stamps'}
              </span>
            )}
          </p>
          {player.email ? (
            <p className="spotter-panel-text">
              You're in the running. We'll reach you at <strong>{player.email}</strong> if you win. Your collection is
              kept in this browser.
            </p>
          ) : (
            game.running && <EmailForm onSave={game.saveEmail} nudge={progress.road + progress.display > 0} />
          )}
          {game.running && (
            <label htmlFor={LIBRARY_INPUT_ID} className="spotter-button spotter-button-quiet" role="button">
              Add a photo you already took
            </label>
          )}
          <label className="spotter-check spotter-check-dark">
            <input
              type="checkbox"
              checked={player.photoPermission}
              disabled={!game.running || permissionBusy}
              onChange={async (event) => {
                setPermissionBusy(true);
                try {
                  await game.setPhotoPermission(event.target.checked);
                } finally {
                  setPermissionBusy(false);
                }
              }}
            />
            <span>SEPTA may use my photos, with nothing that identifies me.</span>
          </label>
          <p className="spotter-panel-hint">Tap a photo in the list below to see its card.</p>
        </>
      )}
      <button type="button" className="spotter-link spotter-link-dark" onClick={onShowRules}>
        Rules and privacy
      </button>
    </section>
    </TagLabel.Provider>
  );
}
