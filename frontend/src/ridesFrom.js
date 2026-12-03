// Some vehicles are decorated and tracked before they carry riders (the
// buses are on display first). The API gives such a vehicle a ridesFrom
// date, YYYY-MM-DD, until that day arrives.

function toDate(ridesFrom) {
  const [year, month, day] = ridesFrom.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "Monday, December 21" */
export function longRidesFrom(ridesFrom) {
  return toDate(ridesFrom).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

/** "Dec 21" */
export function shortRidesFrom(ridesFrom) {
  return toDate(ridesFrom).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Whether a vehicle is still waiting for its first day carrying riders. */
export function notRidingYet(vehicle) {
  return Boolean(vehicle.ridesFrom) && vehicle.status !== 'in_service';
}
