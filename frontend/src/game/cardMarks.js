// What a rider holds of a vehicle, for its map card: a line for a road catch
// and for a display stamp, with when, and their thumbnail. Built as DOM nodes
// with text content, like the rest of the map card. Keep "popup" out of class
// names (see mapCard.js).

import { formatWhen } from './device';
import { roadFromText } from './text';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/**
 * @param {object} options
 * @param {object} options.held - { road, display } catches for this vehicle
 * @param {string|undefined} options.thumbUrl - the rider's thumbnail, once loaded
 * @param {string} options.stampLabel - "Met at LOVE Park"
 * @param {object} options.vehicle - from the map data, for its ridesFrom date
 * @param {function} options.onOpenCard - opens the rider's card for this vehicle
 */
export function spotterCardLines({ held, thumbUrl, stampLabel, vehicle, onOpenCard }) {
  const root = el('div', 'map-card-spotter');
  const open = () => onOpenCard(vehicle.id);
  // The thumbnail opens the rider's card too
  const thumb = el('button', 'map-card-spotter-thumb');
  thumb.type = 'button';
  thumb.setAttribute('aria-label', 'See your card');
  thumb.addEventListener('click', open);
  if (thumbUrl) {
    const img = el('img');
    img.src = thumbUrl;
    img.alt = '';
    thumb.append(img);
  }
  root.append(thumb);
  const lines = el('div', 'map-card-spotter-lines');
  if (held.road) {
    const line = el('div', 'map-card-line');
    line.append(el('span', 'spotter-mark spotter-mark-caught', '✓ Caught'));
    if (held.road.test) line.append(el('span', 'spotter-mark spotter-mark-test', 'Test'));
    line.append(` ${formatWhen(held.road.takenAt)}`);
    lines.append(line);
  }
  if (held.display) {
    const line = el('div', 'map-card-line');
    line.append(el('span', 'spotter-mark spotter-mark-stamp', `★ ${stampLabel}`));
    if (held.display.test) line.append(el('span', 'spotter-mark spotter-mark-test', 'Test'));
    line.append(` ${formatWhen(held.display.takenAt)}`);
    lines.append(line);
  }
  if (!held.road) {
    lines.append(el('div', 'map-card-line map-card-muted', `Catch it on the road from ${roadFromText(vehicle)}.`));
  }
  const see = el('button', 'map-card-spotter-open', 'See your card ›');
  see.type = 'button';
  see.addEventListener('click', open);
  lines.append(see);
  root.append(lines);
  return root;
}
