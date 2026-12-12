import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const TOKEN_KEY = 'device-token';

let cached: string | null = null;

export const readDeviceToken = async (): Promise<string | null> => {
  cached = await SecureStorage.getItem(TOKEN_KEY);
  return cached;
};

export const writeDeviceToken = async (token: string): Promise<void> => {
  await SecureStorage.setItem(TOKEN_KEY, token);
  cached = token;
};

export const clearDeviceToken = async (): Promise<void> => {
  await SecureStorage.remove(TOKEN_KEY);
  cached = null;
};

export const currentDeviceToken = (): string | null => cached;
