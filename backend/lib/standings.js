// The standings for Festibus Spotter's prizes: riders ranked by how many
// different vehicles they caught on the road, in a random order within each
// tie. Pure functions; the standings command (bin/standings.js) supplies the
// random draws, records the order once, and prints it.

/**
 * The fixed order.
 *
 * @param {object[]} entries - { playerId, catches } for each rider with an email on file
 * @param {Map<number, number>} draws - each player's random draw, in [0, 1); lower goes first within a tie
 * @returns {object[]} { place, playerId, catches, draw }, place 1 first. Riders with no catches are left out.
 */
export function rankStandings(entries, draws) {
  return entries
    .filter((entry) => entry.catches > 0)
    .map((entry) => {
      if (!draws.has(entry.playerId)) throw new Error(`no draw for player ${entry.playerId}`);
      return { playerId: entry.playerId, catches: entry.catches, draw: draws.get(entry.playerId) };
    })
    .sort((a, b) => b.catches - a.catches || a.draw - b.draw || a.playerId - b.playerId)
    .map((entry, index) => ({ place: index + 1, ...entry }));
}

/**
 * Who wins, and whether a tie crossed the cut and was settled by the draw.
 *
 * @returns {{ winners: object[], tie: { catches: number, tied: number, places: number } | null }}
 *   tie: riders with `catches` were tied across the cut; `places` prizes were drawn among `tied` riders
 */
export function describeCut(order, prizes) {
  const winners = order.slice(0, prizes);
  const last = order[prizes - 1];
  const next = order[prizes];
  if (!last || !next || last.catches !== next.catches) return { winners, tie: null };
  const tied = order.filter((entry) => entry.catches === last.catches).length;
  const places = winners.filter((entry) => entry.catches === last.catches).length;
  return { winners, tie: { catches: last.catches, tied, places } };
}

/**
 * How many vehicles a rider caught on the road by the last catch day, from
 * their catch records. Display stamps and test catches never count.
 */
export function countedCatches(catches, endsAt) {
  return catches.filter((c) => c && c.kind === 'road' && !c.test && c.takenAt <= endsAt).length;
}
