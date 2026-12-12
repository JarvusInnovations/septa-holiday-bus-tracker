// The game's storage as a local directory that mirrors the object names, for
// development and tests. Create-only writes use an exclusive hard link, so
// they are atomic like the bucket's.

import { mkdir, writeFile, rename, link, unlink, readFile, readdir, rm, access } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

export function fsStorage(root) {
  const pathOf = (name) => {
    if (typeof name !== 'string' || !name || name.startsWith('/') || name.split('/').some((p) => p === '' || p === '.' || p === '..')) {
      throw new Error(`bad object name "${name}"`);
    }
    return path.join(root, ...name.split('/'));
  };

  // Write to a temporary file beside the target, so a reader never sees half an object
  async function staged(name, data) {
    const target = pathOf(name);
    await mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${randomBytes(6).toString('hex')}.tmp`;
    await writeFile(tmp, data);
    return { target, tmp };
  }

  const missing = (error) => error.code === 'ENOENT';

  return {
    kind: 'fs',

    async get(name) {
      try {
        return await readFile(pathOf(name));
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },

    async put(name, data) {
      const { target, tmp } = await staged(name, data);
      await rename(tmp, target);
    },

    async putIfAbsent(name, data) {
      const { target, tmp } = await staged(name, data);
      try {
        await link(tmp, target);
        return true;
      } catch (error) {
        if (error.code === 'EEXIST') return false;
        throw error;
      } finally {
        await unlink(tmp);
      }
    },

    async list(prefix) {
      const names = [];
      async function walk(dir, base) {
        let entries;
        try {
          entries = await readdir(dir, { withFileTypes: true });
        } catch (error) {
          if (missing(error)) return;
          throw error;
        }
        for (const entry of entries) {
          const name = base ? `${base}/${entry.name}` : entry.name;
          if (entry.isDirectory()) await walk(path.join(dir, entry.name), name);
          else if (!entry.name.endsWith('.tmp') && name.startsWith(prefix)) names.push(name);
        }
      }
      // Start from the deepest whole folder in the prefix
      const folder = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/')) : '';
      await walk(folder ? pathOf(folder) : root, folder);
      return names.sort();
    },

    async delete(name) {
      await rm(pathOf(name), { force: true });
    },

    async readStream(name) {
      const file = pathOf(name);
      try {
        await access(file);
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
      return createReadStream(file);
    },
  };
}
