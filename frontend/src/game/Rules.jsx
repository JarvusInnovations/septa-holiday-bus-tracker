import { useEffect } from 'react';
import { GAME_NAME } from './text';

const dayFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const formatDay = (iso) => dayFormat.format(new Date(iso)).replace(':00 ', ' ').replace(' AM', ' am').replace(' PM', ' pm');

/**
 * One page with the game's rules and its privacy notice. Opened at #rules,
 * from the start screen and from the collection.
 */
export default function Rules({ settings, onClose }) {
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const lastCatch = settings ? formatDay(settings.endsAt) : 'Thursday, December 31, 11:59 pm';
  const entriesClose = settings ? formatDay(settings.uploadsEndAt) : 'Sunday, January 3, 11:59 pm';
  const radius = settings?.catchRadiusMeters ?? 150;
  const stamp = settings?.displayStampLabel ?? 'Met at LOVE Park';

  return (
    <div className="spotter-rules" role="dialog" aria-labelledby="spotter-rules-title">
      <header className="spotter-rules-header">
        <h1 id="spotter-rules-title">{GAME_NAME}: rules and privacy</h1>
        <button type="button" className="sidebar-close-btn" onClick={onClose} aria-label="Close the rules">
          &times;
        </button>
      </header>
      <div className="spotter-rules-body">
        <h2>Who runs the game</h2>
        <p>
          {GAME_NAME} is run by the team behind this unofficial Festibus Tracker. SEPTA supplies the prizes and gets them
          to the winners.
        </p>

        <h2>Who can enter</h2>
        <p>Entrants must be 18 years of age or older at time of entry.</p>
        <p>SEPTA employees and their immediate family members are not eligible.</p>
        <p>A younger rider can hunt with a parent, on the parent's phone, as the parent's entry.</p>

        <h2>How to play</h2>
        <p>
          Find a Festibus, get close to it, and take a photo. We check where and when the photo was taken against where
          each Festibus was at that time. If one was within {radius} meters of you, you caught it. If more than one was
          that close, you pick the one in your photo.
        </p>
        <p>
          We use the location and time saved in your photo. If your photo has none, we use your phone's location at the
          moment you add it, and count the catch as happening then.
        </p>
        <p>Each photo catches one vehicle. You can catch each vehicle once on the road, and stamp it once on display.</p>

        <h2>Display stamps</h2>
        <p>
          Until the buses start carrying riders on December 21, a photo of a bus earns a "{stamp}" stamp instead of a
          catch. A stamp goes in your collection but does not count toward the prizes. From December 21 you can catch
          the same bus on the road, and that catch counts. The trolleys are already carrying riders, so they count from
          the start.
        </p>

        <h2>How to win</h2>
        <ul>
          <li>The prizes are 3 SEPTA Store gift cards, one for each winner. One prize per person.</li>
          <li>
            Riders are ranked by how many different vehicles they caught on the road. Only catches from photos taken
            by {lastCatch} count.
          </li>
          <li>You need an email address on file by {entriesClose} to be ranked. It is how we reach winners.</li>
          <li>
            The three riders with the most catches win. If riders are tied for the last places, we draw at random among
            them. For example, if one rider has 9 and ten riders have 8, the rider with 9 wins and the other 2 prizes
            are drawn among the ten.
          </li>
          <li>
            After entries close we fix the order once, by catches and at random within each tie. The first 3 win, and
            the rest are the line behind them.
          </li>
          <li>
            Before we contact a winner, a person on our team looks at their photos. A catch whose photo plainly does not
            show the vehicle is removed, and the standings are worked out again.
          </li>
          <li>
            We email each winner. A winner has 3 days to reply with their name and a confirmation that they are 18 or
            older and not a SEPTA employee or an immediate family member of one. If a winner does not reply in time, or
            is not eligible, the prize goes to the next rider on the list, who also gets 3 days.
          </li>
          <li>We send SEPTA each winner's name and email address once they have replied, so SEPTA can send the prize.</li>
        </ul>

        <h2>Dates</h2>
        <table className="spotter-rules-dates">
          <tbody>
            <tr>
              <th>Last day a catch counts</th>
              <td>{lastCatch}</td>
            </tr>
            <tr>
              <th>Last day to add photos or an email address</th>
              <td>{entriesClose}</td>
            </tr>
            <tr>
              <th>Winners picked and emailed</th>
              <td>Monday, January 4</td>
            </tr>
            <tr>
              <th>Winners reply by</th>
              <td>Thursday, January 7</td>
            </tr>
          </tbody>
        </table>

        <h2>Privacy</h2>
        <h3>What we collect, and why</h3>
        <ul>
          <li>A random code kept in this browser, so the game knows your collection. There is no account.</li>
          <li>For each catch: your photo, and the place and time it was taken, to check the catch.</li>
          <li>Your email address, only if you give one, to reach you if you win.</li>
          <li>Your answer to the photo permission box.</li>
        </ul>
        <p>
          Your phone's location is only read when you tap Start or Catch. The game does not follow you in the
          background. A photo that catches nothing is not kept.
        </p>
        <h3>Who sees your photos</h3>
        <ul>
          <li>You. Other riders never see your photos.</li>
          <li>The location data in your photo is removed from the copy we keep.</li>
          <li>Our team can see every photo, and looks at winners' photos to check them.</li>
          <li>
            SEPTA gets your photos only if you leave the photo permission box ticked, and then without your name, email
            address or location. You can untick it any time in your collection. That stops future hand-overs, but it
            can't recall a photo SEPTA has already used.
          </li>
        </ul>
        <h3>Your email address</h3>
        <p>
          We use it only to contact you if you win. This version of the game sends no email. Your collection is kept in
          the browser where you started, so clearing this browser's data loses it.
        </p>
        <h3>When it is deleted</h3>
        <p>
          Email addresses and other contact details are deleted once the season's prizes are settled. All other game
          data is deleted 60 days after the season ends, apart from totals that identify no one.
        </p>

        <h2>Questions</h2>
        <p>
          This tracker is open source. You can reach the team through the{' '}
          <a href="https://github.com/JarvusInnovations/septa-holiday-bus-tracker" target="_blank" rel="noopener noreferrer">
            project on GitHub
          </a>
          .
        </p>

        <button type="button" className="show-map-btn" onClick={onClose}>
          Back to the map »
        </button>
      </div>
    </div>
  );
}
