// A little dinosaur in a Santa hat pops up at the bottom of a vehicle's card
// to make a friendly plug, for vehicles whose fleet entry has a `promo`
// ({ text, linkText, url }). Tapping its × sends it away for the rest of the
// browser session. Like the rest of the card, its words are set as text
// content, never HTML; only the fixed artwork below is markup. Keep "popup", "promo", "ad" and "banner"
// out of the class names: content blockers hide anything matching them.

import './DinoPal.css';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Original art: a round green T. rex facing right, toward its speech bubble
const DINO_SVG = `
  <path class="dino-far" d="M13 49 C6 49 2 44 1 37 C6 42 11 43 17 42 Z"/>
  <ellipse class="dino-far" cx="28" cy="61" rx="5.5" ry="3"/>
  <ellipse class="dino-skin" cx="22" cy="49" rx="13" ry="12.5"/>
  <ellipse class="dino-belly" cx="26" cy="52" rx="7" ry="8.5"/>
  <ellipse class="dino-skin" cx="15" cy="61" rx="5.5" ry="3"/>
  <path class="dino-spike" d="M14 35 L8 36 L12 41 Z M10 42 L4 43 L8 48 Z M21 27 L15 29 L20 33 Z"/>
  <path class="dino-arm" d="M33 45 q5 -1 6 3"/>
  <g class="dino-head">
    <rect class="dino-skin" x="18" y="28" width="15" height="14" rx="5"/>
    <rect class="dino-skin" x="19" y="15" width="38" height="24" rx="12"/>
    <circle class="dino-cheek" cx="49" cy="30" r="2.4"/>
    <path class="dino-smile" d="M41 32.5 Q47.5 37 54 31.5"/>
    <circle class="dino-nostril" cx="53" cy="21.5" r="1"/>
    <g class="dino-eye">
      <circle cx="43" cy="24" r="3.1" fill="#1a1a1a"/>
      <circle cx="44.1" cy="22.9" r="1.05" fill="#ffffff"/>
    </g>
    <path class="dino-hat" d="M24 14 C24 7 29 2 36 2 C41 2 45 6 46 13 Z"/>
    <path class="dino-hat" d="M33 2.4 C27 1.5 20 3.5 15 10 C20 8 26 8.5 30 10.5 Z"/>
    <circle class="dino-trim" cx="15" cy="10.5" r="3.4"/>
    <rect class="dino-trim" x="22" y="11.5" width="26" height="6" rx="3"/>
  </g>
`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function storageKey(promo) {
  return `festibus-dino-dismissed:${promo.url}`;
}

// Storage can be unavailable (some private browsing modes); then a dismissal
// lasts only until the card closes
function isDismissed(promo) {
  try {
    return sessionStorage.getItem(storageKey(promo)) === 'true';
  } catch {
    return false;
  }
}

function markDismissed(promo) {
  try {
    sessionStorage.setItem(storageKey(promo), 'true');
  } catch {
    // Nothing to do
  }
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * The dinosaur and its speech bubble for a vehicle's card, or null when the
 * vehicle has no promo or the rider has sent the dinosaur away this session.
 */
export function dinoPal(vehicle) {
  const promo = vehicle?.promo;
  if (!promo || isDismissed(promo)) return null;

  const root = el('section', 'dino-pal');
  root.setAttribute('aria-label', 'A friendly plug from the dinosaur');

  const critter = el('div', 'dino-pal-critter');
  critter.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 60 65');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = DINO_SVG;
  critter.append(svg);

  const bubble = el('div', 'dino-pal-bubble');
  bubble.append(el('p', 'dino-pal-kicker', 'A friendly plug'), el('p', 'dino-pal-text', promo.text));

  const link = el('a', 'dino-pal-link');
  link.href = promo.url;
  link.target = '_blank';
  link.rel = 'noopener';
  const arrow = el('span', null, ' ↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(
    el('span', 'dino-pal-link-text', promo.linkText),
    arrow,
    el('span', 'dino-pal-host', hostOf(promo.url)),
    el('span', 'dino-pal-sr', ' (opens in a new tab)')
  );

  const close = el('button', 'dino-pal-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss the dinosaur');
  close.addEventListener('click', (e) => {
    e.stopPropagation();
    markDismissed(promo);
    root.remove();
  });

  root.append(bubble, critter, link, close);
  return root;
}
