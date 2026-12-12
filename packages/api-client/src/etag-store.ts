export interface EtagStore {
  capture(path: string, etag: string): void;
  ifMatch(path: string): string | undefined;
  clear(path: string): void;
}

export const createEtagStore = (): EtagStore => {
  const etagsByPath = new Map<string, string>();

  return {
    capture(path, etag) {
      etagsByPath.set(path, etag);
    },
    ifMatch(path) {
      return etagsByPath.get(path);
    },
    clear(path) {
      etagsByPath.delete(path);
    },
  };
};
