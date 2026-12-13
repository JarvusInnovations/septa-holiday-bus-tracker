// The crew page's tally, as HTML. Pure functions, so they can be tested
// without a browser; main.js puts the result on the page.

const timeFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  minute: '2-digit',
});

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** "Updated 11:42 am" */
export function updatedText(iso) {
  if (!iso) return '';
  return `Updated ${timeFormat.format(new Date(iso)).replace(' AM', ' am').replace(' PM', ' pm')}`;
}

/** "Bus 3230" or "Trolley 9027" */
export function vehicleNumber(vehicle) {
  return `${vehicle.type === 'trolley' ? 'Trolley' : 'Bus'} ${vehicle.id}`;
}

/**
 * The tally table, most first: rank, name and number, count, and a total.
 *
 * @param {object} data - the /api/crew/tally response
 */
export function leaderboardHtml(data) {
  if (!data || data.status === 'off' || !Array.isArray(data.vehicles)) {
    return '<p class="crew-muted">The game is not running right now.</p>';
  }
  let rank = 0;
  let previous = null;
  const rows = data.vehicles
    .map((vehicle, index) => {
      if (vehicle.count !== previous) rank = index + 1;
      previous = vehicle.count;
      const name = vehicle.name ? `<strong>${escapeHtml(vehicle.name)}</strong> ` : '';
      return `<tr><td class="crew-rank">${rank}</td><td>${name}<span class="crew-muted">${escapeHtml(vehicleNumber(vehicle))}</span></td><td class="crew-count">${Number(vehicle.count) || 0}</td></tr>`;
    })
    .join('');
  return `<table class="crew-table"><thead><tr><th>#</th><th>Festibus</th><th class="crew-count">Catches</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td></td><th>Total</th><td class="crew-count">${Number(data.total) || 0}</td></tr></tfoot></table>`;
}
