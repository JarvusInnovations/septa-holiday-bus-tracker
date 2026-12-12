// The game's storage as a private Google Cloud Storage bucket. Credentials come
// from Application Default Credentials (GOOGLE_APPLICATION_CREDENTIALS pointing
// at a mounted key file). Create-only writes use ifGenerationMatch: 0.

import { Storage } from '@google-cloud/storage';

export function gcsStorage(bucketName) {
  const bucket = new Storage().bucket(bucketName);
  const notFound = (error) => error.code === 404;
  const save = (name, data, extra = {}) =>
    bucket.file(name).save(data, { resumable: false, contentType: contentTypeOf(name), ...extra });

  return {
    kind: 'gcs',

    async get(name) {
      try {
        const [data] = await bucket.file(name).download();
        return data;
      } catch (error) {
        if (notFound(error)) return null;
        throw error;
      }
    },

    async put(name, data) {
      await save(name, data);
    },

    async putIfAbsent(name, data) {
      try {
        await save(name, data, { preconditionOpts: { ifGenerationMatch: 0 } });
        return true;
      } catch (error) {
        if (error.code === 412) return false;
        throw error;
      }
    },

    async list(prefix) {
      const [files] = await bucket.getFiles({ prefix });
      return files.map((file) => file.name).sort();
    },

    async delete(name) {
      await bucket.file(name).delete({ ignoreNotFound: true });
    },

    async getVersioned(name) {
      const file = bucket.file(name);
      try {
        const [[metadata], [data]] = await Promise.all([file.getMetadata(), file.download()]);
        return { data, generation: String(metadata.generation) };
      } catch (error) {
        if (notFound(error)) return null;
        throw error;
      }
    },

    async replaceIf(name, data, generation) {
      try {
        await save(name, data, { preconditionOpts: { ifGenerationMatch: Number(generation) } });
        return true;
      } catch (error) {
        if (error.code === 412) return false;
        throw error;
      }
    },

    async readStream(name) {
      const file = bucket.file(name);
      const [exists] = await file.exists();
      return exists ? file.createReadStream() : null;
    },
  };
}

function contentTypeOf(name) {
  if (name.endsWith('.jpg')) return 'image/jpeg';
  if (name.endsWith('.jsonl')) return 'application/x-ndjson';
  return 'application/json';
}
