import { useState } from 'react';

/**
 * The optional email address. It is what makes a rider eligible to win;
 * version 1 keeps the collection in this browser and sends no email.
 */
export default function EmailForm({ onSave, compact = false, nudge = false }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState({ busy: false, error: null });

  async function submit(event) {
    event.preventDefault();
    setState({ busy: true, error: null });
    try {
      await onSave(email);
      setState({ busy: false, error: null });
    } catch (error) {
      setState({ busy: false, error: error.message || "Couldn't save that. Try again." });
    }
  }

  return (
    <form className={compact ? 'spotter-email spotter-email-compact' : 'spotter-email'} onSubmit={submit}>
      <p className="spotter-email-why">
        An email address is needed to win. For now your collection is kept in this browser.
      </p>
      {/* Leaving an address is what makes a rider eligible to win: flagged as their move when they have catches */}
      <div className={nudge ? 'spotter-email-row spotter-nudge' : 'spotter-email-row'}>
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-label="Your email address"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <button type="submit" disabled={state.busy}>
          {state.busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {state.error && <p className="spotter-error">{state.error}</p>}
    </form>
  );
}
