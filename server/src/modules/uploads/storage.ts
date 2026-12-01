import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { env } from '../../config/env.js';

/**
 * Where uploaded bytes live. Only a disk implementation is needed for this
 * project; an S3-compatible one would implement the same three methods.
 */
export interface FileStorage {
  save(data: Buffer): Promise<string>;
  read(key: string): Readable;
  remove(key: string): Promise<void>;
}

/**
 * Stores files as <root>/<yyyy-mm>/<random hex>. Keys are generated here and
 * never contain user input, so they cannot escape the root directory.
 */
export function createDiskStorage(root: string): FileStorage {
  const resolve = (key: string) => {
    if (!/^\d{4}-\d{2}\/[0-9a-f]{32}$/.test(key)) throw new Error('Invalid storage key');
    return path.join(root, key);
  };

  return {
    async save(data) {
      const month = new Date().toISOString().slice(0, 7);
      const key = `${month}/${randomBytes(16).toString('hex')}`;
      await mkdir(path.join(root, month), { recursive: true });
      await writeFile(resolve(key), data, { flag: 'wx' });
      return key;
    },
    read(key) {
      return createReadStream(resolve(key));
    },
    async remove(key) {
      await rm(resolve(key), { force: true });
    },
  };
}

export const storage = createDiskStorage(path.resolve(env.UPLOAD_DIR));
