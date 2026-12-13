// The crew page: a direct-link-only page for the crews standing with the
// buses, with a QR code to the site, a cheat sheet and a catch tally.
//
//   GET /crew, /crew/          the page (built by the frontend as crew.html)
//   GET /api/crew/tally        catches per vehicle, counts only, cached briefly

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { getFleet } from '../lib/fleet.js';
import { gameStatus } from '../lib/game-config.js';
import { openGame } from '../lib/game-runtime.js';
import { CrewTally, TALLY_CACHE_MS } from '../lib/crew-tally.js';

export default async function crewRoutes(fastify, { publicDir = null, now = () => Date.now(), ttlMs = TALLY_CACHE_MS } = {}) {
  let tally = null;

  fastify.get('/api/crew/tally', async (request, reply) => {
    const fleet = getFleet();
    const nowMs = now();
    const status = gameStatus(fleet.game, nowMs);
    reply.header('Cache-Control', `public, max-age=${Math.floor(ttlMs / 1000)}`);
    if (status === 'off') return { status };
    try {
      if (!tally) tally = new CrewTally((await openGame()).storage, { ttlMs });
      return { status, ...(await tally.get(fleet, nowMs)) };
    } catch (error) {
      request.log.error(error);
      reply.header('Cache-Control', 'no-store');
      return reply.code(503).send({ error: 'unavailable', message: "The tally can't be read right now." });
    }
  });

  if (publicDir) {
    const page = path.join(publicDir, 'crew.html');
    const sendPage = async (request, reply) => {
      let html;
      try {
        html = await readFile(page);
      } catch {
        return reply.code(404).send({ error: 'not_found' });
      }
      reply.header('Cache-Control', 'no-cache');
      reply.header('X-Robots-Tag', 'noindex, nofollow');
      return reply.type('text/html; charset=utf-8').send(html);
    };
    fastify.get('/crew', sendPage);
    fastify.get('/crew/', sendPage);
  }
}
