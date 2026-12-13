// The crew page's behavior: the QR code full screen on a tap, and the tally,
// refreshed about once a minute.

import { leaderboardHtml, updatedText } from './leaderboard.js';
import './crew.css';

const MAP_DATA_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/map-data';
const TALLY_URL = MAP_DATA_API_URL.replace(/\/map-data\/?$/, '/crew/tally');
const REFRESH_MS = 60 * 1000;

const qrButton = document.getElementById('crew-qr');
const overlay = document.getElementById('crew-qr-full');
const board = document.getElementById('crew-board');
const updated = document.getElementById('crew-updated');

function openFull() {
  overlay.hidden = false;
  overlay.requestFullscreen?.().catch(() => {});
}

function closeFull() {
  overlay.hidden = true;
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
}

qrButton.addEventListener('click', openFull);
overlay.addEventListener('click', closeFull);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeFull();
});
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) overlay.hidden = true;
});

let lastGood = null;

async function refresh() {
  try {
    const response = await fetch(TALLY_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    board.innerHTML = leaderboardHtml(data);
    lastGood = data.updatedAt ?? null;
    updated.textContent = updatedText(lastGood);
  } catch {
    // Keep the last tally on screen and say it is stale
    updated.textContent = lastGood ? `${updatedText(lastGood)} · can't refresh right now` : "Can't load the tally right now";
  }
}

refresh();
setInterval(refresh, REFRESH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refresh();
});
