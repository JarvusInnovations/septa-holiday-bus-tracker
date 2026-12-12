// An info card pinned to a point on the map, used instead of maplibre's
// Popup. Content blockers hide anything whose class name contains "popup",
// and maplibre always names its popup "maplibregl-popup", so on phones with
// those blockers the bus and stop details vanished half a second after a tap.
// A Marker carries no such name, so the card stays visible. Keep the word
// "popup" out of every class name here and in the card contents.

import maplibregl from 'maplibre-gl';

export class MapCard {
  constructor({ offsetY = 0 } = {}) {
    this._listeners = [];
    this._root = document.createElement('div');
    this._root.className = 'map-card';

    this._body = document.createElement('div');
    this._body.className = 'map-card-body';

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'map-card-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      this.remove();
    });

    const tip = document.createElement('div');
    tip.className = 'map-card-tip';

    // Extras that outlive content updates (the dinosaur's plug) sit below the content
    this._extra = document.createElement('div');
    this._extra.className = 'map-card-extra';

    this._body.append(close, this._extra);
    this._root.append(this._body, tip);
    // Taps on the card shouldn't fall through to the map underneath
    for (const type of ['click', 'dblclick', 'touchstart', 'mousedown', 'wheel']) {
      this._root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }

    this._content = null;
    this._marker = new maplibregl.Marker({
      element: this._root,
      anchor: 'bottom',
      offset: [0, offsetY],
    });
    this._open = false;
  }

  setLngLat(lngLat) {
    this._marker.setLngLat(lngLat);
    return this;
  }

  setDOMContent(node) {
    if (this._content) this._content.remove();
    this._content = node;
    this._body.insertBefore(node, this._extra);
    return this;
  }

  /** Content kept across setDOMContent calls, shown below the main content. */
  setExtra(node) {
    this._extra.replaceChildren(...(node ? [node] : []));
    return this;
  }

  addTo(map) {
    this._marker.addTo(map);
    this._open = true;
    requestAnimationFrame(() => this._panIntoView(map));
    return this;
  }

  // Nudge the map so the card isn't hidden under the lights or the status
  // banner along the top edge, or off the sides. Mid-flight, where the camera
  // is already heading somewhere, it waits for the flight to land.
  _panIntoView(map, afterFlight = false) {
    if (!this._open) return;
    if (map.isMoving()) {
      if (!afterFlight) map.once('moveend', () => this._panIntoView(map, true));
      return;
    }
    const card = this._root.getBoundingClientRect();
    const area = map.getContainer().getBoundingClientRect();
    const banner = document.querySelector('.status-banner')?.getBoundingClientRect();
    const margin = 12;
    const top = Math.max(area.top + 48, banner && banner.height ? banner.bottom : 0) + margin;
    let dx = 0;
    let dy = 0;
    if (card.top < top) dy = card.top - top;
    if (card.left < area.left + margin) dx = card.left - area.left - margin;
    else if (card.right > area.right - margin) dx = card.right - area.right + margin;
    if (dx || dy) map.panBy([dx, dy], { duration: 250 });
  }

  on(type, fn) {
    if (type === 'close') this._listeners.push(fn);
    return this;
  }

  isOpen() {
    return this._open;
  }

  getElement() {
    return this._root;
  }

  remove() {
    if (!this._open) return this;
    this._open = false;
    this._marker.remove();
    for (const fn of this._listeners) fn();
    return this;
  }
}
