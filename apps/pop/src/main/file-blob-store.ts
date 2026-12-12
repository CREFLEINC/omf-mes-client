import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { BlobStore } from './secure-store';

export function createFileBlobStore(baseDir: string): BlobStore {
  const pathFor = (key: string) => join(baseDir, `${key}.bin`);

  return {
    read(key) {
      const path = pathFor(key);
      if (!existsSync(path)) return undefined;
      const bytes = readFileSync(path);
      return bytes.length === 0 ? undefined : bytes;
    },

    write(key, value) {
      mkdirSync(baseDir, { recursive: true });
      writeFileSync(pathFor(key), value);
    },

    delete(key) {
      rmSync(pathFor(key), { force: true });
    },
  };
}
