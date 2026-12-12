// Festibus Spotter keeps everything as objects: in a Google Cloud Storage
// bucket in production (GAME_BUCKET), or in a local directory that mirrors the
// object names for development and tests (GAME_DATA_DIR).
//
// The interface every backend provides (all async):
//   get(name)                 -> Buffer, or null if there is no such object
//   put(name, data)           -> write or replace
//   putIfAbsent(name, data)   -> true if written, false if the object already existed
//   list(prefix)              -> object names that start with prefix, sorted
//   delete(name)              -> remove; no error if it is already gone
//   readStream(name)          -> a readable stream, or null if there is no such object
//   getVersioned(name)        -> { data, generation }, or null; generation identifies this version
//   replaceIf(name, data, generation)
//                             -> true if written, false if the object changed (or went) since that version

export class StorageNotConfiguredError extends Error {
  constructor() {
    super(
      'Festibus Spotter is configured (fleet.json has a game block) but has nowhere to keep its data. ' +
        'Set GAME_BUCKET to a Google Cloud Storage bucket, or GAME_DATA_DIR to a local directory for development.'
    );
  }
}

/** The storage backend the environment asks for. */
export async function createStorage(env = process.env) {
  if (env.GAME_BUCKET) {
    // Loaded only when used, so local runs and tests never load the cloud client
    const { gcsStorage } = await import('./gcs.js');
    return gcsStorage(env.GAME_BUCKET);
  }
  if (env.GAME_DATA_DIR) {
    const { fsStorage } = await import('./fs.js');
    return fsStorage(env.GAME_DATA_DIR);
  }
  throw new StorageNotConfiguredError();
}

export const getJson = async (storage, name) => {
  const data = await storage.get(name);
  return data == null ? null : JSON.parse(data.toString('utf8'));
};

export const putJson = (storage, name, value) => storage.put(name, JSON.stringify(value));

export const putJsonIfAbsent = (storage, name, value) => storage.putIfAbsent(name, JSON.stringify(value));
