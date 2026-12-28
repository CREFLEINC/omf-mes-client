export interface EtagStore {
  capture(path: string, etag: string): void;
  ifMatch(path: string): string | undefined;
  clear(path: string): void;
}

export const ETAG_LIMIT = 1000;

export const createEtagStore = (limit: number = ETAG_LIMIT): EtagStore => {
  const etagsByPath = new Map<string, string>();

  const keepAsNewest = (path: string, etag: string): void => {
    etagsByPath.delete(path);
    etagsByPath.set(path, etag);
  };

  return {
    capture(path, etag) {
      keepAsNewest(path, etag);
      if (etagsByPath.size <= limit) return;
      const oldest = etagsByPath.keys().next();
      if (oldest.done !== true) etagsByPath.delete(oldest.value);
    },
    ifMatch(path) {
      const etag = etagsByPath.get(path);
      if (etag !== undefined) keepAsNewest(path, etag);
      return etag;
    },
    clear(path) {
      etagsByPath.delete(path);
    },
  };
};
