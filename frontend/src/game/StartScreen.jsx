import { useEffect, useState } from 'react';
import { currentPosition, phoneKind } from './device';
import { GAME_NAME } from './text';
import PreviewTag from './PreviewTag';

function photoStep(phone) {
  if (phone === 'android') return 'Tap Catch and your camera opens. Snap the bus or trolley.';
  if (phone === 'iphone') {
    return 'Tap Catch, then take a photo or pick one from your library. Library photos keep their time and place, so you can add them later.';
  }
  return 'Tap Catch and add your photo of the bus or trolley.';
}

/**
 * The start screen, shown on a rider's first tap on Catch: how it works, the
 * age box, the photo permission box, the optional email, and the rules.
 */
export default function StartScreen({ onStart, onClose, onShowRules, preview = false }) {
  // Ticked to begin with, like the photo permission; the server still refuses a start without it
  const [adult, setAdult] = useState(true);
  const [photoPermission, setPhotoPermission] = useState(true);
  const [email, setEmail] = useState('');
  const [state, setState] = useState({ busy: false, error: null });

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  async function start(event) {
    event.preventDefault();
    setState({ busy: true, error: null });
    // Ask for location now, on this tap, so it's settled before the rider is
    // standing in front of a trolley. Playing works without it, by photo location.
    const asking = currentPosition({ timeoutMs: 10000 });
    try {
      await onStart({ ageConfirmed: true, photoPermission, email: email.trim() || null });
      await asking;
    } catch (error) {
      setState({ busy: false, error: error.message || "Couldn't start. Try again." });
    }
  }

  return (
    <div
      className="coming-soon welcome spotter-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="coming-soon-card spotter-card" role="dialog" aria-labelledby="spotter-start-title" onSubmit={start}>
        <button type="button" className="spotter-close" onClick={onClose} aria-label="Close">
          &times;
        </button>
        {preview && <PreviewTag />}
        <div className="coming-soon-emoji" aria-hidden="true">📸🚌✨</div>
        <h1 id="spotter-start-title">{GAME_NAME}</h1>
        <ol className="spotter-steps">
          <li>Find a Festibus on the map and get close to it.</li>
          <li>{photoStep(phoneKind())}</li>
          <li>We check where and when it was taken, and it joins your collection. The three riders who catch the most win a SEPTA Store gift card.</li>
        </ol>

        <label className="spotter-check">
          <input type="checkbox" checked={adult} onChange={(event) => setAdult(event.target.checked)} />
          <span>I am 18 or older</span>
        </label>
        <label className="spotter-check">
          <input
            type="checkbox"
            checked={photoPermission}
            onChange={(event) => setPhotoPermission(event.target.checked)}
          />
          <span>
            SEPTA may use my photos, with nothing that identifies me. You can change this later; it can't
            recall a photo SEPTA has already used.
          </span>
        </label>

        <label className="spotter-field">
          <span>Your email (optional)</span>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <small>An email address is needed to win. For now your collection is kept in this browser.</small>
        </label>

        {state.error && <p className="spotter-error">{state.error}</p>}

        <div className="welcome-actions">
          <button type="submit" className="welcome-primary" disabled={!adult || state.busy}>
            {state.busy ? 'Starting…' : 'Start spotting'}
          </button>
        </div>
        <button type="button" className="spotter-link" onClick={onShowRules}>
          Rules and privacy
        </button>
      </form>
    </div>
  );
}
