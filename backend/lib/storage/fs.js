// The game's storage as a local directory that mirrors the object names, for
// development and tests. Create-only writes use an exclusive hard link, so
// they are atomic like the bucket's.

import { mkdir, writeFile, rename, link, unlink, readFile, readdir, rm, access, open } from 'node:fs/promises';
import { createHash } from 'node:crypto';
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
          else if (!entry.name.endsWith('.tmp') && !entry.name.endsWith('.lock') && name.startsWith(prefix)) names.push(name);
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

    // A local file has no generation number, so a version is the hash of its
    // contents; a replace holds an exclusive lock file while it compares and swaps
    async getVersioned(name) {
      const data = await this.get(name);
      return data == null ? null : { data, generation: createHash('sha256').update(data).digest('hex') };
    },

    async replaceIf(name, data, generation) {
      const target = pathOf(name);
      const lock = `${target}.lock`;
      let handle;
      try {
        handle = await open(lock, 'wx');
      } catch (error) {
        if (error.code === 'EEXIST') return false;
        throw error;
      }
      try {
        const current = await this.getVersioned(name);
        if (!current || current.generation !== generation) return false;
        const { tmp } = await staged(name, data);
        await rename(tmp, target);
        return true;
      } finally {
        await handle.close();
        await unlink(lock);
      }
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
