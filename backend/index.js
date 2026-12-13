import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import compress from '@fastify/compress';
import fastifyStatic from '@fastify/static';
import { loadGtfsData, getGtfsInfo } from './lib/gtfs-loader.js';
import { startGtfsRefresh } from './lib/gtfs-refresh.js';
import { startPolling, getFeedAgeSeconds } from './lib/bus-positions.js';
import mapDataRoute from './routes/map-data.js';
import gameRoutes from './routes/game.js';
import crewRoutes from './routes/crew.js';
import { startGame, closeGame } from './lib/game-runtime.js';
import { StorageNotConfiguredError } from './lib/storage/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Health checks and 5-second polling would otherwise drown the logs
const fastify = Fastify({ logger: true, disableRequestLogging: true });

await fastify.register(cors, {
  origin: true,
});

await fastify.register(compress);

fastify.register(mapDataRoute);
// Festibus Spotter, the photo game. Answers "off" unless fleet.json has a game block.
fastify.register(gameRoutes);

// Serve static frontend files if public directory exists
const publicDir = join(__dirname, 'public');
if (existsSync(publicDir)) {
  await fastify.register(fastifyStatic, {
    root: publicDir,
    prefix: '/',
  });
}

// The crew page (/crew, by direct link only) and its catch tally
fastify.register(crewRoutes, { publicDir: existsSync(publicDir) ? publicDir : null });

// Always 200 while the process is up: restarting the pod can't fix a SEPTA
// outage, so feed problems are reported here rather than failing the probe
fastify.get('/health', async (request, reply) => {
  return {
    status: 'ok',
    feedAgeSeconds: getFeedAgeSeconds(),
    gtfs: getGtfsInfo(),
  };
});

async function start() {
  try {
    await loadGtfsData();
  } catch (error) {
    console.error('Failed to load GTFS data:', error.message);
    console.error('Run `node bin/download-gtfs.js` to download the GTFS data first.');
    process.exit(1);
  }

  // Before the first poll, so last-seen positions come back from the game's history
  try {
    await startGame();
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      // A configured game with nowhere to keep its data is a deployment mistake: say so now
      console.error(`[Game] ${error.message}`);
      process.exit(1);
    }
    // Storage unreachable: the tracker runs on, and the game answers 503 until it can open
    console.error('[Game] Could not start the game:', error.message);
  }

  await startPolling();
  startGtfsRefresh();

  try {
    await fastify.listen({ port: Number(process.env.PORT) || 3000, host: '0.0.0.0' });
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

async function shutdown(signal) {
  fastify.log.info(`Received ${signal}, shutting down...`);
  await fastify.close();
  // Write out the last minute of position history
  await closeGame();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
