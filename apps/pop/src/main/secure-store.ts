
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export interface BlobStore {
  read(key: string): Buffer | undefined;
  write(key: string, value: Buffer): void;
  delete(key: string): void;
}

export class EncryptionUnavailableError extends Error {
  constructor() {
    super('OS 자격증명 저장소를 쓸 수 없다 — 단말 토큰을 평문으로 두지 않는다');
    this.name = 'EncryptionUnavailableError';
  }
}

const DEVICE_TOKEN_KEY = 'device-token';

export class SecureStore {
  constructor(
    private readonly safeStorage: SafeStorageLike,
    private readonly blobs: BlobStore,
  ) {}

  set(value: string): void {
    if (!this.safeStorage.isEncryptionAvailable()) throw new EncryptionUnavailableError();
    this.blobs.write(DEVICE_TOKEN_KEY, this.safeStorage.encryptString(value));
  }

  get(): string | undefined {
    const blob = this.blobs.read(DEVICE_TOKEN_KEY);
    if (blob === undefined) return undefined;
    if (!this.safeStorage.isEncryptionAvailable()) throw new EncryptionUnavailableError();
    return this.safeStorage.decryptString(blob);
  }

  clear(): void {
    this.blobs.delete(DEVICE_TOKEN_KEY);
  }
}
